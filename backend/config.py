"""Application configuration for the MedDoc AI backend."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=BASE_DIR.parent / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "MedDoc AI"
    app_env: str = Field(default="development", alias="APP_ENV")
    gemini_api_key: str | None = Field(default=None, alias="GEMINI_API_KEY")
    gemini_model_name: str = Field(default="gemini-2.5-flash", alias="GEMINI_MODEL_NAME")
    chroma_host: str = Field(default="localhost", alias="CHROMA_HOST")
    chroma_port: int = Field(default=8001, alias="CHROMA_PORT")
    chroma_collection_name: str = Field(default="medical_documents", alias="CHROMA_COLLECTION_NAME")
    embedding_model_name: str = Field(default="all-MiniLM-L6-v2", alias="EMBEDDING_MODEL_NAME")
    upload_directory: Path = BASE_DIR / "storage" / "uploads"
    metadata_file: Path = BASE_DIR / "storage" / "documents.json"
    max_chunk_size: int = 1200
    chunk_overlap: int = 150
    top_k_results: int = 5
    query_timeout_seconds: float = Field(default=45.0, alias="QUERY_TIMEOUT_SECONDS")
    citation_relevance_threshold: float = Field(default=0.35, alias="CITATION_RELEVANCE_THRESHOLD")


@lru_cache
def get_settings() -> Settings:
    """Return a cached settings instance for dependency-free access."""

    return Settings()
