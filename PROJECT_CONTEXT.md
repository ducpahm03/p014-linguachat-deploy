# PROJECT_CONTEXT.md (C5)

> Team P-014 (G4-T014) — LinguaChat: Realtime Multilingual Chat Translation Agent.
> Đây là file agent đọc ĐẦU TIÊN khi resume session. Giữ < 60 giây để đọc.

## 0. Quick Rehydrate (≤ 60s)

- **Project**: LinguaChat (CHAT-03) — AI Agent dịch tin nhắn đa ngôn ngữ realtime trong hội thoại doanh nghiệp, tự phát hiện ngôn ngữ, căn chỉnh glossary và theo dõi ngữ cảnh hội thoại.
- **Stack**: Python 3.11 / FastAPI / LangGraph / LangChain / pgvector / Redis / React Frontend.
- **Dev**: `uvicorn src.main:app --reload` (backend), `npm run dev` (frontend).
- **Test**: `make test` / `pytest`. **Eval**: `python eval/run_eval.py`.
- **Env**: copy `.env.example` → `.env`, thêm `OPENAI_API_KEY` (hoặc ANTHROPIC/GOOGLE).

## 0.1 Current Invariants (để không drift)

- **Source of truth kỹ thuật**: code trong `src/`. File `.md` chỉ tóm tắt — khi mâu thuẫn, **CODE WINS**.
- **Agent flow**: `src/agents/graph.py` (detect_lang → retrieve_glossary → translate → validate_and_align → finalize).
- **Image flow** (`007-image-translation`): `src/agents/image_translation_graph.py` (ocr → guardrail_and_filter [mask PII + chặn prompt injection] → retrieve_glossary → translate_blocks [LLM, JSON strict] → fallback_mt → finalize). OCR qua cổng `src/services/ocr/` (`OCR_ENGINE=auto|tesseract|fixture|none`); `fixture` + không có khóa LLM = mock offline, tất định.
- **Prompts**: `prompts/*.md` (external, `{{placeholder}}`).
- **Safety**: `nodes/safety_node.py` (bảo vệ quyền riêng tư tin nhắn, lọc nội dung lừa đảo/nhạy cảm theo ViHSD/PhishTank).

## 0.2 Known Ambiguities / Mismatches

- [x] Initial setup: G1 deliverables created in `docs/` (`brief.md`, `prd.md`, `wireframe-ui-flow.md`, `architecture_diagram.md`).
- Primary translation engine: GPT-4o / Claude with NLLB-200 / Google Translate fallback for latency & reliability.

## 1. Quyết định kỹ thuật (link ADR)

Xem `WORKLOG.md` mục ADR:
- `[ADR-001]` LangGraph cho pipeline translation đa bước có feedback loop (human-in-the-loop & glossary alignment).
- `[ADR-002]` Redis caching cho các cụm từ lặp nhằm giảm độ trễ (<2s) và tối ưu hóa chi phí API.

## 2. Cập nhật file này

Khi đổi stack/invariant → UPDATE FILE NÀY TRƯỚC, rồi mới sửa code. File này là contract giữa các session agent.
