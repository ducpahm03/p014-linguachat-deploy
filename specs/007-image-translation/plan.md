# Implementation Plan: Dịch Chữ Trong Ảnh Cho Web Chat & Browser Extension (`007-image-translation`)

**Branch**: `007-image-translation` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/007-image-translation/spec.md`

---

## Summary

Cho phép dịch chữ trong ảnh ở hai nơi: **web chat** (gửi ảnh trong phòng, người xem bấm "Dịch ảnh") và **Browser Extension** (chuột phải vào ảnh trên trang bất kỳ). Cả hai cùng đi qua một năng lực dùng chung trong Python AI Service.

Hướng kỹ thuật (chi tiết và lý do ở [research.md](./research.md)):
- **OCR riêng bằng Tesseract** (`vie`/`eng`/`jpn`, chọn gói theo chữ viết qua OSD), nằm sau cổng `OcrEngine` có bản `fixture` cho chế độ thử (R1, R2, R11).
- Graph mới **`image_translation_graph`** cùng hình dạng với `translation_graph` (`ocr → guardrail_and_filter → retrieve_glossary → translate_blocks → fallback_mt → finalize`). Graph dùng lại các hàm che PII, lọc an toàn, nhận diện ngôn ngữ, Glossary và fallback hiện có, và dịch **tất cả đoạn của một ảnh trong 1 lần gọi LLM** để đạt `≤ $0.02/ảnh` và P95 `≤ 5s` (R3, R4).
- **NestJS** làm cổng: nhận multipart, kiểm tra magic bytes và giới hạn `5 MB`, xác thực JWT hoặc Guest `install_id`, đếm hạn mức (VIP `10`/phút, Guest `3`/phút), lưu ảnh web chat vào bảng `message_attachments` (BYTEA) có cùng hạn với tin nhắn (R5, R6, R8, R9).
- Cache OCR và cache bản dịch theo `sha256` của ảnh, kèm gộp các yêu cầu trùng đang chạy (R10).
- **Frontend**: bật nút gửi ảnh có sẵn trong `ChatArea`, thêm hiển thị tin nhắn ảnh và bảng kết quả dạng danh sách hoặc chồng lên ảnh.
- **Extension**: thêm menu chuột phải, lấy ảnh theo 3 bước (fetch → content script → chụp vùng nhìn thấy) và hiển thị lớp bản dịch trên trang (R7, R13).

---

## Technical Context

**Language/Version**: Python 3.11 (AI Service `src/`); TypeScript 5 + NestJS 10 (`backend/`); React 18 + Vite (`frontend/`); JavaScript MV3 (`extension/`)

**Primary Dependencies**: Dùng lại FastAPI, LangGraph, Pydantic v2, `httpx`, `redis.asyncio`, Prisma 6, `@nestjs/platform-express` (multer), Socket.IO. **Mới**: Tesseract 5 + `vie`/`jpn` (apt), `pytesseract`, `Pillow`, `@types/multer` (dev). Xem R14.

**Storage**: PostgreSQL (Neon): enum `MessageType` thêm `IMAGE`; bảng mới `message_attachments` (BYTEA, xóa dây chuyền theo `messages`). Redis: `img:ocr:v1:*`, `img:tr:v1:*`, `rl:img:*`, `inflight:img:*` (tự lùi về RAM khi test). Chi tiết ở [data-model.md](./data-model.md).

**Testing**: `pytest` + `pytest-asyncio` (OCR `fixture` + `llm_fn`/`fallback_fn` tiêm vào, không gọi mạng); Jest cho NestJS (`*.spec.ts` + `test/*.e2e-spec.ts`; mock `AiBridgeClient`, Prisma, Redis); Vitest + Testing Library cho frontend; Vitest + jsdom cho extension (mock `chrome.*`, theo `extension/tests/*.test.mjs` sẵn có); eval `python eval/image_translation_eval.py`.

**Target Platform**: Docker Linux trên Render (AI Service + Backend, gói free 512 MB RAM); Vercel (Frontend); Chrome/Edge MV3.

**Project Type**: Monorepo web app 4 thành phần (AI microservice, API gateway, SPA, browser extension).

**Performance Goals**: P95 từ lúc bấm "Dịch ảnh" đến kết quả đầy đủ `≤ 5s` (FR-019). Ngân sách nội bộ dự kiến: tải lên và kiểm tra `≤ 0.5s`, OCR `≤ 2.5s`, dịch theo lô `≤ 1.5s` (timeout LLM `LLM_TIMEOUT_SECONDS` theo constitution §II, rồi chuyển fallback). Kết quả đã cache `< 1s` (SC-003).

**Constraints**: Ảnh JPEG/PNG/WebP `≤ 5 MB`; `≤ 50` đoạn/ảnh; tin cậy thấp `< 0.6`; chi phí `≤ $0.02/ảnh` (FR-019). Không gửi PII ở dạng rõ ra ngoài; không ghi ảnh hay chữ gốc vào log (FR-017, FR-018). RAM của AI Service `< 512 MB`.

**Scale/Scope**: Phạm vi MVP demo: vài chục người dùng đồng thời, 1 instance AI Service. Khoảng 4 endpoint REST mới, 1 endpoint nội bộ, 1 graph, 1 migration, 3 component React, 1 module extension.

---

## Constitution Check

*GATE: Kiểm tra trước Phase 0 và kiểm tra lại sau Phase 1.*

| Nguyên tắc | Trước Phase 0 | Sau Phase 1 | Ghi chú |
|---|---|---|---|
| **§I** Ngưỡng nghiệp vụ lấy từ spec | ✅ | ✅ | Mọi ngưỡng (`5 MB`, `50` đoạn, `0.6`, P95 `5s`, `10`/`3` ảnh/phút, `$0.02`, TTL theo `expires_at`/`30 phút`) đã chốt trong Clarifications của spec. Ngân sách con (OCR `2.5s`; LLM `1.5s` lấy đúng từ constitution §II) là phân bổ kỹ thuật **bên trong** P95 `5s`, không phải ngưỡng nghiệp vụ mới. Kích thước thu nhỏ phía client (`2048px`) là tối ưu kỹ thuật, không đổi giới hạn `5 MB`. Hằng số trong code sẽ chú thích trỏ về FR tương ứng. |
| **§II** Test trước & fallback tường minh | ✅ | ✅ | Mỗi Given/When/Then có test tương ứng (danh sách ở [quickstart.md](./quickstart.md)). LLM lỗi hoặc quá `1.5s` (`llm_timeout_seconds`, constitution §II) thì từng đoạn chuyển sang `fallback_mt`, gắn `source: "fallback"`, `status: "FALLBACK"`. OCR không khả dụng thì trả `503 OCR_UNAVAILABLE` rõ ràng, không bao giờ trả 500 trống. |
| **§III** Hợp đồng trước tích hợp | ✅ | ✅ | [contracts/image-translation-api.md](./contracts/image-translation-api.md) (client ↔ NestJS) và [contracts/ai-bridge-image.md](./contracts/ai-bridge-image.md) (NestJS ↔ Python) có endpoint, schema, mã lỗi và hành vi khi lỗi. Yêu cầu nội bộ `ImageTranslateRequest` kế thừa `UnifiedMessageEvent` (`input_type: "image"`, `trigger_mode: "image_translate"`) và phản hồi `InternalImageTranslationResponse` kế thừa `UnifiedTranslationResult` + trường `image_translation`, theo tiền lệ `InternalWritingAssistRequest` của 005. `ImageTranslationResult` là kết quả dùng chung cho web chat và Extension (FR-023). |
| **§IV** Bảo mật & Ephemeral | ✅ | ✅ | Không có secret mới. Ảnh web chat hết hạn cùng tin nhắn, cache Extension TTL `1800s`. PII che theo từng đoạn. Log chỉ có siêu dữ liệu. Kiểm tra đầu vào bằng DTO + magic bytes (NestJS) và Pydantic + Pillow `MAX_IMAGE_PIXELS` (Python). Extension không xin `<all_urls>`. |
| **§V** Đơn giản & ranh giới monorepo | ⚠️ | ✅ (có giải trình) | Thêm phụ thuộc hệ thống Tesseract và lưu ảnh bằng BYTEA, ghi ở Complexity Tracking. Mỗi tầng chỉ sửa trong ranh giới của mình: `[AI]` `src/`, `eval/`; `[BE]` `backend/`; `[FE]` `frontend/`; `[FS]` `extension/`, `Dockerfile`, `render.yaml`. |
| **§VI** Cộng tác qua Issues & PR | ✅ | ✅ | `tasks.md` (bước sau) sẽ gắn nhãn `[AI]`/`[BE]`/`[FE]`/`[FS]` và nhánh `007-image-translation/<Txxx>-*`. Không push thẳng `main`. |

**Kết quả**: PASS. Hai điểm §V có giải trình bên dưới.

---

## Project Structure

### Documentation (this feature)

```text
specs/007-image-translation/
├── spec.md                         # Đặc tả (đã clarify 2026-12-05)
├── plan.md                         # File này
├── research.md                     # Phase 0: R1–R14
├── data-model.md                   # Phase 1: Prisma, Pydantic, Redis
├── quickstart.md                   # Phase 1: hướng dẫn kiểm chứng
├── checklists/
│   └── requirements.md             # Checklist chất lượng spec (đạt hết)
├── contracts/
│   ├── image-translation-api.md    # Client (Web/Extension) ↔ NestJS
│   └── ai-bridge-image.md          # NestJS ↔ Python AI Service
└── tasks.md                        # Phase 2 (/speckit-tasks), chưa tạo
```

### Source Code (repository root)

```text
src/                                          # [AI] Python AI Service
├── config.py                                 # + OCR_ENGINE, IMAGE_* (ngân sách thời gian, max pixels, fixture path)
├── api/internal_routes.py                    # + POST /internal/v1/translate-image
├── models/image_schemas.py                   # [MỚI] ImageTranslateRequest(UnifiedMessageEvent), InternalImageTranslationResponse(UnifiedTranslationResult), ImageTranslationResult, TextBlock...
├── services/
│   ├── ocr/
│   │   ├── __init__.py                       # [MỚI] cổng OcrEngine + get_ocr_engine() theo OCR_ENGINE
│   │   ├── tesseract_engine.py               # [MỚI] OSD → chọn gói ngôn ngữ → image_to_data → gom đoạn
│   │   ├── fixture_engine.py                 # [MỚI] tra sha256 trong ground_truth.yaml
│   │   └── preprocess.py                     # [MỚI] decode Pillow, xoay EXIF, thu nhỏ, chặn decompression bomb
│   ├── image_cache.py                        # [MỚI] cache OCR/dịch + gộp yêu cầu trùng (dùng redis của bridge_store)
│   └── translation_llm.py                    # + translate_blocks_with_llm() + build_block_translation_prompt()
└── agents/image_translation_graph.py         # [MỚI] build_image_translation_graph(llm_fn, fallback_fn, ocr_engine)

tests/
├── test_services/test_ocr_tesseract_grouping.py   # gom đoạn, thứ tự đọc, bbox chuẩn hóa, ngưỡng 0.6
├── test_services/test_image_preprocess.py         # định dạng, EXIF, bomb, WebP động → khung đầu
├── test_agents/test_image_translation_graph.py    # US1/US3/US4 (fixture OCR + mock LLM)
├── test_api/test_internal_translate_image.py      # schema/mã lỗi theo contracts/ai-bridge-image.md
└── benchmark/test_bm07_image_translation.py       # P95, chi phí, rò rỉ PII (mock)

eval/
├── datasets/image_translation/               # [MỚI] ~18 ảnh PNG + ground_truth.yaml
├── image_translation_eval.py                 # [MỚI] SC-001/002/003/004/006
└── thresholds.yaml                           # + khối image_translation

scripts/gen_image_eval_fixtures.py            # [MỚI] sinh ảnh eval bằng Pillow + font Noto

backend/                                      # [BE] NestJS gateway
├── prisma/schema.prisma                      # + MessageType.IMAGE, model MessageAttachment
├── prisma/migrations/<ts>_image_messages/    # [MỚI]
├── src/common/ai/ai-bridge.client.ts         # + translateImage()
├── src/image-translation/                    # [MỚI] module
│   ├── image-translation.module.ts
│   ├── image-translation.controller.ts       # /messages/:id/image, /messages/:id/translate-image, /extension/translate-image, /extension/guest/translate-image
│   ├── image-translation.service.ts          # điều phối: kiểm tra → hạn mức → AI bridge → log usage
│   ├── image-validation.ts                   # magic bytes + kích thước (FR-002)
│   ├── image-rate-limit.service.ts           # Redis fixed-window (R9)
│   └── dto/
├── src/conversations/conversations.controller.ts  # + POST /conversations/:id/images (gửi tin nhắn ảnh)
├── src/chat/chat.gateway.ts                  # + emitImageMessage() (message_created với msg_type IMAGE)
├── src/common/cleanup/cleanup.service.ts     # xác nhận xóa dây chuyền message_attachments
├── src/image-translation/*.spec.ts           # unit (Jest, testRegex *.spec.ts)
└── test/image-translation.e2e-spec.ts        # e2e (jest-e2e.json)

frontend/src/                                 # [FE]
├── services/api.js                           # + sendImageMessage(), fetchMessageImage(), translateImage()
├── lib/imageResize.js                        # [MỚI] thu nhỏ Canvas về cạnh dài 2048px, nén 0.85
├── components/chat/ChatArea.jsx              # nối input #image-upload có sẵn → gửi ảnh
├── components/chat/ChatBubble.jsx            # render msg_type IMAGE + nút "Dịch ảnh"
├── components/chat/ImageTranslationPanel.jsx # [MỚI] danh sách / overlay / bật-tắt / sao chép
└── components/chat/__tests__/ImageTranslationPanel.test.jsx

extension/                                    # [FS]
├── manifest.json                             # + contextMenus, activeTab, scripting; + host CDN ảnh
├── background.js                             # + context menu, lấy ảnh 3 bước, gọi VIP/Guest endpoint
├── image-translate.js                        # [MỚI] content script: nhớ ảnh vừa chuột phải, overlay + panel
├── style.css                                 # + style overlay
└── tests/image-translate.test.mjs            # Vitest + jsdom (theo extension/tests hiện có)

Dockerfile                                    # [FS] + apt-get install tesseract-ocr tesseract-ocr-vie tesseract-ocr-jpn
```

**Structure Decision**: Giữ nguyên cấu trúc monorepo 4 thành phần hiện tại. Năng lực OCR và dịch chỉ nằm ở `src/`. NestJS gom mọi endpoint ảnh vào một module mới `image-translation/` thay vì rải vào `extension/` và `conversations/`, ngoại trừ endpoint gửi tin nhắn ảnh nằm cạnh các route hội thoại. Extension thêm một content script riêng `image-translate.js`, không phình thêm `content.js`.

---

## Luồng xử lý chính

```text
[Web]  ChatBubble "Dịch ảnh" ──POST /api/v1/messages/:id/translate-image──┐
[Ext VIP]  context menu ───────POST /api/v1/extension/translate-image (JWT) ─┤
[Ext Guest] context menu ──────POST /api/v1/extension/guest/translate-image ┤ (X-LC-Install-Id)
                                                                            ▼
NestJS ImageTranslationService: auth/thành viên phòng → magic bytes & 5MB → rate limit (10|3/phút)
        → (VIP) reserve budget → AiBridgeClient.translateImage(base64, target_lang, tier, cache_ttl)
                                                                            ▼
Python /internal/v1/translate-image → image_cache (hit? trả ngay) → inflight dedupe
   → image_translation_graph:
      ocr (preprocess → OSD → Tesseract → gom đoạn → cắt 50)
      → guardrail_and_filter (detect_language / đoạn, mask PII / đoạn, safety / đoạn, bỏ đoạn đúng ngôn ngữ đích)
      → retrieve_glossary (VIP; Guest bỏ qua)
      → translate_blocks (VIP: 1 lần gọi LLM, timeout 1.5s | Guest: free_mt)
      → fallback_mt (đoạn lỗi / thiếu)  → finalize (unmask, gắn nguồn, đếm, usage)
   → ghi cache (TTL do NestJS truyền) → ImageTranslationResult
```

---

## Rủi ro chính

| Rủi ro | Ảnh hưởng | Giảm thiểu |
|---|---|---|
| Tesseract không đạt SC-001 với ảnh chụp thực tế | Chất lượng | Chạy eval từ task đầu. Cổng `OcrEngine` cho phép thay bằng RapidOCR mà không đổi graph hay hợp đồng. |
| OCR với `jpn` chậm, vượt P95 `5s` | Hiệu năng | Thu nhỏ cạnh dài về `2000px` phía server, chọn gói theo OSD (R2), chạy trong threadpool để không chặn event loop, đo bằng BM-07. |
| Dung lượng Neon free | Vận hành | Nén phía client, TTL 30 ngày, có truy vấn giám sát trong quickstart. Hướng mở rộng: object storage. |
| Thay đổi `translation_llm.py` trùng với nhánh `006-ai-dictionary-enrichment` | Xung đột merge | Chỉ **thêm** hàm mới (`translate_blocks_with_llm`), không sửa `build_translation_prompt`. Rebase sau khi 006 merge. |
| CDN ảnh của app chat đổi tên miền | Extension không lấy được ảnh | Bước 3 (chụp vùng nhìn thấy) luôn hoạt động khi ảnh hiển thị trên màn hình. |

---

## Complexity Tracking

| Vi phạm / độ phức tạp thêm | Vì sao cần | Phương án đơn giản hơn bị loại vì |
|---|---|---|
| Phụ thuộc hệ thống **Tesseract** (+ 2 gói Python) trong Docker AI | Người dùng chọn "OCR riêng rồi dịch". OCR là năng lực mới, không có sẵn trong stack. | Vision LLM không cần thêm phụ thuộc nhưng phải gửi nguyên ảnh có PII ra ngoài (vi phạm FR-017) và tốn token ảnh. Dịch vụ OCR cloud có vấn đề tương tự và cần thêm khóa. |
| Lưu ảnh dạng **BYTEA trong PostgreSQL** | Web chat cần lưu ảnh tới `expires_at` (Q1), chỉ thành viên phòng được xem. | Object storage thêm dịch vụ, khóa và lifecycle (để dành khi lên production). Ổ đĩa container trên Render free mất khi khởi động lại. |
| Graph mới `image_translation_graph` thay vì gọi `translation_graph` cho từng đoạn | Đạt `$0.02/ảnh` và P95 `5s` với tối đa 50 đoạn. | Gọi graph cũ cho từng đoạn tốn khoảng `$0.025` cho 50 đoạn và tạo 50 lần gọi LLM song song (R3). |
