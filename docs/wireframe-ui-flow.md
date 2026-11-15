# 🎨 Wireframe / UI Flow — CHAT-03: LinguaChat

> Tài liệu mô tả luồng người dùng và wireframe các màn hình chính.

---

## 1. Tổng quan luồng ứng dụng

```mermaid
flowchart TD
    A["🚀 Landing Page"] --> B{"Đã đăng nhập?"}
    B -->|Chưa| C["📝 Register / Login"]
    B -->|Rồi| D["💬 Chat List"]
    C --> D
    D --> E["💬 Chat Room"]
    D --> F["👥 Tạo Chat/Nhóm mới"]
    F --> E
    E --> G["🔄 Realtime Translation"]
    E --> H["🎤 Voice Message"]
    H --> G
    E --> I["📋 Thread View"]
    D --> J{"Role = Admin?"}
    J -->|Có| K["⚙️ Admin Panel"]
    K --> L["📖 Glossary Manager"]
    K --> M["📊 Metrics Dashboard"]
    K --> N["👤 User Management"]
```

## 2. Luồng Authentication

```mermaid
flowchart LR
    A["Login Page"] --> B{"Phương thức"}
    B -->|Email| C["Nhập email + password"]
    B -->|OAuth| D["Google OAuth"]
    C --> E{"Hợp lệ?"}
    D --> E
    E -->|Có| F["→ Chat List"]
    E -->|Không| G["Hiển thị lỗi"]
    G --> A

    H["Register Page"] --> I["Nhập name, email, password"]
    I --> J["Chọn ngôn ngữ ưa thích"]
    J --> K["Xác nhận email"]
    K --> F
```

## 3. Luồng Chat & Translation (core)

```mermaid
sequenceDiagram
    participant U1 as User A (VI)
    participant FE as Frontend
    participant WS as WebSocket
    participant BE as Backend
    participant TP as Translation Pipeline
    participant Cache as Redis Cache
    participant U2 as User B (EN)

    U1->>FE: Gõ tin nhắn (tiếng Việt)
    FE->>WS: Send message
    WS->>BE: Nhận message
    BE->>BE: Lưu message gốc (DB)
    BE->>TP: Translate request
    TP->>TP: Detect language → "vi"
    TP->>Cache: Check cache?
    alt Cache hit
        Cache-->>TP: Trả bản dịch
    else Cache miss
        TP->>TP: LLM translate (vi→en)
        TP->>TP: Glossary align
        TP->>Cache: Lưu cache
    end
    TP-->>BE: Bản dịch EN
    BE->>WS: Broadcast to room
    WS->>FE: Deliver to User B
    FE->>U2: Hiển thị bản dịch EN
    Note over U2: Click toggle → xem bản gốc VI
```

## 4. Luồng Glossary Management

```mermaid
flowchart TD
    A["Admin Panel"] --> B["📖 Glossary Manager"]
    B --> C["Danh sách terms"]
    C --> D["🔍 Search / Filter by domain"]
    C --> E["➕ Thêm term mới"]
    C --> F["✏️ Sửa term"]
    C --> G["🗑️ Xóa term"]
    E --> H["Nhập: source_term, target_term, domain"]
    H --> I["Lưu → pgvector"]
    I --> C
    F --> J["Sửa → cập nhật vector embedding"]
    J --> C
```

## 5. Mô tả chi tiết từng màn hình

---

### 5.1 Login / Register

```
┌─────────────────────────────────┐
│         🌐 LinguaChat           │
│                                 │
│   ┌───────────────────────┐     │
│   │ Email                 │     │
│   └───────────────────────┘     │
│   ┌───────────────────────┐     │
│   │ Password              │     │
│   └───────────────────────┘     │
│                                 │
│   [ 🔵 Đăng nhập           ]    │
│   [ 🔴 Đăng nhập với Google ]   │
│                                 │
│   Chưa có tài khoản? Đăng ký   │
└─────────────────────────────────┘
```

**Các yếu tố:**
- Input fields: Email, Password
- Button: Đăng nhập (primary), Google OAuth (secondary)
- Link: Chuyển sang Register
- Register thêm: Name, chọn ngôn ngữ ưa thích (dropdown)

---

### 5.2 Chat List (trang chính sau login)

```
┌──────────────────────────────────────────┐
│ 🌐 LinguaChat          [🔍] [➕] [⚙️]  │
├──────────────────────────────────────────┤
│                                          │
│ ┌──────────────────────────────────────┐ │
│ │ 🟢 Nguyễn Văn A                     │ │
│ │ "Deadline giao hàng là ngày nào?" → │ │
│ │ "What's the delivery deadline?"      │ │
│ │                          14:23  ✓✓  │ │
│ └──────────────────────────────────────┘ │
│                                          │
│ ┌──────────────────────────────────────┐ │
│ │ 👥 Project Alpha (5)                │ │
│ │ John: "Meeting moved to 3pm"    →   │ │
│ │ "Cuộc họp dời sang 3h chiều"        │ │
│ │                          14:10      │ │
│ └──────────────────────────────────────┘ │
│                                          │
│ ┌──────────────────────────────────────┐ │
│ │ 👥 Logistics Team (12)              │ │
│ │ Tanaka: "出荷は明日です"          →  │ │
│ │ "Xuất hàng là ngày mai"             │ │
│ │                          13:45      │ │
│ └──────────────────────────────────────┘ │
│                                          │
└──────────────────────────────────────────┘
```

**Các yếu tố:**
- Header: logo, search, tạo chat mới, settings
- Mỗi item: avatar/icon nhóm, tên, tin nhắn cuối (gốc → dịch), thời gian
- Badge cho tin chưa đọc
- FAB hoặc icon [➕] để tạo chat/nhóm mới

---

### 5.3 Chat Room (màn hình quan trọng nhất)

```
┌──────────────────────────────────────────┐
│ ← 👥 Project Alpha (5)    [📋] [⚙️]    │
├──────────────────────────────────────────┤
│                                          │
│   ┌────────────────────────────────┐     │
│   │ John (EN)            14:01    │     │
│   │ "We need to finalize the       │     │
│   │  shipping schedule today"      │     │
│   │ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─   │     │
│   │ 🔄 "Hôm nay cần chốt lịch    │     │
│   │     giao hàng"                 │     │
│   │          [Toggle: Gốc ↔ Dịch] │     │
│   └────────────────────────────────┘     │
│                                          │
│              ┌─────────────────────────┐ │
│              │ Bạn (VI)        14:02  │ │
│              │ "Ok, tôi sẽ gửi bảng   │ │
│              │  giá trước 5h chiều"    │ │
│              │ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─   │ │
│              │ 🔄 "OK, I'll send the  │ │
│              │ price list before 5pm"  │ │
│              │    [Toggle: Gốc ↔ Dịch]│ │
│              └─────────────────────────┘ │
│                                          │
│   ┌────────────────────────────────┐     │
│   │ Tanaka (JA)          14:03    │     │
│   │ "了解しました。確認します"      │     │
│   │ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─   │     │
│   │ 🔄 "Đã hiểu. Tôi sẽ xác nhận"│     │
│   │          [Toggle: Gốc ↔ Dịch] │     │
│   │          [✏️ Sửa bản dịch]    │     │
│   └────────────────────────────────┘     │
│                                          │
├──────────────────────────────────────────┤
│ [🎤] [📎] │ Nhập tin nhắn...    │ [📤] │
└──────────────────────────────────────────┘
```

**Các yếu tố:**
- Header: back, tên nhóm, số thành viên, thread view, settings
- Mỗi bubble: tên sender, ngôn ngữ gốc, thời gian
- Bên dưới mỗi bubble: bản dịch (separator line), toggle button
- Human edit: icon ✏️ để sửa bản dịch
- Input bar: mic (voice), attachment, text input, send
- Bản dịch auto hiển thị nếu ngôn ngữ gốc ≠ ngôn ngữ ưa thích

---

### 5.4 Admin — Glossary Manager

```
┌──────────────────────────────────────────┐
│ ← ⚙️ Admin Panel > 📖 Glossary         │
├──────────────────────────────────────────┤
│ [🔍 Tìm thuật ngữ...] [Domain ▼] [➕]  │
├──────────────────────────────────────────┤
│                                          │
│ │ Source (VI)  │ Target (EN)  │ Domain  │ │
│ ├──────────────┼──────────────┼─────────┤ │
│ │ bảng giá     │ price list   │ sales   │ │
│ │ xuất hàng    │ shipping     │ logist. │ │
│ │ chốt đơn     │ confirm order│ sales   │ │
│ │ giao hàng    │ delivery     │ logist. │ │
│ │ báo giá      │ quotation    │ sales   │ │
│ │              │              │         │ │
│ └──────────────┴──────────────┴─────────┘ │
│                                          │
│             [< 1  2  3 >]               │
└──────────────────────────────────────────┘
```

---

### 5.5 Admin — Metrics Dashboard

```
┌──────────────────────────────────────────┐
│ ← ⚙️ Admin Panel > 📊 Metrics          │
├──────────────────────────────────────────┤
│                                          │
│  ┌─────────┐ ┌─────────┐ ┌──────────┐  │
│  │ BLEU    │ │ Latency │ │ Cost     │  │
│  │  0.72   │ │  1.2s   │ │ $12.40   │  │
│  │  ↑ 3%   │ │  ↓ 15%  │ │ today    │  │
│  └─────────┘ └─────────┘ └──────────┘  │
│                                          │
│  ┌──────────────────────────────────┐    │
│  │ 📈 Translation Volume (7 days)  │    │
│  │ ▃▅▇▆▅▇█                        │    │
│  └──────────────────────────────────┘    │
│                                          │
│  ┌──────────────────────────────────┐    │
│  │ 🥧 API Source Distribution      │    │
│  │ GPT-4o: 65% │ Cache: 25%        │    │
│  │ NLLB: 8%    │ Human: 2%         │    │
│  └──────────────────────────────────┘    │
│                                          │
│  ⚠️ Cost alert: >$50/day → notify admin │
└──────────────────────────────────────────┘
```

---

## 6. Responsive Design Notes

| Breakpoint | Layout |
|---|---|
| Desktop (≥1024px) | Sidebar chat list + main chat room side-by-side |
| Tablet (768–1023px) | Chat list → click → full-screen chat room |
| Mobile (<768px) | Full-screen chat list → full-screen chat room, bottom nav |

## 7. UI Component Mapping

| Component | Thư viện gợi ý |
|---|---|
| Chat bubble | Custom component (gốc + dịch) |
| Toggle button | Radix Toggle / custom |
| WebSocket indicator | Custom status dot |
| Voice recorder | MediaRecorder API + custom UI |
| Glossary table | TanStack Table |
| Charts (metrics) | Recharts / Chart.js |
| Auth forms | React Hook Form + Zod |
| Toast notifications | Sonner |
