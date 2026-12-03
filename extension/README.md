# LinguaChat Browser Extension (Chrome & Edge MV3)

Tiện ích mở rộng chạy song song với LinguaChat Web App, hỗ trợ **dịch chat song song theo thời gian thực** trên Telegram Web, Messenger, Zalo Web (cùng Gmail / bôi đen văn bản) và **AI Writing Copilot (`✨ LC` / `Ctrl+Shift+G`)**.

## Hai chế độ hoạt động

1. **Guest Mode (Chưa đăng nhập)**:
   - Cài vào chạy ngay trên Telegram Web / Messenger / Zalo Web bằng chuỗi **Google Translate miễn phí** (`FREE_MT`).
   - Tự động khóa toàn bộ tính năng VIP (Dịch AI ngữ cảnh, Glossary chuyên ngành, Sửa HITL đồng bộ 30 phút, Chuốt câu Writing Copilot) kèm nút mời đăng nhập qua Web.
2. **VIP Mode (Đăng nhập qua Web App)**:
   - Bấm **"Đăng nhập qua Web"** trong Popup Extension → Trình duyệt mở trang Web App LinguaChat (`?connect_extension=1`).
   - Đăng nhập bằng Email/Mật khẩu hoặc Google Sign-In rồi bấm **"Kết nối với LinguaChat Extension"** để đồng bộ phiên về trình duyệt.
   - Mở khóa Dịch AI ngữ cảnh (tối đa 6 tin gần nhất), Từ điển Glossary, Che PII, HITL Override 30 phút, và Writing Copilot `✨ LC`.

## Cài đặt nhanh (`Load unpacked`)

1. Khởi động Backend (`http://localhost:3000/api/v1`) & Web App (`http://localhost:5173`) — hoặc dùng URL production đã cấu hình.
2. Mở Chrome (`chrome://extensions`) hoặc Microsoft Edge (`edge://extensions`).
3. Bật **Developer mode** → bấm **Load unpacked** → chọn thư mục `extension/`.
4. Mở `https://web.telegram.org`, `https://www.messenger.com`, hoặc `https://chat.zalo.me` để dùng ngay chế độ Guest hoặc bấm Popup → **Đăng nhập qua Web** để bật VIP.
