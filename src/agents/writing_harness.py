"""LangGraph Lightweight Harness Agent for 005-writing-copilot.

Pipeline (1 Fast Pass + Conditional 1-Retry Repair + Explicit Zero-Cost Fallback):
  pre_harness -> draft_llm -> post_verifier
    -> [OK] finalize
    -> [violation & retry_count == 0] repair_llm -> post_verifier
    -> [llm_failed or retry_count >= 1] fallback_writing -> finalize
"""

from __future__ import annotations

import logging
import re
import time
from collections.abc import Callable
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph

from src.agents.translation_graph import detect_language
from src.models.bridge_schemas import (
    InternalWritingAssistRequest,
    InternalWritingAssistResponse,
    TranslationUsagePayload,
    UnifiedTranslationItem,
    WritingAssistResult,
    WritingEditItem,
)
from src.services.bridge_store import bridge_store
from src.services.privacy_safety import mask_pii_reversible, unmask_pii_reversible
from src.services.translation_llm import call_fallback_mt, call_writing_assist_llm

logger = logging.getLogger("linguachat.writing_harness")

_PII_TOKEN_RE = re.compile(r"<(?:CARD|CCCD|SECRET)_\d+>")
_NUMBER_RE = re.compile(r"\b\d+(?:[.,:/-]\d+)*\b")
_DIGIT_WORD_EQUIV: dict[str, tuple[str, ...]] = {
    "0": ("zero",),
    "1": ("one", "một"),
    "2": ("two", "hai"),
    "3": ("three", "ba"),
    "4": ("four", "bốn"),
    "5": ("five", "năm"),
    "6": ("six", "sáu"),
    "7": ("seven", "bảy"),
    "8": ("eight", "tám"),
    "9": ("nine", "chín"),
    "10": ("ten", "mười"),
}


class WritingHarnessState(TypedDict, total=False):
    request: InternalWritingAssistRequest
    masked_text: str
    pii_map: dict[str, str]
    detected_lang: str
    glossary_terms: list[dict[str, str]]
    draft_result: dict[str, Any] | None
    verification_errors: list[str]
    retry_count: int
    llm_failed: bool
    source: str
    engine: str
    model_name: str | None
    usage_total: dict[str, Any]
    start_time: float
    response: InternalWritingAssistResponse


def _normalize_spacing_and_punctuation(text: str) -> str:
    cleaned = re.sub(r"\s{2,}", " ", text.strip())
    if cleaned and cleaned[-1] not in ".!?。！？":
        cleaned = cleaned + "."
    return cleaned


def _apply_tone_fallback_polish(text: str, tone: str, target_lang: str) -> str:
    polished = _normalize_spacing_and_punctuation(text)
    if tone == "concise":
        polished = re.sub(r"\b(?:please kindly|just wanted to|actually|basically)\b\s*", "", polished, flags=re.I).strip()
        polished = _normalize_spacing_and_punctuation(polished)
    elif tone == "professional" and target_lang == "en" and not re.match(r"^(?:please|thank|we|could|kindly)\b", polished, re.I):
        polished = polished[0].upper() + polished[1:]
    return polished


def _verify_draft_output(
    parsed: dict[str, Any] | None,
    masked_text: str,
    pii_map: dict[str, str],
    glossary_terms: list[dict[str, str]],
) -> list[str]:
    """Pure-Python Post-Harness Verifier checking 3 hard gates: Schema, PII/Numbers Fidelity, Glossary."""
    errors: list[str] = []
    if not isinstance(parsed, dict):
        return ["Output is not a JSON object"]

    corrected = str(parsed.get("corrected_text") or "").strip()
    if not corrected:
        errors.append("corrected_text is missing or empty")

    variants = parsed.get("variants")
    if not isinstance(variants, dict) or len(variants) < 2:
        errors.append("variants must contain at least 2 alternative phrasings (FR-004)")

    # Gate 2a: All PII placeholder tokens must survive verbatim
    for token in pii_map.keys():
        if token not in corrected:
            errors.append(f"Missing PII placeholder token '{token}' in corrected_text")

    # Gate 2b: Core numeric values (excluding digits inside PII placeholders) must survive
    text_without_tokens = _PII_TOKEN_RE.sub("", masked_text)
    corrected_without_tokens = _PII_TOKEN_RE.sub("", corrected)
    corrected_lower = corrected_without_tokens.lower()
    for num in set(_NUMBER_RE.findall(text_without_tokens)):
        if num in corrected_without_tokens:
            continue
        equivs = _DIGIT_WORD_EQUIV.get(num, ())
        if any(re.search(rf"\b{re.escape(w)}\b", corrected_lower) for w in equivs):
            continue
        errors.append(f"Numeric value '{num}' from original draft was dropped or altered")

    # Gate 3: Matched ACTIVE Glossary target terms must appear in corrected_text
    lower_masked = masked_text.lower()
    lower_corrected = corrected.lower()
    for term in glossary_terms:
        src = (term.get("source_term") or "").strip()
        tgt = (term.get("target_term") or "").strip()
        if src and tgt and src.lower() in lower_masked and tgt.lower() not in lower_corrected:
            errors.append(f"Mandatory Glossary term '{tgt}' (for '{src}') is missing from corrected_text")

    return errors


async def _default_glossary_lookup(
    *,
    text: str,
    source_lang: str,
    target_lang: str,
) -> list[dict[str, str]]:
    """Lookup glossary terms across detected source_lang and mixed vi/en candidates."""
    candidate_src_langs = list(dict.fromkeys([source_lang, "vi", "en"]))
    merged: list[dict[str, str]] = []
    seen_pairs: set[tuple[str, str]] = set()
    for src in candidate_src_langs:
        if src == target_lang or src == "und":
            continue
        rows = await bridge_store.retrieve_glossary_terms(
            text=text,
            source_lang=src,
            target_lang=target_lang,
        )
        for row in rows:
            pair = (row.get("source_term", "").lower(), row.get("target_term", "").lower())
            if pair not in seen_pairs and pair[0] and pair[1]:
                seen_pairs.add(pair)
                merged.append(row)
    return merged


def build_writing_harness_graph(
    *,
    llm_fn: Callable[..., Any] | None = None,
    fallback_fn: Callable[..., Any] | None = None,
    glossary_fn: Callable[..., Any] | None = None,
):
    """Compile the 005-writing-copilot LangGraph Harness (injectable fns for unit testing)."""
    _llm_fn = llm_fn or call_writing_assist_llm
    _fallback_fn = fallback_fn or call_fallback_mt
    _glossary_fn = glossary_fn or _default_glossary_lookup

    async def pre_harness_node(state: WritingHarnessState) -> dict[str, Any]:
        req = state["request"]
        raw = req.raw_content.strip()
        masked_text, pii_map = mask_pii_reversible(raw)
        detected = detect_language(raw)
        target_lang = req.target_langs[0]
        glossary_terms = await _glossary_fn(
            text=raw,
            source_lang=detected,
            target_lang=target_lang,
        )
        return {
            "masked_text": masked_text,
            "pii_map": pii_map,
            "detected_lang": detected,
            "glossary_terms": glossary_terms,
            "retry_count": 0,
            "llm_failed": False,
            "verification_errors": [],
            "usage_total": {
                "provider": "unknown",
                "model": None,
                "input_tokens": 0,
                "output_tokens": 0,
                "cost_usd": 0.0,
            },
            "start_time": state.get("start_time") or time.perf_counter(),
        }

    async def draft_llm_node(state: WritingHarnessState) -> dict[str, Any]:
        req = state["request"]
        try:
            parsed, usage = await _llm_fn(
                masked_text=state["masked_text"],
                target_lang=req.target_langs[0],
                native_lang=req.writing_options.native_lang,
                tone=req.writing_options.tone,
                recent_messages=req.recent_messages,
                glossary=state.get("glossary_terms", []),
                repair_errors=None,
            )
            return {
                "draft_result": parsed,
                "llm_failed": False,
                "source": "llm",
                "engine": "LLM",
                "model_name": usage.get("model"),
                "usage_total": {
                    "provider": usage.get("provider", "google"),
                    "model": usage.get("model"),
                    "input_tokens": int(usage.get("input_tokens", 0)),
                    "output_tokens": int(usage.get("output_tokens", 0)),
                    "cost_usd": float(usage.get("cost_usd", 0.0)),
                },
            }
        except Exception as exc:
            logger.info("Writing Copilot LLM failed (%s), routing to fallback_writing", exc)
            return {"draft_result": None, "llm_failed": True}

    async def post_verifier_node(state: WritingHarnessState) -> dict[str, Any]:
        if state.get("llm_failed"):
            return {"verification_errors": ["Primary LLM unavailable or timed out"]}
        errors = _verify_draft_output(
            parsed=state.get("draft_result"),
            masked_text=state["masked_text"],
            pii_map=state.get("pii_map", {}),
            glossary_terms=state.get("glossary_terms", []),
        )
        return {"verification_errors": errors}

    def route_after_verify(state: WritingHarnessState) -> str:
        if state.get("llm_failed"):
            return "fallback_writing"
        errors = state.get("verification_errors") or []
        if not errors:
            return "finalize"
        if state.get("retry_count", 0) < 1:
            return "repair_llm"
        return "fallback_writing"

    async def repair_llm_node(state: WritingHarnessState) -> dict[str, Any]:
        req = state["request"]
        prev_usage = dict(state.get("usage_total") or {})
        try:
            parsed, usage = await _llm_fn(
                masked_text=state["masked_text"],
                target_lang=req.target_langs[0],
                native_lang=req.writing_options.native_lang,
                tone=req.writing_options.tone,
                recent_messages=req.recent_messages,
                glossary=state.get("glossary_terms", []),
                repair_errors=state.get("verification_errors", []),
            )
            return {
                "draft_result": parsed,
                "retry_count": state.get("retry_count", 0) + 1,
                "llm_failed": False,
                "source": "llm",
                "engine": "LLM",
                "model_name": usage.get("model") or prev_usage.get("model"),
                "usage_total": {
                    "provider": usage.get("provider", prev_usage.get("provider", "google")),
                    "model": usage.get("model") or prev_usage.get("model"),
                    "input_tokens": int(prev_usage.get("input_tokens", 0)) + int(usage.get("input_tokens", 0)),
                    "output_tokens": int(prev_usage.get("output_tokens", 0)) + int(usage.get("output_tokens", 0)),
                    "cost_usd": round(
                        float(prev_usage.get("cost_usd", 0.0)) + float(usage.get("cost_usd", 0.0)),
                        6,
                    ),
                },
            }
        except Exception as exc:
            logger.info("Writing Copilot repair pass failed (%s), routing to fallback_writing", exc)
            return {"retry_count": state.get("retry_count", 0) + 1, "llm_failed": True}

    async def fallback_writing_node(state: WritingHarnessState) -> dict[str, Any]:
        """Zero-cost deterministic + MT fallback operating strictly on PII-masked text (Constitution §II, H1)."""
        req = state["request"]
        masked = state["masked_text"]
        target_lang = req.target_langs[0]
        native_lang = req.writing_options.native_lang.lower()
        tone = req.writing_options.tone
        glossary_terms = state.get("glossary_terms", [])

        edits: list[dict[str, str]] = []
        literal_text = masked

        # 1. Deterministic Glossary substitution on masked text
        for term in glossary_terms:
            src = (term.get("source_term") or "").strip()
            tgt = (term.get("target_term") or "").strip()
            if src and tgt and re.search(re.escape(src), literal_text, flags=re.IGNORECASE):
                literal_text = re.sub(re.escape(src), tgt, literal_text, flags=re.IGNORECASE)
                edits.append(
                    {
                        "from": src,
                        "to": tgt,
                        "type": "glossary",
                        "reason": "Áp dụng thuật ngữ chuẩn từ Glossary (chế độ dự phòng)",
                    }
                )

        # 2. Deterministic whitespace/punctuation & safe tone polish
        normalized_literal = _apply_tone_fallback_polish(literal_text, tone, target_lang)
        if normalized_literal != literal_text:
            edits.append(
                {
                    "from": literal_text,
                    "to": normalized_literal,
                    "type": "grammar",
                    "reason": "Chuẩn hóa dấu câu/khoảng trắng (chế độ dự phòng)",
                }
            )

        # 3. Zero-cost MT fallback strictly on masked text (PII already masked per H1!)
        mt_assisted = normalized_literal
        try:
            mt_out = await _fallback_fn(
                text=literal_text,
                source_lang=state.get("detected_lang", "auto"),
                target_lang=target_lang,
                glossary=glossary_terms,
            )
            if mt_out and mt_out.strip():
                mt_assisted = _apply_tone_fallback_polish(mt_out, tone, target_lang)
                if mt_assisted != normalized_literal:
                    edits.append(
                        {
                            "from": normalized_literal,
                            "to": mt_assisted,
                            "type": "wording",
                            "reason": "Chuyển ngữ phần gõ trộn bằng MT dự phòng",
                        }
                    )
        except Exception as exc:
            logger.warning("Fallback MT call failed for target_lang=%s: %s", target_lang, exc)

        # 4. Back-translation into native_lang (null if same language)
        back_translation: str | None = None
        if target_lang.lower() != native_lang:
            try:
                back_translation = await _fallback_fn(
                    text=mt_assisted,
                    source_lang=target_lang,
                    target_lang=native_lang,
                    glossary=None,
                )
            except Exception:
                back_translation = masked

        return {
            "draft_result": {
                "corrected_text": mt_assisted,
                "back_translation": back_translation,
                "variants": {
                    "literal": normalized_literal,
                    "mt_assisted": mt_assisted,
                },
                "edits": edits,
                "is_already_natural": len(edits) == 0,
            },
            "source": "fallback",
            "engine": "MT_FALLBACK",
            "model_name": "google-gtx-fallback",
            "usage_total": {
                "provider": "fallback_mt",
                "model": "google-gtx-fallback",
                "input_tokens": 0,
                "output_tokens": 0,
                "cost_usd": 0.0,
            },
        }

    async def finalize_node(state: WritingHarnessState) -> dict[str, Any]:
        req = state["request"]
        pii_map = state.get("pii_map", {})
        target_lang = req.target_langs[0]
        native_lang = req.writing_options.native_lang.lower()
        draft = state.get("draft_result") or {}
        source = "fallback" if state.get("source") == "fallback" else "llm"
        engine = "MT_FALLBACK" if source == "fallback" else "LLM"

        corrected_raw = str(draft.get("corrected_text") or state["masked_text"])
        corrected = unmask_pii_reversible(corrected_raw, pii_map)

        back_trans: str | None = None
        if target_lang.lower() != native_lang and draft.get("back_translation") is not None:
            back_trans = unmask_pii_reversible(str(draft["back_translation"]), pii_map)

        raw_variants = draft.get("variants") if isinstance(draft.get("variants"), dict) else {}
        variants = {k: unmask_pii_reversible(str(v), pii_map) for k, v in raw_variants.items() if str(v).strip()}
        if len(variants) < 2:
            variants.setdefault("literal", corrected)
            variants.setdefault("concise", corrected)

        edits_out: list[WritingEditItem] = []
        for item in draft.get("edits") or []:
            if not isinstance(item, dict):
                continue
            edit_type = item.get("type") if item.get("type") in ("grammar", "wording", "glossary", "tone") else "wording"
            edits_out.append(
                WritingEditItem(
                    **{
                        "from": unmask_pii_reversible(str(item.get("from", "")), pii_map),
                        "to": unmask_pii_reversible(str(item.get("to", "")), pii_map),
                        "type": edit_type,
                        "reason": str(item.get("reason") or "Cải thiện diễn đạt"),
                    }
                )
            )

        glossary_applied = [
            t["target_term"]
            for t in state.get("glossary_terms", [])
            if t.get("target_term") and t["target_term"].lower() in corrected.lower()
        ]
        latency_ms = max(1, int((time.perf_counter() - state.get("start_time", time.perf_counter())) * 1000))
        usage_meta = state.get("usage_total") or {}

        wa_result = WritingAssistResult(
            original_text=req.raw_content,
            corrected_text=corrected,
            source=source,
            back_translation=back_trans,
            variants=variants,
            edits=edits_out,
            is_already_natural=bool(draft.get("is_already_natural", False)),
            glossary_applied=glossary_applied,
            repaired=bool(state.get("retry_count", 0) > 0 and source == "llm"),
            latency_ms=latency_ms,
        )

        response = InternalWritingAssistResponse(
            message_id=req.message_id,
            detected_lang=state.get("detected_lang", "und"),
            translations=[
                UnifiedTranslationItem(
                    target_lang=target_lang,
                    translated_text=corrected,
                    engine=engine,
                    source=source,
                    model_name=state.get("model_name"),
                    latency_ms=latency_ms,
                    status="FALLBACK" if source == "fallback" else "OK",
                    glossary_term_ids=[t["term_id"] for t in state.get("glossary_terms", []) if t.get("term_id")],
                    usage=TranslationUsagePayload(
                        provider=str(usage_meta.get("provider") or "unknown"),
                        input_tokens=int(usage_meta.get("input_tokens", 0)),
                        output_tokens=int(usage_meta.get("output_tokens", 0)),
                        cost_usd=float(usage_meta.get("cost_usd", 0.0)),
                    ),
                )
            ],
            writing_assist=wa_result,
        )
        return {"response": response}

    workflow = StateGraph(WritingHarnessState)
    workflow.add_node("pre_harness", pre_harness_node)
    workflow.add_node("draft_llm", draft_llm_node)
    workflow.add_node("post_verifier", post_verifier_node)
    workflow.add_node("repair_llm", repair_llm_node)
    workflow.add_node("fallback_writing", fallback_writing_node)
    workflow.add_node("finalize", finalize_node)

    workflow.set_entry_point("pre_harness")
    workflow.add_edge("pre_harness", "draft_llm")
    workflow.add_edge("draft_llm", "post_verifier")
    workflow.add_conditional_edges(
        "post_verifier",
        route_after_verify,
        {
            "finalize": "finalize",
            "repair_llm": "repair_llm",
            "fallback_writing": "fallback_writing",
        },
    )
    workflow.add_edge("repair_llm", "post_verifier")
    workflow.add_edge("fallback_writing", "finalize")
    workflow.add_edge("finalize", END)

    return workflow.compile()


writing_harness_graph = build_writing_harness_graph()


async def run_writing_assist(event: InternalWritingAssistRequest) -> InternalWritingAssistResponse:
    """Execute 005-writing-copilot Harness Agent and return UnifiedTranslationResult envelope."""
    result_state = await writing_harness_graph.ainvoke(
        {"request": event, "start_time": time.perf_counter()}
    )
    return result_state["response"]
