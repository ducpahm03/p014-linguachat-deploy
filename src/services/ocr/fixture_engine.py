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
def _load_doc(path: str) -> dict[str, Any]:
    p = Path(path)
    if not p.is_absolute():
        p = _ROOT / p
    if not p.exists():
        return {}
    with open(p, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


@lru_cache(maxsize=4)
def _load_index(path: str) -> dict[str, list[dict[str, Any]]]:
    return {img["sha256"]: img.get("blocks") or [] for img in _load_doc(path).get("images", [])}


@lru_cache(maxsize=4)
def _reference_index(path: str) -> dict[str, dict[str, str]]:
    """PII-masked block text → reference translations with the same placeholders (offline mock, T064)."""
    from src.services.privacy_safety import mask_pii_reversible

    index: dict[str, dict[str, str]] = {}
    for img in _load_doc(path).get("images", []):
        for b in img.get("blocks") or []:
            masked, mapping = mask_pii_reversible(b["text"])
            refs: dict[str, str] = {}
            for lang, ref in (b.get("references") or {}).items():
                for token, value in mapping.items():
                    ref = ref.replace(value, token)
                refs[lang] = ref
            index[masked] = refs
    return index


def reference_translation(masked_text: str, target_lang: str) -> str | None:
    """Ground-truth translation of a fixture block (already PII-masked), or None if unknown."""
    return _reference_index(get_settings().image_fixture_path).get(masked_text, {}).get(target_lang)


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
