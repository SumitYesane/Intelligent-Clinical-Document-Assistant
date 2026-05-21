"""Document ingestion pipeline for MedDoc AI."""

from __future__ import annotations

import logging
import re
from typing import Any

import chromadb
import fitz
from chromadb.api.models.Collection import Collection
from sentence_transformers import SentenceTransformer


logger = logging.getLogger(__name__)

SECTION_HEADER_PATTERN = re.compile(
    r"^(CHIEF COMPLAINT|HISTORY OF PRESENT ILLNESS|PAST MEDICAL HISTORY|"
    r"MEDICATIONS|ALLERGIES|REVIEW OF SYSTEMS|PHYSICAL EXAMINATION|"
    r"ASSESSMENT|DIAGNOSIS|PLAN|DISCHARGE SUMMARY|VITAL SIGNS|"
    r"LABORATORY|RADIOLOGY|IMPRESSION|FINDINGS)[\s:]*$",
    re.IGNORECASE | re.MULTILINE,
)


class MedicalDocumentIngester:
    """Handle extraction, chunking, embedding, and storage of medical documents."""

    def __init__(
        self,
        chroma_host: str,
        chroma_port: int,
        collection_name: str = "medical_documents",
        embedding_model_name: str = "all-MiniLM-L6-v2",
    ):
        """Initialize the ChromaDB client, embedding model, and collection."""

        self.chroma_host = chroma_host
        self.chroma_port = chroma_port
        self.collection_name = collection_name
        self.embedding_model_name = embedding_model_name
        self.embedding_model = SentenceTransformer(self.embedding_model_name)
        self.client = self._create_client()
        self.collection = self._create_collection()

    @staticmethod
    def _detect_file_kind(filename: str, content_type: str | None) -> str:
        """Infer whether the uploaded file should be treated as PDF or TXT."""

        suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        if suffix == "pdf" or content_type == "application/pdf":
            return "pdf"
        return "txt"

    def _create_client(self) -> chromadb.HttpClient:
        """Create a ChromaDB HTTP client with defensive logging."""

        try:
            client = chromadb.HttpClient(host=self.chroma_host, port=self.chroma_port)
            client.heartbeat()
            return client
        except Exception as exc:
            logger.exception("Failed to initialize ChromaDB HTTP client", exc_info=exc)
            raise RuntimeError(f"Unable to connect to ChromaDB at {self.chroma_host}:{self.chroma_port}") from exc

    def _create_collection(self) -> Collection:
        """Create or retrieve the medical documents collection."""

        try:
            return self.client.get_or_create_collection(name=self.collection_name)
        except Exception as exc:
            logger.exception("Failed to create or fetch ChromaDB collection", exc_info=exc)
            raise RuntimeError(f"Unable to initialize ChromaDB collection '{self.collection_name}'") from exc

    def _extract_text_from_pdf(self, file_bytes: bytes) -> list[dict[str, Any]]:
        """Extract text content from a PDF payload."""

        try:
            document = fitz.open(stream=file_bytes, filetype="pdf")
        except Exception as exc:
            raise ValueError(
                "Uploaded PDF could not be read. The file may be corrupted or password-protected."
            ) from exc

        pages: list[dict[str, Any]] = []
        for index in range(document.page_count):
            page = document.load_page(index)
            text = page.get_text("text").strip()
            if text:
                pages.append({"page_num": index + 1, "text": text})
        document.close()
        logger.info("Extracted %s pages", len(pages))
        return pages

    def _extract_text_from_txt(self, file_bytes: bytes) -> list[dict[str, Any]]:
        """Extract text content from a plain-text payload."""

        text = file_bytes.decode("utf-8", errors="ignore").strip()
        pages = [{"page_num": 1, "text": text}] if text else []
        logger.info("Extracted %s pages", len(pages))
        return pages

    def extract_text(self, file_bytes: bytes, filename: str, content_type: str | None = None) -> list[dict[str, Any]]:
        """Extract readable text from either a PDF or TXT upload."""

        file_kind = self._detect_file_kind(filename, content_type)
        if file_kind == "pdf":
            return self._extract_text_from_pdf(file_bytes)
        return self._extract_text_from_txt(file_bytes)

    def chunk_by_medical_sections(self, pages: list[dict]) -> list[dict]:
        """Chunk document text by detected clinical section headers with token fallback."""

        section_chunks = self._chunk_using_sections(pages)
        detected_sections = [chunk["section"] for chunk in section_chunks if chunk["section"] != "GENERAL"]
        unique_sections = list(dict.fromkeys(detected_sections))
        logger.info("Found sections: %s", unique_sections)

        if len(unique_sections) < 2:
            fallback_chunks = self._chunk_by_tokens(pages)
            logger.info("Created %s chunks", len(fallback_chunks))
            return fallback_chunks

        logger.info("Created %s chunks", len(section_chunks))
        return section_chunks

    def _chunk_using_sections(self, pages: list[dict]) -> list[dict]:
        """Build chunks by grouping text under detected medical section headers."""

        chunks: list[dict[str, Any]] = []
        current_section = "GENERAL"
        current_lines: list[str] = []
        current_page_num = pages[0]["page_num"] if pages else 1
        current_char_start = 0
        running_char_offset = 0

        for page in pages:
            page_num = int(page["page_num"])
            lines = [line.strip() for line in str(page["text"]).splitlines() if line.strip()]
            page_offset = 0
            for line in lines:
                if SECTION_HEADER_PATTERN.match(line):
                    if current_lines:
                        chunks.append(
                            {
                                "text": "\n".join(current_lines).strip(),
                                "section": current_section,
                                "page_num": current_page_num,
                                "char_start": current_char_start,
                            }
                        )
                    current_section = line.rstrip(":").strip().upper()
                    current_lines = []
                    current_page_num = page_num
                    current_char_start = running_char_offset + page_offset
                else:
                    if not current_lines:
                        current_page_num = page_num
                        current_char_start = running_char_offset + page_offset
                    current_lines.append(line)
                page_offset += len(line) + 1
            running_char_offset += len(str(page["text"])) + 1

        if current_lines:
            chunks.append(
                {
                    "text": "\n".join(current_lines).strip(),
                    "section": current_section,
                    "page_num": current_page_num,
                    "char_start": current_char_start,
                }
            )

        return [chunk for chunk in chunks if chunk["text"]]

    def _chunk_by_tokens(self, pages: list[dict]) -> list[dict]:
        """Build fallback chunks using token windows with overlap."""

        token_limit = 512
        overlap = 50
        chunks: list[dict[str, Any]] = []

        for page in pages:
            text = str(page["text"]).strip()
            if not text:
                continue
            tokens = text.split()
            if not tokens:
                continue

            start = 0
            while start < len(tokens):
                end = min(start + token_limit, len(tokens))
                chunk_tokens = tokens[start:end]
                chunk_text = " ".join(chunk_tokens).strip()
                if chunk_text:
                    prefix = " ".join(tokens[:start])
                    chunks.append(
                        {
                            "text": chunk_text,
                            "section": "GENERAL",
                            "page_num": int(page["page_num"]),
                            "char_start": len(prefix) + (1 if prefix else 0),
                        }
                    )
                if end >= len(tokens):
                    break
                start = max(end - overlap, start + 1)

        return chunks

    def ingest_document(
        self,
        file_bytes: bytes,
        filename: str,
        document_id: str,
        content_type: str | None = None,
    ) -> dict:
        """Run the complete ingestion pipeline and store chunks in ChromaDB."""

        pages = self.extract_text(file_bytes, filename, content_type)
        if not pages:
            raise ValueError("No readable content could be extracted from the uploaded document.")

        chunks = self.chunk_by_medical_sections(pages)
        if not chunks:
            raise ValueError("The document did not produce any chunks for ingestion.")

        texts = [chunk["text"] for chunk in chunks]
        try:
            embeddings = self.embedding_model.encode(texts, convert_to_numpy=True).tolist()
        except Exception as exc:
            logger.exception("Failed to generate embeddings for document ingestion", exc_info=exc)
            raise RuntimeError("Unable to generate embeddings for the uploaded document.") from exc

        ids = [f"{document_id}_{index:04d}" for index in range(len(chunks))]
        metadatas = [
            {
                "document_id": document_id,
                "filename": filename,
                "section": str(chunk["section"]),
                "page_num": int(chunk["page_num"]),
                "chunk_id": ids[index],
            }
            for index, chunk in enumerate(chunks)
        ]

        try:
            self.collection.add(
                ids=ids,
                documents=texts,
                metadatas=metadatas,
                embeddings=embeddings,
            )
        except Exception as exc:
            logger.exception("Failed to store document chunks in ChromaDB", exc_info=exc)
            raise RuntimeError("Unable to store document chunks in ChromaDB.") from exc

        sections_found = list(dict.fromkeys(str(chunk["section"]) for chunk in chunks))
        return {
            "document_id": document_id,
            "filename": filename,
            "chunks_created": len(chunks),
            "sections_found": sections_found,
        }

    def delete_document_chunks(self, document_id: str) -> None:
        """Delete all ChromaDB chunks associated with a document."""

        try:
            matches = self.collection.get(where={"document_id": document_id}, include=[])
            chunk_ids = matches.get("ids", [])
            if chunk_ids:
                self.collection.delete(ids=chunk_ids)
                return
            self.collection.delete(where={"document_id": document_id})
        except Exception as exc:
            logger.exception("Failed to delete document chunks from ChromaDB", exc_info=exc)
            raise RuntimeError("Unable to delete document chunks from ChromaDB.") from exc

    def query_chunks(self, question: str, document_ids: list[str] | None, limit: int = 5) -> dict[str, Any]:
        """Query ChromaDB for relevant chunks matching a user question."""

        try:
            query_embedding = self.embedding_model.encode([question], convert_to_numpy=True).tolist()[0]
        except Exception as exc:
            logger.exception("Failed to encode query text", exc_info=exc)
            raise RuntimeError("Unable to generate embeddings for the query.") from exc

        where: dict[str, Any] | None = None
        if document_ids:
            where = {"document_id": {"$in": document_ids}}

        try:
            return self.collection.query(
                query_embeddings=[query_embedding],
                n_results=limit,
                where=where,
            )
        except Exception as exc:
            logger.exception("Failed to query ChromaDB for document chunks", exc_info=exc)
            raise RuntimeError("Unable to query ChromaDB for document chunks.") from exc

    def is_chroma_connected(self) -> bool:
        """Return whether the ChromaDB collection is reachable."""

        try:
            self.client.heartbeat()
            return True
        except Exception as exc:
            logger.exception("ChromaDB heartbeat failed", exc_info=exc)
            return False
