"""Pydantic schemas shared across PulseRead API endpoints."""

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

NewsCategory = Literal["tech", "finance", "global", "sports"]
AIProvider = Literal["gemini", "groq", "local"]


class Article(BaseModel):
    """Normalized news article returned by GNews and persisted in MongoDB."""

    id: str = Field(..., description="Deterministic article identifier derived from URL")
    title: str
    description: str = ""
    content: str = ""
    url: str
    image_url: Optional[str] = None
    published_at: str
    source_name: str
    source_url: Optional[str] = None
    category: NewsCategory


class PaginatedArticlesResponse(BaseModel):
    """Paginated normalized news feed response."""

    category: NewsCategory
    query: Optional[str] = None
    page: int
    page_size: int
    total_articles: int
    total_pages: int
    has_next: bool
    has_prev: bool
    articles: List[Article]


class VibeCheckRequest(BaseModel):
    """Request payload for generating a 3-bullet Vibe Check summary."""

    article_id: str
    title: str
    description: str = ""
    content: str = ""
    source_name: str = ""
    category: NewsCategory = "tech"


class VibeCheckResponse(BaseModel):
    """Three-bullet Vibe Check summary with tone classification."""

    article_id: str
    bullets: List[str] = Field(..., min_length=3, max_length=3)
    vibe_label: str
    sentiment: Literal["bullish", "bearish", "neutral", "urgent", "analytical"] = "neutral"
    provider: AIProvider
    model: str


class QAMessage(BaseModel):
    """Single message in an article Q&A conversation."""

    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=2000)


class ArticleQARequest(BaseModel):
    """Request payload for asking a question grounded in an article."""

    article: Article
    question: str = Field(..., min_length=2, max_length=500)
    history: List[QAMessage] = Field(default_factory=list)


class ArticleQAResponse(BaseModel):
    """Grounded AI answer for an article question."""

    article_id: str
    question: str
    answer: str
    provider: AIProvider
    model: str


class DailyBriefingRequest(BaseModel):
    """Request payload for a personalized Daily Briefing."""

    focus_categories: Optional[List[NewsCategory]] = None


class BriefingSection(BaseModel):
    """Single category section within a Daily Briefing."""

    category: NewsCategory
    takeaway: str
    highlighted_titles: List[str] = Field(default_factory=list)


class DailyBriefingResponse(BaseModel):
    """Personalized Daily Briefing generated from user history and fresh headlines."""

    headline: str
    summary: str
    sections: List[BriefingSection]
    inferred_interests: List[NewsCategory]
    based_on_history_count: int
    based_on_saved_count: int
    generated_at: datetime
    provider: AIProvider
    model: str


class FeedChatRequest(BaseModel):
    """Request payload for PulseBot multi-article feed & library chat."""

    message: str = Field(..., min_length=2, max_length=600)
    category: NewsCategory = "tech"
    articles: List[Article] = Field(default_factory=list)
    history: List[QAMessage] = Field(default_factory=list)


class FeedChatResponse(BaseModel):
    """Response from PulseBot grounded in feed articles and user library."""

    reply: str
    referenced_titles: List[str] = Field(default_factory=list)
    provider: AIProvider
    model: str


class SavedArticleItem(BaseModel):
    """Article persisted in the user's saved list."""

    article: Article
    saved_at: datetime


class HistoryArticleItem(BaseModel):
    """Article persisted in the user's reading history."""

    article: Article
    last_read_at: datetime
    read_count: int = 1


class PaginatedSavedResponse(BaseModel):
    """Paginated saved articles response."""

    page: int
    page_size: int
    total: int
    total_pages: int
    has_next: bool
    has_prev: bool
    items: List[SavedArticleItem]


class PaginatedHistoryResponse(BaseModel):
    """Paginated reading history response."""

    page: int
    page_size: int
    total: int
    total_pages: int
    has_next: bool
    has_prev: bool
    items: List[HistoryArticleItem]


class HealthResponse(BaseModel):
    """Service health and provider configuration summary."""

    status: Literal["ok", "degraded"]
    mongodb_connected: bool
    mongodb_error: Optional[str] = None
    gnews_configured: bool
    gemini_configured: bool
    groq_configured: bool
