"""Health-check endpoints."""

from fastapi import APIRouter, Request

from models.schemas import HealthResponse


router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check(request: Request) -> HealthResponse:
    """Return a readiness-style health payload for the backend."""

    service = request.app.state.meddoc_service
    settings = request.app.state.settings
    chroma_connected = service.is_chroma_connected()
    return HealthResponse(
        status="ok" if chroma_connected else "degraded",
        environment=settings.app_env,
        chroma_connected=chroma_connected,
    )
