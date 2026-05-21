"""Persistent document registry used by the MedDoc AI backend."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

from models.schemas import DocumentMeta


class InMemoryDocumentStore:
    """Store document metadata with lightweight JSON persistence."""

    def __init__(self, metadata_file: Path) -> None:
        """Initialize the in-memory registry."""

        self.metadata_file = metadata_file
        self.metadata_file.parent.mkdir(parents=True, exist_ok=True)
        self._documents: dict[str, DocumentMeta] = self._load_documents()

    def _load_documents(self) -> dict[str, DocumentMeta]:
        """Load persisted document metadata from disk if available."""

        if not self.metadata_file.exists():
            return {}

        raw_items = json.loads(self.metadata_file.read_text(encoding="utf-8"))
        return {
            item["id"]: DocumentMeta(**item)
            for item in raw_items
        }

    def _persist(self) -> None:
        """Persist the current metadata registry to disk."""

        payload = [document.model_dump() for document in self._documents.values()]
        self.metadata_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def register_document(self, document_id: str, filename: str, chunk_count: int, status: str) -> DocumentMeta:
        """Create and store a document metadata record."""

        document = DocumentMeta(
            id=document_id,
            filename=filename,
            created_at=datetime.now(UTC).isoformat(),
            chunk_count=chunk_count,
            status=status,
        )
        self._documents[document_id] = document
        self._persist()
        return document

    def list_documents(self) -> list[DocumentMeta]:
        """Return all registered documents ordered by newest first."""

        return sorted(self._documents.values(), key=lambda item: item.created_at, reverse=True)

    def get_document(self, document_id: str) -> DocumentMeta | None:
        """Return a document metadata record if it exists."""

        return self._documents.get(document_id)

    def delete_document(self, document_id: str) -> DocumentMeta | None:
        """Remove and return a document metadata record if present."""

        document = self._documents.pop(document_id, None)
        self._persist()
        return document
