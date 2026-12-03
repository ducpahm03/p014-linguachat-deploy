"""BM-04: Luồng 2 Post-Analysis Benchmark — Ambiguity Precision/Recall & 100% Verbatim Evidence Grounding."""

from __future__ import annotations

import pytest

from src.agents.translation_graph import analyze_message_post
from src.models.bridge_schemas import UnifiedMessageEvent

AMBIGUITY_CORPUS: list[tuple[str, bool]] = [
    # Ambiguous / unresolved referent -> expect clarification.detected == True
    ("Chốt phương án kia đi anh nhé", True),
    ("Lấy căn này luôn nha em", True),
    ("Đổi lịch nhé mọi người", True),
    ("Gửi bản TC qua giúp anh", True),
    ("Hủy cái trước đi nhé", True),
    ("Please confirm that batch urgently", True),
    # Grounded / unambiguous -> expect clarification.detected == False
    ("Chốt căn góc tầng 12 dự án Thủ Thiêm giá 4.5 tỷ nhé.", False),
    ("Lịch bàn giao lô xe VF8 dời sang 16:00 chiều nay.", False),
    ("Container 40ft cập cảng Hải Phòng lúc 8h sáng mai.", False),
    ("Đặt cọc 15% cho hợp đồng thuê mặt bằng tầng 5.", False),
    ("Điều phối 3 xe điện đón khách tại sảnh B lúc 08:30.", False),
    ("Báo giá mô-đun pin xe điện giảm chiết khấu 5%.", False),
]

TEMPORAL_STATE_CORPUS: list[tuple[str, str]] = [
    ("Lịch bàn giao lô xe VF8 dời sang 16:00 chiều nay do hải quan.", "SCHEDULE"),
    ("Container 40ft chứa pin sẽ cập cảng Hải Phòng vào sáng mai.", "SCHEDULE"),
    ("Báo giá thuê showroom tầng 5 áp dụng chiết khấu 10%.", "DEAL"),
    ("Đã đặt cọc hợp đồng căn góc B12.08 trị giá 500 triệu.", "DEAL"),
    ("Điều phối gấp 3 xe điện đón đoàn chuyên gia tại sảnh B.", "TASK"),
    ("Vui lòng gửi chứng từ B/L để kiểm tra PDI trước 17:00.", "TASK"),
    ("Xác nhận chuyển sang phương án thuê mặt bằng tầng 5.", "DECISION"),
]


@pytest.mark.asyncio
async def test_bm04_ambiguity_precision_recall_and_no_premature_state():
    correct = 0
    for idx, (text, expect_ambiguous) in enumerate(AMBIGUITY_CORPUS):
        ev = UnifiedMessageEvent(
            room_id="bm04-room",
            message_id=f"amb-{idx}",
            sender_id="u1",
            sender_name="Tester",
            raw_content=text,
            target_langs=["en"],
        )
        res = await analyze_message_post(ev)
        detected = bool(res.clarification and res.clarification.detected)
        if detected == expect_ambiguous:
            correct += 1

        # Critical invariant: ambiguous messages MUST NOT prematurely write tracked_state
        if detected:
            assert not (res.tracked_state and res.tracked_state.detected), (
                f"Premature state written for ambiguous message: {text!r}"
            )
            assert len(res.clarification.options) >= 2

    accuracy = correct / len(AMBIGUITY_CORPUS)
    assert accuracy >= 0.90, f"Ambiguity classification accuracy {accuracy:.2%} < 90%"


@pytest.mark.asyncio
async def test_bm04_temporal_state_100_percent_verbatim_evidence_quote():
    """Every extracted Temporal State MUST cite a verbatim substring from raw_content (0% hallucinated quotes)."""
    detected_count = 0
    for idx, (text, expected_type) in enumerate(TEMPORAL_STATE_CORPUS):
        ev = UnifiedMessageEvent(
            room_id="bm04-state-room",
            message_id=f"st-{idx}",
            sender_id="u2",
            sender_name="Lead",
            raw_content=text,
            target_langs=["en"],
        )
        res = await analyze_message_post(ev)
        assert res.tracked_state is not None and res.tracked_state.detected is True, f"Missed state on {text!r}"
        assert res.tracked_state.state_type == expected_type
        quote = res.tracked_state.evidence_quote or ""
        assert quote.strip(), f"Empty evidence_quote on {text!r}"
        assert quote.lower() in text.lower(), f"Hallucinated quote {quote!r} not verbatim in {text!r}"
        detected_count += 1

    assert detected_count == len(TEMPORAL_STATE_CORPUS)
