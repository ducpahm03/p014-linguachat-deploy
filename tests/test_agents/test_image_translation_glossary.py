"""T032 — US1: glossary on image blocks, reading-order batch prompt (FR-009), OCR reuse across targets."""

from __future__ import annotations

import json
import re

import pytest

from src.agents.image_translation_graph import run_image_translation
from src.config import get_settings
from src.services import translation_llm as tl
from src.services.ocr.fixture_engine import FixtureOcrEngine
from tests._image_helpers import FakeFallback, FakeGlossary, ground_truth, make_request

GLOSSARY = [{"term_id": "t-42", "source_term": "khung gầm", "target_term": "シャシー"}]
IMAGE = "vi_quotation_glossary.png"

pytestmark = pytest.mark.usefixtures("image_env")


def prompt_blocks(prompt: str) -> list[dict]:
    """The block array the US3 prompt embeds as JSON data inside <untrusted_data>."""
    data = prompt.split("<untrusted_data>")[1].split("</untrusted_data>")[0]
    return json.loads(data)["blocks"]


class SpyEngine(FixtureOcrEngine):
    def __init__(self):
        self.calls = 0

    async def recognize(self, prepared):
        self.calls += 1
        return await super().recognize(prepared)


@pytest.fixture
def gemini_prompt_spy(monkeypatch):
    """Real translate_blocks_with_llm + prompt builder; only the provider HTTP call is faked."""
    for k in ("OPENROUTER_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
        monkeypatch.setenv(k, "")
    monkeypatch.setenv("GEMINI_API_KEY", "g-real-looking-key-123")
    get_settings.cache_clear()
    prompts: list[str] = []
    refs = {b["text"]: b["references"] for b in ground_truth()[IMAGE]["blocks"]}

    async def fake_gemini(prompt, timeout_sec, json_mode=False):
        prompts.append(prompt)
        items = prompt_blocks(prompt)
        target = re.search(r"into (\w+)\.", prompt).group(1).lower()
        body = {"translations": [{"i": it["i"], "t": refs[it["text"]][target]} for it in items]}
        return json.dumps(body, ensure_ascii=False), 600, 180, 0.00031, "gemini-3.5-flash-lite"

    monkeypatch.setattr(tl, "_call_gemini_raw", fake_gemini)
    return prompts


async def test_glossary_term_reaches_prompt_and_translation(gemini_prompt_spy):
    res = await run_image_translation(
        make_request(IMAGE, target="ja"),
        fallback_fn=FakeFallback(),
        glossary_fn=FakeGlossary(GLOSSARY),
        ocr_engine=SpyEngine(),
    )
    assert len(gemini_prompt_spy) == 1  # one batch call for the whole image
    prompt = gemini_prompt_spy[0]
    assert "'khung gầm' => 'シャシー'" in prompt
    assert "シャシー" in (res.blocks[0].translated_text or "")
    assert {b.source for b in res.blocks} == {"llm"}
    assert res.usage is not None and res.usage.cost_usd == pytest.approx(0.00031)


async def test_prompt_lists_blocks_in_reading_order(gemini_prompt_spy):
    await run_image_translation(
        make_request(IMAGE, target="en"), fallback_fn=FakeFallback(), glossary_fn=FakeGlossary(), ocr_engine=SpyEngine()
    )
    items = prompt_blocks(gemini_prompt_spy[0])
    assert [it["text"] for it in items] == [b["text"] for b in ground_truth()[IMAGE]["blocks"]]
    assert [it["i"] for it in items] == [0, 1, 2]


async def test_other_target_language_reuses_ocr(gemini_prompt_spy):
    engine = SpyEngine()
    kw = dict(fallback_fn=FakeFallback(), glossary_fn=FakeGlossary(GLOSSARY), ocr_engine=engine)
    ja = await run_image_translation(make_request(IMAGE, target="ja"), **kw)
    en = await run_image_translation(make_request(IMAGE, target="en"), **kw)
    assert engine.calls == 1
    assert len(gemini_prompt_spy) == 2
    assert ja.blocks[0].translated_text != en.blocks[0].translated_text
    assert en.blocks[0].translated_text == "VF8 CHASSIS QUOTATION"
