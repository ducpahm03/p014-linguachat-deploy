"""Shared helpers for 007-image-translation tests (not collected: no ``test_`` prefix)."""

from __future__ import annotations

import base64
import io
from pathlib import Path
from typing import Any

import yaml
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
FIXTURE_DIR = ROOT / "eval" / "datasets" / "image_translation"
GROUND_TRUTH = FIXTURE_DIR / "ground_truth.yaml"


def fixture_bytes(name: str) -> bytes:
    return (FIXTURE_DIR / name).read_bytes()


def ground_truth() -> dict[str, dict[str, Any]]:
    with open(GROUND_TRUTH, encoding="utf-8") as f:
        doc = yaml.safe_load(f)
    return {img["file"]: img for img in doc["images"]}


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def png_bytes(size: tuple[int, int] = (40, 20), color: str = "white") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def request_payload(
    image: bytes | str = "vi_quotation_glossary.png",
    *,
    target: str = "ja",
    tier: str = "vip",
    mime: str = "image/png",
    **over: Any,
) -> dict[str, Any]:
    data = fixture_bytes(image) if isinstance(image, str) else image
    payload: dict[str, Any] = {
        "platform": "webapp",
        "trigger_mode": "image_translate",
        "room_id": "conv-1",
        "message_id": "msg-1",
        "sender_id": "u-1",
        "sender_name": "Tester",
        "input_type": "image",
        "raw_content": "",
        "target_langs": [target],
        "recent_messages": [],
        "callback_url": "",
        "tier": tier,
        "image_base64": b64(data),
        "mime_type": mime,
        "cache_ttl_seconds": 1800,
    }
    payload.update(over)
    return payload


def make_request(image: bytes | str = "vi_quotation_glossary.png", **kw: Any):
    from src.models.image_schemas import ImageTranslateRequest

    return ImageTranslateRequest(**request_payload(image, **kw))


class FakeLlm:
    """Batch translator double matching ``translate_blocks_with_llm``'s keyword signature."""

    def __init__(self, *, drop: set[int] | None = None, raise_exc: Exception | None = None, delay: float = 0.0):
        self.drop = drop or set()
        self.raise_exc = raise_exc
        self.delay = delay
        self.calls: list[dict[str, Any]] = []

    async def __call__(self, *, blocks, source_langs, target_lang, glossary=None, **_: Any) -> dict[str, Any]:
        import asyncio

        self.calls.append({"blocks": list(blocks), "source_langs": list(source_langs), "target_lang": target_lang, "glossary": glossary})
        if self.delay:
            await asyncio.sleep(self.delay)
        if self.raise_exc:
            raise self.raise_exc
        return {
            "by_index": {i: f"[{target_lang}] {t}" for i, t in enumerate(blocks) if i not in self.drop},
            "provider": "fake",
            "model_name": "fake-model",
            "input_tokens": 100,
            "output_tokens": 50,
            "cost_usd": 0.0002,
        }


class FakeFallback:
    """Fallback MT double matching ``call_fallback_mt``'s signature."""

    def __init__(self, *, raise_exc: Exception | None = None):
        self.raise_exc = raise_exc
        self.calls: list[dict[str, Any]] = []

    async def __call__(self, text, source_lang, target_lang, glossary=None, **_: Any) -> str:
        self.calls.append({"text": text, "source_lang": source_lang, "target_lang": target_lang, "glossary": glossary})
        if self.raise_exc:
            raise self.raise_exc
        return f"<fb:{target_lang}> {text}"


class FakeGlossary:
    def __init__(self, terms: list[dict[str, str]] | None = None):
        self.terms = terms or []
        self.calls: list[dict[str, Any]] = []

    async def __call__(self, text, source_lang, target_lang, **_: Any) -> list[dict[str, str]]:
        self.calls.append({"text": text, "source_lang": source_lang, "target_lang": target_lang})
        return [t for t in self.terms if t["source_term"].lower() in text.lower()]
