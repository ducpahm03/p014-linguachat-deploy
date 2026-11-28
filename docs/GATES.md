# Theo dõi tiến độ 3 Gate — LinguaChat (CHAT-03 / Team P-014)

> Cập nhật: `2026-11-28` · Nhánh hiện tại: `002-webapp-mvp/mvp-finish` (dựa trên `main` @ `be0eb27`).

---

## Tổng quan 3 Gate

| Gate | Tên | XP | Trạng thái trên hệ thống | Deadline / Ngày đạt | Mức độ hoàn thiện thực tế trong repo |
|---|---|---|---|---|---|
| **G1** | Chốt đề tài | 100 XP | **Đã đạt** (khóa, không cần nộp lại) | Đạt `10:36 17/11/2026` | Spec Kit `specs/002-webapp-mvp/` đầy đủ trên `main`; các file G1 gốc (`docs/brief.md`, `docs/prd.md`, `docs/wireframe-ui-flow.md`) nằm ở nhánh `origin/docs/g1-gate-specs` |
| **G2** | MVP | 100 XP | **Đã đạt** | Đạt `22:40 22/11/2026` | Code & tests cả 3 tầng đạt **100% pass (mock/offline)**; cần cập nhật `README.md` khớp kiến trúc 3 tầng mới và bổ sung link video demo nếu muốn lưu trong repo |
| **G3** | Production ready | 200 XP | **Chưa nộp** | Hạn `+XP`: **`23:59 06/12/2026`** | **~40%**: đã xong phần kỹ thuật lõi (Guardrails, Safety, Fallback, Rate Limit, Dockerfiles, 93 tests pass); **thiếu phần Deploy, Eval LLM thật, Cost/Perf report và Pilot ≥ 5 user thật** |

---

## Chi tiết từng Gate & Đối chiếu trong Repo

### G1 — Chốt đề tài (`Đã đạt · 100 XP`)

Yêu cầu: `Chốt bài toán + thiết kế | 1-page brief, PRD, Wireframe, GitHub repo setup`

- [x] **Brief** — Có ở nhánh `origin/docs/g1-gate-specs` (`docs/brief.md`).
- [x] **PRD** — Có ở nhánh `origin/docs/g1-gate-specs` (`docs/prd.md`); trên `main` đã chuẩn hóa thành [specs/002-webapp-mvp/spec.md](../specs/002-webapp-mvp/spec.md).
- [x] **Wireframe / UI Flow** — Có ở nhánh `origin/docs/g1-gate-specs` (`docs/wireframe-ui-flow.md`) + [docs/images/](../docs/images/).
- [x] **GitHub Repo AI Log Setup** — Có `.agents/hooks.json`, `.ai-log/.gitkeep`, `scripts/setup_hooks.ps1` / `setup_hooks.sh`.

---

### G2 — MVP (`Đã đạt · 100 XP`)

Yêu cầu: `Hệ thống Agent nhận input thật từ user, tự xử lý (không mock) và trả output giải quyết được pain point cho ít nhất 1 user flow chính.`

- [x] **Repo có `>= 10` PR merged**: Đạt **14 PR merged** (`PR #2` → `PR #15` trên `main`).
- [x] **Architecture diagram – sơ đồ components, data flow**: Đạt đầy đủ tại [ARCHITECTURE.md](../ARCHITECTURE.md) và [docs/architecture_diagram.md](./architecture_diagram.md).
- [x] **Eval evidences – ít nhất 5 test case manual với output thực tế**: Đạt tại [eval/results/report.md](../eval/results/report.md) (**10 case dịch + 5 case Luồng 2/Guardrail**, nhưng chạy ở chế độ `MT_FALLBACK` chưa có LLM API key).
- [~] **README.md – setup instructions, env vars, sample queries, ...**: Đã có [README.md](../README.md), nhưng nội dung đang cũ (còn ghi Backend là FastAPI, thiếu hướng dẫn chạy `backend/` NestJS + `frontend/` React + `docker-compose.yml`, thiếu env vars đầy đủ và link tới `docs/brief.md`/`prd.md` bị gãy trên `main`).
- [~] **MVP Demo – video 3 phút show user flow end-to-end**: Đã nộp đạt trên portal, nhưng trong [presentation/](../presentation/README.md) chưa lưu file/link video demo.

---

### G3 — Production ready (`Chưa nộp · 200 XP · Hạn 23:59 06/12/2026`)

Yêu cầu: `Sản phẩm chạy production, đo được chất lượng, an toàn, ổn định và đã pilot với người dùng thật.`

#### 1. Deployed production URL — ❌ Chưa làm (0%)
- **Đã có:** [docker-compose.yml](../docker-compose.yml), [Dockerfile](../Dockerfile), [backend/Dockerfile](../backend/Dockerfile), [frontend/Dockerfile](../frontend/Dockerfile).
- **Còn thiếu:**
  - Chưa deploy Backend + Redis (Railway/Render), AI Service (Railway/Render), PostgreSQL `pgvector` (Supabase/Neon), Frontend (Vercel).
  - Chưa có Production URL (HTTPS/WSS) kèm smoke test thực tế trên bản deploy.

#### 2. Evaluation Metrics — 🟡 Mới có khung & baseline offline (~40%)
- **Đã có:** [eval/linguachat_eval.py](../eval/linguachat_eval.py), [eval/datasets/linguachat_golden.json](../eval/datasets/linguachat_golden.json), [eval/results/report.md](../eval/results/report.md).
- **Vấn đề hiện tại:**
  - Báo cáo hiện tại chạy không có API key (`MT_FALLBACK`): `Language Detection = 100%`, nhưng **`Glossary Adherence = 30.0% (3/10) — FAIL`** và **`BLEU-4 = 0.3627`**.
  - Theo [specs/002-webapp-mvp/spec.md](../specs/002-webapp-mvp/spec.md), MVP cần **BLEU ≥ 0.65** (`SC-006`) và **Glossary ≥ 90%** (`SC-005`), đồng thời lưu vào bảng `evaluation_runs` để hiển thị trên Admin Dashboard (`T046`).
- **Cần làm:** Cấu hình LLM API key thật, rà/mở rộng golden dataset Việt–Anh & Anh–Việt, chạy lại `eval/linguachat_eval.py` và lưu kết quả + bằng chứng lên DB/report.

#### 3. Guardrails & Safety — 🟢 Đã code đầy đủ (~85%)
- **Đã có & test PASS:**
  - Prompt injection input guardrails + output schema validation ([src/agents/guardrails.py](../src/agents/guardrails.py)).
  - PhishTank-style phishing URL guard + ViHSD unsafe speech + reversible PII masking `<CARD_n>`, `<CCCD_n>`, `<SECRET_n>` ([src/services/privacy_safety.py](../src/services/privacy_safety.py)).
  - Backend Security: JWT + Redis `jwt_blacklist`, `bcrypt`, `RolesGuard`, `InternalSecretGuard` (`X-Internal-Secret`), rate limit (`@nestjs/throttler`), `CleanupService` (`expires_at` 30 ngày), `TokenBudgetService` (50 USD cap), XSS-safe plain text trên React.
- **Cần làm:** Tổng hợp thành tài liệu/mục **Guardrails & Safety Evidence** kèm kết quả test thực tế để kẹp vào hồ sơ nộp G3.

#### 4. Reliability — 🟡 Đã code cơ chế, thiếu đo kiểm live (~75%)
- **Đã có & test PASS (93 tests):**
  - 65 pytest (`src/`), 9 Jest unit + 12 Jest e2e (`backend/`), 7 Vitest (`frontend/`) đều pass sau bản sửa tích hợp mới nhất.
  - LLM timeout `1.5s` → `MT_FALLBACK` → `FAILED` + **"Thử dịch lại"**, WebSocket auto-reconnect + sync `after`, `/health` endpoints.
- **Cần làm:** Chạy kiểm chứng thực tế trên Production URL (uptime, fallback test khi tắt/timeout LLM, reconnect test, log không lỗi 500).

#### 5. Cost & Performance report — ❌ Chưa đo thực tế (~25%)
- **Đã có:** [eval/cost_benchmark.py](../eval/cost_benchmark.py) (ước lượng lý thuyết) và latency offline `MT_FALLBACK` trong `eval/results/report.md` (P50 `676ms`, P95 `736ms`).
- **Còn thiếu:**
  - Đo hiệu năng thực tế trên môi trường production/staging với LLM thật (`T045`): P95 `< 2.0s` (`SC-002`), Cache Hit `> 60%`, Cache latency `< 10ms` (server) / `< 50ms` (UI), chi phí trung bình `< $0.005/tin nhắn`, lưu báo cáo vào `eval/results/mvp-latency-report.md`.

#### 6. Pilot với user thật — ❌ Chưa làm (0%)
- **Yêu cầu bắt buộc của G3:**
  - `>= 5` người dùng thật thuộc nhóm mục tiêu sử dụng sản phẩm deployed.
  - Bằng chứng gồm: **Feedback form**, **ghi chú phỏng vấn (interview notes)**, **log sử dụng thực tế** (từ DB `messages`/`translations`/`feedbacks`/`translation_ratings`).
  - **1 danh sách cải tiến đã thực hiện** dựa trên feedback từ đợt pilot (kèm PR/commit minh chứng).
- **Lưu ý thêm:** [WORKLOG.md](../WORKLOG.md) và [JOURNAL.md](../JOURNAL.md) hiện vẫn là template trống, cần cập nhật cùng đợt G3.

---

## Lộ trình đề xuất tới hạn G3 (`06/12/2026`)

1. **Ngày 1–2 (`29–30/11`):** Cập nhật `README.md` chuẩn 3 tầng + merge nhánh `002-webapp-mvp/mvp-finish` vào `main`; deploy lên Cloud (`Vercel` + `Railway/Render` + `Supabase pgvector` + `Upstash/Redis`) để có **Deployed production URL**.
2. **Ngày 3 (`01/12`):** Nạp API key thật, chạy **Evaluation Metrics** (`BLEU ≥ 0.65`, `Glossary ≥ 90%`) + **Cost & Performance report** + test **Guardrails & Reliability** trên bản live.
3. **Ngày 4–5 (`02–03/12`):** Tổ chức **Pilot với ≥ 5 người dùng thật**, thu feedback form, ghi chú phỏng vấn và export log sử dụng.
4. **Ngày 6 (`04–05/12`):** Làm **ít nhất 1 đợt cải tiến** từ feedback của pilot (tạo PR + merge), hoàn thiện báo cáo tổng hợp G3, cập nhật `WORKLOG.md` & `JOURNAL.md`.
5. **Ngày 7 (`06/12` trước `23:59`):** Kiểm tra toàn bộ link nộp bài và submit **Gate G3**.
