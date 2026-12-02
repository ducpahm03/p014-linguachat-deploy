# Research & Technical Decisions: AI Writing Copilot (`005-writing-copilot`)

**Feature**: `specs/005-writing-copilot`  
**Date**: 2026-12-01

---

## 1. Kiến trúc AI Agent: Lightweight Harness Agent (`1 Fast Pass + Conditional 1-Retry Repair`)

- **Decision**: Triển khai một **LangGraph `StateGraph` Harness Agent** gồm 5 bước xác định:
  `pre_harness (validate + PII mask + glossary lookup)` → `draft_llm (Pass 1, json_mode=True)` → `post_verifier (Pydantic + PII/number fidelity + Glossary check)` → *(chỉ rẽ nhánh khi vi phạm)* `repair_llm (max_retries = 1)` → `finalize (PII unmask)`.
- **Rationale**:
  - Đáp ứng đồng thời độ trễ **P95 < 2.0s & chi phí < \$0.005 / lượt (`SC-001`, khớp Constitution §I)** (90–95% yêu cầu đi qua Fast Path chỉ tốn 1 lần gọi LLM ~0.8–1.2s) và độ tin cậy cao (**`SC-002`** 100% ép Glossary, **`SC-003`** 100% bảo toàn PII cho cả LLM chính lẫn MT fallback).
  - Tái sử dụng 100% hạ tầng có sẵn trong `src/`: `privacy_safety.py`, `bridge_store.py`, `translation_llm.py`.
- **Alternatives considered**:
  - *Single-shot LLM trần (không có Verifier)*: Bị loại vì ~5–10% lượt gọi có thể quên từ Glossary, làm mất thẻ `<CARD_1>` hoặc vỡ JSON.
  - *Multi-step ReAct / Tool-Calling Agent tự trị*: Bị loại vì mất 5–10 giây và tốn gấp 3–4 lần token, vi phạm `SC-001` và ngân sách 50 USD.

---

## 2. Hợp nhất API cho cả Web App MVP và Chrome Extension

- **Decision**: Dùng chung **1 endpoint công khai** `POST /api/v1/ai/writing-assist` tại NestJS Backend và **1 endpoint nội bộ** `POST /internal/v1/writing-assist` tại Python AI Service (bảo vệ bằng `X-Internal-Secret`).
  - Web App gửi `conversation_id` → NestJS kiểm tra thành viên phòng và lấy tối đa 6 tin gần nhất từ Redis (`memory:`).
  - Chrome Extension gửi trực tiếp mảng `recent_messages` (tối đa 6 chuỗi ≤ 400 ký tự) đọc từ DOM trang chat.
- **Rationale**: Tuân thủ Constitution §III (Hexagonal Architecture) & §V (Đơn giản trước), không trùng lặp logic AI, dùng chung JWT Auth, Rate Limit (`15 req/phút`), `TokenBudgetService` (50 USD), và ghi chi phí vào bảng `llm_usage_logs` sẵn có mà **không cần tạo thêm bảng DB mới**.
- **Alternatives considered**:
  - *Extension gọi thẳng Python AI Service*: Bị loại vì lộ `X-Internal-Secret` hoặc phải nhân đôi JWT Auth, Rate Limit và Budget check sang Python.

---

## 3. Chrome Extension Manifest V3 (`extension/`) — Tránh CORS & Cách ly CSS

- **Decision**:
  - Xây dựng Chrome Extension chuẩn **Manifest V3** bằng **Vanilla JS + Shadow DOM** (không cần bước build bundler phức tạp cho v1).
  - Mọi yêu cầu HTTP tới Backend chạy qua **`background.js` (Service Worker)** để tránh hoàn toàn lỗi CORS trên Messenger/Zalo/Telegram/Gmail.
  - Giao diện Popover vẽ trong **Shadow DOM** gắn vào `document.body` để không bị CSS của trang web đích làm vỡ bố cục.
  - Kích hoạt **chủ động** (bấm nút nổi `✨ LC` ở góc ô nhập hoặc phím tắt `Ctrl+Shift+G` per `FR-010`).
  - Hỗ trợ **4 Platform Adapters** (`messenger.com`, `chat.zalo.me`, `web.telegram.org`, `mail.google.com`) + ưu tiên đoạn bôi đen (`window.getSelection()`) cho mọi trang web khác (`FR-011`).
- **Rationale**: Nhẹ, dễ cài ngay qua `chrome://extensions` → **Load unpacked**, không làm chậm trang chat, tiết kiệm token theo đúng `FR-010`.
- **Alternatives considered**:
  - *Tự động check sau 1.5s ngừng gõ*: Bị loại theo quyết định `1A` (`FR-010`) để tiết kiệm ngân sách 50 USD và tránh làm phiền khi chat nhanh.
  - *Build Extension bằng Vite/CRXJS*: Không cần thiết cho v1 vì Extension chỉ gồm 4 file nhỏ gọn (`manifest.json`, `popup.*`, `background.js`, `content.js`).

---

## 4. Ghi nhận chi phí & Cơ chế Fallback an toàn

- **Decision**:
  - NestJS ghi token & chi phí của `writing-assist` vào bảng `llm_usage_logs` hiện có (tái dùng `LlmTask.TRANSLATE` hoặc log chi phí trực tiếp vào `llm_usage_logs` để **không yêu cầu Prisma migration mới** gây gián đoạn DB production).
  - Nếu LLM chính lỗi hoặc quá timeout `1.5s` (sau lượt repair nếu có), Harness tái sử dụng trực tiếp hàm `call_fallback_mt()` sẵn có trong `src/services/translation_llm.py` (`google-gtx-fallback`, `cost_usd = 0.0`, không phát sinh phí dịch vụ theo lượt) kết hợp bước thay thế Glossary xác định + chuẩn hóa khoảng trắng/dấu câu, trả về `source: "fallback"` kèm đủ trường `back_translation` (`null` nếu trùng ngôn ngữ) và 2 khóa `variants` (`literal`, `mt_assisted`). Chỉ khi cả LLM lẫn `call_fallback_mt()` cùng lỗi mới trả `503 AI_UNAVAILABLE`, **tuyệt đối không làm mất chữ trong ô nhập của người dùng**.
- **Rationale**: Giữ không cần migration DB mới, tương thích ngay với hệ thống đã deploy và mọi bài test E2E hiện tại.
