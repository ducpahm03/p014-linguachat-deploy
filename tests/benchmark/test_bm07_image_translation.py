"""BM-07: image translation runs offline and deterministically; degrades without exceptions (007 US4, T061).

SC-008: fixture OCR + no LLM key → identical results on every run, no network.
FR-020/021: slow LLM → fallback for every block; OCR missing or too slow → OcrUnavailableError (→ 503).
"""

from __future__ import annotations

import asyncio
import json
import time

import httpx
import pytest

from src.agents.image_translation_graph import run_image_translation
from src.config import get_settings
from src.services import image_cache
from src.services.ocr import OcrUnavailableError
from src.services.ocr.tesseract_engine import TesseractOcrEngine
from src.services.translation_llm import estimate_cost_usd
from tests._image_helpers import FakeFallback, FakeGlossary, FakeLlm, ground_truth, make_request, png_bytes

LANGS = ("vi", "en", "ja")


@pytest.fixture(autouse=True)
def _offline(monkeypatch):
    monkeypatch.setenv("OCR_ENGINE", "fixture")
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    get_settings.cache_clear()
    image_cache.clear_memory()

    async def no_network(*_a, **_kw):
        raise RuntimeError("BM-07 must not touch the network")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", no_network)  # ASGI test client still works
    yield
    image_cache.clear_memory()
    get_settings.cache_clear()


def _cases() -> list[tuple[str, str]]:
    cases = []
    for name, img in sorted(ground_truth().items()):
        own = next((t for t in img.get("tags", []) if t in LANGS), "vi")
        cases.append((name, next(lang for lang in LANGS if lang != own)))
    return cases


async def _run_all() -> list[dict]:
    image_cache.clear_memory()
    out = []
    for name, target in _cases():
        res = await run_image_translation(make_request(name, target=target), glossary_fn=FakeGlossary())
        out.append(
            res.model_dump(mode="json", exclude={"latency_ms", "cached"}) | {"file": name, "_latency": res.latency_ms}
        )
    return out


async def test_three_offline_runs_are_identical_and_mocked():
    runs = [await _run_all() for _ in range(3)]
    strip = [[{k: v for k, v in r.items() if k != "_latency"} for r in run] for run in runs]
    dumps = [json.dumps(s, ensure_ascii=False, sort_keys=True) for s in strip]
    assert dumps[0] == dumps[1] == dumps[2]

    for r in strip[0]:
        assert r["ocr_engine"] == "fixture"
        assert r["usage"] is None
        needed = [b for b in r["blocks"] if b["needs_translation"]]
        assert all(b["source"] == "mock" and b["status"] == "OK" for b in needed), r["file"]


async def test_mock_uses_ground_truth_references_with_pii_restored():
    res = await run_image_translation(make_request("vi_contact_pii.png", target="en"), glossary_fn=FakeGlossary())
    refs = {b["text"]: b["references"]["en"] for b in ground_truth()["vi_contact_pii.png"]["blocks"]}
    for b in res.blocks:
        if b.needs_translation:
            assert b.translated_text == refs[b.original_text]
    assert "0912 345 678" in " ".join(b.translated_text or "" for b in res.blocks)


async def test_unknown_text_falls_back_to_tagged_mock():
    class OneBlock:
        async def recognize(self, prepared):
            from src.models.image_schemas import BoundingBox
            from src.services.ocr import OcrBlock, OcrResult

            blk = OcrBlock(
                text="Hello there my friend", bbox=BoundingBox(x=0, y=0, w=0.5, h=0.1), confidence=0.9, lang_hint=None
            )
            return OcrResult(blocks=[blk], engine_name="fixture")

    res = await run_image_translation(
        make_request(png_bytes((33, 21)), target="ja"), ocr_engine=OneBlock(), glossary_fn=FakeGlossary()
    )
    assert res.blocks[0].translated_text == "[ja] Hello there my friend"
    assert res.blocks[0].source == "mock"


async def test_p95_latency_under_mock():
    latencies = sorted(r["_latency"] for r in await _run_all())
    p95 = latencies[min(len(latencies) - 1, round(0.95 * (len(latencies) - 1)))]
    assert p95 <= 5000


async def test_average_cost_per_image_within_budget():
    class PricedLlm(FakeLlm):
        async def __call__(self, **kw):
            out = await super().__call__(**kw)
            in_tok = 400 + 60 * len(kw["blocks"])
            out_tok = 40 * len(kw["blocks"])
            out.update(
                input_tokens=in_tok,
                output_tokens=out_tok,
                cost_usd=estimate_cost_usd("gemini-3.5-flash-lite", in_tok, out_tok),
            )
            return out

    costs = []
    for name, target in _cases():
        res = await run_image_translation(
            make_request(name, target=target),
            llm_fn=PricedLlm(),
            fallback_fn=FakeFallback(),
            glossary_fn=FakeGlossary(),
        )
        costs.append(res.usage.cost_usd if res.usage else 0.0)
    assert sum(costs) / len(costs) <= 0.02


async def test_slow_llm_sends_every_block_to_fallback(monkeypatch):
    monkeypatch.setenv("LLM_TIMEOUT_SECONDS", "0.2")
    get_settings.cache_clear()
    fb = FakeFallback()
    start = time.perf_counter()
    res = await run_image_translation(
        make_request("vi_quotation_glossary.png", target="ja"),
        llm_fn=FakeLlm(delay=1.0),
        fallback_fn=fb,
        glossary_fn=FakeGlossary(),
    )
    assert time.perf_counter() - start < 1.0  # one timeout only, not a second one stacked on top
    assert {b.source for b in res.blocks} == {"fallback"}
    assert res.status == "OK" and res.usage is None


async def test_ocr_none_raises_unavailable(monkeypatch):
    monkeypatch.setenv("OCR_ENGINE", "none")
    get_settings.cache_clear()
    with pytest.raises(OcrUnavailableError):
        await run_image_translation(make_request(png_bytes((34, 21)), target="vi"), glossary_fn=FakeGlossary())


async def test_tesseract_timeout_raises_unavailable(monkeypatch):
    monkeypatch.setenv("IMAGE_OCR_TIMEOUT_SECONDS", "0.5")
    get_settings.cache_clear()

    def too_slow(self, prepared, timeout):
        time.sleep(1.0)
        return []

    monkeypatch.setattr(TesseractOcrEngine, "_recognize_sync", too_slow)
    with pytest.raises(OcrUnavailableError):
        await run_image_translation(
            make_request(png_bytes((35, 21)), target="vi"), ocr_engine=TesseractOcrEngine(), glossary_fn=FakeGlossary()
        )
    await asyncio.sleep(0.6)  # let the worker thread finish before the next test


@pytest.mark.parametrize("mode,expected", [("fixture", "fixture"), ("none", "none")])
async def test_health_reports_ocr_engine(client, monkeypatch, mode, expected):
    monkeypatch.setenv("OCR_ENGINE", mode)
    get_settings.cache_clear()
    body = (await client.get("/health")).json()
    assert body["status"] == "ok"
    assert body["ocr_engine"] == expected
