"""Service coordinator exports for the MedDoc AI backend."""

from __future__ import annotations

from collections.abc import Generator
from typing import Optional

import chromadb
from fastapi import HTTPException

from config import Settings
from models.schemas import ConversationHistoryResponse, QueryRequest, QueryResponse
from services.conversation_store import ConversationStore
from services.document_store import InMemoryDocumentStore
from services.ingestion import MedicalDocumentIngester
from services.rag import RAGPipeline


class MedDocService:
    """Coordinate ingestion, registry management, retrieval, and conversations."""

    def __init__(self, settings: Settings) -> None:
        """Initialize shared backend services."""

        self.settings = settings
        self.document_store = InMemoryDocumentStore(settings.metadata_file)
        self.conversation_store = ConversationStore()
        self._ingester: Optional[MedicalDocumentIngester] = None
        self._rag_pipeline: Optional[RAGPipeline] = None

    def _get_ingester(self) -> MedicalDocumentIngester:
        """Return a lazily initialized document ingester."""

        if self._ingester is None:
            self._ingester = MedicalDocumentIngester(
                chroma_host=self.settings.chroma_host,
                chroma_port=self.settings.chroma_port,
                collection_name=self.settings.chroma_collection_name,
                embedding_model_name=self.settings.embedding_model_name,
            )
        return self._ingester

    def _get_rag_pipeline(self) -> RAGPipeline:
        """Return a lazily initialized RAG pipeline."""

        if not self.settings.gemini_api_key:
            raise HTTPException(status_code=503, detail="AI service temporarily unavailable")

        if self._rag_pipeline is None:
            self._rag_pipeline = RAGPipeline(
                chroma_host=self.settings.chroma_host,
                chroma_port=self.settings.chroma_port,
                gemini_api_key=self.settings.gemini_api_key,
                gemini_model_name=self.settings.gemini_model_name,
                collection_name=self.settings.chroma_collection_name,
                embedding_model_name=self.settings.embedding_model_name,
                query_timeout_seconds=self.settings.query_timeout_seconds,
                citation_relevance_threshold=self.settings.citation_relevance_threshold,
            )
        return self._rag_pipeline

    def _resolve_document_ids(self, requested_ids: list[str] | None) -> list[str]:
        """Return the validated list of document identifiers that should scope a query."""

        available_document_ids = [document.id for document in self.document_store.list_documents()]
        if not available_document_ids:
            raise HTTPException(status_code=404, detail="No indexed documents are currently available.")

        if requested_ids:
            missing = [doc_id for doc_id in requested_ids if not self.document_store.get_document(doc_id)]
            if missing:
                raise HTTPException(status_code=404, detail=f"Unknown document IDs: {', '.join(missing)}")
            return requested_ids

        return available_document_ids

    def list_documents(self) -> list:
        """Return all tracked document metadata."""

        return self.document_store.list_documents()

    def register_document(self, document_id: str, filename: str, chunk_count: int, status: str):
        """Add a document metadata record to the in-memory registry."""

        return self.document_store.register_document(
            document_id=document_id,
            filename=filename,
            chunk_count=chunk_count,
            status=status,
        )

    def ingest_document(self, file_bytes: bytes, filename: str, document_id: str) -> dict:
        """Ingest a document into ChromaDB using the shared ingester."""

        return self._get_ingester().ingest_document(
            file_bytes=file_bytes,
            filename=filename,
            document_id=document_id,
        )

    def ingest_document_with_type(
        self,
        file_bytes: bytes,
        filename: str,
        document_id: str,
        content_type: str | None,
    ) -> dict:
        """Ingest a document while preserving the declared content type."""

        return self._get_ingester().ingest_document(
            file_bytes=file_bytes,
            filename=filename,
            document_id=document_id,
            content_type=content_type,
        )

    def delete_document(self, document_id: str) -> None:
        """Delete a document from ChromaDB and the in-memory registry."""

        if not self.document_store.get_document(document_id):
            raise HTTPException(status_code=404, detail="Document not found.")

        try:
            self._get_ingester().delete_document_chunks(document_id)
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        self.document_store.delete_document(document_id)

    def query_documents(self, request: QueryRequest) -> QueryResponse:
        """Process a RAG query and persist the resulting conversation turns."""

        target_document_ids = self._resolve_document_ids(request.document_ids)

        conversation_id = self.conversation_store.ensure_conversation(request.conversation_id)
        history = self.conversation_store.get_history(conversation_id)
        request_with_conversation = QueryRequest(
            question=request.question,
            document_ids=target_document_ids,
            conversation_id=conversation_id,
        )

        try:
            response = self._get_rag_pipeline().query(
                request=request_with_conversation,
                conversation_history=history,
            )
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail="AI service temporarily unavailable") from exc

        self.conversation_store.append_turn(conversation_id, "user", request.question)
        self.conversation_store.append_turn(conversation_id, "assistant", response.answer)
        response.conversation_id = conversation_id
        return response

    def stream_query_events(self, request: QueryRequest) -> Generator[dict, None, None]:
        """Stream a RAG query while persisting conversation state once complete."""

        target_document_ids = self._resolve_document_ids(request.document_ids)

        conversation_id = self.conversation_store.ensure_conversation(request.conversation_id)
        history = self.conversation_store.get_history(conversation_id)
        request_with_conversation = QueryRequest(
            question=request.question,
            document_ids=target_document_ids,
            conversation_id=conversation_id,
        )

        answer_parts: list[str] = []
        try:
            for event in self._get_rag_pipeline().stream_query(
                request=request_with_conversation,
                conversation_history=history,
            ):
                if event.get("type") == "chunk":
                    answer_parts.append(str(event.get("content", "")))
                yield event
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail="AI service temporarily unavailable") from exc

        answer = "".join(answer_parts).strip()
        self.conversation_store.append_turn(conversation_id, "user", request.question)
        self.conversation_store.append_turn(conversation_id, "assistant", answer)
        yield {"type": "done", "conversation_id": conversation_id}

    def get_conversation_history(self, conversation_id: str) -> ConversationHistoryResponse:
        """Return stored history for a conversation identifier."""

        turns = self.conversation_store.get_history(conversation_id)
        if not turns and not self.conversation_store.exists(conversation_id):
            raise HTTPException(status_code=404, detail="Conversation not found.")
        return ConversationHistoryResponse(conversation_id=conversation_id, turns=turns)

    def is_chroma_connected(self) -> bool:
        """Return whether ChromaDB is reachable."""

        try:
            client = chromadb.HttpClient(
                host=self.settings.chroma_host,
                port=self.settings.chroma_port,
            )
            client.heartbeat()
            return True
        except Exception:
            return False
