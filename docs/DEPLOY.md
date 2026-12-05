# Hướng dẫn Deploy LinguaChat lên Web (Vercel + Render + Neon/Supabase + Upstash)

> Kiến trúc deploy miễn phí / tiết kiệm:
> - **Frontend (`frontend/`)**: Vercel
> - **Backend (`backend/`) & Python AI (`src/`)**: Render (Docker Web Services)
> - **PostgreSQL + `pgvector`**: Neon hoặc Supabase
> - **Redis**: Upstash Redis
> - **Đăng nhập Google (`FR-001b`)**: Google Identity Services ID Token (`POST /api/v1/auth/google`)

---

## Bước 1: Tạo Database PostgreSQL (`pgvector`) trên Neon hoặc Supabase

1. Tạo project mới trên **Neon** (https://neon.tech) hoặc **Supabase** (https://supabase.com).
2. Mở SQL Editor và bật extension `pgvector` (nếu chưa bật):
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
3. Lấy connection string dạng:
   - `DATABASE_URL="postgresql://<user>:<pass>@<host>:5432/<db>?sslmode=require"`
   - *Lưu ý Prisma:* Backend có thể dùng `?sslmode=require&schema=public`. Python AI (`asyncpg`) tự bỏ query `?schema=...`.

---

## Bước 2: Tạo Redis trên Upstash

1. Tạo Redis database miễn phí trên **Upstash** (https://upstash.com).
2. Copy **Redis URL** dạng `rediss://default:<password>@<endpoint>.upstash.io:6379`.

---

## Bước 3: Tạo Google OAuth Client ID (Google Cloud Console)

1. Vào [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Bấm **Create Credentials → OAuth client ID** (nếu chưa có OAuth consent screen thì cấu hình External, thêm test users hoặc Publish app).
3. Chọn Application type: **Web application**.
4. Thêm vào **Authorized JavaScript origins**:
   - `http://localhost:5173` (để test local)
   - `https://<ten-app-cua-ban>.vercel.app` (domain Vercel sau khi deploy ở Bước 5; có thể quay lại thêm ngay khi có link Vercel).
5. Copy **Client ID** (dạng `1234567890-xxxx.apps.googleusercontent.com`).
   *(Lưu ý: Luồng ID Token không cần Client Secret.)*

---

## Bước 4: Deploy Python AI Service & NestJS Backend lên Render

Trong repo đã có sẵn [`render.yaml`](../render.yaml) và 2 `Dockerfile`. Bạn có thể dùng **Render Blueprint (New → Blueprint)** trỏ vào repo GitHub, hoặc tạo 2 Web Service (Runtime: **Docker**):

### 4.1. Service 1: `linguachat-ai-service`
- **Dockerfile Path:** `./Dockerfile` · **Docker Context:** `.`
- **Health Check Path:** `/health`
- **Environment Variables:**
  - `APP_ENV=production`
  - `DATABASE_URL` = *(từ Bước 1)*
  - `REDIS_URL` = *(từ Bước 2)*
  - `INTERNAL_API_SECRET` = *(tạo chuỗi bí mật ngẫu nhiên, dùng chung với Backend)*
  - `GEMINI_API_KEY` hoặc `OPENAI_API_KEY` = *(key LLM thật của bạn)*
  - `LLM_TIMEOUT_SECONDS=1.5`
  - `ENABLE_EXTERNAL_MT_FALLBACK=true`
  - `OCR_ENGINE=tesseract` *(dịch ảnh, `007-image-translation`; `auto` cũng được — chọn Tesseract nếu có, không thì báo `none`)*
  - `IMAGE_OCR_TIMEOUT_SECONDS=2.5` *(tùy chọn; quá hạn → 503 `OCR_UNAVAILABLE`, chat chữ vẫn chạy bình thường)*

> **Tesseract trong Docker (dịch ảnh):** `./Dockerfile` đã `apt-get install tesseract-ocr tesseract-ocr-vie tesseract-ocr-jpn`, không cần cấu hình thêm. Sau deploy, kiểm tra `GET /health` trả `"ocr_engine": "tesseract"`. Nếu thấy `"none"` thì image thiếu Tesseract hoặc `OCR_ENGINE=none`: tính năng dịch ảnh trả 503 `OCR_UNAVAILABLE` nhưng phần còn lại vẫn hoạt động. **Không** đặt `OCR_ENGINE=fixture` trên production (chỉ dùng cho test/eval).
>
> *Số đo dung lượng image và RAM khi OCR ảnh `ja` 2000px (T072) chưa có — cần đo bằng `docker image ls` / `docker stats` trên máy có Docker, đảm bảo dưới 512 MB của Render free.*
  - `CORS_ORIGINS=https://<backend-domain>.onrender.com,https://<ten-app>.vercel.app`

Sau khi deploy xong, ghi lại URL dạng `https://linguachat-ai-service.onrender.com`.

### 4.2. Service 2: `linguachat-backend`
- **Dockerfile Path:** `./backend/Dockerfile` · **Docker Context:** `./backend`
- **Health Check Path:** `/api/v1/health`
- **Environment Variables:**
  - `NODE_ENV=production`
  - `DATABASE_URL` = *(từ Bước 1)*
  - `REDIS_URL` = *(từ Bước 2)*
  - `JWT_SECRET` = *(chuỗi bí mật ngẫu nhiên ≥ 32 ký tự)*
  - `JWT_EXPIRES_IN=7d`
  - `INTERNAL_API_SECRET` = *(phải khớp 100% với `linguachat-ai-service`)*
  - `AI_SERVICE_URL=https://linguachat-ai-service.onrender.com/internal/v1`
  - `AI_CALLBACK_URL=https://linguachat-backend.onrender.com/internal/v1/ai-post-analysis`
  - `GOOGLE_CLIENT_ID=<Client ID từ Bước 3>`
  - `CORS_ORIGIN=https://<ten-app>.vercel.app,http://localhost:5173`

> **Seed dữ liệu ban đầu (Admin & Glossary mẫu):**
> Khi container Backend chạy lần đầu, `npx prisma migrate deploy` tự động tạo 18 bảng và Google Login tự tạo sẵn ngôn ngữ `vi`/`en`/`ja`. Để có thêm tài khoản Admin mẫu (`admin@linguachat.local` / `Admin@1234`) và từ vựng mẫu, chạy 1 lần từ máy local (hoặc Render Shell):
> ```bash
> cd backend
> DATABASE_URL="<Neon/Supabase URL>" npm run prisma:seed
> ```
> **Quan trọng:** Sau khi seed lên production, hãy đăng nhập Admin đổi mật khẩu hoặc tạo tài khoản Admin riêng!

---

## Bước 5: Deploy Frontend lên Vercel

1. Vào [Vercel](https://vercel.com) → **Add New Project** → chọn repo GitHub.
2. Cấu hình Build:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - Repo đã có [`frontend/vercel.json`](../frontend/vercel.json) xử lý SPA routing.
3. Thêm **Environment Variables** trên Vercel:
   - `VITE_API_BASE_URL=https://linguachat-backend.onrender.com/api/v1`
   - `VITE_WS_URL=https://linguachat-backend.onrender.com`
   - `VITE_GOOGLE_CLIENT_ID=<Client ID từ Bước 3>`
4. Bấm **Deploy** → lấy domain `https://<ten-app>.vercel.app`.
5. Quay lại **Bước 3** (Google Cloud Console) & **Bước 4** (`CORS_ORIGIN` trên Render Backend) để cập nhật đúng domain Vercel vừa cấp rồi redeploy Backend nếu cần.

---

## Bước 6: Kiểm tra nhanh sau khi Deploy

1. Truy cập `https://<backend-domain>.onrender.com/api/v1/health` → `{ "status": "ok" }`.
2. Truy cập `https://<ai-domain>.onrender.com/health` → `{ "status": "ok" }`.
3. Mở `https://<ten-app>.vercel.app` trên 2 trình duyệt (hoặc 1 tab thường + 1 tab ẩn danh):
   - Bấm **Tiếp tục với Google** → đăng nhập bằng 2 tài khoản Google khác nhau.
   - Lần đầu đăng nhập, chọn ngôn ngữ (`Tiếng Việt` cho máy 1, `English` cho máy 2).
   - Tạo phòng `DIRECT` hoặc `GROUP` bằng danh bạ thành viên → nhắn tin qua lại kiểm tra dịch realtime.

> *Lưu ý Render Free Tier:* Service free sẽ tự sleep sau ~15 phút không có request; request đầu tiên có thể mất ~30–50 giây để wake up.
