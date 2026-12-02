# Tasks: LinguaChat Browser Extension (`003-chrome-extension`)

**Input**: Design documents from `/specs/003-chrome-extension/`  
**Prerequisites**: [`plan.md`](./plan.md), [`spec.md`](./spec.md), [`research.md`](./research.md), [`data-model.md`](./data-model.md), [`contracts/extension-api.yaml`](./contracts/extension-api.yaml)  
**Tests**: Tuân thủ Constitution §II (Red → Green bắt buộc cho mọi kịch bản Given/When/Then).  
**Organization**: Gom nhóm theo User Story (`US1`–`US4`) kết hợp nhãn vai trò (`[BE]`, `[FE]`, `[FS]`) theo Constitution §VI.

## Format: `[ID] [P?] [Story] [Role] Description`

- **[P]**: Có thể chạy song song (khác file, không phụ thuộc task đang dở)
- **[Story]**: `US1`, `US2`, `US3`, `US4` (bỏ qua ở Setup/Foundational/Polish)
- **[Role]**: `[BE]` Backend NestJS, `[FE]` Frontend/Extension UI, `[FS]` Service Worker/Integration

---

## Phase 1: Setup (Cấu trúc Extension Manifest V3)

**Purpose**: Khởi tạo khung Manifest V3 cho Chrome/Edge và stylesheet cô lập `.lc-dual-row`.

- [X] T001 [P] [FE] Tạo [`extension/manifest.json`](../../../extension/manifest.json) chuẩn Manifest V3 (`storage`, `tabs`, `host_permissions` cho Telegram Web, Messenger, Zalo Web, Gmail, Backend/Web App URL, `clients5`/`translate.googleapis.com`/`mymemory`, đăng ký `background.js`, `content.js`, `auth-bridge.js`, `popup.html`)
- [X] T002 [P] [FE] Tạo [`extension/style.css`](../../../extension/style.css) cho dòng dịch song song `.lc-dual-row` (`side-by-side` & `stacked`), nhãn nguồn (`FREE_MT`, `AI`, `CACHE`, `FALLBACK`, `USER_EDIT`), nút sửa HITL tại chỗ và hộp thoại khóa VIP mà không làm lệch bố cục trang gốc
- [X] T003 [P] [FE] Tạo khung file test [`extension/__tests__/extension.test.mjs`](../../../extension/__tests__/extension.test.mjs) (Vitest + JSDOM + mock `chrome.storage.local`/`chrome.runtime`/`fetch`) và cập nhật [`extension/README.md`](../../../extension/README.md) hướng dẫn cài `Load unpacked` trên Chrome & Microsoft Edge

---

## Phase 2: Foundational (Backend VIP Adapter & Web Login Sync Bridge)

**Purpose**: Hạ tầng dùng chung bắt buộc phải có trước khi nối chế độ VIP (`US2`, `US3`, `US4`).

### Tests for Foundational Phase ⚠️ (Red → Green Gate — Constitution §II)

- [X] T004 [P] [BE] Viết E2E test đỏ trước tại [`backend/test/extension.e2e-spec.ts`](../../../backend/test/extension.e2e-spec.ts) phủ `GET /api/v1/extension/session` (`200`, `401`, `403 LOCKED`), `POST /api/v1/extension/translate-batch` (`400` >15 items, `401`, `402 BUDGET_EXHAUSTED`, `403 LOCKED`, `200` Cache Hit / LLM / Fallback + kiểm tra KHÔNG ghi tin nhắn thô vào bảng `messages`), và `POST /api/v1/extension/hitl-override` (`200` Redis TTL 1800s)
- [X] T005 [P] [FE] Viết test đỏ trước tại [`frontend/src/components/auth/__tests__/ExtensionConnectBanner.test.jsx`](../../../frontend/src/components/auth/__tests__/ExtensionConnectBanner.test.jsx) kiểm tra khi URL có `?connect_extension=1` và user đã đăng nhập thì hiển thị nút **"Kết nối với LinguaChat Extension"**, bấm nút sẽ phát `window.postMessage({ type: 'LINGUACHAT_EXTENSION_AUTH' })` đúng `window.location.origin` (không tự gửi trước khi bấm)

### Implementation for Foundational Phase

- [X] T006 [BE] Tạo [`backend/src/extension/dto/extension.dto.ts`](../../../backend/src/extension/dto/extension.dto.ts) với validation theo `contracts/extension-api.yaml` (`items` 1..15, text 1..5000, `recent_context` tối đa 6 phần tử × 400 ký tự)
- [X] T007 [BE] Tạo [`backend/src/extension/extension.service.ts`](../../../backend/src/extension/extension.service.ts) kiểm tra user ACTIVE (chặn `LOCKED` `403`), check Redis HITL (`hitl:ext:{user_id}:{room_key}...`), Redis Semantic Cache, `TokenBudgetService` giữ chỗ/đối soát, gọi `AiBridgeClient.processMessage()` với `UnifiedMessageEvent`, lưu `llm_usage_logs` (`message_id: null`), và KHÔNG ghi bảng `messages`/`translations`
- [X] T008 [BE] Tạo [`backend/src/extension/extension.controller.ts`](../../../backend/src/extension/extension.controller.ts) và [`backend/src/extension/extension.module.ts`](../../../backend/src/extension/extension.module.ts), đăng ký vào [`backend/src/app.module.ts`](../../../backend/src/app.module.ts) (gắn `JwtAuthGuard` + `@Throttle` 30 req/min); chạy `extension.e2e-spec.ts` xanh (Green)
- [X] T009 [FE] Tích hợp banner/modal **"Kết nối với LinguaChat Extension"** khi `?connect_extension=1` vào [`frontend/src/App.jsx`](../../../frontend/src/App.jsx) (hỗ trợ cả sau Email Login, Google Sign-In & Onboarding) và chạy Vitest xanh (Green)

**Checkpoint**: API Backend VIP & cầu nối xác nhận trên Web App hoạt động độc lập, toàn bộ test BE + FE xanh.

---

## Phase 3: User Story 1 — Dịch Chat Song Song Miễn Phí Không Cần Đăng Nhập (`Guest Mode`) (Priority: P1) 🎯 MVP

**Goal**: Cài xong dùng ngay không cần đăng nhập trên Telegram Web, Messenger, Zalo Web + bôi đen văn bản, dùng chuỗi Google Translate miễn phí và khóa 100% tính năng VIP.

**Independent Test**: Extension ở trạng thái `Guest` tự gom batch tối đa 15 tin trong vùng nhìn trên Telegram/Messenger/Zalo, chèn dòng dịch `FREE_MT` song song không lặp; bấm tính năng VIP bị chặn và mời đăng nhập qua Web (`SC-001`, `SC-003`, `SC-005`).

### Tests for User Story 1 ⚠️ (Red → Green Gate)

- [X] T010 [P] [US1] [FE] Bổ sung test vào [`extension/__tests__/extension.test.mjs`](../../../extension/__tests__/extension.test.mjs) kiểm tra Guest Mode: (a) tách văn bản sạch bỏ `.time`/`.reply`/`.reactions`/`.lc-dual-row`, bỏ qua số/emoji thuần túy; (b) gom lô viewport-first tối đa 15 tin và dùng lại cache trong bộ nhớ khi cuộn 50 tin liên tiếp (`0` chèn lặp); (c) chuỗi fallback miễn phí `clients5` → `gtx` → `mymemory` trong `background.js`; (d) chặn 100% tính năng VIP khi `mode === 'guest'` (0 request Backend AI)

### Implementation for User Story 1

- [X] T011 [US1] [FS] Cài đặt engine dịch miễn phí cho Guest trong [`extension/background.js`](../../../extension/background.js) (`clients5.google.com` batch POST → fallback `translate.googleapis.com` → `mymemory`), quản lý trạng thái mặc định `guest` trong `chrome.storage.local` và chặn mọi action VIP khi chưa có token hợp lệ
- [X] T012 [US1] [FE] Cài đặt DOM Adapters (Telegram K/A, Messenger, Zalo Web, Selection fallback), `IntersectionObserver` + `MutationObserver`, bộ lọc tin phi ngôn ngữ/trích dẫn, bộ nhớ đệm cuộn trang và hàm tiêm dòng dịch `.lc-dual-row` kèm badge `FREE_MT` + khóa tính năng VIP trong [`extension/content.js`](../../../extension/content.js)

**Checkpoint**: User Story 1 chạy hoàn chỉnh như một MVP độc lập ở chế độ Guest.

---

## Phase 4: User Story 2 — Đăng Nhập Chuyển Hướng Sang Web App & Đồng Bộ Phiên Tự Động (Priority: P1)

**Goal**: Bấm Đăng nhập trên Extension → mở Web App → xác nhận đồng bộ phiên (`access_token`, `user`, `preferred_lang`) về Extension trong `< 5s` và tự hạ cấp về Guest nếu hết hạn hoặc bị `LOCKED`.

**Independent Test**: Bấm "Đăng nhập qua Web" từ Popup, xác nhận trên Web App `?connect_extension=1`, Popup tự chuyển sang trạng thái `VIP`; thu hồi/khóa tài khoản → lượt VIP kế tiếp tự hạ về `Guest` (`SC-002`, `FR-003`, `FR-010`).

### Tests for User Story 2 ⚠️ (Red → Green Gate)

- [X] T013 [P] [US2] [FS] Bổ sung test vào [`extension/__tests__/extension.test.mjs`](../../../extension/__tests__/extension.test.mjs) kiểm tra: mở tab `<WEB_APP_URL>/?connect_extension=1`, nhận `LINGUACHAT_EXTENSION_AUTH` đúng `origin` lưu vào `chrome.storage.local`, bỏ qua `postMessage` sai `origin`, và tự hạ cấp về `guest` khi `/api/v1/extension/session` trả `401` hoặc `403 LOCKED`

### Implementation for User Story 2

- [X] T014 [P] [US2] [FS] Tạo [`extension/auth-bridge.js`](../../../extension/auth-bridge.js) chạy trên origin Web App cấu hình (`localhost:5173` & Vercel URL), xác thực `event.source === window` + `origin` khớp Web App URL trước khi gửi message `SAVE_EXTENSION_AUTH` về `background.js`
- [X] T015 [US2] [FE] Xây dựng [`extension/popup.html`](../../../extension/popup.html) & [`extension/popup.js`](../../../extension/popup.js): hiển thị card trạng thái `Guest` vs `VIP` (tên, ngôn ngữ ưu tiên), nút **"Đăng nhập qua Web"**, nút **"Đồng bộ / Kiểm tra phiên"** (`GET /api/v1/extension/session`), nút Đăng xuất Extension, cấu hình Web URL / Backend URL
- [X] T016 [US2] [FS] Cập nhật [`extension/background.js`](../../../extension/background.js) xử lý `SAVE_EXTENSION_AUTH`, `SYNC_SESSION`, phát sự kiện cập nhật cho các tab chat đang mở và tự hạ về `guest` kèm thông báo khi nhận HTTP `401` / `403 LOCKED`

**Checkpoint**: Luồng đăng nhập 1 chạm qua Web App & thu hồi phiên `LOCKED` hoạt động trơn tru.

---

## Phase 5: User Story 3 — Dịch AI Ngữ Cảnh, Glossary, Che PII, Fallback & HITL Override (`VIP Mode`) (Priority: P1)

**Goal**: Khi đã VIP, dịch chat trên Telegram/Messenger/Zalo qua LinguaChat AI + Glossary (`≥ 90%`) + PII masking + HITL chỉnh sửa đồng bộ 30 phút (`USER_EDIT`) và chuyển mạch tường minh khi quá `1.5s` / hết ngân sách.

**Independent Test**: Đã VIP mở chat có từ Glossary (`chassis`/`khung gầm`), nhận nhãn `AI`; sửa HITL tại chỗ → lặp lại câu tương tự trong 30 phút hiện `USER_EDIT`; giả lập `402`/`503` → chuyển mạch sang `FALLBACK`/`FREE_MT` có chỉ thị rõ (`SC-004`).

### Tests for User Story 3 ⚠️ (Red → Green Gate)

- [X] T017 [P] [US3] [FS] Bổ sung test vào [`extension/__tests__/extension.test.mjs`](../../../extension/__tests__/extension.test.mjs) phủ VIP translation batching gửi tối đa 6 câu ngữ cảnh tới `POST /api/v1/extension/translate-batch`, hiển thị badge `AI` / `CACHE` / `FALLBACK` / `USER_EDIT`, luồng HITL edit gọi `POST /api/v1/extension/hitl-override` cập nhật cache tức thời, và fallback về Free MT khi Backend trả `402` (`BUDGET_EXHAUSTED`) / `429` / `503`

### Implementation for User Story 3

- [X] T018 [US3] [FS] Bổ sung handler `TRANSLATE_VIP_BATCH` và `HITL_OVERRIDE` trong [`extension/background.js`](../../../extension/background.js) gắn `Authorization: Bearer <token>`, fallback tự động sang Free MT khi gặp `402`/`429`/`503` (gắn `source: 'fallback'`) và tự hạ về `guest` khi `401`/`403`
- [X] T019 [US3] [FE] Nâng cấp [`extension/content.js`](../../../extension/content.js) thu thập `recent_context` (tối đa 6 tin gần nhất, mỗi tin tối đa 400 ký tự theo DOM hiện tại), hiển thị badge nguồn & thuật ngữ Glossary áp dụng, và gắn nút **Sửa (HITL) / Đánh giá ⭐** ngay trên mỗi `.lc-dual-row` trong chế độ VIP

**Checkpoint**: Chế độ VIP dịch AI, Glossary, Fallback & HITL chạy end-to-end trên các app chat ngoài.

---

## Phase 6: User Story 4 — Cài Đặt Linh Hoạt, Công Tắc Riêng Tư & Writing Copilot (`005` Integration) (Priority: P2)

**Goal**: Tùy chỉnh layout (`side-by-side` / `stacked`), bật/tắt theo domain, công tắc *"Đọc ngữ cảnh cuộc chat"* và nút **`✨ LC`** (`Ctrl+Shift+G`) Shadow DOM Popover sửa ngữ pháp/wording/tone trước khi gửi tin.

**Independent Test**: Đổi layout từ Popup cập nhật DOM ngay không cần F5; tắt *"Đọc ngữ cảnh"* → request không gửi `recent_context`; bấm `✨ LC` trên Messenger/Zalo/Telegram ở chế độ VIP sửa câu & bấm **Áp dụng** điền vào ô nhập không tự gửi; ở Guest hiện lời mời đăng nhập Web.

### Tests for User Story 4 ⚠️ (Red → Green Gate)

- [X] T020 [P] [US4] [FE] Bổ sung test vào [`extension/__tests__/extension.test.mjs`](../../../extension/__tests__/extension.test.mjs) phủ: đổi `layout` & `disabled_hosts` live không cần reload, công tắc `read_context = false` ép `recent_context = []`, mở Shadow DOM Writing Copilot (`✨ LC` / `Ctrl+Shift+G`), Guest bị chặn với CTA đăng nhập Web, VIP gọi `POST /api/v1/ai/writing-assist`, hiển thị `FALLBACK` / xác nhận PII / cảnh báo sửa nháp giữa chừng và điền vào `textarea` + `contenteditable` không tự gửi tin

### Implementation for User Story 4

- [X] T021 [US4] [FS] Bổ sung handler `WRITING_ASSIST` (gọi `POST /api/v1/ai/writing-assist` cho VIP, chặn Guest) trong [`extension/background.js`](../../../extension/background.js) và lưu cài đặt `disabled_hosts`, `layout`, `read_context`, `default_tone` trong [`extension/popup.js`](../../../extension/popup.js) / [`extension/popup.html`](../../../extension/popup.html)
- [X] T022 [US4] [FE] Tích hợp Shadow DOM Popover **Writing Copilot (`✨ LC` & `Ctrl+Shift+G`)** + logic điền an toàn vào `textarea`/`input` lẫn `contenteditable` (Telegram/Messenger/Zalo/Gmail, bỏ qua khi đang mở LinguaChat Web App) và tôn trọng công tắc `read_context` vào [`extension/content.js`](../../../extension/content.js)

**Checkpoint**: Extension hợp nhất xong cả 2 chiều Đọc (`003`) & Viết (`005`) với phân tầng Guest / VIP đồng bộ Web App.

---

## Phase 7: Polish & Full Verification

**Purpose**: Kiểm chứng toàn bộ test suite trên cả 4 lớp và chuẩn bị PR sạch vào `main`.

- [X] T023 [FS] Cập nhật [`extension/README.md`](../../../extension/README.md) đầy đủ hướng dẫn cài đặt Chrome/Edge (`Load unpacked`), biểu mẫu kiểm thử `quickstart.md`, và lưu ý CORS/URL production
- [X] T024 [FS] Chạy toàn bộ test suite & build sau chỉnh sửa cuối cùng (`pytest tests/ -v`, `backend` `lint` + `build` + `test` + `test:e2e`, `frontend` `test` + `build`, `extension/__tests__/extension.test.mjs`), đảm bảo 0 lỗi, commit sạch lên nhánh `003-chrome-extension` và sẵn sàng mở PR vào `main`

---

## Dependencies & Execution Order

- **Phase 1 (`T001`–`T003`)**: Chạy song song ngay lập tức.
- **Phase 2 (`T004`–`T009`)**: Red test (`T004`, `T005`) trước implementation (`T006`→`T008`, `T009`); chặn `US2`–`US4`. (Riêng `US1` Guest Mode có thể song song sau Phase 1).
- **Phase 3 (`US1` — `T010`–`T012`)**: Giao diện MVP chạy được ngay ở chế độ Guest.
- **Phase 4 (`US2` — `T013`–`T016`)**: Phụ thuộc Phase 2 (`T008`, `T009`).
- **Phase 5 (`US3` — `T017`–`T019`)**: Phụ thuộc Phase 3 & Phase 4.
- **Phase 6 (`US4` — `T020`–`T022`)**: Phụ thuộc Phase 4 & `005-writing-copilot` backend (`/api/v1/ai/writing-assist` đã merge trên `main`).
- **Phase 7 (`T023`–`T024`)**: Xác nhận toàn bộ trước khi mở PR vào `main`.
