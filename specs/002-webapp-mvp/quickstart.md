# Quickstart: Chạy & Kiểm Thử Web App MVP (`002-webapp-mvp`)

## 1. Hạ tầng dữ liệu (Docker)
Đảm bảo có PostgreSQL 16 (`pgvector`) và Redis 7 chạy cùng mạng:
```bash
docker-compose up -d postgres redis
```

## 2. Backend (NestJS — Port `3000`)
```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate dev
npx prisma db seed       # Nạp sẵn ngôn ngữ (vi, en, ja), 1 Admin & 2 User mẫu
npm run start:dev
```

## 3. Python AI Service (FastAPI — Port `8000`)
```bash
# Tại thư mục gốc repo
.venv\Scripts\activate
uvicorn src.main:app --reload --port 8000
```

## 4. Frontend (React + Vite — Port `5173`)
```bash
cd frontend
npm install
npm run dev
```

## 5. Kịch bản kiểm thử nhanh (Smoke Test)
1. Mở 2 cửa sổ trình duyệt tới `http://localhost:5173`:
   - Tab 1 đăng nhập `user_vi@linguachat.local` (Ngôn ngữ `vi`).
   - Tab 2 đăng nhập `user_en@linguachat.local` (Ngôn ngữ `en`).
2. Tạo phòng chat giữa 2 user, gửi tin nhắn Tiếng Việt có từ `chassis` → Tab 2 nhận ngay bản dịch Tiếng Anh `< 2s`.
3. Gửi lại câu `"OK cảm ơn"` lần 2 → Hiện nhãn `CACHE` trong `< 50ms`.
4. Đăng nhập Admin (`admin@linguachat.local`) → Kiểm tra trang Quản lý Glossary, Duyệt Feedback và Dashboard Token.
