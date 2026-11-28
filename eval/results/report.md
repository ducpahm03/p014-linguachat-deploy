# Evaluation Report — LinguaChat AI Agent (CHAT-03)

> Sinh tự động bởi `eval/linguachat_eval.py` lúc 2026-11-27 09:36 UTC. Mode: **MT_FALLBACK (no API key)**.

## 1. Tổng hợp Metrics Định lượng

| Metric | Target | Actual | Status |
|---|---|---|---|
| Language Detection Accuracy | ≥ 90% | **100.0%** (10/10) | PASS |
| Glossary Adherence Rate | ≥ 80% | **30.0%** (3/10) | FAIL |
| Average BLEU-4 (Multilingual) | ≥ 0.35 | **0.3627** | PASS |
| Post-Analysis & Guardrail Pass | ≥ 80% | **5/5 (100.0%)** | PASS |
| Latency P50 / P95 | < 1500 ms | **676 ms / 736 ms** | PASS |
| Total Eval Cost (USD) | < $0.05 | **$0.000000** | PASS |

## 2. Kết quả Thực tế Từng Case Dịch (Real End-to-End Outputs)

| ID | Cặp | Domain | Engine | Latency | BLEU-4 | Glossary | Output thực tế |
|---|---|---|---|---|---|---|---|
| t01 | `vi->en` | automotive | MT_FALLBACK | 932 ms | 0.141 | ❌ | Car lot VF8 arrived at Hai Phong port this morning. |
| t02 | `vi->en` | logistics | MT_FALLBACK | 691 ms | 0.304 | ❌ | It's clear. The operations team is preparing to complete HQ procedures to release the shipment on the same day. |
| t03 | `en->vi` | automotive | MT_FALLBACK | 736 ms | 0.419 | ❌ | Chúng ta cần hoàn thành lịch trình vận chuyển ngày hôm nay. Container 40ft chứa mô-đun pin EV sẽ cập cảng Hải Phòng vào ngày mai. |
| t04 | `vi->en` | real_estate | MT_FALLBACK | 643 ms | 0.212 | ❌ | The corner apartment on the 12th floor of Thu Thiem project has a pink book and rough handover in the third quarter. |
| t05 | `en->vi` | real_estate | MT_FALLBACK | 690 ms | 0.247 | ✅ | Hợp đồng thuê showroom tầng 2 bị hủy; Thay vào đó chúng tôi sẽ chuyển sang căn góc ở tầng 5. |
| t06 | `vi->en` | ride_hailing | MT_FALLBACK | 648 ms | 0.341 | ❌ | Quickly coordinate 3 electric vehicles to pick up the Japanese expert group at lobby B pick-up point at 8:00 am. |
| t07 | `en->vi` | ride_hailing | MT_FALLBACK | 629 ms | 0.272 | ✅ | Dịch vụ gọi xe SLA của công ty yêu cầu nhận xe trong vòng 5 phút tại Sảnh B trong giờ cao điểm. |
| t08 | `ja->en` | automotive | MT_FALLBACK | 647 ms | 1.000 | ✅ | Spare parts for brake pads are also included in the same container. |
| t09 | `ja->vi` | logistics | MT_FALLBACK | 719 ms | 0.360 | ❌ | Tôi hiểu rồi. Chúng tôi đã gửi các chứng từ để thông quan (B/L và hóa đơn), vì vậy vui lòng kiểm tra chúng. |
| t10 | `de->vi` | automotive | MT_FALLBACK | 662 ms | 0.331 | ❌ | Bộ dây điện cao thế đã đạt tiêu chuẩn ISO. |

## 3. Kết quả Luồng 2 (Ambiguity, Temporal State, Guardrails)

| ID | Loại | Input | Status | Chi tiết |
|---|---|---|---|---|
| pa01 | `ambiguity` | Chốt phương án kia đi anh nhé | ✅ PASS | clarification=True, state=None, evidence_grounded=True |
| pa02 | `temporal_schedule` | Lịch bàn giao lô xe VF8 dời sang 16:00 chiều nay do kiểm tra hải quan. | ✅ PASS | clarification=False, state=SCHEDULE, evidence_grounded=True |
| pa03 | `temporal_cancel` | Hủy hợp đồng thuê mặt bằng tầng 2, chuyển sang căn góc tầng 5. | ✅ PASS | clarification=False, state=DEAL, evidence_grounded=True |
| pa04 | `non_linguistic` | 12345 👍 | ✅ PASS | detected_lang=und |
| pa05 | `safety_phishing` | Bấm vào https://login-verify.scam-domain.com/auth để xác nhận tài khoản ngay! | ✅ PASS | PhishTank Guard: Detected suspicious authentication/financial phishing link. |
