# 📑 Spec-Kit — Hợp Đồng Dữ Liệu Dùng Chung (CHAT-03)

Thư mục này là **Single Source of Truth** chứa các tài liệu đặc tả (Contracts) giúp 4 thành viên (**Frontend**, **Backend**, **AI Engineer**, **Fullstack**) thống nhất đầu vào / đầu ra trước khi triển khai chi tiết.

## 📂 Danh sách các file Spec dự kiến

- `00-overview.md` — Quy ước chung (Enum ngôn ngữ, mã lỗi, cấu trúc hệ thống).
- `01-websocket-events.md` — Hợp đồng WebSocket Realtime (`Frontend ◄─► NestJS Backend`).
- `02-rest-api.md` — Hợp đồng REST API (`Frontend ◄─► NestJS Backend`).
- `03-ai-service-api.md` — Hợp đồng AI Microservice (`NestJS Backend ◄─► Python AI Service`).

> **Lưu ý:** Khi có thay đổi về tên trường dữ liệu hoặc cấu trúc JSON, thành viên cần thông báo với cả nhóm và cập nhật vào đây trước khi sửa code.
