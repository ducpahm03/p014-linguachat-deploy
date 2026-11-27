"""Pydantic schemas for the LinguaChat Internal AI Bridge (/internal/v1).

Matches specs/002-webapp-mvp/contracts/ai-bridge.md and
backend/src/common/ai/ai-bridge.client.ts 1-to-1 (snake_case).
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

TranslationEngineName = Literal["LLM", "MT_FALLBACK", "CACHE", "USER_EDIT"]
TranslationSource = Literal["llm", "fallback", "cache", "user_edit"]
TranslationStatusName = Literal["OK", "FALLBACK", "FAILED"]
ClarificationReason = Literal["AMBIGUOUS", "MULTI_MEANING"]
TrackedStateType = Literal["SCHEDULE", "DEAL", "TASK", "DECISION"]
LlmTaskName = Literal["STT", "TRANSLATE", "AMBIGUITY", "THREAD", "STATE_EXTRACT"]


class UnifiedMessageEvent(BaseModel):
    platform: Literal["webapp", "extension_zalo", "extension_messenger", "discord"] = "webapp"
    trigger_mode: str = "webapp_chat"
    room_id: str
    message_id: str
    sender_id: str
    sender_name: str
    input_type: Literal["text"] = "text"
    raw_content: str
    target_langs: list[str] = Field(default_factory=list)
    recent_messages: list[str] = Field(default_factory=list)
    callback_url: str = ""


class TranslationUsagePayload(BaseModel):
    provider: str
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0


class UnifiedTranslationItem(BaseModel):
    target_lang: str
    translated_text: str | None = None
    engine: TranslationEngineName
    source: TranslationSource
    model_name: str | None = None
    latency_ms: int = 0
    status: TranslationStatusName = "OK"
    glossary_term_ids: list[str] = Field(default_factory=list)
    usage: TranslationUsagePayload | None = None


class UnifiedTranslationResult(BaseModel):
    message_id: str
    detected_lang: str
    translations: list[UnifiedTranslationItem] = Field(default_factory=list)


class HitlOverrideRequest(BaseModel):
    conversation_id: str
    source_lang: str
    target_lang: str
    original_text: str
    old_translation: str = ""
    new_translation: str


class HitlOverrideResponse(BaseModel):
    cached: bool
    redis_key: str
    ttl_seconds: int


class GlossaryEmbedRequest(BaseModel):
    term_id: str
    text: str


class GlossaryEmbedResponse(BaseModel):
    term_id: str
    embedded: bool


class ClarificationPayload(BaseModel):
    detected: bool = False
    reason: ClarificationReason | None = None
    options: list[str] = Field(default_factory=list)


class TrackedStatePayload(BaseModel):
    detected: bool = False
    state_type: TrackedStateType | None = None
    subject: str | None = None
    value: dict[str, Any] = Field(default_factory=dict)
    confidence: float = 0.0
    evidence_quote: str = ""


class PostAnalysisUsagePayload(BaseModel):
    task: LlmTaskName = "STATE_EXTRACT"
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0
    latency_ms: int = 0


class AiPostAnalysisPayload(BaseModel):
    message_id: str
    conversation_id: str
    thread_id: str | None = None
    thread_confidence: float | None = None
    clarification: ClarificationPayload | None = None
    tracked_state: TrackedStatePayload | None = None
    usage: PostAnalysisUsagePayload | None = None
