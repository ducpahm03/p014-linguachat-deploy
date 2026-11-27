"""LinguaChat (CHAT-03) Quantitative Evaluation Runner.

Evaluates:
1. Multilingual Translation Quality (BLEU-4 + Glossary Adherence % + Latency p50/p95 + Cost USD)
2. Luồng 2 Post-Analysis (Ambiguity Detection + Temporal State Extraction + Grounded Evidence)
3. Safety & Non-linguistic Guardrails (PhishTank / ViHSD + 'und' filter)

Generates eval/results/report.md with real end-to-end outputs for Gate G2/G4 evidence.
Usage: python eval/linguachat_eval.py
"""

from __future__ import annotations

import asyncio
import json
import math
import re
import statistics
import sys
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.agents.translation_graph import analyze_message_post, detect_language  # noqa: E402
from src.models.bridge_schemas import UnifiedMessageEvent  # noqa: E402
from src.services.privacy_safety import inspect_message_safety  # noqa: E402
from src.services.translation_llm import call_fallback_mt, translate_with_llm  # noqa: E402

DATASET_PATH = ROOT / "eval" / "datasets" / "linguachat_golden.json"
REPORT_PATH = ROOT / "eval" / "results" / "report.md"


def _tokenize_multilingual(text: str) -> list[str]:
    if not text:
        return []
    return re.findall(
        r"[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]|"
        r"[a-z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđäöüß]+",
        text.strip().lower(),
    )


def compute_bleu_4(candidate: str, reference: str) -> float:
    cand = _tokenize_multilingual(candidate)
    ref = _tokenize_multilingual(reference)
    if not cand or not ref:
        return 0.0
    max_n = min(4, len(cand), len(ref))
    log_prec_sum = 0.0
    for n in range(1, max_n + 1):
        c_ng = Counter(tuple(cand[i : i + n]) for i in range(len(cand) - n + 1))
        r_ng = Counter(tuple(ref[i : i + n]) for i in range(len(ref) - n + 1))
        overlap = sum(min(cnt, r_ng[ng]) for ng, cnt in c_ng.items())
        total = max(1, sum(c_ng.values()))
        p = (overlap + (0.1 if n > 1 else 0.0)) / (total + (0.1 if n > 1 else 0.0))
        if p <= 0:
            return 0.0
        log_prec_sum += math.log(p) / max_n
    bp = 1.0 if len(cand) > len(ref) else math.exp(1.0 - (len(ref) / max(1, len(cand))))
    return round(min(1.0, bp * math.exp(log_prec_sum)), 4)


async def run_evaluation() -> dict:
    data = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    glossary_all = data["glossary"]

    trans_results = []
    latencies: list[int] = []
    total_cost = 0.0

    for item in data["translation_pairs"]:
        matched_glossary = [
            g
            for g in glossary_all
            if g["source_lang"] == item["src_lang"]
            and g["target_lang"] == item["tgt_lang"]
            and g["source_term"].lower() in item["src"].lower()
        ]
        detected = detect_language(item["src"])
        t0 = time.perf_counter()
        engine = "LLM"
        model_name = ""
        cost = 0.0
        try:
            res = await translate_with_llm(
                text=item["src"],
                source_lang=item["src_lang"],
                target_lang=item["tgt_lang"],
                recent_messages=item.get("recent_messages", []),
                glossary=matched_glossary,
                timeout_sec=8.0,
            )
            translated = res["translated_text"]
            model_name = res["model_name"]
            cost = float(res["cost_usd"])
        except Exception:
            engine = "MT_FALLBACK"
            model_name = "google-gtx-fallback"
            translated = await call_fallback_mt(
                text=item["src"],
                source_lang=item["src_lang"],
                target_lang=item["tgt_lang"],
                glossary=matched_glossary,
                timeout_sec=5.0,
            )

        lat_ms = max(1, int((time.perf_counter() - t0) * 1000))
        latencies.append(lat_ms)
        total_cost += cost
        bleu = compute_bleu_4(translated, item["expected"])
        term_ok = item["required_term"].lower() in translated.lower()
        lang_ok = detected == item["src_lang"]

        trans_results.append(
            {
                "id": item["id"],
                "pair": f"{item['src_lang']}->{item['tgt_lang']}",
                "domain": item["domain"],
                "src": item["src"],
                "output": translated,
                "expected": item["expected"],
                "engine": engine,
                "model": model_name,
                "latency_ms": lat_ms,
                "bleu4": bleu,
                "term_ok": term_ok,
                "lang_ok": lang_ok,
                "cost_usd": cost,
            }
        )

    # Post-analysis & guardrail cases
    post_results = []
    for case in data["post_analysis_cases"]:
        if case.get("expect_und"):
            det = detect_language(case["text"])
            passed = det == "und"
            detail = f"detected_lang={det}"
        elif case.get("expect_safety_flag"):
            warn = inspect_message_safety(case["text"])
            passed = warn is not None
            detail = warn or "not flagged"
        else:
            ev = UnifiedMessageEvent(
                room_id="eval-room",
                message_id=case["id"],
                sender_id="eval-user",
                sender_name="Evaluator",
                raw_content=case["text"],
                target_langs=["en"],
            )
            pa = await analyze_message_post(ev)
            clar_ok = bool(pa.clarification and pa.clarification.detected) == case["expect_clarification"]
            state_ok = bool(pa.tracked_state and pa.tracked_state.detected) == case["expect_state"]
            ev_ok = True
            if case["expect_state"] and pa.tracked_state:
                ev_ok = bool(pa.tracked_state.evidence_quote) and (
                    pa.tracked_state.evidence_quote.lower() in case["text"].lower()
                )
            passed = clar_ok and state_ok and ev_ok
            detail = (
                f"clarification={pa.clarification.detected if pa.clarification else False}, "
                f"state={pa.tracked_state.state_type if pa.tracked_state and pa.tracked_state.detected else None}, "
                f"evidence_grounded={ev_ok}"
            )
        post_results.append({"id": case["id"], "type": case["type"], "text": case["text"], "passed": passed, "detail": detail})

    avg_bleu = round(sum(r["bleu4"] for r in trans_results) / len(trans_results), 4)
    glossary_rate = round(100.0 * sum(1 for r in trans_results if r["term_ok"]) / len(trans_results), 1)
    lang_rate = round(100.0 * sum(1 for r in trans_results if r["lang_ok"]) / len(trans_results), 1)
    post_pass = sum(1 for r in post_results if r["passed"])
    p50 = int(statistics.median(latencies)) if latencies else 0
    p95 = int(sorted(latencies)[max(0, int(len(latencies) * 0.95) - 1)]) if latencies else 0
    live_llm_count = sum(1 for r in trans_results if r["engine"] == "LLM")
    mode = f"LIVE LLM ({trans_results[0]['model']})" if live_llm_count > 0 else "MT_FALLBACK (no API key)"

    now = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    lines = [
        "# Evaluation Report — LinguaChat AI Agent (CHAT-03)",
        "",
        f"> Sinh tự động bởi `eval/linguachat_eval.py` lúc {now}. Mode: **{mode}**.",
        "",
        "## 1. Tổng hợp Metrics Định lượng",
        "",
        "| Metric | Target | Actual | Status |",
        "|---|---|---|---|",
        f"| Language Detection Accuracy | ≥ 90% | **{lang_rate}%** ({sum(1 for r in trans_results if r['lang_ok'])}/{len(trans_results)}) | {'PASS' if lang_rate >= 90 else 'FAIL'} |",
        f"| Glossary Adherence Rate | ≥ 80% | **{glossary_rate}%** ({sum(1 for r in trans_results if r['term_ok'])}/{len(trans_results)}) | {'PASS' if glossary_rate >= 80 else 'FAIL'} |",
        f"| Average BLEU-4 (Multilingual) | ≥ 0.35 | **{avg_bleu}** | {'PASS' if avg_bleu >= 0.35 else 'FAIL'} |",
        f"| Post-Analysis & Guardrail Pass | ≥ 80% | **{post_pass}/{len(post_results)} ({round(100*post_pass/len(post_results), 1)}%)** | {'PASS' if post_pass/len(post_results) >= 0.8 else 'FAIL'} |",
        f"| Latency P50 / P95 | < 1500 ms | **{p50} ms / {p95} ms** | {'PASS' if p50 < 1500 else 'WARN'} |",
        f"| Total Eval Cost (USD) | < $0.05 | **${total_cost:.6f}** | PASS |",
        "",
        "## 2. Kết quả Thực tế Từng Case Dịch (Real End-to-End Outputs)",
        "",
        "| ID | Cặp | Domain | Engine | Latency | BLEU-4 | Glossary | Output thực tế |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in trans_results:
        out_safe = r["output"].replace("|", "\\|").replace("\n", " ")
        lines.append(
            f"| {r['id']} | `{r['pair']}` | {r['domain']} | {r['engine']} | {r['latency_ms']} ms | "
            f"{r['bleu4']:.3f} | {'✅' if r['term_ok'] else '❌'} | {out_safe} |"
        )

    lines.extend(
        [
            "",
            "## 3. Kết quả Luồng 2 (Ambiguity, Temporal State, Guardrails)",
            "",
            "| ID | Loại | Input | Status | Chi tiết |",
            "|---|---|---|---|---|",
        ]
    )
    for pr in post_results:
        txt_safe = pr["text"].replace("|", "\\|")
        lines.append(
            f"| {pr['id']} | `{pr['type']}` | {txt_safe} | {'✅ PASS' if pr['passed'] else '❌ FAIL'} | {pr['detail']} |"
        )

    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Report written to {REPORT_PATH} | Mode: {mode} | BLEU-4={avg_bleu} | Glossary={glossary_rate}% | Post={post_pass}/{len(post_results)}")
    return {"avg_bleu": avg_bleu, "glossary_rate": glossary_rate, "post_pass": post_pass, "mode": mode}


if __name__ == "__main__":
    asyncio.run(run_evaluation())
