"""BM-01: Benchmark Scorers (BLEU-4), Cost Ceiling (< $0.005/turn), and Cascade Router."""

from __future__ import annotations

import time

import pytest

from eval.linguachat_eval import compute_bleu_4
from src.config import get_settings
from src.services.llm import get_llm
from src.services.translation_llm import MODEL_PRICING_PER_1K, estimate_cost_usd


def test_bm01_bleu4_mathematical_accuracy_and_multilingual_cjk():
    # Exact match = 1.0 across Vietnamese, English, Japanese, German
    assert compute_bleu_4(
        "Lô xe VF8 đã về cảng Hải Phòng sáng nay.",
        "Lô xe VF8 đã về cảng Hải Phòng sáng nay.",
    ) == 1.0
    assert compute_bleu_4(
        "ブレーキパッドのスペアパーツを同梱しました。",
        "ブレーキパッドのスペアパーツを同梱しました。",
    ) == 1.0

    # Complete mismatch = 0.0
    assert compute_bleu_4("căn góc tầng năm", "brake pads container") == 0.0
    assert compute_bleu_4("", "reference text") == 0.0

    # Short sentence (< 4 tokens) handles max_n gracefully
    assert compute_bleu_4("chốt giá", "chốt giá") == 1.0

    # Brevity penalty penalizes overly short candidate even if all words match reference
    short_bleu = compute_bleu_4("vehicle shipment", "The VF8 vehicle shipment arrived at Haiphong port today")
    assert 0.0 < short_bleu < 0.35

    # Speed micro-benchmark: 1,000 multilingual BLEU-4 evaluations must complete in < 200ms
    t0 = time.perf_counter()
    for _ in range(1000):
        compute_bleu_4(
            "The VF8 vehicle shipment arrived at Hai Phong port this morning.",
            "The VF8 vehicle shipment arrived at Haiphong port this morning.",
        )
    elapsed_ms = (time.perf_counter() - t0) * 1000
    assert elapsed_ms < 200.0, f"BLEU-4 scorer too slow: {elapsed_ms:.2f}ms for 1000 pairs"


@pytest.mark.parametrize(
    "model_name",
    [
        "gpt-4o-mini",
        "gemini-2.0-flash",
        "gemini-2.0-flash-lite",
        "gemini-2.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
    ],
)
def test_bm01_cost_budget_ceiling_under_max_load(model_name: str):
    """Constitution §I & 005 FR-007: default models MUST stay < $0.005/turn even at max input + 1 retry."""
    assert model_name in MODEL_PRICING_PER_1K

    # Max input: 5,000 chars message (~1,500 tokens) + 6*400 context (~700 tokens) + system prompt (~350 tokens) = ~2,550 in, ~500 out
    single_pass_cost = estimate_cost_usd(model_name, input_tokens=2550, output_tokens=500)
    worst_case_with_one_repair = round(single_pass_cost * 2, 6)

    assert single_pass_cost < 0.005, f"{model_name} single pass ${single_pass_cost} >= $0.005"
    assert worst_case_with_one_repair < 0.005, (
        f"{model_name} with 1-Retry Repair ${worst_case_with_one_repair} >= $0.005 budget ceiling"
    )


def test_bm01_cascade_router_anti_self_preference_and_zero_temp(monkeypatch: pytest.MonkeyPatch):
    """Ensure LLM-as-a-Judge never uses the same model as Generator and enforces temperature=0.0."""
    monkeypatch.setenv("OPENAI_API_KEY", "sk-benchmark-test")
    monkeypatch.setenv("MODEL_CLASSIFY", "gpt-4o-mini")
    monkeypatch.setenv("MODEL_GENERATE", "gpt-4o")
    monkeypatch.setenv("MODEL_JUDGE", "gpt-4o")
    get_settings.cache_clear()

    with pytest.raises(ValueError, match="self-preference"):
        get_llm("judge")

    monkeypatch.setenv("MODEL_JUDGE", "gpt-4o-mini")
    get_settings.cache_clear()
    settings = get_settings()
    settings.llm_temperature = 0.85

    assert get_llm("judge").temperature == 0.0
    assert get_llm("classify").temperature == 0.0
    assert get_llm("generate").temperature == 0.85
