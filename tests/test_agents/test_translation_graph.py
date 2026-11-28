"""Unit tests for LinguaChat LangGraph Luồng 1 & Luồng 2 (mock-first, $0 token)."""

from __future__ import annotations

import asyncio

import pytest

from src.agents.translation_graph import (
    analyze_message_post,
    build_translation_graph,
    detect_language,
)
from src.models.bridge_schemas import UnifiedMessageEvent
from src.services.privacy_safety import (
    inspect_message_safety,
    is_non_linguistic,
    mask_pii_reversible,
    unmask_pii_reversible,
)


def test_detect_language_multilingual_and_und():
    assert detect_language("Lô xe VF8 đã về cảng Hải Phòng.") == "vi"
    assert detect_language("chot gia nha anh") == "vi"
    assert detect_language("The 40ft container arrived at Haiphong port.") == "en"
    assert detect_language("ブレーキパッドのスペアパーツを同梱しました。") == "ja"
    assert detect_language("Der Hochvolt-Kabelbaum ist fertig.") == "de"
    assert detect_language("123456") == "und"
    assert detect_language("👍👍🔥") == "und"
    assert is_non_linguistic("https://example.com/file.pdf") is True


def test_reversible_pii_and_safety():
    raw = "Chuyển khoản qua thẻ 4111-2222-3333-4444 và CCCD 001234567890"
    masked, mapping = mask_pii_reversible(raw)
    assert "4111-2222-3333-4444" not in masked
    assert "001234567890" not in masked
    assert unmask_pii_reversible(masked, mapping) == raw

    assert inspect_message_safety("Click https://login-verify.evil.com/auth") is not None
    assert inspect_message_safety("Lô xe VF8 đã về cảng Hải Phòng.") is None


@pytest.mark.asyncio
async def test_translation_graph_llm_success_with_pii_roundtrip():
    async def fake_llm(text, source_lang, target_lang, recent_messages=None, glossary=None):
        return {
            "translated_text": f"[{target_lang}] {text}",
            "provider": "google",
            "model_name": "gemini-2.0-flash",
            "input_tokens": 50,
            "output_tokens": 20,
            "cost_usd": 0.000013,
        }

    graph = build_translation_graph(llm_fn=fake_llm)
    event = UnifiedMessageEvent(
        room_id="conv-1",
        message_id="msg-1",
        sender_id="u1",
        sender_name="An",
        raw_content="Xác nhận CCCD 001234567890 cho lô xe VF8.",
        target_langs=["en", "vi"],
        recent_messages=["Anh kiểm tra giúp em nhé."],
    )
    state = await graph.ainvoke({"event": event})
    assert state["detected_lang"] == "vi"
    assert len(state["translations"]) == 1  # 'vi' filtered out
    item = state["translations"][0]
    assert item.target_lang == "en"
    assert item.engine == "LLM"
    assert item.status == "OK"
    assert "001234567890" in (item.translated_text or "")
    assert item.usage is not None and item.usage.cost_usd > 0


@pytest.mark.asyncio
async def test_translation_graph_timeout_routes_to_fallback_mt():
    async def slow_llm(**kwargs):
        await asyncio.sleep(0.05)
        raise TimeoutError("LLM timeout 1.5s")

    async def fake_fallback(text, source_lang, target_lang, glossary=None):
        return f"FALLBACK:{target_lang}:{text}"

    graph = build_translation_graph(llm_fn=slow_llm, fallback_fn=fake_fallback)
    event = UnifiedMessageEvent(
        room_id="conv-2",
        message_id="msg-2",
        sender_id="u1",
        sender_name="An",
        raw_content="Bên xưởng đã kiểm tra cụm chassis VF8 chưa?",
        target_langs=["en"],
    )
    state = await graph.ainvoke({"event": event})
    item = state["translations"][0]
    assert item.engine == "MT_FALLBACK"
    assert item.source == "fallback"
    assert item.status == "FALLBACK"
    assert item.usage is not None and item.usage.cost_usd == 0.0


@pytest.mark.asyncio
async def test_translation_graph_both_fail_returns_failed_status():
    async def broken_llm(**kwargs):
        raise RuntimeError("LLM down")

    async def broken_fallback(**kwargs):
        raise RuntimeError("MT down")

    graph = build_translation_graph(llm_fn=broken_llm, fallback_fn=broken_fallback)
    event = UnifiedMessageEvent(
        room_id="conv-3",
        message_id="msg-3",
        sender_id="u1",
        sender_name="An",
        raw_content="Lô xe đã về cảng Hải Phòng.",
        target_langs=["en"],
    )
    state = await graph.ainvoke({"event": event})
    item = state["translations"][0]
    assert item.status == "FAILED"
    assert item.translated_text is None


@pytest.mark.asyncio
async def test_post_analysis_heuristic_ambiguity_and_temporal_state():
    amb_event = UnifiedMessageEvent(
        room_id="conv-4",
        message_id="msg-4",
        sender_id="u1",
        sender_name="An",
        raw_content="Chốt phương án kia đi anh nhé",
        target_langs=["en"],
    )
    amb_res = await analyze_message_post(amb_event)
    assert amb_res.clarification is not None
    assert amb_res.clarification.detected is True
    assert amb_res.clarification.reason == "AMBIGUOUS"

    state_event = UnifiedMessageEvent(
        room_id="conv-4",
        message_id="msg-5",
        sender_id="u2",
        sender_name="Bình",
        raw_content="Lịch bàn giao lô xe VF8 dời sang 16:00 chiều nay nhé.",
        target_langs=["en"],
    )
    st_res = await analyze_message_post(state_event)
    assert st_res.tracked_state is not None
    assert st_res.tracked_state.detected is True
    assert st_res.tracked_state.state_type == "SCHEDULE"
    assert "16:00" in st_res.tracked_state.evidence_quote
