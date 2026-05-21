"""FastAPI application entrypoint for the MedDoc AI backend."""

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import get_settings
from middleware.error_handler import register_exception_handlers
from routers import documents, health, query, upload
from services import MedDocService


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger(__name__)

settings = get_settings()
app = FastAPI(title=settings.app_name, version="1.0.0")


def configure_middleware(application: FastAPI) -> None:
    """Attach middleware required by the FastAPI application."""

    application.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


def configure_routers(application: FastAPI) -> None:
    """Register all API routers under the shared /api prefix."""

    application.include_router(health.router, prefix="/api")
    application.include_router(upload.router, prefix="/api")
    application.include_router(query.router, prefix="/api")
    application.include_router(documents.router, prefix="/api")


@app.on_event("startup")
async def startup_event() -> None:
    """Initialize runtime dependencies when the FastAPI app starts."""

    app.state.settings = settings
    app.state.meddoc_service = MedDocService(settings)
    logger.info("MedDoc AI backend started")


configure_middleware(app)
register_exception_handlers(app)
configure_routers(app)
