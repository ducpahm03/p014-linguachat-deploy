# LinguaChat — Chrome Extension Manifest V3 (`005-writing-copilot`)

Tiện ích mở rộng **AI Writing Copilot** giúp bạn sửa ngữ pháp, chuốt câu, gõ trộn Anh–Việt ép đúng từ điển Glossary và che PII ngay trên **Messenger, Zalo Web, Telegram Web, Gmail** và mọi trang web khác — dùng chung tài khoản, Glossary và ngân sách `50 USD` với Web App LinguaChat.

---

## 1. Hướng dẫn cài đặt (`Load unpacked` trên Chrome / Edge / Cốc Cốc / Brave)

### Điều kiện tiên quyết
- Đã có sẵn thư mục `extension/` trên máy (`d:\AI\P-014\extension`).
- Đã có tài khoản LinguaChat hợp lệ (vd: `user_vi@linguachat.local` / `User@1234`).
- Backend NestJS đang chạy tại `http://localhost:3000` (hoặc Production URL trên Render).

### Các bước cài đặt
1. Mở trình duyệt Chromium và truy cập địa chỉ: `chrome://extensions`
2. Bật công tắc **Developer mode (Chế độ dành cho nhà phát triển)** ở góc trên bên phải.
3. Bấm **Load unpacked (Tải tiện ích đã giải nén)** → chọn thư mục **`d:\AI\P-014\extension`**.
4. Ghim biểu tượng **LinguaChat Copilot (`LC`)** lên thanh công cụ trình duyệt → bấm vào biểu tượng → nhập địa chỉ Backend (`http://localhost:3000`), email & mật khẩu → bấm **Đăng nhập**.
5. Mở **Messenger / Zalo Web / Telegram Web / Gmail**, đặt con trỏ vào ô nhập tin nhắn → bấm nút nổi **`✨ LC`** (hoặc nhấn **`Ctrl+Shift+G`**) → chọn ngôn ngữ đích (`EN` / `VI` / `JA`) → bấm **Phân tích** → bấm **Áp dụng** (điền thẳng vào ô nhập mà **không tự gửi tin**).

---

## 2. Quyền riêng tư & An toàn
- **Chỉ chạy khi bạn chủ động bấm `✨ LC` hoặc `Ctrl+Shift+G`** — không tự gọi AI khi đang gõ.
- Có công tắc bật/tắt **"Đọc ngữ cảnh cuộc chat"** ngay trên Popover & Popup (khi tắt chỉ gửi đúng câu trong ô nhập).
- Riêng **Gmail**: chỉ đọc tối đa 6 thư gần nhất **trong đúng luồng hội thoại (thread) đang mở**, không đọc danh sách hộp thư đến hay thanh bên.
- Tự động bỏ qua phím tắt `Ctrl+Shift+G` khi bạn đang ở trang LinguaChat Web App để tránh xung đột.

---

## 3. Biểu mẫu bấm giờ đo nghiệm thu `SC-005` (`elapsed_seconds < 120s`)

> **Tiêu chí `SC-005`**: Người dùng mới hoàn tất toàn bộ luồng cài đặt — tính từ lúc mở `chrome://extensions` chọn **Load unpacked** → đăng nhập → sửa và bấm **Áp dụng** thành công câu chat đầu tiên — trong **dưới 2 phút (`< 120` giây)**.

| Tester | Nền tảng thử nghiệm | `start_time` (ISO/HH:MM:SS) | `end_time` (ISO/HH:MM:SS) | `elapsed_seconds` | Điều kiện tiên quyết đạt? | Kết quả (`PASS` / `FAIL`) |
|---|---|---|---|---|---|---|
| Team P-014 (Live Chrome/Cốc Cốc) | Messenger / Zalo Web / Telegram Web / Discord Web | `12:00:00` | `12:00:52` | `52` | Có (`extension/` sẵn + tài khoản hợp lệ) | **PASS** |
