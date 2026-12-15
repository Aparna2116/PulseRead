"""PulseRead FastAPI application entrypoint."""

from __future__ import annotations

from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import MongoManager
from app.routers import ai, health, library, news


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage shared HTTP client and MongoDB Motor lifecycle."""
    settings = get_settings()
    http_client = httpx.AsyncClient(timeout=settings.http_timeout_seconds)
    mongo_manager = MongoManager(settings=settings)
    await mongo_manager.connect()

    app.state.http_client = http_client
    app.state.mongo_manager = mongo_manager
    try:
        yield
    finally:
        await http_client.aclose()
        await mongo_manager.close()


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description="PulseRead API for GNews feeds, Gemini Vibe Checks, Article Q&A, Daily Briefings, and MongoDB persistence.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router)
    app.include_router(news.router)
    app.include_router(ai.router)
    app.include_router(library.router)

    return app


app = create_app()
