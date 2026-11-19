# 🌐 Feature 002: Web App MVP & Admin Portal (Adapter #0)

> **Vai trò:** Ứng dụng Web độc lập để demo MVP trong 4 tuần, đồng thời là Cổng Quản Trị (Admin Glossary & Cost Dashboard) cho toàn hệ thống.  
> **Phụ trách chính:** Frontend Dev (`frontend/`) + Backend Dev (`backend/`) + Fullstack Dev (Tích hợp & Deploy).

## 📂 Các file cần hoàn thiện trong thư mục này
- `spec.md` — User Stories cho Chat 1-1/Nhóm, Auth 2 vai trò, Toggle Gốc/Dịch, HITL Sửa từ, Admin CRUD Glossary & Dashboard chi phí.
- `plan.md` — Thiết kế React + Vite + Tailwind và NestJS WebSocket Gateway + Prisma.
- `data-model.md` — Bảng `users`, `rooms`, `room_members` phục vụ Web App & Auth.
- `contracts/` — Nơi đặt:
  - `websocket-events.md` (Hợp đồng Realtime `Frontend ◄─► NestJS`)
  - `openapi.yaml` (Hợp đồng REST API Auth, History, Glossary CRUD, Metrics)
- `tasks.md` — Chia việc chi tiết theo tuần (Tuần 1 → Tuần 4).
