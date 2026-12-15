"""Health check endpoint."""

from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.db import MongoManager
from app.dependencies import get_ai_service, get_mongo_manager
from app.schemas import HealthResponse
from app.services.ai_service import AIService

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check(
    settings: Settings = Depends(get_settings),
    mongo_manager: MongoManager = Depends(get_mongo_manager),
    ai_service: AIService = Depends(get_ai_service),
) -> HealthResponse:
    """Report MongoDB connectivity and provider configuration status."""
    mongo_ok, mongo_err = await mongo_manager.ping()
    gnews_ok = bool(
        settings.gnews_api_key.strip()
        and settings.gnews_api_key.strip() != "your_gnews_api_key_here"
    )
    return HealthResponse(
        status="ok" if mongo_ok else "degraded",
        mongodb_connected=mongo_ok,
        mongodb_error=mongo_err,
        gnews_configured=gnews_ok,
        gemini_configured=ai_service.gemini_enabled,
        groq_configured=ai_service.groq_enabled,
    )
