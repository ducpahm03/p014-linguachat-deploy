# Architecture Diagram

## System Overview

```mermaid
graph TB
    User([User]) --> UI[Frontend<br/>ReactJS]
    UI -->|REST API| API[Backend]
    API --> Agent[]
    Agent --> LLM[LLM Service]
    Agent --> Tools[Agent Tools]
    Tools --> DB[(Database)]
    Agent --> VS[Vector Store]
```

## Agent Flow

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
| Frontend | ReactJS | User interface |
| Backend | NodeJS | API server |
| Agent |  | AI agent orchestration |
| LLM |  | Language model |
| Database |  | Data persistence |
| Vector Store |  | RAG / embeddings |
