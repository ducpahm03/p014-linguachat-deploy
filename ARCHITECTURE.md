# Architecture Document

## System Overview

Hệ thống **LinguaChat** là nền tảng chat cộng tác doanh nghiệp đa ngôn ngữ hỗ trợ AI Agent. Hệ thống tự động nhận diện ngôn ngữ và dịch tin nhắn theo thời gian thực (realtime) ngay trong luồng hội thoại, giữ nguyên bản gốc để người nhận có thể đối chiếu song ngữ hoặc chuyển đổi linh hoạt. 

Kiến trúc hệ thống bao gồm:
- **Frontend**: Ứng dụng web xây dựng bằng ReactJS, hỗ trợ giao diện chat cộng tác cho người dùng cuối và cổng quản trị Admin Portal.
- **Backend**: Máy chủ dịch vụ API & WebSocket Gateway xây dựng trên NestJS (TypeScript), chịu trách nhiệm điều phối API, quản lý phiên, xác thực và lưu trữ dữ liệu.
- **AI Agent**: Dịch vụ tác nhân AI điều phối các luồng dịch thuật, tích hợp đa mô hình ngôn ngữ lớn (OpenAI, Claude, Gemini) cùng cơ chế Fallback MT (Machine Translation), tích hợp Whisper STT xử lý giọng nói, kiểm tra cache và trích xuất ngữ cảnh.
- **Database & Storage**: PostgreSQL làm cơ sở dữ liệu quan hệ chính, tích hợp extension `pgvector` phục vụ lưu trữ vector cho Glossary và RAG, kết hợp Redis Cache để tối ưu tốc độ phản hồi với độ trễ siêu thấp (< 10 ms).

## Architecture Diagram

### 1. System Overview Diagram

```mermaid
graph TB
    User([User]) --> UI[Frontend<br/>ReactJS]
    UI -->|REST API & WebSocket| API[Backend<br/>NestJS]
    API --> Agent[Agent]
    Agent --> LLM[LLM<br/>OpenAI, Claude and Gemini]
    Agent --> DB[(Database<br/>PostgreSQL)]
    Agent --> VS[Vector Store<br/>pgvector]
```

### 2. Agent Flow Diagram

```mermaid
graph LR
    START((Start)) --> Input[Nhận tin nhắn Text hoặc Voice]
    Input --> Normalize[Chuẩn hóa nội dung<br/>Whisper STT nếu là Voice]
    Normalize --> Cache{Kiểm tra SHA-256<br/>Redis Cache}

    Cache -->|Hit: có bản dịch| Cached[Trả bản dịch có sẵn<br/>< 10 ms]
    Cached --> END((End))

    Cache -->|Miss: câu mới| Context[Trích xuất ngữ cảnh 6 câu<br/>và Glossary từ pgvector]
    Context --> Translate[Dịch nhanh bằng LLM<br/>hoặc fallback MT: < 500 ms]
    Translate --> Immediate[Hiển thị tức thì<br/>Gửi bản dịch cho người nhận]
    Immediate --> END

    Translate -. Chạy ngầm song song .-> Deep[Phân tích hậu kỳ]
    Deep --> Ambiguous{Câu tối nghĩa<br/>hoặc đa nghĩa?}
    Ambiguous -->|Có| Clarify[Đính kèm Clarification Chip<br/>bên dưới tin nhắn]
    Ambiguous -->|Không| Tracker[Temporal State Tracker<br/>Trích xuất lịch sử và quyết định mới nhất]
    Tracker --> DB[(Lưu trạng thái vào Database)]
    Clarify --> Edit[Người dùng có thể sửa bản dịch<br/>Cập nhật tại chỗ]
    DB --> Edit
```

## Component Details

| Component | Technology | Purpose |
|-----------|-----------|---------|
| **Frontend** | ReactJS (Vite, TailwindCSS) | Giao diện người dùng End-User Chat và Admin Portal |
| **Backend** | NestJS (TypeScript) | Máy chủ API RESTful và WebSocket Gateway điều phối hệ thống |
| **Agent** | LangGraph / Python AI Service | Điều phối các tác vụ của tác nhân AI, quản lý luồng dịch và phân tích |
| **LLM** | OpenAI, Claude và Gemini | Các mô hình ngôn ngữ lớn xử lý dịch thuật ngữ cảnh và phân tích |
| **Database** | PostgreSQL | Lưu trữ dữ liệu quan hệ (người dùng, hội thoại, tin nhắn, phản hồi) |
| **Vector Store** | PostgreSQL (`pgvector`) | Lưu trữ vector phục vụ RAG và embedding cho Glossary chuyên ngành |
| **Cache** | Redis | In-memory cache lưu bản dịch theo SHA-256 hash và trạng thái phiên tạm thời |

## Components

### 1. Frontend (ReactJS)
- **Công nghệ**: ReactJS (React 18, Vite, TailwindCSS, Socket.io Client, Zustand / Context API).
- **Mục đích**: Cung cấp giao diện tương tác realtime cho người dùng cuối (chat 1-1, chat nhóm) và bảng điều khiển quản trị (Admin Portal).
- **Tính năng chính**:
  - Giao diện chat song ngữ trực quan (hiển thị đồng thời bản gốc và bản dịch, phím tắt toggle < 100 ms).
  - Hỗ trợ nhập liệu tin nhắn dạng Text và Voice (tích hợp Whisper STT).
  - Hiển thị Clarification Chips dưới các tin nhắn đa nghĩa hoặc tối nghĩa.
  - Cho phép người dùng chỉnh sửa bản dịch tại chỗ (Human-in-the-Loop) và đánh giá độ chính xác (1–5 sao).
  - Admin Portal quản lý tài khoản, cấu hình Glossary, kiểm duyệt phản hồi và dashboard thống kê chất lượng/chi phí.
- **State Management**: Zustand / React Context cho Auth & Realtime Chat State.

### 2. Backend (NestJS)
- **Công nghệ**: NestJS (Node.js 20 LTS, TypeScript, Prisma ORM, Socket.io Gateway).
- **Mục đích**: Trung tâm điều phối logic nghiệp vụ, quản lý kết nối realtime, xác thực người dùng và tích hợp dịch vụ AI.
- **Thiết kế API**: RESTful API (với Swagger UI tại `/docs`) và WebSocket Gateway cho truyền nhận tin nhắn realtime.
- **Authentication & Security**: JSON Web Token (JWT), phân quyền Role-based (Admin, User), mã hóa mật khẩu với `bcrypt`, kiểm thực dữ liệu qua `class-validator`.
- **Tích hợp đệm**: Kết nối Redis (`ioredis`) để kiểm tra cache bản dịch SHA-256 và quản lý phiên hội thoại tạm thời (ephemeral context TTL 30 phút).

### 3. AI Agent (LangGraph / Python AI Microservice)
- **Kiểu Agent**: Stateful Multi-step Agent Workflow (LangGraph) tích hợp Human-in-the-Loop.
- **Mô hình AI**:
  - LLM chính: OpenAI (GPT-4o), Anthropic Claude, Google Gemini.
  - Fallback MT: Dịch máy dự phòng (NLLB-200 / MT Fallback) đảm bảo dịch ổn định khi timeout hoặc ngắt kết nối (< 500 ms).
  - Voice: Whisper STT chuẩn hóa giọng nói thành văn bản.
- **Các bước trong luồng Agent (Agent Flow)**:
  1. *Normalize*: Tiếp nhận text hoặc chuyển âm thanh voice thành văn bản qua Whisper STT.
  2. *Cache Check*: Băm nội dung bằng SHA-256 để tra cứu trên Redis Cache. Nếu Cache Hit, trả về ngay trong < 10 ms.
  3. *Context & Glossary Extraction*: Trích xuất ngữ cảnh 6 câu gần nhất và glossary ngành từ `pgvector`.
  4. *Fast Translation*: Dịch nhanh qua LLM hoặc Fallback MT, phát ngay bản dịch đến người nhận qua WebSocket.
  5. *Deep Post-Analysis (Chạy ngầm song song)*:
     - Đánh giá câu tối nghĩa/đa nghĩa: Đính kèm Clarification Chip nếu phát hiện mơ hồ.
     - Temporal State Tracker: Trích xuất các quyết định và thông tin mới nhất, lưu trạng thái vào PostgreSQL.
  6. *Human-in-the-Loop*: Cho phép người dùng sửa bản dịch, cập nhật tức thời và tinh chỉnh glossary.

### 4. Database (PostgreSQL)
- **Công nghệ**: PostgreSQL 16.
- **Mục đích**: Lưu trữ bền vững dữ liệu nghiệp vụ toàn hệ thống.
- **Thực thể chính**: Users, Conversations, Participants, Messages, Translations, Glossary, Feedback/Rating, Temporal States, Agent Settings.
- **Quản lý Schema**: Quản trị và đồng bộ hóa qua Prisma ORM / Alembic migrations.

### 5. Vector Store & In-Memory Cache
- **Vector Store**: PostgreSQL tích hợp extension `pgvector`.
  - *Mục đích*: Lưu trữ vector embedding cho thuật ngữ ngành (Glossary) và ngữ cảnh trao đổi, phục vụ tìm kiếm tương đồng (similarity search / RAG).
- **Cache**: Redis 7.
  - *Mục đích*: Bộ đệm SHA-256 hash cho các câu/cụm từ lặp lại nhằm đạt tốc độ phản hồi < 10 ms, đồng thời lưu trữ ngữ cảnh hội thoại tạm thời (ephemeral memory) với TTL 30 phút nhằm bảo đảm quyền riêng tư.

## Data Flow

1. **Gửi tin nhắn**: Người dùng nhập tin nhắn dạng Text hoặc gửi Voice qua Frontend (ReactJS). Với Voice, hệ thống tự động chuẩn hóa qua mô hình Whisper STT.
2. **Kiểm tra Cache**: Chuỗi văn bản được tạo mã băm SHA-256 và kiểm tra trên Redis Cache:
   - **Cache Hit**: Nếu câu đã từng được dịch, bản dịch có sẵn được trả về ngay tức thì (< 10 ms).
   - **Cache Miss**: Nếu là câu mới, chuyển tiếp sang pipeline xử lý của AI Agent.
3. **Trích xuất Ngữ cảnh & Glossary**: Agent truy vấn `pgvector` để lấy ngữ cảnh trượt (6 câu gần nhất) và các thuật ngữ chuyên ngành trong Glossary liên quan đến nội dung.
4. **Dịch thuật nhanh & Phát tin tức thì**: Agent gọi LLM (OpenAI, Claude, Gemini) hoặc chuyển sang Fallback MT (nếu độ trễ > 500 ms hoặc lỗi mạng) để hoàn tất bản dịch. Bản dịch được gửi ngay lập tức tới người nhận qua kết nối WebSocket để giảm thiểu độ trễ giao tiếp.
5. **Phân tích hậu kỳ ngầm (Background Analysis)**: Đồng thời với việc gửi bản dịch, Agent thực hiện phân tích chuyên sâu:
   - *Nếu câu tối nghĩa / đa nghĩa*: Hệ thống tạo và đính kèm **Clarification Chip** ngay dưới tin nhắn để các bên xác nhận.
   - *Nếu câu rõ nghĩa*: Bộ phận **Temporal State Tracker** trích xuất quyết định và diễn tiến thông tin mới nhất rồi lưu vào cơ sở dữ liệu PostgreSQL.
6. **Tương tác người dùng (Human-in-the-Loop)**: Người nhận hoặc người gửi có thể chỉnh sửa bản dịch trực tiếp tại chỗ, đánh giá chất lượng hoặc bấm vào Clarification Chip. Các phản hồi này được cập nhật vào Database và phản hồi ngược vào hệ thống Glossary.

## Deployment Architecture

```mermaid
graph LR
    subgraph Docker
        FE[Frontend Container<br/>ReactJS]
        BE[Backend Container<br/>NestJS API & WS]
        AI[AI Microservice<br/>LangGraph / Python]
        DB_C[(PostgreSQL + pgvector)]
        REDIS_C[(Redis Cache)]
    end
    FE -->|HTTP / WS| BE
    BE -->|Internal REST| AI
    BE --> DB_C
    BE --> REDIS_C
    AI --> DB_C
    AI --> REDIS_C
```

## Security

- **Quản lý Secrets & Keys**: Khóa API (OpenAI, Anthropic, Gemini, JWT secret) lưu trữ trong biến môi trường `.env`, tuyệt đối không commit lên Git repository.
- **Bảo vệ quyền riêng tư (Ephemeral Privacy)**: Ngữ cảnh hội thoại trên Redis có thời hạn lưu trữ (TTL) 30 phút; tin nhắn hết hạn được tự động thu hồi và thanh trừng khỏi cơ sở dữ liệu.
- **Xác thực & Phân quyền**: Truy cập bảo vệ bằng JWT và Guards phân quyền nghiêm ngặt giữa End User và Quản trị viên (Admin).
- **Kiểm thực đầu vào**: Rà soát, validate toàn bộ DTO ở tầng NestJS (`class-validator`) và Pydantic ở dịch vụ AI.
- **An toàn nội dung (Guardrails)**: Lọc nội dung nhạy cảm, độc hại hoặc lừa đảo trước khi nạp vào bộ nhớ hội thoại.

## Design Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| **Frontend** | ReactJS (Vite, TailwindCSS) | Giao diện hiện đại, tốc độ tải nhanh, tối ưu cho tương tác chat realtime và bảng điều khiển Admin |
| **Backend** | NestJS (TypeScript) | Kiến trúc module enterprise rõ ràng, type-safe, tích hợp WebSocket Gateway và Prisma ORM xuất sắc |
| **AI Agent Orchestration** | LangGraph / Python Microservice | Hỗ trợ mô hình stateful graph đa bước, cơ chế nhánh điều kiện và vòng lặp Human-in-the-Loop |
| **LLM Provider** | OpenAI, Claude và Gemini | Linh hoạt định tuyến mô hình theo độ phức tạp ngữ cảnh, chi phí và ngôn ngữ cần dịch |
| **Fallback Machine Translation** | MT Fallback (NLLB-200) | Đảm bảo hệ thống luôn sẵn sàng và không bị gián đoạn khi LLM gặp sự cố hoặc vượt giới hạn ngân sách |
| **Database** | PostgreSQL 16 | RDBMS vững chắc, hỗ trợ quan hệ toàn vẹn dữ liệu cho 18 bảng thực thể |
| **Vector Store** | PostgreSQL (`pgvector`) | Tận dụng ngay cơ sở dữ liệu PostgreSQL để lưu trữ và truy vấn vector tương đồng, tinh gọn hạ tầng |
| **In-Memory Cache** | Redis 7 | Tối ưu hóa truy vấn cache băm SHA-256 đạt tốc độ < 10 ms và quản lý context tạm thời an toàn |

## Testing Strategy & Quality Assurance

Hệ thống áp dụng chiến lược kiểm thử đa tầng nghiêm ngặt (xem chi tiết tại [`docs/testing_strategy.md`](docs/testing_strategy.md)):

1. **Unit Testing (pytest)**:
   - **Agent Graph & Nodes**: Kiểm thử trạng thái chuyển đổi (State Transitions), conditional edges, ReAct loop và Human-in-the-Loop tại `tests/test_agents/`.
   - **Guardrails & Content Safety**: Xác minh cơ chế chặn Prompt Injection và lọc tin nhắn nhạy cảm độc hại tại `tests/test_guardrails.py`.
   - **Services & Caching**: Kiểm tra tính nhất quán của hàm băm SHA-256 trên Redis Cache và chiến lược phân bổ mô hình LLM Cascade tại `tests/test_services/`.
   - **API & Validation**: Kiểm thử Pydantic schemas, phản hồi lỗi `HTTP 422` và DTO tại `tests/test_api/`.
2. **Mock-First Approach**: Giả lập (mock) toàn bộ phản hồi của LLM bằng `ScriptedReasoner` trong `tests/conftest.py` nhằm đảm bảo test chạy nhanh (< 15 giây), độc lập với mạng và tốn **$0 token**.
3. **AI Evaluation (LLM-as-a-Judge)**: Đánh giá chất lượng dịch thuật tự động theo bộ `golden_dataset.yaml` với ngưỡng pass rate ≥ 80% và an toàn 100% tại `eval/`.
