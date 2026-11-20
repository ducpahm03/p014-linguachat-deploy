# Implementation Plan: Web App MVP & Admin Portal (LinguaChat)

**Branch**: `002-webapp-mvp` | **Date**: 2026-11-19 | **Spec**: [`specs/002-webapp-mvp/spec.md`](./spec.md)  
**Input**: Feature specification from `specs/002-webapp-mvp/spec.md` và sơ đồ `docs/images/ERD.png`, `docs/images/EndUser_UC_diagram.png`, `docs/images/Admin_UC_diagram.png`.

---

## Summary

Xây dựng ứng dụng Web MVP hoàn chỉnh cho **LinguaChat (CHAT-03)** gồm 2 phân hệ: **(1) Chat App Realtime song ngữ** cho End User (1-1 & nhóm, tự động nhận diện ngôn ngữ, Toggle gốc/dịch, HITL sửa bản dịch/làm rõ câu tối nghĩa/đánh giá) và **(2) Admin Portal** quản trị trung tâm (Quản lý tài khoản, Glossary, Duyệt phản hồi, Dashboard chất lượng & chi phí token, Cấu hình ngôn ngữ & AI Agent).

Kiến trúc sử dụng mô hình **Polyglot Monorepo**:
- **`frontend/`**: React 18 + Vite + TailwindCSS + Socket.io Client.
- **`backend/`**: NestJS 10 + TypeScript + Prisma ORM + Socket.io WebSocket Gateway + Redis (`ioredis`).
- **Kết nối Lõi AI (`src/`)**: NestJS giao tiếp với Python FastAPI AI Service qua HTTP REST nội bộ theo chuẩn **`UnifiedMessageEvent`** / **`UnifiedTranslationResult`** (để sau MVP có thể cắm thêm Chrome Extension & Discord Bot mà không sửa lõi).

---

## Technical Context

**Language/Version**: TypeScript 5.x (Node.js 20 LTS) cho `backend/` & `frontend/`; Python 3.11+ cho AI Service (`src/`).  
**Primary Dependencies**:
- *Backend (`backend/`)*: `@nestjs/core`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `@nestjs/jwt`, `bcrypt`, `prisma` / `@prisma/client`, `ioredis`, `class-validator`, `axios`.
- *Frontend (`frontend/`)*: `react`, `react-dom`, `vite`, `tailwindcss`, `socket.io-client`, `axios`, `lucide-react`, `zustand` (hoặc React Context).
**Storage**: PostgreSQL 16 (bật extension `pgvector`, gồm 18 bảng từ `ERD.png`) + Redis 7 (In-memory cache & Ephemeral context TTL 30 phút).  
**Testing**: Jest + Supertest (`backend/` unit & contract tests), Vitest + React Testing Library (`frontend/`).  
**Target Platform**: Web (Desktop/Mobile browser), chạy local qua Docker Compose và deploy Cloud (Vercel cho FE, Railway/Render cho BE & AI, Supabase/Neon cho Postgres, Upstash cho Redis).  
**Project Type**: Web Application (Polyglot: React FE + NestJS BE + Python AI Microservice).  
**Performance Goals**:
- Độ trễ dịch bản mới (Full AI): **P95 < 2.0 giây** (hiển thị tức thì Luồng 1 không chặn bởi phân tích hậu kỳ Luồng 2).
- Độ trễ lấy từ Redis Cache: **< 10ms** ở server (**< 50ms** tới UI).
- WebSocket message delivery: **< 200ms**.
**Constraints**:
- Ephemeral Privacy: Ngữ cảnh hội thoại lưu trên Redis có TTL 30 phút, không log dữ liệu nhạy cảm hay API key.
- Fallback tường minh: LLM chính lỗi/timeout 1.5s tự động chuyển MT Fallback và gắn nhãn `MT_FALLBACK`.
- 100% endpoint/event tuân thủ hợp đồng trong `contracts/`.
**Scale/Scope**: MVP 4 tuần phục vụ ≥ 100 concurrent users, ≥ 50 phòng chat, đầy đủ cả End User Chat UI và Admin Portal (Option A).

---

## Constitution Check

*GATE: Đã kiểm tra trước và sau thiết kế Phase 1 theo [`.specify/memory/constitution.md`](../../.specify/memory/constitution.md).*

| Nguyên tắc | Trạng thái | Ghi chú kiểm chứng |
|---|---|---|
| **I. Quy tắc & chỉ số từ Spec** | ✅ PASS | Mọi ngưỡng (P95 < 2s, Cache < 10ms, pass length ≥ 8, msg ≤ 5000, rating 1–5) lấy từ `spec.md`. |
| **II. Test trước & Fallback tường minh** | ✅ PASS | `contracts/` định nghĩa rõ test mock và trường `engine = MT_FALLBACK` khi LLM lỗi. |
| **III. Hợp đồng API & Hexagonal** | ✅ PASS | Có đủ 3 file hợp đồng: `websocket-events.md`, `openapi.yaml`, `ai-bridge.md` (`UnifiedMessageEvent`). |
| **IV. Bảo mật & Ephemeral Privacy** | ✅ PASS | Dùng JWT + `bcrypt`, DTO validation (`class-validator`), Redis TTL 30 phút, không commit `.env`. |
| **V. Đơn giản trước & Ranh giới Monorepo** | ✅ PASS | Tách bạch `frontend/`, `backend/`, `src/`. Không thêm message broker nặng (Kafka/RabbitMQ) khi Redis/HTTP đủ dùng. |
| **VI. Cộng tác qua GitHub Issues & PR** | ✅ PASS | `tasks.md` sẽ gắn nhãn `[BE]`, `[FE]`, `[FS]`, làm việc trên nhánh riêng và merge qua PR. |

---

## Project Structure

### Documentation (this feature)

```text
specs/002-webapp-mvp/
├── spec.md                    # Đặc tả yêu cầu & Acceptance Scenarios (Đã duyệt)
├── plan.md                    # Tài liệu này
├── research.md                # Quyết định kỹ thuật & kiến trúc tích hợp
├── data-model.md              # Ánh xạ 18 bảng từ ERD.png + Redis Key Schema
├── quickstart.md              # Hướng dẫn chạy local & kiểm thử nhanh
├── checklists/
│   └── requirements.md        # Checklist kiểm định Spec
└── contracts/
    ├── websocket-events.md    # Hợp đồng Realtime Socket.io (FE ◄─► BE)
    ├── openapi.yaml           # Hợp đồng REST API (FE ◄─► BE)
    └── ai-bridge.md           # Hợp đồng nội bộ NestJS ◄─► Python AI Service
```

### Source Code (repository root)

```text
backend/                       # ⚙️ Backend Dev (NestJS + Prisma + Socket.io)
├── prisma/
│   └── schema.prisma          # 18 bảng từ ERD.png + pgvector extension
├── src/
│   ├── auth/                  # Register, Login, JWT Strategy, RolesGuard
│   ├── users/                 # User profile, preferred_lang, display_mode, Admin user mgmt
│   ├── conversations/         # Rooms 1-1/Group, Members, Message history
│   ├── chat/                  # Socket.io Gateway, Redis Cache check, AI dispatch
│   ├── hitl/                  # Translation edits, Ratings, Feedbacks, Clarifications
│   ├── glossary/              # Admin Glossary CRUD & Feedback approval -> Glossary
│   ├── admin/                 # Metrics/Token dashboard, Languages, AgentSettings
│   └── common/                # Redis service, AI HTTP client, Guards, Filters
└── test/                      # Unit & E2E tests (Supertest)

frontend/                      # 🎨 Frontend Dev (React + Vite + Tailwind)
├── src/
│   ├── api/                   # Axios client & API hooks (theo openapi.yaml)
│   ├── socket/                # Socket.io client (theo websocket-events.md)
│   ├── store/                 # Auth & Chat state (Zustand)
│   ├── components/
│   │   ├── chat/              # RoomList, MessageBubble (Toggle + Badges + ClarificationChip)
│   │   ├── hitl/              # EditTranslationModal, FeedbackModal, StarRating
│   │   └── admin/             # GlossaryManager, FeedbackQueue, MetricsDashboard, Settings
│   └── pages/                 # LoginPage, RegisterPage, ChatPage, AdminPage
└── tests/                     # Vitest component tests
```

**Structure Decision**: Chọn mô hình **Polyglot Monorepo** (`frontend/` + `backend/` + `src/`) như đã khóa trong Hiến pháp để Frontend Dev (React) và Backend Dev (NestJS) phát triển độc lập không xung đột, cùng giao tiếp với Python AI Service (`src/`).

---

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Dùng 2 Backend (`backend/` NestJS + `src/` Python) | Tận dụng thế mạnh WebSocket/TypeScript của NestJS cho BE Dev và hệ sinh thái LangGraph/Whisper của Python cho AI Engineer | Gộp chung vào 1 backend FastAPI làm chậm tốc độ code của BE Dev (chuyên NestJS); dùng thuần Node.js không chạy được LangGraph/NLLB/eval Python chuẩn |
