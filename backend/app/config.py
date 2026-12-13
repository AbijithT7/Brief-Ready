from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    database_url: str = "sqlite:///./briefready.db"
    extraction_provider: Literal["gemini", "adaption"] = "gemini"
    gemini_api_key: SecretStr | None = Field(default=None, repr=False)
    gemini_model: str = ""
    gemini_timeout_seconds: int = Field(default=45, gt=0)
    adaption_api_key: SecretStr | None = Field(default=None, repr=False)
    adaption_model: str = "deepseek-v4-flash"
    adaption_timeout_seconds: int = Field(default=45, gt=0)
    max_conversation_length: int = Field(default=100_000, gt=0)
    max_request_bytes: int = Field(default=1_048_576, gt=0)
    analysis_rate_limit: int = Field(default=10, gt=0)
    analysis_rate_window_seconds: int = Field(default=60, gt=0)
    render: bool = False
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5187",
        "http://127.0.0.1:5187",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    @field_validator("extraction_provider", mode="before")
    @classmethod
    def _normalize_provider(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value
