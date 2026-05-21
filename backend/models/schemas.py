"""Pydantic v2 request and response schemas for the API."""

from pydantic import BaseModel, Field, field_validator


class UploadResponse(BaseModel):
    """Response returned after a clinical document is ingested."""

    document_id: str = Field(..., description="Unique identifier of the uploaded document.")
    filename: str = Field(..., description="Original filename supplied by the client.")
    status: str = Field(..., description="Ingestion status for the uploaded document.")
    chunks_created: int = Field(..., description="Number of vectorized chunks created from the file.")


class QueryRequest(BaseModel):
    """Request body used to ask a question over one or more documents."""

    question: str = Field(
        ...,
        min_length=1,
        max_length=4000,
        description="Natural-language question from the user.",
    )
    document_ids: list[str] | None = Field(default=None, description="Optional list of document identifiers to scope retrieval.")
    conversation_id: str | None = Field(default=None, description="Optional conversation identifier for follow-up questions.")

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        """Reject blank or whitespace-only questions."""

        normalized = value.strip()
        if not normalized:
            raise ValueError("Question cannot be empty.")
        return normalized

    @field_validator("document_ids")
    @classmethod
    def validate_document_ids(cls, value: list[str] | None) -> list[str] | None:
        """Normalize document identifiers and reject empty values."""

        if value is None:
            return None

        normalized = [item.strip() for item in value if item and item.strip()]
        if not normalized:
            return None

        return list(dict.fromkeys(normalized))


class SourceCitation(BaseModel):
    """Citation details for a retrieved chunk used to form an answer."""

    filename: str | None = Field(default=None, description="Name of the source file.")
    section: str | None = Field(default=None, description="Logical section or page label for the source text.")
    page_num: int | None = Field(default=None, ge=1, description="1-based page number in the source document.")
    chunk_id: str = Field(..., description="Identifier of the retrieved chunk.")
    relevance_score: float = Field(..., ge=0.0, le=1.0, description="Normalized relevance score for the source chunk.")


class QueryResponse(BaseModel):
    """Response returned after a RAG query is executed."""

    answer: str = Field(..., description="Generated answer based on retrieved source context.")
    sources: list[SourceCitation] = Field(default_factory=list, description="Supporting citations used by the answer generator.")
    conversation_id: str = Field(..., description="Conversation identifier to continue the exchange.")


class DocumentMeta(BaseModel):
    """Metadata describing an ingested document."""

    id: str = Field(..., description="Unique document identifier.")
    filename: str = Field(..., description="Stored document filename.")
    created_at: str = Field(..., description="ISO-8601 timestamp of ingestion.")
    chunk_count: int = Field(..., ge=0, description="Number of chunks stored for the document.")
    status: str = Field(..., description="Current document processing status.")


class DocumentListResponse(BaseModel):
    """Collection response for listing all ingested documents."""

    documents: list[DocumentMeta] = Field(default_factory=list, description="All known document metadata records.")


class DocumentDeleteResponse(BaseModel):
    """Response returned after a document is deleted."""

    document_id: str = Field(..., description="Identifier of the deleted document.")
    status: str = Field(..., description="Deletion status result.")


class HealthResponse(BaseModel):
    """Health-check response for service observability."""

    status: str = Field(..., description="Overall health indicator.")
    environment: str = Field(..., description="Current application environment name.")
    chroma_connected: bool = Field(..., description="Whether the application can reach ChromaDB.")


class ConversationTurn(BaseModel):
    """A single user or assistant message stored in conversation history."""

    role: str = Field(..., description="Turn role, typically 'user' or 'assistant'.")
    content: str = Field(..., description="Message content for the conversation turn.")


class ConversationHistoryResponse(BaseModel):
    """Response model for returning stored conversation history."""

    conversation_id: str = Field(..., description="Unique identifier for the conversation.")
    turns: list[ConversationTurn] = Field(default_factory=list, description="Stored conversation turns.")
