"""Request-level middleware (plain ASGI, so it works for every response type).

RequestContextMiddleware
    Gives every request an id, returns it as `X-Request-ID`, adds
    `X-Content-Type-Options: nosniff`, logs one line per request and turns any
    unexpected exception into a generic JSON 500. The log line holds the method,
    path (without query string), status and duration only: never headers,
    tokens, bodies or file contents.

BodySizeLimitMiddleware
    Refuses request bodies that are too large *before* they are read, using
    the Content-Length header (browsers, Axios and the extension's fetch always
    send it). Requests that stream a body without a length get 411.
"""

import logging
import time
import uuid

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.errors import error_body

logger = logging.getLogger("applymate.requests")

METHODS_WITH_BODY = {"POST", "PUT", "PATCH"}
DEFAULT_MAX_BODY_BYTES = 1024 * 1024  # 1 MB is far more than any JSON request needs.


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = uuid.uuid4().hex
        scope.setdefault("state", {})["request_id"] = request_id
        started = time.perf_counter()
        status = {"code": 500, "sent": False}

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                status["code"] = message["status"]
                status["sent"] = True
                headers = MutableHeaders(scope=message)
                headers["X-Request-ID"] = request_id
                headers["X-Content-Type-Options"] = "nosniff"
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        except Exception:
            logger.exception("Unhandled error [request_id=%s]", request_id)
            if status["sent"]:
                raise
            response = JSONResponse(
                status_code=500,
                content=error_body(
                    "Something went wrong on the server. Please try again.",
                    "internal_error",
                    request_id,
                ),
            )
            await response(scope, receive, send_with_headers)
        finally:
            elapsed_ms = (time.perf_counter() - started) * 1000
            logger.info(
                "%s %s -> %s (%.0f ms) [request_id=%s]",
                scope.get("method"),
                scope.get("path"),
                status["code"],
                elapsed_ms,
                request_id,
            )


class BodySizeLimitMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        default_limit: int = DEFAULT_MAX_BODY_BYTES,
        path_limits: dict[str, int] | None = None,
    ) -> None:
        self.app = app
        self.default_limit = default_limit
        self.path_limits = path_limits or {}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method") not in METHODS_WITH_BODY:
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        limit = self.path_limits.get(scope.get("path", ""), self.default_limit)
        length = headers.get("content-length")
        problem = None
        if length is None:
            if headers.get("transfer-encoding"):
                problem = (411, "length_required", "Send the request with a Content-Length header")
        elif not length.isdigit():
            problem = (400, "bad_request", "Invalid Content-Length header")
        elif int(length) > limit:
            size_mb = limit / (1024 * 1024)
            problem = (413, "payload_too_large", f"Request body is too large (limit {size_mb:.1f} MB)")

        if problem is None:
            await self.app(scope, receive, send)
            return

        code, error_code, message = problem
        request_id = scope.get("state", {}).get("request_id")
        response = JSONResponse(status_code=code, content=error_body(message, error_code, request_id))
        await response(scope, receive, send)
