"""Pydantic schemas for the LinguaChat Internal AI Bridge (/internal/v1).

Matches specs/002-webapp-mvp/contracts/ai-bridge.md and
backend/src/common/ai/ai-bridge.client.ts 1-to-1 (snake_case).
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

TranslationEngineName = Literal["LLM", "MT_FALLBACK", "CACHE", "USER_EDIT"]
TranslationSource = Literal["llm", "fallback", "cache", "user_edit"]
TranslationStatusName = Literal["OK", "FALLBACK", "FAILED"]
ClarificationReason = Literal["AMBIGUOUS", "MULTI_MEANING"]
TrackedStateType = Literal["SCHEDULE", "DEAL", "TASK", "DECISION"]
LlmTaskName = Literal["STT", "TRANSLATE", "AMBIGUITY", "THREAD", "STATE_EXTRACT"]
WritingTargetLang = Literal["en", "vi", "ja"]
WritingTone = Literal["fix_only", "professional", "friendly", "concise"]
WritingDomain = Literal["AUTOMOTIVE", "REAL_ESTATE", "GENERAL"]
WritingEditType = Literal["grammar", "wording", "glossary", "tone"]
WritingSource = Literal["llm", "fallback"]


class UnifiedMessageEvent(BaseModel):
    platform: Literal["webapp", "chrome_extension", "extension_zalo", "extension_messenger", "discord"] = "webapp"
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


class WritingOptions(BaseModel):
    native_lang: str = "vi"
    tone: WritingTone = "fix_only"
    domain: WritingDomain | None = None


class WritingEditItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    from_text: str = Field(alias="from")
    to: str
    type: WritingEditType
    reason: str


class WritingAssistResult(BaseModel):
    original_text: str
    corrected_text: str
    source: WritingSource
    back_translation: str | None
    variants: dict[str, str]
    edits: list[WritingEditItem] = Field(default_factory=list)
    is_already_natural: bool = False
    glossary_applied: list[str] = Field(default_factory=list)
    repaired: bool = False
    latency_ms: int = 0

    @field_validator("variants")
    @classmethod
    def _validate_min_variants(cls, v: dict[str, str]) -> dict[str, str]:
        if len(v) < 2:
            raise ValueError("variants must contain at least 2 phrasing alternatives (FR-004)")
        return v


class InternalWritingAssistRequest(UnifiedMessageEvent):
    platform: Literal["webapp", "chrome_extension"] = "webapp"
    trigger_mode: Literal["writing_assist"] = "writing_assist"
    target_langs: list[WritingTargetLang]
    writing_options: WritingOptions = Field(default_factory=WritingOptions)

    @field_validator("raw_content")
    @classmethod
    def _validate_raw_content(cls, v: str) -> str:
        trimmed = v.strip()
        if len(trimmed) < 1 or len(trimmed) > 5000:
            raise ValueError("raw_content must be 1..5000 Unicode characters after trimming (FR-002)")
        return trimmed

    @field_validator("target_langs")
    @classmethod
    def _validate_target_langs(cls, v: list[WritingTargetLang]) -> list[WritingTargetLang]:
        if len(v) != 1:
            raise ValueError("target_langs must contain exactly 1 supported target language in en/vi/ja (FR-012)")
        return v

    @field_validator("recent_messages")
    @classmethod
    def _validate_recent_messages(cls, v: list[str]) -> list[str]:
        if len(v) > 6:
            raise ValueError("recent_messages must contain at most 6 items (FR-002)")
        for item in v:
            if len(item) > 400:
                raise ValueError("Each recent_messages item must be at most 400 characters (FR-002)")
        return v


class InternalWritingAssistResponse(UnifiedTranslationResult):
    writing_assist: WritingAssistResult
