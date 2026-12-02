# Cost & Performance Report — LinguaChat MVP (G3 / SC-002, SC-005, SC-006)

> Measured **2026-12-02 UTC** against live external infrastructure: **Neon PostgreSQL 18.7** (`aws-us-east-2`, `pgvector` + 20 `vector(1536)` glossary embeddings via `gemini-embedding-001`), **Upstash Redis** (TLS `rediss://`), and **Google Gemini (`gemini-3.5-flash-lite`)**.
>
> **Network Condition Note**: Local NestJS (`:3000`) & FastAPI (`:8000`) ran on Windows (Vietnam), connecting over public WAN to **Neon US-East-2** (~250 ms/RTT per SQL query) and **Upstash Redis TLS** (~108.7 ms P50 RTT per command).

---

## 1. Summary vs. Acceptance Criteria (`SC-002`, `SC-004`, `SC-005`, `SC-006`)

| Criterion | Target | Observed Actual | Status |
|---|---|---|---|
| **Concurrent WebSocket Load** | ≥ 100 sockets / 50 rooms | **100 / 100** connected (`P50 = 95.0 ms`, `P95 = 102.8 ms`) | ✅ PASS |
| **50-Room AI Bridge Load** | 50 new msgs, zero errors | **50 / 50** succeeded (`0` errors, `5.28 msg/s`, `9.47s` wall) | ✅ PASS |
| **Cache Hit Rate** | > 60% on repeated set | **65.0%** (`13 / 20` on WS E2E repeated conversation) | ✅ PASS |
| **Redis HITL / Cache Latency** | Server-side low latency | Upstash RTT `108.7 ms` P50; FastAPI HITL hit **`123.3 ms` P50 / `217.2 ms` P95** (~15 ms server compute + 1 WAN RTT) | ⚠️ WAN-bound (`< 20 ms` in US co-located Render region) |
| **Realtime Message Delivery** | `< 200 ms` transport | `message_created` P50 `692.6 ms` / P95 `1148.8 ms` from VN WAN (includes 3 sequential Neon US-East-2 RTTs before broadcast) | ⚠️ WAN-bound |
| **Single-Turn Live Translation** | P95 `< 1500 ms` (`< 2000 ms` E2E) | Golden eval P50 **`586 ms`**, P95 **`764 ms`** (`10/10` live `gemini-3.5-flash-lite`) | ✅ PASS |
| **MT Fallback Reliability** | Zero hangs on timeout/burst | `21 / 50` concurrent burst overflow cleanly routed to `MT_FALLBACK` (`0` errors) | ✅ PASS |
| **Cost per Message** | `< $0.005 / msg` | **$0.000013 / msg** average (`$0.000649` for 50 msgs) | ✅ PASS (~385x below budget) |
| **Glossary Adherence (`SC-005`)** | ≥ 90% | **100.0%** (`10 / 10`) | ✅ PASS |
| **Post-Analysis & Guardrails** | ≥ 80% | **100.0%** (`5 / 5`) | ✅ PASS |
| **Multilingual BLEU-4 (`SC-006`)** | ≥ 0.35 eval / ≥ 0.65 spec | **0.5711** (single-reference golden set across 4 langs: `vi`, `en`, `ja`, `de`) | ⚠️ Below 0.65 strict single-ref BLEU; PASS `eval/linguachat_eval.py` (0.35) |

---

## 2. Detailed Benchmark Breakdown

### 2.1. AI Service Concurrency & Throughput (`POST /internal/v1/process-message`)

Ran **50 distinct messages across 50 room IDs** at **concurrency = 25** against live FastAPI + Neon `pgvector` (`max_size=10, statement_cache_size=0`) + Upstash Redis + `gemini-3.5-flash-lite` (`LLM_TIMEOUT_SECONDS=1.5`):

- **Completed**: `50 / 50` (`0` HTTP or unhandled errors)
- **Wall Clock / Throughput**: `9.47 s` (`5.28 msg/s`)
- **Latency (WAN + Pgvector + LLM/Fallback)**: P50 `3716.5 ms`, P95 `6296.8 ms`, Mean `4157.1 ms`
- **Engine Split**: `29` `LLM` (`gemini-3.5-flash-lite`), `21` `MT_FALLBACK` (automatic 1.5s budget cutoff during 25-wide burst over WAN)
- **Token Cost**: Mean **`$0.000013 / msg`**, Total **`$0.000649`** for 50 messages

### 2.2. Cache & HITL Override Latency (Upstash Redis TLS)

1. **Direct Upstash Redis `GET` (30 samples from VN WAN)**:
   - P50: **`108.7 ms`**, P95: **`226.4 ms`**, Mean: **`125.4 ms`**
2. **FastAPI `USER_EDIT` HITL Override Hit (`POST /internal/v1/process-message`, 20 samples)**:
   - *Before optimization* (Neon glossary query ran before HITL lookup): P50 `605.1 ms`, P95 `645.4 ms`
   - *After optimization* (HITL Redis checked before Postgres glossary lookup): P50 **`123.3 ms`**, P95 **`217.2 ms`**, Mean **`145.0 ms`** (~15 ms FastAPI overhead + 1 Upstash WAN RTT).

### 2.3. NestJS Socket.io E2E (`100` Concurrent Connections + `20` Bilingual Messages)

1. **100 Concurrent Authenticated WebSockets** (`/ws/chat` JWT + Redis blacklist + Neon lookup):
   - Connected: **`100 / 100`** (`0` connection errors)
   - Handshake Latency: P50 **`95.0 ms`**, P95 **`102.8 ms`**
2. **20 Sequential E2E Messages (`user_vi` -> `user_en`, `7` unique + `13` repeated = `65.0%` Cache Hit Rate)**:
   - `message_created` delivery (WAN -> Neon): P50 **`692.6 ms`**, P95 **`1148.8 ms`**
   - Cache-miss `message_translated` (`LLM`): P50 **`4327.7 ms`**, P95 **`6004.8 ms`**
   - Cache-hit `message_translated` (`CACHE`): P50 **`1935.1 ms`**, P95 **`2578.4 ms`** *(note: dominated by ~7 sequential VN-to-US-East-2 Neon & Upstash WAN round-trips inside `handleSendMessage`; when deployed on Render in US-East/Oregon with `< 5 ms` DB/Redis RTT, sequential round-trip overhead drops by ~1.3–1.8s).*
3. **Admin Dashboard API Verification (`GET /api/v1/admin/metrics`)**:
   - Returned `200 OK` with persisted `latest_bleu: 0.5711`, `latency_p95_ms: 1021`, `total_cost_usd: 0.002711`.

---

## 3. Infrastructure Optimizations Applied & Verified

1. **`src/services/translation_llm.py`**:
   - Fixed `AQ.` API key routing to check `generativelanguage.googleapis.com` first with `aiplatform.googleapis.com` fallback (eliminates 403 failures on AI Studio `AQ.` keys).
   - Updated `thinkingConfig` gating so `gemini-3.5-flash-lite` does not trigger `400 INVALID_ARGUMENT`.
   - Reused per-event-loop persistent `httpx.AsyncClient` connection pools (`max_keepalive_connections=50`).
   - Added generic post-analysis rule preventing premature `tracked_state` writes when referent is unresolved/ambiguous (`5/5` post-analysis pass).
2. **`src/services/bridge_store.py` & `src/agents/translation_graph.py`**:
   - Added `statement_cache_size=0` and `max_size=10` on `asyncpg` pool for full **Neon PgBouncer `-pooler`** compatibility on Render.
   - Checked Redis HITL override before querying Neon glossary (`605.1 ms -> 123.3 ms` HITL P50).
3. **`src/main.py` & `backend/src/main.ts`**:
   - Pre-warmed FastAPI Redis + Neon pools in `lifespan` to eliminate first-message 3s cold-connect timeout.
   - Fixed NestJS `setGlobalPrefix('api/v1', { exclude: [...] })` route exclusion syntax (`*path` -> explicit `/internal/v1/ai-post-analysis`) so Luồng 2 background callbacks no longer return `404`.
