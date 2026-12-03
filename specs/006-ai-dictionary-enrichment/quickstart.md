# Quickstart Validation Guide: AI Dictionary Enrichment (`006-ai-dictionary-enrichment`)

**Feature**: `specs/006-ai-dictionary-enrichment`  
**Contracts**: [dictionary-enrichment.md](./contracts/dictionary-enrichment.md)  
**Data Model**: [data-model.md](./data-model.md)

---

## 1. Điều kiện tiên quyết

- Môi trường Python 3.11+ đã kích hoạt (`venv\Scripts\activate` trên Windows hoặc `source venv/bin/activate` trên Linux/macOS).
- *(Tùy chọn cho chế độ Local Dataset `< 5ms`)* Tải tệp dữ liệu phát hành chính thức `dictionary.db` (`v2.0.0`, ~170.7 MB, giấy phép CC BY-SA 4.0 bởi `@minhqnd`) về thư mục `./data/` đã `.gitignore`:
  ```powershell
  python scripts/download_dictionary_db.py
  ```
- *(Tùy chọn)* Redis chạy tại `redis://localhost:6379/0` khi kiểm thử tích hợp với Redis thật (khi chạy unit test, hệ thống tự dùng bộ nhớ đệm giả lập trong RAM để chạy độc lập mạng và `$0` token).

---

## 2. Kiểm thử tự động (Automated Tests — `$0` Token, Mock-First)

1. **Chạy bộ Unit Test cho `DictionaryService` (Hybrid SQLite + HTTP + Cache + PII Filter + Fail-Open)**:
   ```powershell
   pytest tests/test_services/test_dictionary_service.py -v
   ```
   *Kỳ vọng*:
   - PASS chuẩn hóa dấu tiếng Việt (`hoá` ↔ `hóa`, `kỳ` ↔ `kì`), trích xuất tối đa `3` ứng viên (`FR-003`).
   - PASS lọc sạch 100% thẻ PII (`<CARD_1>`, `<CCCD_1>`, `<SECRET_1>`), số liệu, email, URL (`SC-004`).
   - PASS đọc SQLite chỉ đọc (`< 5ms`), trúng cache (`< 10ms`), và tự động `Fail-Open` khi HTTP trả `402`/`429`/`500` hoặc quá `300ms` (`SC-005`).

2. **Chạy bộ Test tích hợp Luồng dịch thời gian thực & Writing Copilot Harness**:
   ```powershell
   pytest tests/test_agents/test_dictionary_enrichment_integration.py -v
   ```
   *Kỳ vọng*:
   - PASS ưu tiên tuyệt đối Glossary doanh nghiệp khi có xung đột nghĩa với từ điển mở (`SC-002`).
   - PASS bổ trợ bản dịch & gõ trộn cho từ ngoài Glossary (`SC-003`) và gắn đúng `dictionary_source: "dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"` (`FR-008`).

3. **Chạy toàn bộ hồi quy Python AI Service**:
   ```powershell
   pytest -q
   ```
   *Kỳ vọng*: 100% bài test hiện có của Luồng 1, Luồng 2 và `005-writing-copilot` tiếp tục xanh, không hồi quy.

---

## 3. Kiểm thử thủ công End-to-End (Smoke Test)

1. Tải cơ sở dữ liệu từ điển mở về máy:
   ```powershell
   python scripts/download_dictionary_db.py
   ```
2. Khởi động Python AI Service:
   ```powershell
   uvicorn src.main:app --port 8000
   ```
3. Gửi thử yêu cầu dịch hoặc chuốt câu gõ trộn chứa cụm từ ngoài Glossary (ví dụ `"We need to đối chiếu these invoices before Friday"`) qua `POST http://localhost:8000/internal/v1/writing-assist` (kèm header `X-Internal-Secret`).
4. Xác nhận phản hồi trả về trong dưới `2.0s` (`SC-001`), câu gợi ý sử dụng từ tiếng Anh chuẩn (`reconcile` / `compare`), trường `writing_assist.dictionary_applied` chứa `["đối chiếu"]` và `writing_assist.dictionary_source` ghi rõ `"dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"`.
