# Contract: Dictionary Enrichment Adapter & Internal AI Bridge Extensions (`006-ai-dictionary-enrichment`)

**Feature**: `specs/006-ai-dictionary-enrichment`  
**Status**: Phase 1 Design  
**Complies with**: Constitution §II (Explicit Fail-Open / Fallback), §III (Hexagonal Contracts First), §IV (Ephemeral Privacy)

---

## 1. Hợp đồng kết nối nguồn dữ liệu từ điển mở (`DictionaryService` Hexagonal Port)

`DictionaryService` che giấu nguồn dữ liệu phía sau một giao diện bất đồng bộ thống nhất cho `translation_graph.py`, `writing_harness.py` và `tools/dictionary_tool.py`:

```text
enrich_for_pair(
  masked_text: str,
  source_lang: str,
  target_lang: str,
  glossary_terms: list[dict[str, str]],
) -> tuple[list[DictionaryEntry], DictionaryLookupTelemetry]
```

### 1.1. Adapter 1 (Ưu tiên): Local Read-Only SQLite (`DICTIONARY_DB_PATH`)
- **Đầu vào**: Đường dẫn tệp SQLite cục bộ (mặc định `./data/dictionary.db`, tải từ `https://github.com/minhqnd/dictionary/releases/download/v2.0.0/dictionary.db`).
- **Chế độ kết nối**: `sqlite3.connect(f"file:{path}?mode=ro", uri=True, check_same_thread=False)` + `PRAGMA query_only = ON`.
- **Ngân sách độ trễ**: `< 5ms` cho tối đa `3` ứng viên.
- **Hành vi khi tệp không tồn tại hoặc hỏng (`sqlite3.Error`)**: Ghi log cảnh báo một lần (không làm sập tiến trình khởi động) và tự động chuyển sang **Adapter 2 (Cache + Remote HTTP)**.

### 1.2. Adapter 2 (Dự phòng): Remote HTTP API (`DICTIONARY_API_URL`) + Redis Cache
- **Endpoint bên ngoài**:
  `GET {DICTIONARY_API_URL}/api/v1/lookup?word={url_encoded_word}&lang={source_lang}`
  *(Mặc định `DICTIONARY_API_URL=https://dict.minhqnd.com`, có thể trỏ tới container `minhqnd/dictionary` nội bộ).*
- **Ràng buộc bảo mật đầu vào (`FR-007`)**:
  - Tham số `word` MUST là từ/cụm từ đơn lẻ `1..64` ký tự, đã loại bỏ 100% thẻ `<CARD_*>`, `<CCCD_*>`, `<SECRET_*>`, chữ số, email, URL.
  - Không gửi header xác thực người dùng hay `conversation_id` ra ngoài.
- **Dữ liệu trả về kỳ vọng (`200 OK`)**:
  ```json
  {
    "exists": true,
    "word": "học sinh",
    "results": [
      {
        "lang_code": "vi",
        "meanings": [
          {
            "definition": "người học ở bậc phổ thông",
            "definition_lang": "vi",
            "pos": "Danh từ"
          }
        ],
        "translations": [
          { "lang_code": "en", "translation": "student" }
        ],
        "relations": [
          { "related_word": "học viên", "relation_type": "Đồng nghĩa" }
        ]
      }
    ]
  }
  ```

### 1.3. Ma trận xử lý mã lỗi & Thời gian chờ (`Fail-Open` — Constitution §II & `FR-006`)

| Tình huống từ nguồn ngoài | Mã HTTP / Lỗi | Hành vi bắt buộc của `DictionaryService` | Ảnh hưởng tới Luồng dịch / Writing Copilot |
|---|---:|---|---|
| Thành công có mục từ | `200 OK` (`exists: true`) | Rút gọn tối đa `3` translations, `2` definitions (`≤ 120` ký tự, lọc `<`/`>`), `3` synonyms; lưu đệm `TTL = 86,400s` (`24h`) | Bổ sung khối gợi ý tham khảo vào prompt AI |
| Không có mục từ trong từ điển | `404 Not Found` hoặc `exists: false` | Lưu đệm sentinel âm tính `{"exists": false}` với `TTL = 3,600s` (`1h`); `degraded = false` | Tiếp tục dịch bình thường không kèm gợi ý cho từ đó |
| Tham số không hợp lệ | `400 Bad Request` | Không lưu đệm dài hạn; bỏ qua từ đó | Tiếp tục dịch bình thường (`0` lỗi `500`) |
| Server Vercel bị tạm khóa / Hết hạn | `402 Payment Required` (`DEPLOYMENT_DISABLED`) | Bật circuit-breaker ngắn hạn (`60s` tránh gọi lặp vô ích), đánh dấu `degraded = true`, ghi log cảnh báo kỹ thuật | **Fail-Open**: Tiếp tục dịch bình thường trong ngân sách `P95 < 2.0s` |
| Bị giới hạn tần suất / Lỗi máy chủ | `429 Too Many Requests` / `5xx` | Đánh dấu `degraded = true`, hủy ngay lượt tra cứu ngoài | **Fail-Open**: Tiếp tục dịch bình thường (`0` lỗi `500`) |
| Quá ngân sách thời gian chờ | `TimeoutError` (`> 300ms` tổng cho cả nhóm ứng viên) | Hủy ngay các task HTTP chưa xong, giữ lại kết quả đã kịp trúng cache (nếu có), gán `degraded = true` | **Fail-Open**: Bảo toàn trọn vẹn ngân sách `1.5s` cho LLM chính |

---

## 2. Hợp đồng mở rộng tương thích ngược trên Cầu nối Nội bộ (`/internal/v1`)

Các endpoint nội bộ hiện có giữ nguyên 100% đường dẫn, xác thực `X-Internal-Secret`, mã lỗi và các trường bắt buộc hiện tại; chỉ bổ sung thêm các trường tùy chọn (nullable/optional) để truy vết và ghi công giấy phép CC BY-SA 4.0 (`FR-008`).

### 2.1. `POST /internal/v1/process-message` (`UnifiedTranslationResult`)
```json
{
  "message_id": "msg-001",
  "detected_lang": "vi",
  "translations": [
    {
      "target_lang": "en",
      "translated_text": "Please reconcile the invoice before Friday.",
      "engine": "LLM",
      "source": "llm",
      "model_name": "gemini-3.5-flash-lite",
      "latency_ms": 420,
      "status": "OK",
      "glossary_term_ids": [],
      "usage": {
        "provider": "google",
        "input_tokens": 145,
        "output_tokens": 12,
        "cost_usd": 0.000015
      }
    }
  ],
  "dictionary_source": "dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)",
  "dictionary_telemetry": {
    "candidates_extracted": 1,
    "entries_matched": 1,
    "local_hits": 1,
    "cache_hits": 0,
    "remote_lookups": 0,
    "degraded": false,
    "enrichment_latency_ms": 2
  }
}
```
*(Nếu không có mục từ nào từ từ điển mở được khớp/sử dụng: `"dictionary_source": null`).*

### 2.2. `POST /internal/v1/writing-assist` (`InternalWritingAssistResponse.writing_assist`)
Bổ sung vào đối tượng `writing_assist`:
```json
{
  "dictionary_source": "dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)",
  "dictionary_applied": ["đối chiếu"]
}
```
*(Nếu không sử dụng mục từ từ điển mở: `"dictionary_source": null`, `"dictionary_applied": []`).*

---

## 3. Hợp đồng cấu hình biến môi trường (`.env.example` & `src/config.py`)

Không có khóa bí mật mới; toàn bộ cấu hình có giá trị mặc định an toàn:
- `ENABLE_DICTIONARY_ENRICHMENT=true` — bật/tắt tính năng làm giàu từ điển mở.
- `DICTIONARY_DB_PATH=./data/dictionary.db` — đường dẫn tệp SQLite chỉ đọc ưu tiên tại chỗ.
- `DICTIONARY_API_URL=https://dict.minhqnd.com` — địa chỉ dịch vụ từ điển trực tuyến dự phòng.
- `DICTIONARY_TIMEOUT_SECONDS=0.3` — ngân sách timeout cứng `300ms` (`FR-005`).
- `DICTIONARY_MAX_TERMS=3` — trần tối đa `3` ứng viên mỗi lượt (`FR-003`).
- `DICTIONARY_CACHE_TTL_SECONDS=86400` — lưu đệm `24h` cho mục từ hợp lệ (`FR-005`).
- `DICTIONARY_NEGATIVE_CACHE_TTL_SECONDS=3600` — lưu đệm `1h` cho mục từ không tồn tại (`FR-005`).
