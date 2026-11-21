# WebSocket Events Contract (Socket.io): Frontend ◄─► NestJS Backend

**Feature**: `002-webapp-mvp` | **Transport**: Socket.io (`/ws/chat`)  
**Quy ước chung**: Toàn bộ JSON key dùng `snake_case`. Bảng ánh xạ chuẩn 3 lớp (DB/Model ↔ Hợp đồng ↔ UI):
- `engine: "LLM"` ↔ `source: "llm"` ↔ Nhãn UI: **`AI`**
- `engine: "MT_FALLBACK"` ↔ `source: "fallback"` ↔ Nhãn UI: **`FALLBACK`**
- `engine: "CACHE"` ↔ `source: "cache"` ↔ Nhãn UI: **`CACHE`**
- `engine: "USER_EDIT"` ↔ `source: "user_edit"` ↔ Nhãn UI: **`USER_EDIT`**
**Authentication & Reconnect**:
- Truyền JWT qua `socket.handshake.auth.token`. Nếu token không hợp lệ hoặc user bị `LOCKED`, server từ chối kết nối với lỗi `UNAUTHORIZED` / `LOCKED`.
- Nếu Admin chuyển tài khoản sang `LOCKED` khi user đang online, server phát `error_event` (`code: "LOCKED"`) và ngắt socket ngay (`< 5s`).
- Khi reconnect sau mất mạng, client gửi `join_conversation` kèm `last_message_at` (hoặc gọi `GET /conversations/{id}/messages?after=...`) và chống trùng tin vừa gửi bằng `client_temp_id`.

---

## 1. Client → Server Events (Frontend gửi lên NestJS)

### `join_conversation`
Tham gia phòng chat (server kiểm tra user là thành viên phòng, sai trả `FORBIDDEN`).
```json
{
  "conversation_id": "uuid-conv-001",
  "last_message_at": "2026-11-19T13:40:00.000Z"
}
```

### `send_message`
Gửi tin nhắn văn bản mới (`TEXT` — phạm vi MVP 4 tuần chỉ gồm tin nhắn văn bản).
```json
{
  "conversation_id": "uuid-conv-001",
  "client_temp_id": "temp-12345",
  "msg_type": "TEXT",
  "content": "Bên xưởng đã kiểm tra cụm chassis VF8 chưa?",
  "reply_to_id": null
}
```
*Validation*: `content` sau khi trim không rỗng, độ dài `1..5000` Unicode code points. Sai → emit `error_event` (`VALIDATION_ERROR`).

### `edit_translation`
Thành viên phòng sửa trực tiếp bản dịch (HITL, *last-write-wins*).
```json
{
  "translation_id": "uuid-trans-001",
  "new_text": "Has the factory checked the VF8 chassis assembly yet?",
  "reason": "Sửa thuật ngữ chuyên ngành"
}
```

### `resolve_clarification`
Thành viên phòng chọn phương án hoặc nhập câu trả lời cho tin nhắn tối nghĩa (`1..1000` ký tự).
```json
{
  "clarification_id": "uuid-clar-001",
  "resolved_text": "Kiểm tra hệ thống phanh trước khi xuất xưởng"
}
```

---

## 2. Server → Client Events (NestJS bắn xuống Frontend)

### `message_created`
Phát ngay lập tức cho phòng chat.
```json
{
  "client_temp_id": "temp-12345",
  "message_id": "uuid-msg-001",
  "conversation_id": "uuid-conv-001",
  "sender": {
    "id": "uuid-user-a",
    "display_name": "An (VN)"
  },
  "msg_type": "TEXT",
  "content": "Bên xưởng đã kiểm tra cụm chassis VF8 chưa?",
  "source_lang": "vi",
  "thread_id": null,
  "reply_to_id": null,
  "created_at": "2026-11-19T13:45:00.000Z"
}
```

### `message_translated` *(Luồng 1 — Hiển thị tức thì)*
Phát riêng cho từng thành viên có `preferred_lang !== source_lang` **và** `source_lang !== "und"`.  
*(Nếu `source_lang === "und"` hoặc trùng ngôn ngữ người nhận, server không phát `message_translated` — client hiển thị nguyên văn tin gốc.)*
```json
{
  "message_id": "uuid-msg-001",
  "translation_id": "uuid-trans-001",
  "conversation_id": "uuid-conv-001",
  "target_lang": "en",
  "translated_text": "Has the factory checked the VF8 chassis assembly yet?",
  "engine": "LLM",
  "source": "llm",
  "from_cache": false,
  "is_edited": false,
  "latency_ms": 480,
  "status": "OK",
  "glossary_terms": [
    { "source": "chassis", "target": "chassis (khung gầm)" }
  ]
}
```
*Lưu ý trạng thái*:
- LLM lỗi/timeout (`1.5s`): `engine = "MT_FALLBACK"`, `source = "fallback"`, `status = "FALLBACK"` (UI gắn nhãn `FALLBACK`, dùng dịch dự phòng không phát sinh phí dịch vụ theo lượt ngay cả khi ngân sách 50 USD đã hết).
- Cache Hit / HITL Override: `engine = "CACHE"` (`source = "cache"`, `from_cache = true`, `latency_ms < 10`) hoặc `engine = "USER_EDIT"` (`source = "user_edit"`).
- Hết ngân sách (`BUDGET_EXHAUSTED`) cho tin nhắn mới chưa có bản dịch sẵn: `status = "FAILED"`, `translated_text = null` kèm `error_event` (`code: "BUDGET_EXHAUSTED"`), UI hiển thị tin gốc + thông báo hết ngân sách.
- Cả LLM lẫn Fallback cùng lỗi: `status = "FAILED"`, `translated_text = null` (UI hiện tin gốc + nút **"Thử dịch lại"**).

### `clarification_chip` *(Luồng 2 — Chạy ngầm không chặn)*
```json
{
  "clarification_id": "uuid-clar-001",
  "message_id": "uuid-msg-001",
  "reason": "AMBIGUOUS",
  "options": [
    "Kiểm tra phần cứng khung gầm",
    "Kiểm tra phần mềm điều khiển khung gầm"
  ],
  "status": "PENDING"
}
```

### `translation_updated`
Phát cho cả phòng khi có thành viên sửa bản dịch (HITL), làm rõ câu tối nghĩa hoặc thử dịch lại thành công.
```json
{
  "message_id": "uuid-msg-001",
  "translation_id": "uuid-trans-001",
  "target_lang": "en",
  "translated_text": "Has the factory checked the VF8 chassis assembly yet?",
  "engine": "USER_EDIT",
  "source": "user_edit",
  "is_edited": true,
  "status": "OK"
}
```

### `error_event`
```json
{
  "code": "VALIDATION_ERROR",
  "message": "Nội dung tin nhắn không được để trống hoặc vượt quá 5000 ký tự."
}
```
*Mã lỗi chuẩn (`code`)*: `VALIDATION_ERROR` | `FORBIDDEN` | `LOCKED` | `UNAUTHORIZED` | `EXPIRED` | `BUDGET_EXHAUSTED` | `TRANSLATION_FAILED`. *(Nếu `edit_translation` hoặc `resolve_clarification` tác động vào tin nhắn đã quá `expires_at`, server từ chối ngay với `code: "EXPIRED"`.)*
