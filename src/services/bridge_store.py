"""Redis & PostgreSQL (pgvector) store for LinguaChat AI Bridge.

Gracefully degrades to in-memory storage / empty results when Redis or Postgres
is unavailable (e.g. during offline unit tests or SQLite dev mode).
"""

from __future__ import annotations

import hashlib
import json
import logging
import math
import time
from typing import Any

from src.config import get_settings

logger = logging.getLogger("linguachat.store")

try:
    import redis.asyncio as aioredis
except ImportError:  # pragma: no cover
    aioredis = None  # type: ignore[assignment]

try:
    import asyncpg
except ImportError:  # pragma: no cover
    asyncpg = None  # type: ignore[assignment]


def build_hitl_redis_key(
    conversation_id: str,
    source_lang: str,
    target_lang: str,
    original_text: str,
) -> str:
    """Key format per specs/002-webapp-mvp/contracts/ai-bridge.md §3."""
    digest = hashlib.sha256(original_text.strip().encode("utf-8")).hexdigest()
    return f"hitl:{conversation_id}:{source_lang.lower()}:{target_lang.lower()}:{digest}"


def _format_pgvector(embedding: list[float]) -> str:
    """Validate finite floats and serialize to pgvector literal for parameterized $N::vector binding."""
    validated: list[str] = []
    for val in embedding:
        if isinstance(val, bool) or not isinstance(val, int | float):
            raise TypeError(f"Embedding element must be numeric, got {type(val).__name__}")
        fval = float(val)
        if not math.isfinite(fval):
            raise ValueError("Embedding contains non-finite float (NaN/Inf)")
        validated.append(f"{fval:.6f}")
    return "[" + ",".join(validated) + "]"


class BridgeStore:
    """Manages Redis HITL overrides and PostgreSQL/pgvector glossary & thread lookups."""

    def __init__(self) -> None:
        self._redis: Any = None
        self._redis_failed_at: float = 0.0
        self._pg_pool: Any = None
        self._pg_failed_at: float = 0.0
        self._memory_hitl: dict[str, tuple[str, float]] = {}

    async def _get_redis(self) -> Any:
        settings = get_settings()
        if aioredis is None or settings.app_env == "test":
            return None
        if self._redis is not None:
            return self._redis
        if time.monotonic() - self._redis_failed_at < 30:
            return None
        try:
            client = aioredis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=1.0)
            await client.ping()
            self._redis = client
            return self._redis
        except Exception as exc:
            self._redis_failed_at = time.monotonic()
            logger.debug("Redis unavailable, using in-memory HITL fallback: %s", exc)
            return None

    async def _get_pg_pool(self) -> Any:
        settings = get_settings()
        if asyncpg is None or settings.app_env == "test":
            return None
        if not settings.database_url.startswith(("postgresql://", "postgres://")):
            return None
        if self._pg_pool is not None:
            return self._pg_pool
        if time.monotonic() - self._pg_failed_at < 30:
            return None
        try:
            # Strip Prisma-style ?schema=public if present
            dsn = settings.database_url.split("?")[0]
            self._pg_pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=10, timeout=3.0, statement_cache_size=0)
            return self._pg_pool
        except Exception as exc:
            self._pg_failed_at = time.monotonic()
            logger.debug("PostgreSQL unavailable, skipping DB lookup: %s", exc)
            return None

    async def set_hitl_override(
        self,
        conversation_id: str,
        source_lang: str,
        target_lang: str,
        original_text: str,
        new_translation: str,
        ttl_seconds: int | None = None,
    ) -> tuple[bool, str, int]:
        ttl = ttl_seconds or get_settings().hitl_ttl_seconds
        key = build_hitl_redis_key(conversation_id, source_lang, target_lang, original_text)
        payload = json.dumps({"translated_text": new_translation, "source": "user_edit"}, ensure_ascii=False)

        self._memory_hitl[key] = (new_translation, time.monotonic() + ttl)

        redis_client = await self._get_redis()
        if redis_client is not None:
            try:
                await redis_client.set(key, payload, ex=ttl)
                return True, key, ttl
            except Exception as exc:
                logger.warning("Redis set_hitl_override failed: %s", exc)
        return True, key, ttl

    async def get_hitl_override(
        self,
        conversation_id: str,
        source_lang: str,
        target_lang: str,
        original_text: str,
    ) -> str | None:
        key = build_hitl_redis_key(conversation_id, source_lang, target_lang, original_text)
        redis_client = await self._get_redis()
        if redis_client is not None:
            try:
                raw = await redis_client.get(key)
                if raw:
                    try:
                        parsed = json.loads(raw)
                        return parsed.get("translated_text") if isinstance(parsed, dict) else str(parsed)
                    except json.JSONDecodeError:
                        return str(raw)
            except Exception as exc:
                logger.debug("Redis get_hitl_override failed: %s", exc)

        mem = self._memory_hitl.get(key)
        if mem and mem[1] > time.monotonic():
            return mem[0]
        if mem:
            self._memory_hitl.pop(key, None)
        return None

    async def retrieve_glossary_terms(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        query_embedding: list[float] | None = None,
        limit: int = 8,
    ) -> list[dict[str, str]]:
        """Hybrid retrieval (exact substring + pgvector cosine similarity) on glossary_terms."""
        pool = await self._get_pg_pool()
        if pool is None or not text.strip():
            return []

        results: dict[str, dict[str, str]] = {}
        lower_text = text.lower()

        try:
            async with pool.acquire() as conn:
                # 1. Exact substring match across active glossary entries
                rows = await conn.fetch(
                    """
                    SELECT
                        src.id::text AS src_id,
                        src.term AS source_term,
                        tgt.id::text AS tgt_id,
                        tgt.term AS target_term
                    FROM glossary_terms src
                    JOIN glossary_entries ge ON ge.id = src.entry_id
                    JOIN glossary_terms tgt ON tgt.entry_id = ge.id
                    WHERE ge.status = 'ACTIVE'
                      AND LOWER(src.lang) = LOWER($1)
                      AND LOWER(tgt.lang) = LOWER($2)
                      AND tgt.is_preferred = true
                    LIMIT 200
                    """,
                    source_lang,
                    target_lang,
                )
                for row in rows:
                    src_term = str(row["source_term"])
                    if src_term.lower() in lower_text:
                        results[row["src_id"]] = {
                            "term_id": row["tgt_id"],
                            "source_term": src_term,
                            "target_term": str(row["target_term"]),
                        }

                # 2. pgvector semantic match if query embedding is provided
                if query_embedding and len(results) < limit:
                    vec_literal = _format_pgvector(query_embedding)
                    vec_rows = await conn.fetch(
                        """
                        SELECT
                            src.id::text AS src_id,
                            src.term AS source_term,
                            tgt.id::text AS tgt_id,
                            tgt.term AS target_term,
                            1 - (src.embedding <=> $3::vector) AS similarity
                        FROM glossary_terms src
                        JOIN glossary_entries ge ON ge.id = src.entry_id
                        JOIN glossary_terms tgt ON tgt.entry_id = ge.id
                        WHERE ge.status = 'ACTIVE'
                          AND src.embedding IS NOT NULL
                          AND LOWER(src.lang) = LOWER($1)
                          AND LOWER(tgt.lang) = LOWER($2)
                          AND tgt.is_preferred = true
                        ORDER BY src.embedding <=> $3::vector
                        LIMIT $4
                        """,
                        source_lang,
                        target_lang,
                        vec_literal,
                        limit,
                    )
                    for row in vec_rows:
                        if float(row["similarity"] or 0.0) >= 0.72 and row["src_id"] not in results:
                            results[row["src_id"]] = {
                                "term_id": row["tgt_id"],
                                "source_term": str(row["source_term"]),
                                "target_term": str(row["target_term"]),
                            }
        except Exception as exc:
            logger.warning("Glossary retrieval failed: %s", exc)

        return list(results.values())[:limit]

    async def update_glossary_embedding(self, term_id: str, embedding: list[float]) -> bool:
        """Persist 1536-dim vector embedding to glossary_terms.embedding."""
        pool = await self._get_pg_pool()
        if pool is None:
            return False
        vec_literal = _format_pgvector(embedding)
        try:
            async with pool.acquire() as conn:
                status = await conn.execute(
                    "UPDATE glossary_terms SET embedding = $1::vector WHERE id = $2::uuid",
                    vec_literal,
                    term_id,
                )
                return status.endswith("1")
        except Exception as exc:
            logger.warning("update_glossary_embedding failed for %s: %s", term_id, exc)
            return False

    async def get_open_threads(self, conversation_id: str) -> list[dict[str, str]]:
        """Fetch OPEN conversation threads for thread disentanglement."""
        pool = await self._get_pg_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT id::text AS id, topic, COALESCE(summary, '') AS summary
                    FROM conversation_threads
                    WHERE conversation_id = $1::uuid AND status = 'OPEN'
                    ORDER BY last_activity_at DESC
                    LIMIT 15
                    """,
                    conversation_id,
                )
                return [dict(r) for r in rows]
        except Exception as exc:
            logger.debug("get_open_threads failed: %s", exc)
            return []

    async def get_active_tracked_states(self, conversation_id: str) -> list[dict[str, Any]]:
        """Fetch ACTIVE tracked states for temporal state update detection."""
        pool = await self._get_pg_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT id::text AS id, state_type::text AS state_type, subject, value, evidence_quote
                    FROM tracked_states
                    WHERE conversation_id = $1::uuid AND status = 'ACTIVE'
                    ORDER BY effective_at DESC
                    LIMIT 15
                    """,
                    conversation_id,
                )
                return [dict(r) for r in rows]
        except Exception as exc:
            logger.debug("get_active_tracked_states failed: %s", exc)
            return []


bridge_store = BridgeStore()
