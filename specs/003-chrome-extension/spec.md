# Feature Specification: LinguaChat Browser Extension — Dịch Chat Đa Nền Tảng & Đồng Bộ Tài Khoản Web

**Feature Branch**: `003-chrome-extension`

**Created**: 2026-12-02

**Status**: Clarified (2026-12-02)

## Clarifications

### Session 2026-12-02
- **Q1 (Đồng bộ phiên Web → Extension)**: Đăng nhập trên LinguaChat Web App xong → Web App hiển thị nút/banner xác nhận **"Kết nối với LinguaChat Extension"** để trao quyền đồng bộ phiên an toàn sang Extension (không tự động đẩy token khi chưa xác nhận).
- **Q2 (Lưu trữ hội thoại từ app chat ngoài)**: Xử lý **ephemeral hoàn toàn** — không lưu nội dung tin nhắn thô từ Telegram/Messenger/Zalo vào cơ sở dữ liệu LinguaChat; bản sửa HITL & cache ngữ cảnh chỉ lưu tạm 30 phút trong RAM (`hitl:` / `cache:` TTL 30m) và chỉ ghi thống kê chi phí/lượt sử dụng ẩn danh vào Admin Dashboard.
- **Q3 (Hợp nhất với `005-writing-copilot`)**: Gộp chung vào **1 Browser Extension duy nhất** (`extension/`) gồm cả **chiều ĐỌC** (dịch song song Telegram/Messenger/Zalo, Guest Google Translate miễn phí / VIP AI + Glossary + HITL) và **chiều VIẾT** (`✨ LC` / `Ctrl+Shift+G` chuốt câu, sửa ngữ pháp, tone từ `005-writing-copilot`), dùng chung Popup & luồng đăng nhập Web.

**Input**: User description: "Làm hệ thống chạy song song 2 phần: (1) Web App và (2) Browser Extension (Chrome/Edge) có đầy đủ chức năng dịch chat trực tiếp trên Telegram Web, Messenger, Zalo Web, v.v. như telegram-dual-translate; bấm đăng nhập từ Extension thì chuyển sang Web App để đăng nhập và đồng bộ phiên; nếu không đăng nhập (Guest) vẫn dùng được chế độ dịch miễn phí bằng Google Translate nhưng không dùng được các tính năng VIP như dịch bằng AI, Glossary chuyên ngành hay chỉnh sửa đồng bộ."

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Dịch Chat Song Song Miễn Phí Không Cần Đăng Nhập (Guest Mode) (Priority: P1)

Người dùng mở Telegram Web, Messenger hoặc Zalo Web sau khi cài Extension và muốn đọc hiểu ngay các tin nhắn tiếng nước ngoài bằng bản dịch hiển thị song song (cùng lúc thấy cả câu gốc và bản dịch) mà **chưa cần đăng nhập** tài khoản LinguaChat. Khi ở chế độ Khách (Guest), hệ thống chỉ sử dụng bộ dịch máy miễn phí cơ bản (Google Translate), đồng thời hiển thị rõ các tính năng cao cấp (Dịch AI ngữ cảnh, Từ điển Glossary, Sửa bản dịch đồng bộ, Trợ lý soạn câu) đang bị khóa kèm nút mời đăng nhập.

**Why this priority**: Giảm tối đa rào cản trải nghiệm ban đầu — người dùng có thể cài xong và dịch ngay cuộc trò chuyện trên Telegram/Messenger/Zalo trong vài giây mà không buộc tạo tài khoản trước.

**Independent Test**: Cài Extension ở trạng thái chưa đăng nhập, mở một đoạn hội thoại ngoại ngữ trên Telegram Web hoặc Messenger hoặc Zalo Web, bật công tắc dịch song song, xác nhận các tin nhắn trong khung nhìn được dịch hàng loạt bằng nguồn dịch miễn phí và hiển thị song song bên cạnh/bên dưới tin gốc; đồng thời thử bấm chọn chế độ dịch AI/VIP và xác nhận bị chặn kèm lời mời đăng nhập qua Web.

**Acceptance Scenarios**:

1. **Given** người dùng đã cài Extension ở trạng thái chưa đăng nhập (Guest), **When** mở Telegram Web, Messenger hoặc Zalo Web có tin nhắn ngôn ngữ khác với ngôn ngữ đích đã chọn, **Then** hệ thống tự động gom nhóm các tin nhắn đang hiển thị trong vùng nhìn và chèn bản dịch song song (hỗ trợ bố cục cạnh bên hoặc bên dưới tin gốc) bằng nguồn dịch máy miễn phí.
2. **Given** người dùng chưa đăng nhập và bấm chọn tính năng VIP (Dịch bằng AI ngữ cảnh, Áp dụng Glossary tổ chức, Sửa bản dịch đồng bộ HITL, hoặc Chuốt câu Writing Copilot), **When** kích hoạt tính năng đó, **Then** hệ thống không cho phép sử dụng, hiển thị thông báo **"Tính năng VIP — Cần đăng nhập tài khoản LinguaChat"** và cung cấp nút **"Đăng nhập qua Web"**.
3. **Given** một tin nhắn mới xuất hiện trong cuộc chat hoặc người dùng cuộn lên vùng tin nhắn cũ hơn, **When** tin nhắn đi vào khung nhìn màn hình, **Then** chỉ các tin nhắn chưa từng được dịch mới được gửi đi dịch, còn các tin nhắn đã dịch trước đó được đọc lại từ bộ nhớ đệm tức thời.
4. **Given** tin nhắn chỉ chứa số, emoji, nhãn dán hoặc đã trùng ngôn ngữ đích của người dùng, **When** hệ thống quét khung nhìn, **Then** hệ thống bỏ qua không gửi dịch và giữ nguyên giao diện gốc gọn gàng.

---

### User Story 2 - Đăng Nhập Chuyển Hướng Sang Web App & Đồng Bộ Phiên Tự Động (Priority: P1)

Người dùng đang dùng Extension muốn mở khóa các tính năng VIP hoặc sử dụng chung tài khoản LinguaChat sẵn có trên Web App. Khi bấm **"Đăng nhập"** trên Extension, trình duyệt mở sang trang đăng nhập của LinguaChat Web App (hỗ trợ cả Email/Mật khẩu lẫn Google Sign-In); sau khi đăng nhập thành công trên Web App, phiên làm việc và tùy chọn ngôn ngữ ưu tiên được đồng bộ ngược về Extension để kích hoạt ngay chế độ VIP.

**Why this priority**: Tránh việc người dùng phải nhập mật khẩu hoặc cấu hình lại tài khoản rời rạc trong khung nhỏ của Extension; đảm bảo trải nghiệm một tài khoản thống nhất (Single Sign-On) giữa Web App và Extension.

**Independent Test**: Bấm nút "Đăng nhập qua Web" từ Popup Extension khi chưa có phiên; hoàn tất đăng nhập (Email/Mật khẩu hoặc Google) trên tab Web App vừa mở; quay lại tab Telegram/Messenger/Zalo và xác nhận Popup Extension tự cập nhật trạng thái đã đăng nhập (tên hiển thị, ngôn ngữ ưu tiên, quyền VIP được mở khóa) mà không cần đăng nhập lại.

**Acceptance Scenarios**:

1. **Given** người dùng chưa đăng nhập trên Extension, **When** bấm **"Đăng nhập qua Web"** trong giao diện Extension, **Then** trình duyệt mở/chuyển sang trang đăng nhập của LinguaChat Web App kèm ngữ cảnh kết nối Extension.
2. **Given** người dùng đăng nhập thành công trên LinguaChat Web App (qua Email/Mật khẩu hoặc Google), **When** người dùng bấm xác nhận **"Kết nối với LinguaChat Extension"** trên trang Web App, **Then** Extension nhận và lưu trạng thái phiên hợp lệ, đồng bộ ngôn ngữ ưu tiên và mở khóa toàn bộ tính năng VIP trên mọi tab chat đang mở.
3. **Given** phiên đăng nhập của người dùng trên Web App bị đăng xuất hoặc tài khoản bị Quản trị viên khóa (`LOCKED`), **When** Extension thực hiện yêu cầu VIP tiếp theo, **Then** Extension thu hồi trạng thái VIP, thông báo rõ lý do và hạ cấp an toàn về chế độ Guest (dịch miễn phí) hoặc mời đăng nhập lại.

---

### User Story 3 - Dịch AI Ngữ Cảnh, Glossary Chuyên Ngành & Chỉnh Sửa Đồng Bộ (VIP Mode) (Priority: P1)

Sau khi đăng nhập, người dùng có đầy đủ năng lực dịch cao cấp tương đương Web App ngay trên Telegram Web, Messenger và Zalo Web: hệ thống đọc ngữ cảnh tối đa 6 tin nhắn gần nhất trong cuộc trò chuyện, áp dụng chuẩn xác từ điển chuyên ngành (Glossary) của tổ chức, gắn nhãn rõ nguồn dịch (`AI`, `CACHE`, `FALLBACK`, `USER_EDIT`), tự động che thông tin nhạy cảm (số thẻ, CCCD, mật khẩu/OTP) trước khi gửi qua AI bên ngoài, và cho phép sửa bản dịch tại chỗ (HITL) / đánh giá bản dịch để các lần gặp lại câu tương tự ưu tiên dùng bản đã sửa.

**Why this priority**: Đây là phần giá trị cốt lõi phân biệt bản VIP có trả phí/tài khoản với tiện ích dịch Google thông thường, giúp nhân sự làm việc xuyên ngôn ngữ trên các app chat quen thuộc vẫn đạt chuẩn thuật ngữ doanh nghiệp.

**Independent Test**: Ở trạng thái đã đăng nhập VIP, mở hội thoại trên Messenger/Zalo/Telegram có chứa thuật ngữ trong Glossary đang hoạt động (vd `khung gầm` → `chassis`), bật chế độ Dịch AI, xác nhận bản dịch dùng đúng thuật ngữ và hiển thị nhãn nguồn `AI`; thử sửa tay một bản dịch sai (HITL) rồi gửi lại câu gốc tương tự trong cùng phòng và xác nhận bản dịch mới áp dụng ngay bản đã sửa trong 30 phút.

**Acceptance Scenarios**:

1. **Given** người dùng đã đăng nhập và bật chế độ Dịch AI trên Extension, **When** nhận tin nhắn ngoại ngữ trong một đoạn chat có lịch sử hội thoại và chứa thuật ngữ chuyên ngành thuộc Glossary đang hoạt động, **Then** hệ thống dịch theo ngữ cảnh tối đa 6 tin gần nhất, giữ đúng thuật ngữ Glossary và hiển thị nhãn phân biệt nguồn dịch rõ ràng.
2. **Given** người dùng đang ở chế độ Dịch AI nhưng dịch vụ AI chính lỗi, vượt ngưỡng thời gian chờ (`1.5s`) hoặc tài khoản/hệ thống hết ngân sách AI, **When** phát sinh lượt dịch mới, **Then** hệ thống tự động chuyển mạch sang chế độ dịch dự phòng không phát sinh phí (`FALLBACK`) với chỉ thị trạng thái minh bạch, không làm mất tin nhắn hay treo giao diện chat.
3. **Given** tin nhắn trong cuộc trò chuyện có chứa thông tin nhạy cảm (số thẻ thanh toán, số CCCD 12 số, mã OTP/mật khẩu), **When** hệ thống gửi nội dung qua dịch AI, **Then** các dữ liệu nhạy cảm được che trước khi gửi ra ngoài và khôi phục lại tại máy người dùng sau khi dịch xong.
4. **Given** người dùng bấm sửa một bản dịch do AI tạo ra ngay trên dòng dịch song song (HITL) trong chế độ VIP, **When** lưu bản sửa, **Then** dòng dịch trên giao diện được cập nhật ngay với nhãn đã chỉnh sửa, và các tin nhắn có nội dung trùng khớp sau khi bỏ khoảng trắng hai đầu trong cùng phòng chat ở 30 phút kế tiếp ưu tiên hiển thị bản đã sửa.

---

### User Story 4 - Nâng Cấp & Đồng Nhất Trải Nghiệm Soạn Thảo + Tùy Chỉnh Cài Đặt (Priority: P2)

Người dùng đã đăng nhập trên Extension có thể tùy chỉnh linh hoạt chế độ hiển thị (song song cạnh bên / xếp dưới tin gốc / chỉ hiện bản dịch hoặc tạm tắt), bật/tắt nhanh trên từng trang web hoặc toàn bộ, bật/tắt quyền đọc ngữ cảnh cuộc trò chuyện vì lý do riêng tư, và kích hoạt nhanh tính năng chuốt câu/sửa ngữ pháp trước khi gửi tin (tích hợp đồng bộ với luồng Writing Copilot).

**Why this priority**: Giúp Extension vừa xử lý **chiều đọc tin đến** vừa hỗ trợ **chiều viết tin đi**, tạo trải nghiệm trọn vẹn tương đương Web App mà vẫn tôn trọng quyền riêng tư trên các trang web ngoài.

**Independent Test**: Mở Popup Extension điều chỉnh kiểu bố cục hiển thị (side-by-side vs stacked), tắt quyền "Đọc ngữ cảnh cuộc chat" trên một tab nhạy cảm và kiểm tra yêu cầu dịch AI không kèm lịch sử tin nhắn; bật/tắt theo tên miền hiện tại và xác nhận trạng thái áp dụng ngay không cần tải lại trang.

**Acceptance Scenarios**:

1. **Given** người dùng mở giao diện cài đặt nhanh của Extension, **When** chuyển đổi bố cục hiển thị (cạnh bên hoặc bên dưới), đổi ngôn ngữ đích, hoặc bật/tắt dịch cho trang hiện tại, **Then** các dòng dịch đang hiển thị cập nhật ngay bố cục tương ứng mà không cần tải lại trang web.
2. **Given** người dùng tắt tùy chọn **"Đọc ngữ cảnh cuộc chat"** vì lý do bảo mật nội dung riêng tư, **When** thực hiện dịch AI hoặc chuốt câu, **Then** Extension chỉ gửi đúng câu hiện tại, không đọc hay đính kèm lịch sử các tin nhắn xung quanh trên màn hình.
3. **Given** một Browser Extension hợp nhất duy nhất cho cả chiều đọc (dịch song song tin nhắn đến) và chiều viết (trợ lý soạn thảo trước khi gửi theo `specs/005-writing-copilot`), **When** người dùng kích hoạt chuốt câu `✨ LC` hoặc phím tắt trên ô nhập liệu của app chat ngoài, **Then** quyền truy cập, ngữ cảnh và giao diện hoạt động nhất quán theo đúng trạng thái đăng nhập (Guest bị khóa tính năng VIP kèm nút đăng nhập qua Web; tài khoản VIP đã đăng nhập dùng đầy đủ).

---

### Edge Cases

- **Trang web đích (Telegram Web, Messenger, Zalo Web) thay đổi cấu trúc DOM hoặc đang tải dở khi cuộn nhanh**: Bộ chuyển đổi từng nền tảng phải cô lập lỗi; nếu một trang chưa nhận diện được khung tin nhắn thì không làm treo tab hay ảnh hưởng trang khác, đồng thời cho phép người dùng chọn chế độ dự phòng bôi đen đoạn văn bản để dịch nhanh.
- **Tin nhắn chứa trích dẫn (reply/quote), thời gian, reaction hoặc thẻ giao diện phụ**: Chỉ trích xuất đúng phần văn bản nội dung chính của tin nhắn, không dịch lặp phần thời gian, tên người gửi hay khối dịch song song đã chèn trước đó.
- **Hết phiên đăng nhập, mất kết nối Backend hoặc hết ngân sách hệ thống khi đang ở chế độ AI VIP**: Hệ thống không im lặng lỗi; các tin chưa dịch trong hàng đợi chuyển mạch rõ ràng sang chế độ dịch miễn phí kèm thông báo trạng thái ngắn gọn và tùy chọn thử lại.
- **Tốc độ cuộn chat quá nhanh gây quá tải yêu cầu**: Hệ thống ưu tiên dịch các tin nhắn đang hiển thị trong vùng nhìn trước, gom lô theo kích thước giới hạn (vd tối đa 15 tin/lượt) và chống trùng lặp cho các tin đang xử lý.
- **Bảo mật dữ liệu hội thoại bên ngoài**: Nội dung tin nhắn đọc từ Telegram Web, Messenger, Zalo Web chỉ xử lý **ephemeral hoàn toàn** (không lưu nội dung thô vào CSDL dài hạn LinguaChat; các bản đệm `cache:` và chỉnh sửa tại chỗ `hitl:` chỉ giữ tối đa 30 phút với khóa phòng phân tách theo phiên; chỉ ghi số lượt và chi phí ẩn danh vào thống kê hệ thống).

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Hệ thống MUST cung cấp Browser Extension hoạt động song song với Web App LinguaChat trên các trình duyệt nhân Chromium (Chrome, Edge), hỗ trợ các nền tảng chat web phổ biến gồm **Telegram Web**, **Messenger**, **Zalo Web** và khả năng bôi đen văn bản dự phòng trên các trang web khác.
- **FR-002**: Extension MUST hoạt động theo mô hình phân tầng quyền rõ ràng gồm 2 trạng thái:
  - **Guest (chưa đăng nhập)**: Tự động khóa hoàn toàn tính năng VIP, chỉ cho phép dịch tin nhắn đến bằng dịch máy miễn phí (Google Translate).
  - **Authenticated / VIP (đã đăng nhập tài khoản LinguaChat)**: Mở khóa đầy đủ dịch AI theo ngữ cảnh, áp dụng Glossary chuyên ngành, chỉnh sửa bản dịch tại chỗ (HITL) và các tính năng đồng bộ với Web App.
- **FR-003**: Khi người dùng chọn **"Đăng nhập"** trên Extension, hệ thống MUST mở/chuyển hướng sang trang đăng nhập của LinguaChat Web App (hỗ trợ Email/Mật khẩu và Google Sign-In); sau khi đăng nhập thành công và người dùng bấm xác nhận **"Kết nối với LinguaChat Extension"** trên Web App, phiên hợp lệ và ngôn ngữ ưu tiên MUST được đồng bộ ngược về Extension.
- **FR-004**: Ở cả chế độ Guest lẫn VIP, Extension MUST hỗ trợ dịch hàng loạt các tin nhắn mới trong vùng nhìn màn hình (viewport-first batching), loại bỏ phần tử giao diện phụ (giờ gửi, reaction, trích dẫn lồng, khối dịch đã chèn), bỏ qua tin nhắn không chứa ký tự ngôn ngữ tự nhiên (chỉ số/emoji) hoặc đã cùng ngôn ngữ đích, và hiển thị song song (gốc + dịch) mà không làm biến dạng bố cục gốc của ứng dụng chat.
- **FR-005**: Extension MUST duy trì bộ nhớ đệm cho các tin nhắn đã dịch để tránh dịch lại cùng nội dung khi người dùng cuộn lên/xuống, hỗ trợ chuyển đổi ngay giữa chế độ hiển thị cạnh bên và xếp dưới không cần tải lại trang.
- **FR-006**: Ở chế độ VIP (đã đăng nhập), mọi yêu cầu dịch AI MUST sử dụng chung dịch vụ xử lý của LinguaChat (đọc tối đa 6 tin nhắn gần nhất làm ngữ cảnh khi người dùng cho phép, ưu tiên Glossary đang hoạt động của tổ chức, che thông tin nhạy cảm PII trước khi xử lý AI, tuân thủ cơ chế giới hạn tốc độ & ngân sách chung của hệ thống).
- **FR-007**: Khi dịch vụ AI chính lỗi, vượt ngưỡng thời gian chờ (`1.5s`) hoặc hệ thống chạm trần ngân sách AI, Extension MUST chuyển mạch tường minh sang dịch dự phòng không phát sinh phí và gắn nhãn phân biệt rõ nguồn (`AI`, `CACHE`, `FALLBACK`, `USER_EDIT`, `FREE_MT`).
- **FR-008**: Ở chế độ VIP, người dùng MUST có thể chỉnh sửa trực tiếp bản dịch ngay trên giao diện Extension (HITL) và đánh giá chất lượng bản dịch; bản chỉnh sửa MUST được ưu tiên dùng lại cho nội dung trùng khớp trong cùng cuộc hội thoại trong vòng 30 phút kế tiếp.
- **FR-009**: Extension MUST cung cấp tùy chọn bật/tắt nhanh theo từng nền tảng/tab hiện tại và công tắc riêng tư **"Đọc ngữ cảnh cuộc chat"** để người dùng chủ động chặn gửi ngữ cảnh tin nhắn xung quanh khi chat nội dung riêng tư.
- **FR-010**: Extension MUST kiểm tra và đồng bộ lại trạng thái phiên khi tài khoản bị đăng xuất từ Web App hoặc bị Quản trị viên khóa (`LOCKED`), thu hồi quyền VIP ngay và chuyển về chế độ Guest an toàn kèm thông báo rõ ràng.
- **FR-011**: Hệ thống MUST gộp **chiều đọc (dịch song song)** và **chiều viết (`Writing Copilot` từ `specs/005-writing-copilot`)** vào cùng một Browser Extension thống nhất, đồng thời đảm bảo mọi tin nhắn từ ứng dụng chat ngoài được xử lý ephemeral (không ghi nội dung thô vào CSDL dài hạn, TTL bộ nhớ đệm tối đa 30 phút).

### Key Entities *(include if feature involves data)*

- **Extension Session**: Trạng thái phiên làm việc của Extension gồm chế độ hiện tại (`guest` | `vip`), thông tin người dùng đã đồng bộ từ Web App (ID, tên hiển thị, ngôn ngữ ưu tiên, trạng thái tài khoản) và liên kết đồng bộ phiên.
- **Site Adapter Profile**: Cấu hình nhận diện khung hội thoại, bộ chọn tin nhắn, ô nhập liệu và quy tắc trích xuất văn bản sạch cho từng nền tảng mục tiêu (Telegram Web, Messenger, Zalo Web, chế độ bôi đen chung).
- **Parallel Translation Entry**: Đơn vị bản dịch gắn với một tin nhắn DOM gồm văn bản gốc chuẩn hóa, văn bản đích, ngôn ngữ đích, nguồn xử lý (`FREE_MT` | `AI` | `CACHE` | `FALLBACK` | `USER_EDIT`) và trạng thái sửa tại chỗ.
- **Extension User Preferences**: Cài đặt cá nhân hóa trên trình duyệt gồm trạng thái bật/tắt tổng & theo trang, ngôn ngữ đích, kiểu bố cục song song (`side-by-side` | `stacked`), chế độ dịch (`free` | `ai` khi đã VIP) và cờ riêng tư đọc ngữ cảnh.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Người dùng mới cài Extension (ở chế độ Guest không cần đăng nhập) bật dịch song song trên Telegram Web, Messenger hoặc Zalo Web và thấy bản dịch miễn phí xuất hiện bên cạnh tin nhắn gốc trong vòng **dưới 60 giây** kể từ khi mở trình duyệt.
- **SC-002**: Người dùng bấm **"Đăng nhập qua Web"** từ Extension, hoàn tất đăng nhập trên Web App và thấy trạng thái tài khoản + quyền VIP được kích hoạt đồng bộ trên Extension trong **dưới 5 giây** sau khi xác thực xong, không phải gõ lại thông tin đăng nhập trên Extension.
- **SC-003**: Tỷ lệ chặn tính năng VIP ở trạng thái Guest đạt **100%** (không phát sinh bất kỳ lượt gọi dịch AI hay truy vấn Glossary trả phí nào khi chưa đăng nhập hợp lệ hoặc khi tài khoản đang bị khóa).
- **SC-004**: Với tin nhắn trong vùng nhìn ở chế độ VIP, độ trễ hiển thị bản dịch AI đạt **P95 < 2.0 giây** (kể cả khi chuyển mạch sang fallback nếu quá `1.5 giây`), tỷ lệ khớp Glossary chuyên ngành đạt **≥ 90%** trên bộ câu đánh giá, chi phí trung bình **< $0.005 / tin nhắn**, và các tin nhắn lặp lại đọc từ bộ nhớ đệm đạt **Cache Hit > 60%** với thời gian hiển thị lại dưới **50 ms**.
- **SC-005**: Khi thử nghiệm cuộn lịch sử 50 tin nhắn liên tiếp trên mỗi nền tảng hỗ trợ (Telegram Web, Messenger, Zalo Web), **0%** tin nhắn bị chèn lặp khối dịch song song hoặc làm vỡ khung nhập liệu gốc của trang web.

## Assumptions

- Người dùng sử dụng trình duyệt hỗ trợ chuẩn Manifest V3 (Google Chrome hoặc Microsoft Edge phiên bản mới) trên máy tính và truy cập phiên bản web của Telegram, Messenger, Zalo.
- Hệ thống Web App và Backend hiện hữu đã hỗ trợ xác thực người dùng (Email/Mật khẩu + Google Sign-In), dịch ngữ cảnh kèm Glossary, HITL override 30 phút và kiểm soát ngân sách chung.
- Dịch máy miễn phí cho chế độ Guest dựa trên các điểm cuối dịch công khai không yêu cầu tài khoản AI trả phí, chấp nhận giới hạn ngữ cảnh và độ chính xác theo thuật ngữ thấp hơn so với bản VIP.
