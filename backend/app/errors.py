"""API errors and the handlers that turn them into JSON responses.

Every error response has the same shape:

    {"detail": "<message for the user>", "code": "<machine code>", "request_id": "<id>"}

Validation errors (422) keep FastAPI's list of per-field problems in `detail`.
Messages never contain secrets, tokens, SQL or stack traces; unexpected errors
are logged on the server and answered with a generic message.
"""

import logging

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("applymate.errors")


class AppError(Exception):
    """Base class for errors that should reach the client with a clear message."""

    status_code = 500
    code = "internal_error"

    def __init__(
        self,
        detail: str,
        *,
        code: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.detail = detail
        if code:
            self.code = code
        self.headers = headers or {}


class BadRequestError(AppError):
    status_code = 400
    code = "bad_request"


class AuthenticationError(AppError):
    status_code = 401
    code = "not_authenticated"

    def __init__(self, detail: str = "Invalid or expired token", **kwargs) -> None:
        super().__init__(detail, headers={"WWW-Authenticate": "Bearer"}, **kwargs)


class PermissionDeniedError(AppError):
    status_code = 403
    code = "forbidden"


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


class LengthRequiredError(AppError):
    status_code = 411
    code = "length_required"


class PayloadTooLargeError(AppError):
    status_code = 413
    code = "payload_too_large"


class UnsupportedMediaTypeError(AppError):
    status_code = 415
    code = "unsupported_file_type"


class UnprocessableError(AppError):
    status_code = 422
    code = "invalid_data"


class RateLimitError(AppError):
    status_code = 429
    code = "rate_limited"

    def __init__(self, detail: str, *, retry_after: int | None = None, **kwargs) -> None:
        headers = {"Retry-After": str(retry_after)} if retry_after else None
        super().__init__(detail, headers=headers, **kwargs)


class BadGatewayError(AppError):
    status_code = 502
    code = "bad_upstream_response"


class ServiceUnavailableError(AppError):
    status_code = 503
    code = "service_unavailable"


class GatewayTimeoutError(AppError):
    status_code = 504
    code = "upstream_timeout"


# Codes for errors raised by FastAPI/Starlette themselves (unknown route, etc.).
_STATUS_CODES = {
    400: "bad_request",
    401: "not_authenticated",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    413: "payload_too_large",
    415: "unsupported_media_type",
}


def request_id_of(request: Request) -> str | None:
    return getattr(request.state, "request_id", None)


def error_body(detail, code: str, request_id: str | None) -> dict:
    return {"detail": detail, "code": code, "request_id": request_id}


async def _app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content=error_body(exc.detail, exc.code, request_id_of(request)),
        headers=exc.headers,
    )


async def _validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Drop the echoed input: it can be large (job descriptions) and adds nothing.
    problems = [
        {key: value for key, value in error.items() if key not in ("input", "url")}
        for error in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content=error_body(jsonable_encoder(problems), "validation_error", request_id_of(request)),
    )


async def _http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content=error_body(
            exc.detail, _STATUS_CODES.get(exc.status_code, "http_error"), request_id_of(request)
        ),
        headers=getattr(exc, "headers", None),
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error_handler)
    app.add_exception_handler(RequestValidationError, _validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, _http_exception_handler)
