"""MongoDB persistence layer using Motor (MongoDB Atlas-compatible)."""

from __future__ import annotations

import logging
import math
from datetime import datetime, timezone
from typing import Any, Optional, Tuple

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING
from pymongo.errors import PyMongoError

from app.config import Settings
from app.schemas import (
    Article,
    HistoryArticleItem,
    PaginatedHistoryResponse,
    PaginatedSavedResponse,
    SavedArticleItem,
)

logger = logging.getLogger(__name__)


class DatabaseUnavailableError(Exception):
    """Raised when MongoDB cannot be reached or fails an operation."""


class MongoManager:
    """Manages the Motor client lifecycle and index initialization."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self.client: Optional[AsyncIOMotorClient] = None
        self.db: Optional[AsyncIOMotorDatabase] = None
        self._indexes_ready = False

    async def connect(self) -> None:
        """Initialize the Motor client and attempt to create indexes."""
        self.client = AsyncIOMotorClient(
            self._settings.mongodb_uri,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
        )
        self.db = self.client[self._settings.mongodb_db_name]
        try:
            await self.ensure_indexes()
        except PyMongoError as exc:
            logger.warning("MongoDB unavailable during startup (will retry on demand): %s", exc)

    async def close(self) -> None:
        """Close the Motor client."""
        if self.client is not None:
            self.client.close()
            self.client = None
            self.db = None
            self._indexes_ready = False

    async def ensure_indexes(self) -> None:
        """Ensure required compound indexes exist for saved articles and reading history."""
        if self.db is None or self._indexes_ready:
            return
        saved = self.db["saved_articles"]
        history = self.db["reading_history"]

        await saved.create_index(
            [("user_id", ASCENDING), ("article_id", ASCENDING)],
            unique=True,
            name="uniq_user_saved_article",
        )
        await saved.create_index(
            [("user_id", ASCENDING), ("saved_at", DESCENDING)],
            name="idx_user_saved_at",
        )
        await history.create_index(
            [("user_id", ASCENDING), ("article_id", ASCENDING)],
            unique=True,
            name="uniq_user_history_article",
        )
        await history.create_index(
            [("user_id", ASCENDING), ("last_read_at", DESCENDING)],
            name="idx_user_last_read_at",
        )
        self._indexes_ready = True

    async def ping(self) -> Tuple[bool, Optional[str]]:
        """Check MongoDB connectivity."""
        if self.client is None:
            return False, "MongoDB client not initialized"
        try:
            await self.client.admin.command("ping")
            await self.ensure_indexes()
            return True, None
        except PyMongoError as exc:
            return False, str(exc)

    def get_database(self) -> AsyncIOMotorDatabase:
        """Return active database handle or raise DatabaseUnavailableError."""
        if self.db is None:
            raise DatabaseUnavailableError("MongoDB is not initialized.")
        return self.db


class LibraryRepository:
    """CRUD operations for saved articles and reading history."""

    def __init__(self, manager: MongoManager) -> None:
        self._manager = manager

    async def _collections(self) -> Tuple[Any, Any]:
        db = self._manager.get_database()
        try:
            await self._manager.ensure_indexes()
        except PyMongoError as exc:
            raise DatabaseUnavailableError(f"Unable to reach MongoDB: {exc}") from exc
        return db["saved_articles"], db["reading_history"]

    async def list_saved(
        self, user_id: str, page: int = 1, page_size: int = 20
    ) -> PaginatedSavedResponse:
        saved_col, _ = await self._collections()
        query = {"user_id": user_id}
        try:
            total = await saved_col.count_documents(query)
            skip = (page - 1) * page_size
            cursor = (
                saved_col.find(query, {"_id": 0})
                .sort("saved_at", DESCENDING)
                .skip(skip)
                .limit(page_size)
            )
            docs = await cursor.to_list(length=page_size)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(f"Failed to read saved articles: {exc}") from exc

        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        items = [
            SavedArticleItem(article=Article(**doc["article"]), saved_at=doc["saved_at"])
            for doc in docs
        ]
        return PaginatedSavedResponse(
            page=page,
            page_size=page_size,
            total=total,
            total_pages=total_pages,
            has_next=page < total_pages and total > 0,
            has_prev=page > 1,
            items=items,
        )

    async def save_article(self, user_id: str, article: Article) -> SavedArticleItem:
        saved_col, _ = await self._collections()
        now = datetime.now(timezone.utc)
        try:
            await saved_col.update_one(
                {"user_id": user_id, "article_id": article.id},
                {
                    "$set": {"article": article.model_dump()},
                    "$setOnInsert": {"saved_at": now, "user_id": user_id, "article_id": article.id},
                },
                upsert=True,
            )
            doc = await saved_col.find_one(
                {"user_id": user_id, "article_id": article.id}, {"_id": 0}
            )
        except PyMongoError as exc:
            raise DatabaseUnavailableError(f"Failed to save article: {exc}") from exc

        saved_at = doc["saved_at"] if doc else now
        return SavedArticleItem(article=article, saved_at=saved_at)

    async def delete_saved(self, user_id: str, article_id: str) -> bool:
        saved_col, _ = await self._collections()
        try:
            result = await saved_col.delete_one({"user_id": user_id, "article_id": article_id})
            return result.deleted_count > 0
        except PyMongoError as exc:
            raise DatabaseUnavailableError(f"Failed to remove saved article: {exc}") from exc

    async def list_history(
        self, user_id: str, page: int = 1, page_size: int = 20
    ) -> PaginatedHistoryResponse:
        _, history_col = await self._collections()
        query = {"user_id": user_id}
        try:
            total = await history_col.count_documents(query)
            skip = (page - 1) * page_size
            cursor = (
                history_col.find(query, {"_id": 0})
                .sort("last_read_at", DESCENDING)
                .skip(skip)
                .limit(page_size)
            )
            docs = await cursor.to_list(length=page_size)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(f"Failed to read history: {exc}") from exc

        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        items = [
            HistoryArticleItem(
                article=Article(**doc["article"]),
                last_read_at=doc["last_read_at"],
                read_count=doc.get("read_count", 1),
            )
            for doc in docs
        ]
        return PaginatedHistoryResponse(
            page=page,
            page_size=page_size,
            total=total,
            total_pages=total_pages,
            has_next=page < total_pages and total > 0,
            has_prev=page > 1,
            items=items,
        )

    async def record_history(self, user_id: str, article: Article) -> HistoryArticleItem:
        _, history_col = await self._collections()
        now = datetime.now(timezone.utc)
        try:
            await history_col.update_one(
                {"user_id": user_id, "article_id": article.id},
                {
                    "$set": {
                        "article": article.model_dump(),
                        "last_read_at": now,
                    },
                    "$inc": {"read_count": 1},
                    "$setOnInsert": {"user_id": user_id, "article_id": article.id},
                },
                upsert=True,
            )
            doc = await history_col.find_one(
                {"user_id": user_id, "article_id": article.id}, {"_id": 0}
            )
        except PyMongoError as exc:
            raise DatabaseUnavailableError(f"Failed to record reading history: {exc}") from exc

        return HistoryArticleItem(
            article=article,
            last_read_at=doc["last_read_at"] if doc else now,
            read_count=doc.get("read_count", 1) if doc else 1,
        )

    async def delete_history_item(self, user_id: str, article_id: str) -> bool:
        _, history_col = await self._collections()
        try:
            result = await history_col.delete_one({"user_id": user_id, "article_id": article_id})
            return result.deleted_count > 0
        except PyMongoError as exc:
            raise DatabaseUnavailableError(f"Failed to delete history entry: {exc}") from exc

    async def clear_history(self, user_id: str) -> int:
        _, history_col = await self._collections()
        try:
            result = await history_col.delete_many({"user_id": user_id})
            return int(result.deleted_count)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(f"Failed to clear reading history: {exc}") from exc
