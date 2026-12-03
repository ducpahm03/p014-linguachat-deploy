"""BM-05: Writing Copilot Harness Gates & Task T019 Golden Benchmark Contract (SC-001, SC-002, SC-003)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from src.agents.writing_harness import _verify_draft_output, build_writing_harness_graph
from src.models.bridge_schemas import InternalWritingAssistRequest, WritingOptions

ROOT = Path(__file__).resolve().parents[2]
GOLDEN_WC_PATH = ROOT / "eval" / "datasets" / "writing_copilot_golden.json"


def test_bm05_post_verifier_catches_numeric_drop_glossary_miss_and_pii_drop():
    glossary = [{"term_id": "g1", "source_term": "khung gầm", "target_term": "chassis"}]
    pii_map = {"<CARD_1>": "4111-2222-3333-4444"}
    masked = "Please check 2 khung gầm issues for card <CARD_1> at 16:00"

    # Bad output drops '2', drops '<CARD_1>', misses 'chassis', and only gives 1 variant
    bad_parsed = {
        "corrected_text": "Please check the vehicle frame issues at 16:00.",
        "variants": {"only_one": "Check frame at 16:00."},
    }
    errors = _verify_draft_output(bad_parsed, masked, pii_map, glossary)
    assert any("variants" in e for e in errors)
    assert any("<CARD_1>" in e for e in errors)
    assert any("'2'" in e for e in errors)
    assert any("chassis" in e for e in errors)

    # Valid output passes with 0 errors
    good_parsed = {
        "corrected_text": "Please inspect the 2 chassis issues for card <CARD_1> at 16:00.",
        "variants": {
            "natural": "Could you check the 2 chassis issues for card <CARD_1> at 16:00?",
            "concise": "Inspect 2 chassis issues for <CARD_1> at 16:00.",
        },
    }
    assert _verify_draft_output(good_parsed, masked, pii_map, glossary) == []


@pytest.mark.asyncio
async def test_bm05_double_verifier_violation_falls_back_safely_to_zero_cost_fallback():
    """If both Pass 1 and Repair Pass 2 violate hard gates, Harness MUST route to deterministic fallback."""
    calls = 0

    async def stubborn_bad_llm(**_kwargs):
        nonlocal calls
        calls += 1
        # Drops <CCCD_1> and misses mandatory glossary 'corner unit' on both passes
        return (
            {
                "corrected_text": "We booked the apartment on floor 12.",
                "back_translation": "Chúng tôi đã đặt căn hộ tầng 12.",
                "variants": {"a": "Option A", "b": "Option B"},
                "edits": [],
                "is_already_natural": False,
            },
            {"provider": "google", "model": "gemini-3.5-flash-lite", "input_tokens": 60, "output_tokens": 20, "cost_usd": 0.00002},
        )

    async def fake_fallback(text: str, source_lang: str, target_lang: str, glossary=None, **_kwargs):
        return f"We booked the corner unit on floor 12 for {text}" if "<CCCD_1>" not in text else text

    async def fake_glossary(**_kwargs):
        return [{"term_id": "g-re-1", "source_term": "căn góc", "target_term": "corner unit"}]

    graph = build_writing_harness_graph(
        llm_fn=stubborn_bad_llm,
        fallback_fn=fake_fallback,
        glossary_fn=fake_glossary,
    )
    req = InternalWritingAssistRequest(
        room_id="conv-bm05",
        message_id="wa-bm05-1",
        sender_id="u1",
        sender_name="An",
        raw_content="We book căn góc floor 12 for CCCD 012345678901",
        target_langs=["en"],
        writing_options=WritingOptions(native_lang="vi", tone="professional", domain="REAL_ESTATE"),
    )
    out = await graph.ainvoke({"request": req})
    wa = out["response"].writing_assist

    assert calls == 2  # Exactly 1 initial + 1 repair retry, no infinite loop
    assert wa.source == "fallback"
    assert "corner unit" in wa.corrected_text.lower()
    assert "012345678901" in wa.corrected_text
    assert out["response"].translations[0].usage.cost_usd == 0.0


@pytest.mark.asyncio
async def test_bm05_golden_dataset_and_eval_runner_contract_t019():
    """T019 Contract Gate: validates writing_copilot_golden.json distribution & offline benchmark pass rates."""
    assert GOLDEN_WC_PATH.exists(), f"Missing T019 dataset at {GOLDEN_WC_PATH}"
    data = json.loads(GOLDEN_WC_PATH.read_text(encoding="utf-8"))

    cases = data.get("cases", [])
    assert len(cases) >= 20, f"SC-001 requires >= 20 total benchmark cases, found {len(cases)}"

    code_switch = [c for c in cases if c.get("category") == "code_switching"]
    assert len(code_switch) >= 15, f"SC-002 requires >= 15 code-switching Glossary cases, found {len(code_switch)}"

    vi_to_en = [c for c in code_switch if c["native_lang"] == "vi" and c["target_lang"] == "en"]
    en_to_vi = [c for c in code_switch if c["target_lang"] == "vi"]
    assert len(vi_to_en) >= 8, f"SC-002 requires >= 8 vi->en mixed cases, found {len(vi_to_en)}"
    assert len(en_to_vi) >= 7, f"SC-002 requires >= 7 en->vi mixed cases, found {len(en_to_vi)}"

    by_domain = {d: sum(1 for c in code_switch if c.get("domain") == d) for d in ("AUTOMOTIVE", "REAL_ESTATE", "GENERAL")}
    for domain, count in by_domain.items():
        assert count >= 5, f"SC-002 requires >= 5 {domain} cases, found {count}"

    pii_cases = data.get("pii_and_security_cases", [])
    pii_types = {c.get("subtype") for c in pii_cases}
    assert {"CARD", "CCCD", "SECRET", "UNCERTAIN_PASSWORD", "PROMPT_INJECTION"}.issubset(pii_types)

    # Run T019 evaluation runner in deterministic mock/offline mode ($0 token)
    from eval.writing_copilot_eval import run_writing_copilot_eval

    summary = await run_writing_copilot_eval(use_mock=True, write_report=False)
    assert summary["total_cases"] >= 20
    assert summary["sc001_p95_ms"] < 2000
    assert summary["sc001_avg_cost_usd"] < 0.005
    assert summary["sc002_glossary_rate"] == 100.0
    assert summary["sc003_pii_and_injection_rate"] == 100.0
