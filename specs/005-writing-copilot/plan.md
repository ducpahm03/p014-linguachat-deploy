# Implementation Plan: AI Writing Copilot (`005-writing-copilot`)

**Branch**: `005-writing-copilot` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-writing-copilot/spec.md`

---

## Summary

Xây dựng tính năng **AI Writing Copilot** (sửa Grammar, nâng cấp Wording, hỗ trợ gõ trộn Anh–Việt theo Glossary doanh nghiệp, chọn 4 Tone giọng, giải thích tiếng Việt kèm dịch ngược kiểm chứng và che PII) dùng chung cho **Web App MVP (`frontend/`)** và **Chrome Extension (`extension/`)** qua kiến trúc **1 Lõi API dùng chung**:
- **Python AI Service (`src/`)**: LangGraph **Lightweight Harness Agent** (`1 Fast Pass + Conditional 1-Retry Repair`) với 3 chốt kiểm tra cứng (Schema, PII/Số liệu Fidelity, Glossary Adherence).
- **NestJS Backend (`backend/`)**: Endpoint `POST /api/v1/ai/writing-assist` bảo vệ bằng JWT, Rate Limit (`15 req/phút`), `TokenBudgetService` (50 USD), tự đọc Redis context cho Web App và ghi chi phí vào `llm_usage_logs`.
- **Web App (`frontend/`)**: Nút **`✨ Chuốt câu`** (`Ctrl+Shift+G`) + Popover gợi ý & áp dụng ngay tại [ChatArea.jsx](file:///d:/AI/P-014/frontend/src/components/chat/ChatArea.jsx).
- **Chrome Extension (`extension/`)**: Manifest V3 (`popup`, `background.js` chống CORS, `content.js` Shadow DOM + 4 Platform Adapters Messenger/Zalo/Telegram/Gmail + Selection fallback).

---

## Technical Context

**Language/Version**: Python 3.11+ (AI Service), TypeScript 5 / Node.js 20 (NestJS Backend), JavaScript ES2022 / React 18 (Web Frontend & Chrome Extension MV3)  
**Primary Dependencies**: FastAPI, LangGraph, Pydantic v2, httpx, `call_fallback_mt()` sẵn có trong `src/services/translation_llm.py` (`google-gtx-fallback`, `cost_usd = 0.0`, không phát sinh phí theo lượt; hỗ trợ self-hosted NLLB-200/HY-MT qua biến môi trường nếu bật) (AI); NestJS 10, Prisma 6, `@nestjs/throttler` (BE); React 18, Vite 6, TailwindCSS 3 (FE); Chrome Extensions Manifest V3 + Shadow DOM (Extension — 0 external npm runtime dependencies)  
**Storage**: Không thêm bảng mới; đọc `glossary_terms` (PostgreSQL `pgvector`), đọc `memory:` (Redis), ghi chi phí vào `llm_usage_logs` (PostgreSQL)  
**Testing**: `pytest` + `pytest-asyncio` (Python Harness & API), `Jest` + `Supertest` (NestJS E2E), `Vitest` + React Testing Library (Web FE)  
**Target Platform**: Linux Docker / Render / Vercel + Desktop Chromium Browsers (Chrome, Edge, Cốc Cốc, Brave)  
**Project Type**: Fullstack Web App + Chrome Extension Monorepo  
**Performance Goals**: P95 < 2.0 giây & chi phí trung bình < \$0.005 / lượt (`SC-001`, khớp Constitution §I); Post-Verifier chạy bằng mã Python thuần không gọi thêm LLM.  
**Constraints**: Ngân sách demo 50 USD có kiểm tra nguyên tử (`atomic budget guard` chống vượt ngưỡng khi Web App & Extension gửi đồng thời theo `FR-007`), Rate limit 15 lượt/phút/user (`FR-007`), Che PII 100% trước khi gọi **mọi dịch vụ bên ngoài (cả Cloud LLM chính lẫn MT fallback `call_fallback_mt()`)** (`SC-003`), Ephemeral Privacy không lưu nội dung thô từ trang web ngoài (`FR-006`). Vòng tự sửa nội bộ (`Conditional 1-Retry`) tách biệt hoàn toàn với nút *"Thử lại với AI"* của người dùng; khi LLM chính lỗi/timeout `1.5s`, chuyển mạch tường minh sang chế độ dự phòng không phí (`source: "fallback"`).  
**Scale/Scope**: 1 endpoint công khai, 1 endpoint nội bộ, 1 LangGraph Harness, 1 Web Popover component, 1 Chrome Extension MV3 (4 adapters + fallback)

---

## Constitution Check

*GATE: Đã kiểm tra trước Phase 0 và kiểm tra lại sau Phase 1 Design.*

- **§I (Chỉ số định lượng từ Spec)**: ✅ PASS — Mọi ngưỡng (`1..5000` ký tự, max `6` context × `400` ký tự, rate limit `15/phút`, P95 `< 2.0s`, chi phí `< $0.005/lượt`, ngân sách 50 USD, 4 tone) đều lấy từ `spec.md` và khớp 100% Constitution §I.
- **§II (Test trước & Fallback tường minh)**: ✅ PASS — Viết test Red → Green cho cả 4 tầng (`[AI]` Python Harness, `[BE]` NestJS E2E, `[FE]` Web UI, `[FE]`/`[FS]` Chrome Extension). Khi LLM chính lỗi hoặc quá timeout `1.5s`, Harness chuyển mạch tường minh sang chế độ dự phòng không phí (`source: "fallback"`: thay Glossary xác định + chuẩn hóa văn bản + MT fallback không phí cho phần gõ trộn) kèm nút *"Thử lại với AI"*; chỉ trả `503 AI_UNAVAILABLE` nếu cả 2 cùng lỗi và luôn giữ nguyên 100% câu nháp.
- **§III (Hợp đồng API & Hexagonal)**: ✅ PASS — Đã định nghĩa đầy đủ tại [contracts/writing-assist-api.yaml](./contracts/writing-assist-api.yaml) trước khi code. NestJS `WritingAssistService` đóng vai trò Hexagonal Adapter chuyển đổi request gọn từ client (Web App / Chrome Extension) sang phong bì chuẩn **`UnifiedMessageEvent`** (`platform: "webapp" | "chrome_extension"`, `trigger_mode: "writing_assist"`, `raw_content`, `target_langs`, `recent_messages` + `writing_options`) và nhận kết quả bọc trong **`UnifiedTranslationResult`** (`translations[0]` + `writing_assist`) từ Python AI Service.
- **§IV (Bảo mật & Ephemeral Privacy)**: ✅ PASS — Che PII hai chiều bằng `privacy_safety.py`, không lưu nội dung nháp/context từ trang web ngoài vào DB/log, bảo vệ `X-Internal-Secret` và `JwtAuthGuard`.
- **§V (Đơn giản trước & Ranh giới Monorepo)**: ✅ PASS — Không thêm DB migration, không thêm thư viện nặng cho Extension (dùng Vanilla JS + Shadow DOM).
- **§VI (Cộng tác qua Issues & PR)**: ✅ PASS — Task tuân thủ đúng 4 nhãn vai trò chuẩn của dự án (`[AI]`, `[BE]`, `[FE]`, `[FS]`); phần giao diện/DOM Chrome Extension do `[FE]` phụ trách và Service Worker tích hợp do `[FS]`/`[FE]` phụ trách.

---

## Project Structure

### Documentation (this feature)

```text
specs/005-writing-copilot/
├── spec.md                              # Feature specification (Approved)
├── plan.md                              # This file
├── research.md                          # Phase 0 technical decisions
├── data-model.md                        # Ephemeral schemas & Harness state
├── quickstart.md                        # End-to-end validation guide
├── checklists/
│   └── requirements.md                  # Spec quality checklist (16/16 PASS)
├── contracts/
│   └── writing-assist-api.yaml          # Public + Internal OpenAPI contract
└── tasks.md                             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

```text
src/                                     # [AI] Python FastAPI + LangGraph Harness
├── models/bridge_schemas.py             # Thêm WritingAssistRequest/Result schemas
├── services/translation_llm.py          # Thêm call_writing_assist_llm & prompt chống injection
├── agents/writing_harness.py            # [MỚI] LangGraph Harness (1 Fast Pass + Conditional 1-Retry)
└── api/internal_routes.py               # Thêm POST /internal/v1/writing-assist

tests/                                   # [AI] Automated tests & Deterministic Unit Benchmarks ($0 token)
├── test_agents/test_writing_harness.py  # [MỚI] Unit test Harness + Verifier + 1-Retry + PII
├── test_api/test_writing_assist_route.py # [MỚI] Route test X-Internal-Secret & schema
└── benchmark/                           # [MỚI] Bộ Unit Test Benchmark AI (BM-01..BM-06, < 15s CI)
    ├── test_bm01_scorers_and_cost.py
    ├── test_bm02_lang_detect_perf.py
    ├── test_bm03_translation_sla_burst.py
    ├── test_bm04_post_analysis_grounding.py
    ├── test_bm05_writing_copilot_gates.py
    └── test_bm06_pii_and_injection_safety.py

eval/                                    # [AI] Quantitative Evaluation & Live/Fallback Benchmarks
├── datasets/writing_copilot_golden.json # [MỚI] ≥ 20 câu SC-001 + ≥ 15 câu gõ trộn SC-002 + PII SC-003
└── writing_copilot_eval.py              # [MỚI] Eval runner xuất eval/results/writing-copilot-report.md

backend/                                 # [BE] NestJS Gateway
├── src/common/ai/ai-bridge.client.ts    # Thêm method writingAssist()
├── src/writing-assist/                  # [MỚI] Module gọn nhẹ
│   ├── dto/writing-assist.dto.ts        # DTO có @ApiProperty cho Swagger /docs
│   ├── writing-assist.service.ts        # Budget + Redis context + AI Bridge + llm_usage_logs
│   ├── writing-assist.controller.ts     # POST /api/v1/ai/writing-assist (JWT + Throttle 15/min)
│   └── writing-assist.module.ts
├── src/app.module.ts                    # Đăng ký WritingAssistModule
└── test/writing-assist.e2e-spec.ts      # [MỚI] E2E test 400/401/402/403/429/200

frontend/                                # [FE] Web App MVP
├── src/services/api.js                  # Thêm api.writingAssist()
├── src/components/chat/WritingAssistPopover.jsx  # [MỚI] Popover Tone + Diff + Back-translation
├── src/components/chat/ChatArea.jsx     # Gắn nút ✨ Chuốt câu & phím tắt Ctrl+Shift+G
└── src/components/chat/__tests__/WritingAssistPopover.test.jsx  # [MỚI] Vitest

extension/                               # [FE]/[FS] Chrome Extension Manifest V3 (Vanilla JS + Shadow DOM)
├── manifest.json                        # MV3 permissions & content_scripts
├── popup.html                           # Đăng nhập LinguaChat + cấu hình Backend URL/Tone
├── popup.js                             # Lưu JWT vào chrome.storage.local
├── background.js                        # Service Worker gọi API Backend (tránh CORS)
├── content.js                           # Floating nút ✨ LC + 4 Adapters + Selection + Shadow DOM Popover
└── README.md                            # Hướng dẫn Load unpacked trên Chrome
```

**Structure Decision**: Mở rộng trực tiếp 3 tầng sẵn có (`src/`, `backend/`, `frontend/`) và bổ sung thư mục `extension/` gọn nhẹ (không cần bundler) dùng chung đúng 1 API với Web App MVP.

---

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Thêm thư mục thứ 4 (`extension/`) ngoài 3 thư mục gốc (`src/`, `backend/`, `frontend/`) | Spec `005-writing-copilot` yêu cầu triển khai đồng thời cả Web App MVP và Chrome Extension Manifest V3 (`FR-009`..`FR-011`) | Gộp code Extension vào `frontend/` sẽ làm lẫn lộn luồng build Vite Web App với Manifest V3; tách riêng `extension/` bằng Vanilla JS giữ cấu trúc sạch và load trực tiếp được vào Chrome |
