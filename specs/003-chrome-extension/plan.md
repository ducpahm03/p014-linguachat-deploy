# Implementation Plan: LinguaChat Browser Extension (`003-chrome-extension`)

**Branch**: `003-chrome-extension` | **Date**: 2026-12-02 | **Spec**: [`spec.md`](./spec.md)

**Input**: Feature specification from [`specs/003-chrome-extension/spec.md`](./spec.md)

---

## Summary

Xây dựng **LinguaChat Browser Extension** (Chrome/Edge Manifest V3) hoạt động song song với LinguaChat Web App và hợp nhất cả **chiều ĐỌC (dịch song song Telegram Web, Messenger, Zalo Web + Selection fallback)** lẫn **chiều VIẾT (Writing Copilot `✨ LC` / `Ctrl+Shift+G` từ `005-writing-copilot`)**:
- **Chế độ Guest (chưa đăng nhập)**: Extension chạy độc lập 100% ở client, gom batch tin nhắn trong vùng nhìn (tối đa 15 tin/lượt) qua chuỗi Google Translate miễn phí (`clients5` → `gtx` → `mymemory`) kế thừa từ `telegram-dual-translate`; khóa hoàn toàn các tính năng VIP và mời đăng nhập qua Web.
- **Đăng nhập đồng bộ qua Web (`?connect_extension=1`)**: Extension mở LinguaChat Web App (`LoginScreen`: Email/Password + Google Sign-In); sau khi đăng nhập thành công và người dùng bấm **"Kết nối với LinguaChat Extension"**, Web App truyền JWT & cấu hình qua `window.postMessage` (kiểm tra đúng `window.location.origin`) về Service Worker `background.js` lưu trong `chrome.storage.local`.
- **Chế độ VIP (đã đăng nhập)**: Kích hoạt module `backend/src/extension/` (`GET /extension/session`, `POST /extension/translate-batch`, `POST /extension/hitl-override`) gọi sang Python AI Service (`UnifiedMessageEvent`), áp dụng **Glossary RAG**, **che PII**, **HITL override 30 phút** (cô lập bằng `ext:{user_id}:{room_key}` trong Redis, không ghi tin nhắn thô xuống PostgreSQL), và **Writing Copilot** (`POST /api/v1/ai/writing-assist` đã sẵn có).

---

## Technical Context

**Language/Version**: JavaScript ES2022 (Chrome Extension MV3 — 0 runtime npm dependencies), React 18 / Vite 6 (`frontend/`), TypeScript 5 / NestJS 10 (`backend/`), Python 3.11+ / FastAPI / LangGraph (`src/`)  
**Primary Dependencies**: Chrome Extensions Manifest V3 APIs (`storage`, `tabs`, `scripting` optional fallback) + Shadow DOM (`extension/`); `@nestjs/common`, `@nestjs/jwt`, `RedisService`, `TokenBudgetService`, `AiBridgeClient` (`backend/`); `Vitest` + `JSDOM` (Extension & FE tests), `Jest` + `Supertest` (BE tests)  
**Storage**: Không thay đổi `prisma/schema.prisma`; `chrome.storage.local` (session + preferences ở browser), Redis TTL 30m (`cache:`, `hitl:ext:...`), đọc `users` & `glossary_terms`, ghi thống kê chi phí ẩn danh `llm_usage_logs` (`message_id = null`)  
**Testing**: Vitest + JSDOM (`extension/__tests__/extension.test.mjs`), Vitest RTL (`frontend/`), Jest + Supertest (`backend/test/extension.e2e-spec.ts`), `pytest` (`tests/`)  
**Target Platform**: Chromium Desktop Browsers (Google Chrome, Microsoft Edge) + Render/Vercel Web App  
**Project Type**: Browser Extension MV3 + Fullstack Web App integration  
**Performance Goals**: Guest hiển thị bản dịch đầu `< 60s`; Web SSO sync `< 5s`; VIP translation P95 `< 2.0s` (cutoff AI `1.5s` → fallback); Cache Hit UI `< 50ms`, tỷ lệ Cache Hit `> 60%`, chi phí `< $0.005/tin`, Glossary `≥ 90%`  
**Constraints**: Ephemeral Privacy tuyệt đối (không lưu tin nhắn Telegram/Messenger/Zalo vào DB); khóa 100% tính năng VIP khi Guest hoặc `LOCKED` (`SC-003`); chống vỡ CSS bằng Shadow DOM & prefix class cô lập; chống gửi trùng khi người dùng sửa nháp hoặc cuộn nhanh  
**Scale/Scope**: 1 thư mục `extension/` thống nhất (gồm cả `003` Dual Translate + `005` Writing Copilot), 1 module mỏng `backend/src/extension/`, 1 bridge xác nhận trên `frontend/src/App.jsx`

---

## Constitution Check

*GATE: Kiểm tra trước Phase 0 và xác nhận lại sau Phase 1 Design.*

- **§I (Chỉ số định lượng từ Spec)**: ✅ PASS — Toàn bộ ngưỡng (`15` tin/batch, `6` context × `400` ký tự, TTL `1800s`, AI timeout `1.5s`, P95 `< 2.0s`, `< $0.005/tin`, Glossary `≥ 90%`, Cache Hit `> 60%`, `< 50ms` UI cache) lấy đúng từ `spec.md` & Constitution §I.
- **§II (Test trước & Fallback tường minh)**: ✅ PASS — Giữ đúng quy trình Red → Green trên `extension/__tests__/`, `backend/test/extension.e2e-spec.ts`, `frontend/`. Khi AI chính lỗi/hết ngân sách/rate-limit ở chế độ VIP, Extension chuyển mạch minh bạch sang `FALLBACK` / `FREE_MT` với nhãn nguồn rõ ràng.
- **§III (Hợp đồng API & Hexagonal)**: ✅ PASS — Hợp đồng được đặc tả tại [`contracts/extension-api.yaml`](./contracts/extension-api.yaml) và kế thừa [`writing-assist-api.yaml`](../005-writing-copilot/contracts/writing-assist-api.yaml). Backend chuyển đổi payload sang chuẩn `UnifiedMessageEvent` trước khi gọi Python AI Service.
- **§IV (Bảo mật & Ephemeral Privacy)**: ✅ PASS — Không tự đẩy JWT từ Web App khi chưa có nút bấm xác nhận của người dùng (`?connect_extension=1`), kiểm tra `window.location.origin`, không lưu tin nhắn app chat ngoài vào PostgreSQL, PII masked trước AI.
- **§V (Đơn giản trước & Ranh giới Monorepo)**: ✅ PASS — Extension viết bằng Vanilla JS ES2022 + Shadow DOM (0 build step, load unpacked ngay vào Chrome/Edge); Backend chỉ thêm 1 module mỏng gọi lại `AiBridgeClient` & `TokenBudgetService` sẵn có.
- **§VI (Cộng tác Issues & PR)**: ✅ PASS — Không push thẳng vào `main`; phát triển trên nhánh `003-chrome-extension` và mở PR vào `main` sau khi test xanh & `speckit-converge` đạt chuẩn.

---

## Project Structure

### Documentation (this feature)

```text
specs/003-chrome-extension/
├── spec.md                              # Đã clarify xong (Clarifications 2026-12-02)
├── plan.md                              # File này
├── research.md                          # Quyết định kỹ thuật Phase 0
├── data-model.md                        # Schema storage client + Redis ephemeral keys + Adapters
├── quickstart.md                        # Kịch bản test E2E trên Chrome/Edge
├── checklists/
│   └── requirements.md                  # Spec quality checklist (16/16 PASS)
└── contracts/
    └── extension-api.yaml               # OpenAPI 3.0.3 cho Extension <-> Web/Backend
```

### Source Code (repository root)

```text
extension/                               # [MỚI] Browser Extension MV3 thống nhất (003 + 005)
├── manifest.json                        # MV3: storage, tabs; host_permissions (Tele, Mess, Zalo, Gmail, Web/API)
├── popup.html                           # Giao diện điều khiển: Guest vs VIP, Login qua Web, Layout, Tone, Privacy
├── popup.js                             # Quản lý state chrome.storage.local & đồng bộ phiên /api/v1/extension/session
├── background.js                        # Service Worker: Free MT chain (Guest) + VIP API calls + cache
├── content.js                           # Dual-translate observer/batcher + HITL edit + Shadow DOM Writing Copilot (✨ LC)
├── auth-bridge.js                       # Content script nhẹ trên Web App URL nhận xác nhận kết nối (?connect_extension=1)
├── style.css                            # CSS cô lập .lc-dual-row (side-by-side & stacked) + nút chỉnh sửa/nhãn nguồn
├── __tests__/
│   └── extension.test.mjs               # Vitest + JSDOM test (Guest vs VIP gate, Web handoff, Adapters, HITL, Copilot)
└── README.md                            # Hướng dẫn Load unpacked trên Chrome/Edge

backend/src/extension/                   # [MỚI] NestJS Adapter mỏng cho Extension VIP
├── dto/extension.dto.ts                 # Validation DTO cho translate-batch & hitl-override
├── extension.controller.ts              # GET session, POST translate-batch, POST hitl-override (JwtAuthGuard)
├── extension.service.ts                 # Check LOCKED/budget/cache/HITL + gọi AiBridgeClient + log usage ẩn danh
├── extension.module.ts
└── ../test/extension.e2e-spec.ts        # E2E test 401/402/403 LOCKED/200

frontend/src/
├── App.jsx                              # Thêm banner xác nhận "Kết nối với LinguaChat Extension" khi ?connect_extension=1
└── components/auth/__tests__/           # Bổ sung test xác nhận connect-extension bridge
```

**Structure Decision**: Tạo thư mục `extension/` tại root (đồng nhất với kế hoạch trong `005-writing-copilot/plan.md`) để `Load unpacked` trực tiếp vào Chrome/Edge mà không cần bước build phức tạp; phần Web App và Backend chỉ bổ sung tối thiểu tại `frontend/src/App.jsx` và `backend/src/extension/`.

---

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Thêm thư mục `extension/` tại repo root (ngoài `frontend/`, `backend/`, `src/`) | Cần gói Chrome/Edge Manifest V3 độc lập để `Load unpacked` trực tiếp lên trình duyệt | Đóng gói chung vào Vite build của `frontend/` làm rối cấu trúc Web App và yêu cầu user build lại mới cài được Extension |
