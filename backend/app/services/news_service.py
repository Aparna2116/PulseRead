"""GNews API async client and article normalization service."""

from __future__ import annotations

import hashlib
import math
from typing import Dict, List, Optional

import httpx

from app.config import Settings
from app.schemas import Article, NewsCategory, PaginatedArticlesResponse

GNEWS_CATEGORY_MAP: Dict[NewsCategory, str] = {
    "tech": "technology",
    "finance": "business",
    "global": "world",
    "sports": "sports",
}


class NewsConfigurationError(Exception):
    """Raised when GNEWS_API_KEY is missing or invalid."""


class NewsUpstreamError(Exception):
    """Raised when GNews API returns an error or times out."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def make_article_id(url: str) -> str:
    """Create a deterministic, URL-safe ID for a news article."""
    return hashlib.sha256(url.encode("utf-8")).hexdigest()[:24]


def normalize_article(raw: dict, category: NewsCategory) -> Optional[Article]:
    """Normalize a raw GNews article dict into PulseRead's Article schema."""
    url = (raw.get("url") or "").strip()
    title = (raw.get("title") or "").strip()
    if not url or not title:
        return None

    source = raw.get("source") or {}
    source_name = (source.get("name") or "Unknown Source").strip()
    source_url = source.get("url")
    published_at = (raw.get("publishedAt") or "").strip()

    return Article(
        id=make_article_id(url),
        title=title,
        description=(raw.get("description") or "").strip(),
        content=(raw.get("content") or "").strip(),
        url=url,
        image_url=raw.get("image") or None,
        published_at=published_at,
        source_name=source_name,
        source_url=source_url,
        category=category,
    )


class GNewsService:
    """Async client for fetching and normalizing GNews feeds."""

    def __init__(self, settings: Settings, http_client: Optional[httpx.AsyncClient] = None) -> None:
        self._settings = settings
        self._http_client = http_client

    async def fetch_feed(
        self,
        category: NewsCategory,
        page: int = 1,
        page_size: int = 10,
        query: Optional[str] = None,
    ) -> PaginatedArticlesResponse:
        """Fetch paginated, normalized articles for a category and optional search query."""
        api_key = self._settings.gnews_api_key.strip()
        if not api_key or api_key == "your_gnews_api_key_here":
            raise NewsConfigurationError(
                "GNEWS_API_KEY is not configured. Add a valid key to your .env file."
            )

        gnews_category = GNEWS_CATEGORY_MAP[category]
        params: Dict[str, str | int] = {
            "category": gnews_category,
            "lang": self._settings.gnews_language,
            "max": page_size,
            "page": page,
            "apikey": api_key,
        }
        if self._settings.gnews_country.strip():
            params["country"] = self._settings.gnews_country.strip()
        if query and query.strip():
            params["q"] = query.strip()

        endpoint = f"{self._settings.gnews_base_url.rstrip('/')}/top-headlines"
        payload = await self._request_gnews(endpoint, params)

        raw_articles = payload.get("articles") or []
        articles: List[Article] = []
        seen_ids = set()
        for item in raw_articles:
            normalized = normalize_article(item, category)
            if normalized and normalized.id not in seen_ids:
                seen_ids.add(normalized.id)
                articles.append(normalized)

        total_articles = int(payload.get("totalArticles") or len(articles))
        total_pages = max(1, math.ceil(total_articles / page_size)) if total_articles > 0 else 1

        return PaginatedArticlesResponse(
            category=category,
            query=query.strip() if query and query.strip() else None,
            page=page,
            page_size=page_size,
            total_articles=total_articles,
            total_pages=total_pages,
            has_next=page < total_pages and len(articles) > 0,
            has_prev=page > 1,
            articles=articles,
        )

    async def _request_gnews(self, endpoint: str, params: Dict[str, str | int]) -> dict:
        """Execute async HTTP GET request against GNews with error translation."""
        client = self._http_client
        should_close = False
        if client is None:
            client = httpx.AsyncClient(timeout=self._settings.http_timeout_seconds)
            should_close = True

        try:
            response = await client.get(endpoint, params=params)
        except httpx.TimeoutException as exc:
            raise NewsUpstreamError("GNews API request timed out.", status_code=504) from exc
        except httpx.HTTPError as exc:
            raise NewsUpstreamError(f"GNews network error: {exc}", status_code=502) from exc
        finally:
            if should_close:
                await client.aclose()

        if response.status_code == 401 or response.status_code == 403:
            raise NewsConfigurationError(
                "GNews API rejected the API key or requested a feature unavailable on the current plan."
            )
        if response.status_code == 429:
            raise NewsUpstreamError(
                "GNews API rate limit reached. Please wait a moment and try again.",
                status_code=429,
            )
        if response.status_code >= 400:
            detail = self._extract_error_message(response)
            raise NewsUpstreamError(
                f"GNews API error ({response.status_code}): {detail}",
                status_code=502,
            )

        return response.json()

    @staticmethod
    def _extract_error_message(response: httpx.Response) -> str:
        try:
            data = response.json()
            errors = data.get("errors")
            if isinstance(errors, list) and errors:
                return "; ".join(str(e) for e in errors)
            if isinstance(errors, dict):
                return "; ".join(f"{k}: {v}" for k, v in errors.items())
            return data.get("message") or response.text
        except ValueError:
            return response.text or "Unknown upstream error"
