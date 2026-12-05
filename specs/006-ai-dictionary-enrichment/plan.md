# Implementation Plan: Làm Giàu Ngữ Nghĩa Từ Vựng Cho AI Qua Nguồn Từ Điển Mở (`006-ai-dictionary-enrichment`)

**Branch**: `006-ai-dictionary-enrichment` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-ai-dictionary-enrichment/spec.md`

---

## Summary

Tích hợp năng lực **Làm giàu ngữ nghĩa từ điển mở (`AI Dictionary Enrichment`)** dựa trên kho dữ liệu đa ngôn ngữ `minhqnd/dictionary` (`dict.minhqnd.com`, giấy phép CC BY-SA 4.0) ở tầng **Python AI Service (`src/`)** để bổ trợ nghĩa chuẩn, từ loại, bản dịch tham khảo và từ đồng nghĩa cho cả **Luồng dịch tin nhắn thời gian thực (`translation_graph.py`)** và **Trợ lý soạn thảo (`writing_harness.py`)**:
- **Mô hình Hybrid Adapter (`FR-005`)**: Ưu tiên truy vấn chỉ đọc trực tiếp trên tệp SQLite `data/dictionary.db` tải từ GitHub Releases (`< 5ms`, không phụ thuộc máy chủ Vercel đang tắt `402 DEPLOYMENT_DISABLED`), và tự động dự phòng sang gọi HTTP API (`DICTIONARY_API_URL`) kèm bộ nhớ đệm Redis/RAM (`TTL 24h` cho mục từ hợp lệ, `1h` cho mục từ không tồn tại, truy xuất `< 10ms`) và giới hạn timeout cứng `300ms`.
- **Bảo toàn thứ bậc ưu tiên & An toàn dữ liệu**: Giữ nguyên thứ tự ưu tiên `HITL Override > Glossary doanh nghiệp > Từ điển mở` (`FR-002`); chỉ trích xuất tối đa `3` ứng viên/lượt đã lọc sạch 100% PII/số liệu/URL (`FR-003`, `FR-007`); vận hành `Fail-Open` hoàn toàn khi nguồn từ điển chậm hoặc lỗi (`FR-006`) và ghi công đầy đủ theo giấy phép CC BY-SA 4.0 (`FR-008`).

---

## Technical Context

**Language/Version**: Python 3.11+ (AI Service `src/`)  
**Primary Dependencies**: Thư viện chuẩn `sqlite3` (read-only URI mode, **0 thêm thư viện bên thứ ba mới**), tái sử dụng FastAPI, LangGraph, Pydantic v2, `httpx`, `redis.asyncio` sẵn có trong repo  
**Storage**: Không thêm bảng PostgreSQL mới; đọc chỉ đọc tệp tùy chọn `./data/dictionary.db` (đã `.gitignore`) và lưu đệm tạm thời trên Redis (`dict:v1:*`, tự lùi về RAM khi chạy test/offline)  
**Testing**: `pytest` + `pytest-asyncio` (Mock-First cho HTTP/LLM + fixture SQLite tạm thời gọn nhẹ `< 50KB` trong bộ test, chạy `< 5s`, tốn `$0` token)  
**Target Platform**: Linux Docker Container & Local Windows/macOS/Linux Python Runtime  
**Project Type**: AI Microservice Module within Fullstack Monorepo (`src/`)  
**Performance Goals**: Đọc SQLite tại chỗ `< 5ms`; truy xuất đệm Redis/RAM `< 10ms`; timeout tổng bước gọi HTTP ngoài `≤ 300ms`; đảm bảo tổng độ trễ dịch & Writing Copilot đạt **P95 < 2.0s** và chi phí trung bình **< \$0.005 / lượt** (`SC-001`, khớp Constitution §I)  
**Constraints**: Tuyệt đối không gửi PII, thẻ `<CARD_*>`, `<CCCD_*>`, `<SECRET_*>`, số liệu, email, URL ra nguồn ngoài (`FR-007`, `SC-004`); tối đa `3` mục từ/lượt (`FR-003`); không ghi đè Glossary doanh nghiệp (`FR-002`, `SC-002`); tuân thủ ghi công CC BY-SA 4.0 (`FR-008`)  
**Scale/Scope**: Phạm vi `1A` trong tầng AI Service (`1` Hexagonal service, `1` LangGraph tool, tích hợp vào `2` pipeline LangGraph sẵn có, `1` script tải dữ liệu tùy chọn, mở rộng tương thích ngược schema phản hồi nội bộ)

---

## Constitution Check

*GATE: Đã kiểm tra trước Phase 0 Research và tái kiểm tra sau Phase 1 Design.*

- **§I (Quy tắc nghiệp vụ & chỉ số định lượng lấy từ Spec)**: ✅ **PASS** — Mọi hằng số nghiệp vụ (`max_terms = 3` theo `FR-003`, `timeout = 300ms`, `positive_ttl = 86400s`, `negative_ttl = 3600s`, đọc tại chỗ `< 5ms`, cache hit `< 10ms` theo `FR-005`, tổng `P95 < 2.0s` và chi phí `< $0.005/lượt` theo `SC-001`, khớp Glossary `≥ 90%` & `100%` không bị ghi đè theo `SC-002`) đều được chốt tường minh trong [spec.md](./spec.md) trước khi lập kế hoạch.
- **§II (Test trước & Fallback tường minh)**: ✅ **PASS** — Toàn bộ kịch bản Given/When/Then trong `spec.md` đều có bài kiểm thử tự động `pytest` viết trước theo chu trình Red → Green → Refactor (dùng mock HTTP/LLM và SQLite mẫu nhỏ). Khi nguồn từ điển lỗi/timeout (`300ms`) hoặc trả `402`/`429`/`5xx`, hệ thống xử lý `Fail-Open` tường minh (`degraded = true` trong telemetry) và giữ nguyên cơ chế chuyển mạch `source: "fallback"` của LLM chính.
- **§III (Hợp đồng API & Kiến trúc Hexagonal trước khi tích hợp)**: ✅ **PASS** — Hợp đồng kết nối nguồn ngoài (SQLite + HTTP `lookup`), ma trận lỗi/timeout và phần mở rộng tương thích ngược trên `UnifiedTranslationResult` / `WritingAssistResult` đã được định nghĩa đầy đủ tại [contracts/dictionary-enrichment.md](./contracts/dictionary-enrichment.md) trước khi viết code.
- **§IV (Bảo mật & Quyền riêng tư Ephemeral)**: ✅ **PASS** — Không có khóa bí mật mới; tham số tra cứu chỉ lấy từ văn bản đã che PII và loại bỏ hoàn toàn thẻ giữ chỗ, chữ số, email, URL, giới hạn `≤ 64` ký tự; khóa Redis `dict:v1:*` chỉ băm từ vựng công khai, không gắn với `user_id` hay `conversation_id`.
- **§V (Đơn giản trước & Ranh giới Monorepo 4 thành viên)**: ✅ **PASS** — Toàn bộ mã nguồn nằm gọn trong ranh giới `[AI]` (`src/`, `tests/`, `scripts/`, `eval/`), không đụng chạm sang `backend/` hay `frontend/`, không thêm thư viện phụ thuộc mới, không tạo DB migration mới.
- **§VI (Cộng tác nhiều thành viên qua GitHub Issues & PR)**: ✅ **PASS** — Các task trong `tasks.md` sẽ gắn nhãn vai trò `[AI]` rõ ràng, đi theo nhánh feature riêng và đồng bộ trạng thái đầy đủ.

---

## Project Structure

### Documentation (this feature)

```text
specs/006-ai-dictionary-enrichment/
├── spec.md                              # Feature specification (Approved)
├── plan.md                              # This file (/speckit-plan output)
├── research.md                          # Phase 0 technical decisions & rationale
├── data-model.md                        # Phase 1 entities, SQLite & Redis cache schemas
├── quickstart.md                        # Phase 1 validation & smoke-test guide
├── checklists/
│   └── requirements.md                  # Spec quality checklist (16/16 PASS)
├── contracts/
│   └── dictionary-enrichment.md         # External + Internal AI Bridge contract
└── tasks.md                             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

```text
src/                                     # [AI] Python AI Service
├── config.py                            # Thêm cấu hình DICTIONARY_* (timeout, TTL, max_terms, paths)
├── models/
│   └── bridge_schemas.py                # Thêm DictionaryLookupTelemetry & trường tùy chọn dictionary_source
├── services/
│   ├── dictionary_service.py            # [MỚI] Hybrid SQLite + Redis/RAM Cache + HTTP Adapter + PII/Candidate filter
│   └── translation_llm.py               # Mở rộng build_translation_prompt & build_writing_assist_prompt nhận dictionary_hints
└── agents/
    ├── tools/
    │   └── dictionary_tool.py           # [MỚI] LangGraph tool lookup_dictionary cho Agent
    ├── translation_graph.py             # Tích hợp làm giàu từ điển mở sau bước retrieve_glossary (Luồng 1)
    └── writing_harness.py               # Tích hợp làm giàu từ điển mở ở pre_harness, draft_llm & fallback_writing

scripts/
└── download_dictionary_db.py            # [MỚI] Tải tự động dictionary.db (v2.0.0) từ GitHub Releases về ./data/

tests/                                   # [AI] Automated Tests ($0 token, < 5s)
├── test_services/
│   └── test_dictionary_service.py       # [MỚI] Unit test trích xuất từ, lọc PII, chuẩn hóa dấu, SQLite, Cache, Fail-Open
└── test_agents/
    └── test_dictionary_enrichment_integration.py  # [MỚI] Integration test ưu tiên Glossary, gõ trộn, attribution CC BY-SA 4.0

.env.example                             # Bổ sung biến cấu hình mẫu DICTIONARY_*
README.md                                # Bổ sung mục ghi công nguồn dữ liệu CC BY-SA 4.0 (@minhqnd / dict.minhqnd.com)
ARCHITECTURE.md                          # Cập nhật tài liệu kiến trúc bổ sung Dictionary Enrichment Adapter
```

**Structure Decision**: Giữ nguyên kiến trúc Monorepo hiện có và chỉ mở rộng gọn trong phân vùng `[AI]` (`src/`, `tests/`, `scripts/`) theo đúng phạm vi `1A` đã duyệt, tái sử dụng tối đa hạ tầng `config.py`, `bridge_schemas.py`, `translation_llm.py`, `translation_graph.py` và `writing_harness.py`.

---

## Complexity Tracking

*Không có vi phạm nguyên tắc Constitution nào cần giải trình (0 violations).*
