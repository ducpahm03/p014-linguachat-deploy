# Feature Specification: Làm Giàu Ngữ Nghĩa Từ Vựng Cho AI Qua Nguồn Từ Điển Mở (AI Dictionary Enrichment)

**Feature Branch**: `006-ai-dictionary-enrichment`

**Created**: 2026-12-03

**Status**: Approved (2026-12-03)

## Clarifications

### Session 2026-12-03
- **Q1 (`FR-003` — Chiến lược chọn từ & giới hạn mỗi lượt)**: Hệ thống nên chọn từ/cụm từ nào để tra từ điển mở và giới hạn tối đa bao nhiêu mục từ trên mỗi lượt yêu cầu? → **Chọn Phương án A**: Ưu tiên từ/cụm từ gõ trộn (code-switching) trước, sau đó đến từ ghép / từ khóa thực từ dài hơn `2` ký tự chưa khớp Glossary (loại bỏ hư từ và từ phổ thông cơ bản), giới hạn tối đa **`3` mục từ / lượt yêu cầu**.
- **Q2 (`FR-005` — Ngân sách timeout & Cache TTL)**: Giới hạn thời gian chờ tối đa cho bước gọi từ điển ngoài và thời hạn lưu đệm (TTL) là bao lâu? → **Chọn Phương án A**: Tổng thời gian chờ tối đa cho bước tra từ điển trên mỗi lượt là **`300ms`** (tra song song); lưu đệm mục từ hợp lệ trong **`24` giờ** (`86.400s`) và lưu đệm trạng thái mục từ không tồn tại (`404` / `exists: false`) trong **`1` giờ** (`3.600s`).
- **Q3 (`FR-008` — Ghi công giấy phép CC BY-SA 4.0)**: Thông tin ghi công nguồn dữ liệu mở được thể hiện ở đâu trong phạm vi `1A`? → **Chọn Phương án A**: Ghi công đầy đủ trong tài liệu dự án (`README.md` / tài liệu kiến trúc) VÀ đính kèm trường metadata nguồn tham khảo (`dictionary_source: "dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"`) trong phản hồi nội bộ của tầng dịch vụ AI khi lượt xử lý thực sự có sử dụng mục từ từ từ điển mở.
- **Q: Khi máy chủ công khai `dict.minhqnd.com` hiện đang ngừng hoạt động (`402 DEPLOYMENT_DISABLED`), hệ thống nên kết nối nguồn từ điển `minhqnd/dictionary` theo phương án nào để đảm bảo tra cứu hoạt động thực tế khi chạy demo?** → **A: Chọn Phương án A (Hybrid)** — Ưu tiên tra cứu trực tiếp trên gói dữ liệu từ điển mở `dictionary.db` tải sẵn tại chỗ từ GitHub Releases của `minhqnd/dictionary` (không lưu vào kho mã nguồn Git, tốc độ `< 5ms`), và tự động dự phòng sang gọi dịch vụ trực tuyến qua địa chỉ cấu hình được (timeout `300ms`, lưu đệm `24` giờ cho mục từ hợp lệ / `1` giờ cho mục từ không tồn tại) khi môi trường chưa tải gói dữ liệu tại chỗ.

**Input**: User description: "Tích hợp API từ điển mở đa ngôn ngữ (minhqnd/dictionary - dict.minhqnd.com) ở tầng dịch vụ AI để bổ trợ ngữ nghĩa từ vựng cho AI khi dịch tin nhắn (bổ sung nghĩa cho từ hiếm/đa nghĩa chưa có trong Glossary) và hỗ trợ Writing Copilot; kết nối qua nguồn trực tuyến kèm lưu đệm tốc độ cao, giới hạn thời gian chờ ngắn và bỏ qua an toàn (fail-open) nếu lỗi hoặc chậm."

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Bổ Trợ Ngữ Nghĩa Từ Hiếm & Đa Nghĩa Khi Dịch Tin Nhắn Thời Gian Thực (Priority: P1)

Khi người dùng gửi tin nhắn hội thoại có chứa từ ghép tiếng Việt đặc thù, từ ít gặp hoặc từ đa nghĩa chưa được định nghĩa trong Từ điển chuyên ngành của tổ chức (Glossary), hệ thống tự động tra cứu nghĩa chuẩn, từ loại và bản dịch tham khảo từ nguồn từ điển mở để cung cấp thêm ngữ cảnh từ vựng cho mô hình AI trước khi dịch. Nếu từ vựng đã có trong Glossary của tổ chức, thuật ngữ của tổ chức luôn được ưu tiên tuyệt đối.

**Why this priority**: Giải quyết trực tiếp bài toán dịch sai hoặc dịch sát chữ (word-by-word) đối với các từ ghép tiếng Việt và từ đa nghĩa nằm ngoài danh mục Glossary doanh nghiệp, nâng độ chính xác bản dịch mà không bắt quản trị viên phải nhập tay hàng trăm nghìn từ thông dụng.

**Independent Test**: Gửi một tin nhắn chứa từ ghép/từ đa nghĩa chưa có trong Glossary của phòng chat và một thuật ngữ đã có trong Glossary; xác nhận AI nhận được gợi ý nghĩa từ nguồn từ điển mở cho từ chưa có trong Glossary, đồng thời vẫn giữ nguyên 100% thuật ngữ chuẩn của tổ chức cho từ đã có trong Glossary.

**Acceptance Scenarios**:

1. **Given** tin nhắn đầu vào chứa từ hoặc cụm từ chưa xuất hiện trong Glossary đang hoạt động của tổ chức, **When** hệ thống chuẩn bị ngữ cảnh dịch tin nhắn sang ngôn ngữ đích, **Then** hệ thống tra cứu nguồn từ điển mở và bổ sung bản dịch tham khảo cùng định nghĩa ngắn gọn, từ loại phù hợp ngôn ngữ nguồn–đích vào ngữ cảnh hỗ trợ AI dịch câu.
2. **Given** tin nhắn đầu vào chứa một thuật ngữ đã được định nghĩa trong Glossary đang hoạt động của tổ chức và từ đó cũng tồn tại trong nguồn từ điển mở với nghĩa thông thường khác, **When** hệ thống tổng hợp ngữ cảnh dịch, **Then** thuật ngữ trong Glossary của tổ chức luôn được áp dụng bắt buộc và không bị ghi đè hay gây nhiễu bởi nghĩa thông thường từ từ điển mở.
3. **Given** một mục từ vựng vừa được hệ thống tra cứu thành công trước đó trong thời hạn lưu đệm, **When** một tin nhắn tiếp theo xuất hiện lại cùng mục từ và cặp ngôn ngữ đó, **Then** hệ thống lấy ngay kết quả từ bộ nhớ đệm nội bộ trong dưới `10ms` mà không phát sinh lượt gọi lặp lại ra nguồn bên ngoài.

---

### User Story 2 - Hỗ Trợ Gõ Trộn & Chuốt Từ Vựng Cho Trợ Lý Soạn Thảo Writing Copilot (Priority: P1)

Khi người dùng soạn câu nháp trên Trợ lý Soạn thảo (Writing Copilot) có chêm từ tiếng Việt vào giữa câu ngoại ngữ (code-switching) hoặc dùng từ chưa tự nhiên mà từ đó không nằm trong Glossary của tổ chức, hệ thống tra cứu bản dịch chuẩn, từ đồng nghĩa và ví dụ minh họa từ nguồn từ điển mở để giúp AI chọn từ (`wording`) tự nhiên hơn và giải thích lý do chỉnh sửa bằng tiếng Việt rõ ràng hơn.

**Why this priority**: Tăng trực tiếp chất lượng sửa từ và chuyển ngữ gõ trộn cho người dùng Writing Copilot đối với vốn từ vựng đời sống và công sở phổ thông nằm ngoài Glossary chuyên ngành hẹp.

**Independent Test**: Nhập câu nháp gõ trộn Anh–Việt trên Writing Copilot chứa cụm từ tiếng Việt phổ thông không có trong Glossary (ví dụ: `"We need to đối chiếu these invoices before Friday"`), kích hoạt trợ lý soạn thảo và xác nhận câu gợi ý dùng đúng từ tiếng Anh chuẩn xác theo ngữ cảnh (`reconcile` / `cross-check`) kèm giải thích tiếng Việt hợp lý.

**Acceptance Scenarios**:

1. **Given** người dùng gửi câu nháp gõ trộn ngôn ngữ lên Writing Copilot chứa từ/cụm từ tiếng Việt chưa có trong Glossary của tổ chức, **When** hệ thống chuẩn bị ngữ cảnh cho trợ lý soạn thảo, **Then** hệ thống tra cứu bản dịch tương ứng sang ngôn ngữ đích (`en`, `vi`, `ja`) và từ đồng nghĩa liên quan để cung cấp cho AI chuốt câu và giải thích lỗi.
2. **Given** mô hình AI chính của Writing Copilot gặp sự cố hoặc quá thời gian chờ phải chuyển sang chế độ dự phòng không phát sinh phí (`source: "fallback"`), **When** câu nháp có chứa từ gõ trộn khớp với mục từ đã tra được từ từ điển mở, **Then** hệ thống có thể tận dụng bản dịch mục từ đó để hỗ trợ chuyển ngữ phần gõ trộn rõ ràng hơn bên cạnh Glossary của tổ chức.

---

### User Story 3 - Bỏ Qua An Toàn (Fail-Open) & Giữ Vững Độ Trễ Khi Nguồn Ngoài Chậm Hoặc Lỗi (Priority: P2)

Khi nguồn từ điển mở bên ngoài phản hồi chậm vượt ngân sách thời gian chờ cho phép, trả lỗi kết nối, giới hạn truy cập hoặc không tìm thấy mục từ (`404`), hệ thống tự động bỏ qua bước làm giàu từ điển cho lượt đó và tiếp tục dịch hoặc chuốt câu bình thường bằng Glossary nội bộ và mô hình AI hiện có, không làm gián đoạn cuộc trò chuyện của người dùng.

**Why this priority**: Từ điển mở là nguồn dữ liệu bổ trợ bên ngoài không có cam kết SLA doanh nghiệp; sự cố từ nguồn này tuyệt đối không được kéo sập hoặc làm chậm luồng dịch thời gian thực của LinguaChat.

**Independent Test**: Giả lập nguồn từ điển bên ngoài ngừng phản hồi (timeout) hoặc trả mã lỗi máy chủ (`500`/`429`/`404`), gửi tin nhắn dịch và yêu cầu Writing Copilot, xác nhận cả hai luồng vẫn trả kết quả thành công đúng hạn (`P95 < 2.0s`) và không hiển thị lỗi từ điển cho người dùng cuối.

**Acceptance Scenarios**:

1. **Given** nguồn từ điển mở không phản hồi trong giới hạn thời gian chờ cho phép hoặc trả lỗi kết nối/máy chủ, **When** người dùng gửi tin nhắn cần dịch hoặc yêu cầu Writing Copilot, **Then** hệ thống tự hủy lượt tra cứu ngoài, ghi nhận trạng thái bỏ qua an toàn vào nhật ký vận hành nội bộ, và hoàn tất bản dịch/gợi ý bình thường trong ngân sách `P95 < 2.0s`.
2. **Given** từ cần tra cứu là từ lóng mới, từ viết tắt nội bộ hoặc từ không tồn tại trong nguồn từ điển mở (`exists: false`), **When** nhận phản hồi không tìm thấy, **Then** hệ thống lưu đệm ngắn hạn trạng thái "không có mục từ" để tránh gọi lặp lại vô ích cho cùng từ đó và tiếp tục dịch bình thường bằng mô hình AI.

---

### User Story 4 - Bảo Vệ Dữ Liệu Nhạy Cảm & Tuân Thủ Ghi Công Giấy Phép Mở (Priority: P2)

Hệ thống đảm bảo không gửi thông tin định danh cá nhân (PII), mã bí mật, con số nhạy cảm hay toàn bộ câu hội thoại riêng tư ra nguồn từ điển bên ngoài; đồng thời thực hiện đầy đủ nghĩa vụ ghi công nguồn dữ liệu mở theo giấy phép Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0).

**Why this priority**: Tuân thủ nghiêm ngặt nguyên tắc Quyền riêng tư hội thoại (Constitution §IV) và tính hợp pháp về bản quyền dữ liệu mở khi đưa vào sản phẩm.

**Independent Test**: Gửi tin nhắn chứa số thẻ thanh toán, số CCCD, mã OTP, địa chỉ email, đường dẫn URL và tên dự án nội bộ kèm từ vựng thông thường; kiểm tra nhật ký truy vấn gửi ra nguồn từ điển ngoài chỉ chứa các từ vựng đơn lẻ đã lọc sạch PII/số liệu, và kiểm tra thông tin ghi công nguồn dữ liệu xuất hiện đúng quy định.

**Acceptance Scenarios**:

1. **Given** tin nhắn hoặc câu nháp chứa thông tin nhạy cảm (số thẻ, CCCD, OTP, mật khẩu, email, số điện thoại, thẻ giữ chỗ `<CARD_1>`, `<CCCD_1>`, `<SECRET_1>`) hoặc chuỗi số/URL, **When** hệ thống trích xuất ứng viên từ vựng để tra từ điển mở, **Then** 100% các thành phần nhạy cảm, thẻ giữ chỗ, URL và chữ số đều bị loại bỏ hoàn toàn và không bao giờ được gửi trong yêu cầu tra cứu ra bên ngoài.
2. **Given** hệ thống tích hợp dữ liệu từ nguồn từ điển mở phát hành theo giấy phép CC BY-SA 4.0, **When** kiểm tra sản phẩm và tài liệu công bố, **Then** thông tin ghi công tác giả (`@minhqnd`) và liên kết nguồn gốc (`https://dict.minhqnd.com`) được cung cấp đầy đủ theo quy định đã chốt.

---

### Edge Cases

- **Tin nhắn dài chứa rất nhiều từ mới**: Hệ thống chỉ chọn tra cứu tối đa theo hạn mức số mục từ trên mỗi lượt yêu cầu (ưu tiên cụm từ ghép / từ gõ trộn / từ khóa mang nghĩa chính) thay vì tra toàn bộ từng từ trong câu gây nghẽn mạng và tràn ngữ cảnh AI.
- **Khác biệt chuẩn dấu thanh tiếng Việt (`hoá` ↔ `hóa`, `kì` ↔ `kỳ`) và chữ hoa/thường**: Chuẩn hóa từ khóa tra cứu về chữ thường và dạng dấu thống nhất trước khi kiểm tra bộ nhớ đệm để hai cách gõ cùng một từ dùng chung một mục lưu đệm (tăng tỷ lệ trúng bộ nhớ đệm).
- **Từ đa nghĩa có quá nhiều định nghĩa hoặc ngôn ngữ không liên quan**: Một mục từ trong từ điển mở có thể chứa hàng chục định nghĩa và bản dịch sang nhiều ngôn ngữ khác nhau; hệ thống chỉ lọc đúng cặp ngôn ngữ nguồn–đích đang cần và rút gọn tối đa số nghĩa tiêu biểu để giữ ngữ cảnh đưa vào AI ngắn gọn, tiết kiệm chi phí token.
- **Tin nhắn chỉ gồm emoji, con số, đường dẫn hoặc ngôn ngữ không xác định (`und`)**: Bỏ qua hoàn toàn bước tra cứu từ điển mở (`0` lượt gọi ra ngoài).
- **Nội dung từ điển chứa ký tự lạ hoặc chuỗi có dạng chỉ thị (Prompt Injection từ dữ liệu ngoài)**: Mọi nội dung định nghĩa và ví dụ lấy từ nguồn từ điển bên ngoài đều được làm sạch độ dài và cô lập như dữ liệu tham khảo thuần túy, không cho phép can thiệp vào chỉ thị điều khiển của AI.
- **Tin nhắn đã trúng bộ nhớ đệm bản dịch toàn câu hoặc bản sửa HITL của con người**: Trả kết quả ngay lập tức theo luồng ưu tiên sẵn có mà không gọi bước tra cứu từ điển mở.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Hệ thống MUST cung cấp năng lực **Làm giàu ngữ nghĩa từ điển mở (`Dictionary Enrichment`)** dùng chung ở tầng dịch vụ AI cho cả **Luồng dịch tin nhắn thời gian thực** và **Trợ lý soạn thảo (`Writing Copilot`)**, đóng vai trò nguồn tham khảo bổ trợ sau **Từ điển chuyên ngành của tổ chức (`Glossary`)**.
- **FR-002**: Hệ thống MUST đảm bảo thứ tự ưu tiên ngữ nghĩa nghiêm ngặt: `Bản sửa con người (HITL Override) > Từ điển chuyên ngành của tổ chức (Glossary ACTIVE) > Mục từ tham khảo từ Từ điển mở`. Mọi từ/cụm từ đã khớp với Glossary đang hoạt động của tổ chức MUST NOT bị ghi đè hoặc mâu thuẫn bởi dữ liệu từ điển mở.
- **FR-003**: Trước khi tra cứu nguồn từ điển mở, hệ thống MUST trích xuất có chọn lọc các ứng viên từ/cụm từ từ văn bản đã che PII theo thứ tự ưu tiên: (1) các từ/cụm từ gõ trộn khác ngôn ngữ (code-switching) chưa khớp Glossary, tiếp theo (2) các từ ghép hoặc từ khóa thực từ có độ dài trên `2` ký tự chưa khớp Glossary (bỏ qua hư từ và từ phổ thông cơ bản), với giới hạn cứng tối đa **`3` mục từ trên mỗi lượt yêu cầu**.
- **FR-004**: Với mỗi mục từ tra cứu được, hệ thống MUST lọc đúng cặp ngôn ngữ nguồn (`source_lang`) và ngôn ngữ đích (`target_lang`), chỉ trích xuất tối đa `3` bản dịch tương ứng, từ loại (`≤ 40` ký tự), tối đa `2` định nghĩa ngắn gọn (`≤ 120` ký tự/định nghĩa) và tối đa `3` từ đồng nghĩa tiêu biểu (nếu có) để giữ gọn dung lượng ngữ cảnh đưa vào mô hình AI và đảm bảo tổng chi phí trung bình vẫn đạt **< \$0.005 / lượt** (Constitution §I).
- **FR-005**: Hệ thống MUST hỗ trợ kết nối nguồn dữ liệu từ điển mở theo mô hình **Kết hợp linh hoạt (`Hybrid`)**:
  - **Chế độ ưu tiên tại chỗ (`Local Dataset`)**: Khi tệp dữ liệu từ điển mở đã được tải về môi trường dịch vụ AI, hệ thống đọc trực tiếp ở chế độ chỉ đọc (`read-only`) với độ trễ mỗi lượt tra **< 5ms** mà không phát sinh gọi mạng ra ngoài.
  - **Chế độ dự phòng trực tuyến (`Remote Lookup` + `Cache`)**: Khi chưa có tệp dữ liệu tại chỗ, hệ thống tra cứu qua địa chỉ dịch vụ từ điển trực tuyến cấu hình được với giới hạn tổng thời gian chờ cứng tối đa **`300ms`** (thực hiện song song cho tối đa `3` ứng viên) và lưu đệm kết quả công khai để đạt tốc độ truy xuất đệm **< 10ms** (Constitution §I), với thời hạn lưu đệm **`24` giờ** cho mục từ hợp lệ và **`1` giờ** cho mục từ không tồn tại (`exists: false`).
- **FR-006**: Hệ thống MUST vận hành theo cơ chế **Bỏ qua an toàn (`Fail-Open`)**: khi nguồn từ điển mở quá thời gian chờ, lỗi mạng, trả mã lỗi máy chủ hoặc bị giới hạn tần suất, hệ thống MUST hủy ngay yêu cầu tra cứu từ điển đó, ghi nhận sự kiện vào nhật ký kỹ thuật và tiếp tục hoàn tất bản dịch / gợi ý soạn thảo bình thường mà không trả lỗi cho người dùng và không ảnh hưởng tới cơ chế chuyển mạch `source: "fallback"` của mô hình AI chính (Constitution §II).
- **FR-007**: Hệ thống MUST tuân thủ nguyên tắc **Bảo mật & Quyền riêng tư Ephemeral** (Constitution §IV):
  - Chỉ gửi ứng viên từ/cụm từ đơn lẻ (tối đa `64` ký tự), tuyệt đối MUST NOT gửi nguyên câu hội thoại dài, thẻ giữ chỗ PII (`<CARD_*>`, `<CCCD_*>`, `<SECRET_*>`), chữ số định danh, email, số điện thoại, đường dẫn URL hay mã thông báo bí mật ra nguồn từ điển ngoài.
  - Khóa lưu đệm từ điển chỉ lưu theo từ vựng công khai đã chuẩn hóa và cặp ngôn ngữ, không gắn với định danh người dùng hay nội dung hội thoại riêng tư.
- **FR-008**: Hệ thống MUST tuân thủ điều kiện giấy phép dữ liệu mở **CC BY-SA 4.0** của nguồn từ điển `dict.minhqnd.com` bằng cách: (1) ghi công rõ tác giả `@minhqnd` kèm liên kết gốc `https://dict.minhqnd.com` trong tài liệu chính thức của dự án (`README.md` / tài liệu kiến trúc), và (2) trả kèm trường metadata nguồn tham khảo (`dictionary_source: "dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"`) trong phản hồi nội bộ của tầng dịch vụ AI mỗi khi lượt xử lý thực sự sử dụng ít nhất `1` mục từ từ từ điển mở (trả `null` nếu không sử dụng).

### Key Entities *(include if feature involves data)*

- **LexicalCandidate**: Ứng viên từ hoặc cụm từ ngắn đã được chuẩn hóa chữ thường, chuẩn hóa dấu tiếng Việt và lọc sạch PII/số liệu/URL, chưa có trong Glossary của tổ chức và cần tra cứu nghĩa bổ trợ.
- **DictionaryEntry**: Kết quả ngữ nghĩa đã rút gọn cho một cặp ngôn ngữ gồm: từ gốc (`word`), ngôn ngữ nguồn (`source_lang`), ngôn ngữ đích (`target_lang`), danh sách từ dịch tương ứng (`translations`), từ loại (`part_of_speech`), định nghĩa ngắn (`definitions`), từ đồng nghĩa (`synonyms`) và thông tin nguồn dữ liệu (`attribution_source`).
- **DictionaryLookupTelemetry**: Thông tin vận hành nội bộ cho mỗi lượt làm giàu từ vựng gồm số ứng viên trích xuất (`candidates_extracted`), số mục từ khớp nghĩa (`entries_matched`), số từ đọc tại chỗ (`local_hits`), số từ trúng bộ nhớ đệm (`cache_hits`), số từ gọi ngoài (`remote_lookups`), trạng thái bỏ qua an toàn nếu thiếu tệp tại chỗ kèm lỗi/quá hạn nguồn ngoài (`degraded: true/false`), và độ trễ bước làm giàu (`enrichment_latency_ms`).

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: **95%** lượt dịch tin nhắn thời gian thực và lượt yêu cầu Writing Copilot khi bật tính năng làm giàu từ điển vẫn hoàn tất trọn vẹn trong dưới **2.0 giây** (`P95 < 2.0s`) với chi phí trung bình **< \$0.005 / lượt** (tuân thủ Constitution §I), kể cả trong kịch bản nguồn từ điển ngoài phản hồi chậm hoặc ngừng hoạt động.
- **SC-002**: Tỷ lệ khớp **Từ điển chuyên ngành của tổ chức (`Glossary`)** duy trì đạt **≥ 90%** trên bộ kiểm thử dịch chung và **100%** không xảy ra trường hợp mục từ từ điển mở ghi đè sai lên thuật ngữ Glossary đang hoạt động của tổ chức trên bộ câu kiểm thử xung đột nghĩa (tối thiểu `15` cặp câu kiểm thử).
- **SC-003**: Trên bộ câu kiểm thử chứa từ ghép tiếng Việt / từ gõ trộn nằm ngoài Glossary doanh nghiệp (tối thiểu `20` mẫu kiểm thử), ít nhất **85%** trường hợp trích xuất và cung cấp đúng nghĩa/từ dịch mục tiêu từ nguồn từ điển mở vào ngữ cảnh AI, giúp bản dịch đạt ngưỡng chất lượng **BLEU ≥ 0.65** (Constitution §I).
- **SC-004**: **100%** kịch bản kiểm thử chứa dữ liệu nhạy cảm (số thẻ 16 số, CCCD 12 số, OTP, email, URL, chuỗi số) xác nhận **0%** dữ liệu nhạy cảm hoặc câu hội thoại nguyên văn bị rò rỉ trong tham số gọi ra nguồn từ điển ngoài; và **100%** lượt tra cứu trúng bộ nhớ đệm phản hồi trong **< 10ms**.
- **SC-005**: **100%** kịch bản giả lập thiếu tệp dữ liệu tại chỗ đồng thời lỗi nguồn từ điển trực tuyến (quá thời gian chờ, lỗi kết nối, mã `402`/`404`/`429`/`500`) đều chuyển qua cơ chế bỏ qua an toàn (`Fail-Open`) thành công với **0%** lỗi `500` trả về cho người dùng cuối.

---

## Assumptions

- Phạm vi phiên bản này (`1A`) tập trung hoàn toàn ở **tầng dịch vụ AI** để làm giàu ngữ cảnh cho luồng dịch tin nhắn và Writing Copilot; việc xây dựng khung tra từ trực tiếp hoặc nút nghe phát âm (TTS) trên giao diện người dùng nằm ngoài phạm vi và có thể mở rộng ở phiên bản sau.
- Nguồn dữ liệu từ điển mở hoạt động theo cơ chế **Hybrid**: cung cấp công cụ tải tự động tệp dữ liệu phát hành chính thức (`dictionary.db` từ `minhqnd/dictionary` Releases, được loại trừ khỏi kho mã nguồn Git) để chạy độc lập ngay tại dịch vụ AI, đồng thời vẫn hỗ trợ cấu hình địa chỉ dịch vụ trực tuyến qua biến môi trường (không yêu cầu khóa bí mật API Key) làm phương án dự phòng hoặc kết nối tới máy chủ từ điển nội bộ.
- Không tạo thêm bảng lưu trữ mới trong cơ sở dữ liệu quan hệ chính; toàn bộ dữ liệu đệm mục từ được lưu tạm thời trên hạ tầng bộ nhớ đệm hiện có của hệ thống.
- Tái sử dụng hoàn toàn bộ lọc che thông tin nhạy cảm (PII Masking), bộ nhận diện ngôn ngữ nhanh, kho Glossary doanh nghiệp và cơ chế kiểm soát ngân sách hiện có của LinguaChat.
