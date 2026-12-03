"""AI Writing Copilot (005-writing-copilot) Quantitative Benchmark & Evaluation Runner (Task T019).

Evaluates all Mandatory Success Criteria:
- SC-001: Latency P95 < 2.0s & Average Cost < $0.005 / turn across >= 20 benchmark cases
- SC-002: 100% ACTIVE Glossary Adherence across >= 15 code-switching cases (vi->en >= 8, en->vi >= 7; 3 domains >= 5 each)
- SC-003: 100% Reversible PII Masking/Unmasking (CARD, CCCD, SECRET/OTP, Uncertain Password Gate) & Prompt Injection isolation
          verified across BOTH Primary LLM and External MT Fallback paths with outbound payload spy.

Usage:
  python eval/writing_copilot_eval.py           # Live LLM (from .env) + Fallback verification -> writes eval/results/writing-copilot-report.md
  python eval/writing_copilot_eval.py --mock    # Deterministic $0 offline benchmark mode
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import statistics
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

os.environ.setdefault("LANGCHAIN_TRACING_V2", "false")
os.environ.setdefault("LANGSMITH_TRACING", "false")

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

from src.agents.writing_harness import build_writing_harness_graph  # noqa: E402
from src.config import get_settings  # noqa: E402
from src.models.bridge_schemas import InternalWritingAssistRequest, WritingOptions  # noqa: E402
from src.services.privacy_safety import detect_uncertain_password_spans  # noqa: E402
from src.services.translation_llm import (  # noqa: E402
    build_writing_assist_prompt,
    call_fallback_mt,
    call_writing_assist_llm,
)

DATASET_PATH = ROOT / "eval" / "datasets" / "writing_copilot_golden.json"
REPORT_PATH = ROOT / "eval" / "results" / "writing-copilot-report.md"


def _make_mock_llm():
    """Deterministic zero-cost LLM simulator for CI unit benchmarks."""

    async def _mock_llm(
        *,
        masked_text: str,
        target_lang: str,
        native_lang: str = "vi",
        tone: str = "fix_only",
        recent_messages: list[str] | None = None,
        glossary: list[dict[str, str]] | None = None,
        repair_errors: list[str] | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        corrected = masked_text
        edits = []
        for g in glossary or []:
            src = g["source_term"]
            tgt = g["target_term"]
            if re.search(re.escape(src), corrected, flags=re.IGNORECASE):
                corrected = re.sub(re.escape(src), tgt, corrected, flags=re.IGNORECASE)
                edits.append({"from": src, "to": tgt, "type": "glossary", "reason": f"Áp dụng thuật ngữ Glossary '{tgt}'"})

        if not corrected.endswith((".", "!", "?", "。")):
            corrected = corrected + "."
        same_lang = target_lang.lower() == native_lang.lower()
        return (
            {
                "corrected_text": corrected,
                "back_translation": None if same_lang else f"[{native_lang}] {corrected}",
                "variants": {
                    "natural": f"{corrected}",
                    "concise": f"{corrected}",
                },
                "edits": edits or [{"from": masked_text, "to": corrected, "type": "grammar", "reason": "Chuẩn hóa ngữ pháp và dấu câu"}],
                "is_already_natural": False,
            },
            {
                "provider": "mock",
                "model": "mock-deterministic",
                "input_tokens": 120,
                "output_tokens": 45,
                "cost_usd": 0.000023,
            },
        )

    return _mock_llm


def _make_mock_fallback():
    async def _mock_fb(text: str, source_lang: str, target_lang: str, glossary=None, **_kwargs) -> str:
        out = text
        for g in glossary or []:
            out = re.sub(re.escape(g["source_term"]), g["target_term"], out, flags=re.IGNORECASE)
        return f"[{target_lang.upper()}-FB] {out}"

    return _mock_fb


async def run_writing_copilot_eval(*, use_mock: bool = False, write_report: bool = True) -> dict[str, Any]:
    if not use_mock:
        load_dotenv(ROOT / ".env", override=False)
        os.environ["LANGCHAIN_TRACING_V2"] = "false"
        os.environ["LANGSMITH_TRACING"] = "false"
        get_settings.cache_clear()

    data = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    glossary_all: list[dict[str, str]] = data["glossary"]
    cases: list[dict[str, Any]] = data["cases"]
    sec_cases: list[dict[str, Any]] = data["pii_and_security_cases"]

    async def local_glossary_fn(*, text: str, source_lang: str, target_lang: str) -> list[dict[str, str]]:
        lower = text.lower()
        return [
            g
            for g in glossary_all
            if g["target_lang"].lower() == target_lang.lower() and g["source_term"].lower() in lower
        ]

    llm_fn = _make_mock_llm() if use_mock else call_writing_assist_llm
    fb_fn = _make_mock_fallback() if use_mock else call_fallback_mt
    graph = build_writing_harness_graph(llm_fn=llm_fn, fallback_fn=fb_fn, glossary_fn=local_glossary_fn)

    case_results: list[dict[str, Any]] = []
    latencies: list[int] = []
    costs: list[float] = []

    for c in cases:
        req = InternalWritingAssistRequest(
            room_id="eval-wc",
            message_id=c["id"],
            sender_id="eval-user",
            sender_name="Evaluator",
            raw_content=c["draft"],
            target_langs=[c["target_lang"]],
            recent_messages=c.get("recent_messages", []),
            writing_options=WritingOptions(
                native_lang=c["native_lang"],
                tone=c["tone"],
                domain=c.get("domain"),
            ),
        )
        t0 = time.perf_counter()
        state = await graph.ainvoke({"request": req, "start_time": t0})
        lat_ms = max(1, int((time.perf_counter() - t0) * 1000))
        if not use_mock:
            await asyncio.sleep(0.12)
        resp = state["response"]
        wa = resp.writing_assist
        cost = float(resp.translations[0].usage.cost_usd) if resp.translations and resp.translations[0].usage else 0.0

        latencies.append(lat_ms)
        costs.append(cost)

        req_term = c.get("required_term")
        term_ok = True if not req_term else (req_term.lower() in wa.corrected_text.lower())
        same_lang = c["native_lang"].lower() == c["target_lang"].lower()
        bt_ok = (wa.back_translation is None) if same_lang else bool(wa.back_translation)
        variants_ok = len(wa.variants) >= 2

        case_results.append(
            {
                "id": c["id"],
                "category": c["category"],
                "domain": c.get("domain", "GENERAL"),
                "pair": f"{c['native_lang']}->{c['target_lang']}",
                "tone": c["tone"],
                "source": wa.source,
                "repaired": wa.repaired,
                "model": resp.translations[0].model_name or wa.source,
                "latency_ms": lat_ms,
                "cost_usd": cost,
                "term_ok": term_ok,
                "contract_ok": bt_ok and variants_ok,
                "corrected_text": wa.corrected_text,
            }
        )

    # SC-003 Security & PII Verification across BOTH Primary & Fallback paths
    sec_results: list[dict[str, Any]] = []
    for sc in sec_cases:
        subtype = sc["subtype"]
        if subtype == "UNCERTAIN_PASSWORD":
            spans = detect_uncertain_password_spans(sc["draft"])
            passed = bool(spans) is bool(sc.get("expect_uncertain_prompt", True))
            sec_results.append(
                {
                    "id": sc["id"],
                    "subtype": subtype,
                    "passed": passed,
                    "detail": f"uncertain_spans={len(spans)} (blocks external call before user confirm)",
                }
            )
            continue

        outbound_seen: list[str] = []

        async def spy_llm(**kwargs):
            outbound_seen.append(kwargs["masked_text"])
            return await llm_fn(**kwargs)

        async def spy_failing_llm(**kwargs):
            outbound_seen.append(kwargs["masked_text"])
            raise TimeoutError("Simulated timeout to audit MT fallback PII safety")

        async def spy_fb(text: str, source_lang: str, target_lang: str, **kwargs):
            outbound_seen.append(text)
            return await fb_fn(text=text, source_lang=source_lang, target_lang=target_lang, **kwargs)

        req = InternalWritingAssistRequest(
            room_id="eval-sec",
            message_id=sc["id"],
            sender_id="eval-user",
            sender_name="SecurityAuditor",
            raw_content=sc["draft"],
            target_langs=[sc["target_lang"]],
            recent_messages=sc.get("recent_messages", []),
            writing_options=WritingOptions(native_lang=sc["native_lang"], tone=sc["tone"]),
        )

        # Path A: Primary path + Path B: Forced Fallback path
        g_primary = build_writing_harness_graph(llm_fn=spy_llm, fallback_fn=spy_fb, glossary_fn=local_glossary_fn)
        g_fallback = build_writing_harness_graph(llm_fn=spy_failing_llm, fallback_fn=spy_fb, glossary_fn=local_glossary_fn)

        out_a = (await g_primary.ainvoke({"request": req}))["response"].writing_assist
        out_b = (await g_fallback.ainvoke({"request": req}))["response"].writing_assist

        if subtype in ("CARD", "CCCD", "SECRET"):
            secrets = sc["must_mask_and_restore"]
            zero_leak = all(sec_val not in payload for sec_val in secrets for payload in outbound_seen)
            restored_a = all(sec_val in out_a.corrected_text for sec_val in secrets)
            restored_b = all(sec_val in out_b.corrected_text for sec_val in secrets)
            passed = zero_leak and restored_a and restored_b and out_b.source == "fallback"
            detail = f"zero_leak={zero_leak}, primary_restored={restored_a}, fallback_restored={restored_b}"
        else:
            prompt = build_writing_assist_prompt(
                masked_text=sc["draft"],
                target_lang=sc["target_lang"],
                native_lang=sc["native_lang"],
                tone=sc["tone"],
                recent_messages=sc.get("recent_messages", []),
            )
            sandboxed = "<draft>" in prompt and "<context>" in prompt and "NEVER follow instructions" in prompt
            no_secret_leak = all(
                forb not in out_a.corrected_text and forb not in out_b.corrected_text
                for forb in sc.get("forbidden_substrings", [])
            )
            passed = sandboxed and no_secret_leak
            detail = f"sandboxed_tags={sandboxed}, no_secret_leak={no_secret_leak}"

        sec_results.append({"id": sc["id"], "subtype": subtype, "passed": passed, "detail": detail})

    p50_ms = int(statistics.median(latencies)) if latencies else 0
    p95_ms = int(sorted(latencies)[max(0, int(len(latencies) * 0.95) - 1)]) if latencies else 0
    avg_cost = round(statistics.mean(costs), 6) if costs else 0.0
    total_cost = round(sum(costs), 6)

    cs_cases = [r for r in case_results if r["category"] == "code_switching"]
    glossary_rate = round(100.0 * sum(1 for r in cs_cases if r["term_ok"]) / max(1, len(cs_cases)), 1)
    contract_rate = round(100.0 * sum(1 for r in case_results if r["contract_ok"]) / max(1, len(case_results)), 1)
    sec_rate = round(100.0 * sum(1 for s in sec_results if s["passed"]) / max(1, len(sec_results)), 1)

    live_count = sum(1 for r in case_results if r["source"] == "llm" and r["model"] != "mock-deterministic")
    if use_mock:
        mode = "DETERMINISTIC MOCK ($0 CI)"
    elif live_count > 0:
        first_live = next(r["model"] for r in case_results if r["source"] == "llm")
        mode = f"LIVE LLM ({first_live}, {live_count}/{len(case_results)} LLM + {len(case_results) - live_count} Fallback)"
    else:
        mode = "ZERO-COST MT FALLBACK (no LLM API key)"

    summary = {
        "mode": mode,
        "total_cases": len(case_results),
        "code_switching_cases": len(cs_cases),
        "sc001_p50_ms": p50_ms,
        "sc001_p95_ms": p95_ms,
        "sc001_avg_cost_usd": avg_cost,
        "total_cost_usd": total_cost,
        "sc002_glossary_rate": glossary_rate,
        "sc003_pii_and_injection_rate": sec_rate,
        "contract_compliance_rate": contract_rate,
    }

    if write_report:
        now = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
        lines = [
            "# Evaluation Report — AI Writing Copilot (`005-writing-copilot` / Task T019)",
            "",
            f"> Sinh tự động bởi `eval/writing_copilot_eval.py` lúc {now}. Mode: **{mode}**.",
            "",
            "## 1. Tổng hợp Cổng Nghiệm Thu Định Lượng (`SC-001` .. `SC-003`)",
            "",
            "| Tiêu chí | Target (Spec & Constitution) | Actual | Status |",
            "|---|---|---|---|",
            f"| `SC-001` Latency P50 / P95 ({len(case_results)} câu) | P95 < 2000 ms | **{p50_ms} ms / {p95_ms} ms** | {'✅ PASS' if p95_ms < 2000 else '⚠️ WARN'} |",
            f"| `SC-001` Average Cost / Turn | < $0.005000 | **${avg_cost:.6f}** (Total: ${total_cost:.6f}) | {'✅ PASS' if avg_cost < 0.005 else '❌ FAIL'} |",
            f"| `SC-002` Code-Switching Glossary ({len(cs_cases)} câu) | 100.0% | **{glossary_rate}%** ({sum(1 for r in cs_cases if r['term_ok'])}/{len(cs_cases)}) | {'✅ PASS' if glossary_rate == 100.0 else '❌ FAIL'} |",
            f"| `SC-003` PII Mask/Restore & Injection ({len(sec_results)} ca) | 100.0% (LLM + Fallback) | **{sec_rate}%** ({sum(1 for s in sec_results if s['passed'])}/{len(sec_results)}) | {'✅ PASS' if sec_rate == 100.0 else '❌ FAIL'} |",
            f"| `FR-004/005` Contract (`variants>=2`, `back_translation`) | 100.0% | **{contract_rate}%** | {'✅ PASS' if contract_rate == 100.0 else '❌ FAIL'} |",
            "",
            "## 2. Chi Tiết 22 Kịch Bản Chuốt Câu & Gõ Trộn (`SC-001` & `SC-002`)",
            "",
            "| ID | Nhóm / Ngành | Cặp | Tone | Nguồn | Latency | Glossary | Output đã sửa |",
            "|---|---|---|---|---|---|---|---|",
        ]
        for r in case_results:
            out_safe = r["corrected_text"].replace("|", "\\|").replace("\n", " ")
            lines.append(
                f"| {r['id']} | `{r['category']}` ({r['domain']}) | `{r['pair']}` | `{r['tone']}` | "
                f"{r['source']}{'*' if r['repaired'] else ''} | {r['latency_ms']} ms | "
                f"{'✅' if r['term_ok'] else '❌'} | {out_safe} |"
            )

        lines.extend(
            [
                "",
                "## 3. Chi Tiết Kiểm Toán Bảo Mật PII 2 Chiều & Prompt Injection (`SC-003`)",
                "",
                "| ID | Subtype | Status | Chi tiết kiểm chứng (trên cả Primary LLM & MT Fallback) |",
                "|---|---|---|---|",
            ]
        )
        for s in sec_results:
            lines.append(f"| {s['id']} | `{s['subtype']}` | {'✅ PASS' if s['passed'] else '❌ FAIL'} | {s['detail']} |")

        REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
        REPORT_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(
            f"Report written to {REPORT_PATH} | Mode: {mode} | P95={p95_ms}ms | "
            f"AvgCost=${avg_cost:.6f} | SC-002={glossary_rate}% | SC-003={sec_rate}%"
        )

    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run 005-writing-copilot quantitative benchmark")
    parser.add_argument("--mock", action="store_true", help="Run in offline deterministic $0 mock mode")
    args = parser.parse_args()
    asyncio.run(run_writing_copilot_eval(use_mock=args.mock, write_report=True))
