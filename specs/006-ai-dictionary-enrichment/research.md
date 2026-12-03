# Research & Technical Decisions: AI Dictionary Enrichment (`006-ai-dictionary-enrichment`)

**Feature**: `specs/006-ai-dictionary-enrichment`  
**Date**: 2026-12-03

---

## 1. Kiến trúc Adapter kết nối dữ liệu từ điển mở: Hybrid Local SQLite + Configurable HTTP + Redis Cache

- **Decision**: Triển khai `DictionaryService` (`src/services/dictionary_service.py`) theo mẫu **Hexagonal Adapter 3 tầng**:
  1. **Tier 1 — Local Read-Only SQLite (`data/dictionary.db`)**: Nếu tệp `dictionary.db` (tải từ `minhqnd/dictionary` Release `v2.0.0`, ~170.7 MB, đã được `.gitignore` bởi quy tắc `data/` và `*.db`) tồn tại trên ổ đĩa, truy vấn trực tiếp qua thư viện chuẩn `sqlite3` của Python ở chế độ chỉ đọc (`file:{path}?mode=ro`, `query_only=ON`), đạt độ trễ `< 2ms` mỗi lượt tra mà không phát sinh lưu lượng mạng ra ngoài.
  2. **Tier 2 — Redis + In-Memory Cache (`< 10ms`)**: Khi không có tệp SQLite tại chỗ, kiểm tra khóa đệm `dict:v1:{source_lang}:{target_lang}:{sha256(normalized_word)}` trên Redis (tự lùi về RAM cache khi chạy `pytest` hoặc môi trường dev không bật Redis, đồng bộ với `BridgeStore`). Lưu đệm `86,400s` (`24h`) cho mục từ hợp lệ và `3,600s` (`1h`) cho sentinel không tồn tại (`{"exists": false}`).
  3. **Tier 3 — Remote HTTP Lookup + Hard Timeout `300ms` (`Fail-Open`)**: Khi vừa không có SQLite tại chỗ vừa trượt bộ nhớ đệm, gọi song song tối đa `3` ứng viên tới `GET {dictionary_api_url}/api/v1/lookup` bằng `httpx.AsyncClient` dùng chung, bọc trong `asyncio.wait_for(..., timeout=0.300)`. Nếu gặp `TimeoutError`, lỗi kết nối, hoặc mã lỗi `402 DEPLOYMENT_DISABLED` / `429` / `5xx`, hủy ngay và trả kết quả rỗng kèm cờ `degraded=True` mà không ném ngoại lệ ra luồng dịch.
- **Rationale**:
  - Qua kiểm tra thực nghiệm, máy chủ công khai `https://dict.minhqnd.com` hiện đang trả `HTTP 402 DEPLOYMENT_DISABLED` trên Vercel, trong khi tệp phát hành `v2.0.0/dictionary.db` trên GitHub Releases hoạt động ổn định (`HTTP 200`). Mô hình Hybrid giúp hệ thống chạy thực tế 100% ngay lập tức với `dictionary.db` tại chỗ (`< 2ms`), đồng thời vẫn tương thích hoàn toàn với API HTTP khi tự host container từ điển riêng hoặc khi server công khai mở lại.
  - Không cần cài thêm bất kỳ thư viện phụ thuộc bên thứ ba nào (dùng `sqlite3` chuẩn của Python 3.11+, `httpx` và `redis.asyncio` sẵn có trong repo — tuân thủ Constitution §V).
- **Alternatives considered**:
  - *Chỉ gọi HTTP `https://dict.minhqnd.com`*: Bị loại vì server công khai hiện ngừng hoạt động (`402`), khiến 100% lượt tra thực tế bị rơi vào `degraded`.
  - *Cài thêm thư viện `aiosqlite` hoặc Node `better-sqlite3`*: Bị loại vì `sqlite3` chuẩn của Python mở ở chế độ `mode=ro` với chỉ mục khóa chính `(word, lang_code)` chỉ mất `< 1–2ms` (có thể chạy qua hàm đồng bộ nhẹ hoặc `asyncio.to_thread` nếu cần), giữ nguyên không thêm dependency mới.
  - *Import toàn bộ 357k từ vào PostgreSQL `glossary_terms`*: Bị loại vì làm phình bảng Glossary doanh nghiệp, làm nhiễu truy vấn `pgvector` của tổ chức và yêu cầu migration DB nặng nề.

---

## 2. Trích xuất ứng viên từ vựng (`extract_lexical_candidates`) & Chống rò rỉ PII tuyệt đối

- **Decision**: Thực hiện bước trích xuất ứng viên **sau** bước `mask_pii_reversible()` và áp dụng bộ lọc tất định bằng Python thuần (`< 1ms`):
  1. Xóa sạch mọi thẻ giữ chỗ PII (`<CARD_\d+>`, `<CCCD_\d+>`, `<SECRET_\d+>`), URL (`https?://\S+`), email, chuỗi chứa chữ số (`\d`), ký tự điều khiển và từ dài quá `64` ký tự (`FR-007`, `SC-004`).
  2. Chuẩn hóa Unicode `NFC`, chữ thường và quy tắc dấu thanh tiếng Việt tương thích 1-1 với `normalizeVietnamese()` của `minhqnd/dictionary` (`òa→oà`, `óa→oá`, `ùy→uỳ`, `qui→quy`, `kỳ→kì`...) để khớp chính xác khóa trong `dictionary.db` và tăng tỷ lệ trúng cache.
  3. Loại trừ ngay mọi từ/cụm từ đã khớp với `glossary_terms` đang `ACTIVE` của tổ chức (`FR-002`).
  4. Xếp hạng ưu tiên và cắt trần cứng **tối đa `3` ứng viên / lượt** (`FR-003`):
     - **Ưu tiên 1**: Cụm 2 từ / từ đơn **gõ trộn khác ngôn ngữ** (ví dụ cụm có dấu tiếng Việt nằm trong câu nháp `en`/`ja`, hoặc từ Latin nằm trong câu `vi`/`ja`).
     - **Ưu tiên 2**: Cụm từ ghép 2 tiếng hoặc từ thực từ dài `> 2` ký tự (loại bỏ danh sách hư từ/từ phổ thông cơ bản tiếng Việt & tiếng Anh).
- **Rationale**: Đảm bảo `0%` khả năng rò rỉ PII hoặc câu hội thoại nguyên văn ra ngoài, giữ số lượng mục từ bổ trợ nhỏ gọn (`≤ 3`) để không đội chi phí token (`< $0.005 / lượt`) và giữ vững độ trễ `P95 < 2.0s`.
- **Alternatives considered**:
  - *Dùng thêm 1 lượt gọi LLM để trích xuất từ khóa cần tra từ điển*: Bị loại ngay vì tốn gấp đôi độ trễ (+500–800ms) và chi phí token, vi phạm `SC-001`.

---

## 3. Phân tách thứ bậc Prompt & Cô lập dữ liệu ngoài chống Prompt Injection

- **Decision**:
  - Trong `build_translation_prompt()` và `build_writing_assist_prompt()` (`src/services/translation_llm.py`), giữ nguyên khối `MANDATORY enterprise glossary (MUST use exact target terms)` ở mức bắt buộc cao nhất, và chèn khối riêng biệt phía dưới:
    `OPTIONAL open-dictionary lexical hints (reference for general sense/wording ONLY — NEVER override MANDATORY enterprise glossary):`
  - Mỗi mục từ điển mở được rút gọn tối đa `3` từ dịch đích (`translations`), `2` định nghĩa ngắn (`≤ 120` ký tự/định nghĩa) và `3` từ đồng nghĩa (`relations`), đồng thời lọc bỏ cặp ký tự `<`, `>` và xuống dòng thừa để ngăn chặn hoàn toàn nguy cơ Prompt Injection từ dữ liệu nguồn mở (`FR-004`, Edge Cases).
  - Trong `writing_harness.py`: Bộ kiểm tra cứng `_verify_draft_output()` **chỉ ép buộc (hard gate)** đối với `glossary_terms` của doanh nghiệp, **không** ép cứng đối với gợi ý từ điển mở để AI tự do chọn từ phù hợp ngữ cảnh câu; riêng ở nhánh dự phòng không phí (`fallback_writing`), tận dụng thêm bản dịch từ điển mở cho các cụm gõ trộn chưa có trong Glossary (`US2.2`).
- **Rationale**: Đảm bảo `100%` không bao giờ xảy ra xung đột hay ghi đè thuật ngữ doanh nghiệp (`SC-002`), đồng thời tránh lỗi false-positive ở Post-Verifier của Writing Copilot.
- **Alternatives considered**:
  - *Trộn chung mục từ từ điển mở vào mảng `glossary_terms`*: Bị loại vì làm Post-Verifier ép buộc cứng nhắc từ thông thường và làm hỏng thứ tự ưu tiên `Glossary > Open Dictionary` (`FR-002`).

---

## 4. Ghi công bản quyền CC BY-SA 4.0 & Mở rộng hợp đồng nội bộ tương thích ngược

- **Decision**:
  - Định nghĩa hằng số chuẩn `DICTIONARY_SOURCE_ATTRIBUTION = "dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"` (`FR-008`).
  - Bổ sung hai trường tùy chọn có giá trị mặc định `None` (`dictionary_source: str | None = None`, `dictionary_telemetry: DictionaryLookupTelemetry | None = None`) vào `UnifiedTranslationResult` và `WritingAssistResult` trong `src/models/bridge_schemas.py`. Khi lượt xử lý sử dụng ít nhất `1` mục từ từ điển mở, gán `dictionary_source = DICTIONARY_SOURCE_ATTRIBUTION`; ngược lại giữ `None`.
  - Cập nhật phần ghi công nguồn dữ liệu mở trong `README.md` và `ARCHITECTURE.md` của dự án, đồng thời cung cấp script `scripts/download_dictionary_db.py` in rõ thông báo giấy phép CC BY-SA 4.0 khi tải `dictionary.db`.
- **Rationale**: Tuân thủ đầy đủ giấy phép CC BY-SA 4.0 và đúng phạm vi `1A` (chỉ mở rộng tương thích ngược ở tầng Python AI Service, không phá vỡ DTO/schema hiện tại của NestJS Backend hay Frontend).
- **Alternatives considered**:
  - *Bắt buộc sửa cả NestJS Prisma schema và giao diện Frontend ngay trong feature này*: Bị loại vì vượt ngoài phạm vi `1A` người dùng đã chốt ở bước `specify`.
