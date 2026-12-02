# Quickstart Validation Guide: AI Writing Copilot (`005-writing-copilot`)

**Feature**: `specs/005-writing-copilot`  
**Contracts**: [writing-assist-api.yaml](./contracts/writing-assist-api.yaml)

---

## 1. Điều kiện tiên quyết
- PostgreSQL (`pgvector`) & Redis đang chạy (`docker compose up -d postgres redis`).
- Backend NestJS chạy tại `http://localhost:3000` (`npm run start:dev` trong `backend/`).
- Python AI Service chạy tại `http://localhost:8000` (`uvicorn src.main:app --port 8000`).
- Frontend React chạy tại `http://localhost:5173` (`npm run dev` trong `frontend/`).

---

## 2. Kiểm thử tự động (Automated Tests)
1. **Python Harness Agent & Internal Route Tests**:
   ```bash
   pytest tests/test_agents/test_writing_harness.py tests/test_api/test_writing_assist_route.py -v
   ```
   *Kỳ vọng*: PASS các ca sửa grammar, gõ trộn ép Glossary, che/mở PII 100%, kích hoạt vòng `Conditional 1-Retry` khi Pass 1 sót Glossary/PII, và chống Prompt Injection.
2. **Backend NestJS E2E Tests**:
   ```bash
   cd backend && npx jest --config ./test/jest-e2e.json test/writing-assist.e2e-spec.ts
   ```
   *Kỳ vọng*: PASS xác thực JWT, chặn rỗng/quá 5000 ký tự (`400`), chặn non-member (`403`), chặn hết ngân sách 50 USD (`402`), chặn vượt 15 lượt/phút (`429`), và ghi log vào `llm_usage_logs`.
3. **Frontend Component Tests & Build**:
   ```bash
   cd frontend && npm test && npm run build
   ```
   *Kỳ vọng*: PASS kiểm thử Popover `✨ Chuốt câu`, đổi Tone, bấm "Áp dụng" không tự gửi tin.

---

## 3. Kiểm thử thủ công End-to-End (Smoke Test)

### Kịch bản A: Trên Web App MVP (`http://localhost:5173`)
1. Đăng nhập tài khoản `user_vi@linguachat.local` / `User@1234`, mở phòng chat có sẵn tin nhắn.
2. Gõ câu nháp: `Yesterday we check the khung gầm VF8, have 2 issue need fix fast`
3. Bấm nút **`✨ Chuốt câu`** (hoặc nhấn `Ctrl+Shift+G`) → chọn giọng **Chuyên nghiệp**.
4. Xác nhận hiển thị:
   - Câu đã sửa có từ **`chassis`** (Glossary) và đúng ngữ pháp.
   - Giải thích chỗ sửa bằng tiếng Việt + câu **dịch ngược tiếng Việt**.
   - Bấm **`Áp dụng`** → thay nội dung trong ô nhập, **không tự động gửi**.

### Kịch bản B: Trên Chrome Extension (`extension/`) & Đo `SC-005` (< 2 phút)
1. **Bắt đầu bấm giờ (`start_time`)**: Mở Chrome → `chrome://extensions` → bật **Developer mode** → bấm **Load unpacked** → chọn thư mục `d:\AI\P-014\extension` *(điều kiện: thư mục đã sẵn sàng và người dùng đã có tài khoản LinguaChat hợp lệ)*.
2. Bấm icon LinguaChat Extension → đăng nhập bằng tài khoản `user_vi@linguachat.local` / `User@1234` (trỏ Backend `http://localhost:3000`).
3. Mở **Messenger / Zalo Web / Telegram Web / Gmail** (hoặc bất kỳ trang web nào có ô nhập liệu), đặt con trỏ vào ô chat → bấm nút nổi **`✨ LC`** (hoặc `Ctrl+Shift+G`).
4. Thử bật/tắt công tắc **"Đọc ngữ cảnh cuộc chat"** → bấm **Áp dụng**, xác nhận câu đã sửa điền đúng vào ô nhập mà không tự gửi tin và không làm vỡ giao diện trang web → **dừng bấm giờ (`end_time`)**.
5. **Ghi nhận kết quả `SC-005`**: Tính `elapsed_seconds = end_time - start_time`; đạt chuẩn khi `elapsed_seconds < 120` và lưu kết quả (`tester`, `start_time`, `end_time`, `elapsed_seconds`, `PASS/FAIL`) vào mục nghiệm thu trong `extension/README.md` hoặc báo cáo Eval.
