# Security & Ephemeral Privacy Checklist: Web App MVP & Admin Portal (LinguaChat)

**Purpose**: Rà soát chất lượng các yêu cầu về Xác thực, Phân quyền, Bảo mật dữ liệu hội thoại (Ephemeral Privacy) và Bảo vệ dịch vụ nội bộ trước khi triển khai.  
**Created**: 2026-11-19  
**Feature**: [`spec.md`](../spec.md)  
**Context**: [`.specify/memory/constitution.md`](../../../.specify/memory/constitution.md) (§IV), [`plan.md`](../plan.md), [`contracts/`](../contracts/)

**Note**: Đã rà soát và bổ sung đầy đủ vào `spec.md` và `contracts/ai-bridge.md`.

---

## Authentication & Session Security (Xác thực & Phiên đăng nhập)

- [x] CHK001 Yêu cầu về băm mật khẩu (`bcrypt` cost ≥ 10), quy tắc độ mạnh mật khẩu (≥ 8 ký tự) và không trả `password_hash` trong bất kỳ API response nào đã được đặc tả rõ chưa? [Completeness, Spec §FR-002, Plan §Technical Context]
  - *Review (Đạt)*: Đã ghi rõ `bcrypt` cost ≥ 10 và cấm trả `password_hash` tại `Spec §FR-001`.
- [x] CHK002 Hành vi khi người dùng bấm `/auth/logout` (chỉ xóa token phía client hay cần thu hồi/blacklist JWT trên Redis cho đến khi hết hạn 7 ngày) đã được xác định rõ chưa? [Clarity, Spec §FR-001, Contracts §openapi]
  - *Review (Đạt)*: Đã chốt đưa token vào Redis blacklist khi đăng xuất tại `Spec §FR-001`.
- [x] CHK003 Cơ chế chặn ngay tài khoản `LOCKED` ở cả REST API (`JwtStrategy` kiểm tra DB/Redis) lẫn Socket.io (`error_event: LOCKED` + disconnect `< 5s`) đã nhất quán giữa `spec.md` và `websocket-events.md` chưa? [Consistency, Spec §FR-001, Contracts §websocket-events]
  - *Review (Đạt)*: Đã đồng nhất tại `Spec §FR-001` và `contracts/websocket-events.md`.

## Authorization & Access Control (Phân quyền & Cô lập phòng chat)

- [x] CHK004 Yêu cầu cô lập dữ liệu phòng chat (`403 Forbidden` khi user không thuộc `conversation_members` đọc lịch sử, gửi tin, sửa bản dịch, đánh giá hoặc gửi feedback) đã bao quát đủ mọi endpoint và sự kiện Socket chưa? [Completeness, Spec §FR-000, Contracts §openapi]
  - *Review (Đạt)*: Đã khóa quyền `403` cho cả REST và Socket.io tại `Spec §FR-000`, `openapi.yaml` & `websocket-events.md`.
- [x] CHK005 Phân quyền giữa `OWNER` và `MEMBER` trong phòng `GROUP` (chỉ `OWNER` được thêm/xóa thành viên; `MEMBER` không được tự ý thêm/đá người khác) đã được bảo vệ ở tầng API chưa? [Completeness, Spec §FR-003, Contracts §openapi]
  - *Review (Đạt)*: Đã khóa quyền `[OWNER]` kèm lỗi `403` trong `openapi.yaml` (`/conversations/{id}/members`).
- [x] CHK006 Quy tắc bảo vệ tài khoản Admin (chặn non-Admin `403`, cấm Admin tự khóa/tự hạ quyền mình, luôn giữ ≥ 1 `ADMIN` đang `ACTIVE`) đã có đủ tiêu chí kiểm chứng chưa? [Completeness, Spec §FR-009, Contracts §openapi]
  - *Review (Đạt)*: Đã rõ tại `Spec §FR-009`, `User Story 5` và `openapi.yaml`.

## Ephemeral Privacy & Data Protection (Bảo mật dữ liệu hội thoại)

- [x] CHK007 Chính sách tự động dọn dẹp dữ liệu hết hạn (`expires_at` 30 ngày cho `messages` và file audio P2; Redis TTL 30 phút cho `memory:`, `cache:`, `hitl:`, `state:`) đã xác định cơ chế thực thi (cron/TTL) chưa? [Completeness, Spec §Edge Cases, Constitution §IV]
  - *Review (Đạt)*: Đã bổ sung tác vụ dọn dẹp định kỳ hàng ngày cho `expires_at` tại `Spec §Edge Cases`.
- [x] CHK008 Yêu cầu nhật ký (logs) không được ghi nội dung tin nhắn thô, mật khẩu, JWT hay API Key đã được áp dụng cho cả `backend/` (NestJS) và `src/` (Python AI) chưa? [Completeness, Constitution §IV, Spec §Edge Cases]
  - *Review (Đạt)*: Đã khóa tại `Constitution §IV` và `Spec §Edge Cases`.
- [x] CHK009 Yêu cầu cấu hình CORS, HTTPS/WSS khi deploy Production và không commit `.env` (chỉ commit `.env.example`) đã được đưa vào thiết kế triển khai chưa? [Completeness, Constitution §IV, Plan §Target Platform]
  - *Review (Đạt)*: Đã bổ sung yêu cầu HTTPS/WSS & CORS Production tại `Spec §Edge Cases`.

## Input Validation & Internal Bridge Security

- [x] CHK010 Yêu cầu chống tấn công XSS / Injection khi hiển thị nội dung tin nhắn gốc, bản dịch do người dùng sửa (`new_text`) và phản hồi (`comment`) trên React UI đã được xác định chưa? [Coverage, Spec §FR-002, Constitution §IV]
  - *Review (Đạt)*: Đã bổ sung quy tắc render văn bản thuần (chống XSS) tại `Spec §FR-002`.
- [x] CHK011 Giới hạn chống spam / Rate limiting cho các endpoint nhạy cảm (`/auth/login`, `/auth/register`, `send_message`, `POST /translations/{id}/retry`) để tránh đốt tiền token LLM đã được xem xét hoặc giới hạn chưa? [Gap, Constitution §IV]
  - *Review (Đạt)*: Đã bổ sung ngưỡng Rate Limit (`10/phút` login, `30/phút` tin nhắn, `5/phút` retry) tại `Spec §FR-002`.
- [x] CHK012 Bảo mật cho các endpoint nội bộ (`POST /internal/v1/process-message` phía Python AI và callback `POST /internal/v1/ai-post-analysis` phía NestJS) bằng Internal API Key / Shared Secret hoặc cô lập mạng Docker để ngăn bên ngoài giả mạo gọi trực tiếp đã được quy định chưa? [Gap, Contracts §ai-bridge, Constitution §IV]
  - *Review (Đạt)*: Đã bổ sung bắt buộc header `X-Internal-Secret` (thiếu/sai trả `401`) trong `contracts/ai-bridge.md` & `Spec §Edge Cases`.
- [x] CHK013 Kiểm tra định dạng MIME thực tế và giới hạn kích thước (≤ 5MB) cho file audio P2 khi upload lên server đã được nêu rõ chưa? [Completeness, Spec §FR-006]
  - *Review (Đạt)*: Đã nêu `.webm/.ogg/.mp3`, tối đa 60s / 5MB tại `Spec §FR-006`.

## Notes

- **Kết quả Review (2026-11-19):** **13/13 mục đã đạt `[x]`**. Toàn bộ 4 checklists trong `specs/002-webapp-mvp/checklists/` (`requirements.md`, `mvp.md`, `contracts.md`, `security.md`) đều đã hoàn tất 100%.
