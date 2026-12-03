"""Isolation fixtures for deterministic AI Unit Benchmarks ($0 token, zero WAN calls)."""

from __future__ import annotations

import pytest

from src.config import get_settings
from src.services.bridge_store import bridge_store
from src.services.translation_llm import _AUTH_FAILED_KEYS


@pytest.fixture(autouse=True)
def _isolated_benchmark_env(monkeypatch: pytest.MonkeyPatch):
    """Force offline test mode so unit benchmarks never touch live WAN DB/Redis/LLM APIs."""
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    get_settings.cache_clear()
    _AUTH_FAILED_KEYS.clear()
    bridge_store._memory_hitl.clear()
    yield
    _AUTH_FAILED_KEYS.clear()
    bridge_store._memory_hitl.clear()
    get_settings.cache_clear()
