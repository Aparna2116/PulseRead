"""News feed endpoints backed by GNews API."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.dependencies import get_news_service
from app.schemas import NewsCategory, PaginatedArticlesResponse
from app.services.news_service import GNewsService, NewsConfigurationError, NewsUpstreamError

router = APIRouter(prefix="/api/news", tags=["news"])


@router.get("", response_model=PaginatedArticlesResponse)
async def get_news_feed(
    category: NewsCategory = Query("tech", description="News feed category"),
    page: int = Query(1, ge=1, le=100, description="1-based page number"),
    page_size: int = Query(10, ge=1, le=20, description="Articles per page"),
    q: Optional[str] = Query(None, max_length=120, description="Optional search filter"),
    news_service: GNewsService = Depends(get_news_service),
) -> PaginatedArticlesResponse:
    """Fetch normalized, paginated news for Tech, Finance, Global, or Sports."""
    try:
        return await news_service.fetch_feed(
            category=category,
            page=page,
            page_size=page_size,
            query=q,
        )
    except NewsConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except NewsUpstreamError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
