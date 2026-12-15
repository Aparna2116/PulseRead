"""Backend API tests with mocked GNews, Gemini/Groq, and MongoDB repository."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.db import DatabaseUnavailableError
from app.dependencies import get_ai_service, get_library_repo, get_mongo_manager, get_news_service
from app.main import create_app
from app.schemas import (
    Article,
    HistoryArticleItem,
    NewsCategory,
    PaginatedHistoryResponse,
    PaginatedSavedResponse,
    SavedArticleItem,
)
from app.services.ai_service import AIService
from app.services.news_service import GNewsService


class FakeMongoManager:
    def __init__(self, healthy: bool = True) -> None:
        self.healthy = healthy

    async def ping(self):
        return (True, None) if self.healthy else (False, "Connection refused")


class FakeLibraryRepo:
    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.saved: Dict[str, SavedArticleItem] = {}
        self.history: Dict[str, HistoryArticleItem] = {}

    async def list_saved(self, user_id: str, page: int = 1, page_size: int = 20):
        if self.fail:
            raise DatabaseUnavailableError("DB unavailable")
        items = list(self.saved.values())
        total = len(items)
        start = (page - 1) * page_size
        return PaginatedSavedResponse(
            page=page,
            page_size=page_size,
            total=total,
            total_pages=max(1, (total + page_size - 1) // page_size),
            has_next=start + page_size < total,
            has_prev=page > 1,
            items=items[start : start + page_size],
        )

    async def save_article(self, user_id: str, article: Article):
        if self.fail:
            raise DatabaseUnavailableError("DB unavailable")
        item = SavedArticleItem(article=article, saved_at=datetime.now(timezone.utc))
        self.saved[article.id] = item
        return item

    async def delete_saved(self, user_id: str, article_id: str) -> bool:
        if self.fail:
            raise DatabaseUnavailableError("DB unavailable")
        return self.saved.pop(article_id, None) is not None

    async def list_history(self, user_id: str, page: int = 1, page_size: int = 20):
        if self.fail:
            raise DatabaseUnavailableError("DB unavailable")
        items = list(self.history.values())
        total = len(items)
        start = (page - 1) * page_size
        return PaginatedHistoryResponse(
            page=page,
            page_size=page_size,
            total=total,
            total_pages=max(1, (total + page_size - 1) // page_size),
            has_next=start + page_size < total,
            has_prev=page > 1,
            items=items[start : start + page_size],
        )

    async def record_history(self, user_id: str, article: Article):
        if self.fail:
            raise DatabaseUnavailableError("DB unavailable")
        existing = self.history.get(article.id)
        count = existing.read_count + 1 if existing else 1
        item = HistoryArticleItem(
            article=article, last_read_at=datetime.now(timezone.utc), read_count=count
        )
        self.history[article.id] = item
        return item

    async def delete_history_item(self, user_id: str, article_id: str) -> bool:
        if self.fail:
            raise DatabaseUnavailableError("DB unavailable")
        return self.history.pop(article_id, None) is not None

    async def clear_history(self, user_id: str) -> int:
        if self.fail:
            raise DatabaseUnavailableError("DB unavailable")
        count = len(self.history)
        self.history.clear()
        return count


def _sample_article(cat: NewsCategory = "tech", suffix: str = "1") -> dict:
    return {
        "id": f"art-{cat}-{suffix}",
        "title": f"Sample {cat} headline {suffix}",
        "description": f"Summary for {cat} {suffix}",
        "content": f"Full snippet content for {cat} {suffix}",
        "url": f"https://example.com/{cat}/{suffix}",
        "image_url": f"https://example.com/img/{suffix}.jpg",
        "published_at": "2026-12-15T00:00:00Z",
        "source_name": "Example News",
        "source_url": "https://example.com",
        "category": cat,
    }


def test_news_feed_normalization_and_pagination():
    captured_params = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured_params.update(dict(request.url.params))
        return httpx.Response(
            200,
            json={
                "totalArticles": 25,
                "articles": [
                    {
                        "title": "Markets rally on tech earnings",
                        "description": "Stocks rose sharply.",
                        "content": "Full market details...",
                        "url": "https://news.example.com/finance-1",
                        "image": "https://news.example.com/img.png",
                        "publishedAt": "2026-12-15T01:00:00Z",
                        "source": {"name": "MarketWire", "url": "https://news.example.com"},
                    }
                ],
            },
        )

    transport = httpx.MockTransport(handler)
    mock_http = httpx.AsyncClient(transport=transport)
    settings = Settings(gnews_api_key="test-gnews-key", groq_api_key="", gemini_api_key="")

    app = create_app()
    app.dependency_overrides[get_news_service] = lambda: GNewsService(settings, mock_http)

    with TestClient(app) as client:
        resp = client.get("/api/news?category=finance&page=2&page_size=10&q=earnings")
        assert resp.status_code == 200
        data = resp.json()
        assert captured_params["category"] == "business"
        assert captured_params["page"] == "2"
        assert captured_params["q"] == "earnings"
        assert data["category"] == "finance"
        assert data["total_articles"] == 25
        assert data["total_pages"] == 3
        assert data["has_prev"] is True
        assert data["has_next"] is True
        assert len(data["articles"]) == 1
        assert data["articles"][0]["source_name"] == "MarketWire"


def test_news_missing_key_returns_503():
    settings = Settings(gnews_api_key="")
    app = create_app()
    app.dependency_overrides[get_news_service] = lambda: GNewsService(settings)

    with TestClient(app) as client:
        resp = client.get("/api/news?category=tech")
        assert resp.status_code == 503
        assert "GNEWS_API_KEY" in resp.json()["detail"]


def test_ai_vibe_check_qa_and_briefing_with_groq_fallback():
    def groq_handler(request: httpx.Request) -> httpx.Response:
        body = request.read().decode("utf-8")
        if "Vibe Check" in body:
            content = (
                '{"bullets": ["Point one", "Point two", "Point three"], '
                '"vibe_label": "Sharp Momentum", "sentiment": "bullish"}'
            )
        elif "Daily Briefing" in body:
            content = (
                '{"headline": "Morning Pulse", "summary": "Tech leads your feed today.", '
                '"sections": [{"category": "tech", "takeaway": "AI chips surge.", '
                '"highlighted_titles": ["Sample tech headline 1"]}]}'
            )
        else:
            content = "According to the article, the main impact is faster inference."

        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": content}}]},
        )

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(groq_handler))
    settings = Settings(gemini_api_key="", groq_api_key="test-groq-key")

    def news_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "totalArticles": 1,
                "articles": [
                    {
                        "title": "Sample tech headline 1",
                        "description": "AI chips surge",
                        "content": "Details",
                        "url": "https://example.com/tech/1",
                        "publishedAt": "2026-12-15T01:00:00Z",
                        "source": {"name": "TechDaily"},
                    }
                ],
            },
        )

    news_http = httpx.AsyncClient(transport=httpx.MockTransport(news_handler))
    news_settings = Settings(gnews_api_key="test-gnews-key")
    repo = FakeLibraryRepo()
    repo.history["art-tech-1"] = HistoryArticleItem(
        article=Article(**_sample_article("tech", "1")),
        last_read_at=datetime.now(timezone.utc),
        read_count=2,
    )

    app = create_app()
    app.dependency_overrides[get_ai_service] = lambda: AIService(settings, mock_http)
    app.dependency_overrides[get_news_service] = lambda: GNewsService(news_settings, news_http)
    app.dependency_overrides[get_library_repo] = lambda: repo

    with TestClient(app) as client:
        vibe = client.post(
            "/api/ai/vibe-check",
            json={
                "article_id": "art-tech-1",
                "title": "Sample tech headline 1",
                "description": "AI chips surge",
                "content": "Details",
                "source_name": "TechDaily",
                "category": "tech",
            },
        )
        assert vibe.status_code == 200
        assert len(vibe.json()["bullets"]) == 3
        assert vibe.json()["provider"] == "groq"

        qa = client.post(
            "/api/ai/qa",
            json={
                "article": _sample_article("tech", "1"),
                "question": "What is the main impact?",
                "history": [],
            },
        )
        assert qa.status_code == 200
        assert "faster inference" in qa.json()["answer"]

        briefing = client.post("/api/ai/daily-briefing", json={})
        assert briefing.status_code == 200
        b_data = briefing.json()
        assert b_data["headline"] == "Morning Pulse"
        assert b_data["based_on_history_count"] == 1
        assert b_data["inferred_interests"][0] == "tech"


def test_library_saved_and_history_crud_and_health():
    repo = FakeLibraryRepo()
    app = create_app()
    app.dependency_overrides[get_library_repo] = lambda: repo
    app.dependency_overrides[get_mongo_manager] = lambda: FakeMongoManager(healthy=True)

    article = _sample_article("sports", "99")
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["mongodb_connected"] is True

        saved_resp = client.post("/api/library/saved", json=article)
        assert saved_resp.status_code == 201

        list_saved = client.get("/api/library/saved")
        assert list_saved.status_code == 200
        assert list_saved.json()["total"] == 1

        del_saved = client.delete(f"/api/library/saved/{article['id']}")
        assert del_saved.status_code == 200

        hist1 = client.post("/api/library/history", json=article)
        assert hist1.status_code == 201
        assert hist1.json()["read_count"] == 1

        hist2 = client.post("/api/library/history", json=article)
        assert hist2.status_code == 201
        assert hist2.json()["read_count"] == 2

        cleared = client.delete("/api/library/history")
        assert cleared.status_code == 200
        assert cleared.json()["deleted_count"] == 1


def test_ai_feed_chat_and_local_extractive_fallback():
    settings = Settings(gemini_api_key="", groq_api_key="")
    repo = FakeLibraryRepo()
    app = create_app()
    app.dependency_overrides[get_ai_service] = lambda: AIService(settings)
    app.dependency_overrides[get_library_repo] = lambda: repo

    article = _sample_article("tech", "7")
    with TestClient(app) as client:
        vibe = client.post(
            "/api/ai/vibe-check",
            json={
                "article_id": article["id"],
                "title": article["title"],
                "description": article["description"],
                "content": article["content"],
                "source_name": article["source_name"],
                "category": "tech",
            },
        )
        assert vibe.status_code == 200
        assert vibe.json()["provider"] == "local"
        assert len(vibe.json()["bullets"]) == 3

        chat = client.post(
            "/api/ai/chat",
            json={
                "message": "Summarize the top story",
                "category": "tech",
                "articles": [article],
                "history": [],
            },
        )
        assert chat.status_code == 200
        assert chat.json()["provider"] == "local"
        assert len(chat.json()["referenced_titles"]) == 1
