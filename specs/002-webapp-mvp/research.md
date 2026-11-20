# Research & Technical Decisions: Web App MVP & Admin Portal

**Feature**: `002-webapp-mvp` | **Date**: 2026-11-19

## 1. Realtime Transport: Socket.io vs Raw WebSocket
- **Quyết định:** Sử dụng **Socket.io** (`@nestjs/platform-socket.io` ở NestJS và `socket.io-client` ở React).
- **Lý do:** Hỗ trợ sẵn Room broadcasting (`server.to(roomId).emit(...)`), tự động reconnect khi mất mạng tạm thời (đáp ứng Edge Case mất kết nối), và truyền JWT Token gọn gàng qua `handshake.auth.token`.
- **Phương án thay thế bị loại:** Raw `ws` phải tự viết lại toàn bộ logic quản lý room, heartbeat ping/pong và cơ chế reconnect.

## 2. Database & ORM Strategy (NestJS + Python dùng chung PostgreSQL + pgvector)
- **Quyết định:** **PostgreSQL 16** (bật extension `pgvector`) làm nguồn lưu trữ duy nhất; **Prisma ORM** phía NestJS làm chủ Migration & Schema.
- **Lý do:**
  - Prisma sinh TypeScript types tự động cho toàn bộ 18 bảng từ `ERD.png`, giúp Backend Dev code nhanh và an toàn kiểu dữ liệu.
  - Hai cột vector (`glossary_terms.embedding` và `conversation_memories.embedding`) dùng kiểu `Unsupported("vector(1536)")` trong `schema.prisma` kèm migration SQL `CREATE EXTENSION IF NOT EXISTS vector;`.
  - Python AI Service (`src/`) kết nối vào cùng PostgreSQL URL để đọc/tìm kiếm cosine similarity mà không cần duy trì một Vector DB tách rời.

## 3. Chiến lược giảm độ trễ 2 Luồng (Non-blocking Luồng 1 & Luồng 2)
- **Quyết định:** Tách phản hồi WebSocket thành 2 pha khớp với `docs/images/Agent_workflow_diagram.png`:
  1. **Luồng 1 (Fast Path — `< 500ms`–`< 2s`):** NestJS check Redis Cache (`< 10ms`); nếu miss -> gọi Python AI chỉ làm phần **Dịch nhanh + Glossary**, trả về ngay cho NestJS phát sự kiện `message_translated` tới người nhận.
  2. **Luồng 2 (Background Post-Analysis):** Python AI chạy ngầm phát hiện câu tối nghĩa (`clarifications`), phân loại luồng (`conversation_threads`), trích xuất quyết định (`tracked_states`) và log token (`llm_usage_logs`). Khi có kết quả tối nghĩa, Python gọi webhook nội bộ (hoặc trả qua async event) để NestJS bắn thêm sự kiện `clarification_created` gắn Chip nhẹ dưới tin nhắn mà **không làm chậm** việc hiển thị bản dịch.

## 4. Chiến lược Caching đa ngôn ngữ trong Redis
- **Quyết định:** Dùng mã băm `SHA-256` của nội dung tin nhắn đã chuẩn hóa (lowercase, trim khoảng trắng) làm khóa Redis: `cache:{source_lang}:{target_lang}:{sha256}`.
- **Lý do:** Khớp với cột `messages.content_hash` (`SHA-256`) trong `ERD.png`. Khi Hit Cache, NestJS lấy thẳng kết quả từ Redis và lưu bản ghi `translations` với `from_cache = true`, `engine = CACHE`, `latency_ms < 10`, không cần gọi qua Python AI Service.

## 5. Authentication & Role Guard
- **Quyết định:** JWT (`@nestjs/jwt`) với thời hạn Access Token hợp lý + mật khẩu băm bằng `bcrypt` (cost factor 10).
- **Lý do:** Đáp ứng Q1 (`Email + Mật khẩu` cho MVP), kiểm tra `user.status === 'ACTIVE'` ở JwtStrategy và phân quyền `ADMIN` bằng `@Roles('ADMIN')` Guard cho toàn bộ `/api/v1/admin/*`.
