# Contracts & Integration Checklist: Web App MVP & Admin Portal (LinguaChat)

**Purpose**: Rà soát chất lượng, tính đầy đủ và đồng nhất của bộ 3 hợp đồng giao tiếp (`openapi.yaml`, `websocket-events.md`, `ai-bridge.md`) đối chiếu với `spec.md` và `data-model.md` trước khi chạy `implement`.  
**Created**: 2026-11-19  
**Feature**: [`spec.md`](../spec.md)  
**Context**: [`data-model.md`](../data-model.md), [`openapi.yaml`](../contracts/openapi.yaml), [`websocket-events.md`](../contracts/websocket-events.md), [`ai-bridge.md`](../contracts/ai-bridge.md)

**Note**: Mọi mục đã được đối chiếu và cập nhật trực tiếp vào bộ 3 file hợp đồng trong `contracts/`.

---

## Enum & Field Consistency (Đồng nhất tên trường & giá trị)

- [x] CHK001 Giá trị Enum `engine` (`LLM`, `MT_FALLBACK`, `CACHE`, `USER_EDIT`) và nhãn hiển thị UI (`FALLBACK`) đã đồng nhất hoàn toàn giữa `data-model.md`, `websocket-events.md` và `ai-bridge.md` chưa? [Consistency, Contracts §websocket-events, Contracts §ai-bridge]
  - *Review (Đạt)*: Đã chuẩn hóa ghi rõ ở đầu `websocket-events.md` và `ai-bridge.md`.
- [x] CHK002 Định dạng tên trường `camelCase` hay `snake_case` đã được chốt nhất quán cho toàn bộ JSON request/response trong `openapi.yaml`, `websocket-events.md` và `ai-bridge.md` chưa? [Consistency, Contracts §openapi, Contracts §websocket-events]
  - *Review (Đạt)*: Đã chốt thống nhất dùng `snake_case` cho toàn bộ 3 file hợp đồng.
- [x] CHK003 Các Enum `role` (`USER`/`ADMIN`), `status` (`ACTIVE`/`LOCKED`), `display_mode` (`ORIGINAL`/`TRANSLATED`/`BOTH`), `domain` (`AUTOMOTIVE`/`REAL_ESTATE`/`GENERAL`) đã khớp 1-1 với `data-model.md` chưa? [Consistency, DataModel, Contracts §openapi]
  - *Review (Đạt)*: Đã khớp 1-1 giữa `openapi.yaml` và `data-model.md`.

## REST API Coverage (`openapi.yaml` ↔ `spec.md`)

- [x] CHK004 Thao tác thêm/xóa thành viên vào phòng `GROUP` hiện có (`FR-003`) đã có endpoint và request/response schema trong `openapi.yaml` chưa? [Completeness, Spec §FR-003, Contracts §openapi]
  - *Review (Đạt)*: Đã bổ sung `POST /conversations/{id}/members` và `DELETE /conversations/{id}/members/{user_id}` vào `openapi.yaml`.
- [x] CHK005 Thao tác bấm **"Thử dịch lại"** khi `translation.status = FAILED` (`SC-004`, `T025`) đã có endpoint hoặc sự kiện WebSocket tương ứng trong `contracts/` chưa? [Completeness, Spec §SC-004, Contracts]
  - *Review (Đạt)*: Đã bổ sung `POST /translations/{id}/retry` vào `openapi.yaml` (phát `translation_updated` khi thành công).
- [x] CHK006 Bộ lọc thời gian (`range: 7d | 30d | all`) và cấu trúc JSON trả về khi chưa có dữ liệu (`0` / `N/A`) đã được định nghĩa trong `GET /admin/metrics` của `openapi.yaml` chưa? [Clarity, Spec §FR-011, Contracts §openapi]
  - *Review (Đạt)*: Đã bổ sung query `range` và response schema mặc định `0` / `null` trong `openapi.yaml`.
- [x] CHK007 Request/Response schema đầy đủ cho `POST /admin/languages` và `PATCH /admin/agent-settings` (4 tham số + miền hợp lệ ở `FR-012`) đã được khai báo trong `openapi.yaml` chưa? [Completeness, Spec §FR-012, Contracts §openapi]
  - *Review (Đạt)*: Đã khai báo đầy đủ schema và miền giá trị hợp lệ (`1..20`, `0.0..1.0`, `> 0`) trong `openapi.yaml`.
- [x] CHK008 Các mã lỗi HTTP chuẩn (`400` validation, `401` invalid JWT, `403` non-member/non-Admin/`LOCKED`, `409` duplicate email / feedback not `PENDING`) đã được khai báo đủ ở mọi endpoint liên quan trong `openapi.yaml` chưa? [Completeness, Spec §FR-000..FR-010, Contracts §openapi]
  - *Review (Đạt)*: Đã bổ sung đầy đủ mã lỗi `400/401/403/409` cho các endpoint trong `openapi.yaml`.

## WebSocket Contract (`websocket-events.md` ↔ `spec.md`)

- [x] CHK009 Sự kiện server ngắt kết nối hoặc báo lỗi khi tài khoản bị Admin chuyển sang `LOCKED` giữa phiên chat (`FR-001`) đã được định nghĩa trong `websocket-events.md` chưa? [Coverage, Spec §FR-001, Contracts §websocket-events]
  - *Review (Đạt)*: Đã quy định phát `error_event` (`code: "LOCKED"`) và ngắt kết nối `< 5s` trong `websocket-events.md`.
- [x] CHK010 Cơ chế đồng bộ tin nhắn bỏ lỡ khi client tái kết nối (truyền `last_message_at` hoặc gọi lại `GET /conversations/{id}/messages`) và chống trùng bằng `client_temp_id` đã rõ ràng trong `websocket-events.md` chưa? [Completeness, Spec §Edge Cases, Contracts §websocket-events]
  - *Review (Đạt)*: Đã bổ sung `last_message_at` trong `join_conversation`, query `after` trong `GET /conversations/{id}/messages` và chống trùng `client_temp_id`.
- [x] CHK011 Quy tắc phát sự kiện `message_translated` khi tin nhắn có `source_lang = "und"` hoặc khi người nhận cùng ngôn ngữ nguồn (`vi == vi`) đã được ghi rõ trong `websocket-events.md` chưa? [Clarity, Spec §FR-004, Contracts §websocket-events]
  - *Review (Đạt)*: Đã ghi rõ không phát `message_translated` khi `source_lang === "und"` hoặc trùng ngôn ngữ trong `websocket-events.md`.
- [x] CHK012 Cấu trúc payload của `error_event` đã phân biệt rõ mã lỗi (`VALIDATION_ERROR`, `FORBIDDEN`, `LOCKED`, `TRANSLATION_FAILED`) để Frontend hiển thị đúng thông báo chưa? [Clarity, Spec §Edge Cases, Contracts §websocket-events]
  - *Review (Đạt)*: Đã liệt kê đủ 5 mã lỗi chuẩn trong `websocket-events.md`.

## AI Bridge Contract (`ai-bridge.md` ↔ `data-model.md`)

- [x] CHK013 Hợp đồng `POST /internal/v1/process-message` đã quy định rõ trường `target_langs` rỗng/trùng ngôn ngữ và trường trả về cho `llm_usage_logs` (`input_tokens`, `output_tokens`, `cost_usd`, `model_name`) chưa? [Completeness, DataModel §17, Contracts §ai-bridge]
  - *Review (Đạt)*: Đã bổ sung object `usage` và quy tắc lọc `target_langs` + `source_lang = "und"` trong `ai-bridge.md`.
- [x] CHK014 Hợp đồng callback Luồng 2 (`POST {callback_url}`) đã định nghĩa đầy đủ dữ liệu khi phát hiện `tracked_states` (`state_type`, `subject`, `value`, `evidence_quote`) để NestJS lưu DB và cập nhật Redis `state:` chưa? [Completeness, DataModel §16, Contracts §ai-bridge]
  - *Review (Đạt)*: Đã bổ sung đầy đủ `tracked_state` và `usage` trong payload callback ở `ai-bridge.md`.
- [x] CHK015 Hợp đồng `POST /internal/v1/hitl-override` (khi user sửa bản dịch ở UI) đã được bổ sung vào `ai-bridge.md` để đồng bộ Redis `hitl:` và gợi ý cập nhật Glossary chưa? [Completeness, Spec §User Story 3, Contracts §ai-bridge]
  - *Review (Đạt)*: Đã bổ sung endpoint `POST /internal/v1/hitl-override` vào `ai-bridge.md`.
- [x] CHK016 Kịch bản xử lý khi `POST /internal/v1/process-message` bị lỗi kết nối/timeout quá 1.5s giữa NestJS và Python AI Service đã được quy định rõ trong `ai-bridge.md` chưa? [Edge Cases, Spec §SC-004, Contracts §ai-bridge]
  - *Review (Đạt)*: Đã quy định timeout 3.0s phía NestJS (1.5s cắt LLM → `MT_FALLBACK` phía Python) và fallback sang trạng thái `FAILED` khi lỗi kết nối trong `ai-bridge.md`.

## Notes

- **Kết quả Review (2026-11-19):** **16/16 mục đã đạt `[x]`**. Bộ 3 hợp đồng `contracts/` đã đồng bộ hoàn toàn với `spec.md`, `data-model.md` và `tasks.md`.
