# Tasks: Web App MVP & Admin Portal (LinguaChat)

**Input**: Design documents from `/specs/002-webapp-mvp/`  
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/`  
**Format**: `- [ ] Txxx [P?] [Story?] [ROLE] Description (exact file path)`  
**Role Tags**:
- **`[BE]`**: Backend Dev (`backend/` — NestJS + Prisma + Socket.io + Redis)
- **`[FE]`**: Frontend Dev (`frontend/` — React + Vite + TailwindCSS)
- **`[FS]`**: Fullstack Dev (Docker, Env, Tích hợp đầu cuối, Deploy)
- **`[AI]`**: AI Engineer (`src/` — Điểm nối cầu `ai-bridge.md` với `001-core-ai-engine`)

---

## Phase 1: Setup (Khởi tạo Monorepo & Hạ tầng)

**Purpose**: Dựng khung dự án `backend/`, `frontend/` và hạ tầng PostgreSQL (`pgvector`) + Redis dùng chung.

- [x] T001 [FS] Cập nhật `docker-compose.yml` bổ sung service `postgres` (`pgvector/pgvector:pg16`), `redis` (`redis:7-alpine`) và mạng nội bộ trong `docker-compose.yml`
- [x] T002 [P] [BE] Khởi tạo dự án NestJS 10 + TypeScript + cài đặt `@nestjs/websockets`, `@nestjs/platform-socket.io`, `@nestjs/jwt`, `@nestjs/swagger`, `nodemailer`, `bcrypt`, `prisma`, `ioredis`, `class-validator` và cấu hình test runner **Jest + Supertest** trong `backend/package.json` (kèm Swagger UI `/docs` trong `backend/src/main.ts`)
- [x] T003 [P] [FE] Khởi tạo dự án React 18 + Vite + TailwindCSS + `socket.io-client`, `axios`, `lucide-react`, `zustand` và cấu hình test runner **Vitest + React Testing Library** trong `frontend/package.json`
- [x] T004 [P] [FS] Tạo file mẫu biến môi trường `backend/.env.example` và `frontend/.env.example` khớp cổng `3000`, `5173`, `8000`

---

## Phase 2: Foundational (Nền tảng Cốt lõi — Bắt buộc trước mọi User Story)

**Purpose**: Database 18 bảng từ `ERD.png`, Seed data, Redis Service, JWT Auth Guard và Axios/Socket base client.

**⚠️ CRITICAL**: Không bắt đầu code User Story nào trước khi Phase 2 hoàn tất.

- [x] T005 [BE] Định nghĩa toàn bộ 18 bảng từ `data-model.md` (kèm extension `pgvector` cho `glossary_terms.embedding` và `conversation_memories.embedding`) trong `backend/prisma/schema.prisma`
- [x] T006 [BE] Chạy Prisma migration khởi tạo DB và viết seed script tạo `languages` (`vi`, `en`, `ja`), 4 `agent_settings` mặc định, 1 `ADMIN` (`admin@linguachat.local`) và 2 `USER` mẫu trong `backend/prisma/seed.ts`
- [x] T007 [P] [BE] Xây dựng `RedisService` quản lý kết nối `ioredis` và helper cho 4 loại key (`cache:`, `memory:`, `hitl:`, `state:` với TTL 30 phút) trong `backend/src/common/redis/redis.service.ts`
- [x] T008 [P] [BE] Xây dựng `AiBridgeClient` gọi `POST /internal/v1/process-message`, `/hitl-override` và `/glossary/embed` theo `contracts/ai-bridge.md` (đính kèm header `X-Internal-Secret`, timeout 3.0s & error handling) trong `backend/src/common/ai/ai-bridge.client.ts`
- [x] T009 [P] [BE] Cấu hình `ValidationPipe` toàn cục, `JwtAuthGuard` (check `jwt_blacklist:{jti}` & `LOCKED`), `RolesGuard` (`USER`/`ADMIN`), `@nestjs/throttler` Rate Limiting (`10/phút` login, `30/phút` gửi tin, `5/phút` retry) và Exception Filter trong `backend/src/common/guards/`
- [x] T010 [P] [FE] Tạo Axios instance (tự động gắn JWT Bearer token, xử lý 401/403) và Zustand `useAuthStore` trong `frontend/src/api/client.ts` và `frontend/src/store/auth.store.ts`

**Checkpoint**: Database 18 bảng sẵn sàng, Redis hoạt động, Auth Guard, Frontend API client và test runners (Jest/Vitest) đã sẵn sàng — **mở khóa chạy ĐỎ (Red) cho các task test từ Phase 3 trở đi**.

---

## Phase 3: User Story 1 - Đăng ký, Đăng nhập & Thiết lập Ngôn ngữ Cá nhân (Priority: P1) 🎯 MVP

**Goal**: Cho phép End User/Admin đăng ký, đăng nhập (JWT 7 ngày), đăng xuất, đổi `preferred_lang` và `display_mode` (`ORIGINAL`/`TRANSLATED`/`BOTH`).

**Independent Test**: Đăng ký 2 tài khoản (`vi` & `en`), đăng nhập, đổi `display_mode`, thử đăng nhập tài khoản `LOCKED` (bị chặn), và đăng xuất.

### Tests for US1 ⚠️ (Red → Green Gate)
> **BẮT BUỘC (Constitution §II — Red → Green → Refactor):** Chạy `T011`, `T012` cho **ĐỎ (FAIL)** trước khi bắt đầu code `T013`–`T016`.
- [x] T011 [P] [US1] [BE] Viết test (dùng Supertest + mock `PrismaService`/`RedisService`/`MailService`) & chạy ĐỎ trước `T013`, `T014` phủ đủ `US1-1..US1-7` & `FR-001a` (`/auth/register`, email trùng, `LOCKED` `< 5s`, `preferences`, `/auth/logout`, `/auth/forgot-password` & `/auth/reset-password`, rate limit `10/phút`) trong `backend/test/auth.e2e-spec.ts`
- [x] T012 [P] [US1] [FE] Viết test & chạy ĐỎ trước `T015`, `T016` phủ `US1-1, US1-4, US1-5` & `FR-001a` (validation email/password ≥ 8, form quên mật khẩu OTP, đổi `preferred_lang`/`display_mode`, đăng xuất) trong `frontend/src/pages/__tests__/Auth.test.tsx`

### Implementation for US1
- [x] T013 [US1] [BE] Xây dựng `AuthModule` + `MailModule` (`register` băm `bcrypt` ≥ 10, `login` gắn `@Throttle` `10/phút`, `logout` ghi `jwt_blacklist:{jti}`, `forgot-password` gửi OTP 6 số qua `nodemailer`, `reset-password` và gắn `@ApiProperty` cho toàn bộ DTO) theo `contracts/openapi.yaml` trong `backend/src/auth/` và `backend/src/common/mail/`
- [x] T014 [US1] [BE] Xây dựng `UsersModule` (`PATCH /users/me/preferences` kèm `@ApiPropertyOptional`) trong `backend/src/users/`
- [x] T015 [P] [US1] [FE] Tạo trang Đăng nhập, Đăng ký & Quên mật khẩu (`LoginPage`, `RegisterPage`, `ForgotPasswordPage` nhập OTP 6 số) kèm chọn ngôn ngữ ưu tiên ban đầu trong `frontend/src/pages/`
- [x] T016 [US1] [FE] Tạo thanh cài đặt cá nhân (chọn `preferred_lang`, `display_mode`, nút Đăng xuất) trong `frontend/src/components/chat/UserSettingsBar.tsx`

**Checkpoint**: US1 chạy độc lập hoàn chỉnh.

---

## Phase 4: User Story 2 - Nhắn tin 1-1 & Nhóm Realtime với Dịch Song Ngữ & Toggle Gốc/Dịch (Priority: P1) 🎯 MVP

**Goal**: Chat 1-1/nhóm realtime qua Socket.io, check Redis Cache (`< 10ms`), gọi AI Bridge khi miss, kích hoạt `MT_FALLBACK` khi lỗi, hiển thị nhãn nguồn (`LLM`/`CACHE`/`FALLBACK`) và nút Toggle gốc/dịch theo thứ tự ưu tiên (`Toggle > Phòng > Cá nhân`).

**Independent Test**: Mở 2 trình duyệt (`vi` & `en`), tạo phòng chat, gửi tin mới và tin lặp lại, bấm Toggle gốc/dịch, kiểm tra chặn user ngoài phòng (`403`).

### Tests for US2 ⚠️ (Red → Green Gate)
> **BẮT BUỘC (Constitution §II — Red → Green → Refactor):** Sau Phase 2, mỗi task test phải chạy **ĐỎ (FAIL)** ngay trước cặp task triển khai tương ứng (`T017 → T020`, `T018 → T043, T021, T022`, `T047 → T044`, `T019 → T023–T025`).
- [x] T017 [P] [US2] [BE] Viết test & chạy ĐỎ trước `T020` phủ `US2-2, US2-3, US2-4` (tạo `DIRECT`/`GROUP`, chặn non-member `403`, thành viên mới chỉ xem từ `joined_at`, không dịch thừa khi cùng ngôn ngữ) trong `backend/test/conversations.e2e-spec.ts`
- [x] T018 [P] [US2] [BE] Viết test & chạy ĐỎ trước `T043`, `T021`, `T022` phủ `US2-1, US2-6, US2-7, US2-8, US2-9` (dịch realtime, Cache Hit `< 10ms`, chặn rỗng/`>5000` ký tự/rate limit `30/phút`, giữ nguyên tin không ngôn ngữ, `MT_FALLBACK` + `source: "fallback"` khi lỗi/timeout `1.5s` kể cả khi hết ngân sách, trạng thái `FAILED` khi cả 2 lỗi) trong `backend/src/chat/chat.gateway.spec.ts`
- [x] T047 [P] [US2] [BE] Viết test & chạy ĐỎ trước `T044` phủ `US2-10` & `FR-013` (`CleanupService` chặn truy cập ngay tại `expires_at`, xóa toàn bộ `messages`, `translations`, `translation_edits`, `clarifications`, `feedbacks`, `conversation_memories` hết hạn trước `expires_at + 24h`, giữ lại số liệu ẩn danh & glossary đã duyệt) trong `backend/src/common/cleanup/cleanup.service.spec.ts`
- [x] T019 [P] [US2] [FE] Viết test & chạy ĐỎ trước `T023`–`T025` phủ `US2-5, US2-6, US2-9` (Toggle gốc/dịch `< 100ms` bằng chuột & phím `Enter`/`Space`, hiển thị nhãn UI `AI` [từ `LLM`]/`CACHE`/`FALLBACK`/`FAILED` + nút *"Thử dịch lại"* + thông báo hết ngân sách) trong `frontend/src/components/chat/__tests__/MessageBubble.test.tsx`

### Implementation for US2
- [x] T043 [P] [US2] [BE] Xây dựng `TokenBudgetService` (điều kiện trước `T021` & `T022`) kiểm tra tổng chi phí từ `llm_usage_logs` so với `agent_settings.token_budget` (50 USD demo, không tự reset) để chặn lượt dịch/fallback có phí/retry mới khi hết ngân sách, nhưng vẫn cho phép `MT_FALLBACK` (`source: "fallback"`) không phí theo lượt nếu LLM đang gọi bị lỗi (`FR-014`) trong `backend/src/common/ai/token-budget.service.ts`
- [x] T044 [P] [US2] [BE] Xây dựng `CleanupService` (`@Cron('0 * * * *')` chạy **mỗi giờ**, đảm bảo dư địa an toàn trước SLA `expires_at + 24h`) chặn truy cập ngay tại `expires_at` (30 ngày) và hoàn tất xóa toàn bộ nội dung hội thoại liên quan (`messages`, `translations`, `translation_edits`, `clarifications`, `feedbacks`, `conversation_memories` hết hạn), giữ lại số liệu tổng hợp ẩn danh & glossary đã duyệt (`FR-013`) trong `backend/src/common/cleanup/cleanup.service.ts`
- [x] T020 [US2] [BE] Xây dựng `ConversationsModule` (`GET/POST /conversations`, `POST/DELETE /conversations/:id/members`, `GET /conversations/:id/messages` lọc từ `joined_at` trở đi, chặn ngay `expires_at <= NOW()` & check membership `403`) trong `backend/src/conversations/`
- [x] T021 [US2] [BE] Xây dựng `ChatGateway` (`/ws/chat` Socket.io: phụ thuộc `T043`, check `jwt_blacklist` & `LOCKED`, `join_conversation`, `send_message` chỉ nhận `TEXT`, check `hitl:` & `cache:`, check `TokenBudgetService` trước khi gọi `AiBridgeClient` với `context_size` 1–15, phát `message_created` & `message_translated` kèm `source`) trong `backend/src/chat/chat.gateway.ts`
- [x] T022 [US2] [BE] Xây dựng `POST /translations/:id/retry` (phụ thuộc `T043`, check `FAILED`, `expires_at > NOW()`, `TokenBudgetService` & rate limit 5/phút) và endpoint callback nội bộ `POST /internal/v1/ai-post-analysis` (bảo vệ bằng `X-Internal-Secret`) trong `backend/src/chat/internal-ai.controller.ts`
- [x] T023 [P] [US2] [FE] Xây dựng Socket.io client hook (auto-reconnect, đồng bộ lại qua `after` & chống trùng `client_temp_id`, xử lý `error_event: LOCKED` & `BUDGET_EXHAUSTED`) trong `frontend/src/socket/useChatSocket.ts`
- [x] T024 [US2] [FE] Xây dựng `RoomList` & Modal tạo phòng chat 1-1/Nhóm trong `frontend/src/components/chat/RoomList.tsx`
- [x] T025 [US2] [FE] Xây dựng `MessageBubble` (ưu tiên `Toggle > Phòng > Cá nhân`, Toggle < 100ms, nhãn chữ+màu `AI`/`CACHE`/`FALLBACK`/`USER_EDIT`, trạng thái `FAILED` + nút "Thử dịch lại", thông báo hết ngân sách AI, render văn bản thuần chống XSS, hỗ trợ phím `Tab`/`Enter`/`Space`) trong `frontend/src/components/chat/MessageBubble.tsx`
- [x] T026 [US2] [FS] Viết API/luồng cầu nối phía Python (`POST /internal/v1/process-message` kèm `X-Internal-Secret` và fallback `MT_FALLBACK` NLLB-200 với `source: "fallback"` không phí theo lượt khi LLM lỗi/timeout 1.5s) khớp `contracts/ai-bridge.md` trong `src/api/routes.py`

**Checkpoint**: Hoàn thành toàn bộ Core MVP Chat Realtime! Có thể demo end-to-end 2 trình duyệt chat song ngữ.

---

## Phase 5: User Story 3 - Human-in-the-Loop: Sửa Bản Dịch, Phản Hồi, Đánh Giá & Làm Rõ Câu Tối Nghĩa (Priority: P2)

**Goal**: Cho phép thành viên phòng sửa trực tiếp bản dịch (`last-write-wins` + Redis hot override `hitl:`), gửi Feedback `PENDING`, đánh giá 1–5 sao, và chọn/trả lời Clarification Chip.

### Tests for US3 ⚠️ (Red → Green Gate)
> **BẮT BUỘC (Constitution §II — Red → Green → Refactor):** Chạy `T027` cho **ĐỎ (FAIL)** trước khi code `T028`–`T030`.
- [x] T027 [P] [US3] [BE] Viết test & chạy ĐỎ trước `T028` phủ `US3-1, US3-2, US3-3, US3-4, US3-5` (`resolve_clarification`, `PUT /translations/:id/edit` *last-write-wins* + Redis `hitl:` 30 phút chỉ ưu tiên khi trùng câu đã trim + phòng + `src/tgt`, `POST /translations/:id/rate` 1–5, `POST /feedbacks` `PENDING`, chặn non-member `403`, và chặn ngay `410`/`EXPIRED` khi tin nhắn đã hết hạn `expires_at`) trong `backend/test/hitl.e2e-spec.ts`

### Implementation for US3
- [x] T028 [US3] [BE] Xây dựng `HitlModule` xử lý `edit_translation` (lưu `translation_edits`, ghi Redis `hitl:`, phát Socket `translation_updated`), `rate_translation` (Unique), `create_feedback` (`PENDING`) và `resolve_clarification` — **tất cả 4 thao tác HITL đều phải kiểm tra tin nhắn liên quan có `expires_at > NOW()`** (hết hạn trả `410` REST / Socket `EXPIRED`) trong `backend/src/hitl/`
- [x] T029 [P] [US3] [FE] Tạo `EditTranslationModal` (validation `1..5000` ký tự), `StarRating` (1–5) và `FeedbackModal` (`1..1000` ký tự) trong `frontend/src/components/hitl/`
- [x] T030 [US3] [FE] Tạo `ClarificationChip` gắn dưới tin nhắn tối nghĩa cho phép chọn phương án hoặc nhập câu làm rõ trong `frontend/src/components/chat/ClarificationChip.tsx`

**Checkpoint**: Vòng lặp HITL hoạt động đầy đủ từ UI tới Redis & DB.

---

## Phase 6: User Story 4 - Quản Trị Glossary & Duyệt Phản Hồi (Admin) (Priority: P2)

**Goal**: Admin CRUD thuật ngữ chuyên ngành (`AUTOMOTIVE`/`REAL_ESTATE`/`GENERAL`), sinh vector `pgvector` qua AI Bridge, và duyệt Feedback thành Glossary trong 1 transaction an toàn.

### Tests for US4 ⚠️ (Red → Green Gate)
> **BẮT BUỘC (Constitution §II — Red → Green → Refactor):** Chạy `T031` cho **ĐỎ (FAIL)** trước khi code `T032`–`T034`.
- [x] T031 [P] [US4] [BE] Viết test & chạy ĐỎ trước `T032` phủ `US4-1, US4-2, US4-3` (Admin Glossary CRUD, lọc `GET /admin/feedbacks` ẩn tin đã hết hạn `expires_at`, duyệt Feedback trong 1 transaction rollback khi lỗi, trả `409` khi duyệt lại, `410` khi tin đã hết hạn, chặn `USER` `403`) trong `backend/test/glossary.e2e-spec.ts`

### Implementation for US4
- [x] T032 [US4] [BE] Xây dựng `GlossaryModule` (`/admin/glossary` CRUD + gọi `AiBridgeClient.embedTerm`), `GET /admin/feedbacks` (lọc `expires_at > NOW()`) và `/admin/feedbacks/:id/review` (kiểm tra `expires_at > NOW()` hết hạn trả `410`, dùng `prisma.$transaction` cập nhật `APPROVED` + tạo Glossary, chặn `409` nếu không phải `PENDING`) trong `backend/src/glossary/`
- [x] T033 [P] [US4] [FE] Xây dựng `GlossaryManager` (bảng thuật ngữ, lọc theo domain, form thêm/sửa/xóa) trong `frontend/src/components/admin/GlossaryManager.tsx`
- [x] T034 [US4] [FE] Xây dựng `FeedbackQueue` (danh sách `PENDING`, nút Chấp thuận/Từ chối) trong `frontend/src/components/admin/FeedbackQueue.tsx`

**Checkpoint**: Admin Portal phần Glossary & HITL Review sẵn sàng sử dụng lâu dài.

---

## Phase 7: User Story 5 - Quản Trị Tài Khoản, Cấu Hình & Dashboard Chất Lượng / Chi Phí (Priority: P3)

**Goal**: Admin quản lý user (cấm tự khóa/hạ quyền mình), xem Dashboard metrics (`7d`/`30d`/`All`, mặc định `0`/`N/A`), cấu hình cơ bản `languages` (chặn tắt `en`) & `agent_settings` (`context_size` 1–15).

### Tests for US5 ⚠️ (Red → Green Gate)
> **BẮT BUỘC (Constitution §II — Red → Green → Refactor):** Chạy `T035` cho **ĐỎ (FAIL)** trước khi code `T036`–`T038`.
- [x] T035 [P] [US5] [BE] Viết test & chạy ĐỎ trước `T036` phủ `US5-1, US5-2, US5-3, US5-4, US5-5` (`/admin/users/:id` chặn tự khóa/hạ quyền Admin cuối cùng, `/admin/metrics` lọc `7d/30d/all` & mặc định `0`/`N/A`, `/admin/languages` chặn tắt `en` `400`, `/admin/agent-settings` `context_size` `1..15`, chặn phát sinh phí khi đạt `50 USD`) trong `backend/test/admin.e2e-spec.ts`

### Implementation for US5
- [x] T036 [US5] [BE] Xây dựng `AdminModule`: quản lý tài khoản (khóa/phân quyền, ngắt Socket user bị `LOCKED`), thống kê `/admin/metrics` từ `translations`/`llm_usage_logs`/`evaluation_runs`, CRUD `/admin/languages` (chặn tắt `en`) và `/admin/agent-settings` (`context_size` `1..15`) trong `backend/src/admin/`
- [x] T037 [P] [US5] [FE] Xây dựng `MetricsDashboard` (bộ lọc `7d`/`30d`/`All`, Cache Hit %, P95 latency, chi phí USD, BLEU) trong `frontend/src/components/admin/MetricsDashboard.tsx`
- [x] T038 [P] [US5] [FE] Xây dựng `UserManagement` và `SystemSettings` (bật/tắt ngôn ngữ trừ `en` + 4 tham số AI Agent) trong `frontend/src/components/admin/`

---

## Phase 8: Polish, Đo Hiệu Năng & Deploy MVP

**Purpose**: Kiểm thử tải thực tế (100 concurrent users, P95 < 2.0s), nghiệm thu Glossary ≥ 90%, deploy Cloud và hoàn tất hồ sơ demo Tuần 4.

- [ ] T040 [FS] Chạy toàn bộ test suite (`backend` Jest + `frontend` Vitest) và kịch bản smoke test trong `specs/002-webapp-mvp/quickstart.md`
- [ ] T041 [FS] Viết `backend/Dockerfile` và `frontend/Dockerfile`, cấu hình deploy Frontend (Vercel), Backend + Redis (Railway/Render), PostgreSQL (`Supabase/Neon`)
- [ ] T045 [P] [FS] Chạy đo hiệu năng thực tế trên bản deploy (100 concurrent users trong 50 phòng, ≥ 50 tin dịch mới tính cả `MT_FALLBACK`, đo P95 `< 2.0s`, Toggle `< 100ms`, WS `< 200ms`, Redis Cache `< 10ms` / `< 50ms`, tỷ lệ Cache Hit `> 60%`, chi phí `< $0.005/tin`, ghi rõ điều kiện mạng theo `SC-002`, `SC-003`) và lưu kết quả vào `eval/results/mvp-latency-report.md`
- [ ] T046 [P] [AI] Chuẩn bị bộ câu đánh giá Glossary Việt–Anh và Anh–Việt (ô tô, bất động sản, chung) kèm biến thể được chấp nhận, trình nhóm duyệt, chạy benchmark đo **BLEU ≥ 0.65** (`SC-006`) & **tỷ lệ khớp Glossary ≥ 90%** (`SC-005`) trong `eval/golden_dataset.yaml` và lưu vào `evaluation_runs` để hiển thị lên Dashboard Admin
- [ ] T042 [FS] Cập nhật `WORKLOG.md`, `JOURNAL.md` và quay video demo 3 phút từ Live URL

---

## Dependencies & Execution Order

- **Phase 1 (Setup)** → **Phase 2 (Foundational)** *(bắt buộc xong trước mọi task test và code US1–US5 vì cần ứng dụng khung, DB/Prisma, và test runner Jest/Vitest)*.
- **Cổng Red → Green bắt buộc (không chạy test song song với Phase 1–2):** Sau khi Phase 2 hoàn tất, từng task test chạy **ĐỎ (FAIL)** ngay trước cặp task triển khai tương ứng:
  - `T011 (Red)` → `T013, T014 (Green)` | `T012 (Red)` → `T015, T016 (Green)`
  - `T017 (Red)` → `T020 (Green)` | `T018 (Red)` → `T043, T021, T022 (Green)` | `T047 (Red)` → `T044 (Green)` | `T019 (Red)` → `T023–T025 (Green)`
  - `T027 (Red)` → `T028 (Green)` | `T031 (Red)` → `T032 (Green)` | `T035 (Red)` → `T036 (Green)`
- **US1 (P1 Auth)** → **US2 (P1 Chat Realtime)**: US2 cần JWT từ US1 để mở kết nối Socket.io.
- **Trong US2:** `T043` (`TokenBudgetService`) MUST hoàn thành trước `T021` (`ChatGateway`) và `T022` (`POST /translations/:id/retry`).
- **US2 (P1)** → **US3 (P2 HITL)**: Cần có tin nhắn & bản dịch từ US2 mới sửa/đánh giá được.
- **US3 (P2)** & **US4 (P2 Admin Glossary)**: Có thể chạy song song ngay sau Phase 2; **US4** nối với **US3** ở bước duyệt Feedback.
- **US5 (P3 Admin Dashboard & Settings)**: Làm sau khi US1–US4 ổn định.
- *(Ghi chú phạm vi: Đã loại bỏ task ghi âm Voice `T039` theo quyết định 2026-11-20 — Voice nằm ngoài MVP 4 tuần.)*

### Ví dụ chạy song song theo vai trò (Để `speckit-implement` không đụng nhau)
- **Bạn Backend (`[BE]`):** Chạy `T002` → `T005, T006, T007, T008, T009` → `T011 (Red) → T013, T014 (Green)` → `T017, T018, T047 (Red) → T043, T044, T020, T021, T022 (Green)`...
- **Bạn Frontend (`[FE]`):** Chạy `T003` → `T010` → `T012 (Red) → T015, T016 (Green)` → `T019 (Red) → T023, T024, T025 (Green)`...
- **Bạn Fullstack (`[FS]`):** Chạy `T001, T004` → `T026` → `T040, T041, T045, T042`.

---

## Phase 9: Google Sign-In (`FR-001b`) & Web Production Deploy (Vercel + Render + Neon/Supabase + Upstash)

- [x] T048 [P] [BE] Cập nhật `backend/prisma/schema.prisma` (`password_hash` nullable + `google_id` unique) và tạo Prisma migration mới
- [x] T049 [BE] Viết test Red -> Green cho `POST /auth/google` (verify Google ID Token qua `google-auth-library`, tạo user mới `is_new_user: true` / `needs_onboarding: true`, liên kết user `ACTIVE`, chặn `LOCKED` `403`, chặn password login cho user chưa có `password_hash`) trong `backend/test/auth.e2e-spec.ts` và `backend/src/auth/`
- [x] T050 [P] [FE] Tích hợp Google Identity Services (`VITE_GOOGLE_CLIENT_ID`) trên `LoginScreen`, giữ Email+Password cho Admin/tài khoản sẵn có, và bắt buộc chọn ngôn ngữ ưu tiên (`OnboardingLanguageModal`) ngay sau khi đăng nhập Google lần đầu; cập nhật test Vitest `LoginScreen.test.jsx`
- [x] T051 [P] [FS] Tạo cấu hình deploy `frontend/vercel.json` (SPA rewrite), `render.yaml` (NestJS Backend + Python AI Service + `/health` checks), cập nhật `backend/.env.example`, `frontend/.env.example`, và viết hướng dẫn deploy từng bước (`docs/DEPLOY.md`) cho Vercel + Render + Neon/Supabase + Upstash + Google Cloud OAuth
