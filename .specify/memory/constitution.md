<!--
Sync Impact Report
- Version change: 1.0.0 → 1.1.0 (MINOR: chuẩn hóa theo khung Spec Kit + bổ sung nguyên tắc VI cộng tác nhóm)
- Modified principles: Chuẩn hóa I–V theo chuẩn CHAT-03 kèm phần Lý do
- Added principles: VI. Cộng tác nhiều thành viên qua GitHub Issues & PR
- Added sections: Ràng buộc kỹ thuật, Quy trình phát triển & cổng chất lượng, Governance
- Follow-up TODOs:
  - specs/001-core-ai-engine/, specs/002-webapp-mvp/: hoàn thiện spec.md, plan.md, data-model.md, contracts/, tasks.md
  - Repo GitHub: tạo label `in-progress`, `blocked`; bảo vệ nhánh `main`
-->

# LinguaChat (CHAT-03) Constitution

> Dự án **LinguaChat — AI Agent Dịch Tin Nhắn Đa Ngôn Ngữ Realtime Trong Hội Thoại** (Nhóm G4-T014 / Team P-014).
> Dự án có **4 thành viên cùng làm (AI Engineer, Backend Dev, Frontend Dev, Fullstack Dev) và nhiều AI agent**.
> Mọi `spec.md`, `plan.md`, `data-model.md`, `contracts/`, `tasks.md` và mã nguồn trong repo MUST tuân theo các nguyên tắc dưới đây.

## Core Principles

### I. Quy tắc nghiệp vụ & chỉ số định lượng lấy từ spec

- Mọi quy tắc nghiệp vụ và ngưỡng kỹ thuật (độ trễ dịch **P95 < 2.0s**, Redis Cache Hit **< 10ms**, **BLEU ≥ 0.65**, **Glossary Match ≥ 90%**, chi phí **< \$0.005 / tin nhắn**, tỷ lệ **Cache Hit > 60%**, TTL Redis 30 phút) MUST được ghi rõ trong `spec.md` của feature trước khi xuất hiện trong plan hoặc code.
- Agent và lập trình viên MUST NOT tự đặt hoặc "đoán" giá trị nghiệp vụ, kể cả làm giá trị mặc định.
- Chỗ nào spec chưa rõ MUST đánh dấu `[NEEDS CLARIFICATION: …]` và giải quyết qua `speckit-clarify` trước khi sang `speckit-plan`.
- Hằng số nghiệp vụ trong code SHOULD có chú thích trỏ về mục FR/SC tương ứng trong spec.

Lý do: sai một ngưỡng nghiệp vụ hoặc cấu trúc dữ liệu là sai sản phẩm; nguồn sự thật duy nhất phải là spec đã được nhóm duyệt.

### II. Test trước & Fallback tường minh (KHÔNG THƯƠNG LƯỢNG)

- Mỗi kịch bản Given/When/Then trong spec MUST có ít nhất một test tự động tương ứng (dùng mock LLM/External API khi chạy CI).
- Test MUST được viết trước và chạy đỏ trước khi viết code cho nó (Red → Green → Refactor).
- MUST NOT sửa hoặc xoá test chỉ để cho pass; nếu test sai thì sửa spec trước, rồi mới sửa test.
- Khi LLM chính (GPT-4o / Claude) lỗi hoặc vượt timeout (1.5s), hệ thống MUST chuyển mạch tường minh sang **Fallback MT** (NLLB / Google Translate API) và gắn rõ nguồn `source: "fallback"` — MUST NOT im lặng trả lỗi 500 hoặc silent fallback không báo trạng thái.

Lý do: test là spec chạy được; trong hệ thống chat realtime doanh nghiệp, mọi lỗi API ngoài phải được xử lý minh bạch và không được làm đứt mạch giao tiếp.

### III. Hợp đồng API & Kiến trúc Hexagonal trước khi tích hợp

- Mọi nền tảng client (**Web App MVP**, **Chrome Extension**, **Discord Bot**) MUST giao tiếp với hệ thống qua một chuẩn dữ liệu thống nhất (`UnifiedMessageEvent` & `UnifiedTranslationResult`).
- Mọi giao tiếp giữa **Frontend ◄─► NestJS Backend ◄─► Python AI Service** và tích hợp bên ngoài (OpenAI, Claude, Whisper, Google Translate, Discord API) MUST có hợp đồng ghi trong `specs/<NNN-feature>/contracts/` trước khi viết code tích hợp.
- Hợp đồng MUST nêu: endpoint/event, dữ liệu vào/ra, mã lỗi, và hành vi khi hệ thống ngoài lỗi hoặc chậm.
- Thay đổi hợp đồng MUST cập nhật file trong `contracts/` trước, code sau. Thành viên được tự chủ cách cài đặt nội bộ miễn là giữ đúng hợp đồng.

Lý do: 4 thành viên làm việc song song trên các stack khác nhau (`React`, `NestJS`, `Python`); hợp đồng rõ ràng giúp phát triển độc lập, test được bằng mock và cắm thêm Adapter mới mà không sửa lõi AI.

### IV. Bảo mật & Quyền riêng tư Ephemeral

- MUST NOT đặt mật khẩu, API Key (OpenAI, Claude, Google, Discord Token), JWT Secret hay chuỗi kết nối DB trong code hoặc commit lên repo; dùng `.env` (đã `.gitignore`) kèm file mẫu `.env.example`.
- Mọi dữ liệu đầu vào từ người dùng hoặc nền tảng ngoài MUST được kiểm tra (Pydantic phía Python, DTO/class-validator phía NestJS) trước khi xử lý; dữ liệu không hợp lệ MUST bị từ chối với thông báo rõ ràng.
- Tôn trọng quyền riêng tư hội thoại (**Ephemeral Privacy**): ngữ cảnh hội thoại trong Redis MUST có **TTL** (mặc định 30 phút), không lưu nội dung nhạy cảm dài hạn và nhật ký (logs) MUST NOT chứa dữ liệu nhạy cảm hay API key ở dạng rõ.

Lý do: bảo mật dữ liệu hội thoại doanh nghiệp và chống lộ API key là ràng buộc bắt buộc của bài toán CHAT-03.

### V. Đơn giản trước & Ranh giới Monorepo 4 thành viên

- Phân tách ranh giới mã nguồn rõ ràng theo vai trò:
  - `frontend/` (**Frontend Dev**): React + Vite + TailwindCSS (Port `5173`).
  - `backend/` (**Backend Dev**): NestJS + TypeScript + Prisma/TypeORM + WebSocket Gateway (Port `3000`).
  - `src/`, `prompts/`, `eval/` (**AI Engineer**): Python 3.11+ + FastAPI + LangGraph + Whisper STT + Hybrid RAG (Port `8000`).
  - `docker-compose.yml` (**Fullstack Dev**): Điều phối PostgreSQL (`pgvector`) + Redis + 3 services.
- Mỗi phụ thuộc mới MUST được nêu lý do trong `plan.md`; MUST NOT thêm tính năng hay lớp trừu tượng mà spec không yêu cầu (YAGNI).
- Code SHOULD dễ đọc hơn là "thông minh": tên rõ nghĩa, hàm ngắn, ít tầng gián tiếp.

Lý do: dự án MVP 4 tuần với nhiều công nghệ; giữ ranh giới sạch và đơn giản giúp cả 4 thành viên dễ đọc code của nhau, dễ debug và kịp tiến độ demo.

### VI. Cộng tác nhiều thành viên qua GitHub Issues

**Nguồn sự thật**
- Nội dung task (mô tả, thứ tự, phụ thuộc, nhãn vai trò `[AI]`, `[BE]`, `[FE]`, `[FS]`) nằm ở `specs/<NNN-feature>/tasks.md`.
- Trạng thái task (ai đang làm, đang làm, bị chặn, đã xong) nằm ở GitHub Issues.
- Mỗi task trong `tasks.md` SHOULD có issue tương ứng, tiêu đề bắt đầu bằng mã task (vd `T001: …`) và có label `spec:<NNN>`.

**Đồng bộ tasks.md ↔ issues & Nhánh làm việc**
- Thêm, sửa hoặc bỏ task trong `tasks.md` MUST được cập nhật tương ứng lên issue. MUST NOT tạo công việc ngoài `tasks.md` nếu chưa cập nhật spec trước ("spec đổi trước").
- Trước khi làm task mới: MUST `git fetch` và `git pull --ff-only` từ nhánh ổn định (`main` hoặc nhánh feature `NNN-feature-name`), sau đó tạo nhánh riêng `<NNN-feature-name>/<Txxx>-<mô-tả-ngắn>`.
- MUST NOT push thẳng vào `main`. Mọi thay đổi đi qua Pull Request (PR), ghi `Closes #<issue>`, tick `- [x]` đúng dòng task của mình trong `tasks.md` ngay trong PR. Không tự ý sửa dòng task của thành viên khác.

Lý do: 4 người và nhiều AI agent cùng làm thì xung đột hay đến từ 3 chỗ: làm trùng một task, làm trên code cũ, và trạng thái lệch giữa file với thực tế.

## Ràng buộc kỹ thuật

- Stack và kiến trúc chi tiết chỉ được quyết trong `speckit-plan` và ghi vào `plan.md`, kèm phần **"Constitution Check"** đối chiếu 6 nguyên tắc trên.
- Database dùng chung là **PostgreSQL + `pgvector`** (NestJS quản lý Schema/Migration; Python AI đọc/truy vấn vector) và **Redis** (Semantic Cache, Sliding Window Memory 15 tin, Hot HITL Override, Temporal State).
- Mọi vi phạm nguyên tắc (nếu bắt buộc, vd thêm service hoặc thư viện lớn) MUST được ghi trong mục **"Complexity Tracking"** của `plan.md` với lý do và phương án đơn giản hơn đã bị loại.
- Thử nghiệm nhanh (Whisper code-switching, DOM Zalo Web, `chrome.tabCapture`, tách luồng LangGraph) làm trong `spikes/`; code từ `spikes/` MUST NOT được copy thẳng vào code chính.

## Quy trình phát triển & cổng chất lượng

- **Không spec, không code:** feature MUST có `spec.md`, `plan.md`, `tasks.md` (và `contracts/` nếu có tích hợp) trước khi implement.
- **Spec đổi trước, code đổi sau.**
- **Cổng duyệt:** người dùng duyệt `spec.md` sau `speckit-clarify`, và xem `plan.md` / `speckit-analyze` trước `speckit-implement`.
- **Cổng nhận task:** trước khi implement một task, nhánh ổn định đã được pull mới nhất và task đã được nhận rõ ràng (nguyên tắc VI).
- **Cổng đóng task:** PR đã merge, test xanh, `tasks.md` đã tick `- [x]` và issue đã đóng; ba nơi phải khớp nhau.
- **Cổng hoàn thành:** toàn bộ test pass và `speckit-converge` báo **Converged**.

## Governance

- Constitution này đứng trên mọi hướng dẫn khác trong repo; `AGENTS.md` và `CLAUDE.md` là hướng dẫn vận hành cho agent và không được mâu thuẫn với constitution.
- Sửa đổi: chạy `speckit-constitution`, ghi rõ thay đổi và lý do trong Sync Impact Report, nhóm duyệt trước khi áp dụng.
- Phiên bản theo semantic versioning:
  MAJOR = bỏ hoặc định nghĩa lại nguyên tắc; MINOR = thêm nguyên tắc/mục hoặc mở rộng đáng kể; PATCH = sửa câu chữ, làm rõ.
- Tuân thủ: `speckit-plan` (Constitution Check) và `speckit-analyze` MUST kiểm tra plan, tasks theo constitution; vi phạm nguyên tắc là lỗi CRITICAL cần sửa trước khi implement.

**Version**: 1.1.0 | **Ratified**: 2026-11-16 | **Last Amended**: 2026-11-19
