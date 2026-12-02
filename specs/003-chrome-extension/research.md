# Technical Research: LinguaChat Browser Extension (`003-chrome-extension`)

**Date**: 2026-12-02 | **Spec**: [`spec.md`](./spec.md)

## 1. Unified Extension Architecture (`003` Reader + `005` Writer)

- **Decision**: Hợp nhất luồng **chiều đọc (dịch song parallel trên viewport + batching + HITL)** của `003-chrome-extension` và **chiều viết (`Writing Copilot` `✨ LC` / `Ctrl+Shift+G`)** của `005-writing-copilot` vào một Manifest V3 Extension duy nhất tại `extension/` (Vanilla JS ES2022 + Shadow DOM, không cần bundler).
- **Rationale**: Giảm chi phí bảo trì cho 4 thành viên, dùng chung 1 `popup.html/js` quản lý phiên Web SSO, 1 `background.js` tránh CORS và 1 bộ Platform Adapters (`Telegram Web`, `Messenger`, `Zalo Web`, `Gmail`, `Selection fallback`).
- **Alternatives Considered**: Tách 2 extension riêng (`linguachat-reader` và `linguachat-writer`) → bị loại vì buộc user cài 2 tiện ích, đăng nhập 2 lần và đụng DOM trên cùng các tab Telegram/Messenger/Zalo.

## 2. Guest Free MT vs. VIP Authenticated Engine Routing

- **Decision**:
  - **Guest Mode (chưa đăng nhập)**: `background.js` gọi trực tiếp chuỗi dịch miễn phí (`clients5.google.com/translate_a/t` → fallback `translate.googleapis.com/translate_a/single` → `api.mymemory.translated.net`) theo pattern batch chống 429 đã kiểm chứng từ `telegram-dual-translate` v3.0.0; chặn 100% nút VIP ở UI và không gửi request tới Backend AI.
  - **VIP Mode (đã đăng nhập qua Web)**: `background.js` gắn `Authorization: Bearer <token>` gọi `POST /api/v1/extension/translate-batch` (đọc chiều đến qua Python AI Service + Glossary RAG + PII masking + Redis cache/HITL) và `POST /api/v1/ai/writing-assist` (đã có từ `005-writing-copilot`).
- **Rationale**: Đáp ứng `SC-001` (< 60s dùng ngay không cần tạo tài khoản) và `SC-003` (0 lượt gọi AI trả phí khi Guest hoặc tài khoản bị `LOCKED`).
- **Alternatives Considered**: Cho phép Guest gọi API Backend không cần auth → bị loại vì dễ bị lạm dụng đốt ngân sách AI 50 USD và vi phạm Constitution §I / §IV.

## 3. Web-to-Extension SSO Handoff (`?connect_extension=1`)

- **Decision**: Khi user bấm **"Đăng nhập qua Web"** trên `popup.js`, Extension mở tab `<WEB_APP_URL>/?connect_extension=1`. Sau khi đăng nhập Email/Mật khẩu hoặc Google Sign-In trên Web App, Frontend hiển thị banner xác nhận **"Kết nối với LinguaChat Extension"**; khi user bấm xác nhận, Web App gửi `window.postMessage({ type: 'LINGUACHAT_EXTENSION_AUTH', ... }, window.location.origin)` để content script trên tab Web App chuyển tiếp về `background.js` lưu vào `chrome.storage.local`.
- **Rationale**: Không phải nhập lại mật khẩu/Google OAuth trong popup hẹp (tránh Google Sign-In popup bị đóng khi `popup.html` mất focus), đồng thời có bước user bấm xác nhận rõ ràng (Clarification Q1) và khóa chặt `origin` chống site lạ đánh cắp JWT.
- **Alternatives Considered**: Nhúng form login mật khẩu vào `popup.html` (không hỗ trợ Google Sign-In tiện như Web) hoặc dùng `externally_connectable` cứng theo Extension ID cố định (khó chạy khi người dùng khác `Load unpacked` tạo Extension ID khác nhau trên mỗi máy). Dùng content-script bridge chỉ chạy trên origin cấu hình giải quyết triệt để khi cài `Load unpacked`.

## 4. Ephemeral Privacy & Backend Translation Batching

- **Decision**: Thêm module mỏng `backend/src/extension/` (`POST /api/v1/extension/translate-batch`, `POST /api/v1/extension/hitl-override`, `GET /api/v1/extension/session`) tái sử dụng trực tiếp `AiBridgeClient.processMessage()` & `hitlOverride()`, `RedisService`, `TokenBudgetService`. Tuyệt đối **không** ghi nội dung thô từ Telegram/Messenger/Zalo vào bảng `messages`/`translations` PostgreSQL; chỉ ghi số lượt/chi phí ẩn danh vào `llm_usage_logs` (với `message_id: null`) và dùng Redis TTL 30 phút (`cache:`, `hitl:`).
- **Rationale**: Tuân thủ 100% Constitution §III (Hexagonal `UnifiedMessageEvent`), §IV (Ephemeral Privacy) và Clarification Q2 mà không cần chạy bất kỳ Prisma migration nào.
- **Alternatives Considered**: Chế phòng chat ảo trong DB `conversations` → bị loại vì rò rỉ dữ liệu chat bên ngoài vào CSDL LinguaChat.

## 5. DOM Injection & Platform Isolation Strategy

- **Decision**: Cô lập CSS mọi phần tử UI do Extension chèn (`tg-dual-row`, Popover Writing Assist, hộp sửa HITL) qua lớp CSS riêng có prefix `.lc-ext-*` + **Shadow DOM** cho Popover tương tác. Trích xuất văn bản thuần qua clone node và xóa toàn bộ thẻ phụ (`.time`, `.MessageMeta`, `.reactions`, `.reply`, `.quote`, `.lc-dual-row`) trước khi băm khóa cache, kết hợp `IntersectionObserver` + `MutationObserver` ưu tiên viewport trước (tối đa 15 tin/lô).
- **Rationale**: Kế thừa trực tiếp kinh nghiệm chống vỡ layout Telegram K/A và chống dịch lặp khi cuộn nhanh từ `telegram-dual-translate`, mở rộng sang Messenger và Zalo Web.
