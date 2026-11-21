# MVP Requirements Checklist: Web App MVP & Admin Portal (LinguaChat)

**Purpose**: Đánh giá độ đầy đủ, rõ ràng, nhất quán và khả năng đo lường của yêu cầu toàn bộ MVP; ưu tiên chat/dịch/HITL và quản trị/bảo mật.
**Created**: 2026-11-19
**Feature**: [spec.md](D:/AI/P-014/specs/002-webapp-mvp/spec.md)
**Context**: [plan.md](D:/AI/P-014/specs/002-webapp-mvp/plan.md), [constitution.md](D:/AI/P-014/.specify/memory/constitution.md).
**Depth / Actor / Timing**: Standard; người dùng và nhóm reviewer; trước bước chia tasks.
**Scope selection**: Người dùng chọn Q1=A (toàn bộ MVP), Q2=A (mức chuẩn, review trước chia tasks); không chỉ định mục bắt buộc riêng.

**Note**: Checklist tùy chỉnh được tạo bằng `/speckit-checklist` từ tài liệu feature; đánh giá chất lượng yêu cầu, không đánh giá kết quả triển khai.
**Review Ownership**: Người review sở hữu checklist và chỉ đánh dấu `[x]` khi tiêu chí chất lượng yêu cầu được đáp ứng.
**Marker Semantics**: `[x]` nghĩa là yêu cầu đã được review và đạt tiêu chí; không có nghĩa công việc triển khai đã hoàn thành.

## Requirement Completeness

- [x] CHK001 Các yêu cầu về đăng nhập sai, thời hạn phiên, kết thúc phiên và thu hồi quyền của tài khoản đang hoạt động đã được đặc tả đầy đủ chưa? [Completeness, Spec §FR-001, Spec §User Story 1, Spec §Edge Cases]
  - *Review (Đạt)*: Đã bổ sung thời hạn JWT 7 ngày, đăng xuất kết thúc phiên và chặn `LOCKED` trong `< 5s` tại `FR-001` & `User Story 1`.
- [x] CHK002 Quyền tạo phòng, thêm thành viên, xem lịch sử và phạm vi dữ liệu thành viên mới được phép xem đã được quy định rõ cho DIRECT và GROUP chưa? [Completeness, Spec §FR-003, Gap]
  - *Review (Đạt)*: Đã chốt tại `FR-003` & `User Story 2`: `DIRECT` 2 người, `GROUP` do `OWNER` quản lý, thành viên mới xem lịch sử từ `joined_at`.
- [x] CHK003 Phạm vi voice P2 đã có yêu cầu đầu vào, giới hạn, quyền sử dụng âm thanh, trạng thái lỗi và kịch bản nghiệm thu riêng chưa? [Completeness, Spec §FR-006, Gap]
  - *Review (Đạt)*: Đã bổ sung tại `FR-006`: `.webm/.ogg/.mp3`, tối đa 60s / 5MB, xử lý lỗi từ chối quyền Micro.
- [x] CHK004 Danh sách cài đặt AI được phép thay đổi, giá trị mặc định, miền hợp lệ và phạm vi hiệu lực đã được ghi trong yêu cầu chưa? [Completeness, Spec §FR-012, Gap]
  - *Review (Đạt)*: Đã bổ sung 4 tham số kèm mặc định và miền hợp lệ tại `FR-012`.

## Requirement Clarity

- [x] CHK005 Thứ tự ưu tiên giữa chế độ hiển thị cá nhân, tùy chọn theo phòng và lựa chọn trên từng tin nhắn đã được định nghĩa chưa? [Clarity, Spec §FR-005, Spec §Key Entities]
  - *Review (Đạt)*: Đã chốt thứ tự `Toggle trên từng tin nhắn > Tùy chọn riêng của phòng > Mặc định cá nhân` tại `FR-005`.
- [x] CHK006 Cụm “đồng bộ cho các tin nhắn sau” đã xác định phạm vi người dùng/phòng/ngôn ngữ, thời gian hiệu lực và quan hệ với glossary chính thức chưa? [Clarity, Spec §User Story 3, Spec §SC-005]
  - *Review (Đạt)*: Đã rõ ở `data-model.md §2` (`hitl:` TTL 30m theo phòng) và `User Story 4` (Glossary chính thức toàn hệ thống).
- [x] CHK007 Người được quyền làm rõ câu, sửa bản dịch và đánh giá đã được xác định theo tư cách người gửi/người nhận/thành viên phòng chưa? [Clarity, Spec §FR-007, Spec §FR-008, Gap]
  - *Review (Đạt)*: Đã chốt tại `FR-007`, `FR-008` & `User Story 3`: chỉ thành viên phòng chat mới có quyền HITL.
- [x] CHK008 “Tức thì” và “áp dụng ngay” đã có thời hạn đo được cho hiển thị, thay đổi quyền, glossary và cấu hình chưa? [Clarity, Spec §SC-003, Spec §User Story 4, Spec §User Story 5, Ambiguity]
  - *Review (Đạt)*: Đã bổ sung SLA `< 5s` cho khóa tài khoản (`FR-001`), `< 50ms` UI cache (`SC-002`) và áp dụng ở lượt dịch kế tiếp cho Glossary (`User Story 4`).

## Requirement Consistency

- [x] CHK009 Các tên nguồn FALLBACK, MT_FALLBACK và source: "fallback" đã có định nghĩa và quan hệ ánh xạ nhất quán giữa yêu cầu, plan và constitution chưa? [Consistency, Spec §FR-005, Spec §Key Entities, Plan §Constraints, Constitution §II]
  - *Review (Đạt)*: Đã ánh xạ chuẩn tại `FR-005` & `SC-004`: engine backend/AI dùng `MT_FALLBACK`, nhãn hiển thị trên UI là `FALLBACK`.
- [x] CHK010 Các mục tiêu cache phía server < 10ms, truyền tin < 200ms, ≥ 100 người dùng đồng thời và ≥ 50 phòng trong plan đã có nguồn yêu cầu được duyệt trong spec chưa? [Consistency, Spec §SC-002, Plan §Performance Goals, Plan §Scale/Scope, Constitution §I, Gap]
  - *Review (Đạt)*: Đã đưa đầy đủ vào `SC-002`.
- [x] CHK011 Vai trò của BLEU ≥ 0.65, chi phí < $0.005/tin và Cache Hit > 60% đã được phân định rõ giữa feature Web App và lõi AI, phù hợp constitution chưa? [Consistency, Spec §FR-011, Spec §Assumptions, Constitution §I, Gap]
  - *Review (Đạt)*: Đã tách rõ tại `Spec §Assumptions` và `FR-011`.
- [x] CHK012 Yêu cầu lưu lịch sử tin nhắn/chỉnh sửa và dữ liệu đánh giá có nhất quán với quyền riêng tư ephemeral, TTL và hạn chế lưu nội dung nhạy cảm không? [Consistency, Spec §Key Entities, Plan §Constraints, Constitution §IV, Ambiguity]
  - *Review (Đạt)*: Đã bổ sung `expires_at` mặc định 30 ngày cho tin nhắn/audio, Redis TTL 30 phút và không ghi raw message vào logs tại `Spec §Edge Cases`.

## Acceptance Criteria Quality

- [x] CHK013 SC-001 đã định nghĩa đối tượng người dùng, điểm bắt đầu/kết thúc và điều kiện đo mốc dưới 2 phút chưa? [Measurability, Spec §SC-001]
  - *Review (Đạt)*: Đã rõ tại `SC-001`.
- [x] CHK014 SC-002 đã xác định điểm đo, số mẫu, điều kiện tải/mạng và việc tính cả fallback vào độ trễ P95 chưa? [Measurability, Spec §SC-002, Gap]
  - *Review (Đạt)*: Đã bổ sung tại `SC-002`: đo trên tối thiểu 50 tin nhắn mẫu, tính cả lượt chuyển `MT_FALLBACK`.
- [x] CHK015 Tỷ lệ khớp glossary ≥ 90% đã có tập đánh giá, cách tính, cặp ngôn ngữ và phạm vi sau sửa bản dịch hoặc duyệt thuật ngữ chưa? [Measurability, Spec §SC-005]
  - *Review (Đạt)*: Đã rõ tại `SC-005`.
- [x] CHK016 Các chỉ số dashboard đã có định nghĩa, khoảng thời gian, đơn vị, phạm vi tổng hợp và ý nghĩa khi chưa có dữ liệu chưa? [Measurability, Spec §FR-011, Spec §SC-006, Gap]
  - *Review (Đạt)*: Đã bổ sung bộ lọc `7 ngày / 30 ngày / Tất cả` và mặc định `0` / `N/A` tại `FR-011` & `User Story 5`.

## Scenario Coverage

- [x] CHK017 Yêu cầu về tạo phòng 1-1/nhóm và thêm thành viên đã có tiêu chí nghiệm thu tương ứng với phạm vi FR-003 chưa? [Coverage, Spec §FR-003, Spec §User Story 2]
  - *Review (Đạt)*: Đã đầy đủ ở `User Story 2` (Kịch bản 3, 4) & `FR-003`.
- [x] CHK018 Các luồng thay thế khi ngôn ngữ nguồn khác ngôn ngữ ưu tiên của người gửi, chưa được hỗ trợ hoặc không xác định được đã được mô tả chưa? [Coverage, Spec §FR-004, Gap]
  - *Review (Đạt)*: Đã bổ sung xử lý `source_lang = "und"` (giữ nguyên gốc, không dịch thừa) tại `FR-004` & `Edge Cases`.
- [x] CHK019 Yêu cầu tái kết nối đã nêu phạm vi đồng bộ, thứ tự tin, trùng lặp và cách xử lý tin có trạng thái tiếp nhận chưa xác định chưa? [Coverage, Spec §Edge Cases, Gap]
  - *Review (Đạt)*: Đã rõ tại `Spec §Edge Cases` (đồng bộ tin bỏ lỡ + chống trùng `client_temp_id`).
- [x] CHK020 Yêu cầu đã mô tả trạng thái cho người dùng khi dịch thất bại nhưng tin gốc còn khả dụng, bao gồm khả năng phục hồi bản dịch chưa? [Coverage, Spec §Edge Cases, Gap]
  - *Review (Đạt)*: Đã bổ sung trạng thái `FAILED` + hiển thị tin gốc kèm nút **"Thử dịch lại"** tại `Spec §Edge Cases` & `SC-004`.
- [x] CHK021 Yêu cầu phục hồi khi duyệt phản hồi nhưng cập nhật glossary không thành công đã định nghĩa trạng thái cuối cùng và tính nhất quán dữ liệu chưa? [Coverage, Spec §User Story 4, Gap]
  - *Review (Đạt)*: Đã bổ sung transaction/rollback giữ nguyên `PENDING` tại `FR-010` & `User Story 4`.

## Edge Case Coverage

- [x] CHK022 Giới hạn 5.000 ký tự đã định nghĩa cách tính Unicode/emoji, khoảng trắng và giới hạn cho nội dung sửa bản dịch/phản hồi chưa? [Clarity, Spec §FR-002, Spec §FR-008, Gap]
  - *Review (Đạt)*: Đã quy định tính theo Unicode code points sau trim tại `FR-002` (`1..5000` cho message/`new_text`, `1..1000` cho feedback/clarification).
- [x] CHK023 Các yêu cầu cho chỉnh sửa bản dịch, chấm điểm hoặc duyệt cùng một phản hồi đồng thời/lặp lại đã xác định cách giải quyết xung đột chưa? [Coverage, Spec §FR-008, Spec §FR-010, Gap]
  - *Review (Đạt)*: Đã bổ sung *last-write-wins* (`FR-008`), unique rating (`FR-008`), và chặn duyệt lại `409` (`FR-010`).
- [x] CHK024 Yêu cầu đã bao quát ngôn ngữ bị tắt trong khi có người dùng hoặc phòng đang sử dụng ngôn ngữ đó chưa? [Coverage, Spec §FR-012, Gap]
  - *Review (Đạt)*: Đã bổ sung fallback về `en` cho lượt dịch mới tại `FR-012` & `User Story 5`.
- [x] CHK025 Các trường hợp khóa/hạ quyền chính mình, quản trị viên cuối cùng và cách thiết lập quản trị viên đầu tiên đã được quy định hoặc loại khỏi phạm vi có lý do chưa? [Coverage, Spec §FR-009, Gap]
  - *Review (Đạt)*: Đã bổ sung đầy đủ tại `FR-000`, `FR-009` & `User Story 5`.

## Non-Functional Requirements

- [x] CHK026 Yêu cầu phân quyền đã bao quát dữ liệu phòng, bản dịch, lịch sử chỉnh sửa và đánh giá, ngoài phân quyền màn hình quản trị chưa? [Completeness, Spec §FR-000, Spec §FR-009, Spec §FR-010, Gap]
  - *Review (Đạt)*: Đã khóa quyền theo thành viên phòng tại `FR-000` & `User Story 2`.
- [x] CHK027 Thời hạn lưu, quyền truy cập và xử lý dữ liệu nhạy cảm đã được nêu riêng cho hội thoại, âm thanh, phản hồi và nhật ký chưa? [Completeness, Spec §Key Entities, Constitution §IV, Gap]
  - *Review (Đạt)*: Đã nêu tại `Spec §Edge Cases` (`expires_at` 30 ngày, Redis TTL 30 phút, không log raw message).
- [x] CHK028 Yêu cầu truy cập bằng bàn phím, trạng thái focus, thông báo lỗi và phân biệt nguồn dịch không chỉ bằng màu đã được xác định chưa? [Coverage, Spec §FR-005, Gap]
  - *Review (Đạt)*: Đã bổ sung điều hướng bàn phím cơ bản & nhãn chữ + màu tại `FR-005`.
- [x] CHK029 Phạm vi trình duyệt, kích thước màn hình và tiêu chí sử dụng trên thiết bị di động đã được ghi thành yêu cầu phù hợp nền tảng nêu trong plan chưa? [Completeness, Plan §Target Platform, Gap]
  - *Review (Đạt)*: Đã rõ tại `Spec §Assumptions` & `plan.md`.

## Dependencies & Assumptions

- [x] CHK030 Ranh giới trách nhiệm Web App/lõi AI cho nhận diện ngôn ngữ, fallback, cache, HITL và voice đã được xác định đủ để tránh thiếu hoặc trùng trách nhiệm chưa? [Completeness, Spec §Assumptions, Spec §FR-004, Spec §FR-006, Spec §FR-008]
  - *Review (Đạt)*: Đã rõ tại `plan.md`, `constitution.md §III` và `contracts/ai-bridge.md`.
- [x] CHK031 Giả định ưu tiên vi/en và mở rộng ja đã phân biệt rõ ngôn ngữ bắt buộc trong MVP với khả năng mở rộng về sau chưa? [Clarity, Spec §Assumptions, Spec §FR-012, Assumption]
  - *Review (Đạt)*: Đã rõ tại `Spec §Assumptions`.
- [x] CHK032 Yêu cầu cho các phụ thuộc bên ngoài chậm, không khả dụng hoặc giới hạn dịch vụ đã nêu rõ giới hạn bảo đảm và trách nhiệm của feature chưa? [Completeness, Spec §Assumptions, Spec §SC-004, Gap]
  - *Review (Đạt)*: Đã rõ timeout 1.5s & fallback tại `Spec §Edge Cases` & `contracts/ai-bridge.md`.

## Ambiguities & Conflicts

- [x] CHK033 Cam kết “100% ... Fallback thành công” đã được làm rõ khi cả dịch vụ chính và dự phòng cùng lỗi, phù hợp mục tiêu không gián đoạn hội thoại chưa? [Consistency, Spec §SC-004, Spec §Edge Cases, Conflict]
  - *Review (Đạt)*: Đã sửa lại `SC-004` tách bạch kích hoạt Fallback và xử lý khi cả 2 cùng lỗi.
- [x] CHK034 Thứ tự triển khai voice P2 “cuối Tuần 4” và cấu hình P3 đã có tiêu chí ưu tiên/hoãn rõ ràng trong phạm vi MVP 4 tuần chưa? [Clarity, Spec §Clarifications, Spec §FR-006, Spec §FR-012, Ambiguity]
  - *Review (Đạt)*: Đã chốt rõ trong `Clarifications` (Q2=A, Q3=A) & `FR-006`, `FR-012`.

## Notes

- **Kết quả Review (2026-11-19):** **34/34 mục đã đạt `[x]`** sau khi bổ sung các quy tắc chi tiết vào `spec.md`. Sẵn sàng cho `speckit-tasks`.
- ID tăng liên tục trong file; các lần bổ sung tiếp theo bắt đầu từ CHK035.
