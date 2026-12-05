"""BM-03: Luồng 1 SLA Benchmark — Timeout Cutoff, 50-Room Concurrency Burst, HITL < 10ms, Parallel Group Fanout."""

from __future__ import annotations

import asyncio
import time
from typing import Any

import pytest

from src.agents.translation_graph import build_translation_graph
from src.models.bridge_schemas import UnifiedMessageEvent
from src.services import translation_llm
from src.services.bridge_store import bridge_store


@pytest.mark.asyncio
async def test_bm03_llm_timeout_circuit_breaker_cuts_off_hung_provider(monkeypatch: pytest.MonkeyPatch):
    """Verify translate_with_llm strictly cuts off hung provider at timeout_sec without waiting for full hang."""
    monkeypatch.setenv("GEMINI_API_KEY", "fake-gemini-key")
    translation_llm.get_settings.cache_clear()

    async def hung_gemini(prompt: str, timeout_sec: float, json_mode: bool = False):
        await asyncio.sleep(2.0)  # Simulates 2.0s provider stall
        return "late output", 10, 10, 0.0001, "gemini-3.5-flash-lite"

    monkeypatch.setattr(translation_llm, "_call_gemini_raw", hung_gemini)

    t0 = time.perf_counter()
    with pytest.raises((TimeoutError, asyncio.TimeoutError)):
        await translation_llm.translate_with_llm(
            text="Lô xe VF8 đã về cảng.",
            source_lang="vi",
            target_lang="en",
            timeout_sec=0.08,  # Scaled 80ms budget in unit test to prove cutoff < 250ms (vs 2.0s hang)
        )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert elapsed_ms < 300.0, f"Circuit breaker failed to cut off hung LLM promptly ({elapsed_ms:.1f}ms)"


@pytest.mark.asyncio
async def test_bm03_concurrent_50_room_burst_with_explicit_fallback_and_p95_gate():
    """Constitution §I & §II: 50 concurrent rooms, 10% LLM timeouts -> 0 errors, explicit fallback, P95 within SLA."""

    async def simulated_llm(text: str, source_lang: str, target_lang: str, recent_messages=None, glossary=None) -> dict[str, Any]:
        # Rooms 0..44 succeed quickly (10-25ms); Rooms 45..49 timeout -> route to MT_FALLBACK
        if "TIMED_OUT_CASE" in text:
            await asyncio.sleep(0.03)
            raise TimeoutError("Simulated 1.5s LLM cutoff")
        await asyncio.sleep(0.015)
        return {
            "translated_text": f"[{target_lang}] {text}",
            "provider": "google",
            "model_name": "gemini-3.5-flash-lite",
            "input_tokens": 45,
            "output_tokens": 18,
            "cost_usd": 0.000013,
        }

    async def simulated_fallback(text: str, source_lang: str, target_lang: str, glossary=None) -> str:
        await asyncio.sleep(0.008)
        return f"[FALLBACK-{target_lang}] {text}"

    graph = build_translation_graph(llm_fn=simulated_llm, fallback_fn=simulated_fallback)

    events = [
        UnifiedMessageEvent(
            room_id=f"room-{i:02d}",
            message_id=f"msg-{i:02d}",
            sender_id=f"user-{i:02d}",
            sender_name="Sender",
            raw_content=(
                f"Lô xe VF8 phòng {i} TIMED_OUT_CASE" if i >= 45 else f"Lô xe VF8 phòng {i} đã cập cảng Hải Phòng."
            ),
            target_langs=["en"],
        )
        for i in range(50)
    ]

    async def _run_one(ev: UnifiedMessageEvent) -> tuple[dict[str, Any], float]:
        t0 = time.perf_counter()
        st = await graph.ainvoke({"event": ev})
        return st, (time.perf_counter() - t0) * 1000.0

    t_wall = time.perf_counter()
    outputs = await asyncio.gather(*(_run_one(ev) for ev in events))
    wall_ms = (time.perf_counter() - t_wall) * 1000.0

    assert len(outputs) == 50
    llm_ok = 0
    fallback_ok = 0
    latencies = []

    for idx, (st, lat_ms) in enumerate(outputs):
        latencies.append(lat_ms)
        item = st["translations"][0]
        if idx >= 45:
            assert item.engine == "MT_FALLBACK"
            assert item.source == "fallback"
            assert item.status == "FALLBACK"
            assert item.usage is not None and item.usage.cost_usd == 0.0
            fallback_ok += 1
        else:
            assert item.engine == "LLM"
            assert item.source == "llm"
            assert item.status == "OK"
            assert item.usage is not None and item.usage.cost_usd < 0.005
            llm_ok += 1

    p95_ms = sorted(latencies)[int(len(latencies) * 0.95) - 1]
    assert llm_ok == 45
    assert fallback_ok == 5
    assert p95_ms < 2000.0
    assert wall_ms < 1000.0, f"50-room async burst took too long ({wall_ms:.1f}ms) — check concurrency bottleneck"


@pytest.mark.asyncio
async def test_bm03_hitl_override_fast_path_under_10ms_skips_glossary_and_llm(monkeypatch: pytest.MonkeyPatch):
    """Constitution §I & FR-008: HITL Redis/in-memory hit MUST complete < 10ms and skip Glossary DB + LLM."""
    await bridge_store.set_hitl_override(
        conversation_id="room-hitl",
        source_lang="vi",
        target_lang="en",
        original_text="Căn góc tầng 12 đã cọc",
        new_translation="The 12th-floor corner unit deposit is confirmed.",
    )

    glossary_calls = 0
    llm_calls = 0

    async def spy_glossary(**_kwargs):
        nonlocal glossary_calls
        glossary_calls += 1
        return []

    async def spy_llm(**_kwargs):
        nonlocal llm_calls
        llm_calls += 1
        raise AssertionError("LLM must NOT be called on HITL cache hit")

    monkeypatch.setattr(bridge_store, "retrieve_glossary_terms", spy_glossary)
    graph = build_translation_graph(llm_fn=spy_llm)

    # Leading/trailing whitespace must still match per FR-008
    ev = UnifiedMessageEvent(
        room_id="room-hitl",
        message_id="msg-hitl-1",
        sender_id="u1",
        sender_name="An",
        raw_content="   Căn góc tầng 12 đã cọc   ",
        target_langs=["en"],
    )

    # Warm run + measured run
    t0 = time.perf_counter()
    st = await graph.ainvoke({"event": ev})
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    item = st["translations"][0]
    assert item.engine == "USER_EDIT"
    assert item.source == "user_edit"
    assert item.translated_text == "The 12th-floor corner unit deposit is confirmed."
    assert glossary_calls == 0
    assert llm_calls == 0
    assert elapsed_ms < 10.0, f"Local HITL override lookup exceeded 10ms SLA ({elapsed_ms:.2f}ms)"


@pytest.mark.asyncio
async def test_bm03_group_fanout_parallelism_and_same_lang_dedup():
    """FR-004: Group room drops sender's source language, deduplicates targets, and translates in parallel."""

    async def delayed_llm(text: str, source_lang: str, target_lang: str, **_kwargs):
        await asyncio.sleep(0.05)
        return {
            "translated_text": f"[{target_lang}] {text}",
            "provider": "google",
            "model_name": "gemini-3.5-flash-lite",
            "input_tokens": 20,
            "output_tokens": 10,
            "cost_usd": 0.00001,
        }

    graph = build_translation_graph(llm_fn=delayed_llm)
    ev = UnifiedMessageEvent(
        room_id="group-1",
        message_id="msg-g1",
        sender_id="u1",
        sender_name="An",
        raw_content="Điều phối 3 xe điện tại sảnh B lúc 8h sáng.",
        target_langs=["vi", "en", "ja", "EN", "de"],
    )

    t0 = time.perf_counter()
    st = await graph.ainvoke({"event": ev})
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    langs = [item.target_lang for item in st["translations"]]
    assert langs == ["en", "ja", "de"]
    # 3 targets at 50ms each sequentially would take >= 150ms; parallel gather finishes well under 130ms
    assert elapsed_ms < 135.0, f"Group target languages were not translated concurrently ({elapsed_ms:.1f}ms)"
