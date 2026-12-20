from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(
            Path(__file__).resolve().parents[2] / ".env",
            Path(__file__).resolve().parents[1] / ".env",
            ".env",
        ),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "postgresql+asyncpg://specguard:specguard_pass@127.0.0.1:5432/specguard"
    gemini_api_key: str = ""
    llm_model: str = "gemini-helium"
    thinking_level: str = "low"
    embedding_model: str = "google/embeddinggemma-2"
    embedding_dim: int = 768
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://192.168.1.161",
    ]
    chunk_size: int = 750
    chunk_overlap: int = 120
    max_upload_mb: int = 25


settings = Settings()
