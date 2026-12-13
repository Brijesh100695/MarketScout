"""Application configuration loaded only from backend environment variables."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    """Runtime settings. Secrets must never enter LangGraph state or API responses."""

    model_config = SettingsConfigDict(
        # Resolve this explicitly so `uvicorn` works whether it is launched
        # from the repository root or from `backend/` on Windows.
        env_file=(Path(__file__).resolve().parents[2] / ".env",),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    # Keep durable state beside the backend regardless of where uvicorn is launched.
    # This deliberately preserves the existing local checkpoint database.
    checkpoint_db_path: Path = _BACKEND_DIR / "data" / "marketscout_checkpoints.sqlite"
    default_country: str = "in"
    min_postings: int = Field(default=15, ge=1, le=500)
    max_search_retries: int = Field(default=2, ge=0, le=2)
    request_timeout_seconds: float = Field(default=15, gt=0, le=60)
    max_results_per_page: int = Field(default=25, ge=1, le=50)
    max_pages_per_search: int = Field(default=3, ge=1, le=10)
    jobs_cache_ttl_seconds: int = Field(default=86_400, ge=60, le=604_800)
    require_search_approval: bool = True
    llm_provider: str = "gemini"
    gemini_model: str = "gemini-3.5-flash-lite"
    google_api_key: SecretStr | None = None
    adzuna_app_id: SecretStr | None = None
    adzuna_app_key: SecretStr | None = None

    @field_validator("checkpoint_db_path")
    @classmethod
    def resolve_checkpoint_path(cls, value: Path) -> Path:
        """Resolve an optional relative database override from the backend directory."""
        return value if value.is_absolute() else _BACKEND_DIR / value

    @property
    def gemini_configured(self) -> bool:
        return bool(self.google_api_key and self.google_api_key.get_secret_value().strip())

    @property
    def adzuna_configured(self) -> bool:
        return self._usable_secret(self.adzuna_app_id) and self._usable_secret(self.adzuna_app_key)

    @staticmethod
    def _usable_secret(value: SecretStr | None) -> bool:
        if not value:
            return False
        raw = value.get_secret_value().strip()
        return bool(raw) and not raw.lower().startswith(("paste_", "your_", "placeholder"))

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
