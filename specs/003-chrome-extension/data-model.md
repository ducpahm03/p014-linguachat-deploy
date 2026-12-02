# Data Model: LinguaChat Browser Extension (`003-chrome-extension`)

**Date**: 2026-12-02 | **Spec**: [`spec.md`](./spec.md)

> **Lưu ý Schema DB**: Không thêm bảng hay cột mới vào PostgreSQL (`prisma/schema.prisma` giữ nguyên). Mọi dữ liệu hội thoại bên ngoài (Telegram/Messenger/Zalo) được xử lý **ephemeral** ở trình duyệt + Redis TTL 30 phút; PostgreSQL chỉ đọc `users`, `glossary_terms` và ghi log chi phí ẩn danh (`llm_usage_logs` với `message_id = null`).

---

## 1. Client-Side Storage (`chrome.storage.local`)

### 1.1. `ExtensionSession`
```json
{
  "mode": "guest | vip",
  "access_token": "jwt-or-null",
  "api_base_url": "http://localhost:3000/api/v1",
  "web_app_url": "http://localhost:5173",
  "user": {
    "id": "uuid",
    "display_name": "An (VN)",
    "email": "user@linguachat.local",
    "preferred_lang": "vi",
    "role": "USER | ADMIN",
    "status": "ACTIVE | LOCKED"
  },
  "synced_at": "2026-12-02T10:45:00Z"
}
```
- **Chuyển trạng thái**:
  - Khởi tạo mặc định: `mode = "guest"`, `access_token = null`.
  - Khi nhận auth hợp lệ từ Web App (`?connect_extension=1`): `mode = "vip"`, lưu `access_token` và `user`.
  - Khi Backend trả `401` (JWT hết hạn/đã logout trên Web) hoặc `403` (`LOCKED`): hạ ngay về `mode = "guest"`, xóa `access_token`, giữ `user = null` và thông báo mời đăng nhập lại.

### 1.2. `ExtensionUserPreferences`
```json
{
  "enabled_global": true,
  "disabled_hosts": [],
  "target_lang": "vi",
  "translation_tier": "auto_vip_or_free | free_only",
  "layout": "side-by-side | stacked",
  "default_tone": "fix_only | professional | friendly | concise",
  "read_context": true
}
```
- **Quy tắc kiểm tra**:
  - Nếu `session.mode !== "vip"`, `translation_tier` luôn bị ép về `free_only` (`SC-003`).
  - `disabled_hosts` lưu danh sách hostname người dùng tắt dịch tạm thời (vd `web.telegram.org`).

---

## 2. Ephemeral In-Memory & Redis Keys (VIP Mode)

| Key Pattern | TTL | Value Format | Purpose |
|---|---|---|---|
| `cache:{src}:{tgt}:{sha256}` | `1800s` (30m) | `{ translated_text, model_name, engine, source, glossary_term_ids }` | Dùng chung Semantic Cache với Web App để tin nhắn lặp lại trả `< 10ms` (0 token) |
| `hitl:ext:{user_id}:{room_hash}:{src}:{tgt}:{sha256}` | `1800s` (30m) | `{ translated_text, source: "user_edit" }` | Lưu bản sửa HITL của user trên Telegram/Messenger/Zalo trong 30 phút theo đúng phòng chat (`FR-008`), tách biệt theo `user_id` + `room_hash` để không rò rỉ giữa người dùng |

---

## 3. Site Adapter Profiles (`extension/adapters/`)

| Platform ID | Hostnames | Message Container Selector Rules | Input Box Types |
|---|---|---|---|
| `telegram` | `web.telegram.org`, `webk.telegram.org`, `webz.telegram.org` | Telegram K (`.bubble:not(.service):not(.is-date) .message`) & Telegram A (`.Message:not(.service) .text-content`) | `contenteditable` (`.input-message-input`) |
| `messenger` | `www.messenger.com`, `www.facebook.com/messages*` | Row role/message text containers loại trừ timestamp & reactions | `contenteditable[role="textbox"]` |
| `zalo` | `chat.zalo.me` | `.card--text`, `.chat-message__content` loại trừ quote & thời gian | `contenteditable` (`#richInput`) / `textarea` |
| `gmail` | `mail.google.com` | Active thread body (cho Writing Copilot `005` + selection translate) | `div[aria-label="Message Body"][contenteditable="true"]` |
| `generic` | `<all_urls>` (khi kích hoạt thủ công / bôi đen) | `window.getSelection()` | `textarea`, `input[type="text"]`, `[contenteditable="true"]` |
