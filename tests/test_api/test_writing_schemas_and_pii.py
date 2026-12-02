"""Unit tests for 005-writing-copilot schemas (T001) and uncertain password detector (T005).

Red -> Green Gate (T022): Run RED before implementing T001 and T005.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError


def test_internal_writing_assist_request_schema_validation():
    from src.models.bridge_schemas import InternalWritingAssistRequest, UnifiedMessageEvent

    req = InternalWritingAssistRequest(
        platform="webapp",
        trigger_mode="writing_assist",
        room_id="conv-1",
        message_id="wa-1",
        sender_id="user-1",
        sender_name="An (VN)",
        raw_content="Yesterday we check the khung gầm VF8",
        target_langs=["en"],
        recent_messages=["Can you confirm VF8 status?"],
    )
    assert isinstance(req, UnifiedMessageEvent)
    assert req.trigger_mode == "writing_assist"
    assert req.writing_options.tone == "fix_only"
    assert req.writing_options.native_lang == "vi"

    # Chrome extension platform is supported
    ext_req = InternalWritingAssistRequest(
        platform="chrome_extension",
        trigger_mode="writing_assist",
        room_id="ext-messenger",
        message_id="wa-2",
        sender_id="user-1",
        sender_name="An (VN)",
        raw_content="Hello team",
        target_langs=["ja"],
    )
    assert ext_req.platform == "chrome_extension"

    # Unsupported target_lang rejected (FR-012)
    with pytest.raises(ValidationError):
        InternalWritingAssistRequest(
            platform="webapp",
            trigger_mode="writing_assist",
            room_id="conv-1",
            message_id="wa-3",
            sender_id="user-1",
            sender_name="An",
            raw_content="Hello",
            target_langs=["fr"],
        )

    # Empty or >5000 chars rejected (FR-002)
    with pytest.raises(ValidationError):
        InternalWritingAssistRequest(
            platform="webapp",
            trigger_mode="writing_assist",
            room_id="conv-1",
            message_id="wa-4",
            sender_id="user-1",
            sender_name="An",
            raw_content="   ",
            target_langs=["en"],
        )

    with pytest.raises(ValidationError):
        InternalWritingAssistRequest(
            platform="webapp",
            trigger_mode="writing_assist",
            room_id="conv-1",
            message_id="wa-5",
            sender_id="user-1",
            sender_name="An",
            raw_content="a" * 5001,
            target_langs=["en"],
        )

    # >6 recent_messages or >400 chars per context message rejected (FR-002)
    with pytest.raises(ValidationError):
        InternalWritingAssistRequest(
            platform="chrome_extension",
            trigger_mode="writing_assist",
            room_id="ext-1",
            message_id="wa-6",
            sender_id="user-1",
            sender_name="An",
            raw_content="Hello",
            target_langs=["en"],
            recent_messages=["m"] * 7,
        )

    with pytest.raises(ValidationError):
        InternalWritingAssistRequest(
            platform="chrome_extension",
            trigger_mode="writing_assist",
            room_id="ext-1",
            message_id="wa-7",
            sender_id="user-1",
            sender_name="An",
            raw_content="Hello",
            target_langs=["en"],
            recent_messages=["x" * 401],
        )


def test_internal_writing_assist_response_enforces_contract_fields():
    from src.models.bridge_schemas import (
        InternalWritingAssistResponse,
        UnifiedTranslationItem,
        UnifiedTranslationResult,
        WritingAssistResult,
        WritingEditItem,
    )

    # Must require back_translation explicitly & >=2 variants (H1)
    with pytest.raises(ValidationError):
        WritingAssistResult(
            original_text="check car",
            corrected_text="inspect the vehicle",
            source="llm",
            back_translation="kiểm tra xe",
            variants={"only_one": "inspect car"},
            edits=[],
            is_already_natural=False,
            glossary_applied=[],
            latency_ms=120,
        )

    result = WritingAssistResult(
        original_text="check car",
        corrected_text="inspect the vehicle",
        source="llm",
        back_translation="kiểm tra xe",
        variants={"natural": "check the car", "concise": "inspect vehicle"},
        edits=[WritingEditItem(**{"from": "check", "to": "inspect", "type": "wording", "reason": "Tự nhiên hơn"})],
        is_already_natural=False,
        glossary_applied=[],
        repaired=False,
        latency_ms=120,
    )
    resp = InternalWritingAssistResponse(
        message_id="wa-1",
        detected_lang="en",
        translations=[
            UnifiedTranslationItem(
                target_lang="en",
                translated_text="inspect the vehicle",
                engine="LLM",
                source="llm",
                latency_ms=120,
                status="OK",
            )
        ],
        writing_assist=result,
    )
    assert isinstance(resp, UnifiedTranslationResult)
    assert resp.writing_assist.back_translation == "kiểm tra xe"
    assert len(resp.writing_assist.variants) >= 2


def test_detect_uncertain_password_spans():
    from src.services.privacy_safety import detect_uncertain_password_spans

    # Explicit SECRET pattern (mật khẩu: xyz) is already handled deterministically -> not uncertain
    assert detect_uncertain_password_spans("Vui lòng kiểm tra khung gầm VF8") == []

    # Uncertain password-like mention without explicit key=value delimiter
    spans = detect_uncertain_password_spans("Anh thử đăng nhập bằng mật khẩu cũ của em hôm qua nha")
    assert len(spans) >= 1

    spans_en = detect_uncertain_password_spans("Please send me the account password before 5pm")
    assert len(spans_en) >= 1
