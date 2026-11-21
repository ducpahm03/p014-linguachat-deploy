# Internal AI Bridge Contract: NestJS Backend ◄─► Python AI Service

**Feature**: `002-webapp-mvp` (Tuân thủ Hexagonal `UnifiedMessageEvent` dùng chung cho Web App, Chrome Extension & Discord Bot)  
**Base URL**: `http://ai-service:8000/internal/v1` (Docker network hoặc `http://localhost:8000/internal/v1`)  
**Authentication (Internal Security)**: Mọi request giữa NestJS ◄─► Python AI (bao gồm cả `POST /process-message`, `POST /hitl-override`, `POST /glossary/embed` và `POST {callback_url}`) **BẮT BUỘC** đính kèm header `X-Internal-Secret: <INTERNAL_API_SECRET>` (đọc từ `.env`); thiếu hoặc sai trả `401 Unauthorized`.  
**Quy ước chung**: Toàn bộ JSON key dùng `snake_case`; Enum `engine` dùng `LLM` | `MT_FALLBACK` | `CACHE` | `USER_EDIT`.

---

## 1. `POST /process-message` (NestJS gọi Python AI khi Redis Cache Miss)

- **Quy tắc Timeout & Fallback không phí theo lượt (`FR-014`, `SC-004`):**
  - NestJS đặt HTTP timeout tổng tối đa `3.0s`.
  - Phía Python AI Service tự cắt LLM chính ở `1.5s`; khi LLM chính lỗi hoặc vượt `1.5s`, Python AI **bắt buộc** chuyển ngay sang **self-hosted NLLB-200** (`MT_FALLBACK`, không phát sinh phí dịch vụ theo lượt, `usage.cost_usd = 0`), **kể cả khi `token_budget` 50 USD vừa chạm ngưỡng hết trong lúc LLM đang xử lý**.
  - Khi ngân sách đã hết *trước* khi gửi yêu cầu mới (hoặc retry), NestJS **không** gọi `POST /process-message` (trả `BUDGET_EXHAUSTED`).
  - Nếu cả LLM lẫn `MT_FALLBACK` (NLLB-200) cùng lỗi hoặc không kết nối được Python AI Service → NestJS lưu `translations` với `status = "FAILED"` và phát sự kiện cho UI hiện nút **"Thử dịch lại"**.
- **Quy tắc `target_langs` & `recent_messages`:** NestJS lọc bỏ trùng lặp và bỏ ngôn ngữ trùng `source_lang`. Nếu `target_langs` rỗng, không gọi endpoint này. `recent_messages` chứa tối đa `context_size` tin gần nhất (`1..15`, mặc định `6` theo cấu hình Admin).

### Request (`UnifiedMessageEvent`)
```json
{
  "platform": "webapp",
  "trigger_mode": "webapp_chat",
  "room_id": "uuid-conv-001",
  "message_id": "uuid-msg-001",
  "sender_id": "uuid-user-a",
  "sender_name": "An (VN)",
  "input_type": "text",
  "raw_content": "Bên xưởng đã kiểm tra cụm chassis VF8 chưa?",
  "target_langs": ["en"],
  "recent_messages": [
    "Anh kiểm tra giúp em lô xe sáng nay nhé."
  ],
  "callback_url": "http://backend:3000/internal/v1/ai-post-analysis"
}
```

### Response (`UnifiedTranslationResult` — Luồng 1 Trả về tức thì)
```json
{
  "message_id": "uuid-msg-001",
  "detected_lang": "vi",
  "translations": [
    {
      "target_lang": "en",
      "translated_text": "Has the factory checked the VF8 chassis assembly yet?",
      "engine": "LLM",
      "source": "llm",
      "model_name": "gpt-4o-mini",
      "latency_ms": 460,
      "status": "OK",
      "glossary_term_ids": ["uuid-term-chassis"],
      "usage": {
        "provider": "openai",
        "input_tokens": 120,
        "output_tokens": 28,
        "cost_usd": 0.00018
      }
    }
  ]
}
```
*Lưu ý*: NestJS dùng trường `usage` để ghi vào bảng `llm_usage_logs`. Nếu tin nhắn là ký tự không mang ngôn ngữ (`12345`, `👍`), trả `detected_lang: "und"`, `translations: []`.

---

## 2. `POST {callback_url}` (Python AI gọi ngầm về NestJS — Luồng 2 Hậu kỳ)

Python AI chạy ngầm phân tích câu tối nghĩa, tách luồng và trích xuất trạng thái rồi gọi lại NestJS để lưu DB (`conversation_threads`, `clarifications`, `tracked_states`, `llm_usage_logs`):
```json
{
  "message_id": "uuid-msg-001",
  "conversation_id": "uuid-conv-001",
  "thread_id": "uuid-thread-a",
  "thread_confidence": 0.92,
  "clarification": {
    "detected": false,
    "reason": null,
    "options": []
  },
  "tracked_state": {
    "detected": true,
    "state_type": "SCHEDULE",
    "subject": "Bàn giao xe VF8",
    "value": { "time": "16:00" },
    "confidence": 0.91,
    "evidence_quote": "lịch bàn giao dời sang 16:00"
  },
  "usage": {
    "task": "STATE_EXTRACT",
    "provider": "openai",
    "model": "gpt-4o-mini",
    "input_tokens": 180,
    "output_tokens": 45,
    "cost_usd": 0.00027,
    "latency_ms": 340
  }
}
```

---

## 3. `POST /hitl-override` (NestJS gọi Python AI khi User sửa bản dịch)
Ghi nóng vào Redis `hitl:{conversation_id}:{src}:{tgt}:{sha256}` (băm `SHA-256` của `original_text` sau khi trim khoảng trắng hai đầu, TTL `1800s`) theo đúng phạm vi `FR-008` (chỉ ưu tiên khi trùng toàn bộ câu gốc đã trim, cùng phòng và cùng cặp `src/tgt`).
```json
{
  "conversation_id": "uuid-conv-001",
  "source_lang": "vi",
  "target_lang": "en",
  "original_text": "Kiểm tra bàn giao",
  "old_translation": "Check handover",
  "new_translation": "Check delivery"
}
```
*Response*: `{"cached": true, "redis_key": "hitl:uuid-conv-001:vi:en:...", "ttl_seconds": 1800}`

---

## 4. `POST /glossary/embed` (NestJS gọi Python AI khi Admin thêm/duyệt thuật ngữ)
```json
{
  "term_id": "uuid-term-001",
  "text": "chassis"
}
```
*Response*: `{"term_id": "uuid-term-001", "embedded": true}`
