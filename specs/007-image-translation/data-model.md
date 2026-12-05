# Data Model: Dịch Chữ Trong Ảnh (`007-image-translation`)

**Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

Gồm 3 lớp dữ liệu: **PostgreSQL (Prisma)** cho dữ liệu bền theo hạn tin nhắn, **Pydantic** cho dữ liệu trao đổi giữa các tầng, và **Redis** cho cache, hạn mức và gộp yêu cầu. Tên trường dùng `snake_case` thống nhất với AI Bridge hiện tại.

---

## 1. PostgreSQL (Prisma) — `[BE]`

### 1.1 Thay đổi enum

```prisma
enum MessageType {
  TEXT
  VOICE // Reserved post-MVP
  IMAGE // 007-image-translation (FR-001)
}

enum LlmTask {
  STT
  TRANSLATE
  AMBIGUITY
  THREAD
  STATE_EXTRACT
  IMAGE_TRANSLATE // 007: tách riêng để đo SC-006 (chi phí/ảnh)
}
```

### 1.2 Model mới `MessageAttachment`

| Trường | Kiểu | Ràng buộc | Nguồn yêu cầu |
|---|---|---|---|
| `id` | `String @db.Uuid` | PK, `uuid()` | |
| `message_id` | `String @db.Uuid` | **unique** (1–1), FK → `messages.id`, `onDelete: Cascade` | FR-001, FR-003 |
| `mime_type` | `String @db.VarChar(20)` | một trong `image/jpeg`, `image/png`, `image/webp` (theo magic bytes) | FR-002, FR-019 |
| `size_bytes` | `Int` | `1 ≤ size_bytes ≤ 5_242_880` | FR-019 |
| `width` | `Int?` | do client gửi kèm, chỉ để hiển thị khung chờ | |
| `height` | `Int?` | như trên | |
| `sha256` | `String @db.Char(64)` | `@@index` | FR-010 (khóa cache) |
| `data` | `Bytes` | BYTEA | R5 |
| `created_at` | `DateTime` | `now()` | |

```prisma
model MessageAttachment {
  id         String   @id @default(uuid()) @db.Uuid
  message_id String   @unique @db.Uuid
  mime_type  String   @db.VarChar(20)
  size_bytes Int
  width      Int?
  height     Int?
  sha256     String   @db.Char(64)
  data       Bytes
  created_at DateTime @default(now())

  message Message @relation(fields: [message_id], references: [id], onDelete: Cascade)

  @@index([sha256])
  @@map("message_attachments")
}
```

`Message` thêm quan hệ ngược `attachment MessageAttachment?`.

### 1.3 Quy ước cho `Message` khi `msg_type = IMAGE`

| Trường | Giá trị |
|---|---|
| `content` | Chú thích người gửi nhập kèm (đã trim, `0..5000` ký tự), hoặc chuỗi rỗng `""` nếu không có. |
| `content_hash` | `sha256` của **ảnh** (trùng `attachment.sha256`). |
| `source_lang` | `null` (ngôn ngữ thật của chữ trong ảnh do OCR quyết định khi dịch). |
| `expires_at` | `created_at + 30 ngày`, giống tin chữ (`THIRTY_DAYS_MS` trong `chat.gateway.ts`). |

- Tin nhắn ảnh **không** tự động dịch khi gửi như tin chữ. Chỉ dịch khi người xem bấm "Dịch ảnh" (spec, Assumptions: "không dịch tự động mọi ảnh").
- Tin nhắn ảnh có chú thích: chú thích vẫn đi qua luồng dịch tin chữ hiện có (`process-message`) như bình thường.

### 1.4 Vòng đời

```text
UPLOADED ──(message_created broadcast)──► AVAILABLE ──(now ≥ expires_at)──► EXPIRED
                                             │                                 │
                                   "Dịch ảnh" (n lần)                 CleanupService (mỗi giờ)
                                             │                         xóa Message → Cascade
                                     cache Redis TTL =                 xóa MessageAttachment
                                     expires_at − now                  (cache tự hết TTL cùng lúc)
```

Truy cập sau `expires_at` bị chặn ngay bằng bộ lọc truy vấn (giống tin chữ) và trả `410 MESSAGE_EXPIRED`, kể cả khi cleanup chưa chạy (FR-003).

### 1.5 `LlmUsageLog`

Không đổi schema. Mỗi lần dịch ảnh có chi phí thì ghi 1 dòng: `task = IMAGE_TRANSLATE`, `message_id` = id tin nhắn ảnh (web chat) hoặc `null` (Extension), `cost_usd` = tổng chi phí của ảnh. Guest không ghi (chi phí `$0`).

---

## 2. Pydantic (`src/models/image_schemas.py`) — `[AI]`

Đây là nguồn sự thật của [contracts/ai-bridge-image.md](./contracts/ai-bridge-image.md). Kiểu TypeScript trong `ai-bridge.client.ts` phải khớp 1–1.

### 2.1 `ImageTranslateRequest(UnifiedMessageEvent)`

Kế thừa `UnifiedMessageEvent` (constitution §III, research R15), theo tiền lệ `InternalWritingAssistRequest`.

| Trường | Kiểu | Kiểm tra | Ghi chú |
|---|---|---|---|
| `platform` | `Literal["webapp","chrome_extension","extension_zalo","extension_messenger","extension_discord"]` | | Ghi đè để có thêm `extension_discord` |
| `trigger_mode` | `Literal["image_translate"]` | | |
| `input_type` | `Literal["image"]` | | Ghi đè `Literal["text"]` của lớp cha |
| `room_id` | `str` | | Web chat: `conversation_id`; Extension VIP: `ext:{user_id}`; Guest: `ext:guest:{install_id}` |
| `message_id` | `str` | | Web chat: id tin ảnh; Extension: UUID mới. Dùng làm mã yêu cầu trong log |
| `sender_id`, `sender_name` | `str` | | Người yêu cầu dịch (Guest: `guest` / `Guest`) |
| `raw_content` | `str` | `0..5000` ký tự | Chú thích của tin ảnh, hoặc `""` |
| `target_langs` | `list[Literal["vi","en","ja"]]` | **đúng 1 phần tử** | FR-006, FR-007 |
| `recent_messages` | `list[str]` | phải rỗng | Ngữ cảnh lấy từ chính các đoạn trong ảnh (FR-009) |
| `tier` | `Literal["vip","guest"]` | | `guest` → không LLM, không Glossary (FR-016) |
| `image_base64` | `str` | decode được; sau decode `1..5_242_880` byte | FR-019 |
| `mime_type` | `Literal["image/jpeg","image/png","image/webp"]` | phải khớp nội dung Pillow đọc ra | FR-002 |
| `cache_ttl_seconds` | `int` | `60 ≤ x ≤ 2_592_000` (30 ngày) | R10 |

### 2.2 `BoundingBox`

`x, y, w, h: float`, mỗi giá trị trong `[0, 1]`, tính theo kích thước ảnh **sau khi xoay EXIF**. Ràng buộc `x + w ≤ 1`, `y + h ≤ 1` (làm tròn 4 chữ số). Đáp ứng FR-005 và R13.

### 2.3 `TextBlock` (thực thể "Đoạn chữ")

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `index` | `int` | Thứ tự đọc, bắt đầu từ 0 (FR-009) |
| `original_text` | `str` | Chữ gốc, **không** che PII (chỉ trả cho người được xem ảnh) |
| `source_lang` | `str` | `vi`/`en`/`ja`/… hoặc `und` |
| `bbox` | `BoundingBox` | |
| `confidence` | `float` | `[0,1]` = trung bình độ tin cậy Tesseract của các từ / 100 |
| `low_confidence` | `bool` | `confidence < 0.6` (FR-008, FR-019) |
| `needs_translation` | `bool` | `false` nếu `source_lang == target_lang` (FR-008) |
| `translated_text` | `str \| None` | `null` khi `needs_translation = false` hoặc khi `status = FAILED` |
| `source` | `Literal["llm","fallback","free_mt","cache","mock","none"]` | FR-011 (`AI` trong spec = `llm`; `none` khi không cần dịch) |
| `status` | `Literal["OK","FALLBACK","FAILED","SKIPPED"]` | `SKIPPED` = không cần dịch |
| `pii_masked` | `bool` | `true` nếu đoạn có PII đã được che trước khi gửi đi dịch |
| `safety_warning` | `str \| None` | Mã cảnh báo từ `inspect_message_safety` (FR-017) |

### 2.4 `ImageTranslationResult` (thực thể "Kết quả dịch ảnh")

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `image_sha256` | `str` | |
| `target_lang` | `str` | |
| `tier` | `"vip" \| "guest"` | |
| `status` | `Literal["OK","PARTIAL","NO_TEXT","ALREADY_TARGET_LANG","OCR_UNAVAILABLE"]` | US1-AS6, US4-AS2. `PARTIAL` = có đoạn `FAILED` hoặc bị cắt ở 50 |
| `image_width`, `image_height` | `int` | Kích thước sau xoay EXIF, trước khi thu nhỏ |
| `total_blocks` | `int` | Số đoạn OCR phát hiện được (M) |
| `translated_blocks` | `int` | Số đoạn đã xử lý (`≤ 50`) |
| `truncated` | `bool` | `total_blocks > 50` (edge case "Đã dịch 50/M") |
| `blocks` | `list[TextBlock]` | `len ≤ 50` |
| `ocr_engine` | `Literal["tesseract","fixture"]` | Chế độ thử được đánh dấu rõ (US4-AS3) |
| `cached` | `bool` | US1-AS5 |
| `latency_ms` | `int` | |
| `usage` | `ImageUsage \| None` | `{provider, model, input_tokens, output_tokens, cost_usd}`, cộng dồn cả ảnh |

### 2.4b `InternalImageTranslationResponse(UnifiedTranslationResult)`

Phản hồi của `/internal/v1/translate-image`, kế thừa `UnifiedTranslationResult` (research R15):

| Trường | Giá trị |
|---|---|
| `message_id` | Lấy từ yêu cầu |
| `detected_lang` | Ngôn ngữ nguồn chiếm đa số trong các đoạn, hoặc `und` khi không có chữ |
| `translations` | `[]` nếu không có đoạn nào được dịch; nếu có thì **1** `UnifiedTranslationItem` tóm tắt: `target_lang`, `translated_text` = bản dịch các đoạn nối bằng `\n` theo thứ tự đọc (đoạn không cần dịch giữ chữ gốc), `engine`/`source` = `CACHE`/`cache` nếu `cached`, `LLM`/`llm` nếu có đoạn dịch bằng LLM hoặc mock, còn lại `MT_FALLBACK`/`fallback`; `status` = `OK`, hoặc `FALLBACK` nếu có đoạn fallback, hoặc `FAILED` nếu mọi đoạn cần dịch đều lỗi; `usage` = `usage` của ảnh |
| `image_translation` | `ImageTranslationResult` đầy đủ (bảng §2.4) |

**Quy tắc suy ra `status`**:
1. OCR không khả dụng → `OCR_UNAVAILABLE` (Python trả HTTP 503, NestJS chuyển tiếp).
2. `total_blocks == 0` → `NO_TEXT`.
3. Mọi đoạn đều `needs_translation = false` → `ALREADY_TARGET_LANG`.
4. Có đoạn `FAILED` hoặc `truncated` → `PARTIAL`.
5. Còn lại → `OK`.

### 2.5 Trạng thái trong graph (`ImageTranslationState`, TypedDict)

`request` (`ImageTranslateRequest`), `image` (Pillow, đã tiền xử lý), `ocr_blocks`, `masked_by_index: dict[int,str]`, `pii_maps: dict[int,dict]`, `safety_by_index`, `glossary_by_lang`, `translations_by_index`, `failed_indices: list[int]`, `usage`, `start_time`. Graph không lưu ảnh ra ngoài phạm vi một lần gọi.

---

## 3. Redis — `[AI]` + `[BE]`

| Khóa | Chủ sở hữu | Giá trị | TTL | Nguồn yêu cầu |
|---|---|---|---|---|
| `img:ocr:v1:{sha256}` | AI | JSON `{blocks:[…không có bản dịch…], width, height, total_blocks, ocr_engine}` | `cache_ttl_seconds` của yêu cầu đầu tiên | FR-010 |
| `img:tr:v1:{sha256}:{target_lang}:{tier}` | AI | JSON `ImageTranslationResult` (không gồm `cached`/`latency_ms`) | `cache_ttl_seconds` | FR-010, US1-AS5 |
| `rl:img:user:{user_id}` | BE | bộ đếm | 60s (đặt khi `INCR` lần đầu) | FR-019 (VIP 10/phút) |
| `rl:img:guest:{install_id}` | BE | bộ đếm | 60s | FR-019 (Guest 3/phút) |
| `inflight:img:{sha256}:{target_lang}:{tier}` | BE | `1` | 30s (an toàn khi tiến trình chết) | R9: yêu cầu trùng không bị tính thêm |

Gộp yêu cầu trùng ở Python dùng `dict[str, asyncio.Future]` trong bộ nhớ tiến trình, không lưu Redis.

**Quyền riêng tư**: giá trị cache chứa chữ gốc của ảnh, nên TTL **không bao giờ vượt** hạn của ảnh. Web chat = `expires_at − now`; Extension = `1800s`. Khóa chỉ chứa `sha256`, không chứa `user_id` (trừ khóa hạn mức) và không chứa nội dung.

---

## 4. Ánh xạ thực thể spec → mô hình

| Thực thể trong spec | Hiện thực |
|---|---|
| Tin nhắn ảnh | `Message (msg_type=IMAGE)` + `MessageAttachment` |
| Kết quả nhận dạng chữ | Redis `img:ocr:v1:{sha256}` (danh sách `TextBlock` chưa có bản dịch) |
| Đoạn chữ | `TextBlock` |
| Kết quả dịch ảnh | `ImageTranslationResult` + Redis `img:tr:v1:*` |
| Yêu cầu dịch ảnh | `ImageTranslateRequest` (nội bộ) + bộ đếm `rl:img:*` + dòng `LlmUsageLog` |
