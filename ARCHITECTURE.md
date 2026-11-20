# Architecture Document

## System Overview

Đây ứng dụng chat cộng tác doanh nghiệp có AI Agent dịch tin nhắn đa ngôn ngữ ngay trong hội thoại, giữ bản gốc để người nhận có thể đối chiếu và chọn hiển thị theo tùy chọn ngôn ngữ của mình. Frontend dự kiến dùng ReactJS; backend dùng NodeJS và AI Agent hiện cấu hình OpenAI, với model phân loại. Thiết kế hướng tới truyền tin realtime và xử lý nội dung trong phiên người dùng; trong repo hiện tại, frontend mới có hướng dẫn khởi tạo, backend mới có API REST và agent mẫu, nên WebSocket, dịch thuật, glossary và memory hội thoại vẫn là các phần cần triển khai chứ chưa phải tính năng đang chạy.

## Architecture Diagram

```mermaid
graph TB
    subgraph Frontend
        UI[React/Next.js UI]
    end

    subgraph Backend[FastAPI Backend]
        API[API Routes]
        Agent[LangGraph Agent]
        LLM[LLM Service]
        Tools[Agent Tools]
    end

    subgraph Data[Data Layer]
        DB[(Database)]
        Vector[Vector Store]
    end

    UI -->|HTTP/REST| API
    API --> Agent
    Agent --> LLM
    Agent --> Tools
    Agent --> Vector
    Tools --> DB
    API --> DB
```

## Components

### 1. Frontend (React/Next.js)
- **Purpose:** [mô tả]
- **Key Features:** [danh sách]
- **State Management:** [approach]

### 2. Backend (FastAPI)
- **Purpose:** [mô tả]
- **API Design:** RESTful
- **Authentication:** [JWT/None]

### 3. AI Agent (LangGraph)
- **Agent Type:** [ReAct / Plan-and-Execute / Custom]
- **State:** [mô tả state schema]
- **Nodes:** [danh sách nodes]
- **Tools:** [danh sách tools]
- **Flow:**

```mermaid
graph LR
    START --> A[Node A]
    A --> B{Decision}
    B -->|Yes| C[Node C]
    B -->|No| D[Node D]
    C --> E[END]
    D --> E
```

### 4. Database
- **Type:** [PostgreSQL / SQLite]
- **Tables:** [danh sách]
- **Migrations:** Alembic

### 5. Vector Store
- **Type:** [ChromaDB / FAISS / Pinecone]
- **Embeddings:** [model]
- **Purpose:** [RAG / similarity search]

## Data Flow

1. Người dùng gửi tin nhắn trong cuộc trò chuyện. Frontend giữ nguyên nội dung gốc, đính kèm conversation/session ID và tùy chọn ngôn ngữ/hiển thị của người gửi; tin nhắn được chuyển tới backend qua kênh realtime.
2. Backend chuyển nội dung cùng ngữ cảnh hội thoại cần thiết cho Agent; nội dung chỉ được xử lý trong phiên đã giải mã theo thiết kế bảo mật của sản phẩm.
3. Agent dùng LLM để tự nhận diện ngôn ngữ và phân tích ý nghĩa trong mạch hội thoại, kể cả slang/viết tắt. Agent tách chủ đề/thread liên quan, tham chiếu các tin nhắn trước và trạng thái quyết định mới nhất để tránh dịch câu rời rạc hoặc dựa vào thông tin đã bị đính chính.
4. Khi dịch, Agent tra glossary thuật ngữ ngành và memory của hội thoại để giữ cách dịch nhất quán. Nếu câu mơ hồ hoặc thiếu ngữ cảnh, agent hỏi lại người gửi thay vì đoán; nếu đủ thông tin, LLM tạo bản dịch sang ngôn ngữ đích theo tùy chọn của người nhận, đồng thời giữ nguyên bản gốc.
5. Backend kiểm tra đầu ra, gắn thông tin ngôn ngữ/nguồn bản dịch và phát tin nhắn gốc cùng bản dịch tới các thành viên trong hội thoại. Mỗi người xem bản gốc, bản dịch hoặc cả hai theo tùy chọn cá nhân; thiết kế realtime có thể stream kết quả để giảm thời gian chờ.
6. Người dùng có thể sửa bản dịch hoặc gửi phản hồi về thuật ngữ (human-in-the-loop). Agent dùng phản hồi để cập nhật glossary/memory phù hợp trong phạm vi được phép, không lưu dài hạn nội dung nhạy cảm; nội dung gửi đi và mọi thay đổi trạng thái công việc cần giữ dấu thời gian để người đọc theo dõi diễn tiến.

## Deployment Architecture

```mermaid
graph LR
    subgraph Docker
        FE[Frontend Container]
        BE[Backend Container]
        DB_C[Database Container]
    end
    FE --> BE --> DB_C
```

## Security

- API keys stored in `.env` (never commit)
- Input validation via Pydantic
- Rate limiting on API endpoints
- CORS configured for frontend domain

## Design Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| Framework | FastAPI | Async, auto-docs, type-safe |
| Agent | LangGraph | Flexible state management |
| Database | [choice] | [reason] |
| Frontend | Next.js | [reason] |
