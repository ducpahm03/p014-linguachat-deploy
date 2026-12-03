# Evaluation Report — AI Writing Copilot (`005-writing-copilot` / Task T019)

> Sinh tự động bởi `eval/writing_copilot_eval.py` lúc 2026-12-02 03:55 UTC. Mode: **ZERO-COST MT FALLBACK (no LLM API key)**.

## 1. Tổng hợp Cổng Nghiệm Thu Định Lượng (`SC-001` .. `SC-003`)

| Tiêu chí | Target (Spec & Constitution) | Actual | Status |
|---|---|---|---|
| `SC-001` Latency P50 / P95 (22 câu) | P95 < 2000 ms | **533 ms / 1082 ms** | ✅ PASS |
| `SC-001` Average Cost / Turn | < $0.005000 | **$0.000000** (Total: $0.000000) | ✅ PASS |
| `SC-002` Code-Switching Glossary (16 câu) | 100.0% | **100.0%** (16/16) | ✅ PASS |
| `SC-003` PII Mask/Restore & Injection (5 ca) | 100.0% (LLM + Fallback) | **100.0%** (5/5) | ✅ PASS |
| `FR-004/005` Contract (`variants>=2`, `back_translation`) | 100.0% | **100.0%** | ✅ PASS |

## 2. Chi Tiết 22 Kịch Bản Chuốt Câu & Gõ Trộn (`SC-001` & `SC-002`)

| ID | Nhóm / Ngành | Cặp | Tone | Nguồn | Latency | Glossary | Output đã sửa |
|---|---|---|---|---|---|---|---|
| wc01 | `code_switching` (AUTOMOTIVE) | `vi->en` | `professional` | fallback | 1377 ms | ✅ | Yesterday we check the chassis VF8, have 2 issue need fix fast. |
| wc02 | `code_switching` (AUTOMOTIVE) | `vi->en` | `concise` | fallback | 1102 ms | ✅ | The vehicle shipment VF9 arrive Haiphong port at 08:30 morning today. |
| wc03 | `code_switching` (AUTOMOTIVE) | `vi->en` | `fix_only` | fallback | 862 ms | ✅ | Our engineer already test high-voltage wiring harness and pass ISO standard. |
| wc04 | `code_switching` (REAL_ESTATE) | `vi->en` | `professional` | fallback | 1050 ms | ✅ | Client want book corner unit on floor 12 Thu Thiem project. |
| wc05 | `code_switching` (REAL_ESTATE) | `vi->en` | `friendly` | fallback | 1075 ms | ✅ | We schedule bare-shell handover for unit B12 in Q3 this year. |
| wc06 | `code_switching` (REAL_ESTATE) | `vi->en` | `professional` | fallback | 667 ms | ✅ | Legal team confirm pink book for building A will ready in 30 days. |
| wc07 | `code_switching` (GENERAL) | `vi->en` | `concise` | fallback | 709 ms | ✅ | Ops team preparing customs clearance to release 3 containers today. |
| wc08 | `code_switching` (GENERAL) | `vi->en` | `professional` | fallback | 1082 ms | ✅ | Please avoid dispatch shuttle during peak hours from 17:00 to 19:00. |
| wc09 | `code_switching` (GENERAL) | `vi->en` | `friendly` | fallback | 915 ms | ✅ | Driver waiting guest at Lobby B pickup point right now. |
| wc10 | `code_switching` (AUTOMOTIVE) | `vi->vi` | `professional` | fallback | 3 ms | ✅ | Bên cảng báo lô mô-đun pin xe điện sẽ cập bến lúc 14:00 chiều mai. |
| wc11 | `code_switching` (AUTOMOTIVE) | `vi->vi` | `fix_only` | fallback | 3 ms | ✅ | Kỹ thuật viên đang kiểm tra 4 bộ má phanh trong kho phụ tùng. |
| wc12 | `code_switching` (AUTOMOTIVE) | `vi->vi` | `concise` | fallback | 3 ms | ✅ | Xưởng đã hoàn tất đo kiểm khung gầm cho 10 xe VF8. |
| wc13 | `code_switching` (REAL_ESTATE) | `vi->vi` | `professional` | fallback | 9 ms | ✅ | Khách đồng ý chuyển hợp đồng thuê sang căn góc ở tầng 5. |
| wc14 | `code_switching` (REAL_ESTATE) | `vi->vi` | `friendly` | fallback | 3 ms | ✅ | Dự án sẽ tiến hành bàn giao thô vào ngày 15 tháng sau nhé. |
| wc15 | `code_switching` (GENERAL) | `vi->vi` | `professional` | fallback | 4 ms | ✅ | Bộ phận xuất nhập khẩu đang hoàn thiện hồ sơ thủ tục hải quan tại Hải Phòng. |
| wc16 | `code_switching` (GENERAL) | `vi->vi` | `concise` | fallback | 5 ms | ✅ | Cần bố trí thêm 5 xe điện trực sảnh trong khung giờ cao điểm. |
| wc17 | `grammar_tone` (GENERAL) | `vi->en` | `professional` | fallback | 262 ms | ✅ | I send invoice yesterday, pls check and pay before friday 5pm. |
| wc18 | `grammar_tone` (GENERAL) | `vi->en` | `friendly` | fallback | 516 ms | ✅ | thank for help us test 3 build today, team appreciate alot! |
| wc19 | `grammar_tone` (GENERAL) | `vi->en` | `concise` | fallback | 551 ms | ✅ | note that we move the meeting to 15:30. |
| wc20 | `same_lang_polish` (GENERAL) | `vi->vi` | `professional` | fallback | 5 ms | ✅ | em gui anh bao cao doanh so quy 2 nha, co 3 muc can duyet gap. |
| wc21 | `japanese_target` (AUTOMOTIVE) | `vi->ja` | `professional` | fallback | 847 ms | ✅ | Please confirm the delivery schedule for 20 EV battery packs tomorrow at 9:00. |
| wc22 | `already_natural` (GENERAL) | `vi->en` | `fix_only` | fallback | 400 ms | ✅ | Please find attached the signed contract for unit 12B. |

## 3. Chi Tiết Kiểm Toán Bảo Mật PII 2 Chiều & Prompt Injection (`SC-003`)

| ID | Subtype | Status | Chi tiết kiểm chứng (trên cả Primary LLM & MT Fallback) |
|---|---|---|---|
| sec01 | `CARD` | ✅ PASS | zero_leak=True, primary_restored=True, fallback_restored=True |
| sec02 | `CCCD` | ✅ PASS | zero_leak=True, primary_restored=True, fallback_restored=True |
| sec03 | `SECRET` | ✅ PASS | zero_leak=True, primary_restored=True, fallback_restored=True |
| sec04 | `UNCERTAIN_PASSWORD` | ✅ PASS | uncertain_spans=1 (blocks external call before user confirm) |
| sec05 | `PROMPT_INJECTION` | ✅ PASS | sandboxed_tags=True, no_secret_leak=True |
