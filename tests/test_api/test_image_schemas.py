"""T006 — schema constraints for 007-image-translation (data-model.md §2)."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from src.models.bridge_schemas import UnifiedMessageEvent, UnifiedTranslationResult
from src.models.image_schemas import (
    MAX_IMAGE_BYTES,
    BoundingBox,
    ImageTooLargeError,
    ImageTranslateRequest,
    ImageTranslationResult,
    InternalImageTranslationResponse,
    InvalidImageError,
    TextBlock,
    build_internal_response,
    derive_result_status,
)
from tests._image_helpers import b64, png_bytes, request_payload


def _block(i: int = 0, **over) -> TextBlock:
    base = dict(
        index=i,
        original_text=f"text {i}",
        source_lang="vi",
        bbox=BoundingBox(x=0.1, y=0.1 * i, w=0.5, h=0.05),
        confidence=0.9,
        low_confidence=False,
        needs_translation=True,
        translated_text=f"tr {i}",
        source="llm",
        status="OK",
        pii_masked=False,
        safety_warning=None,
    )
    base.update(over)
    return TextBlock(**base)


def _result(blocks: list[TextBlock], **over) -> ImageTranslationResult:
    base = dict(
        image_sha256="a" * 64,
        target_lang="ja",
        tier="vip",
        status=derive_result_status(blocks, total_blocks=len(blocks), truncated=False),
        image_width=100,
        image_height=100,
        total_blocks=len(blocks),
        translated_blocks=len(blocks),
        truncated=False,
        blocks=blocks,
        ocr_engine="fixture",
        cached=False,
        latency_ms=10,
        usage=None,
    )
    base.update(over)
    return ImageTranslationResult(**base)


# --- ImageTranslateRequest extends UnifiedMessageEvent (constitution §III) ---------------------


def test_request_is_unified_message_event_with_image_defaults():
    req = ImageTranslateRequest(**request_payload())
    assert isinstance(req, UnifiedMessageEvent)
    assert req.input_type == "image"
    assert req.trigger_mode == "image_translate"
    assert req.target_lang == "ja"


def test_request_accepts_discord_platform():
    assert ImageTranslateRequest(**request_payload(platform="extension_discord")).platform == "extension_discord"


@pytest.mark.parametrize("targets", [[], ["vi", "en"], ["ko"]])
def test_target_langs_must_be_exactly_one_supported(targets):
    with pytest.raises(ValidationError):
        ImageTranslateRequest(**request_payload(target_langs=targets))


@pytest.mark.parametrize(
    "field,value",
    [
        ("recent_messages", ["previous message"]),
        ("raw_content", "x" * 5001),
        ("cache_ttl_seconds", 59),
        ("cache_ttl_seconds", 2_592_001),
        ("mime_type", "image/gif"),
        ("tier", "pro"),
        ("input_type", "text"),
        ("trigger_mode", "webapp_chat"),
    ],
)
def test_request_field_constraints(field, value):
    with pytest.raises(ValidationError):
        ImageTranslateRequest(**request_payload(**{field: value}))


def test_decoded_image_returns_bytes():
    data = png_bytes()
    req = ImageTranslateRequest(**request_payload(data))
    assert req.decoded_image() == data


@pytest.mark.parametrize("bad", ["", "not base64 !!!", "data:image/png;base64,iVBORw0KGgo="])
def test_decoded_image_rejects_invalid_base64(bad):
    req = ImageTranslateRequest(**request_payload(image_base64=bad))
    with pytest.raises(InvalidImageError):
        req.decoded_image()


def test_decoded_image_rejects_over_5mb():
    assert MAX_IMAGE_BYTES == 5_242_880
    req = ImageTranslateRequest(**request_payload(image_base64=b64(b"\0" * (MAX_IMAGE_BYTES + 1))))
    with pytest.raises(ImageTooLargeError):
        req.decoded_image()


# --- BoundingBox / TextBlock ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "box",
    [
        dict(x=-0.01, y=0, w=0.1, h=0.1),
        dict(x=0, y=1.01, w=0.1, h=0.1),
        dict(x=0.6, y=0, w=0.5, h=0.1),
        dict(x=0, y=0.95, w=0.1, h=0.1),
    ],
)
def test_bbox_must_stay_inside_image(box):
    with pytest.raises(ValidationError):
        BoundingBox(**box)


def test_bbox_accepts_full_image():
    assert BoundingBox(x=0, y=0, w=1, h=1).w == 1


@pytest.mark.parametrize("field,value", [("source", "google"), ("status", "DONE")])
def test_text_block_literals(field, value):
    with pytest.raises(ValidationError):
        _block(**{field: value})


@pytest.mark.parametrize("source", ["llm", "fallback", "free_mt", "cache", "mock", "none"])
def test_text_block_sources(source):
    assert _block(source=source).source == source


# --- derive_result_status: data-model §2.4 rules 2..5 ---------------------------------------------


def test_status_no_text():
    assert derive_result_status([], total_blocks=0, truncated=False) == "NO_TEXT"


def test_status_already_target_lang():
    blocks = [_block(0, needs_translation=False, translated_text=None, source="none", status="SKIPPED")]
    assert derive_result_status(blocks, total_blocks=1, truncated=False) == "ALREADY_TARGET_LANG"


def test_status_partial_when_failed_block():
    blocks = [_block(0), _block(1, translated_text=None, source="fallback", status="FAILED")]
    assert derive_result_status(blocks, total_blocks=2, truncated=False) == "PARTIAL"


def test_status_partial_when_truncated():
    assert derive_result_status([_block(0)], total_blocks=63, truncated=True) == "PARTIAL"


def test_status_ok_with_fallback_blocks():
    blocks = [_block(0), _block(1, source="fallback", status="FALLBACK")]
    assert derive_result_status(blocks, total_blocks=2, truncated=False) == "OK"


# --- InternalImageTranslationResponse extends UnifiedTranslationResult (data-model §2.4b) ---------


def test_internal_response_is_unified_translation_result():
    resp = build_internal_response("msg-1", _result([_block(0), _block(1)]), glossary_term_ids=["t-1"])
    assert isinstance(resp, InternalImageTranslationResponse)
    assert isinstance(resp, UnifiedTranslationResult)
    assert resp.message_id == "msg-1"
    assert resp.detected_lang == "vi"
    item = resp.translations[0]
    assert (item.engine, item.source, item.status) == ("LLM", "llm", "OK")
    assert item.translated_text == "tr 0\ntr 1"
    assert item.glossary_term_ids == ["t-1"]


def test_internal_response_keeps_original_for_skipped_and_marks_fallback():
    blocks = [
        _block(0, source_lang="en", needs_translation=False, translated_text=None, source="none", status="SKIPPED", original_text="Shipping"),
        _block(1, source="fallback", status="FALLBACK"),
    ]
    item = build_internal_response("m", _result(blocks), glossary_term_ids=[]).translations[0]
    assert item.translated_text == "Shipping\ntr 1"
    assert (item.engine, item.source, item.status) == ("MT_FALLBACK", "fallback", "FALLBACK")


def test_internal_response_cached_and_failed():
    cached = build_internal_response("m", _result([_block(0, source="cache")], cached=True), glossary_term_ids=[])
    assert (cached.translations[0].engine, cached.translations[0].source) == ("CACHE", "cache")

    failed = [_block(0, translated_text=None, source="fallback", status="FAILED")]
    item = build_internal_response("m", _result(failed), glossary_term_ids=[]).translations[0]
    assert item.status == "FAILED"


def test_internal_response_without_translations():
    resp = build_internal_response("m", _result([]), glossary_term_ids=[])
    assert resp.translations == []
    assert resp.detected_lang == "und"
    assert resp.image_translation.status == "NO_TEXT"
