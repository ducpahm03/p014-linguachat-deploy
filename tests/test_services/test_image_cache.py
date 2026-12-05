"""T009 — image cache keys/TTL, RAM fallback and in-process request dedupe (research R9, R10)."""

from __future__ import annotations

import asyncio
import time

import pytest

from src.config import get_settings
from src.services import image_cache
from src.services.bridge_store import bridge_store
from tests._image_helpers import FakeGlossary, FakeLlm, make_request

SHA = "b" * 64


class FakeRedis:
    def __init__(self):
        self.store: dict[str, str] = {}
        self.ttl: dict[str, int] = {}

    async def get(self, key):
        return self.store.get(key)

    async def set(self, key, value, ex=None):
        self.store[key] = value
        self.ttl[key] = ex


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("OCR_ENGINE", "fixture")
    get_settings.cache_clear()
    image_cache.clear_memory()
    yield
    image_cache.clear_memory()
    get_settings.cache_clear()


@pytest.fixture
def fake_redis(monkeypatch):
    redis = FakeRedis()

    async def _get():
        return redis

    monkeypatch.setattr(bridge_store, "_get_redis", _get)
    return redis


def test_key_format():
    assert image_cache.ocr_key(SHA) == f"img:ocr:v1:{SHA}"
    assert image_cache.translation_key(SHA, "ja", "vip") == f"img:tr:v1:{SHA}:ja:vip"


async def test_ocr_roundtrip_uses_ttl(fake_redis):
    await image_cache.set_ocr(SHA, {"blocks": [], "width": 1, "height": 1}, ttl_seconds=1800)
    assert fake_redis.ttl[f"img:ocr:v1:{SHA}"] == 1800
    assert (await image_cache.get_ocr(SHA))["width"] == 1


async def test_translation_roundtrip_uses_ttl(fake_redis):
    await image_cache.set_translation(SHA, "en", "guest", {"status": "OK"}, ttl_seconds=2_591_000)
    assert fake_redis.ttl[f"img:tr:v1:{SHA}:en:guest"] == 2_591_000
    assert await image_cache.get_translation(SHA, "en", "guest") == {"status": "OK"}
    assert await image_cache.get_translation(SHA, "ja", "guest") is None


async def test_memory_fallback_without_redis_and_expiry(monkeypatch):
    await image_cache.set_ocr(SHA, {"width": 2}, ttl_seconds=60)
    assert (await image_cache.get_ocr(SHA))["width"] == 2

    real = time.monotonic
    monkeypatch.setattr(image_cache.time, "monotonic", lambda: real() + 61)
    assert await image_cache.get_ocr(SHA) is None


async def test_dedupe_runs_once_for_concurrent_callers():
    calls = 0

    async def work():
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.05)
        return {"n": calls}

    results = await asyncio.gather(*(image_cache.run_deduplicated("k", work) for _ in range(5)))
    assert calls == 1
    assert all(r == {"n": 1} for r in results)

    # key is released afterwards
    assert await image_cache.run_deduplicated("k", work) == {"n": 2}


async def test_dedupe_propagates_errors_to_all_waiters():
    async def boom():
        await asyncio.sleep(0.01)
        raise RuntimeError("x")

    results = await asyncio.gather(*(image_cache.run_deduplicated("e", boom) for _ in range(3)), return_exceptions=True)
    assert all(isinstance(r, RuntimeError) for r in results)


async def test_ocr_result_reused_for_other_target_language():
    from src.agents.image_translation_graph import run_image_translation
    from src.services.ocr.fixture_engine import FixtureOcrEngine

    class CountingEngine(FixtureOcrEngine):
        calls = 0

        async def recognize(self, prepared):
            CountingEngine.calls += 1
            return await super().recognize(prepared)

    engine = CountingEngine()
    kw = dict(llm_fn=FakeLlm(), glossary_fn=FakeGlossary(), ocr_engine=engine)
    ja = await run_image_translation(make_request(target="ja"), **kw)
    en = await run_image_translation(make_request(target="en"), **kw)
    assert CountingEngine.calls == 1
    assert ja.cached is False and en.cached is False
    assert ja.total_blocks == en.total_blocks == 3
