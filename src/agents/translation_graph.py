"""LangGraph Realtime Translation Pipeline (Luồng 1) & Post-Analysis Agent (Luồng 2).

Luồng 1 (Synchronous, < 1.5s LLM cutoff):
  guardrail_and_filter -> detect_lang -> retrieve_glossary -> translate -> [fallback_mt] -> finalize

Luồng 2 (Async background callback -> POST {callback_url}):
  Ambiguity detection + Thread disentanglement + Temporal state tracking (with evidence_quote).
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from collections.abc import Callable
from typing import Any, TypedDict

import httpx
from langgraph.graph import END, StateGraph

from src.config import get_settings
from src.models.bridge_schemas import (
    AiPostAnalysisPayload,
    ClarificationPayload,
    PostAnalysisUsagePayload,
    TrackedStatePayload,
    TranslationUsagePayload,
    UnifiedMessageEvent,
    UnifiedTranslationItem,
    UnifiedTranslationResult,
)
from src.services.bridge_store import bridge_store
from src.services.privacy_safety import (
    inspect_message_safety,
    is_non_linguistic,
    mask_pii_reversible,
    unmask_pii_reversible,
)
from src.services.translation_llm import (
    call_fallback_mt,
    call_post_analysis_llm,
    translate_with_llm,
)

logger = logging.getLogger("linguachat.graph")


# ---------------------------------------------------------------------------
# Fast multi-script + Vietnamese diacritic/slang language detector (< 5ms)
# ---------------------------------------------------------------------------
_RE_KO = re.compile(r"[\uac00-\ud7af]")
_RE_JA_KANA = re.compile(r"[\u3040-\u309f\u30a0-\u30ff]")
_RE_CJK = re.compile(r"[\u4e00-\u9fff]")
_RE_JA_KANJI_HINT = re.compile(r"[のますでした書類確認同]")
_RE_VI_DIACRITICS = re.compile(
    r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđĐ]"
)
_RE_VI_SLANG = re.compile(
    r"\b(chot|nha|nhe|giup|khong|dc|duoc|chua|anh|chi|em|cang|thue|coc|cuoc|xe)\b",
    re.IGNORECASE,
)
_RE_DE_UMLAUT = re.compile(r"[äöüßÄÖÜ]")
_RE_DE_WORDS = re.compile(
    r"\b(ist|fertig|und|der|die|das|nicht|bitte|danke|schon|gut|mit|ein|eine|wir|sie|für|lieferung)\b",
    re.IGNORECASE,
)


_RE_URL_STRIP = re.compile(r"https?://\S+", re.IGNORECASE)


def detect_language(text: str) -> str:
    if is_non_linguistic(text):
        return "und"
    sample = _RE_URL_STRIP.sub("", text)[:600] if ("http" in text or "HTTP" in text) else text[:600]
    if _RE_KO.search(sample):
        return "ko"
    if _RE_JA_KANA.search(sample):
        return "ja"
    if _RE_CJK.search(sample):
        if _RE_JA_KANJI_HINT.search(sample):
            return "ja"
        return "zh"
    if _RE_VI_DIACRITICS.search(sample):
        return "vi"
    if _RE_VI_SLANG.search(sample):
        return "vi"
    if _RE_DE_UMLAUT.search(sample) or _RE_DE_WORDS.search(sample):
        return "de"
    return "en"


# ---------------------------------------------------------------------------
# Luồng 1: LangGraph StateGraph for Realtime Translation
# ---------------------------------------------------------------------------
class TranslationState(TypedDict, total=False):
    event: UnifiedMessageEvent
    masked_text: str
    pii_map: dict[str, str]
    safety_warning: str | None
    detected_lang: str
    target_langs: list[str]
    glossary_by_lang: dict[str, list[dict[str, str]]]
    hitl_overrides: dict[str, str]
    translations: list[UnifiedTranslationItem]
    failed_langs: list[str]
    start_time: float


def build_translation_graph(
    *,
    llm_fn: Callable[..., Any] | None = None,
    fallback_fn: Callable[..., Any] | None = None,
):
    """Compile the Luồng 1 LangGraph StateGraph (injectable llm_fn/fallback_fn for tests)."""
    _llm_fn = llm_fn or translate_with_llm
    _fallback_fn = fallback_fn or call_fallback_mt

    async def guardrail_and_filter_node(state: TranslationState) -> dict[str, Any]:
        event = state["event"]
        raw = event.raw_content or ""
        safety_warning = inspect_message_safety(raw)
        if safety_warning:
            logger.warning("Safety flag on message %s: %s", event.message_id, safety_warning)

        masked_text, pii_map = mask_pii_reversible(raw)
        detected = detect_language(raw)
        if detected == "und":
            return {
                "masked_text": masked_text,
                "pii_map": pii_map,
                "safety_warning": safety_warning,
                "detected_lang": "und",
                "target_langs": [],
                "translations": [],
                "failed_langs": [],
            }

        # Deduplicate target_langs and drop source language
        filtered_targets = list(
            dict.fromkeys(lang.lower() for lang in event.target_langs if lang and lang.lower() != detected)
        )
        if not filtered_targets:
            return {
                "masked_text": masked_text,
                "pii_map": pii_map,
                "safety_warning": safety_warning,
                "detected_lang": detected,
                "target_langs": [],
                "translations": [],
                "failed_langs": [],
            }

        # Fast-path HITL Redis/in-memory check (< 10ms per Constitution §I)
        t_hitl = time.perf_counter()
        hitl_results = await asyncio.gather(
            *(
                bridge_store.get_hitl_override(
                    conversation_id=event.room_id,
                    source_lang=detected,
                    target_lang=tgt,
                    original_text=raw,
                )
                for tgt in filtered_targets
            )
        )
        hitl_overrides = {tgt: txt for tgt, txt in zip(filtered_targets, hitl_results, strict=False) if txt}
        if len(hitl_overrides) == len(filtered_targets):
            hitl_lat = max(1, int((time.perf_counter() - t_hitl) * 1000))
            return {
                "masked_text": masked_text,
                "pii_map": pii_map,
                "safety_warning": safety_warning,
                "detected_lang": detected,
                "target_langs": [],
                "hitl_overrides": hitl_overrides,
                "translations": [
                    UnifiedTranslationItem(
                        target_lang=tgt,
                        translated_text=hitl_overrides[tgt],
                        engine="USER_EDIT",
                        source="user_edit",
                        model_name=None,
                        latency_ms=hitl_lat,
                        status="OK",
                        glossary_term_ids=[],
                    )
                    for tgt in filtered_targets
                ],
                "failed_langs": [],
            }

        return {
            "masked_text": masked_text,
            "pii_map": pii_map,
            "safety_warning": safety_warning,
            "detected_lang": detected,
            "target_langs": filtered_targets,
            "hitl_overrides": hitl_overrides,
            "translations": [],
            "failed_langs": [],
        }

    def route_after_filter(state: TranslationState) -> str:
        if state.get("detected_lang") == "und" or not state.get("target_langs"):
            return "finalize"
        return "retrieve_glossary"

    async def retrieve_glossary_node(state: TranslationState) -> dict[str, Any]:
        event = state["event"]
        detected = state["detected_lang"]
        targets = state.get("target_langs", [])
        glossary_by_lang: dict[str, list[dict[str, str]]] = {}
        hitl_overrides: dict[str, str] = dict(state.get("hitl_overrides") or {})

        async def _fetch(tgt: str) -> tuple[str, list[dict[str, str]]]:
            if tgt in hitl_overrides:
                return tgt, []
            terms = await bridge_store.retrieve_glossary_terms(
                text=event.raw_content,
                source_lang=detected,
                target_lang=tgt,
            )
            return tgt, terms

        pairs = await asyncio.gather(*(_fetch(t) for t in targets))
        for tgt, terms in pairs:
            glossary_by_lang[tgt] = terms
        return {"glossary_by_lang": glossary_by_lang, "hitl_overrides": hitl_overrides}

    async def translate_node(state: TranslationState) -> dict[str, Any]:
        event = state["event"]
        detected = state["detected_lang"]
        masked_text = state["masked_text"]
        pii_map = state.get("pii_map", {})
        targets = state.get("target_langs", [])
        glossary_by_lang = state.get("glossary_by_lang", {})
        hitl_overrides = state.get("hitl_overrides", {})

        async def _translate_one(tgt: str) -> tuple[UnifiedTranslationItem | None, str | None]:
            t0 = time.perf_counter()
            # 1. Check HITL Redis override first (< 10ms)
            hitl_text = hitl_overrides.get(tgt)
            if hitl_text is None and tgt not in hitl_overrides:
                hitl_text = await bridge_store.get_hitl_override(
                    conversation_id=event.room_id,
                    source_lang=detected,
                    target_lang=tgt,
                    original_text=event.raw_content,
                )
            if hitl_text:
                return (
                    UnifiedTranslationItem(
                        target_lang=tgt,
                        translated_text=hitl_text,
                        engine="USER_EDIT",
                        source="user_edit",
                        model_name=None,
                        latency_ms=max(1, int((time.perf_counter() - t0) * 1000)),
                        status="OK",
                        glossary_term_ids=[],
                    ),
                    None,
                )

            # 2. Primary LLM with strict 1.5s timeout budget
            glossary = glossary_by_lang.get(tgt, [])
            term_ids = [g["term_id"] for g in glossary if g.get("term_id")]
            try:
                res = await _llm_fn(
                    text=masked_text,
                    source_lang=detected,
                    target_lang=tgt,
                    recent_messages=event.recent_messages,
                    glossary=glossary,
                )
                unmasked = unmask_pii_reversible(res["translated_text"], pii_map)
                return (
                    UnifiedTranslationItem(
                        target_lang=tgt,
                        translated_text=unmasked,
                        engine="LLM",
                        source="llm",
                        model_name=res.get("model_name"),
                        latency_ms=max(1, int((time.perf_counter() - t0) * 1000)),
                        status="OK",
                        glossary_term_ids=term_ids,
                        usage=TranslationUsagePayload(
                            provider=res.get("provider", "google"),
                            input_tokens=int(res.get("input_tokens", 0)),
                            output_tokens=int(res.get("output_tokens", 0)),
                            cost_usd=float(res.get("cost_usd", 0.0)),
                        ),
                    ),
                    None,
                )
            except Exception as exc:
                logger.info("LLM failed for %s->%s (%s), routing to fallback_mt", detected, tgt, exc)
                return None, tgt

        results = await asyncio.gather(*(_translate_one(t) for t in targets))
        items: list[UnifiedTranslationItem] = []
        failed: list[str] = []
        for item, fail_lang in results:
            if item is not None:
                items.append(item)
            elif fail_lang is not None:
                failed.append(fail_lang)

        return {"translations": items, "failed_langs": failed}

    def route_after_translate(state: TranslationState) -> str:
        return "fallback_mt" if state.get("failed_langs") else "finalize"

    async def fallback_mt_node(state: TranslationState) -> dict[str, Any]:
        detected = state["detected_lang"]
        masked_text = state["masked_text"]
        pii_map = state.get("pii_map", {})
        glossary_by_lang = state.get("glossary_by_lang", {})
        items = list(state.get("translations", []))
        failed_langs = state.get("failed_langs", [])

        async def _fallback_one(tgt: str) -> UnifiedTranslationItem:
            t0 = time.perf_counter()
            glossary = glossary_by_lang.get(tgt, [])
            term_ids = [g["term_id"] for g in glossary if g.get("term_id")]
            try:
                translated = await _fallback_fn(
                    text=masked_text,
                    source_lang=detected,
                    target_lang=tgt,
                    glossary=glossary,
                )
                unmasked = unmask_pii_reversible(translated, pii_map)
                return UnifiedTranslationItem(
                    target_lang=tgt,
                    translated_text=unmasked,
                    engine="MT_FALLBACK",
                    source="fallback",
                    model_name="google-gtx-fallback",
                    latency_ms=max(1, int((time.perf_counter() - t0) * 1000)),
                    status="FALLBACK",
                    glossary_term_ids=term_ids,
                    usage=TranslationUsagePayload(provider="fallback_mt", input_tokens=0, output_tokens=0, cost_usd=0.0),
                )
            except Exception as exc:
                logger.error("Fallback MT also failed for %s->%s: %s", detected, tgt, exc)
                return UnifiedTranslationItem(
                    target_lang=tgt,
                    translated_text=None,
                    engine="MT_FALLBACK",
                    source="fallback",
                    model_name=None,
                    latency_ms=max(1, int((time.perf_counter() - t0) * 1000)),
                    status="FAILED",
                    glossary_term_ids=[],
                )

        fb_items = await asyncio.gather(*(_fallback_one(t) for t in failed_langs))
        items.extend(fb_items)
        return {"translations": items, "failed_langs": []}

    async def finalize_node(state: TranslationState) -> dict[str, Any]:
        return state

    workflow = StateGraph(TranslationState)
    workflow.add_node("guardrail_and_filter", guardrail_and_filter_node)
    workflow.add_node("retrieve_glossary", retrieve_glossary_node)
    workflow.add_node("translate", translate_node)
    workflow.add_node("fallback_mt", fallback_mt_node)
    workflow.add_node("finalize", finalize_node)

    workflow.set_entry_point("guardrail_and_filter")
    workflow.add_conditional_edges(
        "guardrail_and_filter",
        route_after_filter,
        {"retrieve_glossary": "retrieve_glossary", "finalize": "finalize"},
    )
    workflow.add_edge("retrieve_glossary", "translate")
    workflow.add_conditional_edges(
        "translate",
        route_after_translate,
        {"fallback_mt": "fallback_mt", "finalize": "finalize"},
    )
    workflow.add_edge("fallback_mt", "finalize")
    workflow.add_edge("finalize", END)

    return workflow.compile()


translation_graph = build_translation_graph()


async def run_realtime_translation(event: UnifiedMessageEvent) -> UnifiedTranslationResult:
    """Execute Luồng 1 and return contract-compliant UnifiedTranslationResult."""
    result_state = await translation_graph.ainvoke({"event": event, "start_time": time.perf_counter()})
    return UnifiedTranslationResult(
        message_id=event.message_id,
        detected_lang=result_state.get("detected_lang", "und"),
        translations=result_state.get("translations", []),
    )


# ---------------------------------------------------------------------------
# Luồng 2: Background Post-Analysis (Ambiguity + Disentanglement + State)
# ---------------------------------------------------------------------------
_VAGUE_AMBIGUITY_RULES: list[tuple[str, str, list[str]]] = [
    (
        r"\b(?:căn này|căn kia|mặt bằng đó|lô này|bản đó|phương án kia|chiếc đó|this unit|that one|that batch)\b",
        "AMBIGUOUS",
        ["Chỉ định rõ mã căn / mã lô cụ thể", "Áp dụng theo đối tượng vừa nhắc gần nhất"],
    ),
    (
        r"\b(?:bản tc|gói tc|phí tc|hđ)\b",
        "MULTI_MEANING",
        ["Tiêu chuẩn (Standard) / Hợp đồng", "Tài chính (Finance) / Hóa đơn"],
    ),
    (
        r"\b(?:đổi lịch nhé|lùi lại mấy hôm|chốt giá cũ đi|hủy cái trước đi|hủy đi|cancel it)\b",
        "AMBIGUOUS",
        ["Xác nhận mốc thời gian / giá trị cụ thể", "Giữ nguyên phương án hiện tại"],
    ),
]

_TOPIC_KEYWORDS: dict[str, list[str]] = {
    "ev_automotive": ["pin", "lfp", "bms", "pdi", "chassis", "vf8", "má phanh", "battery", "brake pads", "iso", "ev"],
    "real_estate_lease": ["căn góc", "sổ hồng", "bàn giao thô", "showroom", "tầng", "corner unit", "floor", "lease"],
    "ride_hailing_dispatch": ["điều phối", "xe điện", "đón đoàn", "sảnh", "pickup", "lobby", "peak hours", "sla"],
    "customs_shipping": ["hải quan", "thủ tục hq", "cảng", "container", "40ft", "b/l", "shipping", "customs", "通関"],
    "pricing_contract": ["báo giá", "bảng giá", "chiết khấu", "cọc", "quotation", "discount", "invoice", "freight"],
}

_STATE_PATTERNS: list[tuple[str, str, re.Pattern[str]]] = [
    ("SCHEDULE", "Lịch trình / Bàn giao", re.compile(r"(?:lịch|dời sang|lùi sang|bàn giao|cập cảng|schedule|arriving|rescheduled)", re.I)),
    ("DEAL", "Báo giá / Hợp đồng", re.compile(r"(?:báo giá|chiết khấu|đặt cọc|hợp đồng|quotation|discount|lease|deposit)", re.I)),
    ("TASK", "Nhiệm vụ / Điều phối", re.compile(r"(?:điều phối|kiểm tra|gửi chứng từ|dispatch|pickup|inspection|pdi)", re.I)),
    ("DECISION", "Quyết định chốt / Hủy", re.compile(r"(?:hủy|chuyển sang|chốt|xác nhận|canceled|cancelled|switching to|confirmed)", re.I)),
]


def _heuristic_post_analysis(
    event: UnifiedMessageEvent,
    open_threads: list[dict[str, str]],
) -> AiPostAnalysisPayload:
    text = event.raw_content.strip()
    lower = text.lower()

    # 1. Ambiguity check
    grounded = bool(
        re.search(
            r"(?:\b(?:tầng|floor|lô|lot|căn|unit|container)\s*[a-z#-]*\d+|\d+\s*(?:%|triệu|tỷ|ft|usd|vnd|giờ|h\b|:\d{2}))",
            text,
            re.I,
        )
    )
    clarification = ClarificationPayload(detected=False, reason=None, options=[])
    if not grounded:
        for pat, reason, opts in _VAGUE_AMBIGUITY_RULES:
            if re.search(pat, text, re.I):
                clarification = ClarificationPayload(detected=True, reason=reason, options=opts)  # type: ignore[arg-type]
                break

    # 2. Thread matching against open_threads
    matched_thread_id: str | None = None
    thread_conf: float | None = None
    best_score = 0
    for th in open_threads:
        haystack = f"{th.get('topic', '')} {th.get('summary', '')}".lower()
        overlap = sum(1 for tok in re.findall(r"\w{3,}", lower) if tok in haystack)
        if overlap > best_score:
            best_score = overlap
            matched_thread_id = th["id"]
            thread_conf = min(0.95, 0.65 + 0.1 * overlap)

    # 3. Temporal state extraction with verbatim evidence_quote (skip if message is ambiguous)
    tracked = TrackedStatePayload(detected=False)
    if not clarification.detected:
        for st_type, subject, regex in _STATE_PATTERNS:
            if regex.search(text):
                is_cancel = bool(re.search(r"\b(?:hủy|cancel|canceled|cancelled|abort)\b", text, re.I))
                tracked = TrackedStatePayload(
                    detected=True,
                    state_type=st_type,  # type: ignore[arg-type]
                    subject=subject,
                    value={"summary": text[:140], "action": "CANCELLED" if is_cancel else "UPDATED"},
                    confidence=0.82,
                    evidence_quote=text[:180],
                )
                break

    return AiPostAnalysisPayload(
        message_id=event.message_id,
        conversation_id=event.room_id,
        thread_id=matched_thread_id,
        thread_confidence=thread_conf,
        clarification=clarification,
        tracked_state=tracked,
    )


async def analyze_message_post(event: UnifiedMessageEvent) -> AiPostAnalysisPayload:
    """Run Luồng 2 analysis (LLM structured JSON with heuristic fallback)."""
    t0 = time.perf_counter()
    open_threads = await bridge_store.get_open_threads(event.room_id)
    active_states = await bridge_store.get_active_tracked_states(event.room_id)

    try:
        parsed, usage_meta = await call_post_analysis_llm(
            raw_content=event.raw_content,
            recent_messages=event.recent_messages,
            open_threads=open_threads,
            active_states=active_states,
        )
        clar_raw = parsed.get("clarification") or {}
        st_raw = parsed.get("tracked_state") or {}
        evidence = str(st_raw.get("evidence_quote") or "")
        # Enforce grounding: evidence_quote must appear in raw_content (fallback to raw snippet)
        if st_raw.get("detected") and (not evidence or evidence.lower() not in event.raw_content.lower()):
            evidence = event.raw_content.strip()[:180]

        return AiPostAnalysisPayload(
            message_id=event.message_id,
            conversation_id=event.room_id,
            thread_id=parsed.get("thread_id"),
            thread_confidence=parsed.get("thread_confidence"),
            clarification=ClarificationPayload(
                detected=bool(clar_raw.get("detected", False)),
                reason=clar_raw.get("reason") if clar_raw.get("reason") in ("AMBIGUOUS", "MULTI_MEANING") else None,
                options=list(clar_raw.get("options") or [])[:4],
            ),
            tracked_state=TrackedStatePayload(
                detected=bool(st_raw.get("detected", False)),
                state_type=st_raw.get("state_type")
                if st_raw.get("state_type") in ("SCHEDULE", "DEAL", "TASK", "DECISION")
                else None,
                subject=st_raw.get("subject"),
                value=st_raw.get("value") if isinstance(st_raw.get("value"), dict) else {},
                confidence=float(st_raw.get("confidence") or 0.0),
                evidence_quote=evidence,
            ),
            usage=PostAnalysisUsagePayload(
                task="STATE_EXTRACT",
                provider=usage_meta["provider"],
                model=usage_meta["model"],
                input_tokens=usage_meta["input_tokens"],
                output_tokens=usage_meta["output_tokens"],
                cost_usd=usage_meta["cost_usd"],
                latency_ms=max(1, int((time.perf_counter() - t0) * 1000)),
            ),
        )
    except Exception as exc:
        logger.debug("Post-analysis LLM unavailable (%s), using heuristic analyzer", exc)
        return _heuristic_post_analysis(event, open_threads)


async def run_post_analysis_and_callback(event: UnifiedMessageEvent) -> None:
    """Background task: run Luồng 2 and POST result to NestJS callback_url."""
    if not event.callback_url:
        return
    try:
        payload = await analyze_message_post(event)
        settings = get_settings()
        headers = {"Content-Type": "application/json"}
        if settings.internal_api_secret:
            headers["X-Internal-Secret"] = settings.internal_api_secret
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                event.callback_url,
                headers=headers,
                json=payload.model_dump(mode="json"),
            )
            if resp.status_code >= 400:
                logger.warning("Post-analysis callback returned %s: %s", resp.status_code, resp.text[:200])
    except Exception as exc:
        logger.warning("Post-analysis background callback failed for %s: %s", event.message_id, exc)
