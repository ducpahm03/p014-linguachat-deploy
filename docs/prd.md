# 📄 PRD — CHAT-03: AI Agent Dịch Tin Nhắn Đa Ngôn Ngữ Realtime

> **Version:** 1.0 · **Ngày:** 15/11/2026 · **Nhóm:** G4-T014

---

## 1. Tổng quan sản phẩm

**LinguaChat** là một ứng dụng nhắn tin doanh nghiệp tích hợp AI Agent dịch tin nhắn đa ngôn ngữ realtime. Sản phẩm giải quyết rào cản ngôn ngữ trong giao tiếp nội bộ & đối tác quốc tế, giữ nguyên ngữ cảnh hội thoại và thuật ngữ ngành.

## 2. Bài toán & Bối cảnh

### 2.1 Thực trạng
- Doanh nghiệp ô tô toàn cầu, dịch vụ gọi xe, đối tác quốc tế — hội thoại đa quốc gia
- Người dùng Việt – Anh – các ngôn ngữ khác giao tiếp trong cùng nhóm chat
- Tin nhắn chứa tiếng lóng, viết tắt, thuật ngữ chuyên ngành
- Nhiều chủ đề đan xen, quyết định ở tin nhắn sau bổ sung/thay đổi thông tin ở tin nhắn trước

### 2.2 Vấn đề cốt lõi
- Giao tiếp chậm do phải dịch thủ công
- Sai lệch ngữ nghĩa khi dùng Google Translate trực tiếp (mất ngữ cảnh)
- Không theo dõi được trạng thái công việc/quyết định xuyên ngôn ngữ
- Khó tách biệt các luồng hội thoại đan xen

## 3. User Personas

### Persona 1: Nhân viên vận hành (Operator)
- **Vai trò:** Nhân viên CS / vận hành / sale
- **Nhu cầu:** Đọc & gửi tin song ngữ nhanh, không cần rời app
- **Pain point:** Copy-paste qua Google Translate → mất thời gian, mất ngữ cảnh

### Persona 2: Quản lý dự án (Manager)
- **Vai trò:** PM, team lead đa quốc gia
- **Nhu cầu:** Theo dõi quyết định, trạng thái task xuyên ngôn ngữ
- **Pain point:** Đọc lại toàn bộ thread để hiểu context → tốn thời gian

### Persona 3: Admin hệ thống (Admin)
- **Vai trò:** IT Admin, system administrator
- **Nhu cầu:** Quản lý glossary, giám sát chi phí API, cấu hình hệ thống
- **Pain point:** Không kiểm soát được chất lượng dịch & chi phí

## 4. Yêu cầu chức năng

### 4.1 Cơ bản (MVP)

| ID | Tính năng | Mô tả | Priority |
|---|---|---|---|
| F01 | Đăng ký / Đăng nhập | Email + password, OAuth (Google). Phân quyền ≥ 2 vai trò (User, Admin) | P0 |
| F02 | Chat 1-1 | Gửi/nhận tin nhắn text realtime giữa 2 người | P0 |
| F03 | Chat nhóm | Tạo nhóm, gửi/nhận tin nhắn trong nhóm | P0 |
| F04 | Dịch realtime | Tự động dịch tin nhắn sang ngôn ngữ ưa thích của người nhận | P0 |
| F05 | Phát hiện ngôn ngữ | Tự động detect ngôn ngữ nguồn (không cần user chọn) | P0 |
| F06 | Toggle gốc/dịch | User click để xem bản gốc hoặc bản dịch | P0 |
| F07 | Cache bản dịch | Lưu cache bản dịch, không dịch lại tin nhắn đã dịch | P1 |
| F08 | Xử lý lỗi API | Fallback sang NLLB/Google Translate khi LLM fail; hiển thị trạng thái lỗi | P0 |

### 4.2 Nâng cao

| ID | Tính năng | Mô tả | Priority |
|---|---|---|---|
| F09 | Glossary management | Admin CRUD thuật ngữ ngành. Glossary được dùng trong pipeline dịch | P1 |
| F10 | Nhất quán thuật ngữ | Dùng glossary + conversation memory để dịch nhất quán toàn hội thoại | P1 |
| F11 | Human-in-the-loop | User sửa bản dịch → hệ thống học từ chỉnh sửa cho lần sau | P1 |
| F12 | Voice message → dịch | STT → detect language → translate → hiển thị text dịch | P2 |
| F13 | Đo chất lượng dịch | Dashboard BLEU score, user rating; cảnh báo chi phí token | P2 |
| F14 | Thread disentanglement | Tách luồng hội thoại đan xen, gom tin nhắn cùng chủ đề | P2 |
| F15 | Temporal state tracking | Theo dõi trạng thái task/quyết định thay đổi theo thời gian | P2 |

## 5. Yêu cầu phi chức năng

| Hạng mục | Yêu cầu |
|---|---|
| **Hiệu năng** | Độ trễ dịch P95 < 2s; WebSocket latency < 200ms |
| **Bảo mật** | Dịch trong phiên đã giải mã; không lưu nội dung nhạy cảm dài hạn; HTTPS + JWT |
| **Độ chính xác** | BLEU ≥ 0.65 trên domain chat; glossary match ≥ 90% |
| **Chi phí** | < \$0.005/tin nhắn; cache hit rate > 60% |
| **Khả dụng** | Uptime ≥ 99.5%; graceful degradation khi LLM down |
| **Quy mô** | Hỗ trợ ≥ 100 concurrent users; ≥ 50 nhóm chat |

## 6. Kiến trúc hệ thống

```
┌─────────────────────────────────────────────────────────────┐
│                     FRONTEND (React)                        │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────┐  │
│  │  Auth UI │ │ Chat UI  │ │ Glossary │ │  Admin Panel  │  │
│  │          │ │(toggle)  │ │  Manager │ │  (metrics)    │  │
│  └──────────┘ └──────────┘ └──────────┘ └───────────────┘  │
└────────────────────┬────────────────────────────────────────┘
                     │ WebSocket + REST
┌────────────────────▼────────────────────────────────────────┐
│                   BACKEND (FastAPI)                          │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────┐  │
│  │  Auth    │ │  Chat    │ │  Trans-  │ │  Glossary     │  │
│  │  Service │ │  Service │ │  lation  │ │  Service      │  │
│  │          │ │(WS mgr)  │ │  Agent   │ │               │  │
│  └──────────┘ └──────────┘ └────┬─────┘ └───────────────┘  │
└─────────────────────────────────┼───────────────────────────┘
                                  │
┌─────────────────────────────────▼───────────────────────────┐
│              TRANSLATION PIPELINE (LangGraph)               │
│                                                             │
│  detect_lang → check_cache → translate → glossary_align     │
│       │              │            │              │           │
│       ▼              ▼            ▼              ▼           │
│   [LLM/lib]    [Redis Cache]  [GPT-4o/     [pgvector        │
│                                Claude]     glossary DB]      │
│                                   │                          │
│                              fallback → NLLB/Google API      │
└─────────────────────────────────────────────────────────────┘
                                  │
┌─────────────────────────────────▼───────────────────────────┐
│                      DATA LAYER                             │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────┐  │
│  │PostgreSQL│ │  Redis   │ │ pgvector │ │  S3/Blob      │  │
│  │(users,   │ │(cache,   │ │(glossary,│ │  (voice       │  │
│  │ messages)│ │ sessions)│ │ memory)  │ │   files)      │  │
│  └──────────┘ └──────────┘ └──────────┘ └───────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## 7. Data Model (chính)

### Users
```
users {
  id          UUID PK
  email       VARCHAR UNIQUE
  name        VARCHAR
  role        ENUM('user', 'admin')
  lang_pref   VARCHAR(5)  -- 'vi', 'en', 'ja'...
  created_at  TIMESTAMP
}
```

### Messages
```
messages {
  id              UUID PK
  chat_id         UUID FK → chats.id
  sender_id       UUID FK → users.id
  content         TEXT           -- bản gốc
  detected_lang   VARCHAR(5)
  created_at      TIMESTAMP
}
```

### Translations (cache)
```
translations {
  id              UUID PK
  message_id      UUID FK → messages.id
  target_lang     VARCHAR(5)
  translated_text TEXT
  source          ENUM('llm', 'fallback', 'cache', 'human_edit')
  bleu_score      FLOAT NULL
  created_at      TIMESTAMP
}
```

### Glossary
```
glossary_terms {
  id          UUID PK
  source_lang VARCHAR(5)
  target_lang VARCHAR(5)
  source_term VARCHAR
  target_term VARCHAR
  domain      VARCHAR        -- 'automotive', 'logistics'...
  created_by  UUID FK → users.id
  created_at  TIMESTAMP
}
```

## 8. API Endpoints (chính)

| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/api/auth/register` | Đăng ký |
| POST | `/api/auth/login` | Đăng nhập → JWT |
| GET | `/api/chats` | Danh sách chat của user |
| POST | `/api/chats` | Tạo chat mới (1-1 hoặc nhóm) |
| WS | `/ws/chat/{chat_id}` | WebSocket cho realtime messaging |
| GET | `/api/messages/{chat_id}` | Lịch sử tin nhắn + bản dịch |
| POST | `/api/translate` | Dịch thủ công 1 đoạn text |
| PUT | `/api/translations/{id}` | Human edit bản dịch |
| GET | `/api/glossary` | Danh sách glossary terms |
| POST | `/api/glossary` | Thêm term (admin) |
| GET | `/api/metrics/translation` | Dashboard chất lượng dịch |

## 9. Milestones

| Sprint | Thời gian | Deliverables |
|---|---|---|
| **Sprint 1** | W1–W2 | Auth (register/login), basic chat UI, WebSocket setup, DB schema |
| **Sprint 2** | W3–W4 | Translation pipeline (LangGraph), language detection, cache layer, toggle UI |
| **Sprint 3** | W5–W6 | Glossary CRUD, conversation memory, human-in-the-loop editing |
| **Sprint 4** | W7–W8 | Voice message, quality metrics dashboard, deployment, testing |

## 10. Rủi ro & Giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| LLM API down / rate limit | Cao | Fallback NLLB/Google Translate; retry + circuit breaker |
| Chi phí API vượt budget | Trung bình | Cache aggressively; batch translation; cost alerts |
| Dịch sai ngữ cảnh chuyên ngành | Cao | Glossary + conversation memory; human-in-the-loop |
| Latency cao khi dịch | Trung bình | Streaming response; cache; fallback to faster model |
| Thread disentanglement không chính xác | Trung bình | Heuristic + LLM hybrid; cho phép user gom/tách thủ công |

## 11. Benchmark & Dữ liệu tham chiếu

- **Dữ liệu hội thoại:** SAMSum, DialogSum, MeetingBank, Ubuntu Chat Disentanglement, MultiWOZ, t-bench
- **Dịch tiếng Việt:** FLORES-200, PhoMT, VIVOS
- **Phát hiện nội dung xấu:** PhishTank, ViHSD
