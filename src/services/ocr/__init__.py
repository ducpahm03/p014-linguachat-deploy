"""OCR engine port + selection (research R1, R11).

``get_ocr_engine()`` resolves ``settings.ocr_engine``:
- ``auto``: Tesseract when the binary exists; otherwise the fixture engine outside
  production, and ``OcrUnavailableError`` in production (never fake OCR in prod).
- ``tesseract`` / ``fixture``: forced; ``none``: always unavailable.
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Protocol

from src.config import get_settings
from src.models.image_schemas import BoundingBox

if TYPE_CHECKING:
    from src.services.ocr.preprocess import PreparedImage


class OcrUnavailableError(Exception):
    code = "OCR_UNAVAILABLE"
    http_status = 503

    def __init__(self, message: str = "OCR engine unavailable"):
        super().__init__(message)
        self.message = message


@dataclass(frozen=True)
class OcrBlock:
    text: str
    bbox: BoundingBox
    confidence: float  # [0, 1]
    lang_hint: str | None = None


@dataclass(frozen=True)
class OcrResult:
    blocks: list[OcrBlock] = field(default_factory=list)
    engine_name: str = "tesseract"


class OcrEngine(Protocol):
    async def recognize(self, prepared: PreparedImage) -> OcrResult: ...


def get_ocr_engine() -> OcrEngine:
    from src.services.ocr.fixture_engine import FixtureOcrEngine
    from src.services.ocr.tesseract_engine import TesseractOcrEngine

    settings = get_settings()
    mode = settings.ocr_engine
    if mode == "none":
        raise OcrUnavailableError("OCR_ENGINE=none")
    if mode == "fixture":
        return FixtureOcrEngine()

    has_binary = shutil.which(settings.tesseract_cmd) is not None
    if has_binary:
        return TesseractOcrEngine()
    if mode == "auto" and settings.app_env != "production":
        return FixtureOcrEngine()
    raise OcrUnavailableError("Tesseract binary not found")


__all__ = ["OcrBlock", "OcrEngine", "OcrResult", "OcrUnavailableError", "get_ocr_engine"]
