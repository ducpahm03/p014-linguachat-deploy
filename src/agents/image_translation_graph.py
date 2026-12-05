"""LangGraph pipeline for 007-image-translation.

ocr → guardrail_and_filter → retrieve_glossary → translate_blocks → fallback_mt → finalize

- OCR runs once per image (cached by sha256, reused across target languages).
- Each block goes through the same guards as text messages (FR-017): language
  detection, reversible PII masking, phishing/unsafe-speech screening.
- VIP: glossary + ONE batch LLM call under ``llm_timeout_seconds`` (constitution §II);
  missing blocks go to fallback MT one by one. Guest: free MT only, no glossary (FR-016).
- The image itself never leaves this call; logs carry counts and sha256[:12] only.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import time
from collections import Counter
from collections.abc import Awaitable, Callable
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from src.agents.translation_graph import detect_language
from src.config import get_settings
from src.models.image_schemas import (
    BoundingBox,
    ImageTranslateRequest,
    ImageTranslationResult,
    ImageUsage,
    InternalImageTranslationResponse,
    TextBlock,
    build_internal_response,
    derive_result_status,
)
from src.services import image_cache
from src.services.bridge_store import bridge_store
from src.services.ocr import OcrBlock, OcrEngine, get_ocr_engine
from src.services.ocr.fixture_engine import reference_translation
from src.services.ocr.preprocess import decode_and_prepare
from src.services.privacy_safety import (
    INJECTION_WARNING,
    detect_prompt_injection,
    inspect_message_safety,
    mask_pii_reversible,
    unmask_pii_reversible,
)
from src.services.translation_llm import (
    _has_usable_key,
    call_fallback_mt,
    max_block_translation_len,
    translate_blocks_with_llm,
)

logger = logging.getLogger("linguachat.image_translation")

# Module-level seam so tests/eval can monkeypatch the glossary lookup like the LLM/MT calls.
retrieve_glossary_terms = bridge_store.retrieve_glossary_terms

LlmFn = Callable[..., Awaitable[dict[str, Any]]]
FallbackFn = Callable[..., Awaitable[str]]
GlossaryFn = Callable[..., Awaitable[list[dict[str, str]]]]

_FALLBACK_CONCURRENCY = 8  # không bắn 50 request MT cùng lúc từ một ảnh
_REAL_FALLBACK_MT = call_fallback_mt


def _offline_mock_mode(ocr_engine_name: str) -> bool:
    """T064/SC-008: fixture OCR and no usable LLM key (outside production) → deterministic, network-free run."""
    settings = get_settings()
    if ocr_engine_name != "fixture" or settings.app_env == "production":
        return False
    keys = (settings.gemini_api_key, settings.openrouter_api_key, settings.openai_api_key, settings.anthropic_api_key)
    return not any(_has_usable_key(k) for k in keys)


def _mock_translate_blocks(blocks: list[str], target_lang: str) -> dict[int, str]:
    """Ground-truth reference for known fixture blocks, otherwise a tagged echo."""
    return {i: reference_translation(t, target_lang) or f"[{target_lang}] {t}" for i, t in enumerate(blocks)}


class ImageTranslationState(TypedDict, total=False):
    request: ImageTranslateRequest
    image_bytes: bytes
    sha256: str
    width: int
    height: int
    ocr_engine_name: str
    total_blocks: int
    ocr_blocks: list[OcrBlock]
    langs: list[str]
    needs: list[bool]
    masked_by_index: dict[int, str]
    pii_maps: dict[int, dict[str, str]]
    safety_by_index: dict[int, str | None]
    injection_indices: list[int]
    glossary: list[dict[str, str]]
    glossary_term_ids: list[str]
    translations_by_index: dict[int, tuple[str, str]]  # index -> (text, source)
    failed_indices: list[int]
    usage: ImageUsage | None
    result: ImageTranslationResult


def _assign_languages(texts: list[str]) -> list[str]:
    """detect_language per block; one-word ASCII tokens and bare-Han blocks follow the image's dominant language."""
    # Chữ in hoa trong ảnh (tiêu đề, biển báo): regex dấu tiếng Việt của detect_language chỉ có chữ thường.
    raw = [detect_language(t.lower()) for t in texts]
    weak = [lang != "und" and len(t.split()) == 1 and t.isascii() for t, lang in zip(texts, raw)]
    strong = [lang for lang, w in zip(raw, weak) if not w and lang != "und"]
    dominant = Counter(strong).most_common(1)[0][0] if strong else None
    out: list[str] = []
    for lang, w in zip(raw, weak):
        if dominant and (w or (lang == "zh" and dominant == "ja")):
            out.append(dominant)
        else:
            out.append(lang)
    return out


def build_image_translation_graph(
    *,
    llm_fn: LlmFn | None = None,
    fallback_fn: FallbackFn | None = None,
    glossary_fn: GlossaryFn | None = None,
    ocr_engine: OcrEngine | None = None,
):
    async def ocr_node(state: ImageTranslationState) -> dict[str, Any]:
        req = state["request"]
        sha = state["sha256"]
        cached = await image_cache.get_ocr(sha)
        if cached is not None:
            blocks = [
                OcrBlock(
                    text=b["text"],
                    bbox=BoundingBox(**b["bbox"]),
                    confidence=b["confidence"],
                    lang_hint=b.get("lang_hint"),
                )
                for b in cached["blocks"]
            ]
            width, height, engine_name = cached["width"], cached["height"], cached["ocr_engine"]
        else:
            prepared = await asyncio.to_thread(decode_and_prepare, state["image_bytes"], req.mime_type)
            engine = ocr_engine or get_ocr_engine()
            result = await engine.recognize(prepared)
            blocks, engine_name = result.blocks, result.engine_name
            width, height = prepared.width, prepared.height
            await image_cache.set_ocr(
                sha,
                {
                    "blocks": [
                        {
                            "text": b.text,
                            "bbox": b.bbox.model_dump(),
                            "confidence": b.confidence,
                            "lang_hint": b.lang_hint,
                        }
                        for b in blocks
                    ],
                    "width": width,
                    "height": height,
                    "total_blocks": len(blocks),
                    "ocr_engine": engine_name,
                },
                ttl_seconds=req.cache_ttl_seconds,
            )
        max_blocks = get_settings().image_max_blocks  # FR-019: chỉ xử lý 50 đoạn đầu theo thứ tự đọc
        return {
            "ocr_blocks": blocks[:max_blocks],
            "total_blocks": len(blocks),
            "width": width,
            "height": height,
            "ocr_engine_name": engine_name,
        }

    async def guardrail_and_filter_node(state: ImageTranslationState) -> dict[str, Any]:
        target = state["request"].target_lang
        texts = [b.text for b in state["ocr_blocks"]]
        langs = _assign_languages(texts)
        masked: dict[int, str] = {}
        maps: dict[int, dict[str, str]] = {}
        safety: dict[int, str | None] = {}
        injections: list[int] = []
        for i, text in enumerate(texts):
            masked[i], maps[i] = mask_pii_reversible(text)
            safety[i] = inspect_message_safety(text)
            if detect_prompt_injection(text):
                # US3-AS2: chỉ thị nhắm vào AI không bao giờ tới LLM; MT dịch nó như văn bản thường.
                injections.append(i)
                safety[i] = safety[i] or INJECTION_WARNING
        needs = [lang not in ("und", target) for lang in langs]
        return {
            "langs": langs,
            "needs": needs,
            "masked_by_index": masked,
            "pii_maps": maps,
            "safety_by_index": safety,
            "injection_indices": injections,
        }

    async def retrieve_glossary_node(state: ImageTranslationState) -> dict[str, Any]:
        req = state["request"]
        if req.tier != "vip":
            return {"glossary": [], "glossary_term_ids": []}
        fn = glossary_fn or retrieve_glossary_terms
        by_lang: dict[str, list[str]] = {}
        for i, need in enumerate(state["needs"]):
            if need:
                by_lang.setdefault(state["langs"][i], []).append(state["masked_by_index"][i])
        merged: dict[str, dict[str, str]] = {}
        for lang, chunks in by_lang.items():
            try:
                terms = await fn("\n".join(chunks), lang, req.target_lang)
            except Exception as exc:
                logger.warning("Glossary lookup failed for image: %s", type(exc).__name__)
                terms = []
            for t in terms or []:
                merged.setdefault(str(t.get("term_id") or t.get("source_term")), t)
        glossary = list(merged.values())
        return {"glossary": glossary, "glossary_term_ids": [str(t["term_id"]) for t in glossary if t.get("term_id")]}

    async def translate_blocks_node(state: ImageTranslationState) -> dict[str, Any]:
        req = state["request"]
        blocked = set(state.get("injection_indices") or [])
        indices = [i for i, need in enumerate(state["needs"]) if need and i not in blocked]
        if req.tier != "vip" or not indices:
            return {"translations_by_index": {}, "usage": None}
        fn = llm_fn or translate_blocks_with_llm
        try:
            out = await asyncio.wait_for(
                fn(
                    blocks=[state["masked_by_index"][i] for i in indices],
                    source_langs=[state["langs"][i] for i in indices],
                    target_lang=req.target_lang,
                    glossary=state.get("glossary") or None,
                ),
                timeout=get_settings().llm_timeout_seconds,
            )
        except Exception as exc:  # timeout, provider error → toàn bộ đi fallback (không bao giờ 500)
            logger.warning("Image batch LLM failed (%s); falling back per block", type(exc).__name__)
            return {"translations_by_index": {}, "usage": None}

        source = "mock" if out.get("provider") == "mock" else "llm"
        by_local = out.get("by_index") or {}
        if source == "mock" and _offline_mock_mode(state["ocr_engine_name"]):
            by_local = _mock_translate_blocks([state["masked_by_index"][i] for i in indices], req.target_lang)
        translations: dict[int, tuple[str, str]] = {}
        for k, v in by_local.items():
            if not (str(k).lstrip("-").isdigit() and 0 <= int(k) < len(indices) and isinstance(v, str) and v.strip()):
                continue
            i = indices[int(k)]
            if len(v.strip()) > max_block_translation_len(state["masked_by_index"][i]):
                continue  # đầu ra bất thường (dài quá mức) → đoạn này đi fallback MT
            translations[i] = (v.strip(), source)
        if source == "mock":  # không có lượt gọi LLM thật → không có chi phí để ghi
            return {"translations_by_index": translations, "usage": None}
        usage = ImageUsage(
            provider=str(out.get("provider") or "unknown"),
            model=str(out.get("model_name") or "unknown"),
            input_tokens=int(out.get("input_tokens") or 0),
            output_tokens=int(out.get("output_tokens") or 0),
            cost_usd=float(out.get("cost_usd") or 0.0),
        )
        return {"translations_by_index": translations, "usage": usage}

    async def fallback_mt_node(state: ImageTranslationState) -> dict[str, Any]:
        req = state["request"]
        is_guest = req.tier != "vip"
        fn = fallback_fn or call_fallback_mt
        done = dict(state.get("translations_by_index") or {})
        pending = [i for i, need in enumerate(state["needs"]) if need and i not in done]
        if not pending:
            return {"translations_by_index": done, "failed_indices": []}

        glossary = None if is_guest else (state.get("glossary") or None)
        sem = asyncio.Semaphore(_FALLBACK_CONCURRENCY)

        # SC-008: offline mock replaces only the real network MT (injected/patched doubles still run).
        if fn is _REAL_FALLBACK_MT and _offline_mock_mode(state["ocr_engine_name"]):
            mocked = _mock_translate_blocks([state["masked_by_index"][i] for i in pending], req.target_lang)
            for k, i in enumerate(pending):
                done[i] = (mocked[k], "free_mt" if is_guest else "mock")
            return {"translations_by_index": done, "failed_indices": []}

        async def one(i: int) -> tuple[int, str | None]:
            async with sem:
                try:
                    text = await fn(state["masked_by_index"][i], state["langs"][i], req.target_lang, glossary=glossary)
                except Exception as exc:
                    logger.warning("Image fallback MT failed for a block: %s", type(exc).__name__)
                    return i, None
                return i, text if isinstance(text, str) and text.strip() else None

        failed: list[int] = []
        for i, text in await asyncio.gather(*(one(i) for i in pending)):
            if text is None:
                failed.append(i)
            else:
                done[i] = (text, "free_mt" if is_guest else "fallback")
        return {"translations_by_index": done, "failed_indices": failed}

    async def finalize_node(state: ImageTranslationState) -> dict[str, Any]:
        req = state["request"]
        low = get_settings().image_low_confidence  # FR-019
        translations = state.get("translations_by_index") or {}
        is_guest = req.tier != "vip"
        blocks: list[TextBlock] = []
        for i, ocr in enumerate(state["ocr_blocks"]):
            need = state["needs"][i]
            mapping = state["pii_maps"][i]
            if not need:
                translated, source, status = None, "none", "SKIPPED"
            elif i in translations:
                text, source = translations[i]
                translated = unmask_pii_reversible(text, mapping)
                status = "FALLBACK" if source == "fallback" else "OK"
            else:
                translated, status = None, "FAILED"
                source = "free_mt" if is_guest else "fallback"
            blocks.append(
                TextBlock(
                    index=i,
                    original_text=ocr.text,
                    source_lang=state["langs"][i],
                    bbox=ocr.bbox,
                    confidence=max(0.0, min(1.0, ocr.confidence)),
                    low_confidence=ocr.confidence < low,
                    needs_translation=need,
                    translated_text=translated,
                    source=source,
                    status=status,
                    pii_masked=bool(mapping),
                    safety_warning=state["safety_by_index"][i],
                )
            )
        total = state["total_blocks"]
        truncated = total > len(blocks)
        usage = state.get("usage")
        if is_guest or not any(b.source in ("llm", "mock") for b in blocks):
            usage = None
        result = ImageTranslationResult(
            image_sha256=state["sha256"],
            target_lang=req.target_lang,
            tier=req.tier,
            status=derive_result_status(blocks, total_blocks=total, truncated=truncated),
            image_width=state["width"],
            image_height=state["height"],
            total_blocks=total,
            translated_blocks=len(blocks),
            truncated=truncated,
            blocks=blocks,
            ocr_engine=state["ocr_engine_name"],
            cached=False,
            latency_ms=0,
            usage=usage,
        )
        return {"result": result}

    g = StateGraph(ImageTranslationState)
    g.add_node("ocr", ocr_node)
    g.add_node("guardrail_and_filter", guardrail_and_filter_node)
    g.add_node("retrieve_glossary", retrieve_glossary_node)
    g.add_node("translate_blocks", translate_blocks_node)
    g.add_node("fallback_mt", fallback_mt_node)
    g.add_node("finalize", finalize_node)
    g.add_edge(START, "ocr")
    g.add_edge("ocr", "guardrail_and_filter")
    g.add_edge("guardrail_and_filter", "retrieve_glossary")
    g.add_edge("retrieve_glossary", "translate_blocks")
    g.add_edge("translate_blocks", "fallback_mt")
    g.add_edge("fallback_mt", "finalize")
    g.add_edge("finalize", END)
    return g.compile()


def _mark_cached(payload: dict[str, Any]) -> ImageTranslationResult:
    result = ImageTranslationResult.model_validate({**payload["result"], "cached": True, "usage": None})
    for b in result.blocks:
        if b.needs_translation and b.status in ("OK", "FALLBACK"):
            b.source = "cache"
    return result


async def translate_image(
    req: ImageTranslateRequest,
    *,
    llm_fn: LlmFn | None = None,
    fallback_fn: FallbackFn | None = None,
    glossary_fn: GlossaryFn | None = None,
    ocr_engine: OcrEngine | None = None,
) -> InternalImageTranslationResponse:
    """Full contract response: cache → dedupe → graph. Raises Invalid/TooLarge/OcrUnavailable errors."""
    start = time.perf_counter()
    data = req.decoded_image()
    sha = hashlib.sha256(data).hexdigest()
    target, tier = req.target_lang, req.tier

    hit = await image_cache.get_translation(sha, target, tier)
    if hit is not None:
        result = _mark_cached(hit)
        glossary_ids = list(hit.get("glossary_term_ids") or [])
    else:

        async def work() -> dict[str, Any]:
            graph = build_image_translation_graph(
                llm_fn=llm_fn, fallback_fn=fallback_fn, glossary_fn=glossary_fn, ocr_engine=ocr_engine
            )
            final = await graph.ainvoke({"request": req, "image_bytes": data, "sha256": sha})
            res: ImageTranslationResult = final["result"]
            payload = {
                "result": res.model_dump(mode="json", exclude={"cached", "latency_ms"}),
                "glossary_term_ids": final.get("glossary_term_ids") or [],
            }
            if not any(b.status == "FAILED" for b in res.blocks):  # không cache lỗi để lần sau thử lại
                cache_payload = {**payload, "result": {**payload["result"], "usage": None}}
                await image_cache.set_translation(sha, target, tier, cache_payload, ttl_seconds=req.cache_ttl_seconds)
            return payload

        payload = await image_cache.run_deduplicated(image_cache.translation_key(sha, target, tier), work)
        result = ImageTranslationResult.model_validate(payload["result"])
        glossary_ids = list(payload["glossary_term_ids"])

    result.latency_ms = int((time.perf_counter() - start) * 1000)
    _log_image_request(req.message_id, sha, len(data), result)
    return build_internal_response(req.message_id, result, glossary_term_ids=glossary_ids)


def _log_image_request(request_id: str, sha256: str, size_bytes: int, result: ImageTranslationResult) -> None:
    """FR-018: metadata only — never image bytes, OCR text, translations or PII."""
    sources = Counter(b.source for b in result.blocks)
    flagged = sum(1 for b in result.blocks if b.safety_warning)
    masked = sum(1 for b in result.blocks if b.pii_masked)
    logger.info(
        "image_translate message_id=%s sha=%s size_bytes=%d dims=%dx%d total_blocks=%d tier=%s status=%s "
        "sources=%s pii_masked_blocks=%d flagged_blocks=%d cached=%s latency_ms=%d cost_usd=%.6f",
        request_id,
        sha256[:12],
        size_bytes,
        result.image_width,
        result.image_height,
        result.total_blocks,
        result.tier,
        result.status,
        dict(sources),
        masked,
        flagged,
        result.cached,
        result.latency_ms,
        result.usage.cost_usd if result.usage else 0.0,
    )


async def run_image_translation(req: ImageTranslateRequest, **inject: Any) -> ImageTranslationResult:
    return (await translate_image(req, **inject)).image_translation
