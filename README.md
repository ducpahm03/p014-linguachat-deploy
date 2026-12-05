# 🌐 LinguaChat — AI Agent Dịch Tin Nhắn Đa Ngôn Ngữ Realtime

> **CHAT-03** · Nhóm **G4-T014** (Team P-014) · AI20K Build Phase Cohort 5  
> Tóm tắt: AI Agent dịch tin nhắn realtime hai chiều trong hội thoại doanh nghiệp, tự phát hiện ngôn ngữ, giữ ngữ cảnh và thuật ngữ chuyên ngành.

---

## 📌 Vấn đề (Problem)

Trong hệ sinh thái doanh nghiệp toàn cầu (ô tô, gọi xe, chuỗi cung ứng, đối tác quốc tế), người dùng Việt – Anh và các ngôn ngữ khác cần cộng tác liên tục trong cùng nhóm chat:
- **Rào cản ngôn ngữ & tiếng lóng:** Tin nhắn chứa nhiều thuật ngữ chuyên ngành, từ viết tắt và tiếng lóng khiến Google Translate thông thường dịch sai nghĩa nghiêm trọng do mất ngữ cảnh.
- **Hội thoại đan xen (Interleaved Threads):** Nhiều chủ đề thảo luận đồng thời trong một kênh chat, các quyết định ở tin sau bổ sung/thay đổi thông tin trước đó.
- **Chi phí & Độ trễ:** Dịch realtime từng tin nhắn qua LLM trực tiếp dễ gây nghẽn latency và tốn kém chi phí token lớn nếu không có giải pháp caching.

## 💡 Giải pháp (Solution)

**LinguaChat** xây dựng một AI Agent hoạt động trực tiếp trong luồng chat với các năng lực chính:
- **Realtime Bidirectional Translation:** Tự động phát hiện ngôn ngữ nguồn và dịch tin nhắn sang ngôn ngữ ưu tiên của từng người nhận.
- **Context & Glossary Preservation:** Tích hợp bộ nhớ hội thoại và từ điển chuyên ngành (pgvector) để dịch chính xác từ ngữ kỹ thuật.
- **Thread Disentanglement:** Nhận diện và gom nhóm luồng thảo luận đan xen, theo dõi thay đổi quyết định theo thời gian.
- **Human-in-the-loop (HITL):** Cho phép người dùng chỉnh sửa bản dịch ngay trong giao diện, phản hồi đóng góp vào bộ nhớ thuật ngữ.
- **Hiệu năng & Tiết kiệm chi phí:** Caching thông minh (Redis) cho các câu/cụm từ lặp lại; cơ chế fallback NLLB/Google Translate khi LLM nghẽn.

## 👥 Đối tượng người dùng (Target Users)

- **Primary:** Nhân viên vận hành, kỹ thuật viên, chăm sóc khách hàng trong các doanh nghiệp toàn cầu giao tiếp song ngữ Việt - Anh - Nhật hàng ngày.
- **Secondary:** Quản lý dự án / Team Lead cần theo dõi trạng thái quyết định xuyên suốt chuỗi hội thoại.
- **Administrator:** Quản trị viên hệ thống quản lý glossary chuyên ngành và theo dõi chi phí/chất lượng dịch.

## 🏗️ Tech Stack

| Layer | Công nghệ |
|---|---|
| **AI Agent** | LangGraph, LangChain, OpenAI GPT-4o / Claude |
| **Fallback MT** | NLLB-200 / Google Translate API |
| **Backend** | FastAPI (Python 3.11+), WebSockets |
| **Frontend** | React, TailwindCSS, WebSocket Client |
| **Data & Cache** | PostgreSQL (dữ liệu), pgvector (glossary & memory), Redis (cache bản dịch) |
| **DevOps & Testing**| Docker, GitHub Actions, Ruff, Pytest |

## 🚀 Quick Start

```bash
# 1. Clone repository chính thức của đội
git clone https://github.com/AI20K-Build-Phase-Cohort-5/P-014.git
cd P-014

# 2. Cài đặt môi trường Python 3.11
python -m venv .venv
# Trên Windows:
.venv\Scripts\activate
# Trên Linux/macOS:
# source .venv/bin/activate

pip install -r requirements.txt

# 3. Cấu hình biến môi trường
cp .env.example .env
# Chỉnh sửa các API Key trong .env

# 4. Kích hoạt hook ghi log AI (bắt buộc theo chuẩn AI20K)
powershell -ExecutionPolicy Bypass -File scripts\setup_hooks.ps1
# Hoặc trên Linux/macOS: bash scripts/setup_hooks.sh

# 5. Chạy Backend
uvicorn src.main:app --reload --port 8000
```

### 🖼️ Dịch chữ trong ảnh (OCR) — tùy chọn cho dev

- **Không cần cài gì** để chạy test/eval: đặt `OCR_ENGINE=fixture` (OCR giả lập theo sha256 ảnh mẫu, không gọi mạng khi không có khóa LLM).
- **OCR thật**: cài Tesseract 5 kèm gói `vie`, `jpn`, rồi đặt `OCR_ENGINE=auto` (hoặc `tesseract`):
  - Windows: bộ cài UB-Mannheim (tick *Vietnamese*, *Japanese*), đặt `TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe`
  - Ubuntu/WSL: `sudo apt-get install tesseract-ocr tesseract-ocr-vie tesseract-ocr-jpn`
  - macOS: `brew install tesseract tesseract-lang`
- Kiểm tra: `tesseract --list-langs` có `eng`, `vie`, `jpn`; `GET /health` trả `"ocr_engine": "tesseract"`.
- Docker đã cài sẵn Tesseract. Chi tiết: [`specs/007-image-translation/quickstart.md`](specs/007-image-translation/quickstart.md).

- Swagger UI: `http://localhost:8000/docs`
- Kiến trúc hệ thống: xem [`ARCHITECTURE.md`](ARCHITECTURE.md) và [`docs/architecture_diagram.md`](docs/architecture_diagram.md)
- Chiến lược kiểm thử: xem [`docs/testing_strategy.md`](docs/testing_strategy.md)

## 🧪 Kiểm thử (Testing)

Hệ thống áp dụng chiến lược kiểm thử Unit Test Mock-First (không tốn chi phí gọi LLM, thời gian chạy < 15 giây) và khung đánh giá AI:

```bash
# Chạy toàn bộ Unit Tests
pytest tests/ -v

# Chạy kiểm thử kèm đo độ bao phủ (Coverage)
pytest tests/ --cov=src --cov-report=term-missing

# Chạy khung đánh giá chất lượng AI (AI Evaluation)
python eval/run_eval.py
```

Chi tiết ma trận kiểm thử và tiêu chuẩn chấp nhận xem tại [`docs/testing_strategy.md`](docs/testing_strategy.md).

## 📂 Deliverables & Documentation (Gate G1)

- 📋 [1-Page Brief](docs/brief.md) — Tổng quan bài toán, mục tiêu, chỉ số đánh giá và timeline
- 📄 [Product Requirements Document (PRD)](docs/prd.md) — Chi tiết tính năng MVP & Advanced, Data Model, API Specs
- 🎨 [Wireframe & UI Flow](docs/wireframe-ui-flow.md) — Sơ đồ luồng ứng dụng và wireframe chi tiết các màn hình
- 🏛️ [Architecture Diagram](docs/architecture_diagram.md) — Kiến trúc tổng thể và Agent Pipeline
- 🤖 [AI Log Record](docs/ai-log/2026-11-15.md) — Nhật ký prompt tương tác AI theo chuẩn quy định

## 📊 Deliverables Checklist (AI20K Cohort 5)

- [x] Source Code (GitHub Repo `AI20K-Build-Phase-Cohort-5/P-014`)
- [x] README.md đầy đủ Problem / Solution / Tech Stack / Quick Start
- [x] Architecture Diagram (`docs/architecture_diagram.md`)
- [x] AI Logs setup & hooks (`scripts/setup_hooks.ps1`, `docs/ai-log/`)
- [ ] Live URL / Cloud Deployment (Gate G4)
- [ ] Video Demo (Gate G6)
- [ ] Pitch Deck (`presentation/pitch_deck.pptx`)
- [x] Weekly Journal (`JOURNAL.md`)
- [x] Worklog (`WORKLOG.md`)
- [ ] Evaluation Evidence (`eval/results/report.md`)

## 👥 Nhóm G4-T014 (Team P-014)

| Thành viên | Vai trò | Trách nhiệm |
|---|---|---|
| *(Điền tên)* |  |  |
| *(Điền tên)* |  |  |
| *(Điền tên)* |  |  |
| *(Điền tên)* |  |  |

## 📄 License

MIT License
