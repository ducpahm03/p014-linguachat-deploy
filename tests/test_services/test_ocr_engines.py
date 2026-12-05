"""T008 — OCR engines (Tesseract via monkeypatched pytesseract, fixture engine, engine selection R11)."""

from __future__ import annotations

import time

import pytest

from src.config import get_settings
from src.services import ocr as ocr_pkg
from src.services.ocr import OcrUnavailableError, get_ocr_engine
from src.services.ocr.fixture_engine import FixtureOcrEngine
from src.services.ocr.preprocess import decode_and_prepare
from src.services.ocr.tesseract_engine import TesseractOcrEngine, group_words, pick_tesseract_lang
from tests._image_helpers import fixture_bytes, ground_truth, png_bytes


@pytest.fixture(autouse=True)
def _fresh_settings():
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def _data(words: list[tuple]) -> dict[str, list]:
    """words: (block_num, par_num, text, conf, left, top, width, height)."""
    keys = ["block_num", "par_num", "text", "conf", "left", "top", "width", "height"]
    out: dict[str, list] = {k: [] for k in keys}
    out["line_num"] = []
    out["word_num"] = []
    for i, w in enumerate(words):
        for k, v in zip(keys, w):
            out[k].append(v)
        out["line_num"].append(1)
        out["word_num"].append(i + 1)
    return out


# --- group_words (pure) ---------------------------------------------------------------------------


def test_group_words_by_block_and_paragraph():
    data = _data(
        [
            (1, 1, "Báo", 96, 10, 10, 40, 20),
            (1, 1, "giá", 90, 55, 10, 40, 20),
            (1, 1, "", -1, 0, 0, 0, 0),
            (1, 1, "noise", -1, 0, 0, 5, 5),
            (2, 1, "Total", 40, 10, 100, 60, 20),
        ]
    )
    blocks = group_words(data, 200, 200)
    assert [b.text for b in blocks] == ["Báo giá", "Total"]
    assert blocks[0].confidence == pytest.approx(0.93)
    assert blocks[1].confidence == pytest.approx(0.40)
    b = blocks[0].bbox
    assert (b.x, b.y, b.w, b.h) == pytest.approx((0.05, 0.05, 0.425, 0.1))


def test_group_words_joins_cjk_without_spaces():
    data = _data([(1, 1, "本日", 90, 0, 0, 20, 20), (1, 1, "の", 90, 20, 0, 10, 20), (1, 1, "おすすめ", 90, 30, 0, 40, 20)])
    assert group_words(data, 100, 100)[0].text == "本日のおすすめ"


def test_group_words_reading_order_top_to_bottom_then_left_to_right():
    data = _data(
        [
            (1, 1, "right", 90, 500, 10, 50, 20),
            (2, 1, "left", 90, 10, 12, 50, 20),
            (3, 1, "below", 90, 10, 100, 50, 20),
        ]
    )
    assert [b.text for b in group_words(data, 600, 200)] == ["left", "right", "below"]


def test_group_words_bbox_stays_normalised():
    data = _data([(1, 1, "edge", 90, 590, 190, 30, 30)])
    b = group_words(data, 600, 200)[0].bbox
    assert 0 <= b.x <= 1 and 0 <= b.y <= 1
    assert b.x + b.w <= 1 and b.y + b.h <= 1


@pytest.mark.parametrize(
    "osd,lang",
    [
        ("Page number: 0\nScript: Latin\nScript confidence: 3.1\n", "vie+eng"),
        ("Script: Japanese\n", "jpn+eng"),
        ("Script: Han\n", "jpn+eng"),
        ("Script: Katakana\n", "jpn+eng"),
        ("garbage", "vie+eng"),
    ],
)
def test_pick_tesseract_lang_from_osd(osd, lang):
    assert pick_tesseract_lang(osd) == lang


# --- TesseractOcrEngine.recognize with monkeypatched pytesseract ---------------------------------


async def test_tesseract_recognize_uses_osd_language(monkeypatch):
    import pytesseract

    seen: dict = {}
    monkeypatch.setattr(pytesseract, "image_to_osd", lambda img, **kw: "Script: Japanese\n")

    def fake_data(img, lang=None, output_type=None, **kw):
        seen["lang"] = lang
        return _data([(1, 1, "本日", 92, 10, 10, 40, 20)])

    monkeypatch.setattr(pytesseract, "image_to_data", fake_data)
    result = await TesseractOcrEngine().recognize(decode_and_prepare(png_bytes((200, 100)), "image/png"))
    assert seen["lang"] == "jpn+eng"
    assert result.engine_name == "tesseract"
    assert [b.text for b in result.blocks] == ["本日"]


async def test_tesseract_osd_failure_defaults_to_vie_eng(monkeypatch):
    import pytesseract

    seen: dict = {}

    def boom(img, **kw):
        raise pytesseract.TesseractError(1, "Too few characters")

    def fake_data(img, lang=None, output_type=None, **kw):
        seen["lang"] = lang
        return _data([])

    monkeypatch.setattr(pytesseract, "image_to_osd", boom)
    monkeypatch.setattr(pytesseract, "image_to_data", fake_data)
    result = await TesseractOcrEngine().recognize(decode_and_prepare(png_bytes(), "image/png"))
    assert seen["lang"] == "vie+eng"
    assert result.blocks == []


async def test_tesseract_missing_binary_is_unavailable(monkeypatch):
    import pytesseract

    def missing(*a, **kw):
        raise pytesseract.TesseractNotFoundError()

    monkeypatch.setattr(pytesseract, "image_to_osd", missing)
    monkeypatch.setattr(pytesseract, "image_to_data", missing)
    with pytest.raises(OcrUnavailableError):
        await TesseractOcrEngine().recognize(decode_and_prepare(png_bytes(), "image/png"))


async def test_tesseract_timeout_is_unavailable(monkeypatch):
    import pytesseract

    monkeypatch.setenv("IMAGE_OCR_TIMEOUT_SECONDS", "0.5")
    get_settings.cache_clear()
    monkeypatch.setattr(pytesseract, "image_to_osd", lambda img, **kw: "Script: Latin\n")

    def slow(*a, **kw):
        time.sleep(1.0)
        return _data([])

    monkeypatch.setattr(pytesseract, "image_to_data", slow)
    with pytest.raises(OcrUnavailableError):
        await TesseractOcrEngine().recognize(decode_and_prepare(png_bytes(), "image/png"))


# --- FixtureOcrEngine --------------------------------------------------------------------------------


async def test_fixture_engine_returns_ground_truth_blocks():
    gt = ground_truth()["vi_quotation_glossary.png"]
    prepared = decode_and_prepare(fixture_bytes("vi_quotation_glossary.png"), "image/png")
    result = await FixtureOcrEngine().recognize(prepared)
    assert result.engine_name == "fixture"
    assert [b.text for b in result.blocks] == [b["text"] for b in gt["blocks"]]
    assert result.blocks[0].bbox.x == pytest.approx(gt["blocks"][0]["bbox"]["x"])
    assert result.blocks[0].confidence == pytest.approx(gt["blocks"][0]["confidence"])


async def test_fixture_engine_unknown_image_has_no_text():
    result = await FixtureOcrEngine().recognize(decode_and_prepare(png_bytes((33, 17)), "image/png"))
    assert result.blocks == []
    assert result.engine_name == "fixture"


# --- get_ocr_engine (R11 matrix) -------------------------------------------------------------------


@pytest.mark.parametrize(
    "mode,has_binary,env,expected",
    [
        ("auto", True, "production", TesseractOcrEngine),
        ("auto", True, "development", TesseractOcrEngine),
        ("auto", False, "development", FixtureOcrEngine),
        ("auto", False, "test", FixtureOcrEngine),
        ("auto", False, "production", None),
        ("fixture", False, "production", FixtureOcrEngine),
        ("tesseract", True, "development", TesseractOcrEngine),
        ("tesseract", False, "development", None),
        ("none", True, "development", None),
    ],
)
def test_get_ocr_engine_matrix(monkeypatch, mode, has_binary, env, expected):
    monkeypatch.setenv("OCR_ENGINE", mode)
    monkeypatch.setenv("APP_ENV", env)
    get_settings.cache_clear()
    monkeypatch.setattr(ocr_pkg.shutil, "which", lambda cmd: "/usr/bin/tesseract" if has_binary else None)
    if expected is None:
        with pytest.raises(OcrUnavailableError):
            get_ocr_engine()
    else:
        assert isinstance(get_ocr_engine(), expected)
