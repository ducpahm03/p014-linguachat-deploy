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

## Dịch ảnh với LinguaChat (007)

Chuột phải vào một ảnh có chữ trên Messenger, Discord, Zalo Web, Telegram Web hoặc trang bất kỳ → chọn **"Dịch ảnh với LinguaChat"**. Huy hiệu "Đang dịch ảnh…" hiện cạnh ảnh, sau đó bản dịch xuất hiện ngay trên trang:

- **Lớp phủ trên ảnh**: mỗi đoạn chữ được thay bằng bản dịch đúng vị trí (bấm ◐ để bật/tắt).
- **Panel danh sách** bên dưới ảnh: chữ gốc, bản dịch, nguồn dịch (`Dịch AI` / `Dịch dự phòng` / `Dịch miễn phí`), nhãn "Độ tin cậy thấp", huy hiệu "Cảnh báo an toàn" (lừa đảo, câu ra lệnh cho AI), nút ⧉ sao chép toàn bộ.
- Ngôn ngữ đích là ngôn ngữ ưu tiên đã đồng bộ (`vi` / `en` / `ja`; ngôn ngữ khác dùng `vi`).

| Chế độ | Nguồn dịch | Giới hạn |
|---|---|---|
| **VIP** (đã đăng nhập) | Dịch AI ngữ cảnh + Glossary + che PII | 10 ảnh/phút/tài khoản |
| **Guest** | Dịch miễn phí (vẫn che PII trên server), kèm dải "Dịch AI ngữ cảnh & Glossary — Cần đăng nhập tài khoản LinguaChat" và nút **Đăng nhập qua Web** | **3 ảnh/phút** cho mỗi bản cài (mã `install_id` ngẫu nhiên lưu trong `chrome.storage.local`) |

Vượt hạn mức sẽ hiện "vui lòng thử lại sau N giây". Ảnh tối đa 5 MB, định dạng JPEG/PNG/WebP.

### Quyền mới và lý do

| Quyền | Dùng để |
|---|---|
| `contextMenus` | Thêm mục "Dịch ảnh với LinguaChat" vào menu chuột phải trên ảnh |
| `activeTab` | Chỉ khi bạn bấm mục menu: chụp vùng nhìn thấy để cắt ảnh khi không tải được ảnh gốc |
| `scripting` | Chèn `image-translate.js` để hiển thị kết quả trên trang chưa có content script |
| `https://*.fbcdn.net/*`, `https://cdn.discordapp.com/*`, `https://media.discordapp.net/*`, `https://*.zdn.vn/*` | Tải ảnh gốc từ CDN của Messenger, Discord, Zalo (không gửi cookie) |

Extension **không** xin quyền `<all_urls>`. Ảnh chỉ được gửi tới server LinguaChat của bạn khi bạn chủ động chọn mục menu; server không lưu ảnh (chỉ giữ kết quả dịch tạm 30 phút theo mã băm ảnh).

Chạy test: `cd frontend; npx vitest run --root .. --environment jsdom extension/tests`
