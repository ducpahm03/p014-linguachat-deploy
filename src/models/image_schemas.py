"""Pydantic schemas for 007-image-translation (specs/007-image-translation/data-model.md §2).

Source of truth for contracts/ai-bridge-image.md; TypeScript types in
backend/src/common/ai/ai-bridge.client.ts mirror these 1–1.
"""

from __future__ import annotations

import base64
import binascii
from collections import Counter
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from src.models.bridge_schemas import (
    TranslationUsagePayload,
    UnifiedMessageEvent,
    UnifiedTranslationItem,
    UnifiedTranslationResult,
)

MAX_IMAGE_BYTES = 5_242_880  # FR-019: ảnh tối đa 5 MB sau decode
MIN_CACHE_TTL_SECONDS = 60
MAX_CACHE_TTL_SECONDS = 2_592_000  # 30 ngày = hạn tin nhắn (FR-003, R10)

ImageTargetLang = Literal["vi", "en", "ja"]
ImageTier = Literal["vip", "guest"]
ImageMimeType = Literal["image/jpeg", "image/png", "image/webp"]
BlockSource = Literal["llm", "fallback", "free_mt", "cache", "mock", "none"]
BlockStatus = Literal["OK", "FALLBACK", "FAILED", "SKIPPED"]
ImageResultStatus = Literal["OK", "PARTIAL", "NO_TEXT", "ALREADY_TARGET_LANG", "OCR_UNAVAILABLE"]


class ImageError(Exception):
    """Base error carrying the contract ``detail.code``."""

    code = "INVALID_IMAGE"
    http_status = 400

    def __init__(self, message: str = ""):
        super().__init__(message or self.code)
        self.message = message or self.code


class InvalidImageError(ImageError):
    code = "INVALID_IMAGE"
    http_status = 400


class ImageTooLargeError(ImageError):
    code = "IMAGE_TOO_LARGE"
    http_status = 413


class ImageTranslateRequest(UnifiedMessageEvent):
    """Internal request NestJS → Python (data-model §2.1, research R15)."""

    platform: Literal["webapp", "chrome_extension", "extension_zalo", "extension_messenger", "extension_discord"] = "webapp"
    trigger_mode: Literal["image_translate"] = "image_translate"
    input_type: Literal["image"] = "image"
    raw_content: str = Field(default="", max_length=5000)
    target_langs: list[ImageTargetLang] = Field(min_length=1, max_length=1)
    recent_messages: list[str] = Field(default_factory=list, max_length=0)
    tier: ImageTier
    image_base64: str
    mime_type: ImageMimeType
    cache_ttl_seconds: int = Field(ge=MIN_CACHE_TTL_SECONDS, le=MAX_CACHE_TTL_SECONDS)

    @property
    def target_lang(self) -> str:
        return self.target_langs[0]

    def decoded_image(self) -> bytes:
        """Decode ``image_base64``; size checks live here so the route can answer 400/413 instead of 422."""
        raw = self.image_base64.strip()
        if not raw or raw.startswith("data:"):
            raise InvalidImageError("image_base64 must be plain standard base64 without a data: prefix")
        try:
            data = base64.b64decode(raw, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise InvalidImageError("image_base64 is not valid base64") from exc
        if not data:
            raise InvalidImageError("image is empty")
        if len(data) > MAX_IMAGE_BYTES:
            raise ImageTooLargeError(f"image exceeds {MAX_IMAGE_BYTES} bytes")
        return data


class BoundingBox(BaseModel):
    """Normalised to the EXIF-rotated image (data-model §2.2, FR-005)."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    w: float = Field(ge=0, le=1)
    h: float = Field(ge=0, le=1)

    @model_validator(mode="after")
    def _inside_image(self) -> BoundingBox:
        if round(self.x + self.w, 4) > 1 or round(self.y + self.h, 4) > 1:
            raise ValueError("bbox must stay inside the image (x + w <= 1, y + h <= 1)")
        return self


class TextBlock(BaseModel):
    index: int = Field(ge=0)
    original_text: str
    source_lang: str
    bbox: BoundingBox
    confidence: float = Field(ge=0, le=1)
    low_confidence: bool
    needs_translation: bool
    translated_text: str | None = None
    source: BlockSource
    status: BlockStatus
    pii_masked: bool = False
    safety_warning: str | None = None


class ImageUsage(BaseModel):
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0


class ImageTranslationResult(BaseModel):
    image_sha256: str = Field(min_length=64, max_length=64)
    target_lang: str
    tier: ImageTier
    status: ImageResultStatus
    image_width: int = Field(ge=0)
    image_height: int = Field(ge=0)
    total_blocks: int = Field(ge=0)
    translated_blocks: int = Field(ge=0)
    truncated: bool
    blocks: list[TextBlock] = Field(default_factory=list)
    ocr_engine: Literal["tesseract", "fixture"]
    cached: bool = False
    latency_ms: int = 0
    usage: ImageUsage | None = None


class InternalImageTranslationResponse(UnifiedTranslationResult):
    """Response of /internal/v1/translate-image (data-model §2.4b)."""

    image_translation: ImageTranslationResult

    @field_validator("translations")
    @classmethod
    def _at_most_one_summary(cls, v: list[UnifiedTranslationItem]) -> list[UnifiedTranslationItem]:
        if len(v) > 1:
            raise ValueError("image translation carries at most one summary translation item")
        return v


def derive_result_status(blocks: list[TextBlock], *, total_blocks: int, truncated: bool) -> ImageResultStatus:
    """Rules 2..5 of data-model §2.4 (rule 1, OCR_UNAVAILABLE, is raised as an error before this)."""
    if total_blocks == 0 or not blocks:
        return "NO_TEXT"
    if all(not b.needs_translation for b in blocks):
        return "ALREADY_TARGET_LANG"
    if truncated or any(b.status == "FAILED" for b in blocks):
        return "PARTIAL"
    return "OK"


def _detected_lang(blocks: list[TextBlock]) -> str:
    langs = [b.source_lang for b in blocks if b.source_lang != "und"]
    if not langs:
        return "und"
    return Counter(langs).most_common(1)[0][0]


def build_summary_translations(
    result: ImageTranslationResult, *, glossary_term_ids: list[str]
) -> list[UnifiedTranslationItem]:
    """One summary ``UnifiedTranslationItem`` (or none) per data-model §2.4b."""
    to_translate = [b for b in result.blocks if b.needs_translation]
    if not to_translate:
        return []

    lines = [b.original_text if not b.needs_translation else (b.translated_text or "") for b in result.blocks]
    llm_like = any(b.source in ("llm", "mock") for b in to_translate)
    if result.cached:
        engine, source = "CACHE", "cache"
    elif llm_like:
        engine, source = "LLM", "llm"
    else:
        engine, source = "MT_FALLBACK", "fallback"

    if all(b.status == "FAILED" for b in to_translate):
        status = "FAILED"
    elif any(b.source in ("fallback", "free_mt") or b.status == "FALLBACK" for b in to_translate):
        status = "FALLBACK"
    else:
        status = "OK"

    usage = None
    if result.usage is not None:
        usage = TranslationUsagePayload(
            provider=result.usage.provider,
            input_tokens=result.usage.input_tokens,
            output_tokens=result.usage.output_tokens,
            cost_usd=result.usage.cost_usd,
        )
    return [
        UnifiedTranslationItem(
            target_lang=result.target_lang,
            translated_text="\n".join(lines),
            engine=engine,
            source=source,
            model_name=result.usage.model if result.usage else None,
            latency_ms=result.latency_ms,
            status=status,
            glossary_term_ids=list(glossary_term_ids),
            usage=usage,
        )
    ]


def build_internal_response(
    message_id: str, result: ImageTranslationResult, *, glossary_term_ids: list[str]
) -> InternalImageTranslationResponse:
    return InternalImageTranslationResponse(
        message_id=message_id,
        detected_lang=_detected_lang(result.blocks),
        translations=build_summary_translations(result, glossary_term_ids=glossary_term_ids),
        image_translation=result,
    )
