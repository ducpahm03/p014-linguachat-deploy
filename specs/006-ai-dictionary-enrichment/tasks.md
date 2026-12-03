# Tasks: Làm Giàu Ngữ Nghĩa Từ Vựng Cho AI Qua Nguồn Từ Điển Mở (`006-ai-dictionary-enrichment`)

**Input**: Design documents from `/specs/006-ai-dictionary-enrichment/`  
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/dictionary-enrichment.md](./contracts/dictionary-enrichment.md), [quickstart.md](./quickstart.md)  
**Checklists**: [requirements.md](./checklists/requirements.md) (16/16 PASS), [dictionary-enrichment.md](./checklists/dictionary-enrichment.md) (28/28 PASS)

**Tests**: BẮT BUỘC tuân thủ **Red → Green → Refactor** theo Constitution §II — mỗi nhóm test chạy **ĐỎ (FAIL)** trước khi viết code triển khai tương ứng (dùng mock HTTP/LLM và SQLite mẫu nhỏ, chạy `< 5s`, tốn `$0` token).

**Role Tags (Constitution §VI)**: `[AI]` Python AI Service (`src/`, `tests/`, `scripts/`) · `[FS]` Tài liệu hệ thống & Kiểm chứng tích hợp

---

## Phase 1: Setup (Shared Configuration & Dataset Tooling)

**Purpose**: Khởi tạo biến cấu hình môi trường cho Hybrid Dictionary Adapter và công cụ tải gói dữ liệu `dictionary.db` (`v2.0.0`) về thư mục `./data/` đã `.gitignore`.

- [ ] T001 [P] [AI] Bổ sung các trường cấu hình `enable_dictionary_enrichment: bool = True`, `dictionary_db_path: str = "./data/dictionary.db"`, `dictionary_api_url: str = "https://dict.minhqnd.com"`, `dictionary_timeout_seconds: float = Field(default=0.3, ge=0.05, le=2.0)`, `dictionary_max_terms: int = Field(default=3, ge=1, le=10)`, `dictionary_cache_ttl_seconds: int = Field(default=86400, ge=60)`, `dictionary_negative_cache_ttl_seconds: int = Field(default=3600, ge=60)` vào `src/config.py` và cập nhật mẫu biến `DICTIONARY_*` vào `.env.example`
- [ ] T002 [P] [AI] Tạo script tải tự động gói dữ liệu phát hành chính thức `dictionary.db` (`v2.0.0`, hiển thị thông báo ghi công `@minhqnd` / `CC BY-SA 4.0`, hỗ trợ kiểm tra tệp đã tồn tại và ghi an toàn qua tệp tạm) tại `scripts/download_dictionary_db.py`

---

## Phase 2: Foundational (Schemas & Core Hybrid Dictionary Adapter — Blocking Prerequisites)

**Purpose**: Xây dựng mô hình dữ liệu chuẩn và lõi `DictionaryService` (chuẩn hóa tiếng Việt, trích xuất ứng viên, đọc chỉ đọc SQLite + Redis/RAM Cache + HTTP client) làm nền tảng bắt buộc cho mọi User Story.

**⚠️ CRITICAL**: Hoàn tất Phase 2 trước khi tích hợp vào các pipeline của User Story 1–4.

### Tests for Foundational ⚠️ (Red → Green Gate — Constitution §II)
- [ ] T003 [AI] Viết unit test & chạy ĐỎ trước `T004`–`T005` phủ kiểm tra ràng buộc schema (`LexicalCandidate`, `DictionaryEntry`, `DictionaryLookupTelemetry`), chuẩn hóa dấu thanh tiếng Việt (`hoá` ↔ `hóa`, `kỳ` ↔ `kì`, `òa` ↔ `oà`), trích xuất ứng viên ưu tiên code-switching với trần cứng `0..3` mục từ (`FR-003`), đọc chỉ đọc SQLite `< 5ms` và lưu đệm Redis/RAM `< 10ms` (`TTL = 86400s` cho mục từ hợp lệ, `TTL = 3600s` cho `exists: false`) trong `tests/test_services/test_dictionary_service.py`

### Implementation for Foundational
- [ ] T004 [AI] Bổ sung các mô hình Pydantic `LexicalCandidate` (`surface` `1..64` chars không chứa `<CARD_*>`, `<CCCD_*>`, `<SECRET_*>`, chữ số, URL, email; `normalized` NFC lowercase; `candidate_lang`; `is_code_switched`), `DictionaryEntry` (`word` `1..64` chars; `source_lang`; `target_lang`; `part_of_speech` optional `<= 40` chars; `translations` max `3` items `<= 80` chars; `definitions` max `2` items `<= 120` chars đã lọc bỏ `<` `>`; `synonyms` max `3` items `<= 64` chars; `attribution_source = "dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"`), `DictionaryLookupTelemetry` (`candidates_extracted` `0..3`, `entries_matched`, `local_hits`, `cache_hits`, `remote_lookups`, `degraded`, `enrichment_latency_ms`), và mở rộng tương thích ngược `UnifiedTranslationResult` (`dictionary_source: str | None = None`, `dictionary_telemetry: DictionaryLookupTelemetry | None = None`) cùng `WritingAssistResult` (`dictionary_source: str | None = None`, `dictionary_applied: list[str] = []`) trong `src/models/bridge_schemas.py`
- [ ] T005 [AI] Xây dựng `DictionaryService` theo kiến trúc Hybrid 3 tầng (Tier 1: SQLite `mode=ro` `query_only=ON` trên `words`/`definitions`/`word_definitions`/`translations`/`word_relations`; Tier 2: khóa đệm `dict:v1:{source_lang}:{target_lang}:{sha256_hex(normalized)}` trên Redis + RAM fallback; Tier 3: gọi song song `GET {dictionary_api_url}/api/v1/lookup`) trong `src/services/dictionary_service.py` và cung cấp công cụ tra cứu LangGraph `lookup_dictionary` trong `src/agents/tools/dictionary_tool.py`

**Checkpoint**: `DictionaryService` và bộ schema nền tảng vượt qua test `T003` (Green); các User Story sẵn sàng tích hợp độc lập.

---

## Phase 3: User Story 1 — Bổ Trợ Ngữ Nghĩa Từ Hiếm & Đa Nghĩa Khi Dịch Tin Nhắn Thời Gian Thực (Priority: P1) 🎯 MVP

**Goal**: Tự động bổ sung bản dịch tham khảo, từ loại và định nghĩa ngắn từ từ điển mở cho tối đa `3` từ/cụm từ ngoài Glossary trong Luồng dịch thời gian thực, giữ nguyên quyền ưu tiên tuyệt đối `HITL Override > Glossary ACTIVE > Open Dictionary` và tốc độ trúng cache `< 10ms`.

**Independent Test**: Gửi sự kiện `UnifiedMessageEvent` chứa đồng thời 1 thuật ngữ có trong Glossary doanh nghiệp (có nghĩa khác với từ điển phổ thông) và 1 từ ghép tiếng Việt ngoài Glossary; xác nhận prompt dịch giữ bắt buộc thuật ngữ Glossary, nhận gợi ý tham khảo từ điển mở cho từ ngoài Glossary, và phản hồi trả kèm `dictionary_source` chuẩn.

### Tests for User Story 1 ⚠️ (Red → Green Gate — Constitution §II)
- [ ] T006 [P] [US1] [AI] Viết test tích hợp & chạy ĐỎ trước `T007`–`T008` phủ các kịch bản `US1.1` (bổ sung nghĩa từ điển mở cho đa ngôn ngữ đích), `US1.2` (xung đột nghĩa: thuật ngữ Glossary doanh nghiệp luôn thắng tuyệt đối, không bị từ điển mở ghi đè hay đưa trùng vào danh sách gợi ý), `US1.3` (lượt gọi thứ hai trúng bộ nhớ đệm `< 10ms` với `remote_lookups == 0`), và bỏ qua hoàn toàn bước tra cứu từ điển khi `detected_lang == "und"` hoặc tin nhắn đã trúng `HITL Override` trong `tests/test_agents/test_dictionary_enrichment_integration.py`

### Implementation for User Story 1
- [ ] T007 [US1] [AI] Mở rộng `build_translation_prompt()` và `translate_with_llm()` nhận tham số tùy chọn `dictionary_hints: list[dict[str, Any]] | None = None`, chèn khối `OPTIONAL open-dictionary lexical hints (reference only — NEVER override MANDATORY enterprise glossary)` tách biệt hoàn toàn phía dưới khối Glossary bắt buộc trong `src/services/translation_llm.py`
- [ ] T008 [US1] [AI] Tích hợp `dictionary_service.enrich_for_pair()` vào `TranslationState` (`dictionary_by_lang`, `dictionary_telemetry`), `retrieve_glossary_node`, `translate_node`, và gán `dictionary_source` (`"dict.minhqnd.com (@minhqnd, CC BY-SA 4.0)"` khi `entries_matched > 0`, ngược lại `None`) cùng `dictionary_telemetry` trên `UnifiedTranslationResult` trong `src/agents/translation_graph.py`

**Checkpoint**: User Story 1 (MVP) hoạt động độc lập đầu-cuối trên `POST /internal/v1/process-message`.

---

## Phase 4: User Story 2 — Hỗ Trợ Gõ Trộn & Chuốt Từ Vựng Cho Trợ Lý Soạn Thảo Writing Copilot (Priority: P1)

**Goal**: Bổ trợ nghĩa chuẩn, từ dịch đích (`en`/`vi`/`ja`) và từ đồng nghĩa cho các cụm gõ trộn và từ vựng ngoài Glossary trên Writing Copilot ở cả nhánh LLM chính lẫn nhánh dự phòng không phí (`source: "fallback"`), không làm Post-Verifier báo lỗi giả đối với gợi ý tùy chọn.

**Independent Test**: Gửi `InternalWritingAssistRequest` gõ trộn Anh–Việt chứa cụm từ tiếng Việt ngoài Glossary (vd: `"We need to đối chiếu these invoices before Friday"`), kiểm chứng cả nhánh LLM chính và nhánh `source: "fallback"` đều nhận được bản dịch mục từ từ điển mở, `_verify_draft_output` chỉ kiểm tra cứng Glossary doanh nghiệp, và `writing_assist` trả đúng `dictionary_applied` cùng `dictionary_source`.

### Tests for User Story 2 ⚠️ (Red → Green Gate — Constitution §II)
- [ ] T009 [P] [US2] [AI] Bổ sung test tích hợp & chạy ĐỎ trước `T010`–`T011` phủ `US2.1` (câu nháp gõ trộn ngoài Glossary nhận gợi ý nghĩa/đồng nghĩa mà Post-Verifier không ép cứng gợi ý từ điển mở) và `US2.2` (khi LLM lỗi/quá `1.5s` chuyển sang `source: "fallback"`, nhánh dự phòng tận dụng mục từ từ điển mở để hỗ trợ chuyển ngữ cụm gõ trộn và điền `dictionary_applied`, `dictionary_source`) trong `tests/test_agents/test_dictionary_enrichment_integration.py`

### Implementation for User Story 2
- [ ] T010 [US2] [AI] Mở rộng `build_writing_assist_prompt()` và `call_writing_assist_llm()` nhận tham số tùy chọn `dictionary_hints: list[dict[str, Any]] | None = None` cách ly rõ với `MANDATORY enterprise glossary` trong `src/services/translation_llm.py`
- [ ] T011 [US2] [AI] Tích hợp `dictionary_service.enrich_for_pair()` vào `WritingHarnessState` (`dictionary_entries`, `dictionary_telemetry`), `pre_harness_node`, `draft_llm_node`, `repair_llm_node`, và nhánh `fallback_writing_node` (áp dụng gợi ý chuyển ngữ gõ trộn bổ trợ sau Glossary, gán `dictionary_applied` và `dictionary_source`) trong `src/agents/writing_harness.py`

**Checkpoint**: Cả Luồng dịch thời gian thực (US1) và Writing Copilot (US2) đều khai thác đầy đủ dữ liệu từ điển mở.

---

## Phase 5: User Story 3 & User Story 4 — Fail-Open Độ Trễ, Chống Rò Rỉ PII & Ghi Công CC BY-SA 4.0 (Priority: P2)

**Goal**: Khóa chặt cơ chế `Fail-Open` trong ngân sách cứng `300ms` (kể cả khi thiếu `dictionary.db` và gặp lỗi `402 DEPLOYMENT_DISABLED`/`429`/`5xx`/timeout), đảm bảo `0%` rò rỉ PII/số liệu/URL/Prompt-Injection, và hoàn tất tài liệu ghi công bản quyền CC BY-SA 4.0.

**Independent Test**: Giả lập thiếu tệp SQLite cục bộ đồng thời máy chủ ngoài treo quá `300ms` hoặc trả `402 DEPLOYMENT_DISABLED`/`500`, kèm đầu vào chứa thẻ `<CARD_1>`, số CCCD 12 số, OTP, email, URL và chuỗi Prompt Injection trong định nghĩa trả về; xác nhận `0%` PII lọt vào truy vấn, `0%` lỗi `500`, `degraded = true`, tổng độ trễ vẫn `< 2.0s`.

### Tests for User Story 3 & User Story 4 ⚠️ (Red → Green Gate — Constitution §II)
- [ ] T012 [P] [US3] [US4] [AI] Viết bộ test chuyên sâu & chạy ĐỎ trước `T013` phủ `US3.1`–`US3.2` (`SC-005`: timeout cứng `> 300ms` hủy ngay task HTTP, lỗi mạng, mã `400`/`402 DEPLOYMENT_DISABLED` kèm circuit-breaker `60s`/`404` lưu negative cache `3600s`/`429`/`500` đều `Fail-Open` không ném lỗi) và `US4.1`–`US4.2` (`SC-004`: kiểm tra spy tham số gọi ngoài xác nhận `0%` rò rỉ `<CARD_*>`, `<CCCD_*>`, `<SECRET_*>`, số thẻ 16 số, CCCD 12 số, OTP, email, URL, chuỗi `> 64` ký tự; làm sạch ký tự `<`/`>` chống Prompt Injection gián tiếp từ định nghĩa ngoài) trong `tests/test_services/test_dictionary_service.py`

### Implementation for User Story 3 & User Story 4
- [ ] T013 [US3] [US4] [AI] Hoàn thiện bộ lọc cứng chống rò rỉ PII/URL/số liệu, bộ làm sạch định nghĩa chống Prompt Injection (`<= 120` chars, loại bỏ `<`/`>`/control chars), ngân sách `asyncio.wait_for(..., timeout=settings.dictionary_timeout_seconds)`, circuit-breaker `60s` cho mã `402 DEPLOYMENT_DISABLED`/`5xx` và nhật ký vận hành ẩn danh không ghi văn bản hội thoại thô trong `src/services/dictionary_service.py`
- [ ] T014 [P] [US4] [FS] Cập nhật mục ghi công nguồn dữ liệu mở `@minhqnd` / `https://dict.minhqnd.com` theo giấy phép **CC BY-SA 4.0** (`FR-008`) và bổ sung mô tả thành phần Hybrid Dictionary Enrichment Adapter vào `README.md` và `ARCHITECTURE.md`

**Checkpoint**: Toàn bộ 4 User Stories (`US1`–`US4`) hoàn tất và được bảo vệ bằng kiểm thử tự động.

---

## Phase 6: Polish, Quantitative Benchmark & End-to-End Verification

**Purpose**: Chứng minh định lượng các ngưỡng nghiệm thu `SC-001`..`SC-005` bằng bộ Unit Test Benchmark tất định (`$0` token) và kiểm tra không hồi quy toàn kho mã nguồn.

- [ ] T015 [P] [AI] Xây dựng bộ kiểm thử định lượng `BM-07` kiểm chứng đầy đủ `SC-001` (`P95 < 2.0s` và chi phí `< $0.005/lượt` ở cả chế độ bình thường lẫn `Fail-Open`), `SC-002` (tối thiểu `15` cặp câu xung đột nghĩa giữa Glossary doanh nghiệp và Từ điển mở đạt `100%` không ghi đè & `Glossary Match >= 90%`), và `SC-003` (tối thiểu `20` mẫu từ ghép tiếng Việt / gõ trộn ngoài Glossary đạt `>= 85%` trích xuất đúng nghĩa mục tiêu & `BLEU >= 0.65`) trong `tests/benchmark/test_bm07_dictionary_enrichment.py`
- [ ] T016 [FS] Chạy toàn bộ bộ kiểm thử tự động Python AI Service (`pytest -q`, bao gồm `test_dictionary_service.py`, `test_dictionary_enrichment_integration.py`, và `tests/benchmark/`), kiểm tra lint/type sạch và xác nhận đạt toàn bộ bước trong `specs/006-ai-dictionary-enrichment/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies
- **Phase 1 (`T001`, `T002`)**: Không có phụ thuộc — chạy song song ngay lập tức.
- **Phase 2 (`T003` Red → `T004` → `T005` Green)**: Phụ thuộc `T001` — là cổng nền tảng bắt buộc cho mọi User Story.
- **Phase 3 (`US1`: `T006` Red → `T007` → `T008` Green)**: Phụ thuộc Phase 2; bàn giao MVP cho Luồng dịch thời gian thực.
- **Phase 4 (`US2`: `T009` Red → `T010` → `T011` Green)**: Phụ thuộc Phase 2 (lưu ý `T010` sửa cùng tệp `src/services/translation_llm.py` với `T007` nên thực hiện nối tiếp sau `T007`; `T011` sửa `src/agents/writing_harness.py` độc lập với `src/agents/translation_graph.py`).
- **Phase 5 (`US3` & `US4`: `T012` Red → `T013` Green; `T014` song song)**: `T014` (tài liệu) chạy song song bất kỳ lúc nào; `T012`–`T013` đóng chặt các kịch bản biên `Fail-Open` & PII trên `DictionaryService`.
- **Phase 6 (`T015` → `T016`)**: Chạy sau khi hoàn tất Phase 3–5.

### Parallel Opportunities
- `T001` (`src/config.py` & `.env.example`) và `T002` (`scripts/download_dictionary_db.py`) chạy song song `[P]`.
- Các bài test `T006` (`[US1]`), `T009` (`[US2]`) và task tài liệu `T014` (`[US4]`) có thể chuẩn bị song song.

---

## Parallel Example: Setup & Story Kickoff

```bash
# Chạy song song 2 task khởi tạo ở Phase 1:
Task: "T001 [P] [AI] Bổ sung cấu hình DICTIONARY_* vào src/config.py và .env.example"
Task: "T002 [P] [AI] Tạo script tải dictionary.db tại scripts/download_dictionary_db.py"

# Sau khi xong Phase 2, có thể làm song song tài liệu ghi công (T014) trong lúc code US1 (T006-T008):
Task: "T006 [P] [US1] [AI] Viết test tích hợp Luồng dịch thời gian thực"
Task: "T014 [P] [US4] [FS] Cập nhật ghi công CC BY-SA 4.0 trong README.md và ARCHITECTURE.md"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)
1. Hoàn thành **Phase 1** (`T001`–`T002`) + **Phase 2** (`T003`–`T005`).
2. Hoàn thành **Phase 3 — User Story 1** (`T006`–`T008`).
3. **Dừng kiểm tra MVP**: Chạy `pytest tests/test_services/test_dictionary_service.py tests/test_agents/test_dictionary_enrichment_integration.py` xác nhận Luồng dịch thời gian thực đã được làm giàu ngữ nghĩa từ điển mở mà không ảnh hưởng Glossary doanh nghiệp.

### Incremental Delivery
1. **Đợt 1 (Core & Realtime Translation MVP)**: Phase 1 → Phase 2 → Phase 3 (`T001`–`T008`).
2. **Đợt 2 (Writing Copilot + Resilience/Privacy Hardening + Benchmark)**: Phase 4 (`T009`–`T011`) → Phase 5 (`T012`–`T014`) → Phase 6 (`T015`–`T016`).
