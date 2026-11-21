# Architecture Document

## System Overview

Đây là ứng dụng chat cộng tác doanh nghiệp có AI Agent hỗ trợ dịch tin nhắn đa ngôn ngữ trong hội thoại. Theo sơ đồ thành phần hiện tại, hệ thống gồm Frontend dùng ReactJS, Backend cung cấp REST API, Agent điều phối tác vụ AI, các dịch vụ LLM (OpenAI, Claude và Gemini), PostgreSQL và Vector Store. Sơ đồ mô tả các thành phần và mối liên hệ ở mức tổng quan; chi tiết triển khai của Agent và Vector Store chưa được xác định trong bảng Component Details.

## Architecture Diagram

```mermaid
graph TB
    User([User]) --> UI[Frontend<br/>ReactJS]
    UI -->|REST API| API[Backend<br/>NesJS]
    API --> Agent[Agent]
    Agent --> LLM[LLM<br/>OpenAI, Claude and Gemini]
    Agent --> DB[(Database<br/>PostgreSQL)]
    Agent --> VS[Vector Store<br/>...]
```

## Components

| Component | Technology |
|-----------|------------|
| Frontend | ReactJS |
| Backend | NesJS |
| Agent | ... |
| LLM | OpenAI, Claude and Gemini |
| Database | PostgreSQL |
| Vector Store | ... |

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
    FE[Frontend<br/>ReactJS] -->|REST API| BE[Backend<br/>NesJS]
    BE --> Agent[Agent]
    Agent --> DB[PostgreSQL]
    Agent --> VS[Vector Store]
```

## Security

- Lưu khóa API trong tệp `.env` và không đưa tệp này vào commit.
- Giới hạn tần suất gửi yêu cầu đến các API endpoint.
- Cấu hình CORS để cho phép tên miền của frontend truy cập backend.