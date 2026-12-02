# Kế hoạch chia việc Gate G3 (Production Ready) — 4 Thành viên

> **Deadline G3:** `23:59 Chủ nhật 06/12/2026` (**7 ngày**: `30/11` → `06/12/2026`)  
> **Mục tiêu:** Đạt đủ **6/6 Deliverables** trên nền codebase `main` hiện tại (`62e307d`).  
> **Quy tắc Git (Constitution §VI):** Mỗi người kéo `main` mới nhất trước khi làm, tạo nhánh riêng từ `main`, chỉ sửa đúng phạm vi thư mục được giao để tránh conflict, rồi mở PR vào `main`.

---

## Phân công theo 4 thành viên trên Git

### 1. Đức Phạm (`ducpahm`) — AI Engine, Eval, Cost/Perf & Deploy Lead
- **Nhánh làm việc:** `g3/deploy-and-eval`
- **Thư mục phụ trách:** `src/`, `eval/`, `render.yaml`, `backend/prisma/seed.ts`
- **Đầu việc cụ thể:**
  1. **(`30/11 – 01/12`) Deployed Production URL:**
     - Dựng/nối Neon (`pgvector` + chạy `CREATE EXTENSION IF NOT EXISTS vector;`), Upstash Redis (`rediss://...`), `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID` lên Render (`render.yaml`) & Vercel (`frontend/vercel.json`).
     - Chạy `npx prisma db seed` lên DB production để có Admin & Glossary mẫu; kiểm tra Google Sign-In + chat 2 người chạy live.
  2. **(`01/12 – 02/12`) Evaluation Metrics (`SC-005`, `SC-006`):**
     - Nạp `GEMINI_API_KEY` thật, mở rộng & chốt bộ câu đánh giá Việt–Anh / Anh–Việt (3 domain: Ô tô, Bất động sản, Chung) trong `eval/datasets/linguachat_golden.json` / `eval/golden_dataset.yaml`.
     - Chạy `python eval/linguachat_eval.py`, đạt **BLEU ≥ 0.65** & **Glossary ≥ 90%**, lưu kết quả vào bảng `evaluation_runs` (hiển thị lên Admin Dashboard) và xuất `eval/results/report.md`.
  3. **(`02/12`) Cost & Performance Report:**
     - Đo trên bản live: P95 latency (`< 2.0s`), Cache Hit (`> 60%`), Cache latency (`< 10ms` server / `< 50ms` UI), chi phí thực tế (`< $0.005/tin`) từ `llm_usage_logs` → xuất `eval/results/mvp-latency-report.md`.
  4. **(`04/12 – 05/12`) Sửa lỗi Backend/AI phát sinh sau Pilot** (tạo PR cải tiến).

---

### 2. Trần Mạnh Hùng (`gitchung-mmm`) — Frontend Polish, Reliability & UI Cải tiến
- **Nhánh làm việc:** `g3/fe-polish-and-reliability`
- **Thư mục phụ trách:** `frontend/`
- **Đầu việc cụ thể:**
  1. **(`30/11 – 01/12`) Dọn toàn bộ chỗ còn mock trên UI:**
     - Nối tab **Trạng thái** & **Chỉ số** trong `frontend/src/components/layout/RightSidebar.jsx` vào dữ liệu thật (hoặc ẩn phần tĩnh ở `RecapView.jsx`, nút call/video/ghi âm chưa dùng trong MVP) để user thật test Pilot không bấm nhầm nút giả.
     - Kiểm tra giao diện mobile, dark mode, hiển thị trạng thái đang reconnect WebSocket.
  2. **(`02/12`) Kiểm thử Reliability trên bản Live:**
     - Test ngắt mạng / F5 tự sync qua `?after=...`, test khóa tài khoản (`LOCKED`) bị đá khỏi Socket `< 5s`, test LLM lỗi → `FALLBACK` / `FAILED` + nút **"Thử dịch lại"**.
     - Ghi bằng chứng (bảng kết quả + ảnh chụp/log) gửi Hoàng Anh đưa vào báo cáo G3.
  3. **(`04/12 – 05/12`) Sửa UI/UX theo danh sách cải tiến sau Pilot** (tạo PR merge vào `main`).

---

### 3. Nguyễn Hoàng Anh (`hoanganhchimxanh`) — Guardrails & Safety, Docs & Tổng hợp G3
- **Nhánh làm việc:** `g3/docs-and-guardrails`
- **Thư mục phụ trách:** `README.md`, `WORKLOG.md`, `JOURNAL.md`, `docs/G3_EVIDENCE.md`, `tests/` (safety)
- **Đầu việc cụ thể:**
  1. **(`30/11 – 01/12`) Cập nhật `README.md` (chốt nợ G2 + chuẩn G3):**
     - Cập nhật đúng kiến trúc 3 tầng (`frontend/` React + `backend/` NestJS + `src/` Python AI), hướng dẫn chạy local & Docker Compose, bảng biến môi trường đầy đủ (`GOOGLE_CLIENT_ID`, `GEMINI_API_KEY`, `DATABASE_URL`, `REDIS_URL`...), sample queries và Production URL sau khi deploy.
     - Sửa các link bị thiếu trong `README.md` (như `docs/brief.md`, `docs/prd.md` đang ở nhánh `docs/g1-gate-specs`).
  2. **(`01/12 – 02/12`) Guardrails & Safety Evidence:**
     - Test thực tế các kịch bản an toàn trên bản live & test suite: Prompt Injection (`src/agents/guardrails.py`), Phishing URL + PII masking `<CARD_n>/<CCCD_n>` (`src/services/privacy_safety.py`), XSS trên Chat UI, JWT blacklist + Rate limiting + `TokenBudgetService` 50 USD (`backend/`).
     - Viết báo cáo `docs/G3_EVIDENCE.md` tổng hợp **Guardrails & Safety** + **Reliability** (nhận kết quả từ Hùng).
  3. **(`05/12 – 06/12`) Chốt `WORKLOG.md`, `JOURNAL.md` & rà soát 6/6 Deliverables G3** trước khi nộp.

---

### 4. Hồ Anh Dũng (`Hồ Anh Dũng`) — Pilot ≥ 5 User thật, Feedback & Test E2E
- **Nhánh làm việc:** `g3/pilot-and-qa`
- **Thư mục phụ trách:** `docs/PILOT_REPORT.md` *(tạo mới)*, `backend/prisma/` (dữ liệu Glossary mẫu nếu cần qua Admin UI)
- **Đầu việc cụ thể:**
  1. **(`30/11 – 01/12`) Chuẩn bị Pilot:**
     - Tạo Google Form thu thập đánh giá từ người dùng thật (Đăng nhập Google & chọn ngôn ngữ, Tạo phòng & chat song ngữ, Toggle Gốc/Dịch, Sửa bản dịch HITL & Đánh giá sao, Điểm hài lòng & lỗi gặp phải).
     - Chuẩn bị kịch bản test 10 phút cho user mới và nạp ~15–20 thuật ngữ mẫu (Ô tô, Bất động sản, Logistics) qua Admin Portal sau khi có Live URL.
  2. **(`03/12`) Tổ chức Pilot với `≥ 5` người dùng thật:**
     - Mời ít nhất **5 người dùng thật** thuộc nhóm mục tiêu vào link Vercel đăng nhập bằng Google, chat song ngữ thực tế (tạo ít nhất 50–100 tin nhắn thật, có dùng Toggle, Sửa bản dịch, Đánh giá sao, Góp ý).
     - Thu thập đủ 3 bằng chứng bắt buộc: **(1) Kết quả Feedback Form**, **(2) Ghi chú phỏng vấn ngắn**, **(3) Log sử dụng từ DB / Admin Dashboard** (`total_messages`, `cache_hit_rate`, `avg_rating`, `total_cost_usd`).
  3. **(`04/12`) Chốt "Danh sách cải tiến từ feedback" & Re-test (`05/12`):**
     - Lọc top 3–5 vấn đề user góp ý → mở GitHub Issues cho Đức (BE/AI) & Hùng (FE) xử lý.
     - Sau khi Đức & Hùng merge bản sửa, test lại trên Live URL và hoàn thiện `docs/PILOT_REPORT.md` (*Feedback → Cải tiến đã làm → Kết quả sau sửa*).

---

## Timeline Tổng hợp 7 ngày (`30/11` → `06/12/2026`)

| Ngày | Đức (`ducpahm`) | Hùng (`gitchung-mmm`) | Hoàng Anh (`hoanganhchimxanh`) | Dũng (`Hồ Anh Dũng`) |
|---|---|---|---|---|
| **T2 `30/11`** | Deploy Neon + Upstash + Render + Vercel | Dọn phần mock thừa trên `frontend/` | Viết lại `README.md` chuẩn 3 tầng | Làm Google Form Pilot + kịch bản test |
| **T3 `01/12`** | Seed DB + test Google Login live | Fix UX mobile / reconnect banner | Test Guardrails & Safety cases | Nhập Glossary mẫu vào Admin Portal |
| **T4 `02/12`** | Chạy Eval LLM thật + Cost/Perf report | Test Reliability live + gửi bằng chứng | Viết `docs/G3_EVIDENCE.md` | Test thử E2E trước khi mời user |
| **T5 `03/12`** | Hỗ trợ theo dõi log Render khi Pilot | Hỗ trợ hotfix nếu user kẹt UI | Ghi nhận log hệ thống | **Chạy Pilot ≥ 5 user thật** + thu Form/Phỏng vấn |
| **T6 `04/12`** | Fix bug BE/AI từ feedback Pilot | Fix UI/UX từ feedback Pilot | Tổng hợp danh sách PR cải tiến | Chốt `docs/PILOT_REPORT.md` phần feedback |
| **T7 `05/12`** | Merge PR + redeploy bản chính | Merge PR + test lại live | Cập nhật `WORKLOG.md` & `JOURNAL.md` | Re-test bản sau cải tiến, chốt báo cáo |
| **CN `06/12`** | **Rà soát 6/6 deliverables & Nộp G3 trước `20:00` (hạn chót `23:59`)** | | | |
