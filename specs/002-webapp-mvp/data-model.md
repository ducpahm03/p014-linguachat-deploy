# Data Model: Web App MVP & Admin Portal (LinguaChat)

**Feature**: `002-webapp-mvp` | **Source**: `docs/images/ERD.png`  
**Storage**: PostgreSQL 16 (`pgvector`) + Redis 7

---

## 1. PostgreSQL Schema (18 Bảng từ ERD.png)

> **Quy tắc sở hữu:** NestJS (`backend/prisma/schema.prisma`) quản lý toàn bộ Migration; Python AI (`src/`) đọc/ghi bổ sung phần vector & AI logs.

### Nhóm 1: Người dùng & Hội thoại
1. **`users`**
   - `id` (UUID, PK), `email` (VARCHAR, UK), `password_hash` (VARCHAR, nullable cho tài khoản Google), `google_id` (VARCHAR, UK, nullable), `display_name` (VARCHAR)
   - `role` (ENUM: `USER` | `ADMIN`), `status` (ENUM: `ACTIVE` | `LOCKED`)
   - `preferred_lang` (VARCHAR, FK → `languages.code`), `display_mode` (ENUM: `ORIGINAL` | `TRANSLATED` | `BOTH`)
   - `created_at`, `last_login_at` (TIMESTAMP)

2. **`conversations`**
   - `id` (UUID, PK), `type` (ENUM: `DIRECT` | `GROUP`), `title` (VARCHAR), `created_by` (UUID, FK → `users.id`)
   - `created_at`, `last_message_at` (TIMESTAMP)

3. **`conversation_members`**
   - `conversation_id` (UUID, PK/FK → `conversations.id`), `user_id` (UUID, PK/FK → `users.id`)
   - `member_role` (ENUM: `OWNER` | `MEMBER`), `display_mode_override` (VARCHAR, nullable)
   - `joined_at`, `left_at` (TIMESTAMP, nullable)

4. **`conversation_threads`** *(Luồng thảo luận đan xen)*
   - `id` (UUID, PK), `conversation_id` (UUID, FK → `conversations.id`)
   - `topic` (VARCHAR), `summary` (TEXT), `status` (ENUM: `OPEN` | `CLOSED`), `last_activity_at` (TIMESTAMP)

5. **`conversation_memories`** *(Bộ nhớ ngữ cảnh vector)*
   - `id` (UUID, PK), `conversation_id` (UUID, FK), `thread_id` (UUID, FK, nullable)
   - `summary` (TEXT), `embedding` (`vector(1536)` - `pgvector`), `covered_until` (TIMESTAMP), `expires_at` (TIMESTAMP)

---

### Nhóm 2: Tin nhắn, Dịch thuật & HITL
6. **`messages`**
   - `id` (UUID, PK), `conversation_id` (UUID, FK), `sender_id` (UUID, FK → `users.id`)
   - `thread_id` (UUID, FK, nullable), `reply_to_id` (UUID, FK → `messages.id`, nullable)
   - `msg_type` (ENUM: `TEXT` | `VOICE` — MVP chỉ dùng `TEXT`), `content` (TEXT — bản gốc), `source_lang` (VARCHAR, FK → `languages.code`)
   - `content_hash` (CHAR(64) — SHA-256 của text đã chuẩn hóa), `audio_url` / `audio_duration_ms` / `stt_confidence` *(Reserved post-MVP nullable — giữ từ `ERD.png`, không triển khai hay dùng trong MVP 4 tuần)*
   - `thread_confidence` (FLOAT, nullable), `created_at`, `expires_at` (TIMESTAMP)

7. **`translations`**
   - `id` (UUID, PK), `message_id` (UUID, FK → `messages.id`), `target_lang` (VARCHAR, FK → `languages.code`) *(Unique: `(message_id, target_lang)`)*
   - `translated_text` (TEXT), `engine` (ENUM: `LLM` [nhãn UI: `AI`] | `MT_FALLBACK` [nhãn UI: `FALLBACK`] | `CACHE` | `USER_EDIT`), `model_name` (VARCHAR)
   - `from_cache` (BOOLEAN), `is_edited` (BOOLEAN), `latency_ms` (INT), `status` (ENUM: `OK` | `FALLBACK` | `FAILED`), `created_at` (TIMESTAMP)

8. **`translation_edits`** *(Lịch sử người dùng sửa bản dịch)*
   - `id` (UUID, PK), `translation_id` (UUID, FK), `editor_id` (UUID, FK → `users.id`)
   - `old_text` (TEXT), `new_text` (TEXT), `reason` (TEXT, nullable), `created_at` (TIMESTAMP)

9. **`translation_ratings`** *(Chấm điểm 1–5)*
   - `id` (UUID, PK), `translation_id` (UUID, FK), `user_id` (UUID, FK) *(Unique: `(translation_id, user_id)`)*
   - `score` (SMALLINT, 1–5), `created_at` (TIMESTAMP)

10. **`feedbacks`** *(Góp ý lỗi thuật ngữ chờ Admin duyệt)*
    - `id` (UUID, PK), `translation_id` (UUID, FK), `user_id` (UUID, FK)
    - `feedback_type` (ENUM: `TERM_ERROR` | `WRONG_TRANSLATION` | `SUGGESTION`)
    - `comment` (TEXT), `suggested_text` (TEXT), `status` (ENUM: `PENDING` | `APPROVED` | `REJECTED`)
    - `reviewed_by` (UUID, FK → `users.id`, nullable), `reviewed_at` (TIMESTAMP, nullable)
    - `glossary_entry_id` (UUID, FK → `glossary_entries.id`, nullable), `created_at` (TIMESTAMP)

11. **`clarifications`** *(Làm rõ câu tối nghĩa / đa nghĩa)*
    - `id` (UUID, PK), `message_id` (UUID, UK/FK → `messages.id`)
    - `reason` (ENUM: `AMBIGUOUS` | `MULTI_MEANING`), `options` (JSONB — các cách hiểu gợi ý)
    - `status` (ENUM: `PENDING` | `RESOLVED` | `DISMISSED`), `resolved_text` (TEXT, nullable)
    - `resolved_by` (UUID, FK → `users.id`, nullable), `resolved_at` (TIMESTAMP, nullable)

---

### Nhóm 3: Từ điển chuyên ngành (Glossary) & Ngôn ngữ
12. **`glossary_entries`**
    - `id` (UUID, PK), `domain` (ENUM: `AUTOMOTIVE` | `REAL_ESTATE` | `GENERAL`), `definition` (TEXT)
    - `status` (ENUM: `ACTIVE` | `PENDING`), `origin` (ENUM: `ADMIN` | `FEEDBACK`)
    - `created_by` (UUID, FK → `users.id`), `created_at`, `updated_at` (TIMESTAMP)

13. **`glossary_terms`**
    - `id` (UUID, PK), `entry_id` (UUID, FK → `glossary_entries.id`), `lang` (VARCHAR, FK → `languages.code`)
    - `term` (VARCHAR), `is_preferred` (BOOLEAN), `embedding` (`vector(1536)` - `pgvector`)

14. **`translation_glossary_terms`** *(Bảng nối N-N các thuật ngữ đã áp dụng vào bản dịch)*
    - `translation_id` (UUID, PK/FK → `translations.id`), `term_id` (UUID, PK/FK → `glossary_terms.id`)

15. **`languages`**
    - `code` (VARCHAR, PK — `vi`, `en`, `ja`...), `name` (VARCHAR), `is_enabled` (BOOLEAN), `stt_supported` (BOOLEAN), `sort_order` (INT)

---

### Nhóm 4: Giám sát, Đánh giá & Cấu hình AI Agent
16. **`tracked_states`** *(Temporal State Tracking)*
    - `id` (UUID, PK), `conversation_id` (UUID, FK), `thread_id` (UUID, FK, nullable), `source_message_id` (UUID, FK — bằng chứng nguồn)
    - `supersedes_id` (UUID, FK → `tracked_states.id`, nullable — trạng thái bị thay thế)
    - `state_type` (ENUM: `SCHEDULE` | `DEAL` | `TASK` | `DECISION`), `subject` (VARCHAR), `value` (JSONB)
    - `status` (ENUM: `ACTIVE` | `SUPERSEDED` | `CANCELLED`), `confidence` (FLOAT), `evidence_quote` (TEXT), `effective_at` (TIMESTAMP)

17. **`llm_usage_logs`** *(Thống kê token & chi phí)*
    - `id` (UUID, PK), `message_id` (UUID, FK, nullable), `task` (ENUM: `STT` | `TRANSLATE` | `AMBIGUITY` | `THREAD` | `STATE_EXTRACT`)
    - `provider` (VARCHAR), `model` (VARCHAR), `input_tokens` (INT), `output_tokens` (INT)
    - `cost_usd` (DECIMAL), `latency_ms` (INT), `status` (ENUM: `OK` | `ERROR` | `FALLBACK`), `error_code` (VARCHAR, nullable), `created_at` (TIMESTAMP)

18. **`agent_settings`** & **`evaluation_runs`**
    - `agent_settings`: `key` (VARCHAR, PK — `llm_model`, `context_size`, `ambiguity_threshold`, `token_budget`), `value` (JSONB), `updated_by` (UUID, FK), `updated_at` (TIMESTAMP).
    - `evaluation_runs`: `id` (UUID, PK), `task` (`TRANSLATION`/`THREAD`/`STATE`), `dataset`, `source_lang`, `target_lang`, `metric` (`BLEU`/`FIDELITY`/`LATENCY_P95`), `metric_value` (FLOAT), `sample_size` (INT), `config` (JSONB), `created_at` (TIMESTAMP).

---

## 2. Redis In-Memory Key Schema (TTL Mặc định: 30 phút)

| Loại Key | Pattern | Value (JSON / String) | Mục đích |
|---|---|---|---|
| **Semantic Cache** | `cache:{src}:{tgt}:{sha256}` | `{"translated_text": "...", "model": "...", "glossary": [...]}` | Trả bản dịch câu lặp `< 10ms` (0 token) |
| **Sliding Window** | `memory:{conversation_id}` | Redis List gồm 6–15 tin nhắn gần nhất | Cung cấp ngữ cảnh tức thì cho AI |
| **Hot HITL Override** | `hitl:{conversation_id}:{src}:{tgt}:{sha256}` | `{"translated_text": "...", "editor_id": "..."}` | Ưu tiên bản sửa trong 30 phút khi trùng toàn bộ câu gốc đã trim + phòng + cặp `src/tgt` (`FR-008`) |
| **Temporal State** | `state:{conversation_id}:{thread_id}` | `{"subject": "...", "value": {...}, "cite": "msg_id"}` | Cache trạng thái quyết định mới nhất của luồng |
| **JWT Blacklist** | `jwt_blacklist:{jti}` | `"revoked"` (TTL = thời gian còn lại của JWT) | Vô hiệu hóa ngay phiên đã đăng xuất trên thiết bị hiện tại (`FR-001`) |
| **Password Reset OTP** | `pwd_reset:{email_sha256}` | `{"code_hash": "...", "attempts": 0}` (TTL 600s / 10 phút) | Lưu mã OTP 6 số đặt lại mật khẩu gửi qua email (`FR-001a`) |
