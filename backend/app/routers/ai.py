"""AI feature endpoints: Vibe Check, Article Q&A, and Personalized Daily Briefing."""

from __future__ import annotations

import asyncio
import logging
from collections import Counter
from typing import Dict, List

from fastapi import APIRouter, Body, Depends, HTTPException

from app.db import DatabaseUnavailableError, LibraryRepository
from app.dependencies import get_ai_service, get_library_repo, get_news_service, get_user_id
from app.schemas import (
    Article,
    ArticleQARequest,
    ArticleQAResponse,
    DailyBriefingRequest,
    DailyBriefingResponse,
    FeedChatRequest,
    FeedChatResponse,
    NewsCategory,
    VibeCheckRequest,
    VibeCheckResponse,
)
from app.services.ai_service import AIService, AIServiceUnavailableError
from app.services.news_service import GNewsService, NewsConfigurationError, NewsUpstreamError

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ai", tags=["ai"])

ALL_CATEGORIES: List[NewsCategory] = ["tech", "finance", "global", "sports"]


@router.post("/vibe-check", response_model=VibeCheckResponse)
async def create_vibe_check(
    payload: VibeCheckRequest,
    ai_service: AIService = Depends(get_ai_service),
) -> VibeCheckResponse:
    """Generate a 3-bullet Vibe Check summary for an article."""
    try:
        return await ai_service.generate_vibe_check(payload)
    except AIServiceUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/qa", response_model=ArticleQAResponse)
async def article_qa(
    payload: ArticleQARequest,
    ai_service: AIService = Depends(get_ai_service),
) -> ArticleQAResponse:
    """Answer a question grounded in a specific news article."""
    try:
        return await ai_service.answer_article_question(payload)
    except AIServiceUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/chat", response_model=FeedChatResponse)
async def feed_chat(
    payload: FeedChatRequest,
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
    news_service: GNewsService = Depends(get_news_service),
    ai_service: AIService = Depends(get_ai_service),
) -> FeedChatResponse:
    """PulseBot multi-article news concierge grounded in active feed and user library."""
    saved_titles: List[str] = []
    history_titles: List[str] = []
    try:
        saved_res = await repo.list_saved(user_id=user_id, page=1, page_size=8)
        history_res = await repo.list_history(user_id=user_id, page=1, page_size=8)
        saved_titles = [item.article.title for item in saved_res.items]
        history_titles = [item.article.title for item in history_res.items]
    except DatabaseUnavailableError as exc:
        logger.warning("MongoDB unavailable during PulseBot chat: %s", exc)

    articles = list(payload.articles)
    if not articles:
        try:
            feed = await news_service.fetch_feed(category=payload.category, page=1, page_size=8)
            articles = feed.articles
        except (NewsConfigurationError, NewsUpstreamError) as exc:
            logger.warning("Could not fetch fallback articles for PulseBot chat: %s", exc)

    enriched_payload = payload.model_copy(update={"articles": articles})
    try:
        return await ai_service.chat_with_news(
            payload=enriched_payload,
            saved_titles=saved_titles,
            history_titles=history_titles,
        )
    except AIServiceUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/daily-briefing", response_model=DailyBriefingResponse)
async def daily_briefing(
    payload: DailyBriefingRequest = Body(default_factory=DailyBriefingRequest),
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
    news_service: GNewsService = Depends(get_news_service),
    ai_service: AIService = Depends(get_ai_service),
) -> DailyBriefingResponse:
    """Generate a personalized Daily Briefing using reading history, saved articles, and live headlines."""
    history_items = []
    saved_items = []
    try:
        history_res = await repo.list_history(user_id=user_id, page=1, page_size=15)
        saved_res = await repo.list_saved(user_id=user_id, page=1, page_size=10)
        history_items = history_res.items
        saved_items = saved_res.items
    except DatabaseUnavailableError as exc:
        logger.warning("MongoDB unavailable during daily briefing personalization: %s", exc)

    inferred_interests = _infer_categories(
        focus_categories=payload.focus_categories,
        history_articles=[item.article for item in history_items],
        saved_articles=[item.article for item in saved_items],
    )

    articles_by_cat: Dict[NewsCategory, List[Article]] = {}
    fetch_tasks = [
        news_service.fetch_feed(category=cat, page=1, page_size=5)
        for cat in inferred_interests
    ]
    results = await asyncio.gather(*fetch_tasks, return_exceptions=True)

    news_config_error: str | None = None
    for cat, result in zip(inferred_interests, results):
        if isinstance(result, NewsConfigurationError):
            news_config_error = str(result)
        elif isinstance(result, NewsUpstreamError):
            logger.warning("Failed to fetch %s headlines for briefing: %s", cat, result)
        elif isinstance(result, Exception):
            logger.warning("Unexpected error fetching %s headlines: %s", cat, result)
        else:
            articles_by_cat[cat] = result.articles

    # Fallback to user's saved/history articles if live feed fetch produced nothing
    if not any(articles_by_cat.values()):
        combined = [item.article for item in saved_items] + [item.article for item in history_items]
        for article in combined:
            articles_by_cat.setdefault(article.category, []).append(article)

    if not any(articles_by_cat.values()):
        detail = news_config_error or "No headlines or reading history available to build a briefing."
        raise HTTPException(status_code=503, detail=detail)

    try:
        return await ai_service.generate_daily_briefing(
            inferred_interests=inferred_interests,
            recent_articles_by_cat=articles_by_cat,
            history_titles=[item.article.title for item in history_items],
            saved_titles=[item.article.title for item in saved_items],
            history_count=len(history_items),
            saved_count=len(saved_items),
        )
    except AIServiceUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _infer_categories(
    focus_categories: List[NewsCategory] | None,
    history_articles: List[Article],
    saved_articles: List[Article],
) -> List[NewsCategory]:
    """Determine prioritized news categories from explicit choice, saved items, and reading history."""
    if focus_categories:
        seen: List[NewsCategory] = []
        for cat in focus_categories:
            if cat not in seen:
                seen.append(cat)
        return seen

    scores: Counter[NewsCategory] = Counter()
    for article in saved_articles:
        scores[article.category] += 2
    for article in history_articles:
        scores[article.category] += 1

    if not scores:
        return list(ALL_CATEGORIES)

    ranked = [cat for cat, _ in scores.most_common()]
    # Include remaining categories if user has narrow history so briefing stays well-rounded
    for cat in ALL_CATEGORIES:
        if cat not in ranked and len(ranked) < 3:
            ranked.append(cat)
    return ranked
