from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # App
    app_name: str = "AI20K Agent"
    app_env: Literal["development", "production", "test"] = "development"
    app_port: int = Field(default=8000, ge=1, le=65535)
    app_host: str = "0.0.0.0"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    cors_origins: str = "http://localhost:3000"

    # LLM — cascade router: mỗi task type một model (bài học cost-management:
    # không đốt model mạnh cho việc classify). Judge PHẢI khác model generator
    # để tránh self-preference bias (bài học team 002 — eval judge riêng).
    openai_api_key: str = ""
    model_name: str = "gpt-4o"  # legacy alias cho model_generate
    model_classify: str = "gpt-4o-mini"  # cheap: classify / route / quyết định tool
    model_generate: str = "gpt-4o"  # strong: sinh câu trả lời cuối
    model_judge: str = "gpt-4o-mini"  # judge: khác model_generate mặc định
    llm_temperature: float = Field(default=0.7, ge=0.0, le=2.0)

    # Agent loop — escape hatch chống loop vô hạn (bài học team 011:
    # luôn phải có một đường tới END dù LLM cứ đòi gọi tool mãi)
    agent_max_iterations: int = Field(default=8, ge=1, le=50)

    # Database & Cache
    database_url: str = "sqlite:///./data/app.db"
    redis_url: str = "redis://localhost:6379/0"

    # Vector Store
    chroma_persist_dir: str = "./data/chroma"

    # LinguaChat Internal AI Bridge (NestJS <-> Python AI Service)
    internal_api_secret: str = ""
    openrouter_api_key: str = ""
    openrouter_model: str = "openai/gpt-4o-mini"
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_fallback_model: str = "gemini-3.1-flash-lite"
    anthropic_api_key: str = ""
    default_translation_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = Field(default=1.5, ge=0.1, le=30.0)
    enable_external_mt_fallback: bool = True
    hitl_ttl_seconds: int = Field(default=1800, ge=60, le=86400)

    # 007-image-translation — OCR & image limits (specs/007-image-translation)
    # Batch LLM translation reuses llm_timeout_seconds (1.5s, constitution §II).
    ocr_engine: Literal["auto", "tesseract", "fixture", "none"] = "auto"
    tesseract_cmd: str = "tesseract"
    image_ocr_timeout_seconds: float = Field(default=2.5, ge=0.5, le=10.0)
    image_max_side_px: int = Field(default=2000, ge=500, le=4096)
    image_max_pixels: int = 40_000_000
    image_max_bytes: int = 5_242_880  # FR-019: 5 MB
    image_max_blocks: int = 50  # FR-019
    image_low_confidence: float = 0.6  # FR-019
    image_fixture_path: str = "eval/datasets/image_translation/ground_truth.yaml"


@lru_cache
def get_settings() -> Settings:
    return Settings()
