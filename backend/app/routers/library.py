"""MongoDB-backed saved articles and reading history endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from app.db import DatabaseUnavailableError, LibraryRepository
from app.dependencies import get_library_repo, get_user_id
from app.schemas import (
    Article,
    HistoryArticleItem,
    PaginatedHistoryResponse,
    PaginatedSavedResponse,
    SavedArticleItem,
)

router = APIRouter(prefix="/api/library", tags=["library"])


@router.get("/saved", response_model=PaginatedSavedResponse)
async def list_saved_articles(
    page: int = Query(1, ge=1, le=100),
    page_size: int = Query(20, ge=1, le=50),
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
) -> PaginatedSavedResponse:
    """List saved articles for the active user."""
    try:
        return await repo.list_saved(user_id=user_id, page=page, page_size=page_size)
    except DatabaseUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/saved", response_model=SavedArticleItem, status_code=201)
async def save_article(
    article: Article,
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
) -> SavedArticleItem:
    """Save an article to the user's library (idempotent)."""
    try:
        return await repo.save_article(user_id=user_id, article=article)
    except DatabaseUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.delete("/saved/{article_id}")
async def delete_saved_article(
    article_id: str,
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
) -> dict:
    """Remove an article from the user's saved library."""
    try:
        removed = await repo.delete_saved(user_id=user_id, article_id=article_id)
    except DatabaseUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if not removed:
        raise HTTPException(status_code=404, detail="Saved article not found.")
    return {"removed": True, "article_id": article_id}


@router.get("/history", response_model=PaginatedHistoryResponse)
async def list_reading_history(
    page: int = Query(1, ge=1, le=100),
    page_size: int = Query(20, ge=1, le=50),
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
) -> PaginatedHistoryResponse:
    """List reading history ordered by most recently read."""
    try:
        return await repo.list_history(user_id=user_id, page=page, page_size=page_size)
    except DatabaseUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/history", response_model=HistoryArticleItem, status_code=201)
async def record_reading_history(
    article: Article,
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
) -> HistoryArticleItem:
    """Record or update an article view in the user's reading history."""
    try:
        return await repo.record_history(user_id=user_id, article=article)
    except DatabaseUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.delete("/history/{article_id}")
async def delete_history_item(
    article_id: str,
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
) -> dict:
    """Delete a single entry from reading history."""
    try:
        removed = await repo.delete_history_item(user_id=user_id, article_id=article_id)
    except DatabaseUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if not removed:
        raise HTTPException(status_code=404, detail="History entry not found.")
    return {"removed": True, "article_id": article_id}


@router.delete("/history")
async def clear_reading_history(
    user_id: str = Depends(get_user_id),
    repo: LibraryRepository = Depends(get_library_repo),
) -> dict:
    """Clear all reading history for the active user."""
    try:
        deleted_count = await repo.clear_history(user_id=user_id)
        return {"cleared": True, "deleted_count": deleted_count}
    except DatabaseUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
