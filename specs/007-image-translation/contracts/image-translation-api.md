# Contract: Image Translation Public API (Client ↔ NestJS)

**Feature**: `007-image-translation` | **Version**: 1.0.0 | **Date**: 2026-12-05

**Base URL**: `/api/v1` (NestJS `setGlobalPrefix`) | **Bên dùng**: Web App (`frontend/`), Browser Extension (`extension/`)

Kiểu dữ liệu `ImageTranslationResult`, `TextBlock`, `BoundingBox` định nghĩa tại [data-model.md §2](../data-model.md#2-pydantic-srcmodelsimage_schemaspy--ai). NestJS trả nguyên kết quả từ AI Service, chỉ bỏ trường `usage` khi trả cho client.

---

## Quy ước chung

### Xác thực
| Endpoint | Cách xác thực |
|---|---|
| Web chat, Extension VIP | `Authorization: Bearer <JWT>` (`JwtAuthGuard` toàn cục) |
| Extension Guest | `@Public()` + header bắt buộc `X-LC-Install-Id: <uuid v4>` |

### Phong bì lỗi (giữ nguyên `HttpExceptionFilter` hiện có)

```json
{ "statusCode": 429, "code": "RATE_LIMITED", "message": "Bạn đã dịch quá nhiều ảnh, vui lòng thử lại sau 23 giây.", "retry_after_seconds": 23 }
```

`retry_after_seconds` chỉ có khi lỗi là `429`. Header `Retry-After` cũng được đặt cùng giá trị.

### Bảng mã lỗi

| HTTP | `code` | Khi nào | Yêu cầu |
|---|---|---|---|
| 400 | `INVALID_IMAGE` | Thiếu file, magic bytes không phải JPEG/PNG/WebP, hoặc AI Service không giải mã được ảnh | FR-002 |
| 400 | `VALIDATION_ERROR` | `target_lang` ngoài `vi`/`en`/`ja`; thiếu `X-LC-Install-Id` hoặc không phải UUID; chú thích > 5000 ký tự | FR-006, FR-016 |
| 401 | `UNAUTHORIZED` | JWT thiếu hoặc hết hạn (endpoint VIP/web) | |
| 403 | `FORBIDDEN` | Không phải thành viên phòng chat của tin nhắn | FR-004 |
| 403 | `LOCKED` | Tài khoản bị khóa → Extension hạ cấp về Guest (theo 003) | |
| 404 | `MESSAGE_NOT_FOUND` | Không có tin nhắn, hoặc tin nhắn không phải `IMAGE` | |
| 410 | `MESSAGE_EXPIRED` | `now ≥ expires_at` | FR-003 |
| 413 | `IMAGE_TOO_LARGE` | File `> 5 MB` (multer `limits.fileSize`) | FR-019 |
| 429 | `RATE_LIMITED` | VIP `> 10` ảnh/phút/tài khoản; Guest `> 3` ảnh/phút/install_id | FR-019 |
| 402 | `BUDGET_EXHAUSTED` | Hết ngân sách demo (`TokenBudgetService`), chỉ VIP | giữ hành vi 002/003 |
| 503 | `OCR_UNAVAILABLE` | AI Service báo OCR không khả dụng, hoặc AI Service không phản hồi | FR-021, US4-AS2 |

Không trả `500` khi chỉ một phần đoạn chữ dịch lỗi: khi đó trả `200` với `status: "PARTIAL"` (FR-020).

---

## 1. Gửi tin nhắn ảnh (web chat)

`POST /conversations/:id/images` — `multipart/form-data`

| Trường form | Bắt buộc | Mô tả |
|---|---|---|
| `image` | ✔ | File ảnh (client đã thu nhỏ, xem quickstart) |
| `caption` | | Chú thích, `0..5000` ký tự |
| `width`, `height` | | Kích thước sau khi thu nhỏ (số nguyên dương) |
| `client_temp_id` | | Để client ghép tin nhắn tạm (giống `send_message`) |
| `reply_to_id` | | UUID |

**Throttle**: dùng chung giới hạn `30` tin nhắn/phút/user của `send_message` (`checkSendRateLimit`). Gửi ảnh **không** tính vào hạn mức dịch ảnh.

**201 Created**
```json
{
  "message_id": "6f1c…",
  "conversation_id": "a2b…",
  "msg_type": "IMAGE",
  "image": { "url": "/api/v1/messages/6f1c…/image", "mime_type": "image/webp", "size_bytes": 412337, "width": 1536, "height": 2048, "sha256": "9d2e…" },
  "content": "Báo giá tháng 12",
  "created_at": "2026-12-05T08:12:44.120Z",
  "expires_at": "2027-01-04T08:12:44.120Z"
}
```

**Sự kiện WebSocket** (phòng `conv:{conversation_id}`), mở rộng tương thích ngược sự kiện `message_created` hiện có:
```json
{
  "client_temp_id": "tmp-123",
  "message_id": "6f1c…",
  "conversation_id": "a2b…",
  "sender": { "id": "u1", "display_name": "Lan" },
  "msg_type": "IMAGE",
  "content": "Báo giá tháng 12",
  "image": { "url": "/api/v1/messages/6f1c…/image", "mime_type": "image/webp", "width": 1536, "height": 2048 },
  "source_lang": "und",
  "thread_id": null,
  "reply_to_id": null,
  "created_at": "2026-12-05T08:12:44.120Z"
}
```
Phần mở rộng này phải được ghi thêm vào [`specs/002-webapp-mvp/contracts/websocket-events.md`](../../002-webapp-mvp/contracts/websocket-events.md) trong cùng PR (constitution §III). Client cũ không biết `IMAGE` thì bỏ qua trường `image` và hiển thị `content`. Nếu `content` có chữ, chú thích được dịch qua luồng `message_translated` hiện có.

**Lỗi**: 400 `INVALID_IMAGE`/`VALIDATION_ERROR`, 403 `FORBIDDEN`, 413 `IMAGE_TOO_LARGE`, 429 `VALIDATION_ERROR` (gửi quá nhanh, giữ thông điệp hiện có).

---

## 2. Tải ảnh của tin nhắn

`GET /messages/:id/image` — JWT

- **200**: thân là bytes ảnh, kèm `Content-Type` = `mime_type`, `Cache-Control: private, max-age=3600`, `Content-Length`, `X-Content-Type-Options: nosniff`.
- **403** `FORBIDDEN` (không phải thành viên) · **404** `MESSAGE_NOT_FOUND` · **410** `MESSAGE_EXPIRED`.

Frontend tải bằng `fetch` có header `Authorization`, rồi gán `URL.createObjectURL(blob)` cho thẻ `<img>` (R6).

---

## 3. Dịch ảnh trong web chat

`POST /messages/:id/translate-image` — JWT, `application/json`

```json
{ "target_lang": "ja" }
```
`target_lang` không bắt buộc: mặc định là `preferred_lang` của người gọi. Nếu `preferred_lang` không thuộc `vi`/`en`/`ja` thì trả 400 `VALIDATION_ERROR`.

Xử lý: kiểm tra thành viên phòng → kiểm tra hạn → hạn mức `rl:img:user` → đặt trước ngân sách → gọi AI với `tier: "vip"`, `room_id = conversation_id`, `message_id` = id tin ảnh, `cache_ttl_seconds = max(60, expires_at − now)` → ghi `LlmUsageLog(task=IMAGE_TRANSLATE)`. Client nhận `image_translation` của phản hồi nội bộ (không có `usage`).

**200 OK** — `ImageTranslationResult` (bỏ `usage`):
```json
{
  "image_sha256": "9d2e…",
  "target_lang": "ja",
  "tier": "vip",
  "status": "OK",
  "image_width": 1536,
  "image_height": 2048,
  "total_blocks": 3,
  "translated_blocks": 3,
  "truncated": false,
  "ocr_engine": "tesseract",
  "cached": false,
  "latency_ms": 2870,
  "blocks": [
    {
      "index": 0,
      "original_text": "BÁO GIÁ KHUNG GẦM VF8",
      "source_lang": "vi",
      "bbox": { "x": 0.08, "y": 0.05, "w": 0.84, "h": 0.06 },
      "confidence": 0.93,
      "low_confidence": false,
      "needs_translation": true,
      "translated_text": "VF8 シャシー見積書",
      "source": "llm",
      "status": "OK",
      "pii_masked": false,
      "safety_warning": null
    },
    {
      "index": 1,
      "original_text": "Liên hệ: 0912 345 678",
      "source_lang": "vi",
      "bbox": { "x": 0.08, "y": 0.81, "w": 0.52, "h": 0.04 },
      "confidence": 0.88,
      "low_confidence": false,
      "needs_translation": true,
      "translated_text": "連絡先: 0912 345 678",
      "source": "llm",
      "status": "OK",
      "pii_masked": true,
      "safety_warning": null
    },
    {
      "index": 2,
      "original_text": "Total: 1,250 USD",
      "source_lang": "en",
      "bbox": { "x": 0.55, "y": 0.70, "w": 0.37, "h": 0.05 },
      "confidence": 0.52,
      "low_confidence": true,
      "needs_translation": true,
      "translated_text": "合計: 1,250 USD",
      "source": "fallback",
      "status": "FALLBACK",
      "pii_masked": false,
      "safety_warning": null
    }
  ]
}
```

**Các trường hợp không phải lỗi** (luôn trả 200, client hiển thị thông điệp theo `status`):
| `status` | Thông điệp client |
|---|---|
| `NO_TEXT` | "Không tìm thấy chữ trong ảnh" |
| `ALREADY_TARGET_LANG` | "Ảnh đã ở ngôn ngữ của bạn" |
| `PARTIAL` + `truncated` | "Đã dịch {translated_blocks}/{total_blocks} đoạn đầu tiên" |
| `PARTIAL` (có đoạn `FAILED`) | Hiển thị các đoạn còn lại, đoạn lỗi ghi "Không dịch được đoạn này" |

---

## 4. Dịch ảnh từ Extension — VIP

`POST /extension/translate-image` — JWT, `multipart/form-data`

| Trường form | Bắt buộc | Mô tả |
|---|---|---|
| `image` | ✔ | Bytes ảnh lấy theo R7 |
| `target_lang` | ✔ | `vi`/`en`/`ja` (ngôn ngữ ưu tiên đã đồng bộ) |
| `platform` | | `messenger`/`zalo`/`discord`/`telegram`/`web` (mặc định `web`) |

Xử lý giống §3, nhưng `room_id = ext:{user_id}`, `message_id` = UUID mới, `cache_ttl_seconds = 1800`, `LlmUsageLog.message_id = null`.

**200 OK**: `ImageTranslationResult` với `tier: "vip"`. **Lỗi**: như bảng chung (trừ 403 `FORBIDDEN`/404/410).

---

## 5. Dịch ảnh từ Extension — Guest

`POST /extension/guest/translate-image` — `@Public()`, `multipart/form-data`, header `X-LC-Install-Id`

Trường form giống §4. Xử lý: hạn mức `rl:img:guest:{install_id}` (3/phút) → gọi AI với `tier: "guest"`, `room_id = ext:guest:{install_id}`, `sender_id = "guest"`, `cache_ttl_seconds = 1800`. Không đặt ngân sách và không ghi `LlmUsageLog`. Vẫn chịu `ThrottlerGuard` mặc định 60 yêu cầu/phút/IP.

**200 OK**: `ImageTranslationResult` với `tier: "guest"`. Mọi đoạn cần dịch có `source: "free_mt"` (hoặc `cache`), và không có Glossary.

Extension hiển thị kèm dải thông báo khóa VIP: **"Dịch AI ngữ cảnh & Glossary — Cần đăng nhập tài khoản LinguaChat"** và nút **"Đăng nhập qua Web"** (FR-016, US2-AS4).

---

## 6. Thông điệp Extension nội bộ (`chrome.runtime`)

Giữa content script `image-translate.js` và `background.js`:

| `type` | Chiều | Payload | Phản hồi |
|---|---|---|---|
| `LC_IMAGE_TRANSLATE_START` | bg → content | `{ request_id, src_url }` | content hiện trạng thái đang xử lý cạnh ảnh vừa chuột phải |
| `LC_IMAGE_READ_BLOB` | bg → content | `{ src_url }` (blob:/data:) | `{ ok, base64?, mime_type?, error? }` |
| `LC_IMAGE_ELEMENT_RECT` | bg → content | `{ src_url }` | `{ ok, rect:{x,y,width,height}, dpr }` (dùng cho chụp vùng nhìn thấy) |
| `LC_IMAGE_TRANSLATE_RESULT` | bg → content | `{ request_id, result: ImageTranslationResult, locked_features: string[] }` | content vẽ danh sách + overlay |
| `LC_IMAGE_TRANSLATE_ERROR` | bg → content | `{ request_id, code, message, retry_after_seconds? }` | content hiện lỗi thân thiện |

`locked_features` = `["ai_context","glossary"]` khi Guest, `[]` khi VIP.
