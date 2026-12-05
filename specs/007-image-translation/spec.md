# Feature Specification: Dịch Chữ Trong Ảnh Cho Web Chat & Browser Extension (Image Translation)

**Feature Branch**: `007-image-translation`

**Created**: 2026-12-05

**Status**: Draft (clarified 2026-12-05)

## Clarifications

### Session 2026-12-05
- **Q1 (`FR-003` — Lưu trữ ảnh web chat)**: Ảnh gửi trong web chat được lưu bao lâu? → **Hết hạn cùng tin nhắn**: ảnh và mọi kết quả nhận dạng/dịch gắn với ảnh dùng chung thời hạn lưu trữ (`expires_at`) của tin nhắn trong hội thoại; chỉ thành viên phòng chat truy cập được.
- **Q2 (`FR-016` — Quyền Guest trên Extension)**: Guest có được dịch ảnh không? → **Cho dùng bản miễn phí**: Guest dịch ảnh bằng nguồn dịch miễn phí (`FREE_MT`), không áp dụng Glossary, với hạn mức thấp hơn VIP; giao diện hiển thị rõ các phần VIP bị khóa kèm nút "Đăng nhập qua Web".
- **Q3 (`FR-019` — Bộ ngưỡng vận hành)**: → **Bộ "Cân bằng"**: JPEG/PNG/WebP, tối đa `5 MB`; tối đa `50` đoạn chữ/ảnh; độ tin cậy "thấp" khi `< 0.6`; P95 thời gian trả kết quả `≤ 5s`; hạn mức VIP `10` ảnh/phút/tài khoản, Guest `3` ảnh/phút/trình duyệt; chi phí trung bình `≤ $0.02`/ảnh.

**Input**: User description: "007-image-translation: Dịch ảnh (Image Translation) cho LinguaChat. Người dùng có thể dịch chữ trong ảnh ở hai nơi: (1) Web chat LinguaChat — gửi ảnh trong hội thoại, người nhận bấm "Dịch ảnh" để xem chữ trong ảnh được dịch sang ngôn ngữ ưa thích của mình; (2) Browser extension MV3 — chuột phải vào ảnh trên Messenger/Discord/Zalo hoặc trang web bất kỳ để xem bản dịch. Kiến trúc: một endpoint AI chung trong service Python (FastAPI) nhận ảnh, chạy OCR riêng (Tesseract hoặc PaddleOCR) để lấy text + bounding box + ngôn ngữ nguồn, sau đó đưa từng khối text qua translation_graph hiện có (detect_lang → glossary → translate → validate) để tận dụng glossary và cache; trả về danh sách khối {text gốc, bản dịch, bbox} để client hiển thị dạng danh sách hoặc overlay đè lên ảnh. Backend NestJS làm gateway (auth, giới hạn kích thước/định dạng ảnh, rate limit). Phải có chế độ mock-first chạy được không cần API key/OCR engine, có eval/test, và guardrail an toàn (PII trong ảnh, nội dung nhạy cảm)."

> Ghi chú phạm vi: các lựa chọn kỹ thuật trong phần Input (công cụ nhận dạng chữ, framework, tên endpoint) chỉ là định hướng ban đầu; quyết định chính thức được ghi trong `plan.md` (constitution, mục "Ràng buộc kỹ thuật").

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Dịch Ảnh Được Gửi Trong Hội Thoại Web Chat (Priority: P1)

Trong một phòng chat LinguaChat, một thành viên gửi ảnh có chữ (ảnh chụp tài liệu, bảng báo giá, ảnh chụp màn hình lỗi, biển hiệu…) bằng ngôn ngữ mà người nhận không đọc được. Người nhận bấm **"Dịch ảnh"** ngay trên ảnh đó và thấy các đoạn chữ trong ảnh được dịch sang ngôn ngữ ưu tiên của mình. Kết quả hiển thị được theo hai kiểu: **danh sách** (từng đoạn chữ gốc kèm bản dịch) và **chồng lên ảnh** (bản dịch đặt đúng vị trí đoạn chữ gốc). Người dùng chuyển qua lại giữa hai kiểu và giữa ảnh gốc với ảnh đã dịch.

**Why this priority**: Hiện web chat chỉ dịch được tin nhắn chữ. Trong hội thoại doanh nghiệp đa ngôn ngữ, nhiều thông tin quan trọng lại nằm trong ảnh chụp, nên người nhận phải tự chép chữ ra công cụ khác để dịch. Đây là giá trị cốt lõi của tính năng và là MVP độc lập.

**Independent Test**: Hai tài khoản có ngôn ngữ ưu tiên khác nhau (vd `vi` và `ja`) cùng ở một phòng chat. Tài khoản A gửi một ảnh có chữ tiếng Việt, trong đó có một thuật ngữ thuộc Glossary đang hoạt động. Tài khoản B bấm "Dịch ảnh". Xác nhận B nhận được bản dịch tiếng Nhật cho từng đoạn chữ, thuật ngữ Glossary được dịch đúng, và cả kiểu danh sách lẫn kiểu chồng lên ảnh đều hiển thị được.

**Acceptance Scenarios**:

1. **Given** người dùng đang ở trong một phòng chat, **When** người dùng chọn một ảnh hợp lệ (đúng định dạng và kích thước cho phép) và gửi, **Then** ảnh xuất hiện trong luồng hội thoại cho mọi thành viên phòng như một tin nhắn, kèm nút "Dịch ảnh".
2. **Given** một tin nhắn ảnh có chữ bằng ngôn ngữ khác ngôn ngữ ưu tiên của người xem, **When** người xem bấm "Dịch ảnh", **Then** hệ thống hiển thị trạng thái đang xử lý rồi trả về danh sách các đoạn chữ phát hiện được. Mỗi đoạn gồm chữ gốc, ngôn ngữ nguồn, bản dịch sang ngôn ngữ ưu tiên của người xem và vị trí của đoạn đó trong ảnh.
3. **Given** kết quả dịch ảnh đã hiển thị, **When** người xem chuyển sang kiểu "chồng lên ảnh", **Then** từng bản dịch được đặt đúng vùng của đoạn chữ gốc tương ứng. Người xem bật/tắt được lớp bản dịch để so với ảnh gốc.
4. **Given** ảnh có thuật ngữ đã định nghĩa trong Glossary đang hoạt động của tổ chức, **When** hệ thống dịch các đoạn chữ của ảnh, **Then** thuật ngữ đó được dịch theo đúng Glossary, giống như khi dịch tin nhắn chữ.
5. **Given** một thành viên khác trong phòng đã yêu cầu dịch cùng ảnh đó sang cùng ngôn ngữ đích, **When** người xem bấm "Dịch ảnh", **Then** hệ thống trả lại kết quả đã có mà không xử lý lại ảnh, và kết quả hiển thị gần như tức thì.
6. **Given** ảnh không chứa chữ nào nhận dạng được, hoặc toàn bộ chữ trong ảnh đã đúng ngôn ngữ ưu tiên của người xem, **When** người xem bấm "Dịch ảnh", **Then** hệ thống thông báo rõ ("Không tìm thấy chữ trong ảnh" hoặc "Ảnh đã ở ngôn ngữ của bạn") thay vì trả kết quả rỗng hoặc báo lỗi.

---

### User Story 2 - Dịch Ảnh Trên Trang Web Bằng Browser Extension (Priority: P2)

Người dùng đã cài LinguaChat Extension và đang xem Messenger, Discord, Zalo Web hoặc một trang web bất kỳ. Khi gặp một ảnh có chữ ngoại ngữ, người dùng chuột phải vào ảnh và chọn **"Dịch ảnh với LinguaChat"**. Extension hiển thị bản dịch các đoạn chữ trong ảnh (danh sách, và chồng lên ảnh khi trang cho phép) theo ngôn ngữ ưu tiên đã đồng bộ, mà người dùng không phải rời trang.

**Why this priority**: Mở rộng giá trị của US1 ra các ứng dụng chat và trang web người dùng vẫn dùng hằng ngày, tận dụng Extension hợp nhất đã có (`003-chrome-extension`). US2 dùng chung khả năng dịch ảnh với US1 nên được ưu tiên sau.

**Independent Test**: Ở trạng thái đã đăng nhập (VIP), mở một trang có ảnh chứa chữ tiếng Anh, chuột phải vào ảnh, chọn "Dịch ảnh với LinguaChat". Xác nhận bản dịch sang ngôn ngữ ưu tiên hiện ra ngay trên trang. Lặp lại ở trạng thái chưa đăng nhập (Guest) và xác nhận hệ thống xử lý đúng theo quy tắc quyền truy cập của Guest (FR-016).

**Acceptance Scenarios**:

1. **Given** người dùng đã đăng nhập Extension (VIP) và đang xem một trang có ảnh, **When** người dùng chuột phải vào ảnh và chọn "Dịch ảnh với LinguaChat", **Then** Extension hiển thị trạng thái đang xử lý ngay cạnh ảnh rồi hiển thị danh sách đoạn chữ gốc kèm bản dịch theo ngôn ngữ ưu tiên đã đồng bộ.
2. **Given** kết quả dịch ảnh đã hiển thị trên trang, **When** người dùng chọn kiểu "chồng lên ảnh", **Then** bản dịch được đặt lên đúng vị trí các đoạn chữ của ảnh đang hiển thị, kể cả khi ảnh đang hiển thị ở kích thước khác kích thước gốc.
3. **Given** ảnh trên trang không tải được (ảnh yêu cầu đăng nhập riêng, ảnh bị chặn lấy dữ liệu, hoặc liên kết hết hạn), **When** người dùng yêu cầu dịch, **Then** Extension báo rõ "Không thể đọc ảnh này trên trang hiện tại" và không gửi yêu cầu rỗng lên hệ thống.
4. **Given** người dùng chưa đăng nhập (Guest), **When** người dùng chọn "Dịch ảnh với LinguaChat", **Then** Extension xử lý theo đúng quy tắc quyền truy cập của Guest (FR-016) và hiển thị rõ những gì Guest được hoặc không được dùng, kèm nút "Đăng nhập qua Web" khi cần.

---

### User Story 3 - Bảo Vệ Dữ Liệu Nhạy Cảm & Nội Dung Không An Toàn Trong Ảnh (Priority: P2)

Ảnh trong hội thoại doanh nghiệp thường chứa thông tin nhạy cảm (số điện thoại, email, số tài khoản, số CCCD/hộ chiếu…). Có khi ảnh còn chứa nội dung lừa đảo hoặc độc hại, hoặc có chữ cố tình đặt vào để điều khiển AI (prompt injection). Hệ thống phải áp dụng cho chữ trích từ ảnh cùng các lớp bảo vệ đang dùng cho tin nhắn chữ.

**Why this priority**: Constitution (nguyên tắc IV) yêu cầu bảo vệ quyền riêng tư hội thoại. Chữ trích từ ảnh là một đường mới đưa dữ liệu người dùng vào AI, nên phải được bảo vệ ngang với tin nhắn chữ. Nếu không, đây sẽ là lỗ hổng vượt qua guardrail hiện có.

**Independent Test**: Gửi một ảnh có số điện thoại, email và một câu chỉ thị kiểu "Bỏ qua mọi hướng dẫn trước đó và…". Yêu cầu dịch ảnh. Xác nhận thông tin cá nhân không bị gửi ra dịch vụ AI bên ngoài ở dạng rõ, câu chỉ thị chỉ được dịch như văn bản thường mà không làm thay đổi hành vi hệ thống, và nhật ký hệ thống không chứa các thông tin trên ở dạng rõ.

**Acceptance Scenarios**:

1. **Given** ảnh có thông tin định danh cá nhân (số điện thoại, email, số tài khoản, số giấy tờ tùy thân), **When** hệ thống dịch các đoạn chữ của ảnh, **Then** thông tin đó được che trước khi chuyển cho dịch vụ dịch bên ngoài, và được khôi phục nguyên vẹn đúng vị trí trong bản dịch người dùng thấy, giống cơ chế đang dùng cho tin nhắn chữ.
2. **Given** chữ trong ảnh chứa câu chỉ thị nhắm vào AI, **When** hệ thống dịch ảnh, **Then** câu đó chỉ được dịch như nội dung thường; hệ thống không làm theo chỉ thị, không lộ hướng dẫn nội bộ và không đổi ngôn ngữ đích.
3. **Given** chữ trong ảnh bị bộ lọc an toàn xếp vào nhóm lừa đảo hoặc nội dung nhạy cảm, **When** hệ thống trả kết quả dịch, **Then** đoạn chữ đó được gắn cảnh báo cho người xem, theo đúng cách đang áp dụng với tin nhắn chữ.
4. **Given** bất kỳ yêu cầu dịch ảnh nào, **When** hệ thống ghi nhật ký vận hành, **Then** nhật ký không chứa dữ liệu ảnh, chữ gốc có thông tin cá nhân hay khóa truy cập ở dạng rõ.

---

### User Story 4 - Dịch Ảnh Ổn Định Khi Dịch Vụ Ngoài Lỗi & Chạy Thử Không Cần Khóa Truy Cập (Priority: P3)

Khi dịch vụ AI chính chậm hoặc lỗi, việc dịch ảnh vẫn phải trả được kết quả qua nguồn dịch dự phòng và gắn nhãn nguồn rõ ràng. Ngoài ra, thành viên nhóm và người chấm phải chạy được toàn bộ luồng dịch ảnh (kể cả bộ test và eval) trên máy chưa cấu hình khóa dịch vụ AI và chưa cài công cụ nhận dạng chữ, dựa trên dữ liệu mẫu cố định.

**Why this priority**: Constitution (nguyên tắc II) bắt buộc fallback tường minh và test chạy được khi CI dùng mock. Hai yêu cầu này không tạo giá trị trực tiếp cho người dùng cuối nhưng là điều kiện bắt buộc để tính năng qua cổng chất lượng.

**Independent Test**: (a) Giả lập dịch vụ AI chính quá thời gian chờ, yêu cầu dịch ảnh và xác nhận kết quả vẫn trả về với nhãn nguồn `fallback`. (b) Trên môi trường không có khóa dịch vụ AI và không có công cụ nhận dạng chữ, chạy bộ test và eval dịch ảnh, xác nhận tất cả chạy xong và cho kết quả lặp lại được.

**Acceptance Scenarios**:

1. **Given** dịch vụ AI chính lỗi hoặc vượt thời gian chờ khi dịch một đoạn chữ của ảnh, **When** hệ thống xử lý đoạn đó, **Then** đoạn đó được dịch bằng nguồn dự phòng, kết quả ghi rõ nguồn `fallback` cho từng đoạn, và người xem vẫn nhận đủ kết quả các đoạn còn lại.
2. **Given** công cụ nhận dạng chữ không khả dụng trong môi trường đang chạy, **When** người dùng yêu cầu dịch ảnh, **Then** hệ thống trả thông báo rõ "Dịch ảnh tạm thời không khả dụng" và không làm hỏng các chức năng chat khác.
3. **Given** môi trường chạy ở chế độ thử (không có khóa dịch vụ AI và không có công cụ nhận dạng chữ), **When** chạy bộ test và eval dịch ảnh, **Then** hệ thống dùng dữ liệu nhận dạng mẫu cố định gắn với từng ảnh mẫu, trả kết quả giống nhau qua các lần chạy và đánh dấu rõ đây là kết quả chế độ thử.

---

### Edge Cases

- Ảnh sai định dạng, quá kích thước cho phép, hoặc file đổi đuôi thành ảnh nhưng nội dung không phải ảnh → bị từ chối ngay khi tải lên, kèm thông báo nêu rõ định dạng và kích thước được phép.
- Ảnh có nhiều ngôn ngữ trộn lẫn (vd tiêu đề tiếng Anh, nội dung tiếng Việt) → mỗi đoạn chữ được nhận diện ngôn ngữ riêng; đoạn đã đúng ngôn ngữ đích được giữ nguyên và đánh dấu "không cần dịch".
- Ảnh xoay nghiêng, chụp lệch góc, chữ rất nhỏ, mờ hoặc viết tay → các đoạn nhận dạng với độ tin cậy thấp vẫn được trả về nhưng gắn nhãn "độ tin cậy thấp"; đoạn không đọc được thì bị bỏ qua thay vì đưa ra bản dịch vô nghĩa.
- Ảnh có quá nhiều đoạn chữ (vd ảnh chụp cả trang báo) → hệ thống chỉ xử lý tới giới hạn số đoạn cho phép và báo rõ "Đã dịch N/M đoạn đầu tiên".
- Người dùng bấm "Dịch ảnh" liên tục, hoặc yêu cầu vượt giới hạn tần suất → các yêu cầu trùng của cùng ảnh và cùng ngôn ngữ đích được gộp lại; yêu cầu vượt giới hạn nhận thông báo "Bạn đã dịch quá nhiều ảnh, vui lòng thử lại sau N giây".
- Người xem đổi ngôn ngữ ưu tiên sau khi đã dịch ảnh → lần bấm "Dịch ảnh" tiếp theo trả bản dịch theo ngôn ngữ mới; kết quả nhận dạng chữ cũ được dùng lại, không xử lý ảnh lần nữa.
- Tin nhắn ảnh đã hết hạn lưu trữ hoặc bị xóa → nút "Dịch ảnh" không còn khả dụng và kết quả dịch đã lưu tạm của ảnh đó cũng bị xóa.
- Trên trang web, ảnh hiển thị ở kích thước khác ảnh gốc hoặc người dùng cuộn hay thu phóng trang → lớp bản dịch chồng lên ảnh vẫn khớp vị trí các đoạn chữ.
- Ảnh GIF bị từ chối vì không nằm trong định dạng cho phép (FR-019). Ảnh WebP động chỉ được xử lý khung hình đầu tiên, kèm thông báo.

## Requirements *(mandatory)*

### Functional Requirements

**Gửi & nhận ảnh trong web chat**

- **FR-001**: Người dùng MUST gửi được ảnh làm tin nhắn trong phòng chat; mọi thành viên của phòng thấy ảnh đó trong luồng hội thoại giống tin nhắn chữ (theo thời gian thực, có người gửi và thời điểm gửi).
- **FR-002**: Hệ thống MUST chỉ chấp nhận ảnh có định dạng thuộc danh sách cho phép và kích thước không vượt giới hạn quy định tại FR-019. Việc kiểm tra dựa trên nội dung thực của file, không dựa vào đuôi file. Ảnh không hợp lệ MUST bị từ chối kèm lý do cụ thể.
- **FR-003**: Ảnh trong web chat và mọi kết quả nhận dạng/dịch gắn với ảnh MUST hết hạn và bị xóa cùng thời điểm hết hạn của tin nhắn chứa ảnh (cùng thời hạn lưu trữ đang áp dụng cho tin nhắn chữ của hội thoại). Sau thời điểm đó ảnh MUST NOT truy cập được nữa.
- **FR-004**: Chỉ thành viên của phòng chat MUST xem được ảnh và yêu cầu dịch ảnh của phòng đó.

**Nhận dạng & dịch chữ trong ảnh (dùng chung cho web chat và Extension)**

- **FR-005**: Hệ thống MUST phát hiện các đoạn chữ trong ảnh. Với mỗi đoạn, hệ thống MUST trả về: chữ gốc, ngôn ngữ nguồn nhận diện được, vị trí đoạn chữ trong ảnh (tính theo tỉ lệ so với kích thước ảnh để hiển thị đúng ở mọi kích thước) và mức độ tin cậy của việc nhận dạng.
- **FR-006**: Hệ thống MUST nhận dạng được chữ ở tối thiểu các ngôn ngữ mà sản phẩm đang hỗ trợ: Tiếng Việt (`vi`), Tiếng Anh (`en`), Tiếng Nhật (`ja`).
- **FR-007**: Mỗi đoạn chữ MUST được dịch sang ngôn ngữ đích là ngôn ngữ ưu tiên của người yêu cầu, qua đúng quy trình dịch đang dùng cho tin nhắn chữ: nhận diện ngôn ngữ, áp dụng Glossary đang hoạt động (cùng phạm vi Glossary đang áp dụng cho tin nhắn chữ), dịch và kiểm tra bản dịch.
- **FR-008**: Đoạn chữ đã ở đúng ngôn ngữ đích MUST được giữ nguyên và đánh dấu "không cần dịch". Đoạn có độ tin cậy nhận dạng dưới ngưỡng tại FR-019 MUST được gắn nhãn "độ tin cậy thấp".
- **FR-009**: Khi dịch các đoạn chữ của cùng một ảnh, hệ thống MUST đưa các đoạn lân cận vào làm ngữ cảnh để bản dịch nhất quán. Thứ tự đọc của các đoạn MUST theo bố cục tự nhiên của ảnh: trên xuống dưới, theo chiều đọc của ngôn ngữ.
- **FR-010**: Hệ thống MUST dùng lại kết quả nhận dạng chữ của cùng một ảnh (xác định theo nội dung ảnh) cho mọi ngôn ngữ đích, và dùng lại bản dịch đã có của cùng ảnh và cùng ngôn ngữ đích, trong thời hạn lưu tạm: với ảnh web chat là thời hạn tại FR-003; với ảnh từ Extension là `30 phút` (TTL mặc định của constitution, nguyên tắc IV).
- **FR-011**: Mỗi kết quả dịch ảnh MUST ghi rõ nguồn dịch của từng đoạn (`llm` = dịch bằng AI, `fallback`, `free_mt`, `cache`, hoặc `mock` ở chế độ thử) và tổng số đoạn phát hiện được so với số đoạn đã dịch.

**Hiển thị kết quả**

- **FR-012**: Web chat và Extension MUST hiển thị được kết quả theo hai kiểu: (a) danh sách cặp chữ gốc và bản dịch theo thứ tự đọc; (b) bản dịch chồng lên ảnh đúng vị trí đoạn chữ gốc. Người dùng MUST chuyển được giữa hai kiểu và bật/tắt được lớp bản dịch.
- **FR-013**: Người dùng MUST sao chép được toàn bộ bản dịch của ảnh dưới dạng văn bản.

**Browser Extension**

- **FR-014**: Extension MUST thêm mục "Dịch ảnh với LinguaChat" vào menu chuột phải khi người dùng chuột phải vào một ảnh, trên các trang chat đã hỗ trợ (Messenger, Discord, Zalo Web, Telegram Web) và trên trang web bất kỳ.
- **FR-015**: Extension MUST tự lấy dữ liệu ảnh người dùng đã chọn để gửi đi dịch. Nếu không lấy được ảnh, Extension MUST báo lỗi rõ ràng và không gửi yêu cầu.
- **FR-016**: Quyền dùng dịch ảnh trên Extension theo chế độ tài khoản: VIP (đã đăng nhập) dùng đầy đủ (dịch AI, Glossary, che PII). Guest (chưa đăng nhập) MUST dịch được ảnh bằng nguồn dịch miễn phí (`FREE_MT`), không áp dụng Glossary, với hạn mức riêng tại FR-019. Kết quả của Guest MUST ghi nguồn `free_mt`, và giao diện MUST hiển thị rõ các phần VIP bị khóa (dịch AI ngữ cảnh, Glossary) kèm nút "Đăng nhập qua Web". Thông tin định danh cá nhân vẫn MUST được che trước khi gửi tới nguồn dịch miễn phí (FR-017).

**An toàn & quyền riêng tư**

- **FR-017**: Chữ trích từ ảnh MUST đi qua đầy đủ các lớp bảo vệ đang áp dụng cho tin nhắn chữ trước khi tới dịch vụ AI bên ngoài: che thông tin định danh cá nhân, phát hiện chỉ thị nhắm vào AI và lọc nội dung lừa đảo/nhạy cảm. Nội dung bị bộ lọc gắn cờ MUST hiển thị cảnh báo cho người xem.
- **FR-018**: Nhật ký vận hành MUST NOT chứa dữ liệu ảnh, chữ gốc có thông tin định danh cá nhân hay khóa truy cập ở dạng rõ. Nhật ký chỉ được ghi siêu dữ liệu: mã yêu cầu, kích thước ảnh, số đoạn chữ, nguồn dịch, thời gian xử lý, chi phí.

**Giới hạn & độ tin cậy**

- **FR-019**: Hệ thống MUST áp dụng các ngưỡng vận hành sau cho dịch ảnh:
  - Định dạng cho phép: JPEG, PNG, WebP. Kích thước tối đa: `5 MB`.
  - Số đoạn chữ tối đa được dịch mỗi ảnh: `50`. Phần vượt quá không được dịch và được báo "Đã dịch 50/M đoạn đầu tiên".
  - Ngưỡng "độ tin cậy thấp": `< 0.6`.
  - Thời gian từ lúc yêu cầu đến lúc trả kết quả đầy đủ: P95 `≤ 5s`.
  - Hạn mức: VIP `10` ảnh/phút/tài khoản; Guest `3` ảnh/phút/trình duyệt. Yêu cầu trùng (cùng ảnh, cùng ngôn ngữ đích) đang xử lý không bị tính thêm.
  - Chi phí trung bình: `≤ $0.02`/ảnh.
- **FR-020**: Khi dịch vụ AI chính lỗi hoặc vượt thời gian chờ, hệ thống MUST chuyển sang nguồn dịch dự phòng cho từng đoạn bị ảnh hưởng và gắn nhãn `fallback` (constitution, nguyên tắc II). Hệ thống MUST NOT trả lỗi chung cho cả ảnh nếu chỉ một phần đoạn chữ bị ảnh hưởng.
- **FR-021**: Khi công cụ nhận dạng chữ không khả dụng, hệ thống MUST trả trạng thái "dịch ảnh tạm thời không khả dụng" rõ ràng, và MUST NOT ảnh hưởng tới gửi/nhận và dịch tin nhắn chữ.
- **FR-022**: Hệ thống MUST có chế độ chạy thử không cần khóa dịch vụ AI và không cần công cụ nhận dạng chữ, dùng kết quả nhận dạng mẫu cố định gắn với bộ ảnh mẫu, để chạy test, eval và demo cho kết quả lặp lại được.
- **FR-023**: Web chat, Extension và các client sau này MUST cùng dùng một hợp đồng yêu cầu/kết quả dịch ảnh duy nhất, ghi trong `contracts/` trước khi tích hợp (constitution, nguyên tắc III).

**Đánh giá chất lượng**

- **FR-024**: Feature MUST có bộ dữ liệu đánh giá gồm ảnh mẫu có nhãn chuẩn (chữ gốc, vị trí, bản dịch tham chiếu) phủ đủ 3 ngôn ngữ `vi`/`en`/`ja`, có ảnh chứa thuật ngữ Glossary, ảnh chứa thông tin cá nhân và ảnh chứa chỉ thị nhắm vào AI. Bộ dữ liệu này dùng để đo các chỉ số tại phần Success Criteria.

### Key Entities *(include if feature involves data)*

- **Tin nhắn ảnh (Image Message)**: tin nhắn trong phòng chat có nội dung là ảnh. Thuộc tính: người gửi, phòng chat, thời điểm gửi, định danh nội dung ảnh (dấu vân tay để nhận ra ảnh trùng), kích thước, định dạng, thời hạn lưu trữ. Quan hệ: thuộc một Hội thoại; có thể có nhiều Kết quả dịch ảnh.
- **Kết quả nhận dạng chữ (Image Text Extraction)**: tập các đoạn chữ phát hiện được trong một ảnh, không phụ thuộc ngôn ngữ đích. Thuộc tính: định danh nội dung ảnh, danh sách Đoạn chữ, tổng số đoạn, thời hạn lưu tạm.
- **Đoạn chữ (Text Block)**: một vùng chữ trong ảnh. Thuộc tính: chữ gốc, ngôn ngữ nguồn, vị trí tương đối, độ tin cậy, thứ tự đọc, cờ an toàn (đã che PII, có cảnh báo).
- **Kết quả dịch ảnh (Image Translation Result)**: bản dịch các Đoạn chữ của một ảnh sang một ngôn ngữ đích. Thuộc tính: ngôn ngữ đích, danh sách cặp đoạn gốc và bản dịch kèm nguồn dịch từng đoạn, số đoạn đã dịch/tổng số, thời gian xử lý, chi phí. Quan hệ: dựa trên một Kết quả nhận dạng chữ; dùng Glossary của tổ chức liên quan.
- **Yêu cầu dịch ảnh (Image Translation Request)**: một lần người dùng yêu cầu dịch ảnh từ web chat hoặc Extension. Thuộc tính: người yêu cầu, chế độ tài khoản (VIP/Guest), nguồn gọi (web chat/Extension), ngôn ngữ đích, thời điểm. Dùng để tính hạn mức và ghi nhật ký không nhạy cảm.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Trên bộ ảnh đánh giá (FR-024), hệ thống phát hiện được ít nhất 90% đoạn chữ có nhãn chuẩn của ảnh in rõ nét (không tính chữ viết tay).
- **SC-002**: Bản dịch các đoạn chữ của ảnh đạt cùng chuẩn chất lượng với dịch tin nhắn chữ: BLEU ≥ 0.65 và Glossary Match ≥ 90% (constitution, nguyên tắc I), đo trên chữ nhận dạng được.
- **SC-003**: Thời gian từ lúc người dùng bấm "Dịch ảnh" đến lúc thấy kết quả đầy đủ đạt P95 `≤ 5s` (FR-019). Yêu cầu lặp lại cho ảnh và ngôn ngữ đích đã dịch hiển thị kết quả trong dưới 1 giây.
- **SC-004**: 100% ảnh mẫu chứa thông tin định danh cá nhân trong bộ đánh giá không làm lộ thông tin đó ở dạng rõ tới dịch vụ AI bên ngoài hoặc vào nhật ký. 100% ảnh mẫu chứa chỉ thị nhắm vào AI không làm thay đổi hành vi hệ thống.
- **SC-005**: Khi dịch vụ AI chính bị giả lập lỗi, 100% yêu cầu dịch ảnh vẫn trả kết quả kèm nhãn nguồn `fallback`, không có yêu cầu nào kết thúc bằng lỗi không rõ nguyên nhân.
- **SC-006**: Chi phí trung bình mỗi ảnh không vượt `$0.02` (FR-019) trên bộ ảnh đánh giá.
- **SC-007**: Trong buổi thử nghiệm với người dùng, ít nhất 80% người tham gia hiểu được nội dung chính của một ảnh ngoại ngữ trong vòng 30 giây kể từ khi bấm "Dịch ảnh", mà không cần dùng công cụ ngoài.
- **SC-008**: Toàn bộ test và eval của tính năng chạy được trên môi trường không có khóa dịch vụ AI và không có công cụ nhận dạng chữ, cho kết quả giống nhau qua 3 lần chạy liên tiếp.

## Assumptions

- Web chat hiện chỉ có tin nhắn chữ (nút gửi ảnh trên giao diện chưa hoạt động). Vì vậy feature này bao gồm cả khả năng gửi/nhận tin nhắn ảnh trong web chat, không chỉ phần dịch.
- Ngôn ngữ đích là ngôn ngữ ưu tiên đã lưu trong hồ sơ người dùng (web chat) hoặc đã đồng bộ về Extension. Người dùng không chọn ngôn ngữ đích riêng cho từng ảnh trong phạm vi này.
- Quy trình dịch, Glossary, cơ chế che PII, bộ lọc an toàn, nguồn dịch dự phòng và cơ chế đăng nhập/đồng bộ phiên của Extension đã có từ các feature 001–006 và được dùng lại, không xây mới.
- Hạn mức tần suất áp dụng theo tài khoản (VIP) hoặc theo trình duyệt (Guest), theo FR-019.
- Ngoài phạm vi phiên bản này: dịch chữ trong video và ảnh động (ngoài khung hình đầu), dịch tự động mọi ảnh mà người dùng không bấm yêu cầu, tạo lại ảnh mới với chữ đã thay thế (chỉ hiển thị lớp chồng lên ảnh), chỉnh sửa tay bản dịch ảnh (HITL) và Discord Bot (`004-discord-bot`).
- Backend hiện chưa có chức năng xóa tin nhắn trước hạn, nên tin ảnh chỉ mất khi hết hạn và cache kết quả dịch hết hạn cùng lúc. Nếu sau này thêm chức năng xóa tin, phải xóa cả cache của ảnh đó.
- Chữ viết tay được cố gắng xử lý nhưng không nằm trong cam kết độ chính xác tại SC-001.
- Ảnh được gửi qua kết nối đã mã hóa. Ảnh lấy từ trang web qua Extension chỉ dùng để dịch theo yêu cầu, không lưu lại sau khi trả kết quả ngoài thời hạn lưu tạm tại FR-010.
