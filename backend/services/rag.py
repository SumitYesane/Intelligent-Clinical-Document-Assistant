"""Retrieval-augmented generation pipeline for MedDoc AI."""

from __future__ import annotations

import logging
from collections.abc import Generator
from typing import Any

import chromadb
from langchain_google_genai import ChatGoogleGenerativeAI
from sentence_transformers import SentenceTransformer

from models.schemas import QueryRequest, QueryResponse, SourceCitation


logger = logging.getLogger(__name__)
NOT_FOUND_ANSWER = "I cannot find this information in the provided documents."


class RAGPipeline:
    """Coordinate retrieval from ChromaDB and answer generation with Gemini."""

    def __init__(
        self,
        chroma_host: str,
        chroma_port: int,
        gemini_api_key: str,
        gemini_model_name: str = "gemini-2.5-flash",
        collection_name: str = "medical_documents",
        embedding_model_name: str = "all-MiniLM-L6-v2",
        query_timeout_seconds: float = 45.0,
        citation_relevance_threshold: float = 0.35,
    ):
        """Initialize ChromaDB, the local embedding model, and Gemini chat model."""

        self.chroma_host = chroma_host
        self.chroma_port = chroma_port
        self.gemini_model_name = gemini_model_name
        self.collection_name = collection_name
        self.embedding_model_name = embedding_model_name
        self.query_timeout_seconds = query_timeout_seconds
        self.citation_relevance_threshold = citation_relevance_threshold
        self.embedding_model = SentenceTransformer(self.embedding_model_name)
        self.client = self._create_client()
        self.collection = self._create_collection()
        self.llm = ChatGoogleGenerativeAI(
            model=self.gemini_model_name,
            google_api_key=gemini_api_key,
            temperature=0.1,
            max_output_tokens=1024,
            timeout=self.query_timeout_seconds,
            max_retries=1,
        )

    def _create_client(self) -> chromadb.HttpClient:
        """Create a ChromaDB HTTP client with guarded error handling."""

        try:
            client = chromadb.HttpClient(host=self.chroma_host, port=self.chroma_port)
            client.heartbeat()
            return client
        except Exception as exc:
            logger.exception("Failed to initialize ChromaDB HTTP client", exc_info=exc)
            raise RuntimeError(f"Unable to connect to ChromaDB at {self.chroma_host}:{self.chroma_port}") from exc

    def _create_collection(self) -> Any:
        """Create or retrieve the ChromaDB collection used for medical documents."""

        try:
            return self.client.get_or_create_collection(name=self.collection_name)
        except Exception as exc:
            logger.exception("Failed to create or fetch ChromaDB collection", exc_info=exc)
            raise RuntimeError(f"Unable to initialize ChromaDB collection '{self.collection_name}'") from exc

    def retrieve_chunks(self, question: str, document_ids: list[str] | None, n_results: int = 5) -> list[dict]:
        """Embed the question, query ChromaDB, and return normalized chunk records."""

        try:
            query_embedding = self.embedding_model.encode([question], convert_to_numpy=True).tolist()[0]
        except Exception as exc:
            logger.exception("Failed to embed query text", exc_info=exc)
            raise RuntimeError("Unable to generate query embeddings.") from exc

        where: dict[str, Any] | None = None
        if document_ids:
            where = {"document_id": {"$in": document_ids}}

        try:
            results = self.collection.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                where=where,
            )
        except Exception as exc:
            logger.exception("Failed to query ChromaDB", exc_info=exc)
            raise RuntimeError("Unable to retrieve document chunks from ChromaDB.") from exc

        documents = results.get("documents", [[]])[0]
        metadatas = results.get("metadatas", [[]])[0]
        distances = results.get("distances", [[]])[0]
        chunks: list[dict[str, Any]] = []
        for text, metadata, distance in zip(documents, metadatas, distances, strict=False):
            chunks.append(
                {
                    "text": text,
                    "metadata": metadata or {},
                    "distance": float(distance),
                }
            )
        return chunks

    def build_prompt(self, question: str, chunks: list[dict], conversation_history: list[dict]) -> str:
        """Construct the grounded prompt for Gemini using context and recent history."""

        system_instruction = (
            "You are a clinical document assistant. Answer ONLY from the provided context.\n"
            "If the answer is not in the context, respond with: "
            "'I cannot find this information in the provided documents.'\n"
            "Do not use any external knowledge. Be precise and clinical."
        )
        recent_history = conversation_history[-5:]
        history_text = "\n".join(
            f"{turn['role'].upper()}: {turn['content']}" for turn in recent_history
        )
        context_text = "\n".join(
            (
                f"--- [Section: {chunk['metadata'].get('section', 'UNKNOWN')}, "
                f"Page: {chunk['metadata'].get('page_num', 'N/A')}] ---\n"
                f"{chunk['text']}\n"
            )
            for chunk in chunks
        )
        return (
            f"{system_instruction}\n\n"
            f"Conversation History:\n{history_text or 'No prior conversation.'}\n\n"
            f"Context:\n{context_text}\n"
            f"Question: {question}"
        )

    def _score_chunk(self, chunk: dict[str, Any]) -> float:
        """Convert a Chroma distance value into a normalized relevance score."""

        distance = max(0.0, float(chunk["distance"]))
        return round(1 / (1 + distance), 4)

    def _has_relevant_context(self, chunks: list[dict[str, Any]]) -> bool:
        """Return whether any retrieved chunk clears the relevance threshold."""

        return bool(chunks)

    def _chunks_to_citations(self, chunks: list[dict[str, Any]]) -> list[SourceCitation]:
        """Convert retrieved chunks into deduplicated source citations."""

        citations_by_chunk: dict[str, SourceCitation] = {}
        for chunk in chunks:
            metadata = chunk["metadata"]
            relevance_score = self._score_chunk(chunk)
            if relevance_score < self.citation_relevance_threshold:
                continue
            chunk_id = str(metadata.get("chunk_id") or f"chunk-{len(citations_by_chunk) + 1}")
            citations_by_chunk[chunk_id] = SourceCitation(
                filename=str(metadata["filename"]) if metadata.get("filename") else None,
                section=str(metadata["section"]) if metadata.get("section") else None,
                page_num=int(metadata["page_num"]) if metadata.get("page_num") else None,
                chunk_id=chunk_id,
                relevance_score=round(relevance_score, 4),
            )
        return list(citations_by_chunk.values())

    def query(self, request: QueryRequest, conversation_history: list[dict] | None = None) -> QueryResponse:
        """Retrieve context, invoke Gemini, and return an answer with source citations."""

        history = conversation_history or []
        chunks = self.retrieve_chunks(
            question=request.question,
            document_ids=request.document_ids,
            n_results=5,
        )
        if not chunks:
            raise LookupError("No relevant document context found for the question.")

        citations = self._chunks_to_citations(chunks)

        prompt = self.build_prompt(
            question=request.question,
            chunks=chunks,
            conversation_history=history,
        )

        try:
            response = self.llm.invoke(prompt)
        except Exception as exc:
            logger.exception("Gemini query failed", exc_info=exc)
            raise RuntimeError("AI service temporarily unavailable") from exc

        logger.info(
            "RAG query processed: question_length=%s num_chunks_retrieved=%s num_citations_returned=%s",
            len(request.question),
            len(chunks),
            len(citations),
        )
        return QueryResponse(
            answer=str(response.content).strip(),
            sources=citations,
            conversation_id=request.conversation_id or "",
        )

    def stream_query(
        self,
        request: QueryRequest,
        conversation_history: list[dict],
    ) -> Generator[dict, None, None]:
        """Stream a Gemini response and then emit source citations."""

        chunks = self.retrieve_chunks(
            question=request.question,
            document_ids=request.document_ids,
            n_results=5,
        )
        if not chunks:
            raise LookupError("No relevant document context found for the question.")

        prompt = self.build_prompt(
            question=request.question,
            chunks=chunks,
            conversation_history=conversation_history,
        )
        sources = self._chunks_to_citations(chunks)

        logger.info(
            "RAG stream started: question_length=%s num_chunks_retrieved=%s",
            len(request.question),
            len(chunks),
        )

        try:
            for chunk in self.llm.stream(prompt):
                content = chunk.content if isinstance(chunk.content, str) else ""
                if content:
                    yield {"type": "chunk", "content": content}
        except Exception as exc:
            logger.exception("Gemini streaming query failed", exc_info=exc)
            raise RuntimeError("AI service temporarily unavailable") from exc

        logger.info(
            "RAG stream completed: question_length=%s num_chunks_retrieved=%s num_citations_returned=%s",
            len(request.question),
            len(chunks),
            len(sources),
        )
        yield {"type": "sources", "citations": [source.model_dump() for source in sources]}
