"""Query and conversation endpoints for document question answering."""

from __future__ import annotations

import json
from collections.abc import Generator

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse

from models.schemas import ConversationHistoryResponse, QueryRequest, QueryResponse
from services import MedDocService


router = APIRouter(tags=["query"])


def _get_service(request: Request) -> MedDocService:
    """Return the shared MedDoc service from application state."""

    return request.app.state.meddoc_service


def _format_sse_event(payload: dict) -> str:
    """Serialize a single SSE event payload."""

    return f"data: {json.dumps(payload)}\n\n"


@router.post("/query", response_model=QueryResponse)
def query_documents(payload: QueryRequest, request: Request) -> QueryResponse:
    """Answer a clinical question using the RAG pipeline."""

    service = _get_service(request)
    return service.query_documents(payload)


@router.post("/query/stream")
def stream_query_documents(payload: QueryRequest, request: Request) -> StreamingResponse:
    """Answer a clinical question using a streaming SSE RAG response."""

    service = _get_service(request)

    try:
        stream = service.stream_query_events(payload)
    except HTTPException:
        raise

    def event_generator() -> Generator[str, None, None]:
        """Yield serialized SSE events for the streaming response."""

        try:
            for event in stream:
                yield _format_sse_event(event)
        except HTTPException as exc:
            yield _format_sse_event({"type": "error", "error": str(exc.detail)})
        except Exception:
            yield _format_sse_event({"type": "error", "error": "AI service temporarily unavailable"})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/conversations/{conversation_id}/history", response_model=ConversationHistoryResponse)
def get_conversation_history(conversation_id: str, request: Request) -> ConversationHistoryResponse:
    """Return the stored conversation turns for a conversation identifier."""

    service = _get_service(request)
    return service.get_conversation_history(conversation_id)
