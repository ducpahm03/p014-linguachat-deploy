"""T011 — POST /internal/v1/translate-image (contracts/ai-bridge-image.md)."""

from __future__ import annotations

import pytest

from src.agents import image_translation_graph as graph_mod
from src.config import get_settings
from src.models.image_schemas import InternalImageTranslationResponse
from src.services import image_cache
from tests._image_helpers import FakeFallback, FakeGlossary, FakeLlm, b64, png_bytes, request_payload

URL = "/internal/v1/translate-image"
SECRET = "s3cret-for-tests"
HEADERS = {"X-Internal-Secret": SECRET}


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("OCR_ENGINE", "fixture")
    monkeypatch.setenv("INTERNAL_API_SECRET", SECRET)
    get_settings.cache_clear()
    image_cache.clear_memory()
    monkeypatch.setattr(graph_mod, "translate_blocks_with_llm", FakeLlm())
    monkeypatch.setattr(graph_mod, "call_fallback_mt", FakeFallback())
    monkeypatch.setattr(graph_mod, "retrieve_glossary_terms", FakeGlossary())
    yield
    image_cache.clear_memory()
    get_settings.cache_clear()


@pytest.mark.parametrize("headers", [{}, {"X-Internal-Secret": "wrong"}])
async def test_requires_internal_secret(client, headers):
    resp = await client.post(URL, json=request_payload(), headers=headers)
    assert resp.status_code == 401


async def test_schema_error_is_422(client):
    resp = await client.post(URL, json=request_payload(target_langs=["vi", "en"]), headers=HEADERS)
    assert resp.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        request_payload(image_base64="@@not-base64@@"),
        request_payload(b"%PDF-1.7 definitely not an image"),
        request_payload(png_bytes(), mime="image/webp"),
    ],
)
async def test_invalid_image_is_400(client, payload):
    resp = await client.post(URL, json=payload, headers=HEADERS)
    assert resp.status_code == 400
    assert resp.json()["detail"]["code"] == "INVALID_IMAGE"


async def test_too_large_is_413(client):
    payload = request_payload(image_base64=b64(b"\x89PNG" + b"\0" * 5_242_880))
    resp = await client.post(URL, json=payload, headers=HEADERS)
    assert resp.status_code == 413
    assert resp.json()["detail"]["code"] == "IMAGE_TOO_LARGE"


async def test_ocr_none_is_503(client, monkeypatch):
    monkeypatch.setenv("OCR_ENGINE", "none")
    get_settings.cache_clear()
    resp = await client.post(URL, json=request_payload(png_bytes((77, 33))), headers=HEADERS)
    assert resp.status_code == 503
    assert resp.json()["detail"]["code"] == "OCR_UNAVAILABLE"


async def test_ok_then_cached(client):
    first = await client.post(URL, json=request_payload(), headers=HEADERS)
    assert first.status_code == 200, first.text
    body = InternalImageTranslationResponse.model_validate(first.json())
    assert body.message_id == "msg-1"
    assert body.detected_lang == "vi"
    assert body.translations[0].engine == "LLM"
    result = body.image_translation
    assert result.status == "OK" and result.cached is False
    assert result.usage is not None and result.usage.cost_usd > 0
    assert len(result.image_sha256) == 64

    second = await client.post(URL, json=request_payload(), headers=HEADERS)
    again = InternalImageTranslationResponse.model_validate(second.json())
    assert again.image_translation.cached is True
    assert again.image_translation.usage is None
    assert again.translations[0].engine == "CACHE"


async def test_guest_has_no_usage(client):
    resp = await client.post(URL, json=request_payload(tier="guest"), headers=HEADERS)
    assert resp.status_code == 200
    body = resp.json()
    assert body["image_translation"]["usage"] is None
    assert {b["source"] for b in body["image_translation"]["blocks"]} == {"free_mt"}
