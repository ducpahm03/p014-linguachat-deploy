# Feature Specification: Web App MVP & Admin Portal (LinguaChat)

**Feature Branch**: `002-webapp-mvp`  
**Created**: 2026-11-19  
**Status**: Clarification changes approved by user on 2026-11-19; remaining clarifications noted below  
**Input**: Use Case Diagrams (`docs/images/EndUser_UC_diagram.png`, `docs/images/Admin_UC_diagram.png`) và định hướng MVP 4 tuần cho CHAT-03.

## Clarifications

### Session 2026-11-19

- Q: Khi một thành viên sửa bản dịch, bản sửa được ưu tiên cho những tin nhắn tiếp theo nào trong 30 phút? → A: Chỉ các tin có cùng nội dung gốc sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng; không áp dụng cho câu khác chỉ vì có chung thuật ngữ. Thay đổi glossary dùng rộng hơn vẫn cần Admin duyệt.
- Q: Ngân sách AI mặc định 50 USD được tính trong khoảng thời gian nào và khi hết ngân sách thì hệ thống phải làm gì? → A: 50 USD cho toàn bộ đợt demo, không tự đặt lại; hết ngân sách thì ngừng các lượt dịch phát sinh phí, vẫn dùng bản dịch có sẵn hoặc hiển thị tin gốc kèm thông báo.
- Q: Khi tin nhắn hết thời hạn lưu 30 ngày, các nội dung liên quan phải được xử lý thế nào? → A: Xóa tin gốc, audio, bản dịch và nội dung hội thoại trong lịch sử sửa/làm rõ/phản hồi liên quan; chỉ giữ số liệu tổng hợp không chứa nội dung hoặc định danh cá nhân và thuật ngữ glossary đã duyệt.
- Q: Thành viên mới vào nhóm được xem những tin nhắn nào? → A: Chỉ xem tin nhắn từ thời điểm tham gia nhóm (`joined_at`) trở đi; không có tùy chọn cho xem lịch sử trước đó trong MVP.
- Q: Khi người dùng đăng xuất, phiên đăng nhập hiện tại phải mất quyền truy cập như thế nào? → A: Vô hiệu hóa ngay phiên hiện tại, kể cả kết nối chat; các phiên trên thiết bị khác giữ nguyên. Thông tin xác thực cũ của phiên đã đăng xuất không được tiếp tục sử dụng dù chưa hết hạn 7 ngày.
- Q1 (Xác thực MVP): Trong MVP 4 tuần dùng phương thức đăng nhập nào? → **A**: Chỉ Email + Mật khẩu (Google OAuth để sau MVP).
- Q2 (Tin nhắn thoại trên Web App): Có làm ghi âm Voice message ngay trong MVP 4 tuần không? → **A**: MVP tập trung Text Chat ở P1; Voice message xếp ở P2 (bổ sung cuối Tuần 4 sau khi luồng Text Chat ổn định).
- Q3 (Cấu hình động Admin): Hai chức năng "Sửa cài đặt AI Agent" và "Thêm/Xóa ngôn ngữ hỗ trợ" xử lý thế nào? → **A**: Triển khai giao diện cơ bản đầy đủ ở Phase P3 (sau khi xong Chat, Glossary và Dashboard); giai đoạn đầu dùng cấu hình mặc định.
- Q4 (Định hướng giao diện dài hạn vs MVP): Demo thực tế hướng tới Chrome Extension thì Web App thiết kế thế nào? → **A**: Trong MVP 4 tuần vẫn làm đầy đủ giao diện Web App (Chat UI + Admin Portal) theo đúng Option A không tối giản; về sau khi người dùng chuyển sang chat trên Chrome Extension (`003-chrome-extension`), phần Web App tiếp tục đóng vai trò **Admin Portal** quản lý trung tâm.
- Q5 (Rà soát Checklist MVP — `CHK001`–`CHK033`): Bổ sung đầy đủ các quy tắc về thời hạn phiên JWT (7 ngày), quyền thành viên phòng (`OWNER`/`MEMBER`), thứ tự ưu tiên hiển thị (`Toggle > Phòng > Cá nhân`), thống nhất tên `MT_FALLBACK`, transaction duyệt Feedback, giới hạn ký tự HITL, cấm Admin tự khóa/hạ quyền mình, và xử lý khi cả LLM + Fallback cùng lỗi (`FAILED` + nút Thử lại).

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Đăng ký, Đăng nhập & Thiết lập Ngôn ngữ Cá nhân (Priority: P1)

Người dùng doanh nghiệp (End User và Admin) tự đăng ký tài khoản hoặc đăng nhập bằng Email và Mật khẩu (phiên JWT có thời hạn 7 ngày), thiết lập ngôn ngữ ưu tiên và chế độ hiển thị tin nhắn (`ORIGINAL`, `TRANSLATED`, `BOTH`) để hệ thống tự động hiển thị hội thoại đúng theo tùy chọn cá nhân.

**Why this priority**: Là cổng định danh bắt buộc của hệ thống đa vai trò; không có thông tin người dùng và `preferred_lang` thì hệ thống không biết cần dịch sang ngôn ngữ nào cho từng người nhận.

**Independent Test**: Tạo 2 tài khoản (1 tài khoản chọn `vi`, 1 tài khoản chọn `en`), đăng nhập, đổi chế độ hiển thị, thử đăng nhập sai mật khẩu / tài khoản bị khóa, và đăng xuất.

**Acceptance Scenarios**:

1. **Given** người dùng chưa có tài khoản tại màn hình đăng ký, **When** nhập email hợp lệ, tên hiển thị, mật khẩu ≥ 8 ký tự và chọn ngôn ngữ ưu tiên `vi`, **Then** tài khoản được tạo với vai trò `USER`, trạng thái `ACTIVE`, và chuyển vào màn hình chính.
2. **Given** email `alice@company.com` đã tồn tại, **When** người dùng đăng ký lại với cùng email đó, **Then** hệ thống từ chối (`409`) và báo email đã được sử dụng.
3. **Given** tài khoản đang ở trạng thái `LOCKED`, **When** người dùng nhập đúng email và mật khẩu để đăng nhập hoặc gửi yêu cầu bằng token cũ, **Then** hệ thống từ chối truy cập ngay ở lần gọi kế tiếp (`< 5s`) và thông báo tài khoản đã bị khóa.
4. **Given** người dùng đã đăng nhập, **When** đổi ngôn ngữ ưu tiên sang `en` hoặc đổi chế độ hiển thị sang `BOTH`, **Then** hệ thống lưu cấu hình mới và áp dụng ngay cho khung chat theo thứ tự ưu tiên: `Toggle trên từng tin nhắn > Tùy chọn riêng của phòng > Mặc định cá nhân`.
5. **Given** người dùng có phiên đang hoạt động trên hai thiết bị, **When** đăng xuất trên một thiết bị, **Then** phiên trên thiết bị đó bị vô hiệu hóa ngay, kết nối chat thuộc phiên bị ngắt và giao diện chuyển về màn hình đăng nhập; các phiên trên thiết bị khác vẫn hoạt động.
6. **Given** phiên đã đăng xuất nhưng thông tin xác thực cũ chưa hết hạn 7 ngày, **When** thông tin đó được dùng lại để truy cập hoặc kết nối chat, **Then** hệ thống từ chối truy cập và yêu cầu đăng nhập lại.

---

### User Story 2 - Nhắn tin 1-1 & Nhóm Realtime với Dịch Song Ngữ & Toggle Gốc/Dịch (Priority: P1)

Người dùng tạo cuộc trò chuyện 1-1 (`DIRECT`) hoặc nhóm chat (`GROUP`) nhiều thành viên; khi một người gửi tin nhắn văn bản, mỗi thành viên khác ngôn ngữ trong phòng nhìn thấy ngay bản dịch sang `preferred_lang` của họ theo thời gian thực, kèm nhãn nguồn dịch (`LLM`, `CACHE`, `FALLBACK`, `USER_EDIT`) và nút Toggle chuyển đổi xem bản gốc/bản dịch.

**Why this priority**: Đây là lõi giá trị của MVP giải quyết rào cản ngôn ngữ realtime trong nhóm chat doanh nghiệp.

**Independent Test**: Mở 2 trình duyệt đăng nhập tài khoản Tiếng Việt và tài khoản Tiếng Anh, tạo phòng chat chung, gửi 1 tin nhắn mới và 1 tin nhắn lặp lại, kiểm tra độ trễ hiển thị và thao tác Toggle Gốc/Dịch.

**Acceptance Scenarios**:

1. **Given** phòng chat có thành viên A (`vi`) và thành viên B (`en`), **When** A gửi tin nhắn Tiếng Việt hợp lệ, **Then** A thấy nguyên văn tin nhắn của mình, còn B nhận được bản dịch Tiếng Anh theo thời gian thực với độ trễ P95 < 2.0 giây (truyền tin WebSocket < 200ms).
2. **Given** phòng chat nhóm có A (`vi`), B (`en`) và C (`vi`), **When** A gửi tin nhắn Tiếng Việt, **Then** C nhận trực tiếp nội dung gốc (không dịch thừa), còn B nhận bản dịch Tiếng Anh.
3. **Given** người dùng không phải thành viên của phòng chat X, **When** cố xem lịch sử hoặc gửi tin nhắn vào phòng X, **Then** hệ thống từ chối truy cập (`403`).
4. **Given** phòng nhóm `GROUP` đã có lịch sử tin nhắn, **When** `OWNER` thêm thành viên D vào nhóm, **Then** D chỉ xem được tin nhắn từ thời điểm `joined_at` trở đi, không được xem tin nhắn trước thời điểm đó, và tham gia chat realtime.
5. **Given** người dùng B đang xem một tin nhắn đã dịch, **When** B bấm nút Toggle hoặc dùng phím Enter/Space trên nút đó, **Then** nội dung tin nhắn chuyển đổi tức thì giữa bản dịch và bản gốc mà không tải lại trang.
6. **Given** câu `"OK cảm ơn anh"` đã được dịch trước đó cho cặp `vi → en` và không có bản sửa được ưu tiên theo FR-008, **When** câu này được gửi lại, **Then** bản dịch trả về từ bộ nhớ đệm server (`< 10ms`) và hiển thị trên UI (`< 50ms`) kèm nhãn chữ + màu `CACHE`.
7. **Given** người dùng gửi tin nhắn rỗng, chỉ có khoảng trắng hoặc dài quá 5.000 ký tự Unicode, **When** bấm gửi, **Then** hệ thống chặn gửi và báo lỗi nhập liệu rõ ràng.
8. **Given** tin nhắn có audio, bản dịch, lịch sử sửa, nội dung làm rõ và phản hồi liên quan, **When** tin nhắn hết thời hạn lưu 30 ngày, **Then** tin gốc, audio, bản dịch và nội dung hội thoại trong các dữ liệu liên quan bị xóa; chỉ số liệu tổng hợp không chứa nội dung hoặc định danh cá nhân và thuật ngữ glossary đã duyệt được giữ lại.

---

### User Story 3 - Human-in-the-Loop: Sửa Bản Dịch, Phản Hồi, Đánh Giá & Làm Rõ Câu Tối Nghĩa (Priority: P2)

Khi bản dịch tự động chưa chuẩn thuật ngữ ngành hoặc khi hệ thống phát hiện câu gốc tối nghĩa/đa nghĩa và đính kèm gợi ý làm rõ (Clarification Chip), người gửi hoặc thành viên trong phòng có thể chọn phương án làm rõ; thành viên trong phòng có thể sửa trực tiếp bản dịch, gửi phản hồi thuật ngữ và đánh giá sao (1–5) cho bản dịch AI.

**Why this priority**: Ràng buộc cốt lõi của bài toán CHAT-03 giúp chuẩn hóa thuật ngữ chuyên ngành (ô tô, bất động sản) và thu thập dữ liệu học liên tục từ người dùng.

**Independent Test**: Gửi câu tối nghĩa để kiểm tra gợi ý làm rõ; sửa trực tiếp một bản dịch, chấm điểm 4/5 sao, và gửi 1 phản hồi đề xuất thuật ngữ mới.

**Acceptance Scenarios**:

1. **Given** một tin nhắn được hệ thống gắn gợi ý làm rõ với danh sách các cách hiểu, **When** người gửi hoặc thành viên trong phòng chọn một phương án hoặc nhập câu trả lời làm rõ (`1..1000` ký tự), **Then** trạng thái làm rõ chuyển `RESOLVED` và bản dịch của tin nhắn được cập nhật lại chính xác.
2. **Given** thành viên trong phòng thấy bản dịch sai thuật ngữ, **When** bấm "Sửa bản dịch" và nhập `new_text` (`1..5000` ký tự), **Then** bản dịch cập nhật ngay theo quy tắc *last-write-wins* (gắn nhãn `USER_EDIT`), lưu lịch sử chỉnh sửa; trong 30 phút kể từ lần sửa, bản sửa được ưu tiên cho tin tiếp theo chỉ khi cùng nội dung gốc sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng.
3. **Given** thành viên trong phòng xem một bản dịch AI, **When** chấm điểm số nguyên từ 1 đến 5, **Then** điểm đánh giá được lưu lại (mỗi người dùng 1 đánh giá/bản dịch, có thể cập nhật điểm).
4. **Given** thành viên trong phòng gửi phản hồi báo lỗi thuật ngữ (`comment` `1..1000` ký tự, kèm `suggested_text`), **When** gửi thành công, **Then** phản hồi được tạo ở trạng thái `PENDING` để chờ Admin xét duyệt.
5. **Given** một bản sửa còn trong thời hạn 30 phút, **When** có tin mới cùng nội dung gốc sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng, **Then** bản sửa được ưu tiên và gắn nhãn `USER_EDIT`.
6. **Given** có một bản sửa trước đó, **When** tin mới khác nội dung gốc sau khi bỏ khoảng trắng hai đầu, khác phòng, khác cặp ngôn ngữ hoặc thời hạn 30 phút đã hết, **Then** lần sửa đó không được dùng làm ưu tiên cho tin mới và không tự thay đổi glossary.

---

### User Story 4 - Quản Trị Glossary & Duyệt Phản Hồi (Admin) (Priority: P2)

Admin quản lý từ điển thuật ngữ chuyên ngành (xem, thêm, sửa, xóa mục Glossary theo lĩnh vực và ngôn ngữ) và xét duyệt danh sách phản hồi từ người dùng trong cùng một giao dịch dữ liệu an toàn để chuyển các góp ý đúng thành thuật ngữ chính thức.

**Why this priority**: Đảm bảo tính nhất quán thuật ngữ toàn doanh nghiệp và là công cụ quản trị trung tâm dùng lâu dài cho cả Web App lẫn Chrome Extension sau này.

**Independent Test**: Đăng nhập tài khoản Admin, thêm/sửa/xóa 1 thuật ngữ trong Glossary, sau đó duyệt (Approve/Reject) 1 phản hồi của người dùng ở trạng thái `PENDING`.

**Acceptance Scenarios**:

1. **Given** Admin đang ở màn hình Glossary, **When** thêm mới thuật ngữ kèm lĩnh vực (`AUTOMOTIVE` / `REAL_ESTATE` / `GENERAL`), định nghĩa và cặp từ các ngôn ngữ, **Then** thuật ngữ được lưu với trạng thái `ACTIVE` và có hiệu lực ngay cho lượt dịch tiếp theo.
2. **Given** có phản hồi người dùng ở trạng thái `PENDING`, **When** Admin chọn "Chấp thuận" (Approve), **Then** việc chuyển `APPROVED` và tạo/liên kết Glossary diễn ra trong 1 transaction (lỗi thì rollback hoàn toàn giữ nguyên `PENDING`); **When** một Admin khác bấm duyệt lại phản hồi đã xử lý, **Then** hệ thống từ chối (`409 Conflict`).
3. **Given** tài khoản có vai trò `USER` (không phải `ADMIN`), **When** cố truy cập vào màn hình hoặc API quản trị Glossary / duyệt phản hồi, **Then** hệ thống từ chối truy cập (`403`).

---

### User Story 5 - Quản Trị Tài Khoản, Cấu Hình Hệ Thống & Bảng Đo Chất Lượng / Chi Phí (Admin) (Priority: P3)

Admin xem danh sách tài khoản (phân quyền `USER`/`ADMIN`, khóa/mở khóa tài khoản), theo dõi bảng đo chất lượng dịch & thống kê chi phí token, và cấu hình cơ bản danh sách ngôn ngữ hỗ trợ cùng các tham số hoạt động của AI Agent.

**Why this priority**: Hoàn thiện đầy đủ mọi Use Case quản trị vận hành doanh nghiệp trong `Admin_UC_diagram.png`, triển khai ở Phase P3 theo lộ trình sau khi luồng Chat và Glossary đã chạy ổn.

**Independent Test**: Đăng nhập Admin, khóa 1 tài khoản `USER`, thử tự khóa chính mình (bị chặn), xem thống kê chi phí token theo bộ lọc thời gian, bật/tắt 1 ngôn ngữ hỗ trợ và cập nhật 1 tham số AI Agent.

**Acceptance Scenarios**:

1. **Given** Admin đang ở trang quản lý tài khoản, **When** Admin khóa tài khoản của một `USER` hoặc nâng quyền lên `ADMIN`, **Then** thay đổi có hiệu lực ở mọi yêu cầu kế tiếp (`< 5s`); **When** Admin cố tự khóa (`LOCKED`) hoặc tự hạ quyền (`USER`) chính mình (hoặc Admin `ACTIVE` cuối cùng), **Then** hệ thống từ chối và báo lỗi rõ ràng.
2. **Given** Admin mở Dashboard chất lượng & chi phí (lọc theo `7 ngày` / `30 ngày` / `Tất cả`), **When** có dữ liệu, **Then** hiển thị tổng tin nhắn, tỷ lệ Cache Hit (`%`), độ trễ P95 (`ms`), điểm đánh giá trung bình, điểm BLEU và tổng chi phí (`USD`); **When** chưa có dữ liệu, **Then** hiển thị `0` hoặc `N/A`.
3. **Given** Admin ở màn hình cấu hình dịch thuật & AI Agent, **When** tắt một ngôn ngữ (`is_enabled = false`) đang có người dùng sử dụng, **Then** người dùng vẫn xem được tin cũ nhưng ngôn ngữ chọn mới/dịch tiếp theo tự chuyển về `en` kèm thông báo; **When** cập nhật tham số AI Agent trong miền hợp lệ, **Then** cấu hình mới được lưu và áp dụng ngay.

4. **Given** tổng chi phí AI của đợt demo đã đạt ngân sách 50 USD, **When** có yêu cầu dịch mới hoặc thử dịch lại, **Then** hệ thống không bắt đầu lượt dịch phát sinh phí, dùng bản dịch có sẵn hoặc hiển thị tin gốc kèm thông báo hết ngân sách; ngân sách không tự đặt lại khi sang ngày hoặc tháng mới.

---

### Edge Cases

- Khi LLM chính lỗi hoặc vượt timeout (1.5s), hệ thống chuyển ngay sang `MT_FALLBACK` trong phạm vi ngân sách cho phép theo FR-014 (hiển thị nhãn `FALLBACK` trên UI); nếu cả dịch vụ dự phòng cũng lỗi, giữ nguyên tin gốc, lưu trạng thái `FAILED` và hiển thị nút **"Thử dịch lại"** trên UI để không làm treo phòng chat. Thử lại không được bỏ qua giới hạn ngân sách.
- Khi ngân sách AI cho toàn bộ đợt demo đã hết, không bắt đầu lượt dịch mới phát sinh phí, kể cả dịch dự phòng và yêu cầu thử dịch lại; dùng bản dịch có sẵn hoặc giữ tin gốc kèm thông báo hết ngân sách. Ngân sách không tự đặt lại theo ngày hoặc tháng.
- Tin nhắn chỉ chứa số, emoji, ký tự đặc biệt hoặc không nhận diện được ngôn ngữ được giữ nguyên nội dung gốc (`source_lang = "und"`), không gọi LLM dịch thừa.
- Tin nhắn rỗng, chỉ chứa khoảng trắng hoặc vượt 5.000 ký tự Unicode; `new_text` rỗng hoặc vượt 5.000 ký tự; `comment` / `suggested_text` rỗng hoặc vượt 1.000 ký tự đều bị từ chối kèm thông báo lỗi cụ thể.
- Điểm đánh giá ngoài khoảng số nguyên `1..5` bị từ chối.
- Tài khoản bị khóa khi đang giữ phiên WebSocket bị ngắt kết nối và chặn ngay ở thao tác kế tiếp (`< 5s`).
- Khi mất kết nối mạng tạm thời, giao diện báo trạng thái đang kết nối lại và tự đồng bộ tin nhắn bỏ lỡ (chống trùng bằng `client_temp_id`) khi có mạng trở lại.
- Khi tin nhắn hết hạn `expires_at` (30 ngày trong MVP), tác vụ dọn dẹp định kỳ hàng ngày tự động xóa tin gốc, audio (P2), bản dịch và nội dung hội thoại trong lịch sử sửa/làm rõ/phản hồi liên quan, kể cả phản hồi chưa được duyệt. Chỉ giữ số liệu tổng hợp không chứa nội dung hoặc định danh cá nhân và thuật ngữ glossary đã duyệt. Ngữ cảnh hội thoại trên Redis có TTL 30 phút và nhật ký hệ thống không ghi nội dung tin nhắn thô hay API key.
- Khi triển khai Production bắt buộc bật HTTPS/WSS, cấu hình CORS theo domain Frontend và xác thực các lời gọi nội bộ giữa Backend và AI Service bằng header `X-Internal-Secret`.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-000**: Hệ thống MUST có tối thiểu 2 vai trò: **End User (`USER`)** và **Admin (`ADMIN`)** (Admin đầu tiên tạo qua seed data). User chỉ được truy cập, gửi tin, sửa bản dịch và đánh giá trong các phòng chat mà mình là thành viên (`403` nếu truy cập phòng khác).
- **FR-001**: Hệ thống MUST xác thực bằng **Email + Mật khẩu** (băm `bcrypt` cost ≥ 10, không trả `password_hash` trong API; phiên JWT 7 ngày; tài khoản `LOCKED` bị chặn ngay ở request/socket kế tiếp trong `< 5s`). Đăng xuất MUST vô hiệu hóa ngay phiên hiện tại (lưu vào Redis blacklist) và ngắt các kết nối chat thuộc phiên đó; mọi yêu cầu truy cập hoặc kết nối lại bằng thông tin xác thực của phiên đã đăng xuất MUST bị từ chối dù chưa hết hạn. Các phiên trên thiết bị khác MUST giữ nguyên. Google OAuth để dành cho giai đoạn sau MVP.
- **FR-002**: Mọi dữ liệu nhập đầu vào MUST được kiểm tra hợp lệ (tính theo Unicode code points sau khi trim khoảng trắng 2 đầu) và chống XSS (render văn bản thuần, cấm chèn HTML raw):
  - Email đúng định dạng chuẩn; mật khẩu tối thiểu 8 ký tự.
  - Nội dung tin nhắn văn bản và `new_text` sửa bản dịch: `1..5000` ký tự.
  - Nội dung `comment`, `suggested_text` phản hồi và `resolved_text` làm rõ: `1..1000` ký tự.
  - Chế độ hiển thị chat MUST là `ORIGINAL`, `TRANSLATED` hoặc `BOTH`.
  - Điểm đánh giá bản dịch MUST là số nguyên từ `1` đến `5`.
  - Giới hạn tần suất (Rate limit): `/auth/login` ≤ 10 lần/phút/IP; gửi tin nhắn ≤ 30 tin/phút/user; thử dịch lại ≤ 5 lần/phút/user.
- **FR-003**: Hệ thống MUST cho phép tạo phòng `DIRECT` (2 người) hoặc `GROUP` (`OWNER` quản lý thêm/xóa thành viên); thành viên mới vào nhóm chỉ được xem tin nhắn từ thời điểm `joined_at` trở đi. MVP không có tùy chọn cho phép thành viên mới xem lịch sử trước thời điểm tham gia.
- **FR-004**: Hệ thống MUST tự động nhận diện ngôn ngữ nguồn của tin nhắn và dịch realtime sang `preferred_lang` của từng người nhận khác ngôn ngữ trong phòng (bỏ qua dịch nếu cùng ngôn ngữ hoặc tin nhắn không chứa ngữ nghĩa ngôn ngữ `und`).
- **FR-005**: Giao diện chat MUST áp dụng thứ tự ưu tiên hiển thị: `Toggle trên từng tin nhắn > Tùy chọn riêng của phòng > Mặc định cá nhân`; hỗ trợ bàn phím cơ bản (`Enter` gửi tin, `Tab`/`Enter` thao tác Toggle) và phân biệt nguồn dịch bằng cả chữ lẫn màu (`LLM`, `CACHE`, `FALLBACK` ánh xạ từ `MT_FALLBACK`, `USER_EDIT`).
- **FR-006**: Hệ thống MUST ưu tiên tin nhắn văn bản ở P1; tính năng ghi âm & dịch Voice message xếp ở P2 (cuối Tuần 4: hỗ trợ `.webm`/`.ogg`/`.mp3`, tối đa 60 giây / 5MB, thông báo rõ nếu người dùng từ chối quyền Micro).
- **FR-007**: Hệ thống MUST hiển thị Clarification Chip khi tin nhắn tối nghĩa/đa nghĩa; người gửi hoặc thành viên phòng có thể chọn/nhập phương án làm rõ để cập nhật bản dịch.
- **FR-008**: Thành viên trong phòng MUST có thể sửa bản dịch (*last-write-wins* kèm lưu lịch sử `TranslationEdit`), chấm điểm (`1..5`, mỗi user 1 đánh giá/bản dịch) và gửi phản hồi (`Feedback` trạng thái `PENDING`). Bản sửa MUST được ưu tiên cho tin tiếp theo trong 30 phút kể từ lần sửa chỉ khi nội dung gốc giống nhau sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng. Khác nội dung, khác phòng, khác cặp ngôn ngữ hoặc hết 30 phút thì không áp dụng ưu tiên này. Sửa bản dịch không tự thay đổi glossary; thay đổi thuật ngữ dùng rộng hơn phải qua Admin duyệt.
- **FR-009**: Admin MUST có quyền xem, phân quyền (`USER`/`ADMIN`) và khóa/mở khóa tài khoản; hệ thống MUST chặn Admin tự khóa hoặc tự hạ quyền chính mình (và luôn giữ ít nhất 1 `ADMIN` đang `ACTIVE`).
- **FR-010**: Admin MUST có quyền CRUD Glossary và duyệt phản hồi (`APPROVED`/`REJECTED`) trong 1 DB transaction; phản hồi không còn ở `PENDING` bị từ chối khi duyệt lại (`409`).
- **FR-011**: Admin MUST có quyền xem Dashboard chất lượng dịch & chi phí token theo bộ lọc `7 ngày` / `30 ngày` / `Tất cả` (hiển thị `0` hoặc `N/A` khi chưa có dữ liệu).
- **FR-012**: Admin MUST có giao diện cơ bản ở Phase P3 để bật/tắt ngôn ngữ hỗ trợ (ngôn ngữ bị tắt tự fallback về `en` cho lượt dịch mới) và chỉnh 4 tham số AI Agent trong miền hợp lệ: `llm_model` (mặc định `gpt-4o-mini`), `context_size` (mặc định `6`, miền `1..20`), `ambiguity_threshold` (mặc định `0.7`, miền `0.0..1.0`), `token_budget` (mặc định `50` USD, `> 0`).

- **FR-013**: Hệ thống MUST xóa tin gốc, audio, bản dịch và nội dung hội thoại trong lịch sử chỉnh sửa, làm rõ và phản hồi liên quan khi tin nhắn hết thời hạn lưu 30 ngày (`expires_at`). Sau thời hạn này, chỉ được giữ số liệu tổng hợp không chứa nội dung hoặc định danh cá nhân và thuật ngữ glossary đã được duyệt; không giữ nội dung hội thoại chỉ vì phản hồi vẫn đang chờ duyệt.

- **FR-014**: Ngân sách AI `token_budget` mặc định 50 USD tại FR-012 MUST được tính cho toàn bộ đợt demo, không tự đặt lại. Khi hết ngân sách, hệ thống MUST ngừng bắt đầu các lượt dịch phát sinh phí, bao gồm dịch dự phòng và thử dịch lại; MUST dùng bản dịch có sẵn hoặc hiển thị tin gốc kèm thông báo hết ngân sách.

### Key Entities *(include if feature involves data)*

- **User**: Người dùng (`USER`/`ADMIN`, `ACTIVE`/`LOCKED`), `preferred_lang`, `display_mode`.
- **Conversation & ConversationMember**: Phòng `DIRECT`/`GROUP`, vai trò `OWNER`/`MEMBER`, `display_mode_override`, `joined_at`.
- **Message**: Tin nhắn gốc (`TEXT`/`VOICE`), `source_lang`, `content_hash` (`SHA-256`), `thread_id`, `expires_at` (hết thời hạn lưu 30 ngày; phạm vi xóa dữ liệu liên quan theo FR-013).
- **Translation**: Bản dịch theo `target_lang`, `engine` (`LLM` | `MT_FALLBACK` | `CACHE` | `USER_EDIT`), `latency_ms`, `status` (`OK` | `FALLBACK` | `FAILED`).
- **Clarification, TranslationEdit, TranslationRating & Feedback**: Làm rõ câu tối nghĩa, lịch sử sửa bản dịch, đánh giá 1–5 sao và góp ý thuật ngữ.
- **GlossaryEntry & GlossaryTerm**: Thuật ngữ theo lĩnh vực (`AUTOMOTIVE`, `REAL_ESTATE`, `GENERAL`) và các biến thể đa ngữ.
- **Language, AgentSetting, UsageLog & EvaluationRun**: Danh sách ngôn ngữ, tham số AI Agent, log token/chi phí và kết quả đánh giá benchmark.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Người dùng mới hoàn tất đăng ký, thiết lập ngôn ngữ ưu tiên và gửi tin nhắn song ngữ đầu tiên trong dưới 2 phút.
- **SC-002**: Hệ thống chịu tải MVP tối thiểu **100 người dùng đồng thời** và **50 phòng chat**; bản dịch hiển thị tới người nhận với độ trễ **P95 < 2.0 giây** (đo trên ≥ 50 tin nhắn mẫu, tính cả lượt `MT_FALLBACK`), truyền tin WebSocket `< 200ms`, và câu lặp lấy từ Redis Cache `< 10ms` ở server (`< 50ms` trên UI).
- **SC-003**: 100% thao tác Toggle gốc/dịch trên tin nhắn phản hồi tức thì không cần tải lại trang.
- **SC-004**: 100% tình huống LLM chính lỗi hoặc vượt timeout (1.5s) đều kích hoạt `MT_FALLBACK` trong phạm vi ngân sách cho phép theo FR-014; nếu cả Fallback cũng lỗi, giữ nguyên tin gốc kèm nút **"Thử dịch lại"** để không treo phòng chat. Khi hết ngân sách, không bắt đầu lượt dịch có phí mới; dùng bản dịch có sẵn hoặc tin gốc kèm thông báo hết ngân sách.
- **SC-005**: Sau khi Admin duyệt thuật ngữ mới, các tin nhắn tiếp theo chứa thuật ngữ đó đạt tỷ lệ khớp thuật ngữ Glossary ≥ 90%. Đối với sửa bản dịch tại chỗ, các tin tiếp theo thỏa cả ba điều kiện cùng nội dung gốc sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng trong 30 phút kể từ lần sửa MUST ưu tiên bản sửa; ngoài phạm vi đó không áp dụng ưu tiên từ lần sửa này.
- **SC-006**: Admin xem được đầy đủ số liệu chi phí token, tỷ lệ Cache Hit, điểm đánh giá người dùng và kết quả đánh giá chất lượng trên Dashboard.

---

## Assumptions

- Trong phạm vi MVP 4 tuần, nhóm triển khai **đầy đủ cả Giao diện Chat Web cho End User lẫn Admin Portal** (theo Option A) để phục vụ kiểm thử và demo độc lập trọn vẹn.
- Về định hướng dài hạn sau MVP, khi End User chuyển sang sử dụng **Chrome Extension** (`003-chrome-extension`) trực tiếp trên Zalo/Messenger/Telegram Web, phần Web App này tiếp tục đóng vai trò là **Admin Portal** quản trị trung tâm cho toàn hệ thống.
- Cặp ngôn ngữ trọng tâm của MVP là Tiếng Việt (`vi`) và Tiếng Anh (`en`), thiết kế sẵn cấu trúc đa ngôn ngữ cho Tiếng Nhật (`ja`) và các ngôn ngữ khác.
- Lõi xử lý AI (nhận diện ngôn ngữ, dịch ngữ cảnh, tra cứu Glossary, tách luồng, theo dõi trạng thái, Whisper STT) do Feature `001-core-ai-engine` đảm nhiệm; Web App giao tiếp với lõi AI qua hợp đồng thống nhất.
- Rà soát sau phiên clarify 2026-11-19: Đã giải quyết 5 câu hỏi về lịch sử nhóm, đăng xuất, xóa dữ liệu, ngân sách và phạm vi bản sửa. Người dùng đã duyệt các thay đổi này ngày 2026-11-19. Các điểm Deferred bên dưới vẫn chưa được giải quyết; cần làm rõ trước khi cập nhật plan và đối chiếu contracts.
- Deferred — hết giới hạn 5 câu hỏi: [NEEDS CLARIFICATION: Khi Admin tắt chính ngôn ngữ dự phòng `en`, hệ thống từ chối thay đổi hay chọn ngôn ngữ khác?]
- Deferred — tiêu chí nghiệm thu: [NEEDS CLARIFICATION: Điều kiện đo độ trễ, ngưỡng “tức thì” của Toggle và tập/cách tính tỷ lệ khớp glossary được xác định thế nào?]
- Deferred — phạm vi voice: [NEEDS CLARIFICATION: Tiêu chí nghiệm thu voice P2, kết quả khi nhận dạng/dịch âm thanh thất bại và điều kiện hoàn thành P2 trong MVP là gì?]
- Deferred — đối chiếu constitution khi cập nhật plan: Cần giải quyết quan hệ giữa fallback bắt buộc và giới hạn ngân sách, cùng `context_size` mặc định 6/miền 1..20 so với cửa sổ 15 tin trong constitution; không tự sửa constitution trong phiên clarify này.
