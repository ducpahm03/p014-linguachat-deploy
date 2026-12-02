# Data Model: AI Writing Copilot (`005-writing-copilot`)

**Feature**: `specs/005-writing-copilot`  
**Date**: 2026-12-01

> **Nguyên tắc Ephemeral Privacy (Constitution §IV & `FR-006`)**: Feature này **không tạo thêm bảng cơ sở dữ liệu mới** và **không lưu nội dung câu nháp thô hay ngữ cảnh đọc từ trang web bên ngoài**. Toàn bộ dữ liệu chỉ tồn tại tạm trong bộ nhớ suốt vòng đời request; chỉ số liệu chi phí ẩn danh được ghi vào bảng `llm_usage_logs` hiện có.

---

## 1. Ephemeral Entities (Request / Response & Harness State)

### `WritingAssistRequest` (Input)
| Field | Type | Validation | Description |
|---|---|---|---|
| `text` | `string` | Required, `1..5000` Unicode chars (trimmed) | Câu nháp người dùng muốn sửa grammar/wording |
| `target_lang` | `string` | Required, `en` \| `vi` \| `ja` (`FR-012`) | Ngôn ngữ đích của câu sau khi sửa |
| `native_lang` | `string` | Optional, default `vi` | Ngôn ngữ giải thích lỗi & dịch ngược kiểm chứng |
| `tone` | `enum` | Optional, default `fix_only` (`FR-004`) | `fix_only` \| `professional` \| `friendly` \| `concise` |
| `conversation_id` | `UUID` | Optional (Web App) | ID phòng chat để NestJS tự lấy ngữ cảnh từ Redis |
| `recent_messages` | `string[]` | Optional (Extension), max `6` items, each ≤ `400` chars | Tin nhắn gần nhất đọc từ DOM / đoạn bôi đen |
| `domain` | `enum` | Optional (`AUTOMOTIVE` \| `REAL_ESTATE` \| `GENERAL`) | Lĩnh vực ưu tiên tra Glossary |

### `WritingEditItem` (Chi tiết từng chỗ sửa)
| Field | Type | Description |
|---|---|---|
| `from` | `string` | Đoạn chữ gốc bị lỗi hoặc chưa tự nhiên |
| `to` | `string` | Đoạn chữ đã sửa |
| `type` | `enum` | `grammar` \| `wording` \| `glossary` \| `tone` |
| `reason` | `string` | Giải thích ngắn gọn 1 dòng bằng `native_lang` (mặc định tiếng Việt) |

### `WritingAssistResult` (Output)
| Field | Type | Description |
|---|---|---|
| `original_text` | `string` | Nguyên văn câu nháp đầu vào |
| `corrected_text` | `string` | Câu đã sửa hoàn chỉnh theo `tone` & `Glossary` |
| `source` | `enum` | `llm` \| `fallback` — nguồn xử lý tường minh theo Constitution §II |
| `back_translation` | `string \| null` | Bản dịch ngược sang `native_lang` (null nếu `target_lang === native_lang`) |
| `variants` | `object` | 2 phương án diễn đạt thay thế (`natural`, `concise` hoặc `professional`) |
| `edits` | `WritingEditItem[]` | Danh sách chỗ sửa kèm giải thích |
| `is_already_natural` | `boolean` | `true` nếu câu gốc đã chuẩn, không phát hiện lỗi ngữ pháp |
| `glossary_applied` | `string[]` | Danh sách thuật ngữ Glossary đã được áp dụng |
| `repaired` | `boolean` | `true` nếu Post-Verifier kích hoạt vòng tự sửa (`Conditional 1-Retry`) |
| `latency_ms` | `integer` | Tổng thời gian xử lý (ms) |

---

## 1.5. Ánh xạ chuẩn Hexagonal (`UnifiedMessageEvent` & `UnifiedTranslationResult` — Constitution §III)

Để tuân thủ tuyệt đối Constitution §III, cầu nối nội bộ `POST /internal/v1/writing-assist` giữa NestJS Backend và Python AI Service bọc payload Writing Copilot trong chuẩn thống nhất của hệ thống:
- **Request (`InternalWritingAssistRequest`)** kế thừa `UnifiedMessageEvent`:
  - `platform`: `"webapp"` | `"chrome_extension"`
  - `trigger_mode`: `"writing_assist"`
  - `raw_content`: ánh xạ từ `WritingAssistRequest.text`
  - `target_langs`: `[WritingAssistRequest.target_lang]`
  - `recent_messages`: tối đa 6 câu ngữ cảnh (từ Redis nếu Web App, từ DOM nếu Extension)
  - `writing_options`: `{ native_lang, tone, domain }`
- **Response (`InternalWritingAssistResponse`)** kế thừa `UnifiedTranslationResult`:
  - `message_id`, `detected_lang`, `translations[0]` (`target_lang`, `translated_text = corrected_text`, `engine = "LLM" | "MT_FALLBACK"`, `source = "llm" | "fallback"`, `latency_ms`, `usage`)
  - `writing_assist`: đối tượng `WritingAssistResult` đầy đủ (`original_text`, `corrected_text`, `source`, `back_translation`, `variants`, `edits[]`, `is_already_natural`, `glossary_applied`, `repaired`, `latency_ms`).

---

## 2. LangGraph Harness State (`WritingHarnessState`)

```text
WritingHarnessState:
  - request: WritingAssistRequest
  - masked_text: string              # Câu nháp đã che PII (<CARD_1>, <CCCD_1>, <SECRET_1>)
  - pii_map: dict[str, str]          # Bảng ánh xạ hoàn nguyên PII (chỉ nằm trong RAM)
  - glossary_terms: list[dict]       # Thuật ngữ khớp từ PostgreSQL Glossary
  - draft_result: dict | None        # Kết quả JSON từ LLM lượt 1 (hoặc lượt repair)
  - verification_errors: list[str]   # Lỗi phát hiện bởi Post-Verifier (rỗng = PASS)
  - retry_count: int                 # 0 hoặc 1 (tối đa 1 lần repair)
  - usage_total: dict                # Tổng input_tokens, output_tokens, cost_usd
```

## 3. Tái sử dụng bảng Database hiện có (Không cần migration mới)
- **`glossary_entries` & `glossary_terms`**: Chỉ đọc (Read-only) từ Python AI Service để ép thuật ngữ chuyên ngành.
- **`llm_usage_logs`**: NestJS ghi 1 bản ghi chi phí ẩn danh (`message_id: null`, `task: TRANSLATE`, `provider`, `model`, `input_tokens`, `output_tokens`, `cost_usd`, `latency_ms`, `status`) để cộng dồn vào ngân sách 50 USD và hiển thị trên Admin Dashboard.
