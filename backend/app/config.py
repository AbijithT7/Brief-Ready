import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    database_url: str = "sqlite:///./briefready.db"
    extraction_provider: Literal["gemini", "adaption"] = "gemini"
    extraction_fallback_provider: Literal["gemini", "adaption"] | None = None
    extraction_retries: int = Field(default=2, ge=0, le=2)
    extraction_total_timeout_seconds: int = Field(default=120, gt=0)
    gemini_api_key: SecretStr | None = Field(default=None, repr=False)
    gemini_model: str = ""
    gemini_timeout_seconds: int = Field(default=45, gt=0)
    adaption_api_key: SecretStr | None = Field(default=None, repr=False)
    adaption_model: str = "deepseek-v4.1-flash-1017"
    adaption_timeout_seconds: int = Field(default=75, gt=0)
    max_conversation_length: int = Field(default=100_000, gt=0)
    max_request_bytes: int = Field(default=1_048_576, gt=0)
    analysis_rate_limit: int = Field(default=10, gt=0)
    analysis_rate_window_seconds: int = Field(default=60, gt=0)
    guide_api_key: SecretStr | None = Field(default=None, repr=False)
    guide_model: str = ""
    agentrouter_api_key: SecretStr | None = Field(default=None, repr=False)
    agentrouter_base_url: str = "https://agentrouter.org/v1"
    briefly_model: str = ""
    briefly_timeout_seconds: int = Field(default=45, gt=0)
    demo_email: str = "judge@briefready.example"
    demo_password: SecretStr | None = Field(default=None, repr=False)
    session_seconds: int = Field(default=28800, gt=0)
    render: bool = False
    vercel: bool = False
    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5187",
        "http://127.0.0.1:5187",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                value = json.loads(raw)
            else:
                value = [part for part in raw.split(",") if part.strip()]
        if isinstance(value, list):
            return [str(origin).strip().rstrip("/") for origin in value if str(origin).strip()]
        return value

    @field_validator("extraction_provider", mode="before")
    @classmethod
    def _normalize_provider(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("extraction_fallback_provider", mode="before")
    @classmethod
    def _normalize_fallback_provider(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower() or None
        return value

    @field_validator("agentrouter_base_url", mode="before")
    @classmethod
    def _normalize_agentrouter_base_url(cls, value: object) -> object:
        if isinstance(value, str):
            raw = value.strip().rstrip("/")
            return raw or "https://agentrouter.org/v1"
        return value
