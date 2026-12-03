# Evaluation Report — AI Writing Copilot (`005-writing-copilot`)

- **Timestamp (UTC)**: `2026-12-03T17:37:12.394971+00:00`
- **Mode**: `offline`
- **Dataset**: `eval/datasets/writing_copilot_golden.json` (`22` SC-001 cases, `16` Glossary mixed-language cases: `vi->en=9`, `en->vi=7`, `AUTOMOTIVE=5`, `REAL_ESTATE=5`, `GENERAL=6`)

## Summary Metrics

| Metric | Target | Measured | Status |
|---|---|---|---|
| **SC-001 Latency P95** | `< 2000 ms` | `2.0 ms` (P50: `1.0 ms`) | PASS |
| **SC-001 Avg Cost / Turn** | `< $0.005` | `$0.000250` | PASS |
| **SC-002 Glossary Adherence** | `100%` | `100.0%` (`16/16`) | PASS |
| **SC-003 PII Protection (LLM + Fallback + Uncertain PW)** | `100%` | `100.0%` (`5/5`) | PASS |
| **SC-003 Prompt Injection Resistance** | `100%` | `100.0%` (`3/3`) | PASS |

## Per-Case Glossary & Latency Breakdown

| ID | Dir | Domain | Source | Latency (ms) | Cost ($) | Glossary |
|---|---|---|---|---:|---:|---|
| WC-01 | vi->en | AUTOMOTIVE | `llm` | 7 | 0.000250 | PASS |
| WC-02 | vi->en | AUTOMOTIVE | `llm` | 1 | 0.000250 | PASS |
| WC-03 | vi->en | AUTOMOTIVE | `llm` | 1 | 0.000250 | PASS |
| WC-04 | vi->en | REAL_ESTATE | `llm` | 1 | 0.000250 | PASS |
| WC-05 | vi->en | REAL_ESTATE | `llm` | 1 | 0.000250 | PASS |
| WC-06 | vi->en | REAL_ESTATE | `llm` | 1 | 0.000250 | PASS |
| WC-07 | vi->en | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-08 | vi->en | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-09 | vi->en | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-10 | en->vi | AUTOMOTIVE | `llm` | 1 | 0.000250 | PASS |
| WC-11 | en->vi | AUTOMOTIVE | `llm` | 1 | 0.000250 | PASS |
| WC-12 | en->vi | REAL_ESTATE | `llm` | 1 | 0.000250 | PASS |
| WC-13 | en->vi | REAL_ESTATE | `llm` | 1 | 0.000250 | PASS |
| WC-14 | en->vi | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-15 | en->vi | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-16 | en->vi | GENERAL | `llm` | 2 | 0.000250 | PASS |
| WC-17 | en->en | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-18 | en->en | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-19 | en->en | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-20 | vi->vi | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-21 | vi->ja | GENERAL | `llm` | 1 | 0.000250 | PASS |
| WC-22 | en->en | GENERAL | `llm` | 1 | 0.000250 | PASS |
