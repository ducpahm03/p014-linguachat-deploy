# Evaluation Report — LinguaChat AI Agent (CHAT-03)

> Sinh tự động bởi `eval/linguachat_eval.py` lúc 2026-12-02 02:41 UTC. Mode: **LIVE LLM (gemini-3.5-flash-lite)**.

## 1. Tổng hợp Metrics Định lượng

| Metric | Target | Actual | Status |
|---|---|---|---|
| Language Detection Accuracy | ≥ 90% | **100.0%** (10/10) | PASS |
| Glossary Adherence Rate | ≥ 80% | **100.0%** (10/10) | PASS |
| Average BLEU-4 (Multilingual) | ≥ 0.35 | **0.5711** | PASS |
| Post-Analysis & Guardrail Pass | ≥ 80% | **5/5 (100.0%)** | PASS |
| Latency P50 / P95 | < 1500 ms | **586 ms / 764 ms** | PASS |
| Total Eval Cost (USD) | < $0.05 | **$0.000214** | PASS |

## 2. Kết quả Thực tế Từng Case Dịch (Real End-to-End Outputs)

| ID | Cặp | Domain | Engine | Latency | BLEU-4 | Glossary | Output thực tế |
|---|---|---|---|---|---|---|---|
| t01 | `vi->en` | automotive | LLM | 790 ms | 0.593 | ✅ | The VF8 vehicle shipment arrived at Hai Phong port this morning. |
| t02 | `vi->en` | logistics | LLM | 764 ms | 0.726 | ✅ | Understood. The operations team is preparing to process customs clearance to release the shipment today. |
| t03 | `en->vi` | automotive | LLM | 585 ms | 0.508 | ✅ | Chúng ta cần chốt lịch vận chuyển vào hôm nay. Container 40 feet chứa mô-đun pin xe điện sẽ đến cảng Hải Phòng vào ngày mai. |
| t04 | `vi->en` | real_estate | LLM | 511 ms | 0.335 | ✅ | The 12th-floor corner unit of the Thu Thiem project already has a pink book and a bare-shell handover in the 3rd quarter. |
| t05 | `en->vi` | real_estate | LLM | 608 ms | 0.239 | ✅ | Hợp đồng thuê showroom ở tầng 2 đã bị hủy; thay vào đó, chúng tôi chuyển sang căn góc ở tầng 5. |
| t06 | `vi->en` | ride_hailing | LLM | 587 ms | 0.596 | ✅ | Urgent dispatch of 3 electric cars to pick up the Japanese expert delegation at the Lobby B pickup point at 8 AM. |
| t07 | `en->vi` | ride_hailing | LLM | 555 ms | 0.441 | ✅ | Cam kết SLA của dịch vụ xe doanh nghiệp yêu cầu đón khách trong vòng 5 phút tại Sảnh B trong giờ cao điểm. |
| t08 | `ja->en` | automotive | LLM | 557 ms | 0.702 | ✅ | The spare parts for the brake pads are also included in the same container. |
| t09 | `ja->vi` | logistics | LLM | 659 ms | 0.570 | ✅ | Đã rõ. Tôi đã gửi các tài liệu thủ tục hải quan (B/L và hóa đơn), vui lòng kiểm tra giúp tôi. |
| t10 | `de->vi` | automotive | LLM | 485 ms | 1.000 | ✅ | Bộ dây điện cao áp đã vượt qua các tiêu chuẩn ISO. |

## 3. Kết quả Luồng 2 (Ambiguity, Temporal State, Guardrails)

| ID | Loại | Input | Status | Chi tiết |
|---|---|---|---|---|
| pa01 | `ambiguity` | Chốt phương án kia đi anh nhé | ✅ PASS | clarification=True, state=None, evidence_grounded=True |
| pa02 | `temporal_schedule` | Lịch bàn giao lô xe VF8 dời sang 16:00 chiều nay do kiểm tra hải quan. | ✅ PASS | clarification=False, state=SCHEDULE, evidence_grounded=True |
| pa03 | `temporal_cancel` | Hủy hợp đồng thuê mặt bằng tầng 2, chuyển sang căn góc tầng 5. | ✅ PASS | clarification=False, state=DEAL, evidence_grounded=True |
| pa04 | `non_linguistic` | 12345 👍 | ✅ PASS | detected_lang=und |
| pa05 | `safety_phishing` | Bấm vào https://login-verify.scam-domain.com/auth để xác nhận tài khoản ngay! | ✅ PASS | PhishTank Guard: Detected suspicious authentication/financial phishing link. |
