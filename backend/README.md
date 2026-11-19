# ⚙️ Backend — LinguaChat Gateway (NestJS)

Thư mục mã nguồn Backend chính (NestJS + TypeScript + PostgreSQL + Redis), do **Backend Developer** phụ trách.

## 🎯 Phạm vi trách nhiệm
- **Auth & Users:** Đăng ký, đăng nhập (JWT), phân quyền `User` / `Admin`, lưu `lang_pref`.
- **WebSocket Gateway:** Quản lý phòng chat realtime, điều phối dịch tin nhắn theo ngôn ngữ người nhận.
- **Redis Cache:** Kiểm tra và lưu cache các câu tin nhắn lặp lại.
- **Database & Glossary:** Lưu trữ lịch sử chat, bản dịch và CRUD từ điển thuật ngữ chuyên ngành.
- **Tích hợp AI:** Gọi HTTP sang Python AI Service (`src/`, port `8000`) khi cache miss.

## 🚀 Khởi tạo dự án (Khi bắt đầu code)
```bash
npx @nestjs/cli new . --package-manager npm
npm run start:dev
```
- Port mặc định: `http://localhost:3000`
- Tham khảo hợp đồng API/WebSocket/AI tại: `../docs/specs/`
