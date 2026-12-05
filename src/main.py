from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.api.internal_routes import internal_router
from src.config import get_settings
from src.services.ocr import OcrUnavailableError, get_ocr_engine

try:
    from src.api.routes import router as legacy_router
except ImportError:  # pragma: no cover
    legacy_router = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    print(f"Starting {settings.app_name} in {settings.app_env} mode")
    if settings.app_env != "test":
        try:
            from src.services.bridge_store import bridge_store
            await bridge_store._get_redis()
            await bridge_store._get_pg_pool()
        except Exception:
            pass
    yield
    print("Shutting down...")


app = FastAPI(
    title="LinguaChat AI Service",
    description="Realtime Multilingual Chat Translation & Post-Analysis Agent (LangGraph)",
    version="2.0.0",
    lifespan=lifespan,
)

settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins.split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if legacy_router is not None:
    app.include_router(legacy_router, prefix="/api/v1")
app.include_router(internal_router, prefix="/internal/v1")


@app.get("/health")
async def health():
    # 007 T065: lets Render/Docker spot a missing Tesseract ("none") without failing the probe.
    try:
        ocr_engine = get_ocr_engine().engine_name
    except OcrUnavailableError:
        ocr_engine = "none"
    return {"status": "ok", "env": settings.app_env, "ocr_engine": ocr_engine}
