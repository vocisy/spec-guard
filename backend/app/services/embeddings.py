import asyncio
import logging
import threading
from typing import Any

from app.config import settings

logger = logging.getLogger(__name__)


class EmbeddingService:
    def __init__(self) -> None:
        self._model: Any = None
        self._lock = threading.Lock()
        self._encode_lock = threading.Lock()

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def _load_sync(self) -> Any:
        if self._model is not None:
            return self._model
        with self._lock:
            if self._model is not None:
                return self._model
            logger.info("Loading embedding model %s (text-only)...", settings.embedding_model)
            from sentence_transformers import SentenceTransformer

            model = SentenceTransformer(
                settings.embedding_model,
                config_kwargs={
                    "vision_config": None,
                    "audio_config": None,
                },
            )
            self._model = model
            logger.info("Embedding model %s loaded successfully.", settings.embedding_model)
            return self._model

    def _encode_documents_sync(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._load_sync()
        with self._encode_lock:
            vectors = model.encode_document(texts, batch_size=16, show_progress_bar=False)
        return [self._normalize_dim(v.tolist()) for v in vectors]

    def _encode_query_sync(self, query: str) -> list[float]:
        model = self._load_sync()
        with self._encode_lock:
            vector = model.encode_query([query], show_progress_bar=False)[0]
        return self._normalize_dim(vector.tolist())

    @staticmethod
    def _normalize_dim(vec: list[float]) -> list[float]:
        target = settings.embedding_dim
        if len(vec) == target:
            return vec
        if len(vec) > target:
            return vec[:target]
        raise ValueError(f"Expected embedding dim >= {target}, got {len(vec)}")

    async def preload(self) -> None:
        await asyncio.to_thread(self._load_sync)

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return await asyncio.to_thread(self._encode_documents_sync, texts)

    async def embed_query(self, query: str) -> list[float]:
        return await asyncio.to_thread(self._encode_query_sync, query)


embedding_service = EmbeddingService()
