# Tasks: AI Writing Copilot — Web App & Chrome Extension (`005-writing-copilot`)

**Input**: Design documents from `/specs/005-writing-copilot/`  
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/writing-assist-api.yaml](./contracts/writing-assist-api.yaml), [quickstart.md](./quickstart.md)  
**Checklists**: [requirements.md](./checklists/requirements.md) (16/16 PASS), [writing-copilot.md](./checklists/writing-copilot.md) (50/50 PASS)

**Tests**: BẮT BUỘC tuân thủ **Red → Green → Refactor** theo Constitution §II — mỗi nhóm test chạy **ĐỎ (FAIL)** trước khi viết code triển khai tương ứng.

**Role Tags (Constitution §VI)**: `[AI]` Python AI Service (`src/`) · `[BE]` NestJS Backend (`backend/`) · `[FE]` Web App (`frontend/`) & Giao diện/DOM Chrome Extension (`extension/`) · `[FS]` Fullstack / Service Worker Integration / Verification

---

## Phase 1: Setup & Shared Contracts

**Purpose**: Định nghĩa schema Pydantic và DTO NestJS khớp 100% hợp đồng [writing-assist-api.yaml](./contracts/writing-assist-api.yaml).

### Tests for Phase 1 & PII Helper ⚠️ (Red → Green Gate — Constitution §II)
- [x] T022 [P] [AI] Viết unit test & chạy ĐỎ trước `T001` và `T005` phủ kiểm tra schema `InternalWritingAssistRequest` (mở rộng `UnifiedMessageEvent` với `trigger_mode = "writing_assist"`, `target_langs` trong `en/vi/ja`, `tone` mặc định `fix_only`, `raw_content` `1..5000`, `recent_messages` tối đa 6 × 400), `InternalWritingAssistResponse` (bọc `UnifiedTranslationResult` + `writing_assist` với `back_translation` bắt buộc có mặt, `variants` tối thiểu 2 khóa, `source` trong `llm|fallback`) và `detect_uncertain_password_spans()` trong `tests/test_api/test_writing_schemas_and_pii.py`
- [x] T023 [P] [BE] Viết unit test & chạy ĐỎ trước `T002` phủ kiểm tra validation `WritingAssistDto` (`class-validator` cho `target_lang`, `text`, `tone`, `recent_messages`) và ánh xạ `AiBridgeClient.writingAssist()` sang `UnifiedMessageEvent` / `UnifiedTranslationResult` trong `backend/src/writing-assist/dto/writing-assist.dto.spec.ts`

### Implementation for Phase 1
- [x] T001 [P] [AI] Bổ sung `WritingOptions`, `WritingEditItem`, `WritingAssistResult`, `InternalWritingAssistRequest` (kế thừa `UnifiedMessageEvent`, `trigger_mode: "writing_assist"`) và `InternalWritingAssistResponse` (kế thừa `UnifiedTranslationResult` + `writing_assist`) trong `src/models/bridge_schemas.py`
- [x] T002 [P] [BE] Tạo `WritingAssistDto` (có `@ApiProperty` / `@ApiPropertyOptional` cho Swagger `/docs`) trong `backend/src/writing-assist/dto/writing-assist.dto.ts` và bổ sung method `writingAssist()` ánh xạ sang `UnifiedMessageEvent` / `UnifiedTranslationResult` trong `backend/src/common/ai/ai-bridge.client.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Hoàn thiện chốt bảo vệ ngân sách nguyên tử (`atomic budget guard` cho yêu cầu đồng thời Web + Extension) và bộ phát hiện vùng nghi ngờ mật khẩu chưa chắc chắn (`FR-006`, `FR-007`).

### Tests for Foundational ⚠️ (Red → Green Gate)
- [x] T003 [P] [BE] Viết unit test & chạy ĐỎ trước `T004` phủ giữ chỗ ngân sách nguyên tử (`reserveBudget` chặn yêu cầu đồng thời vượt phần còn lại bằng `402 BUDGET_EXHAUSTED`, `reconcileBudget` cập nhật chi phí thực tế, `releaseBudget` giải phóng 100% khi lỗi/hủy/timeout) trong `backend/src/common/ai/token-budget.service.spec.ts`

### Implementation for Foundational
- [x] T004 [BE] Mở rộng `TokenBudgetService` thêm cơ chế giữ chỗ & đối soát ngân sách nguyên tử (`reserveBudget`, `reconcileBudget`, `releaseBudget`) dùng chung cho cả Web App và Extension trong `backend/src/common/ai/token-budget.service.ts`
- [x] T005 [P] [AI] Mở rộng `src/services/privacy_safety.py` bổ sung hàm `detect_uncertain_password_spans(text)` (đã có test ĐỎ ở `T022`) nhận diện chuỗi nghi ngờ mật khẩu chưa rõ ranh giới (ngoài 3 mẫu PII chắc chắn `CARD`, `CCCD`, `SECRET`) phục vụ bước xác nhận của người dùng (`FR-006`, `SC-003`)

**Checkpoint**: Nền tảng bảo mật PII và ngân sách nguyên tử sẵn sàng; các User Story có thể triển khai theo thứ tự ưu tiên.

---

## Phase 3: User Story 1, 2 & 4 — Lõi Harness Agent (`[AI]`) & API Gateway (`[BE]`) (Priority: P1)

**Goal**: Cung cấp API dùng chung `POST /api/v1/ai/writing-assist` → `POST /internal/v1/writing-assist` chạy **Lightweight Harness Agent** (`1 Fast Pass + Conditional 1-Retry`) sửa grammar/wording, gõ trộn ép Glossary, 4 tone + 2 variants, giải thích tiếng Việt, dịch ngược kiểm chứng (`null` khi trùng ngôn ngữ), che/mở PII 100%, chống Prompt Injection, rate limit `15/phút` gộp chung theo `user_id` và ghi chi phí vào `llm_usage_logs`.

**Independent Test**: Gửi câu nháp sai ngữ pháp có chêm từ tiếng Việt (`khung gầm`) và số thẻ PII qua `POST /api/v1/ai/writing-assist`, xác nhận trả về câu đã sửa có `chassis`, giải thích tiếng Việt, bản dịch ngược, số thẻ được khôi phục nguyên vẹn, và ghi nhận chi phí vào `llm_usage_logs`.

### Tests for US1, US2 & US4 ⚠️ (Red → Green Gate)
- [x] T006 [P] [US1] [US2] [AI] Viết test & chạy ĐỎ trước `T007`–`T008` phủ sửa grammar/wording, gõ trộn ép Glossary (`SC-002`), 4 tone (`fix_only`/`professional`/`friendly`/`concise`) + tối thiểu 2 `variants`, `back_translation` bắt buộc có mặt (`null` khi `target_lang === native_lang`), che/mở PII (`SC-003`) trên **cả nhánh LLM chính lẫn nhánh MT fallback `call_fallback_mt()`** (xác nhận PII đã bị che trước khi truyền vào `call_fallback_mt()` và khôi phục 100% ở output fallback), kích hoạt vòng `Conditional 1-Retry` khi Pass 1 sót Glossary/PII, chuyển mạch tường minh sang **chế độ dự phòng không phí qua `call_fallback_mt()` (`source: "fallback"`, `cost_usd = 0.0`, đủ `back_translation`, 2 khóa `variants: { literal, mt_assisted }` giữ nguyên ý/bám tone, và `edits[]` ghi rõ từng thay đổi Glossary/grammar/wording kèm lý do tiếng Việt)** khi LLM lỗi/quá `1.5s` (Constitution §II), chống Prompt Injection ở cả `text` & `recent_messages`, và xác thực `X-Internal-Secret` trong `tests/test_agents/test_writing_harness.py` và `tests/test_api/test_writing_assist_route.py`
- [x] T009 [P] [US4] [BE] Viết E2E test & chạy ĐỎ trước `T010` phủ JWT `401`, validation `target_lang` (`en/vi/ja`) & độ dài `1..5000` (`400`), non-member `conversation_id` (`403`), đồng thời vượt ngân sách 50 USD (`402`), rate limit `15/phút` gộp theo `user_id` (`429`), trả tường minh `source: "fallback"` khi LLM lỗi/timeout và chỉ trả `503 AI_UNAVAILABLE` (+ giải phóng giữ chỗ ngân sách) khi cả LLM lẫn fallback cùng lỗi, và ghi `llm_usage_logs` trong `backend/test/writing-assist.e2e-spec.ts`

### Implementation for US1, US2 & US4
- [x] T007 [US1] [US2] [AI] Bổ sung `build_writing_assist_prompt()` (cô lập `<draft>` & `<context>` chống Prompt Injection, ép Glossary, giải thích tiếng Việt) và `call_writing_assist_llm()` (`json_mode=True`, timeout `1.5s`) trong `src/services/translation_llm.py`
- [x] T008 [US1] [US2] [AI] Xây dựng LangGraph Harness Agent (`pre_harness` → `draft_llm` → `post_verifier` [Schema + PII/Numbers + Glossary] → `repair_llm` tối đa 1 lần → `fallback_writing` [tái sử dụng `call_fallback_mt()` (`google-gtx-fallback`, `cost_usd = 0.0`) + thay Glossary xác định + chuẩn hóa, trả `source: "fallback"`, đủ `back_translation` và `variants: { literal, mt_assisted }` khi LLM lỗi/timeout `1.5s`] → `finalize`) trong `src/agents/writing_harness.py` và gắn route `POST /internal/v1/writing-assist` trong `src/api/internal_routes.py`
- [x] T010 [US4] [BE] Xây dựng `WritingAssistModule` (`WritingAssistService` tích hợp `TokenBudgetService` giữ chỗ/đối soát, đọc Redis context nếu có `conversation_id`, truyền nguyên vẹn `source: "llm" | "fallback"`, giải phóng giữ chỗ nếu `503`, ghi `llm_usage_logs`; `WritingAssistController` gắn `JwtAuthGuard` + `@Throttle` 15/phút theo `user_id`) trong `backend/src/writing-assist/` và đăng ký trong `backend/src/app.module.ts`

**Checkpoint**: Toàn bộ lõi AI Harness & Backend API hoạt động độc lập, test được ngay qua Swagger UI (`http://localhost:3000/docs`).

---

## Phase 4: User Story 1 & 2 — Giao Diện Trợ Lý Soạn Thảo Trên Web App MVP (`[FE]`) (Priority: P1)

**Goal**: Gắn nút **`✨ Chuốt câu`** và phím tắt **`Ctrl+Shift+G`** ngay tại khung nhập chat Web App, hiển thị Popover gợi ý (chọn `target_lang` `en/vi/ja`, 4 Tone, danh sách `edits[]` tiếng Việt, `back_translation`, 2 variants), hộp thoại xác nhận PII không chắc chắn, chống ghi đè khi sửa nháp giữa chừng, chuẩn accessibility (`role="dialog"`, `Esc` trả focus) và nút **"Áp dụng"** không tự gửi tin.

**Independent Test**: Mở phòng chat Web App, nhập câu nháp, bấm `✨ Chuốt câu` (hoặc `Ctrl+Shift+G`), đổi Tone, bấm **Áp dụng** và xác nhận nội dung ô nhập được cập nhật mà không tự gửi tin nhắn.

### Tests for Web App UI ⚠️ (Red → Green Gate)
- [ ] T011 [P] [US1] [US2] [FE] Viết component test & chạy ĐỎ trước `T012`–`T013` phủ hiển thị Popover, chọn `target_lang` & 4 Tone, hiển thị `edits[]` + `back_translation`, hiển thị nhãn **`FALLBACK`** kèm nút **"Thử lại với AI"** khi nhận `source: "fallback"`, bước xác nhận PII chưa chắc chắn (từ chối thì không gọi API), cảnh báo khi sửa nháp giữa chừng, điều hướng phím `Esc` trả focus (`role="dialog"`, `aria-live`), và bấm **Áp dụng** không tự gửi tin trong `frontend/src/components/chat/__tests__/WritingAssistPopover.test.jsx`

### Implementation for Web App UI
- [ ] T012 [US1] [US2] [FE] Thêm hàm `api.writingAssist()` trong `frontend/src/services/api.js` và xây dựng component `WritingAssistPopover` (chọn `en/vi/ja`, 4 Tone, danh sách `edits[]`, `back_translation`, 2 variants, hiển thị rõ nhãn **`FALLBACK`** + nút **"Thử lại với AI"** khi `source: "fallback"`, hộp thoại xác nhận PII, xử lý lỗi `402`/`429`/`503` + nút *"Thử lại"*, đầy đủ `role="dialog"`/`aria-label`/`aria-live`/`Esc`) trong `frontend/src/components/chat/WritingAssistPopover.jsx`
- [ ] T013 [US1] [US2] [FE] Tích hợp nút **`✨ Chuốt câu`** và phím tắt **`Ctrl+Shift+G`** vào khung nhập tin nhắn trong `frontend/src/components/chat/ChatArea.jsx` (khóa nút khi đang tải, cảnh báo nếu user sửa nháp khi đang chờ, bấm **Áp dụng** chỉ điền vào ô nhập và giữ focus)

**Checkpoint**: Web App MVP đã có đầy đủ AI Writing Copilot chạy end-to-end với Backend & AI Service.

---

## Phase 5: User Story 3 — Chrome Extension Manifest V3 (`[FE]` & `[FS]`) (Priority: P2)

**Goal**: Cho phép dùng trọn bộ Writing Copilot ngay trên **Messenger, Zalo Web, Telegram Web, Gmail** và mọi trang web khác qua Chrome Extension Manifest V3 (không cần bundler), dùng chung tài khoản/Glossary/ngân sách với Web App, có Shadow DOM chống vỡ CSS, Background Service Worker chống CORS, công tắc quyền riêng tư *"Đọc ngữ cảnh cuộc chat"* và điền chính xác vào cả `textarea`/`input` lẫn `contenteditable`.

**Independent Test**: Load unpacked thư mục `extension/` vào Chrome, đăng nhập tài khoản LinguaChat, mở Messenger/Zalo/Telegram/Gmail, đặt con trỏ vào ô nhập, bấm nút nổi **`✨ LC`** (hoặc `Ctrl+Shift+G`), xác nhận Popover hiện đúng và bấm **Áp dụng** điền chữ vào ô nhập mà không tự gửi tin (`SC-004`, `SC-005`).

### Tests for Chrome Extension ⚠️ (Red → Green Gate — Constitution §II)
- [ ] T021 [P] [US3] [FE] Viết test tự động & chạy ĐỎ trước `T014`–`T017` (Vitest + JSDOM) phủ toàn bộ kịch bản Given/When/Then của User Story 3 & ma trận `SC-004`: 4 Platform Adapters (Messenger, Zalo Web, Telegram Web, Gmail chỉ đọc đúng thread đang mở) + Selection fallback (tối đa 6 × 400 ký tự), bật/tắt công tắc `"Đọc ngữ cảnh cuộc chat"`, ưu tiên Tone (`Popover > Popup > fix_only`), phím tắt `Ctrl+Shift+G` bỏ qua trang LinguaChat Web App, hiển thị nhãn **`FALLBACK`** kèm nút **"Thử lại với AI"** khi nhận `source: "fallback"`, điền chính xác không tự gửi trên cả `textarea`/`input` lẫn `contenteditable` (≥ 8 ca cho 4 trang × 2 lượt), ≥ 5 ca lỗi mạng / sửa nháp giữa chừng không mất chữ, và xử lý `401`/`403 LOCKED` trong `extension/__tests__/extension.test.mjs`

### Implementation for Chrome Extension
- [ ] T014 [P] [US3] [FE] Tạo `extension/manifest.json` (Manifest V3: `storage`, `host_permissions` cho Messenger, Zalo Web, Telegram Web, Gmail và Backend API, đăng ký `background.js` & `content.js`)
- [ ] T015 [P] [US3] [FE] Xây dựng `extension/popup.html` & `extension/popup.js` (đăng nhập tài khoản LinguaChat qua `POST /api/v1/auth/login`, lưu JWT + Backend URL + `target_lang` + `default_tone` vào `chrome.storage.local`, hiển thị trạng thái phiên & thông báo nếu tài khoản bị `LOCKED`)
- [ ] T016 [US3] [FS] Xây dựng `extension/background.js` (Service Worker nhận message từ `content.js`, gắn `Authorization: Bearer <token>`, gọi `POST /api/v1/ai/writing-assist` tránh CORS, chuẩn hóa lỗi `401`/`402`/`403`/`429`/`503`)
- [ ] T017 [US3] [FE] Xây dựng `extension/content.js` (nút nổi `✨ LC`, phím tắt `Ctrl+Shift+G` bỏ qua trên LinguaChat Web App, 4 Platform Adapters gồm Messenger/Zalo/Telegram và Gmail chỉ lấy tối đa 6 thư trong đúng thread đang mở + Selection fallback, công tắc `"Đọc ngữ cảnh cuộc chat"`, hộp thoại xác nhận PII, Shadow DOM Popover chuẩn a11y + ưu tiên Tone `Popover > Popup > fix_only` + hiển thị nhãn **`FALLBACK`** kèm nút **"Thử lại với AI"** khi `source: "fallback"`, và điền chính xác cho cả `textarea`/`input` lẫn `contenteditable` không tự gửi tin)
- [ ] T018 [P] [US3] [FE] Viết hướng dẫn cài đặt `Load unpacked` kèm **biểu mẫu bấm giờ đo nghiệm thu `SC-005`** (`start_time`, `end_time`, `elapsed_seconds < 120s`, điều kiện tiên quyết & kết quả `PASS/FAIL` với người dùng mới) trong `extension/README.md`

**Checkpoint**: Chrome Extension chạy độc lập trên trình duyệt Chromium, vượt qua bộ test `T021` (Green) và dùng chung 100% API với Web App MVP.

---

## Phase 6: Polish, Eval & End-to-End Verification

**Purpose**: Đo lường định lượng theo `SC-001`..`SC-005` và xác nhận toàn bộ test suite trên cả 4 tầng đều PASS.

- [x] T024 [P] [AI] Viết bộ Unit Test Benchmark AI tất định (`$0` token, `< 15s` CI) phủ 6 nhóm `BM-01`..`BM-06` (toán học `compute_bleu_4` đa ngôn ngữ, trần chi phí `< $0.005/lượt` & Cascade Router, micro-benchmark `detect_language < 5ms` trên câu `5.000` ký tự, cắt mạch `1.5s` & burst 50 phòng Luồng 1 + HITL `< 10ms`, grounding `evidence_quote` 100% Luồng 2, kiểm chứng cổng Harness `SC-001`..`SC-003` + kiểm tra hợp đồng `T019` chạy ĐỎ trước khi tạo `writing_copilot_golden.json` / `writing_copilot_eval.py`, và zero-leak PII spy + chống Prompt Injection/PhishTank) trong `tests/benchmark/`
- [x] T019 [P] [AI] Tạo tập dữ liệu kiểm thử **≥ 20 câu kiểm thử tổng cộng** để đo `SC-001` (`P95 < 2.0s` và chi phí trung bình `< $0.005/lượt`), trong đó bao gồm **≥ 15 câu gõ trộn có thuật ngữ Glossary ACTIVE theo đúng ma trận phân bố `SC-002` (Việt–Anh ≥ 8 câu, Anh–Việt ≥ 7 câu; `AUTOMOTIVE` ≥ 5 câu, `REAL_ESTATE` ≥ 5 câu, `GENERAL` ≥ 5 câu)** để đo `SC-002` (`100%`) và các mẫu PII đại diện (`CARD`, `CCCD`, `OTP`, uncertain password span) + Prompt Injection cho cả nhánh LLM lẫn MT fallback để đo `SC-003` (`100%`) trong `eval/datasets/writing_copilot_golden.json` và script đánh giá `eval/writing_copilot_eval.py`
- [ ] T020 [FS] Chạy toàn bộ test suite (`pytest`, `backend` Jest + E2E, `frontend` Vitest + `vite build`, `extension` test `T021`), xác nhận ma trận **`SC-004`** (**5 nền tảng**: Web App + Messenger + Zalo + Telegram + Gmail × ≥ 2 lần/nền tảng phủ cả `textarea`/`input` và `contenteditable`, tổng ≥ 10 lượt áp dụng + ≥ 5 ca lỗi mạng/sửa nháp giữa chừng không mất chữ), và ghi nhận kết quả bấm giờ **`SC-005`** (< 120s) theo `specs/005-writing-copilot/quickstart.md`

---

## Dependencies & Execution Order

- **Phase 1 (`T022` Red → `T001` Green; `T023` Red → `T002` Green)** → **Phase 2 (`T003` Red → `T004` Green; `T022` Red → `T005` Green)**: Mọi task triển khai đều có test ĐỎ chạy trước theo Constitution §II.
- **Phase 3 (`[AI]` & `[BE]` Core)**:
  - `[AI]`: `T006 (Red)` → `T007`, `T008 (Green)`
  - `[BE]`: `T009 (Red)` → `T010 (Green)` (có thể làm song song với `[AI]` nhờ mock `AiBridgeClient` trong E2E test!)
- **Phase 4 (`[FE]` Web App)** & **Phase 5 (`[FE]`/`[FS]` Chrome Extension)**: Có thể làm song song ngay sau khi hợp đồng Phase 1 cố định, và chạy end-to-end ngay sau Phase 3.
  - `[FE]` Web App: `T011 (Red)` → `T012`, `T013 (Green)`
  - `[FE]`/`[FS]` Chrome Extension: `T021 (Red)` → `T014`, `T015` (song song) → `T016` → `T017` → `T018 (Green)`
- **Phase 6 (`T019`, `T020`)**: Chạy sau khi Phase 3–5 hoàn tất.

### Gợi ý phạm vi MVP trước (Incremental Delivery)
- **Đợt 1 (Lõi chạy được trên Swagger + Web App)**: Phase 1 → Phase 2 → Phase 3 (`T001`–`T010`) → Phase 4 (`T011`–`T013`).
- **Đợt 2 (Mở rộng sang Chrome Extension & Eval)**: Phase 5 (`T014`–`T018`) → Phase 6 (`T019`–`T020`).
