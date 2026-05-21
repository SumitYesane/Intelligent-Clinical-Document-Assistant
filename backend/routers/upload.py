"""Upload endpoints for document ingestion."""

from __future__ import annotations

import logging
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, Request, UploadFile

from models.schemas import UploadResponse
from services import MedDocService


logger = logging.getLogger(__name__)
router = APIRouter(tags=["upload"])

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
ALLOWED_MIME_TYPES = {"application/pdf", "text/plain"}
ALLOWED_SUFFIXES = {".pdf", ".txt"}


def _get_service(request: Request) -> MedDocService:
    """Return the shared MedDoc service from application state."""

    return request.app.state.meddoc_service


def _validate_upload(file: UploadFile, file_bytes: bytes) -> None:
    """Validate file size and supported MIME or extension constraints."""

    if not file.filename:
        raise HTTPException(status_code=422, detail="Uploaded file must include a filename.")

    if not file_bytes:
        raise HTTPException(status_code=422, detail="Uploaded file is empty.")

    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=422, detail="Uploaded file exceeds the 10MB size limit.")

    suffix = f".{file.filename.rsplit('.', 1)[-1].lower()}" if "." in file.filename else ""
    if file.content_type not in ALLOWED_MIME_TYPES and suffix not in ALLOWED_SUFFIXES:
        raise HTTPException(
            status_code=422,
            detail="Only PDF and TXT files are supported. Accepted MIME types are application/pdf and text/plain.",
        )


@router.post("/upload", response_model=UploadResponse)
async def upload_document(request: Request, file: UploadFile = File(...)) -> UploadResponse:
    """Validate and ingest an uploaded clinical document."""

    service = _get_service(request)
    file_bytes = await file.read()
    _validate_upload(file, file_bytes)

    document_id = str(uuid4())
    try:
        result = service.ingest_document_with_type(
            file_bytes=file_bytes,
            filename=file.filename or "unknown",
            document_id=document_id,
            content_type=file.content_type,
        )
    except ValueError as exc:
        logger.info("Document ingestion validation failed: %s", exc)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        logger.exception("Document ingestion failed", exc_info=exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    service.register_document(
        document_id=document_id,
        filename=result["filename"],
        chunk_count=result["chunks_created"],
        status="indexed",
    )
    return UploadResponse(
        document_id=result["document_id"],
        filename=result["filename"],
        status="indexed",
        chunks_created=result["chunks_created"],
    )
