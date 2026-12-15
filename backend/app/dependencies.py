"""FastAPI dependency providers for shared services and repositories."""

from __future__ import annotations

from fastapi import Header, Request

from app.config import Settings, get_settings
from app.db import LibraryRepository, MongoManager
from app.services.ai_service import AIService
from app.services.news_service import GNewsService


def get_user_id(x_user_id: str | None = Header(default=None, alias="X-User-Id")) -> str:
    """Resolve user identifier from optional X-User-Id header, defaulting to 'default'."""
    cleaned = (x_user_id or "").strip()
    return cleaned[:64] if cleaned else "default"


def get_mongo_manager(request: Request) -> MongoManager:
    """Return the application's MongoManager stored on app.state."""
    return request.app.state.mongo_manager


def get_library_repo(request: Request) -> LibraryRepository:
    """Return a LibraryRepository backed by the active MongoManager."""
    return LibraryRepository(request.app.state.mongo_manager)


def get_news_service(request: Request) -> GNewsService:
    """Return GNewsService using shared HTTP client and settings."""
    settings: Settings = get_settings()
    return GNewsService(settings=settings, http_client=request.app.state.http_client)


def get_ai_service(request: Request) -> AIService:
    """Return AIService using shared HTTP client and settings."""
    settings: Settings = get_settings()
    return AIService(settings=settings, http_client=request.app.state.http_client)
