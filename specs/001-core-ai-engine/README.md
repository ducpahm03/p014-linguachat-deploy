# 🧠 Feature 001: Core AI Translation Engine (Phần Chung)

> **Vai trò:** Lõi suy luận dùng chung 100% cho cả Web App MVP, Chrome Extension và Discord Bot.  
> **Phụ trách chính:** AI Engineer (`src/`, `prompts/`, `eval/`) + Backend Dev (Redis & DB) + Fullstack Dev (Gateway).

## 📂 Các file cần hoàn thiện trong thư mục này
- `spec.md` — Yêu cầu chức năng lõi dịch ngữ cảnh, bảo toàn Glossary, tách luồng, theo dõi trạng thái, HITL và Fallback.
- `plan.md` — Thiết kế LangGraph Pipeline, Whisper `initial_prompt`, Hybrid RAG (`pgvector` + BM25).
- `data-model.md` — Bảng PostgreSQL (`glossary_terms`, `messages`, `translations`) & 4 loại Key trong RAM Redis (`cache:`, `memory:`, `hitl:`, `state:`).
- `contracts/` — Nơi đặt:
  - `unified-message-event.md` (Hợp đồng Input/Output chung cho mọi nền tảng)
  - `ai-service-api.md` (Hợp đồng HTTP nội bộ `NestJS ◄─► Python FastAPI`)
- `tasks.md` — Chia việc chi tiết theo Phase.
