# 🧭 specs/ — Trung Tâm Spec-Driven Development (CHAT-03)

Thư mục này áp dụng quy trình **Spec Kit** (theo cấu trúc `vibe2specdriven`), tách bạch giữa **Lõi dùng chung (Core)** và **Các nền tảng tích hợp (Adapters)** để 4 thành viên làm việc song song hiệu quả.

## 🗺️ Lộ trình các Feature Specs

| Thư mục | Giai đoạn | Phạm vi | Trạng thái |
|---|---|---|---|
| **[`001-core-ai-engine/`](./001-core-ai-engine/)** | **MVP (Tuần 1–4)** | **PHẦN CHUNG:** `UnifiedMessageEvent`, Redis RAM Cache, `pgvector` Glossary, LangGraph Pipeline, Whisper STT, Fallback MT | 🟡 Đang khởi tạo |
| **[`002-webapp-mvp/`](./002-webapp-mvp/)** | **MVP (Tuần 1–4)** | **PHẦN RIÊNG (Adapter #0):** Web App Chat 1-1 & Nhóm, Auth (2 role), Toggle Gốc/Dịch, HITL Sửa từ, Admin Glossary & Dashboard | 🟡 Đang khởi tạo |
| **[`003-chrome-extension/`](./003-chrome-extension/)** | **Mở rộng (Sau MVP)** | **PHẦN RIÊNG (Adapter #1):** Chrome Extension cho Zalo/Messenger/Telegram Web (DOM Observer, Blob Audio, `tabCapture`, Shadow DOM) | ⚪ Chưa bắt đầu |
| **[`004-discord-bot/`](./004-discord-bot/)** | **Mở rộng (Sau MVP)** | **PHẦN RIÊNG (Adapter #2):** Discord Bot 3 chế độ (Kênh Auto, Dịch ẩn Ephemeral, Phòng họp Voice `/join-call`) | ⚪ Chưa bắt đầu |

## 📋 Cấu trúc chuẩn bên trong mỗi thư mục Feature
Mỗi thư mục `specs/NNN-<tên-feature>/` gồm các file theo luồng:
1. `spec.md` — **Cái gì & Vì sao** (User Stories, Yêu cầu chức năng FR, Tiêu chí kiểm chứng SC — không nói công nghệ).
2. `plan.md` — **Làm như thế nào** (Kiến trúc, công nghệ cụ thể cho feature này).
3. `data-model.md` — Schema Database (PostgreSQL/`pgvector`) & cấu trúc Key trong RAM Redis.
4. `contracts/` — Hợp đồng giao tiếp JSON/OpenAPI/WebSocket giữa FE, BE và AI.
5. `tasks.md` — Danh sách đầu việc chi tiết gán cho từng thành viên (`[AI]`, `[BE]`, `[FE]`, `[FS]`).

> **Đọc trước khi viết Spec:** [`.specify/memory/constitution.md`](../.specify/memory/constitution.md)
