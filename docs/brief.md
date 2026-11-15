# 📋 1-Page Brief — CHAT-03

## AI Agent Dịch Tin Nhắn Đa Ngôn Ngữ Realtime Trong Hội Thoại

| Mục | Chi tiết |
|---|---|
| **Mã đề** | CHAT-03 |
| **Nhóm** | G4-T014 |
| **Ngày** | 15/11/2026 |
| **Loại sản phẩm** | Chat – Ứng dụng nhắn tin & Cộng tác doanh nghiệp |

---

### 🎯 Bài toán

Trong hệ sinh thái doanh nghiệp toàn cầu (ô tô, gọi xe, đối tác quốc tế), người dùng Việt – Anh và các ngôn ngữ khác giao tiếp trong cùng nhóm chat. Tin nhắn chứa tiếng lóng, viết tắt, thuật ngữ ngành, nhiều chủ đề đan xen — khiến giao tiếp chậm, sai lệch ngữ nghĩa và mất ngữ cảnh.

### 💡 Giải pháp đề xuất

Xây dựng **AI Agent** dịch tin nhắn realtime hai chiều ngay trong luồng chat, với khả năng:
- Tự phát hiện ngôn ngữ & dịch theo sở thích người dùng
- Giữ ngữ cảnh hội thoại nhờ glossary & conversation memory
- Tách luồng hội thoại đan xen (thread disentanglement)
- Theo dõi trạng thái công việc/quyết định theo thời gian

### 👥 Đối tượng người dùng

| Persona | Mô tả |
|---|---|
| **Nhân viên vận hành** | Dùng chat hàng ngày, cần đọc/gửi tin song ngữ nhanh |
| **Quản lý dự án** | Theo dõi quyết định, trạng thái task xuyên ngôn ngữ |
| **Admin hệ thống** | Quản lý glossary, theo dõi chi phí API, cấu hình hệ thống |

### 🏗️ Tech Stack

| Layer | Công nghệ |
|---|---|
| LLM | GPT-4o / Claude (dịch ngữ cảnh + phát hiện ngôn ngữ) |
| Fallback | NLLB / Google Translate API (tốc độ) |
| Orchestration | LangGraph (detect → translate → glossary-align → deliver) |
| Vector DB | pgvector (glossary/memory hội thoại) |
| Realtime | WebSocket streaming |
| Backend | FastAPI / Node.js |
| Frontend | React (chat UI, toggle gốc/dịch) |
| Deploy | Docker, Redis cache, Railway / Vercel |

### 📊 Chỉ số thành công

| Metric | Mục tiêu |
|---|---|
| Độ trễ dịch (P95) | < 2 giây |
| Độ chính xác (BLEU) | ≥ 0.65 trên domain chat |
| Tính nhất quán thuật ngữ | ≥ 90% glossary match |
| Chi phí API / tin nhắn | < \$0.005 (cache hit > 60%) |

### 🗓️ Timeline tổng quan

| Tuần | Milestone |
|---|---|
| W1–W2 | Setup repo, auth, basic chat UI, API integration |
| W3–W4 | Translation pipeline, language detection, caching |
| W5–W6 | Glossary management, thread disentanglement |
| W7–W8 | Voice message, quality metrics, polish & deploy |
