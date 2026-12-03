# Quickstart Validation: LinguaChat Browser Extension (`003-chrome-extension`)

## 1. Khởi động dịch vụ Backend & Web App (Local hoặc Production URL)

1. Khởi động Python AI Service (`http://localhost:8000`) & NestJS Backend (`http://localhost:3000/api/v1`) & Web Frontend (`http://localhost:5173`).
2. Mở Chrome hoặc Microsoft Edge tại `chrome://extensions` / `edge://extensions`, bật **Developer mode**, chọn **Load unpacked** → trỏ vào thư mục `extension/`.

## 2. Kịch bản kiểm chứng bắt buộc (`SC-001` .. `SC-005`)

1. **Test Guest Mode (`SC-001`, `SC-003`) — Chưa đăng nhập**:
   - Mở `https://web.telegram.org`, `https://www.messenger.com`, hoặc `https://chat.zalo.me`.
   - Trong Popup Extension (trạng thái `Guest`), giữ chế độ dịch song song bật → Xác nhận tin nhắn ngoại ngữ hiện dòng dịch miễn phí (`FREE_MT`) trong `< 60s`.
   - Thử bấm chọn **Chế độ AI (VIP)** hoặc nút **Sửa bản dịch / `✨ LC`** → Xác nhận bị chặn 100%, không gửi request tới Backend AI và hiện nút **"Đăng nhập qua Web"**.
2. **Test Web Login Handoff (`SC-002`)**:
   - Bấm **"Đăng nhập qua Web"** trên Popup Extension → Tab trình duyệt mở tới `<WEB_APP_URL>/?connect_extension=1`.
   - Đăng nhập bằng Email/Mật khẩu hoặc Google Sign-In trên Web App → Bấm **"Kết nối với LinguaChat Extension"**.
   - Xác nhận Popup Extension chuyển sang **`VIP`** kèm tên hiển thị và `preferred_lang` trong `< 5s`.
3. **Test VIP AI + Glossary + PII + HITL (`SC-004`)**:
   - Mở hội thoại có thuật ngữ Glossary đang bật (vd `"Please check the chassis before handover"`) và/hoặc chứa số CCCD/thẻ → Xác nhận bản dịch hiển thị nhãn `AI`, đúng thuật ngữ (`khung gầm`) và dữ liệu PII nguyên vẹn.
   - Bấm nút **Sửa (HITL)** ngay trên dòng dịch song song → Nhập bản dịch mới → Gửi/nhận lại câu giống hệt trong 30 phút và xác nhận nhãn `USER_EDIT`.
   - Bấm **`✨ LC`** (hoặc `Ctrl+Shift+G`) tại ô nhập → Chọn Tone → Bấm **Áp dụng** điền vào ô chat mà không tự gửi đi.
4. **Test cuộn & an toàn DOM (`SC-005`)**:
   - Cuộn qua lại ≥ 50 tin nhắn trên Telegram Web, Messenger, Zalo Web → 0 tin bị chèn lặp dòng dịch hoặc làm lệch ô nhập.
   - Thử khóa tài khoản (`LOCKED`) hoặc bấm Đăng xuất trên Web App → Extension tự hạ về `Guest` ở lượt gọi kế tiếp.

## 3. Lệnh chạy kiểm thử tự động

```bash
# Python AI Tests
.venv/Scripts/python.exe -m pytest tests/ -v

# NestJS Backend Unit + E2E
cd backend && npm test && npm run test:e2e

# Frontend Vitest + Build
cd frontend && npm test && npm run build

# Chrome Extension Vitest / Unit tests
cd frontend && npx vitest run ../extension/__tests__/extension.test.mjs
```
