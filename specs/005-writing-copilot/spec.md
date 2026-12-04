# Feature Specification: AI Writing Copilot — Sửa Ngữ Pháp, Chuốt Câu & Hỗ Trợ Soạn Thảo Đa Ngôn Ngữ (Web App & Chrome Extension)

**Feature Branch**: `005-writing-copilot`

**Created**: 2026-11-30

**Status**: Approved (2026-12-01)

## Clarifications

### Session 2026-12-02
- **Q1 (`SC-001`..`SC-003` — AI Benchmark Suite)**: Tổ chức và chế độ chạy kịch bản Unit Test Benchmark AI? → **Chọn Phương án A (Mặc định)**: Tách hai chế độ trên cùng chuẩn ngưỡng Constitution §I–II — (1) bộ Unit Test Benchmark tất định tại `tests/benchmark/` (`BM-01`..`BM-06`, chạy `pytest` với mock LLM/độ trễ, `< 15s`, `$0` token cho CI) bao phủ cả Luồng 1, Luồng 2 và Writing Copilot Harness; kèm (2) bộ đánh giá định lượng thực nghiệm `eval/writing_copilot_eval.py` + `eval/datasets/writing_copilot_golden.json` (`T019`) xuất báo cáo Markdown nghiệm thu.

### Session 2026-11-30
- **Q1 (`FR-010`)**: Cơ chế kích hoạt trợ lý trên Chrome Extension? → **Chọn A**: Chỉ chạy theo yêu cầu chủ động (bấm nút nổi hoặc phím tắt `Ctrl+Shift+G`), không tự gọi AI khi đang gõ.
- **Q2 (`FR-011`)**: Phạm vi trang web mục tiêu cho Chrome Extension v1? → **Chọn A**: Hỗ trợ Adapter chuyên biệt cho Messenger, Zalo Web, Telegram Web, Gmail + chế độ dự phòng bôi đen cho mọi trang khác.

### Session 2026-12-01
- **Q1 (`FR-006`)**: Với mật khẩu hoặc OTP không khớp mẫu nhận diện rõ ràng, hệ thống xử lý thế nào trước khi gửi bản nháp cho AI bên ngoài? → **Chọn A**: Tự che các mẫu xác định được; nếu phát hiện dấu hiệu mật khẩu nhưng không xác định chắc vùng cần che, yêu cầu người dùng xem lại và xác nhận vùng cần che trước khi gửi. Nếu người dùng không xác nhận, không gửi yêu cầu.
- **Q2 (`FR-012`)**: Khi người dùng chưa chọn ngôn ngữ đích cho câu gợi ý, hệ thống nên xác định ngôn ngữ nào để viết lại? → **Chọn A**: Người dùng chọn rõ ngôn ngữ đích trước khi gửi yêu cầu.
- **Q3 (`FR-004`)**: Khi người dùng không chọn giọng điệu, hệ thống nên dùng giọng điệu nào cho câu sửa chính? → **Chọn A**: Dùng `fix_only` cho câu chính và vẫn hiển thị hai phương án diễn đạt thay thế.
- **Q4 (`FR-005`)**: Khi ngôn ngữ đích giống ngôn ngữ ưu tiên của người dùng, `back_translation` nên được trả về như thế nào? → **Chọn A**: Trả `back_translation: null`.
- **Q5 (`FR-012`)**: Trong bản v1, người dùng chỉ nên chọn tiếng Anh, tiếng Việt hoặc tiếng Nhật làm ngôn ngữ đích, hay được chọn mọi ngôn ngữ đang bật trong LinguaChat? → **Chọn A**: Chỉ cho chọn tiếng Anh (`en`), tiếng Việt (`vi`) và tiếng Nhật (`ja`).
- **Q6 (`FR-004`)**: Khi người dùng chọn giọng điệu, hai phương án diễn đạt thay thế nên giữ cùng giọng điệu đã chọn hay dùng giọng điệu khác? → **Chọn A**: Giữ cùng giọng điệu với câu chính, nhưng diễn đạt khác nhau và giữ nguyên ý chính.

### Session 2026-12-02
- **Q1 (`FR-008`)**: Thời điểm nhắc làm rõ câu mơ hồ / đa nghĩa trên Web App? → **Chọn Cách B**: Ẩn hộp màu vàng làm rõ sau khi tin nhắn đã gửi đi trên luồng chat trực tiếp; thay vào đó, khi người dùng đang gõ nháp và dừng gõ `1 giây` (debounce tại trình duyệt, **0 tốn phí API**), nếu phát hiện dấu hiệu câu đa nghĩa hoặc gõ trộn Anh–Việt thì hiển thị thanh nhắc nhẹ phía trên ô nhập mời bấm **`✨ Chuốt câu`** để kiểm tra trước khi gửi.

**Input**: User description: "Làm tính năng kiểu Grammarly cho LinguaChat trên cả Web App MVP và Chrome Extension: hỗ trợ người dùng tự viết nhưng vẫn sửa grammar, wording, viết sao cho hay hơn theo ngữ cảnh cuộc chat (đọc tin nhắn gần nhất), hỗ trợ gõ trộn Anh–Việt theo từ điển chuyên ngành Glossary, chọn giọng điệu (tone), giải thích lỗi bằng tiếng Việt kèm dịch ngược kiểm chứng và che thông tin nhạy cảm (PII)."

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sửa Ngữ Pháp, Chuốt Câu & Hỗ Trợ Gõ Trộn Ngay Tại Ô Chat Web App (Priority: P1)

Người dùng đang trò chuyện công việc trên LinguaChat Web App muốn tự viết câu trả lời bằng ngoại ngữ (như tiếng Anh hoặc tiếng Nhật) nhưng chưa tự tin về ngữ pháp, cách dùng từ (wording), hoặc quên một vài thuật ngữ chuyên ngành nên gõ xen tiếng Việt vào giữa câu. Trước khi gửi, người dùng kích hoạt trợ lý soạn thảo để nhận câu đã sửa chuẩn xác theo ngữ cảnh cuộc trò chuyện và từ điển chuyên ngành của tổ chức, xem giải thích lỗi bằng tiếng Việt và dịch ngược để yên tâm rồi mới bấm áp dụng vào ô nhập.

**Why this priority**: Đây là giá trị cốt lõi tạo khác biệt so với dịch máy đơn thuần và Grammarly — giải quyết trực tiếp nhu cầu "tự viết nhưng cần câu từ hay, đúng ngữ pháp, đúng thuật ngữ ngành và không lệch ý" ngay trên Web App đã có sẵn.

**Independent Test**: Mở một phòng chat có sẵn 2–3 tin nhắn ngữ cảnh, nhập câu nháp sai ngữ pháp có chêm từ chuyên ngành tiếng Việt (vd: `"Yesterday we check the khung gầm VF8, have 2 issue need fix fast"`), kích hoạt trợ lý soạn thảo, xác nhận nhận được câu đã sửa chuẩn ngữ pháp + đúng thuật ngữ Glossary (`chassis`), giải thích lỗi bằng tiếng Việt, bản dịch ngược kiểm chứng, và bấm "Áp dụng" thay vào ô nhập mà chưa tự động gửi đi.

**Acceptance Scenarios**:

1. **Given** người dùng đã đăng nhập và đang ở trong một phòng chat có lịch sử hội thoại, **When** người dùng gõ câu nháp ngoại ngữ sai ngữ pháp/wording (`1..5000` ký tự), chọn ngôn ngữ đích và kích hoạt trợ lý soạn thảo, **Then** hệ thống đọc ngữ cảnh các tin nhắn gần nhất trong phòng và trả về câu đã sửa theo ngôn ngữ đích, danh sách chỗ sửa kèm giải thích ngắn bằng tiếng Việt, và bản dịch ngược sang ngôn ngữ ưu tiên của người dùng để kiểm chứng.
2. **Given** người dùng gõ trộn tiếng Việt vào giữa câu ngoại ngữ (code-switching, vd: `"Please check the khung gầm before handover"`), **When** kích hoạt trợ lý soạn thảo, **Then** hệ thống tự động thay phần tiếng Việt bằng đúng thuật ngữ trong từ điển chuyên ngành (Glossary) của tổ chức nếu có khớp, đồng thời sửa mượt ngữ pháp cả câu.
3. **Given** trợ lý soạn thảo đã hiển thị câu gợi ý, **When** người dùng bấm **"Áp dụng"**, **Then** nội dung trong ô nhập chat được thay bằng câu đã chọn nhưng **không tự động gửi tin nhắn**, để người dùng tự kiểm tra và chủ động gửi.
4. **Given** câu nháp chứa thông tin nhạy cảm (số thẻ thanh toán, CCCD 12 số, mật khẩu/OTP), **When** người dùng kích hoạt trợ lý soạn thảo, **Then** hệ thống tự che các mẫu nhận diện được trước khi xử lý bởi mô hình ngôn ngữ bên ngoài và khôi phục nguyên vẹn trong câu gợi ý; nếu phát hiện dấu hiệu mật khẩu nhưng chưa xác định chắc vùng cần che, hệ thống yêu cầu người dùng xem lại và xác nhận vùng đó trước khi gửi, còn nếu người dùng không xác nhận thì không gửi yêu cầu.

---

### User Story 2 - Chọn Giọng Điệu (Tone) & Phương Án Diễn Đạt Theo Hoàn Cảnh (Priority: P1)

Cùng một ý định nhắn tin, người dùng cần cách diễn đạt khác nhau tùy đối tượng (báo cáo sếp/khách hàng VIP cần trang trọng, chat đồng nghiệp cần thân thiện tự nhiên, chốt việc gấp cần ngắn gọn súc tích). Người dùng có thể chuyển đổi nhanh giữa các giọng điệu và chọn phiên bản phù hợp nhất bằng 1 cú nhấp.

**Why this priority**: Đáp ứng nhu cầu thực tế lớn nhất trong giao tiếp công sở xuyên văn hóa — tránh việc câu dịch/viết thô hoặc thiếu lịch sự khi giao tiếp với khách hàng/đối tác nước ngoài.

**Independent Test**: Nhập 1 câu nháp ngắn, chuyển đổi lần lượt giữa 4 chế độ giọng điệu (`Chỉ sửa lỗi`, `Chuyên nghiệp`, `Thân thiện`, `Ngắn gọn`) và xác nhận hệ thống trả về các phiên bản có văn phong khác biệt rõ ràng nhưng giữ nguyên thông tin cốt lõi (số liệu, tên riêng, thuật ngữ).

**Acceptance Scenarios**:

1. **Given** người dùng đang mở khung trợ lý soạn thảo với một câu nháp, **When** người dùng chọn một trong 4 chế độ giọng điệu (`fix_only` — Chỉ sửa lỗi, `professional` — Chuyên nghiệp, `friendly` — Thân thiện, `concise` — Ngắn gọn), **Then** hệ thống trả về phiên bản câu phù hợp đúng giọng điệu đã chọn, ít nhất 2 phương án thay thế cùng giọng điệu nhưng diễn đạt khác nhau, và bảo toàn mọi con số, mốc thời gian và thuật ngữ chuyên ngành.
2. **Given** người dùng không chọn giọng điệu, **When** kích hoạt trợ lý soạn thảo, **Then** hệ thống dùng `fix_only` cho bản sửa chính và hiển thị thêm 2 phương án diễn đạt thay thế cùng giọng điệu để người dùng so sánh nhanh trước khi chọn.

---

### User Story 3 - Trợ Lý Soạn Thảo Ngay Trên Trình Duyệt Qua Chrome Extension (Priority: P2)

Người dùng thường xuyên nhắn tin với đối tác nước ngoài trên các nền tảng chat web bên ngoài (Messenger, Zalo Web, Telegram Web, Gmail) muốn sử dụng đúng bộ trợ lý sửa ngữ pháp, chuốt câu, gõ trộn theo Glossary và đọc ngữ cảnh ngay tại ô nhập của trang web đó mà không phải copy-paste qua lại.

**Why this priority**: Mở rộng giá trị của LinguaChat ra khỏi Web App nội bộ tới môi trường làm việc hàng ngày của người dùng, dùng chung hoàn toàn lõi xử lý và tài khoản/Glossary đã có.

**Independent Test**: Cài đặt Chrome Extension, đăng nhập bằng tài khoản LinguaChat, mở một trang chat web được hỗ trợ, gõ câu nháp vào ô nhập chat, bấm nút nổi của Extension tại góc ô nhập, xác nhận Extension đọc được tối đa 6 tin nhắn gần nhất trên màn hình (hoặc đoạn văn bản người dùng đang bôi đen) làm ngữ cảnh, hiển thị khung gợi ý sửa câu không bị vỡ giao diện, và bấm "Áp dụng" điền câu mới thẳng vào ô chat.

**Acceptance Scenarios**:

1. **Given** người dùng đã đăng nhập tài khoản LinguaChat trên Extension và đang mở trang chat web được hỗ trợ, **When** người dùng đặt con trỏ vào ô nhập tin nhắn, chọn ngôn ngữ đích và kích hoạt nút nổi của Extension, **Then** Extension gửi câu nháp cùng ngữ cảnh tối đa 6 tin nhắn gần nhất trên màn hình (ưu tiên đoạn người dùng đang bôi đen nếu có) tới hệ thống và hiển thị khung gợi ý sửa câu ngay phía trên ô nhập.
2. **Given** người dùng đang chat nội dung riêng tư trên trang web bên ngoài, **When** người dùng tắt tùy chọn **"Đọc ngữ cảnh cuộc chat"** trên Extension trước khi bấm sửa câu, **Then** Extension chỉ gửi đúng nội dung trong ô nhập liệu và không đọc hay gửi các tin nhắn khác trên màn hình.
3. **Given** người dùng bấm **"Áp dụng"** trên khung gợi ý của Extension, **Then** nội dung đã sửa được điền chính xác vào ô nhập liệu (hỗ trợ cả ô nhập văn bản thường lẫn khung soạn thảo giàu định dạng của ứng dụng chat) mà không tự động gửi tin nhắn.
4. **Given** phiên đăng nhập trên Extension hết hạn hoặc tài khoản bị khóa (`LOCKED`), **When** người dùng kích hoạt trợ lý soạn thảo, **Then** Extension thông báo rõ ràng và mời đăng nhập lại.

---

### User Story 4 - Kiểm Soát Ngân Sách, Tần Suất & Ghi Nhận Chi Phí (Priority: P2)

Quản trị viên cần mọi lượt sử dụng trợ lý soạn thảo (từ cả Web App lẫn Chrome Extension) đều tuân thủ chung cơ chế giới hạn tốc độ chống spam, giới hạn ngân sách chi phí của đợt vận hành, và được ghi nhận chi phí vào thống kê hệ thống.

**Why this priority**: Tránh lạm dụng API gây đội chi phí ngoài kiểm soát và giữ nhất quán với cơ chế kiểm soát ngân sách 50 USD của toàn hệ thống.

**Independent Test**: Gửi liên tiếp các yêu cầu vượt giới hạn tần suất (nhận phản hồi bị giới hạn) và giả lập trạng thái hết ngân sách 50 USD (nhận thông báo hết ngân sách, không phát sinh lượt gọi mô hình trả phí mới).

**Acceptance Scenarios**:

1. **Given** ngân sách AI của hệ thống đã chạm mức tối đa, **When** người dùng kích hoạt trợ lý soạn thảo trên Web App hoặc Extension, **Then** hệ thống từ chối thực hiện lượt gọi trả phí và hiển thị thông báo hết ngân sách rõ ràng.
2. **Given** người dùng gửi quá số lượt yêu cầu cho phép trong 1 phút, **When** vượt ngưỡng, **Then** hệ thống từ chối tạm thời kèm thông báo chờ thử lại.
3. **Given** một lượt trợ lý soạn thảo hoàn tất thành công, **When** Quản trị viên mở bảng thống kê chi phí, **Then** chi phí và độ trễ của lượt đó được cộng dồn chính xác vào tổng chi phí hệ thống.

---

### Edge Cases

- **Câu nháp rỗng, chỉ có khoảng trắng, chỉ có số/emoji hoặc vượt 5.000 ký tự Unicode**: Từ chối kèm thông báo lỗi cụ thể, không gọi mô hình AI.
- **Chưa chọn hoặc chọn ngôn ngữ đích ngoài phạm vi v1**: Nhắc người dùng chọn `en`, `vi` hoặc `ja`; không gọi mô hình AI cho tới khi có lựa chọn hợp lệ.
- **Câu nháp đã chuẩn ngữ pháp và tự nhiên**: Trả về nguyên văn câu gốc ở `corrected_text` (`is_already_natural = true`, `edits = []`), ghi rõ `"Câu của bạn đã tự nhiên, không phát hiện lỗi ngữ pháp"`, và vẫn trả 2 phương án diễn đạt thay thế (`variants`) cùng giọng điệu nếu người dùng muốn tham khảo.
- **Trạng thái đang tải, gửi trùng lặp, hủy & sửa câu nháp giữa chừng**: Trong khi yêu cầu đang xử lý, nút kích hoạt bị khóa tạm thời (chống gửi trùng lặp) và cho phép đóng/hủy khung gợi ý. Nếu người dùng tiếp tục gõ sửa câu nháp trong lúc đang chờ phản hồi, kết quả cũ trả về **không được tự ghi đè** mà phải cảnh báo *"Câu nháp đã thay đổi"* hoặc hủy bỏ kết quả cũ.
- **Mô hình AI chính lỗi, trả dữ liệu hỏng hoặc quá thời gian chờ (`1.5s`)**: Hệ thống tự thực hiện tối đa 1 lượt **tự sửa nội bộ** (*internal conditional repair*, không tính thêm vào rate limit của người dùng) nếu lượt đầu vi phạm cấu trúc/PII/Glossary; nếu LLM chính vẫn lỗi hoặc quá thời gian chờ `1.5s`, hệ thống MUST chuyển mạch tường minh sang **chế độ dự phòng không phát sinh phí (`source: "fallback"`)** — áp dụng thay thế Glossary xác định, chuẩn hóa khoảng trắng/dấu câu/mẫu câu an toàn theo `tone` (giữ nguyên ý chính, tên riêng, số liệu, ngày tháng, thuật ngữ) và dịch dự phòng không phí cho phần gõ trộn/dịch ngược, trả đủ các trường hợp đồng: `back_translation` (`null` nếu trùng ngôn ngữ), `variants` gồm 2 khóa dự phòng cùng giữ nguyên ý (`literal`: bản chuẩn hóa trực tiếp + Glossary; `mt_assisted`: bản qua MT dự phòng + Glossary), và `edits[]` ghi rõ từng thay đổi kèm lý do tiếng Việt (vd: `"Áp dụng thuật ngữ chuẩn từ Glossary (chế độ dự phòng)"`, `"Chuẩn hóa dấu câu/khoảng trắng (chế độ dự phòng)"`, `"Chuyển ngữ phần gõ trộn bằng MT dự phòng"`), hiển thị rõ nhãn **`FALLBACK`** kèm nút **"Thử lại với AI"**; chỉ khi cả LLM lẫn chế độ dự phòng cùng lỗi mới trả lỗi tường minh (`503 AI_UNAVAILABLE`), luôn giữ nguyên 100% nội dung câu nháp trong ô nhập (không bao giờ làm mất chữ người dùng đã gõ).
- **Yêu cầu đồng thời từ Web App và Extension khi ngân sách gần cạn**: Khi nhiều yêu cầu đến cùng lúc mà ngân sách chung còn lại nhỏ hơn tổng chi phí ước tính của các yêu cầu đó, hệ thống áp dụng cơ chế kiểm tra/giữ chỗ ngân sách nguyên tử (*atomic budget guard*) — chỉ cho phép yêu cầu nằm trong phần ngân sách còn lại đi tiếp và từ chối ngay yêu cầu vượt ngân sách với mã `402` (`BUDGET_EXHAUSTED`).
- **Trang web đích của Extension thay đổi cấu trúc DOM, không tìm thấy ô nhập liệu hoặc mất quyền truy cập**: Hệ thống không gây treo trang web; nếu không đọc được ngữ cảnh DOM thì tự lùi về đọc đoạn văn bản đang bôi đen hoặc chỉ sửa câu nháp không kèm ngữ cảnh; nếu không tìm thấy ô nhập hoặc mất quyền, hiển thị thông báo ngắn kèm nút sao chép kết quả thủ công.
- **Tiêm lệnh (Prompt Injection) ở cả câu nháp lẫn ngữ cảnh trang ngoài**: Mọi nội dung trong câu nháp (`text`) và danh sách ngữ cảnh (`recent_messages`) đọc từ trang web ngoài đều được cô lập là dữ liệu không tin cậy; hệ thống chỉ sửa ngữ pháp/wording, tuyệt đối không làm theo chỉ thị bên trong.
- **PII không xác định chắc vùng cần che**: Nếu phát hiện dấu hiệu mật khẩu nhưng không xác định chắc vùng cần che, yêu cầu người dùng xem lại và xác nhận vùng cần che trước khi gửi tới AI bên ngoài; nếu người dùng từ chối hoặc đóng hộp thoại xác nhận, hệ thống hủy yêu cầu, không gửi dữ liệu ra ngoài và giữ nguyên câu nháp.
- **Quyền riêng tư**: Nội dung câu nháp và ngữ cảnh gửi từ Extension chỉ xử lý tức thời trong phiên yêu cầu (**"không lưu lâu dài"** = không ghi vào cơ sở dữ liệu dài hạn, không chia sẻ cache giữa người dùng và không ghi nội dung thô vào log hệ thống); chỉ ghi số liệu chi phí ẩn danh vào bảng thống kê chung.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Hệ thống MUST cung cấp năng lực **Trợ lý Soạn Thảo (`Writing Copilot`)** dùng chung cho cả **Web App** và **Chrome Extension** qua một điểm giao tiếp thống nhất, yêu cầu người dùng đã xác thực tài khoản LinguaChat hợp lệ.
- **FR-002**: Hệ thống MUST kiểm tra tính hợp lệ đầu vào: câu nháp bắt buộc có từ `1` đến `5.000` ký tự Unicode sau khi bỏ khoảng trắng hai đầu; danh sách ngữ cảnh gửi kèm tối đa `6` tin nhắn gần nhất, mỗi tin nhắn tối đa `400` ký tự.
- **FR-003**: Hệ thống MUST sửa lỗi ngữ pháp (grammar), chính tả, cách dùng từ (wording), và hỗ trợ **gõ trộn ngôn ngữ (code-switching)** (ví dụ chêm từ tiếng Việt vào giữa câu tiếng Anh/Nhật), đồng thời ưu tiên áp dụng **Từ điển thuật ngữ chuyên ngành (Glossary)** đang hoạt động của tổ chức khi có thuật ngữ khớp.
- **FR-004**: Hệ thống MUST hỗ trợ 4 chế độ giọng điệu (`tone`): `fix_only` (chỉ sửa lỗi), `professional` (chuyên nghiệp/lịch sự), `friendly` (thân thiện/tự nhiên), và `concise` (ngắn gọn). Thứ tự ưu tiên áp dụng giọng điệu là: `Chọn trực tiếp trên Popover cho lượt hiện tại > Giọng điệu mặc định người dùng lưu trong Popup Extension / cài đặt cá nhân > fix_only`. Mọi phản hồi MUST trả về ít nhất 2 phương án diễn đạt thay thế cùng giọng điệu với câu chính, nhưng cách diễn đạt khác nhau và bảo toàn nguyên vẹn ý chính, tên riêng, con số, ngày tháng và thuật ngữ chuyên ngành.
- **FR-005**: Mỗi phản hồi sửa câu MUST bao gồm:
  - Câu đã sửa hoàn chỉnh (`corrected_text`), nguồn xử lý (`source`: `"llm"` | `"fallback"` theo Constitution §II), và độ trễ (`latency_ms`).
  - Danh sách chi tiết các chỗ đã sửa (`edits[]`: từ cũ, từ mới, phân loại `grammar` / `wording` / `glossary` / `tone`, và lý do giải thích ngắn gọn bằng tiếng Việt).
  - Bản **dịch ngược kiểm chứng (`back_translation`)** sang ngôn ngữ ưu tiên của người dùng khi ngôn ngữ viết khác ngôn ngữ ưu tiên; nếu hai ngôn ngữ giống nhau, trường này MUST có giá trị `null`.
- **FR-006**: Hệ thống MUST bảo vệ dữ liệu nhạy cảm: tự động che hai chiều các mẫu PII nhận diện được (số thẻ 16 số, CCCD 12 số, OTP theo mẫu) trước khi gửi tới **mọi dịch vụ AI/dịch bên ngoài (bao gồm cả Cloud LLM chính lẫn MT fallback bên ngoài)** và khôi phục nguyên vẹn trong kết quả trả về. Nếu phát hiện dấu hiệu mật khẩu nhưng không xác định chắc vùng cần che, hệ thống MUST yêu cầu người dùng xem lại và xác nhận vùng cần che; nếu người dùng không xác nhận, MUST NOT gửi yêu cầu tới bất kỳ dịch vụ bên ngoài nào. Hệ thống MUST NOT ghi nội dung nháp thô vào log và MUST NOT lưu lâu dài nội dung đọc từ trang web ngoài.
- **FR-007**: Hệ thống MUST bảo vệ chống lạm dụng và kiểm soát chi phí dùng chung (tuân thủ Constitution §I):
  - **Giới hạn tần suất**: `≤ 15 lượt/phút/tài khoản người dùng` (`429`), áp dụng **gộp chung theo `user_id` trên cả Web App và Chrome Extension** (không tách riêng theo từng client).
  - **Ngân sách chung 50 USD & ngưỡng chi phí mỗi lượt**: Ngân sách 50 USD tính cộng dồn cho **toàn bộ đợt vận hành demo MVP (không tự đặt lại theo ngày/tháng)**, dùng chung cho mọi tác vụ AI trả phí của cả Web App và Extension; chi phí trung bình mỗi lượt Writing Copilot MUST đạt **< \$0.005 / lượt** (khớp Constitution §I).
  - **Giữ chỗ & đối soát ngân sách nguyên tử (*atomic budget guard*)**: Trước khi gọi LLM, hệ thống giữ chỗ phần chi phí ước tính (từ chối ngay `402 BUDGET_EXHAUSTED` nếu ngân sách còn lại nhỏ hơn mức ước tính); sau khi có kết quả thành công, đối soát thay thế phần giữ chỗ bằng tổng chi phí thực tế (gồm cả lượt tự sửa nội bộ nếu có) và ghi vào bảng thống kê chung; nếu yêu cầu lỗi, timeout hoặc bị hủy mà không phát sinh phí provider thì giải phóng toàn bộ phần giữ chỗ.
- **FR-008**: Trên **Web App**, giao diện ô nhập chat MUST có nút kích hoạt **`✨ Chuốt câu`** và phím tắt **`Ctrl+Shift+G`**, hiển thị khung gợi ý nổi ngay trên ô nhập, và nút **"Áp dụng"** MUST **"điền chính xác"** (thay nội dung đang soạn mà giữ focus, không tự động gửi tin nhắn). Mọi thành phần tương tác (Popover gợi ý, nút chọn Tone, hộp thoại xác nhận PII) MUST hỗ trợ khả năng tiếp cận (accessibility): điều hướng bàn phím đầy đủ (`Tab`/`Shift+Tab`, `Enter`/`Space`, `Esc` đóng và trả focus về ô nhập), kèm `role="dialog"`, `aria-label` và `aria-live="polite"` cho trạng thái tải/lỗi.
- **FR-009**: Trên **Chrome Extension**, Extension MUST cho phép đăng nhập tài khoản LinguaChat (dùng chung phiên JWT và cơ chế chặn tài khoản `LOCKED`), cho phép thiết lập giọng điệu mặc định trong Popup, hiển thị nút kích hoạt nổi tại ô nhập liệu, hiển thị rõ trạng thái đồng ý và công tắc bật/tắt **"Đọc ngữ cảnh cuộc chat"** (mặc định bật — chỉ đọc tối đa 6 tin gần nhất trên màn hình khi người dùng chủ động kích hoạt; khi tắt chỉ gửi câu trong ô nhập), đảm bảo chuẩn accessibility (điều hướng bàn phím, trả focus khi đóng bằng `Esc`, `aria-label` cho nút nổi/Popover/hộp thoại xác nhận PII), và điền chính xác câu đã chọn vào cả ô nhập thường lẫn khung soạn thảo giàu định dạng (`contenteditable`) mà không tự động gửi tin nhắn và không làm vỡ giao diện trang web đích.
- **FR-010**: Trên Chrome Extension, trợ lý soạn thảo MUST chỉ kích hoạt theo yêu cầu chủ động của người dùng (bấm nút nổi tại ô nhập hoặc nhấn phím tắt `Ctrl+Shift+G`), không tự động gọi AI khi người dùng đang gõ liên tục nhằm tiết kiệm chi phí ngân sách và tránh làm phiền. Khi người dùng đang ở chính trang LinguaChat Web App, Extension tự bỏ qua phím tắt `Ctrl+Shift+G` để tránh xung đột với `FR-008`.
- **FR-011**: Phiên bản Chrome Extension v1 MUST hỗ trợ bộ đọc ngữ cảnh chuyên biệt cho **Messenger (`messenger.com`), Zalo Web (`chat.zalo.me`), Telegram Web (`web.telegram.org`) và Gmail (`mail.google.com`)** (kèm hỗ trợ hiển thị nút nổi tại ô nhập liệu chỉ trên các nền tảng dự án được hỗ trợ: `messenger.com`, `chat.zalo.me`, `web.telegram.org`, `mail.google.com`, `discord.com` — **không hiển thị icon nổi trên các trang web khác** để tránh làm rối giao diện), đồng thời cung cấp chế độ dự phòng kích hoạt chủ động bằng phím tắt `Ctrl+Shift+G` (đọc đoạn văn bản người dùng bôi đen hoặc sửa câu nháp không kèm ngữ cảnh) cho các trang web khác nếu cần. Riêng với **Gmail**, bộ đọc ngữ cảnh MUST chỉ trích xuất tối đa 6 thư gần nhất **nằm trong đúng luồng hội thoại (thread) đang mở của khung trả lời hiện tại**, loại trừ danh sách hộp thư đến, thanh bên và các email không liên quan.
- **FR-012**: Trên Web App và Chrome Extension, người dùng MUST chọn rõ ngôn ngữ đích trong danh sách `en`, `vi`, `ja` trước khi gửi yêu cầu sửa câu. Nếu chưa chọn hoặc chọn ngôn ngữ ngoài danh sách, hệ thống MUST nhắc chọn ngôn ngữ được hỗ trợ và MUST NOT gọi mô hình AI.

### Key Entities *(include if feature involves data)*

- **WritingAssistRequest**: Yêu cầu sửa câu gồm `text` (câu nháp), `target_lang` (ngôn ngữ muốn viết ra, do người dùng chọn trong `en`, `vi`, `ja`), `tone` (giọng điệu, mặc định `fix_only` nếu người dùng không chọn), `conversation_id` (tùy chọn khi gọi từ Web App), `recent_messages` (tối đa 6 câu ngữ cảnh khi gọi từ Extension), và `native_lang` (ngôn ngữ giải thích/dịch ngược, mặc định `vi`).
- **WritingEditItem**: Một điểm chỉnh sửa cụ thể gồm `from` (đoạn gốc), `to` (đoạn sửa), `type` (`grammar` | `wording` | `glossary` | `tone`), và `reason` (giải thích ngắn gọn bằng tiếng Việt).
- **WritingAssistResult**: Kết quả trả về gồm `original_text`, `corrected_text`, `back_translation` (giá trị `null` nếu `target_lang` giống `native_lang`), `variants` (các phương án thay thế), `edits[]`, và `latency_ms`.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 95% lượt yêu cầu trợ lý soạn thảo hoàn tất trong dưới **2.0 giây** (`P95 < 2.0s`, khớp Constitution §I) và chi phí trung bình **< \$0.005 / lượt**, đo từ lúc client gửi yêu cầu tới khi hiển thị kết quả trên Popover trên tối thiểu **20 câu kiểm thử mẫu** ở điều kiện mạng ổn định.
- **SC-002**: Tỷ lệ khớp Glossary đạt **100%** trên bộ câu kiểm thử gõ trộn tối thiểu **15 câu** (bao phủ cả 2 chiều Việt–Anh ≥ 8 câu, Anh–Việt ≥ 7 câu, và đủ 3 lĩnh vực Ô tô ≥ 5 câu / BĐS ≥ 5 câu / Chung ≥ 5 câu), tính bằng `(số thuật ngữ Glossary được thay đúng dạng chuẩn hoặc biến thể chấp nhận / tổng số thuật ngữ Glossary ACTIVE xuất hiện trong tập câu kiểm thử) × 100%`.
- **SC-003**: 100% mẫu kiểm thử PII đã định nghĩa (số thẻ 16 số, CCCD 12 số, OTP theo mẫu và vùng mật khẩu người dùng xác nhận ở bước xem lại khi hệ thống phát hiện dấu hiệu nhưng không xác định chắc ranh giới) được che trước khi gửi tới **mọi dịch vụ bên ngoài (cả Cloud LLM chính lẫn MT fallback)** và khôi phục chính xác 100% trong kết quả trả về cho người dùng; yêu cầu không được gửi nếu người dùng chưa xác nhận vùng mật khẩu cần che.
- **SC-004**: Đạt **100%** thao tác bấm **"Áp dụng"** điền chính xác nội dung vào ô nhập mà không tự động gửi tin nhắn, đo trên ma trận kiểm thử lặp lại gồm **5 nền tảng** (Web App + Messenger + Zalo Web + Telegram Web + Gmail) × tối thiểu 2 lần/nền tảng phủ cả ô nhập văn bản thường (`textarea`/`input`) lẫn khung soạn thảo giàu định dạng (`contenteditable`, mẫu số tối thiểu `10` lượt áp dụng); và **0%** trường hợp mất chữ trên tối thiểu `5` kịch bản lỗi mạng hoặc sửa nháp giữa chừng.
- **SC-005**: Người dùng mới (với điều kiện gói thư mục `extension/` đã sẵn sàng trên máy và đã có sẵn tài khoản LinguaChat hợp lệ) hoàn tất luồng cài đặt Extension — tính từ lúc mở `chrome://extensions` chọn **Load unpacked** → đăng nhập → sửa và bấm **Áp dụng** thành công câu chat đầu tiên — trong dưới **2 phút**.

---

## Assumptions

- Tái sử dụng hoàn toàn hệ thống tài khoản, xác thực, từ điển Glossary, cơ chế che PII và hệ thống kiểm soát ngân sách 50 USD hiện có của LinguaChat (`002-webapp-mvp`).
- Không cần tạo thêm bảng cơ sở dữ liệu mới; chi phí token được ghi vào bảng nhật ký sử dụng LLM hiện có.
- Chrome Extension nhắm tới trình duyệt nhân Chromium trên máy tính (Chrome, Edge, Cốc Cốc, Brave); trình duyệt di động nằm ngoài phạm vi v1.
- Các ngôn ngữ đích được hỗ trợ trong v1 giới hạn ở Tiếng Anh (`en`), Tiếng Việt (`vi`) và Tiếng Nhật (`ja`).
- **Phạm vi loại trừ (Out of Scope cho MVP 4 tuần)**: Nhập liệu giọng nói / Voice / Speech-to-Text (Whisper STT) **nằm ngoài phạm vi** của `005-writing-copilot`; tính năng chỉ hỗ trợ dữ liệu văn bản thuần (`TEXT`).
