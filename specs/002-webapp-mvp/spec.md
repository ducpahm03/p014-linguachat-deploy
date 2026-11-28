# Feature Specification: Web App MVP & Admin Portal (LinguaChat)

**Feature Branch**: `002-webapp-mvp`  
**Created**: 2026-11-19  
**Status**: Approved (2026-11-20)  
**Input**: Use Case Diagrams (`docs/images/EndUser_UC_diagram.png`, `docs/images/Admin_UC_diagram.png`) và định hướng MVP 4 tuần cho CHAT-03.

## Clarifications

### Session 2026-11-28

- Q: Dùng luồng Google Login nào? → A: Google Sign-In ID Token (`POST /auth/google`): Frontend lấy `id_token` từ Google Identity Services, Backend xác thực với `GOOGLE_CLIENT_ID` và cấp JWT 7 ngày của LinguaChat (tránh vướng cookie cross-domain giữa Vercel và Render).
- Q: Quy tắc tài khoản khi đăng nhập Google? → A: Người dùng mới chỉ tham gia qua Google Login (UI giữ đăng nhập Email + Mật khẩu cho Admin / tài khoản seed, ẩn form tự đăng ký bằng mật khẩu); người dùng Google lần đầu (`is_new_user = true`) **bắt buộc chọn ngôn ngữ ưu tiên (`preferred_lang`)** ngay trước khi vào phòng chat. Tài khoản `LOCKED` vẫn bị chặn `403 LOCKED`.
- Q: Nền tảng deploy Web? → A: Vercel (Frontend) + Render (Backend NestJS & Python AI Service) + Neon/Supabase (PostgreSQL `pgvector`) + Upstash (Redis).

### Session 2026-11-20

- Q: Voice có nằm trong MVP 4 tuần không? → A: Không. MVP 4 tuần chỉ làm text chat; ghi âm và Voice message nằm ngoài phạm vi MVP, không yêu cầu triển khai hoặc nghiệm thu trong đợt này.
- Q: AI nên được dùng bao nhiêu tin nhắn gần nhất làm ngữ cảnh cho mỗi lượt dịch? → A: Lưu tối đa 15 tin gần nhất; Admin chọn số tin đưa vào AI từ 1–15, mặc định 6. Nếu chưa đủ thì dùng số tin hiện có.
- Q: Khi tin nhắn hết thời hạn 30 ngày, bạn muốn chặn truy cập và xóa dữ liệu vào thời điểm nào? → A: Chặn truy cập ngay khi hết 30 ngày; hoàn tất xóa tin gốc và nội dung liên quan chậm nhất trong 24 giờ sau đó. Giữ ngoại lệ cho số liệu tổng hợp không chứa nội dung/định danh cá nhân và glossary đã duyệt.
- Q: Nếu dịch vụ dịch chính đang xử lý bị lỗi đúng lúc ngân sách đã hết, hệ thống nên tiếp tục dịch dự phòng theo cách nào? → A: Bắt buộc có dịch dự phòng không phát sinh phí dịch vụ theo lượt; vẫn thử dịch khi dịch vụ chính lỗi dù ngân sách đã hết. Nếu dự phòng cũng lỗi thì giữ tin gốc và báo lỗi.
- Q: Nhóm muốn tính tỷ lệ khớp glossary ≥ 90% theo từng lần xuất hiện của thuật ngữ hay theo cả câu dịch? → A: Tính số lần thuật ngữ được dịch đúng chia cho tổng số lần thuật ngữ cần dịch. Dùng bộ câu Việt–Anh và Anh–Việt thuộc ô tô, bất động sản và chung được nhóm duyệt trước khi đo, có bản dịch hoặc biến thể được chấp nhận cho từng thuật ngữ; câu không có thuật ngữ không tính vào mẫu.
- Q: Thao tác chuyển giữa bản gốc và bản dịch cần phản hồi trong bao lâu để được coi là “tức thì”? → A: Dưới 100ms từ lúc kích hoạt nút đến khi nội dung tương ứng xuất hiện, khi bản gốc và bản dịch đã có sẵn; áp dụng cho cả chuột và bàn phím.
- Q: Mục tiêu bản dịch hiển thị trong P95 dưới 2 giây sẽ được nghiệm thu trong môi trường nào? → A: Trên bản demo triển khai thực tế, dùng dịch vụ dịch thật; 100 người dùng đồng thời trong 50 phòng, ít nhất 50 tin cần dịch mới, tính cả dịch dự phòng. Đo từ lúc gửi đến khi bản dịch xuất hiện ở người nhận và ghi lại điều kiện mạng.
- Q: Nếu Admin muốn tắt tiếng Anh (`en`), vốn đang là ngôn ngữ dự phòng, hệ thống nên xử lý thế nào? → A: Không cho tắt `en`; tiếng Anh luôn bật trong MVP và hệ thống giải thích đây là ngôn ngữ dự phòng bắt buộc.

### Session 2026-11-19

- Q: Khi một thành viên sửa bản dịch, bản sửa được ưu tiên cho những tin nhắn tiếp theo nào trong 30 phút? → A: Chỉ các tin có cùng nội dung gốc sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng; không áp dụng cho câu khác chỉ vì có chung thuật ngữ. Thay đổi glossary dùng rộng hơn vẫn cần Admin duyệt.
- Q: Ngân sách AI mặc định 50 USD được tính trong khoảng thời gian nào và khi hết ngân sách thì hệ thống phải làm gì? → A: 50 USD cho toàn bộ đợt demo, không tự đặt lại; hết ngân sách thì ngừng các lượt dịch phát sinh phí, vẫn dùng bản dịch có sẵn hoặc hiển thị tin gốc kèm thông báo.
- Q: Thành viên mới vào nhóm được xem những tin nhắn nào? → A: Chỉ xem tin nhắn từ thời điểm tham gia nhóm trở đi; không có tùy chọn cho xem lịch sử trước đó trong MVP.
- Q: Khi người dùng đăng xuất, phiên đăng nhập hiện tại phải mất quyền truy cập như thế nào? → A: Vô hiệu hóa ngay phiên hiện tại, kể cả kết nối chat; các phiên trên thiết bị khác giữ nguyên.
- Q1 (Xác thực MVP): Chỉ Email + Mật khẩu (Google OAuth để sau MVP).
- Q2 cũ (Voice): Thay thế bởi quyết định 2026-11-20 — Voice nằm ngoài phạm vi MVP 4 tuần.
- Q3 (Cấu hình động Admin): Giao diện cơ bản ở Phase P3; giai đoạn đầu dùng cấu hình mặc định.
- Q4 (Định hướng dài hạn): MVP 4 tuần làm đầy đủ Web App (Chat UI + Admin Portal); về sau Web App tiếp tục đóng vai trò Admin Portal cho Chrome Extension.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Đăng ký, Đăng nhập & Thiết lập Ngôn ngữ Cá nhân (Priority: P1)

Người dùng doanh nghiệp (End User và Admin) tự đăng ký tài khoản hoặc đăng nhập bằng Email và Mật khẩu (phiên đăng nhập có thời hạn 7 ngày), thiết lập ngôn ngữ ưu tiên và chế độ hiển thị tin nhắn (`ORIGINAL`, `TRANSLATED`, `BOTH`) để hội thoại tự động hiển thị theo tùy chọn cá nhân.

**Why this priority**: Là cổng định danh bắt buộc của hệ thống đa vai trò; không có thông tin người dùng và ngôn ngữ ưu tiên thì hệ thống không biết cần dịch sang ngôn ngữ nào cho từng người nhận.

**Independent Test**: Tạo 2 tài khoản (1 tài khoản chọn `vi`, 1 tài khoản chọn `en`), đăng nhập, đổi chế độ hiển thị, thử đăng nhập sai mật khẩu / tài khoản bị khóa, và đăng xuất.

**Acceptance Scenarios**:

1. **Given** người dùng chưa có tài khoản tại màn hình đăng ký, **When** nhập email hợp lệ, tên hiển thị, mật khẩu ≥ 8 ký tự và chọn ngôn ngữ ưu tiên `vi`, **Then** tài khoản được tạo với vai trò `USER`, trạng thái `ACTIVE`, và chuyển vào màn hình chính.
2. **Given** email `alice@company.com` đã tồn tại, **When** người dùng đăng ký lại với cùng email đó, **Then** hệ thống từ chối và báo email đã được sử dụng.
3. **Given** tài khoản đang ở trạng thái `LOCKED`, **When** người dùng đăng nhập hoặc tiếp tục thao tác với phiên cũ, **Then** hệ thống từ chối truy cập ngay ở lần gọi kế tiếp (`< 5s`) và thông báo tài khoản đã bị khóa.
4. **Given** người dùng đã đăng nhập, **When** đổi ngôn ngữ ưu tiên sang `en` hoặc đổi chế độ hiển thị sang `BOTH`, **Then** hệ thống lưu cấu hình mới và áp dụng ngay cho khung chat theo thứ tự ưu tiên: `Chuyển đổi trên từng tin nhắn > Tùy chọn riêng của phòng > Mặc định cá nhân`.
5. **Given** người dùng có phiên đang hoạt động trên hai thiết bị, **When** đăng xuất trên một thiết bị, **Then** phiên trên thiết bị đó bị vô hiệu hóa ngay, kết nối chat thuộc phiên bị ngắt và giao diện chuyển về màn hình đăng nhập; các phiên trên thiết bị khác vẫn hoạt động.
6. **Given** phiên đã đăng xuất dù chưa hết hạn 7 ngày, **When** thông tin xác thực cũ được dùng lại để truy cập hoặc kết nối chat, **Then** hệ thống từ chối truy cập và yêu cầu đăng nhập lại.
7. **Given** người dùng nhập sai mật khẩu quá 10 lần trong 1 phút từ cùng một địa chỉ, **When** thử đăng nhập tiếp, **Then** hệ thống tạm chặn yêu cầu và thông báo thử lại sau.

---

### User Story 2 - Nhắn tin 1-1 & Nhóm Realtime với Dịch Song Ngữ & Toggle Gốc/Dịch (Priority: P1)

Người dùng tạo cuộc trò chuyện 1-1 (`DIRECT`) hoặc nhóm chat (`GROUP`) nhiều thành viên; khi một người gửi tin nhắn văn bản, mỗi thành viên khác ngôn ngữ trong phòng nhìn thấy ngay bản dịch sang ngôn ngữ ưu tiên của họ theo thời gian thực, kèm nhãn nguồn dịch (`AI`, `CACHE`, `FALLBACK`, `USER_EDIT`) và nút chuyển đổi (Toggle) xem bản gốc hoặc bản dịch.

**Why this priority**: Đây là lõi giá trị của MVP giải quyết rào cản ngôn ngữ theo thời gian thực trong nhóm chat doanh nghiệp.

**Independent Test**: Mở 2 trình duyệt đăng nhập tài khoản Tiếng Việt và tài khoản Tiếng Anh, tạo phòng chat chung, gửi tin nhắn mới, tin nhắn lặp lại, tin nhắn chỉ chứa emoji, mô phỏng dịch vụ chính lỗi, và kiểm tra thao tác Toggle.

**Acceptance Scenarios**:

1. **Given** phòng chat có thành viên A (`vi`) và thành viên B (`en`), **When** A gửi tin nhắn Tiếng Việt hợp lệ, **Then** A thấy nguyên văn tin nhắn của mình, còn B nhận được bản dịch Tiếng Anh theo thời gian thực với độ trễ P95 < 2.0 giây.
2. **Given** phòng chat nhóm có A (`vi`), B (`en`) và C (`vi`), **When** A gửi tin nhắn Tiếng Việt, **Then** C nhận trực tiếp nội dung gốc (không dịch thừa), còn B nhận bản dịch Tiếng Anh.
3. **Given** người dùng không phải thành viên của phòng chat X, **When** cố xem lịch sử hoặc gửi tin nhắn vào phòng X, **Then** hệ thống từ chối truy cập.
4. **Given** phòng nhóm `GROUP` đã có lịch sử tin nhắn, **When** trưởng nhóm (`OWNER`) thêm thành viên D vào nhóm, **Then** D chỉ xem được tin nhắn từ thời điểm tham gia trở đi, không được xem tin nhắn trước thời điểm đó, và tham gia chat bình thường.
5. **Given** người dùng B đang xem một tin nhắn có cả bản gốc và bản dịch đã có sẵn, **When** B bấm nút Toggle hoặc dùng phím Enter/Space trên nút đó, **Then** nội dung tương ứng xuất hiện trong dưới 100ms tính từ lúc kích hoạt nút, không tải lại trang.
6. **Given** câu `"OK cảm ơn anh"` đã được dịch trước đó cho cặp `vi → en` và không có bản sửa được ưu tiên theo FR-008, **When** câu này được gửi lại, **Then** bản dịch trả về từ bộ nhớ đệm (`< 50ms` trên giao diện) kèm nhãn chữ và màu `CACHE`.
7. **Given** người dùng gửi tin nhắn rỗng, chỉ có khoảng trắng, dài quá 5.000 ký tự Unicode, hoặc gửi quá 30 tin/phút, **When** bấm gửi, **Then** hệ thống chặn gửi và báo lỗi rõ ràng.
8. **Given** người dùng gửi tin nhắn chỉ chứa số hoặc biểu tượng cảm xúc (ví dụ `"12345 👍"`), **When** hệ thống nhận tin, **Then** hệ thống giữ nguyên nội dung gốc mà không gọi dịch vụ dịch.
9. **Given** dịch vụ dịch chính lỗi hoặc quá thời gian chờ 1.5 giây (kể cả khi ngân sách đã hết), **When** hệ thống chuyển sang dịch vụ dự phòng không phát sinh phí theo lượt, **Then** người nhận thấy bản dịch kèm nhãn `FALLBACK`; **When** cả dịch vụ dự phòng cũng lỗi, **Then** hiển thị nguyên văn tin gốc kèm thông báo lỗi dịch và nút **"Thử dịch lại"**.
10. **Given** tin nhắn có bản dịch, lịch sử sửa, nội dung làm rõ và phản hồi liên quan, **When** tin nhắn đạt thời điểm hết hạn 30 ngày, **Then** hệ thống chặn ngay truy cập tin gốc và nội dung hội thoại liên quan; việc xóa toàn bộ nội dung này hoàn tất chậm nhất 24 giờ sau thời điểm hết hạn. Chỉ số liệu tổng hợp ẩn danh và thuật ngữ glossary đã duyệt được giữ lại.

---

### User Story 3 - Human-in-the-Loop: Sửa Bản Dịch, Phản Hồi, Đánh Giá & Làm Rõ Câu Tối Nghĩa (Priority: P2)

Khi bản dịch tự động chưa chuẩn thuật ngữ ngành hoặc khi hệ thống phát hiện câu gốc tối nghĩa/đa nghĩa và đính kèm gợi ý làm rõ, người gửi hoặc thành viên trong phòng có thể chọn phương án làm rõ; thành viên trong phòng có thể sửa trực tiếp bản dịch, gửi phản hồi thuật ngữ và đánh giá sao (1–5) cho bản dịch.

**Why this priority**: Ràng buộc cốt lõi của bài toán CHAT-03 giúp chuẩn hóa thuật ngữ chuyên ngành (ô tô, bất động sản) và thu thập dữ liệu học liên tục từ người dùng.

**Independent Test**: Gửi câu tối nghĩa để kiểm tra gợi ý làm rõ; sửa trực tiếp một bản dịch, chấm điểm 4/5 sao, và gửi 1 phản hồi đề xuất thuật ngữ mới.

**Acceptance Scenarios**:

1. **Given** một tin nhắn được hệ thống gắn gợi ý làm rõ với danh sách các cách hiểu, **When** người gửi hoặc thành viên trong phòng chọn một phương án hoặc nhập câu trả lời làm rõ (`1..1000` ký tự), **Then** trạng thái làm rõ chuyển sang đã giải quyết và bản dịch của tin nhắn được cập nhật lại chính xác.
2. **Given** thành viên trong phòng thấy bản dịch sai thuật ngữ, **When** bấm "Sửa bản dịch" và nhập nội dung mới (`1..5000` ký tự), **Then** bản dịch cập nhật ngay theo quy tắc ưu tiên bản sửa sau cùng (gắn nhãn `USER_EDIT`), lưu lịch sử chỉnh sửa; trong 30 phút kể từ lần sửa, bản sửa được ưu tiên cho tin tiếp theo chỉ khi cùng nội dung gốc sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng.
3. **Given** thành viên trong phòng xem một bản dịch, **When** chấm điểm số nguyên từ 1 đến 5, **Then** điểm đánh giá được lưu lại (mỗi người dùng 1 đánh giá/bản dịch, có thể cập nhật điểm).
4. **Given** thành viên trong phòng gửi phản hồi báo lỗi thuật ngữ (nội dung `1..1000` ký tự, kèm từ đề xuất), **When** gửi thành công, **Then** phản hồi được tạo ở trạng thái chờ duyệt (`PENDING`) để Admin xét duyệt.
5. **Given** có một bản sửa trước đó, **When** tin mới khác nội dung gốc sau khi bỏ khoảng trắng hai đầu, khác phòng, khác cặp ngôn ngữ hoặc thời hạn 30 phút đã hết, **Then** lần sửa đó không được dùng làm ưu tiên cho tin mới và không tự thay đổi glossary.

---

### User Story 4 - Quản Trị Glossary & Duyệt Phản Hồi (Admin) (Priority: P2)

Admin quản lý từ điển thuật ngữ chuyên ngành (xem, thêm, sửa, xóa mục Glossary theo lĩnh vực và ngôn ngữ) và xét duyệt danh sách phản hồi từ người dùng một cách đồng bộ để chuyển các góp ý đúng thành thuật ngữ chính thức.

**Why this priority**: Đảm bảo tính nhất quán thuật ngữ toàn doanh nghiệp và là công cụ quản trị trung tâm dùng lâu dài cho cả Web App lẫn Chrome Extension sau này.

**Independent Test**: Đăng nhập tài khoản Admin, thêm/sửa/xóa 1 thuật ngữ trong Glossary, sau đó duyệt (Chấp thuận/Từ chối) 1 phản hồi của người dùng ở trạng thái chờ duyệt.

**Acceptance Scenarios**:

1. **Given** Admin đang ở màn hình Glossary, **When** thêm mới thuật ngữ kèm lĩnh vực (`AUTOMOTIVE` / `REAL_ESTATE` / `GENERAL`), định nghĩa và cặp từ các ngôn ngữ, **Then** thuật ngữ được lưu với trạng thái hoạt động và có hiệu lực ngay cho lượt dịch tiếp theo.
2. **Given** có phản hồi người dùng ở trạng thái chờ duyệt (`PENDING`), **When** Admin chọn "Chấp thuận", **Then** việc duyệt phản hồi và tạo/liên kết Glossary phải cùng thành công hoặc cùng hủy bỏ nếu có lỗi (giữ nguyên trạng thái chờ duyệt); **When** một Admin khác bấm duyệt lại phản hồi đã xử lý, **Then** hệ thống từ chối do xung đột trạng thái.
3. **Given** tài khoản có vai trò `USER` (không phải `ADMIN`), **When** cố truy cập vào màn hình hoặc chức năng quản trị Glossary / duyệt phản hồi, **Then** hệ thống từ chối truy cập.

---

### User Story 5 - Quản Trị Tài Khoản, Cấu Hình Hệ Thống & Bảng Đo Chất Lượng / Chi Phí (Admin) (Priority: P3)

Admin xem danh sách tài khoản (phân quyền `USER`/`ADMIN`, khóa/mở khóa tài khoản), theo dõi bảng đo chất lượng dịch & thống kê chi phí sử dụng AI, và cấu hình cơ bản danh sách ngôn ngữ hỗ trợ cùng các tham số hoạt động của tác nhân dịch.

**Why this priority**: Hoàn thiện đầy đủ mọi Use Case quản trị vận hành doanh nghiệp trong `Admin_UC_diagram.png`, triển khai ở Phase P3 sau khi luồng Chat và Glossary đã chạy ổn.

**Independent Test**: Đăng nhập Admin, khóa 1 tài khoản `USER`, thử tự khóa chính mình (bị chặn), xem thống kê chi phí theo bộ lọc thời gian, thử tắt `en` (bị chặn), tắt ngôn ngữ khác, và cập nhật tham số tác nhân dịch.

**Acceptance Scenarios**:

1. **Given** Admin đang ở trang quản lý tài khoản, **When** Admin khóa tài khoản của một `USER` hoặc nâng quyền lên `ADMIN`, **Then** thay đổi có hiệu lực ở mọi yêu cầu kế tiếp (`< 5s`); **When** Admin cố tự khóa (`LOCKED`) hoặc tự hạ quyền (`USER`) chính mình (hoặc Admin hoạt động cuối cùng), **Then** hệ thống từ chối và báo lỗi rõ ràng.
2. **Given** Admin mở Dashboard chất lượng & chi phí (lọc theo `7 ngày` / `30 ngày` / `Tất cả`), **When** có dữ liệu, **Then** hiển thị tổng tin nhắn, tỷ lệ dùng bộ nhớ đệm (`%`), độ trễ P95, điểm đánh giá trung bình, điểm BLEU và tổng chi phí (`USD`); **When** chưa có dữ liệu, **Then** hiển thị `0` hoặc `N/A`.
3. **Given** Admin ở màn hình cấu hình dịch thuật & tác nhân dịch, **When** tắt một ngôn ngữ khác `en` đang có người dùng sử dụng, **Then** người dùng vẫn xem được tin cũ nhưng ngôn ngữ chọn mới/dịch tiếp theo tự chuyển về `en` kèm thông báo; **When** cập nhật tham số trong miền hợp lệ (số tin ngữ cảnh `1..15`), **Then** cấu hình mới được lưu và áp dụng ngay.
4. **Given** tổng chi phí dịch của đợt demo đã đạt ngân sách 50 USD, **When** có yêu cầu dịch mới hoặc thử dịch lại, **Then** hệ thống không bắt đầu lượt dịch phát sinh phí, dùng bản dịch có sẵn hoặc hiển thị tin gốc kèm thông báo hết ngân sách; ngân sách không tự đặt lại khi sang ngày hoặc tháng mới.
5. **Given** tiếng Anh (`en`) đang bật làm ngôn ngữ dự phòng, **When** Admin yêu cầu tắt `en`, **Then** hệ thống từ chối, giữ `en` ở trạng thái bật và thông báo đây là ngôn ngữ dự phòng bắt buộc trong MVP.

---

### Edge Cases

- Khi dịch vụ dịch chính lỗi hoặc vượt thời gian chờ (1.5s), hệ thống MUST chuyển ngay sang dịch dự phòng không phát sinh phí dịch vụ theo lượt, kể cả khi ngân sách đã hết (hiển thị nhãn `FALLBACK`). Nếu cả dịch vụ dự phòng cũng lỗi, giữ nguyên tin gốc, lưu trạng thái lỗi và hiển thị nút **"Thử dịch lại"**. Thử lại không được phát sinh phí dịch vụ khi ngân sách đã hết.
- Khi ngân sách cho toàn bộ đợt demo đã hết, không bắt đầu lượt dịch mới phát sinh phí; dùng bản dịch có sẵn hoặc giữ tin gốc kèm thông báo hết ngân sách.
- Tin nhắn chỉ chứa số, emoji, ký tự đặc biệt hoặc không nhận diện được ngôn ngữ được giữ nguyên nội dung gốc, không gọi dịch vụ dịch thừa.
- Tin nhắn rỗng, chỉ chứa khoảng trắng hoặc vượt 5.000 ký tự Unicode; nội dung sửa bản dịch rỗng hoặc vượt 5.000 ký tự; nội dung phản hồi/làm rõ rỗng hoặc vượt 1.000 ký tự đều bị từ chối kèm thông báo lỗi cụ thể.
- Điểm đánh giá ngoài khoảng số nguyên `1..5` bị từ chối.
- Tài khoản bị khóa khi đang giữ kết nối chat bị ngắt kết nối và chặn ngay ở thao tác kế tiếp (`< 5s`).
- Khi mất kết nối mạng tạm thời, giao diện báo trạng thái đang kết nối lại và tự đồng bộ tin nhắn bỏ lỡ (chống trùng tin vừa gửi) khi có mạng trở lại.
- Khi tin nhắn hết hạn 30 ngày, hệ thống chặn truy cập ngay tin gốc, bản dịch và nội dung hội thoại trong lịch sử sửa/làm rõ/phản hồi liên quan, kể cả phản hồi chưa được duyệt. Tác vụ dọn dữ liệu hàng ngày MUST hoàn tất xóa chậm nhất trong 24 giờ sau thời điểm hết hạn; sau hạn xóa, chỉ giữ số liệu tổng hợp ẩn danh và thuật ngữ glossary đã duyệt. Dữ liệu ngữ cảnh ngắn hạn tự động hết hạn sau 30 phút và nhật ký hệ thống không ghi nội dung tin nhắn thô hay thông tin bí mật.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-000**: Hệ thống MUST có tối thiểu 2 vai trò: **End User (`USER`)** và **Admin (`ADMIN`)** (tài khoản Admin đầu tiên được tạo sẵn khi khởi tạo hệ thống). User chỉ được truy cập, gửi tin, sửa bản dịch và đánh giá trong các phòng chat mà mình là thành viên.
- **FR-001**: Hệ thống MUST xác thực bằng **Email + Mật khẩu** (cho Admin/tài khoản sẵn có; mật khẩu lưu dưới dạng mã hóa một chiều an toàn, không bao giờ lộ ra ngoài; phiên đăng nhập 7 ngày; tài khoản `LOCKED` bị chặn ngay ở thao tác kế tiếp trong `< 5s`). Đăng xuất MUST vô hiệu hóa ngay phiên hiện tại và ngắt các kết nối chat thuộc phiên đó; các phiên trên thiết bị khác MUST giữ nguyên.
- **FR-001b**: Hệ thống MUST hỗ trợ **Đăng nhập qua Google (Google Sign-In ID Token)** làm cổng vào chính cho người dùng mới (`POST /auth/google`): Backend xác thực chữ ký `id_token` và `email_verified = true` qua Google với `GOOGLE_CLIENT_ID`, tạo/liên kết tài khoản (`google_id`, `password_hash` có thể rỗng) và cấp JWT 7 ngày như phiên thường; nếu tài khoản mới được tạo (`is_new_user = true`), giao diện MUST hiển thị màn hình bắt buộc chọn ngôn ngữ ưu tiên (`preferred_lang`) và lưu qua `PATCH /users/me/preferences` trước khi vào phòng chat. Tài khoản `LOCKED` bị từ chối `403 LOCKED`.
- **FR-001a**: Hệ thống MUST hỗ trợ quy trình **Quên mật khẩu**: người dùng gửi email để nhận mã OTP 6 chữ số (hiệu lực 10 phút, giới hạn ≤ 5 lần yêu cầu/phút và tối đa 5 lần nhập sai OTP), sau đó nhập email + OTP + mật khẩu mới (≥ 8 ký tự) để đặt lại mật khẩu; yêu cầu gửi OTP luôn trả thông báo chung để tránh lộ email có tồn tại hay không.
- **FR-002**: Mọi dữ liệu nhập đầu vào MUST được kiểm tra hợp lệ (tính theo số ký tự Unicode sau khi bỏ khoảng trắng hai đầu) và hiển thị dưới dạng văn bản thuần an toàn:
  - Email đúng định dạng chuẩn; mật khẩu tối thiểu 8 ký tự.
  - Nội dung tin nhắn văn bản và nội dung sửa bản dịch: `1..5000` ký tự.
  - Nội dung góp ý, từ đề xuất và câu trả lời làm rõ: `1..1000` ký tự.
  - Chế độ hiển thị chat MUST là `ORIGINAL`, `TRANSLATED` hoặc `BOTH`.
  - Điểm đánh giá bản dịch MUST là số nguyên từ `1` đến `5`.
  - Giới hạn tần suất thao tác: đăng nhập ≤ 10 lần/phút; gửi tin nhắn ≤ 30 tin/phút; thử dịch lại ≤ 5 lần/phút.
- **FR-003**: Hệ thống MUST cho phép tạo phòng `DIRECT` (2 người) hoặc `GROUP` (trưởng nhóm `OWNER` quản lý thêm/xóa thành viên); thành viên mới vào nhóm chỉ được xem tin nhắn từ thời điểm tham gia trở đi.
- **FR-004**: Hệ thống MUST tự động nhận diện ngôn ngữ nguồn của tin nhắn và dịch thời gian thực sang ngôn ngữ ưu tiên của từng người nhận khác ngôn ngữ trong phòng (bỏ qua dịch nếu cùng ngôn ngữ hoặc tin nhắn không chứa ngữ nghĩa ngôn ngữ).
- **FR-005**: Giao diện chat MUST áp dụng thứ tự ưu tiên hiển thị: `Chuyển đổi trên từng tin nhắn > Tùy chọn riêng của phòng > Mặc định cá nhân`; hỗ trợ bàn phím cơ bản (`Enter` gửi tin, `Tab` để đến nút Toggle, `Enter`/`Space` kích hoạt Toggle) và phân biệt nguồn dịch bằng cả chữ lẫn màu (`AI`, `CACHE`, `FALLBACK`, `USER_EDIT`). Khi bản gốc và bản dịch đã có sẵn, nội dung tương ứng MUST xuất hiện trong dưới 100ms từ lúc kích hoạt Toggle bằng chuột hoặc bàn phím, không tải lại trang.
- **FR-006**: Phạm vi MVP 4 tuần chỉ gồm tin nhắn văn bản. Ghi âm và Voice message nằm ngoài phạm vi MVP; không yêu cầu triển khai hoặc nghiệm thu trong đợt này.
- **FR-007**: Hệ thống MUST hiển thị gợi ý làm rõ khi tin nhắn tối nghĩa/đa nghĩa; người gửi hoặc thành viên phòng có thể chọn/nhập phương án làm rõ để cập nhật bản dịch.
- **FR-008**: Thành viên trong phòng MUST có thể sửa bản dịch (ưu tiên bản sửa sau cùng kèm lưu lịch sử chỉnh sửa), chấm điểm (`1..5`, mỗi user 1 đánh giá/bản dịch) và gửi phản hồi (`PENDING`). Bản sửa MUST được ưu tiên cho tin tiếp theo trong 30 phút kể từ lần sửa chỉ khi nội dung gốc giống nhau sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng. Sửa bản dịch không tự thay đổi glossary; thay đổi thuật ngữ dùng rộng hơn phải qua Admin duyệt.
- **FR-009**: Admin MUST có quyền xem, phân quyền (`USER`/`ADMIN`) và khóa/mở khóa tài khoản; hệ thống MUST chặn Admin tự khóa hoặc tự hạ quyền chính mình (và luôn giữ ít nhất 1 `ADMIN` đang `ACTIVE`).
- **FR-010**: Admin MUST có quyền thêm/xem/sửa/xóa Glossary và duyệt phản hồi (`APPROVED`/`REJECTED`) theo cơ chế đồng bộ (cùng thành công hoặc cùng hủy bỏ); phản hồi đã xử lý bị từ chối khi duyệt lại.
- **FR-011**: Admin MUST có quyền xem Dashboard chất lượng dịch & chi phí theo bộ lọc `7 ngày` / `30 ngày` / `Tất cả` (hiển thị `0` hoặc `N/A` khi chưa có dữ liệu).
- **FR-012**: Admin MUST có giao diện cơ bản ở Phase P3 để bật/tắt ngôn ngữ hỗ trợ (ngôn ngữ bị tắt tự chuyển về `en` cho lượt dịch mới) và chỉnh 4 tham số tác nhân dịch trong miền hợp lệ: mô hình dịch (mặc định `gpt-4o-mini`), số tin ngữ cảnh (mặc định `6`, miền `1..15`), ngưỡng nhận diện tối nghĩa (mặc định `0.7`, miền `0.0..1.0`), và ngân sách chi phí (mặc định `50` USD, `> 0`). Tiếng Anh (`en`) MUST luôn bật trong MVP; mọi yêu cầu tắt `en` bị từ chối.
- **FR-013**: Khi tin nhắn hết thời hạn lưu 30 ngày (`expires_at`), hệ thống MUST chặn ngay mọi truy cập tới tin gốc, bản dịch và nội dung hội thoại trong lịch sử chỉnh sửa, làm rõ và phản hồi liên quan. Việc xóa toàn bộ nội dung này MUST hoàn tất chậm nhất tại mốc `expires_at + 24 giờ` (tính từ thời điểm hết hạn 30 ngày, không tính từ lúc tác vụ dọn dẹp bắt đầu); sau hạn xóa, chỉ được giữ số liệu tổng hợp ẩn danh và thuật ngữ glossary đã được duyệt.
- **FR-014**: Ngân sách mặc định 50 USD tại FR-012 MUST được tính cho toàn bộ đợt demo, không tự đặt lại. Khi hết ngân sách, hệ thống MUST ngừng bắt đầu các lượt dịch phát sinh phí dịch vụ theo lượt; riêng dịch vụ dịch chính đã gọi nhưng lỗi hoặc vượt timeout 1.5s MUST luôn chuyển sang dịch dự phòng không phát sinh phí dịch vụ theo lượt. Nếu dịch dự phòng cũng lỗi thì giữ tin gốc và báo lỗi theo SC-004.

### Key Entities *(include if feature involves data)*

- **User**: Người dùng (`USER`/`ADMIN`, `ACTIVE`/`LOCKED`), ngôn ngữ ưu tiên, chế độ hiển thị.
- **Conversation & ConversationMember**: Phòng `DIRECT`/`GROUP`, vai trò trong phòng (`OWNER`/`MEMBER`), tùy chọn hiển thị theo phòng, thời điểm tham gia.
- **Message**: Tin nhắn gốc dạng `TEXT` trong phạm vi MVP, ngôn ngữ nguồn, mã băm nội dung, liên kết luồng hội thoại, thời hạn lưu 30 ngày.
- **Translation**: Bản dịch theo từng ngôn ngữ đích, nguồn dịch (`AI` | `FALLBACK` | `CACHE` | `USER_EDIT`), độ trễ và trạng thái (`OK` | `FALLBACK` | `FAILED`).
- **Clarification, TranslationEdit, TranslationRating & Feedback**: Yêu cầu làm rõ câu tối nghĩa, lịch sử sửa bản dịch, đánh giá 1–5 sao và góp ý thuật ngữ.
- **GlossaryEntry & GlossaryTerm**: Thuật ngữ theo lĩnh vực (`AUTOMOTIVE`, `REAL_ESTATE`, `GENERAL`) và các biến thể đa ngữ.
- **Language, AgentSetting, UsageLog & EvaluationRun**: Danh sách ngôn ngữ, tham số tác nhân dịch, nhật ký chi phí sử dụng và kết quả đánh giá chất lượng.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Người dùng mới hoàn tất đăng ký, thiết lập ngôn ngữ ưu tiên và gửi tin nhắn song ngữ đầu tiên trong dưới 2 phút.
- **SC-002**: Hệ thống chịu tải MVP tối thiểu **100 người dùng đồng thời** và **50 phòng chat**. Mục tiêu bản dịch văn bản hiển thị tới người nhận **P95 < 2.0 giây** MUST được nghiệm thu trên bản demo triển khai thực tế với dịch vụ dịch thật, ở tải 100 người dùng đồng thời trong 50 phòng, trên ít nhất 50 tin cần dịch mới, tính cả lượt dịch dự phòng. Độ trễ được đo từ lúc người gửi gửi tin đến khi bản dịch xuất hiện ở người nhận; báo cáo MUST ghi lại điều kiện mạng. Các mục tiêu thành phần: truyền tin thời gian thực `< 200ms`, câu lặp lấy từ bộ nhớ đệm `< 50ms` trên giao diện (`< 10ms` ở máy chủ), tỷ lệ dùng bộ nhớ đệm (Cache Hit) **> 60%** trên tập hội thoại có câu lặp, và chi phí trung bình **< \$0.005 / tin nhắn**.
- **SC-003**: Khi bản gốc và bản dịch đã có sẵn, 100% thao tác Toggle bằng chuột hoặc bàn phím MUST có thời gian từ lúc kích hoạt nút đến khi nội dung tương ứng xuất hiện dưới 100ms, không tải lại trang.
- **SC-004**: 100% tình huống dịch vụ dịch chính lỗi hoặc vượt timeout (1.5s) MUST kích hoạt dịch dự phòng không phát sinh phí theo lượt, kể cả khi ngân sách đã hết. Nếu cả dịch dự phòng cũng lỗi, giữ nguyên tin gốc kèm thông báo lỗi và nút **"Thử dịch lại"** để không treo phòng chat. Không bắt đầu lượt dịch có phí mới khi hết ngân sách.
- **SC-005**: Sau khi Admin duyệt thuật ngữ mới, tỷ lệ khớp Glossary MUST đạt ≥ 90%, tính bằng `(số lần thuật ngữ được dịch đúng / tổng số lần thuật ngữ cần dịch) × 100%` trên bộ câu đánh giá Việt–Anh và Anh–Việt (ô tô, bất động sản, chung) được nhóm duyệt trước khi đo. Đối với sửa bản dịch tại chỗ, các tin tiếp theo thỏa cả ba điều kiện cùng nội dung gốc sau khi bỏ khoảng trắng hai đầu, cùng cặp ngôn ngữ nguồn/đích và cùng phòng trong 30 phút kể từ lần sửa MUST ưu tiên bản sửa.
- **SC-006**: Admin xem được đầy đủ số liệu chi phí, tỷ lệ dùng bộ nhớ đệm, điểm đánh giá người dùng và kết quả đánh giá chất lượng trên Dashboard; kết quả đánh giá chất lượng dịch hiển thị trên Dashboard đạt mục tiêu **BLEU ≥ 0.65** (kết quả benchmark do lõi AI thực hiện và ghi nhận cho đợt nghiệm thu MVP).

---

## Assumptions

- Trong phạm vi MVP 4 tuần, nhóm triển khai **đầy đủ cả Giao diện Chat Web cho End User lẫn Admin Portal** (theo Option A) để phục vụ kiểm thử và demo độc lập trọn vẹn.
- Về định hướng dài hạn sau MVP, khi End User chuyển sang sử dụng **Chrome Extension** (`003-chrome-extension`) trực tiếp trên Zalo/Messenger/Telegram Web, phần Web App này tiếp tục đóng vai trò là **Admin Portal** quản trị trung tâm cho toàn hệ thống.
- Cặp ngôn ngữ trọng tâm của MVP là Tiếng Việt (`vi`) và Tiếng Anh (`en`), thiết kế sẵn cấu trúc đa ngôn ngữ cho Tiếng Nhật (`ja`) và các ngôn ngữ khác.
- Lõi xử lý AI do Feature `001-core-ai-engine` đảm nhiệm; chi tiết kiến trúc, công nghệ (React, NestJS, PostgreSQL/`pgvector`, Redis, JWT, Socket.io, NLLB-200) được đặc tả trong `plan.md`, `data-model.md` và `contracts/`.
