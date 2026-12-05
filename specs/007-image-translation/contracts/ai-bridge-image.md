# Contract: AI Bridge — Image Translation (NestJS ↔ Python AI Service)

**Feature**: `007-image-translation` | **Version**: 1.0.0 | **Date**: 2026-12-05

**Mở rộng**: [`specs/002-webapp-mvp/contracts/ai-bridge.md`](../../002-webapp-mvp/contracts/ai-bridge.md). Hợp đồng này giữ nguyên cách xác thực, base URL (`AI_SERVICE_URL`, mặc định `http://localhost:8000/internal/v1`) và quy ước `snake_case`.

Nguồn sự thật của schema là Pydantic `src/models/image_schemas.py` ([data-model.md §2](../data-model.md#2-pydantic-srcmodelsimage_schemaspy--ai)). Kiểu TypeScript trong `backend/src/common/ai/ai-bridge.client.ts` phải khớp 1–1.

---

## `POST /internal/v1/translate-image`

**Headers**: `Content-Type: application/json`, `X-Internal-Secret: <INTERNAL_API_SECRET>` (dùng `verify_internal_secret` có sẵn).

**Timeout phía NestJS**: `8000ms` cho riêng lời gọi này (`translateImage`). Giá trị này lớn hơn P95 `5s` để AI Service kịp tự chuyển sang fallback và trả `PARTIAL`, thay vì NestJS cắt ngang. Hết timeout thì NestJS trả `503 OCR_UNAVAILABLE`.

### Request — `ImageTranslateRequest`

```json
{
  "request_id": "0c7b2a7e-3f1d-4a55-9d0e-6a1f6c2b9e11",
  "platform": "webapp",
  "tier": "vip",
  "image_base64": "UklGRl…",
  "mime_type": "image/webp",
  "target_lang": "ja",
  "room_id": "a2b6…",
  "cache_ttl_seconds": 2591000
}
```

| Trường | Ràng buộc |
|---|---|
| `platform` | `webapp` \| `chrome_extension` \| `extension_zalo` \| `extension_messenger` \| `extension_discord` |
| `tier` | `vip` \| `guest` |
| `image_base64` | base64 chuẩn (không có tiền tố `data:`); sau decode `1..5_242_880` byte |
| `mime_type` | `image/jpeg` \| `image/png` \| `image/webp`; phải khớp định dạng Pillow nhận ra |
| `target_lang` | `vi` \| `en` \| `ja` |
| `room_id` | chuỗi hoặc `null` |
| `cache_ttl_seconds` | `60..2_592_000` |

### Response 200 — `ImageTranslationResult`

Giống ví dụ tại [image-translation-api.md §3](./image-translation-api.md#3-dịch-ảnh-trong-web-chat), **kèm** trường `usage` (NestJS dùng để ghi `LlmUsageLog` rồi bỏ đi trước khi trả client):

```json
"usage": { "provider": "google", "model": "gemini-3.5-flash-lite", "input_tokens": 612, "output_tokens": 188, "cost_usd": 0.00031 }
```
`usage` = `null` khi `tier = "guest"`, khi trả từ cache, hoặc khi không có đoạn nào cần dịch.

### Lỗi

| HTTP | `detail.code` | Khi nào | NestJS chuyển thành |
|---|---|---|---|
| 401 | — | Sai hoặc thiếu `X-Internal-Secret` | 503 `OCR_UNAVAILABLE` (log lỗi cấu hình) |
| 422 | — | Pydantic từ chối schema | 400 `VALIDATION_ERROR` |
| 400 | `INVALID_IMAGE` | Base64 hỏng, Pillow không mở được, định dạng lệch `mime_type`, hoặc vượt `IMAGE_MAX_PIXELS` (chặn decompression bomb) | 400 `INVALID_IMAGE` |
| 413 | `IMAGE_TOO_LARGE` | Sau decode `> 5_242_880` byte (phòng thủ lớp 2) | 413 `IMAGE_TOO_LARGE` |
| 503 | `OCR_UNAVAILABLE` | `OCR_ENGINE=none`, thiếu binary Tesseract, hoặc OCR vượt timeout `IMAGE_OCR_TIMEOUT_SECONDS` | 503 `OCR_UNAVAILABLE` |

Thân lỗi của FastAPI: `{"detail": {"code": "INVALID_IMAGE", "message": "…"}}`. Python **không bao giờ** trả 500 cho lỗi LLM hoặc lỗi dịch: những lỗi đó được hấp thụ thành `status: "PARTIAL"` hoặc nguồn `fallback`.

### Hành vi bắt buộc

1. **Cache**: Nếu có `img:tr:v1:{sha256}:{target_lang}:{tier}` thì trả ngay với `cached: true`. Nếu chỉ có `img:ocr:v1:{sha256}` thì bỏ qua OCR và chạy tiếp từ bước guardrail.
2. **Gộp yêu cầu trùng**: Các yêu cầu cùng khóa dịch đến trong lúc một yêu cầu đang chạy sẽ chờ cùng một `Future` và nhận cùng kết quả.
3. **Guest** (`tier = "guest"`): không gọi `retrieve_glossary_terms`, không gọi LLM. Mọi đoạn cần dịch đi qua `call_fallback_mt` và mang `source: "free_mt"`. PII vẫn được che trước khi gọi.
4. **VIP**: dịch tất cả đoạn cần dịch trong **1** lần gọi LLM, timeout `IMAGE_LLM_TIMEOUT_SECONDS` (mặc định `2.0`). Đoạn thiếu, sai chỉ số hoặc rỗng → `call_fallback_mt` cho từng đoạn → `source: "fallback"`, `status: "FALLBACK"`. Fallback cũng lỗi → `status: "FAILED"`, `translated_text: null`.
5. **Giới hạn**: OCR có thể phát hiện M đoạn, nhưng chỉ 50 đoạn đầu theo thứ tự đọc được xử lý; khi đó `truncated = M > 50`.
6. **Ghi log**: chỉ được ghi `request_id`, `image_sha256[:12]`, `size_bytes`, `width×height`, `total_blocks`, `tier`, nguồn theo đoạn (đếm), `latency_ms`, `cost_usd`. **Cấm** ghi `image_base64`, `original_text`, `translated_text`.
7. **Chế độ thử**: với `OCR_ENGINE=fixture`, `ocr_engine = "fixture"`. Khi bật mock LLM thì `source = "mock"`.

---

## Bổ sung kiểu cho `ai-bridge.client.ts`

```ts
export type ImageTier = 'vip' | 'guest';
export type ImageBlockSource = 'llm' | 'fallback' | 'free_mt' | 'cache' | 'mock' | 'none';
export type ImageResultStatus = 'OK' | 'PARTIAL' | 'NO_TEXT' | 'ALREADY_TARGET_LANG' | 'OCR_UNAVAILABLE';

export interface ImageTranslateRequest {
  request_id: string;
  platform: 'webapp' | 'chrome_extension' | 'extension_zalo' | 'extension_messenger' | 'extension_discord';
  tier: ImageTier;
  image_base64: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  target_lang: 'vi' | 'en' | 'ja';
  room_id: string | null;
  cache_ttl_seconds: number;
}

export interface ImageTextBlock {
  index: number;
  original_text: string;
  source_lang: string;
  bbox: { x: number; y: number; w: number; h: number };
  confidence: number;
  low_confidence: boolean;
  needs_translation: boolean;
  translated_text: string | null;
  source: ImageBlockSource;
  status: 'OK' | 'FALLBACK' | 'FAILED' | 'SKIPPED';
  pii_masked: boolean;
  safety_warning: string | null;
}

export interface ImageTranslationResult {
  image_sha256: string;
  target_lang: string;
  tier: ImageTier;
  status: ImageResultStatus;
  image_width: number;
  image_height: number;
  total_blocks: number;
  translated_blocks: number;
  truncated: boolean;
  ocr_engine: 'tesseract' | 'fixture';
  cached: boolean;
  latency_ms: number;
  blocks: ImageTextBlock[];
  usage: { provider: string; model: string; input_tokens: number; output_tokens: number; cost_usd: number } | null;
}
```

---

## Cấu hình mới (Python `src/config.py`, ghi vào `.env.example`)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `OCR_ENGINE` | `auto` | `auto` \| `tesseract` \| `fixture` \| `none` (R11) |
| `TESSERACT_CMD` | `tesseract` | Đường dẫn binary (Windows dev có thể trỏ tới `C:\Program Files\Tesseract-OCR\tesseract.exe`) |
| `IMAGE_OCR_TIMEOUT_SECONDS` | `2.5` | Ngân sách OCR trong P95 `5s` |
| `IMAGE_LLM_TIMEOUT_SECONDS` | `2.0` | Ngân sách dịch theo lô trước khi chuyển fallback |
| `IMAGE_MAX_SIDE_PX` | `2000` | Thu nhỏ cạnh dài trước OCR |
| `IMAGE_MAX_PIXELS` | `40000000` | Chặn decompression bomb (Pillow) |
| `IMAGE_MAX_BLOCKS` | `50` | FR-019 |
| `IMAGE_LOW_CONFIDENCE` | `0.6` | FR-019 |
| `IMAGE_FIXTURE_PATH` | `eval/datasets/image_translation/ground_truth.yaml` | Dùng cho `OCR_ENGINE=fixture` |

Hằng số thuộc FR-019 (`IMAGE_MAX_BLOCKS`, `IMAGE_LOW_CONFIDENCE`, `5 MB`, hạn mức) phải có chú thích trỏ về FR-019 trong code (constitution §I). NestJS đọc `IMAGE_RATE_LIMIT_VIP=10`, `IMAGE_RATE_LIMIT_GUEST=3`, `IMAGE_MAX_BYTES=5242880` từ `ConfigService`.
