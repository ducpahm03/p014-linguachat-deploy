"""Deterministic OCR for tests/eval: looks up blocks by sha256 of the original bytes (research R11)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from src.config import get_settings
from src.models.image_schemas import BoundingBox
from src.services.ocr import OcrBlock, OcrResult
from src.services.ocr.preprocess import PreparedImage

_ROOT = Path(__file__).resolve().parents[3]


@lru_cache(maxsize=4)
def _load_index(path: str) -> dict[str, list[dict[str, Any]]]:
    p = Path(path)
    if not p.is_absolute():
        p = _ROOT / p
    if not p.exists():
        return {}
    with open(p, encoding="utf-8") as f:
        doc = yaml.safe_load(f) or {}
    return {img["sha256"]: img.get("blocks") or [] for img in doc.get("images", [])}


class FixtureOcrEngine:
    engine_name = "fixture"

    async def recognize(self, prepared: PreparedImage) -> OcrResult:
        raw_blocks = _load_index(get_settings().image_fixture_path).get(prepared.sha256, [])
        blocks = [
            OcrBlock(
                text=b["text"],
                bbox=BoundingBox(**b["bbox"]),
                confidence=float(b.get("confidence", 0.95)),
                lang_hint=b.get("lang"),
            )
            for b in raw_blocks
        ]
        return OcrResult(blocks=blocks, engine_name="fixture")
