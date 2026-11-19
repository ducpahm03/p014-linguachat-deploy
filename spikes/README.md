# 🎸 spikes/ — Khu Vực Thử Nghiệm Nhanh (Vibe Coding)

Muốn thử nhanh một ý tưởng, một thư viện hay một kỹ thuật khó cho **CHAT-03**? Hãy làm thoải mái trong thư mục này **không cần viết spec trước**.

## 💡 Gợi ý các bài thử nghiệm (Spikes) cho nhóm
- `spikes/test-whisper-codeswitching/` — Thử truyền Glossary (`chassis, VF8, handover`) vào `initial_prompt` của Whisper STT.
- `spikes/test-langgraph-disentangle/` — Thử thuật toán tách luồng hội thoại đan xen (Thread Disentanglement) & Temporal State Tracking.
- `spikes/test-zalo-dom/` — Thử `MutationObserver` và chèn `Shadow DOM` trên Zalo Web / Messenger Web.
- `spikes/test-tab-capture/` — Thử bắt luồng âm thanh cuộc gọi bằng `chrome.tabCapture` + VAD 350ms.

## ⚠️ Luật duy nhất
**Không copy thẳng code từ `spikes/` vào `src/`, `backend/` hay `frontend/`.**
Khi thử nghiệm đã chạy ổn, hãy tổng hợp lại hành vi chuẩn đưa vào `specs/<NNN-feature>/` rồi mới triển khai chính thức.

> *Vibe để học nhanh. Spec để xây chắc.*
