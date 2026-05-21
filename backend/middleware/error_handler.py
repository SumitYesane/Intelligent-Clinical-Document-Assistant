"""Global exception handling utilities."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


logger = logging.getLogger(__name__)


def _error_response(message: str, status_code: int, details: list[dict[str, object]] | None = None) -> JSONResponse:
    """Build a consistent JSON error response payload."""

    payload: dict[str, object] = {"error": message, "status": status_code}
    if details:
        payload["details"] = details
    return JSONResponse(status_code=status_code, content=payload)


def register_exception_handlers(app: FastAPI) -> None:
    """Register global exception handlers on the provided FastAPI app."""

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        """Handle HTTP exceptions with a normalized response body."""

        return _error_response(str(exc.detail), exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        """Handle request validation errors with a client-friendly payload."""

        details = [
            {
                "field": ".".join(str(part) for part in error.get("loc", []) if part != "body"),
                "message": error.get("msg", "Invalid value."),
            }
            for error in exc.errors()
        ]
        message = details[0]["message"] if details else "Invalid request."
        return _error_response(str(message), 422, details)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_: Request, exc: Exception) -> JSONResponse:
        """Handle uncaught exceptions and avoid leaking internals to clients."""

        logger.exception("Unhandled application exception", exc_info=exc)
        status_code = getattr(exc, "status_code", 500)
        message = str(exc) if status_code < 500 else "Internal server error"
        return _error_response(message, status_code)
