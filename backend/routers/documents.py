"""Document management endpoints."""

from fastapi import APIRouter, Request

from models.schemas import DocumentDeleteResponse, DocumentListResponse
from services import MedDocService


router = APIRouter(tags=["documents"])


def _get_service(request: Request) -> MedDocService:
    """Return the shared MedDoc service from application state."""

    return request.app.state.meddoc_service


@router.get("/documents", response_model=DocumentListResponse)
def list_documents(request: Request) -> DocumentListResponse:
    """Return metadata for all indexed documents."""

    service = _get_service(request)
    return DocumentListResponse(documents=service.list_documents())


@router.delete("/documents/{document_id}", response_model=DocumentDeleteResponse)
def delete_document(document_id: str, request: Request) -> DocumentDeleteResponse:
    """Delete an indexed document and its stored chunks."""

    service = _get_service(request)
    service.delete_document(document_id)
    return DocumentDeleteResponse(document_id=document_id, status="deleted")
