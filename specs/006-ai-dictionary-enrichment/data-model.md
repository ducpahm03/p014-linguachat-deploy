# Data Model: AI Dictionary Enrichment (`006-ai-dictionary-enrichment`)

**Feature**: `specs/006-ai-dictionary-enrichment`  
**Date**: 2026-12-03

> **Nguyên tắc Ephemeral Privacy & Đơn giản trước (Constitution §IV & §V)**: Feature này **không tạo thêm bảng PostgreSQL mới** và **không cần chạy Prisma/Alembic migration**. Tệp `data/dictionary.db` (nếu tải về) chỉ được mở ở chế độ chỉ đọc (`read-only`), và các mục lưu đệm trên Redis chỉ lưu dữ liệu từ vựng công khai đã lọc sạch 100% PII/số liệu.

---

## 1. Domain Entities (In-Memory & Pydantic Models)

### 1.1. `LexicalCandidate` (Ứng viên từ/cụm từ cần tra)
| Field | Type | Validation / Rule | Description |
|---|---|---|---|
| `surface` | `str` | `1..64` chars, không chứa `<CARD_*>`, `<CCCD_*>`, `<SECRET_*>`, chữ số, URL, email | Dạng chữ xuất hiện trong văn bản sau khi lọc sạch PII |
| `normalized` | `str` | Unicode `NFC`, lowercase, chuẩn hóa dấu thanh tiếng Việt | Khóa chuẩn hóa dùng để tra `dictionary.db` và tạo mã băm Redis |
| `candidate_lang` | `str` | Mã ISO 639-1 (`vi`, `en`, `ja`, `zh`, `ko`, `de`...) | Ngôn ngữ ước lượng của ứng viên (hỗ trợ phát hiện từ gõ trộn) |
| `is_code_switched` | `bool` | `True` nếu khác ngôn ngữ chính/đích của câu | Dùng để xếp hạng ưu tiên số 1 (`FR-003`) |

### 1.2. `DictionaryEntry` (Mục từ ngữ nghĩa đã rút gọn cho 1 cặp ngôn ngữ)
| Field | Type | Validation / Limit | Description |
|---|---|---|---|
| `word` | `str` | `1..64` chars | Từ vựng gốc tìm thấy trong từ điển |
| `source_lang` | `str` | ISO 639-1 | Ngôn ngữ nguồn của mục từ |
| `target_lang` | `str` | ISO 639-1 | Ngôn ngữ đích cần hỗ trợ dịch / chuốt câu |
| `part_of_speech` | `str \| None` | Optional, ≤ `40` chars | Từ loại (vd: `Danh từ`, `Động từ`, `Tính từ`) |
| `translations` | `list[str]` | Max `3` items, mỗi mục ≤ `80` chars | Danh sách từ dịch tương ứng sang `target_lang` |
| `definitions` | `list[str]` | Max `2` items, mỗi mục ≤ `120` chars, đã lọc bỏ `<` `>` | Định nghĩa ngắn gọn làm ngữ cảnh giải thích nghĩa |
| `synonyms` | `list[str]` | Max `3` items, mỗi mục ≤ `64` chars | Từ đồng nghĩa / từ liên quan (phục vụ chọn wording) |
| `attribution_source` | `str` | Constant `"dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"` | Thông tin ghi công nguồn dữ liệu (`FR-008`) |

### 1.3. `DictionaryLookupTelemetry` (Số liệu vận hành nội bộ)
| Field | Type | Description |
|---|---|---|
| `candidates_extracted` | `int` | Số ứng viên từ vựng sau khi lọc PII & trừ Glossary (`0..3`, `FR-003`) |
| `entries_matched` | `int` | Số mục từ thực tế tìm thấy nghĩa/bản dịch phù hợp |
| `local_hits` | `int` | Số lượt đọc trực tiếp từ `data/dictionary.db` (`< 5ms`) |
| `cache_hits` | `int` | Số lượt trúng bộ nhớ đệm Redis/RAM (`< 10ms`) |
| `remote_lookups` | `int` | Số lượt gọi HTTP API ra ngoài |
| `degraded` | `bool` | `True` nếu thiếu DB tại chỗ đồng thời HTTP API lỗi/timeout (`Fail-Open`, `FR-006`) |
| `enrichment_latency_ms` | `int` | Tổng thời gian thực hiện bước làm giàu từ điển (ms) |

---

## 2. Cấu trúc đọc chỉ đọc (`Read-Only`) của `data/dictionary.db` (`minhqnd/dictionary` v2.0.0)

Dịch vụ `DictionaryService` đọc các bảng sẵn có của tệp SQLite `dictionary.db` mà không sửa đổi cấu trúc:
- `words (id INTEGER PRIMARY KEY, word TEXT, lang_code TEXT)` — tra cứu theo `(normalized_word, lang_code)` hoặc `word`.
- `word_definitions (word_id INTEGER, definition_id INTEGER, example TEXT, source_id INTEGER)` kết nối với `definitions (id INTEGER, definition TEXT, definition_lang TEXT, pos TEXT, sub_pos TEXT)` — trích xuất tối đa `2` định nghĩa ưu tiên `definition_lang IN (target_lang, source_lang)`.
- `translations (word_id INTEGER, lang_code TEXT, translation TEXT)` — lọc theo `lang_code = target_lang` (tối đa `3` bản dịch).
- `word_relations (word_id INTEGER, related_word TEXT, relation_type TEXT)` — lọc `relation_type IN ('s', 'r')` (tối đa `3` từ đồng nghĩa/liên quan).

---

## 3. Cấu trúc khóa & dữ liệu lưu đệm trên Redis (`FR-005`, `FR-007`)

- **Định dạng khóa (Key Pattern)**:
  `dict:v1:{source_lang}:{target_lang}:{sha256_hex(normalized_word)}`
  *(Không chứa `conversation_id`, `user_id` hay bất kỳ dữ liệu hội thoại riêng tư nào).*
- **Giá trị lưu đệm khi tìm thấy mục từ (`TTL = 86,400s` / `24 giờ`)**:
  ```json
  {
    "exists": true,
    "entry": {
      "word": "đối chiếu",
      "source_lang": "vi",
      "target_lang": "en",
      "part_of_speech": "Động từ",
      "translations": ["reconcile", "compare", "collate"],
      "definitions": ["so sánh hai hay nhiều bản để kiểm tra sự khớp nhau"],
      "synonyms": ["kiểm chiếu", "so đối"],
      "attribution_source": "dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"
    }
  }
  ```
- **Giá trị lưu đệm âm tính khi không có mục từ (`TTL = 3,600s` / `1 giờ`)**:
  ```json
  {
    "exists": false,
    "entry": null
  }
  ```

---

## 4. Mở rộng tương thích ngược trên Cầu nối Nội bộ (`src/models/bridge_schemas.py`)

Để đáp ứng `FR-008` mà không phá vỡ hợp đồng hiện tại với NestJS Backend (`backend/src/common/ai/ai-bridge.client.ts`):
- **`UnifiedTranslationResult`** (bổ sung 2 trường tùy chọn):
  - `dictionary_source: str | None = None` — nhận giá trị `"dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"` khi `entries_matched > 0`, ngược lại là `None`.
  - `dictionary_telemetry: DictionaryLookupTelemetry | None = None` — số liệu vận hành bước làm giàu từ điển.
- **`WritingAssistResult`** (bổ sung 2 trường tùy chọn):
  - `dictionary_source: str | None = None`
  - `dictionary_applied: list[str] = []` — danh sách các từ vựng gốc đã được bổ trợ ngữ nghĩa từ từ điển mở trong lượt chuốt câu / dự phòng.

---

## 5. Mở rộng Trạng thái LangGraph (`StateGraph`)

- **`TranslationState`** (`src/agents/translation_graph.py`):
  - Thêm `dictionary_by_lang: dict[str, list[dict[str, Any]]]` (tách riêng khỏi `glossary_by_lang`).
  - Thêm `dictionary_telemetry: DictionaryLookupTelemetry | None`.
- **`WritingHarnessState`** (`src/agents/writing_harness.py`):
  - Thêm `dictionary_entries: list[dict[str, Any]]` (tách riêng khỏi `glossary_terms` để Post-Verifier chỉ ép cứng Glossary doanh nghiệp).
  - Thêm `dictionary_telemetry: DictionaryLookupTelemetry | None`.
