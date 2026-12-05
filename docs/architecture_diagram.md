# Architecture Diagram

## System Overview

```mermaid
graph TB
    User([User]) --> UI[Frontend<br/>ReactJS]
    UI -->|REST API| API[Backend<br/>NestJS]
    API --> Agent[Agent]
    Agent --> LLM[LLM<br/>OpenAI, Claude and Gemini]
    Agent --> DB[(Database<br/>PostgreSQL)]
    Agent --> VS[Vector Store<br/>...]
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

## Image Translation Flow (`007-image-translation`)

Ảnh gửi trong web chat (bấm "Dịch ảnh") hoặc từ Extension (chuột phải → "Dịch ảnh") đi qua NestJS rồi vào graph riêng `src/agents/image_translation_graph.py`. Ảnh **không** tự dịch khi gửi.

```mermaid
graph LR
    Client([Web chat / Extension]) -->|multipart hoặc message_id| Nest[NestJS ImageTranslationService<br/>rate limit, ngân sách, kiểm tra thành viên/hạn]
    Nest -->|POST /internal/v1/translate-image| Cache{Cache sha256<br/>+ target_lang + tier}
    Cache -->|Hit| Done((Kết quả))
    Cache -->|Miss| OCR[OCR<br/>Tesseract / fixture]
    OCR -->|không có OCR / quá hạn| E503[503 OCR_UNAVAILABLE]
    OCR --> Guard[guardrail_and_filter<br/>mask PII có hoàn nguyên<br/>chặn prompt injection]
    Guard --> Gloss[retrieve_glossary<br/>chỉ VIP]
    Gloss --> LLM[translate_blocks<br/>LLM, JSON strict, kiểm độ dài]
    LLM -->|đoạn lỗi / timeout| FB[fallback_mt<br/>Google MT miễn phí]
    LLM --> Fin[finalize<br/>unmask PII, status OK/PARTIAL]
    FB --> Fin
    Fin --> Done
```

- Guest (Extension không đăng nhập): bỏ qua LLM và glossary, chỉ dùng MT miễn phí; kết quả có `locked_features`.
- Lỗi một phần đoạn chữ → `200` với `status: "PARTIAL"`, không trả `500`.
- `GET /health` của AI service báo `ocr_engine` (`tesseract` / `fixture` / `none`).

## Component Details

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Frontend | ReactJS | Giao diện người dùng End-User Chat và Admin Portal |
| Backend | NestJS | Máy chủ API RESTful và WebSocket Gateway điều phối hệ thống |
| Agent | LangGraph (Python) | Điều phối các tác vụ của tác nhân AI, luồng dịch và phân tích |
| LLM | OpenAI, Claude and Gemini | Mô hình ngôn ngữ lớn xử lý dịch thuật ngữ cảnh |
| Database | PostgreSQL | Lưu trữ dữ liệu quan hệ (người dùng, hội thoại, tin nhắn) |
| Vector Store | PostgreSQL (`pgvector`) | Lưu trữ vector phục vụ RAG và embedding cho Glossary chuyên ngành |
