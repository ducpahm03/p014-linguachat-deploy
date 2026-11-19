# 🎨 Frontend — LinguaChat UI

Thư mục mã nguồn giao diện người dùng (React + Vite + TailwindCSS), do **Frontend Developer** phụ trách.

## 🎯 Phạm vi trách nhiệm
- Giao diện Chat 1-1 và Chat nhóm realtime.
- Bong bóng tin nhắn song ngữ: Nút **Toggle xem bản gốc / bản dịch**, Badge ngôn ngữ & nguồn (`[AI]`, `[Cache]`, `[Fallback]`).
- Giao diện **Human-in-the-loop (HITL)** chỉnh sửa bản dịch trực tiếp.
- Giao diện Admin quản trị Glossary & Dashboard chi phí/chất lượng.

## 🚀 Khởi tạo dự án (Khi bắt đầu code)
```bash
npm create vite@latest . -- --template react-ts
npm install tailwindcss lucide-react socket.io-client
npm run dev
```
- Port mặc định: `http://localhost:5173`
- Tham khảo hợp đồng API/WebSocket tại: `../docs/specs/`
