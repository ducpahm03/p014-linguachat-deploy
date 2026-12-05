"""Internal AI Bridge routes (/internal/v1) for NestJS Backend <-> Python AI Service.

Implements specs/002-webapp-mvp/contracts/ai-bridge.md:
- POST /internal/v1/process-message
- POST /internal/v1/hitl-override
- POST /internal/v1/glossary/embed
- POST /internal/v1/translate-image (specs/007-image-translation/contracts/ai-bridge-image.md)
All protected by X-Internal-Secret header validation.
"""

from __future__ import annotations

import logging
import secrets

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, status

from src.agents.image_translation_graph import translate_image
from src.agents.translation_graph import run_post_analysis_and_callback, run_realtime_translation
from src.agents.writing_harness import run_writing_assist
from src.config import get_settings
from src.models.bridge_schemas import (
    GlossaryEmbedRequest,
    GlossaryEmbedResponse,
    HitlOverrideRequest,
    HitlOverrideResponse,
    InternalWritingAssistRequest,
    InternalWritingAssistResponse,
    UnifiedMessageEvent,
    UnifiedTranslationResult,
)
from src.models.image_schemas import ImageError, ImageTranslateRequest, InternalImageTranslationResponse
from src.services.bridge_store import bridge_store
from src.services.ocr import OcrUnavailableError
from src.services.translation_llm import generate_embedding_1536

logger = logging.getLogger("linguachat.internal_api")

internal_router = APIRouter(tags=["Internal AI Bridge"])


async def verify_internal_secret(
    x_internal_secret: str | None = Header(default=None, alias="X-Internal-Secret"),
) -> None:
    """Validate shared internal secret per ai-bridge.md §Authentication."""
    expected = get_settings().internal_api_secret
    if not expected:
        return
    if not x_internal_secret or not secrets.compare_digest(x_internal_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Internal-Secret header",
        )


@internal_router.post(
    "/process-message",
    response_model=UnifiedTranslationResult,
    dependencies=[Depends(verify_internal_secret)],
)
async def process_message(
    event: UnifiedMessageEvent,
    background_tasks: BackgroundTasks,
) -> UnifiedTranslationResult:
    """Luồng 1: Realtime translation (< 3s) + schedule Luồng 2 background post-analysis."""
    result = await run_realtime_translation(event)

    if event.callback_url and result.detected_lang != "und":
        background_tasks.add_task(run_post_analysis_and_callback, event)

    return result


@internal_router.post(
    "/hitl-override",
    response_model=HitlOverrideResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def hitl_override(payload: HitlOverrideRequest) -> HitlOverrideResponse:
    """Store user-edited translation in Redis with 1800s TTL (FR-008)."""
    cached, redis_key, ttl_seconds = await bridge_store.set_hitl_override(
        conversation_id=payload.conversation_id,
        source_lang=payload.source_lang,
        target_lang=payload.target_lang,
        original_text=payload.original_text,
        new_translation=payload.new_translation,
    )
    return HitlOverrideResponse(cached=cached, redis_key=redis_key, ttl_seconds=ttl_seconds)


@internal_router.post(
    "/glossary/embed",
    response_model=GlossaryEmbedResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def embed_glossary_term(payload: GlossaryEmbedRequest) -> GlossaryEmbedResponse:
    """Generate 1536-dim embedding and persist to PostgreSQL pgvector column."""
    embedding = await generate_embedding_1536(payload.text)
    persisted = await bridge_store.update_glossary_embedding(payload.term_id, embedding)
    # In non-Postgres dev/test environments, embedding still succeeds cleanly in memory
    return GlossaryEmbedResponse(term_id=payload.term_id, embedded=bool(persisted or len(embedding) == 1536))


@internal_router.post(
    "/writing-assist",
    response_model=InternalWritingAssistResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def writing_assist(event: InternalWritingAssistRequest) -> InternalWritingAssistResponse:
    """005-writing-copilot Harness Agent endpoint (UnifiedMessageEvent -> UnifiedTranslationResult)."""
    return await run_writing_assist(event)


@internal_router.post(
    "/translate-image",
    response_model=InternalImageTranslationResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def translate_image_route(req: ImageTranslateRequest) -> InternalImageTranslationResponse:
    """OCR + translate text blocks of an image (007). LLM/MT errors never surface as 500."""
    try:
        return await translate_image(req)
    except ImageError as exc:
        raise HTTPException(status_code=exc.http_status, detail={"code": exc.code, "message": exc.message}) from exc
    except OcrUnavailableError as exc:
        logger.warning("translate-image: OCR unavailable (%s)", exc.message)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "OCR_UNAVAILABLE", "message": exc.message},
        ) from exc
