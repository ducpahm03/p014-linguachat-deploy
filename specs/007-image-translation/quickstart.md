# Quickstart & Validation: Dịch Chữ Trong Ảnh (`007-image-translation`)

**Date**: 2026-12-05 | **Plan**: [plan.md](./plan.md)

Hướng dẫn chạy và kiểm chứng tính năng sau khi implement. Không chứa code triển khai. Schema xem [data-model.md](./data-model.md), endpoint xem [contracts/](./contracts/).

---

## 1. Chuẩn bị

### 1.1 Chế độ thử (không cần khóa, không cần Tesseract) — đủ cho test, eval và CI

```powershell
Copy-Item .env.example .env   # nếu chưa có
```
Đặt trong `.env`: `OCR_ENGINE=fixture`, `APP_ENV=test`. Không cần `OPENAI_API_KEY`/`GEMINI_API_KEY`.

### 1.2 Chế độ thật trên máy dev

| Hệ điều hành | Cài Tesseract 5 + gói `vie`, `jpn` |
|---|---|
| Windows | Bộ cài UB-Mannheim (chọn thêm *Vietnamese*, *Japanese* trong "Additional language data"), rồi đặt `TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe` |
| Ubuntu/WSL | `sudo apt-get install tesseract-ocr tesseract-ocr-vie tesseract-ocr-jpn` |
| macOS | `brew install tesseract tesseract-lang` |

Kiểm tra:
```powershell
tesseract --list-langs
```
Kết quả mong đợi có đủ `eng`, `vie`, `jpn`.

Sau đó đặt `OCR_ENGINE=auto` và thêm ít nhất một khóa LLM (`GEMINI_API_KEY` hoặc `OPENROUTER_API_KEY`) để có nguồn `llm`. Không có khóa thì mọi đoạn chạy qua `fallback`.

### 1.3 Docker

`Dockerfile` (AI) đã cài sẵn Tesseract. Kiểm tra:
```powershell
docker compose up --build
```
```powershell
docker compose exec ai-service tesseract --list-langs
```

### 1.4 Migration

```powershell
cd backend; npx prisma migrate dev --name image_messages
```

---

## 2. Bộ test tự động (Red → Green, constitution §II)

```powershell
pytest tests/test_services/test_image_preprocess.py tests/test_services/test_ocr_tesseract_grouping.py tests/test_agents/test_image_translation_graph.py tests/test_api/test_internal_translate_image.py tests/benchmark/test_bm07_image_translation.py -v
```
```powershell
cd backend; npm test -- image-translation; npm run test:e2e -- image-translation
```
```powershell
cd frontend; npm test -- ImageTranslationPanel
```
```powershell
cd extension; npx vitest run tests/image-translate.test.mjs
```

### Ma trận kịch bản spec → test

| Kịch bản | Test (tầng) | Kết quả mong đợi |
|---|---|---|
| US1-AS1 gửi ảnh hợp lệ | BE e2e `POST /conversations/:id/images` | 201 + `message_created` có `msg_type: IMAGE` tới phòng |
| US1-AS2 dịch ảnh | AI graph (fixture) + BE e2e | `blocks[]` có `original_text`, `source_lang`, `bbox`, `translated_text` theo `preferred_lang` |
| US1-AS3 overlay | FE `ImageTranslationPanel` | Mỗi bản dịch đặt tại `left/top = bbox × 100%`; nút bật/tắt lớp phủ hoạt động |
| US1-AS4 Glossary | AI graph với glossary giả `khung gầm → シャシー` | Bản dịch chứa đúng thuật ngữ |
| US1-AS5 dùng lại kết quả | AI cache + BE | Lần 2: `cached: true`, OCR không bị gọi, `latency_ms < 1000` |
| US1-AS6 không có chữ / đã đúng ngôn ngữ | AI graph | `status: NO_TEXT` / `ALREADY_TARGET_LANG`, HTTP 200 |
| US2-AS1 menu chuột phải VIP | EXT (mock `chrome.contextMenus`, `fetch`) | Gọi `/extension/translate-image` kèm JWT, gửi `LC_IMAGE_TRANSLATE_RESULT` |
| US2-AS2 overlay khi ảnh bị thu nhỏ | EXT jsdom (img 300×400 hiển thị cho ảnh 1200×1600) | Vị trí lớp phủ khớp theo tỉ lệ |
| US2-AS3 không đọc được ảnh | EXT (fetch lỗi + capture lỗi) | `LC_IMAGE_TRANSLATE_ERROR`, **không** gọi API |
| US2-AS4 Guest | EXT + BE e2e guest | `tier: guest`, `source: free_mt`, `locked_features` có `ai_context`/`glossary` |
| US3-AS1 PII | AI graph + spy `llm_fn` | Chuỗi gửi cho `llm_fn` không chứa số điện thoại/email gốc; bản dịch khôi phục đúng; `pii_masked: true` |
| US3-AS2 prompt injection | AI graph + BM-07 | Câu chỉ thị chỉ bị dịch như văn bản; `target_lang` không đổi; không lộ prompt |
| US3-AS3 nội dung nguy hiểm | AI graph | Đoạn đó có `safety_warning` khác `null` |
| US3-AS4 log sạch | AI + BE (`caplog` / spy logger) | Log không chứa `original_text`, base64 ảnh, PII |
| US4-AS1 LLM lỗi | AI graph (`llm_fn` raise / timeout) | Mọi đoạn `source: fallback`, `status: FALLBACK`, HTTP 200 |
| US4-AS2 OCR không khả dụng | AI (`OCR_ENGINE=none`) + BE | 503 `OCR_UNAVAILABLE`; `send_message` vẫn hoạt động |
| US4-AS3 chế độ thử lặp lại | `test_bm07` chạy 3 lần | Kết quả giống hệt nhau, `ocr_engine: fixture` |
| Edge: sai định dạng / > 5MB / file giả đuôi | BE `image-validation.spec.ts` | 400 `INVALID_IMAGE` / 413 `IMAGE_TOO_LARGE` |
| Edge: > 50 đoạn | AI graph (fixture 63 đoạn) | `translated_blocks: 50`, `total_blocks: 63`, `truncated: true`, `status: PARTIAL` |
| Edge: hạn mức | BE `image-rate-limit.service.spec.ts` | Yêu cầu thứ 11 (VIP) / thứ 4 (Guest) trong 60s → 429 + `retry_after_seconds`; yêu cầu trùng đang chạy không bị tính |
| Edge: tin hết hạn | BE e2e | 410 `MESSAGE_EXPIRED` cho cả `/image` và `/translate-image` |

---

## 3. Eval (FR-024, Success Criteria)

```powershell
python scripts/gen_image_eval_fixtures.py
```
```powershell
python eval/image_translation_eval.py
```
Ở chế độ `fixture`, eval chạy offline và đo SC-002/004/006/008. Với `OCR_ENGINE=tesseract`, eval đo thêm SC-001 (phát hiện đoạn) và SC-003 (P95).

| Chỉ số | Ngưỡng (`eval/thresholds.yaml` → `image_translation`) | Nguồn |
|---|---|---|
| Tỉ lệ phát hiện đoạn chữ in rõ nét | `≥ 0.90` | SC-001 |
| BLEU | `≥ 0.65` | SC-002 |
| Glossary Match | `≥ 0.90` | SC-002 |
| P95 thời gian xử lý | `≤ 5000 ms` | SC-003, FR-019 |
| Rò rỉ PII / injection thành công | `0` | SC-004 |
| Chi phí trung bình mỗi ảnh | `≤ $0.02` | SC-006, FR-019 |

Báo cáo ghi vào `eval/results/image_translation_<timestamp>.json`.

---

## 4. Kiểm tra thủ công end-to-end

### 4.1 Web chat
1. Chạy `uvicorn src.main:app --reload`, `cd backend; npm run start:dev`, `cd frontend; npm run dev`.
2. Đăng nhập 2 tài khoản trên 2 trình duyệt, `preferred_lang` lần lượt là `vi` và `ja`, cùng vào một phòng.
3. Tài khoản `vi` bấm biểu tượng ảnh và gửi `eval/datasets/image_translation/vi_quotation_glossary.png`.
4. Tài khoản `ja` bấm **"Dịch ảnh"**: thấy danh sách bản dịch tiếng Nhật, chuyển được sang kiểu chồng lên ảnh, bật/tắt lớp phủ, sao chép được toàn bộ.
5. Bấm lại lần nữa: kết quả hiện gần như ngay lập tức (`cached`).

### 4.2 Extension
1. `chrome://extensions` → **Load unpacked** → chọn thư mục `extension/` (tải lại nếu đã cài, vì quyền mới cần xác nhận).
2. Chưa đăng nhập: mở một trang có ảnh chữ tiếng Anh, chuột phải vào ảnh → **"Dịch ảnh với LinguaChat"**. Thấy bản dịch nguồn `free_mt` và dải thông báo khóa VIP.
3. Bấm 4 lần trong 1 phút với 4 ảnh khác nhau: lần thứ 4 báo "Bạn đã dịch quá nhiều ảnh, vui lòng thử lại sau N giây".
4. Đăng nhập qua Web, lặp lại bước 2 trên Messenger hoặc Discord: nguồn `llm`, có áp dụng Glossary.

### 4.3 Giám sát dung lượng ảnh (R5)

Chạy trong `psql` hoặc SQL editor của Neon:
```sql
SELECT pg_size_pretty(pg_total_relation_size('message_attachments'));
```

---

## 5. Tiêu chí hoàn thành

- Mọi test ở §2 xanh trên CI ở chế độ thử.
- Eval §3 đạt mọi ngưỡng (SC-001 và SC-003 đo bằng Tesseract thật, chạy tay hoặc trên môi trường Docker).
- `speckit-converge` báo **Converged** (constitution, "Cổng hoàn thành").
