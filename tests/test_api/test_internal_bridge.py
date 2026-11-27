"""API tests for /internal/v1/* endpoints (LinguaChat Internal AI Bridge)."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from src.config import get_settings
from src.main import app
from src.models.bridge_schemas import TranslationUsagePayload, UnifiedTranslationItem, UnifiedTranslationResult


@pytest.mark.asyncio
async def test_internal_secret_guard_rejects_missing_or_wrong_secret(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_SECRET", "super-secret-token")
    get_settings.cache_clear()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.post(
                "/internal/v1/hitl-override",
                json={
                    "conversation_id": "conv-1",
                    "source_lang": "vi",
                    "target_lang": "en",
                    "original_text": "Kiểm tra bàn giao",
                    "new_translation": "Check delivery",
                },
            )
            assert resp.status_code == 401
    finally:
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_hitl_override_and_glossary_embed(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_SECRET", "test-secret")
    get_settings.cache_clear()
    headers = {"X-Internal-Secret": "test-secret"}
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r1 = await client.post(
                "/internal/v1/hitl-override",
                headers=headers,
                json={
                    "conversation_id": "conv-100",
                    "source_lang": "vi",
                    "target_lang": "en",
                    "original_text": "  Kiểm tra bàn giao  ",
                    "old_translation": "Check handover",
                    "new_translation": "Check delivery",
                },
            )
            assert r1.status_code == 200
            body = r1.json()
            assert body["cached"] is True
            assert body["redis_key"].startswith("hitl:conv-100:vi:en:")
            assert body["ttl_seconds"] == 1800

            r2 = await client.post(
                "/internal/v1/glossary/embed",
                headers=headers,
                json={"term_id": "term-chassis-1", "text": "chassis"},
            )
            assert r2.status_code == 200
            assert r2.json() == {"term_id": "term-chassis-1", "embedded": True}
    finally:
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_process_message_non_linguistic_returns_und(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_SECRET", "")
    get_settings.cache_clear()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.post(
                "/internal/v1/process-message",
                json={
                    "room_id": "conv-1",
                    "message_id": "msg-num",
                    "sender_id": "u1",
                    "sender_name": "An",
                    "raw_content": "12345 👍",
                    "target_langs": ["en"],
                },
            )
            assert resp.status_code == 200
            assert resp.json() == {"message_id": "msg-num", "detected_lang": "und", "translations": []}
    finally:
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_process_message_returns_contract_payload(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_SECRET", "")
    get_settings.cache_clear()

    async def fake_run(event):
        return UnifiedTranslationResult(
            message_id=event.message_id,
            detected_lang="vi",
            translations=[
                UnifiedTranslationItem(
                    target_lang="en",
                    translated_text="Has the factory checked the VF8 chassis assembly yet?",
                    engine="LLM",
                    source="llm",
                    model_name="gemini-2.0-flash",
                    latency_ms=320,
                    status="OK",
                    glossary_term_ids=["term-chassis"],
                    usage=TranslationUsagePayload(
                        provider="google",
                        input_tokens=110,
                        output_tokens=24,
                        cost_usd=0.000021,
                    ),
                )
            ],
        )

    monkeypatch.setattr("src.api.internal_routes.run_realtime_translation", fake_run)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.post(
                "/internal/v1/process-message",
                json={
                    "room_id": "conv-1",
                    "message_id": "msg-vf8",
                    "sender_id": "u1",
                    "sender_name": "An",
                    "raw_content": "Bên xưởng đã kiểm tra cụm chassis VF8 chưa?",
                    "target_langs": ["en"],
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["detected_lang"] == "vi"
            assert data["translations"][0]["engine"] == "LLM"
            assert data["translations"][0]["glossary_term_ids"] == ["term-chassis"]
    finally:
        get_settings.cache_clear()
