"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
_LOCAL_ENV = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    """Runtime settings for PulseRead backend."""

    model_config = SettingsConfigDict(
        env_file=(str(_LOCAL_ENV), str(_ROOT_ENV), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "PulseRead API"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    http_timeout_seconds: float = 15.0

    # News (GNews API)
    gnews_api_key: str = ""
    gnews_base_url: str = "https://gnews.io/api/v4"
    gnews_language: str = "en"
    gnews_country: str = ""

    # Primary AI (Google Gemini)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    # Optional AI Fallback (Groq)
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    groq_base_url: str = "https://api.groq.com/openai/v1"

    # MongoDB / MongoDB Atlas
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "pulseread"

    @property
    def cors_origin_list(self) -> List[str]:
        """Parse comma-separated CORS origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
