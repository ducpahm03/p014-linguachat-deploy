"""API route tests for POST /internal/v1/writing-assist (T006 Red -> T008 Green)."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient


@pytest.mark.asyncio
async def test_internal_writing_assist_route_validates_secret_and_returns_unified_result(monkeypatch):
    from src.main import app
    from src.models.bridge_schemas import (
        InternalWritingAssistResponse,
        UnifiedTranslationItem,
        WritingAssistResult,
    )

    monkeypatch.setenv("INTERNAL_API_SECRET", "top-secret-123")
    from src.config import get_settings

    get_settings.cache_clear()

    async def fake_run(event):
        return InternalWritingAssistResponse(
            message_id=event.message_id,
            detected_lang="en",
            translations=[
                UnifiedTranslationItem(
                    target_lang="en",
                    translated_text="We inspected the VF8 chassis yesterday.",
                    engine="LLM",
                    source="llm",
                    latency_ms=110,
                    status="OK",
                )
            ],
            writing_assist=WritingAssistResult(
                original_text=event.raw_content,
                corrected_text="We inspected the VF8 chassis yesterday.",
                source="llm",
                back_translation="Hôm qua chúng tôi đã kiểm tra khung gầm VF8.",
                variants={"natural": "A", "concise": "B"},
                edits=[],
                is_already_natural=False,
                glossary_applied=["chassis"],
                repaired=False,
                latency_ms=110,
            ),
        )

    import src.api.internal_routes as routes_mod

    monkeypatch.setattr(routes_mod, "run_writing_assist", fake_run)

    payload = {
        "platform": "webapp",
        "trigger_mode": "writing_assist",
        "room_id": "conv-1",
        "message_id": "wa-1",
        "sender_id": "user-1",
        "sender_name": "An",
        "input_type": "text",
        "raw_content": "Yesterday we check khung gầm VF8",
        "target_langs": ["en"],
        "recent_messages": [],
        "writing_options": {"native_lang": "vi", "tone": "professional"},
    }

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Missing/wrong secret -> 401
        r_unauth = await client.post("/internal/v1/writing-assist", json=payload)
        assert r_unauth.status_code == 401

        # Valid secret -> 200
        r_ok = await client.post(
            "/internal/v1/writing-assist",
            json=payload,
            headers={"X-Internal-Secret": "top-secret-123"},
        )
        assert r_ok.status_code == 200
        body = r_ok.json()
        assert body["writing_assist"]["source"] == "llm"
        assert "chassis" in body["writing_assist"]["corrected_text"]
