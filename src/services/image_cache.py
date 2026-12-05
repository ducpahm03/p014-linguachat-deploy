"""Image OCR/translation cache + in-process request dedupe (research R9, R10, data-model §3).

Values contain the original text of an image, so their TTL is always the one NestJS
passes (``cache_ttl_seconds`` ≤ the image's own expiry). Keys hold only the sha256.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any, TypeVar

from src.services.bridge_store import bridge_store

logger = logging.getLogger("linguachat.image_cache")

T = TypeVar("T")

_memory: dict[str, tuple[str, float]] = {}
_inflight: dict[str, asyncio.Future[Any]] = {}
_MEMORY_MAX_KEYS = 512  # bảo vệ RAM 512MB của Render free khi không có Redis


def ocr_key(sha256: str) -> str:
    return f"img:ocr:v1:{sha256}"


def translation_key(sha256: str, target_lang: str, tier: str) -> str:
    return f"img:tr:v1:{sha256}:{target_lang}:{tier}"


def clear_memory() -> None:
    """Test hook: drop the RAM fallback cache."""
    _memory.clear()


async def _get(key: str) -> dict[str, Any] | None:
    redis = await bridge_store._get_redis()
    if redis is not None:
        try:
            raw = await redis.get(key)
            return json.loads(raw) if raw else None
        except Exception as exc:
            logger.debug("Redis get failed for image cache: %s", exc)
    hit = _memory.get(key)
    if hit is None:
        return None
    raw, expires_at = hit
    if time.monotonic() >= expires_at:
        _memory.pop(key, None)
        return None
    return json.loads(raw)


async def _set(key: str, value: dict[str, Any], ttl_seconds: int) -> None:
    raw = json.dumps(value, ensure_ascii=False)
    redis = await bridge_store._get_redis()
    if redis is not None:
        try:
            await redis.set(key, raw, ex=int(ttl_seconds))
            return
        except Exception as exc:
            logger.debug("Redis set failed for image cache, using RAM: %s", exc)
    if len(_memory) >= _MEMORY_MAX_KEYS:
        now = time.monotonic()
        for k in [k for k, (_, exp) in _memory.items() if exp <= now] or [next(iter(_memory))]:
            _memory.pop(k, None)
    _memory[key] = (raw, time.monotonic() + int(ttl_seconds))


async def get_ocr(sha256: str) -> dict[str, Any] | None:
    return await _get(ocr_key(sha256))


async def set_ocr(sha256: str, payload: dict[str, Any], *, ttl_seconds: int) -> None:
    await _set(ocr_key(sha256), payload, ttl_seconds)


async def get_translation(sha256: str, target_lang: str, tier: str) -> dict[str, Any] | None:
    return await _get(translation_key(sha256, target_lang, tier))


async def set_translation(sha256: str, target_lang: str, tier: str, payload: dict[str, Any], *, ttl_seconds: int) -> None:
    await _set(translation_key(sha256, target_lang, tier), payload, ttl_seconds)


async def run_deduplicated(key: str, coro_factory: Callable[[], Awaitable[T]]) -> T:
    """Concurrent callers with the same key share one execution and its result/exception."""
    existing = _inflight.get(key)
    if existing is not None:
        return await asyncio.shield(existing)

    fut: asyncio.Future[Any] = asyncio.get_running_loop().create_future()
    _inflight[key] = fut
    try:
        result = await coro_factory()
    except BaseException as exc:
        if not fut.done():
            fut.set_exception(exc)
            fut.exception()  # mark retrieved: avoid "exception never retrieved" when nobody waits
        raise
    else:
        fut.set_result(result)
        return result
    finally:
        _inflight.pop(key, None)
