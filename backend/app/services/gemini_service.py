"""A small wrapper around the Google Gen AI SDK for structured (JSON) answers.

* The model comes from GEMINI_MODEL; the key never leaves the server.
* thinking_level=LOW keeps interactive calls fast (default "thinking" took
  27-63 s per call when the model was chosen; see docs/KNOWN_ISSUES.md #2).
* Output is constrained to a Pydantic schema and validated again here.
* One attempt per call with a 45 s timeout; no silent retries (each call costs).
* SDK errors are logged by type and status only, never with request contents.
"""

import logging
import threading

import httpx
from pydantic import BaseModel, ValidationError

from app.errors import BadGatewayError, GatewayTimeoutError, RateLimitError, ServiceUnavailableError

try:  # google-genai sends requests with httpx2 (a fork of httpx) when it is installed
    import httpx2
except ImportError:  # pragma: no cover - depends on the installed SDK extras
    httpx2 = None

logger = logging.getLogger("applymate.gemini")

TIMEOUT_SECONDS = 45
MAX_OUTPUT_TOKENS = 2048
_HTTP_LIBRARIES = tuple(module for module in (httpx, httpx2) if module is not None)
TIMEOUT_ERRORS = tuple(module.TimeoutException for module in _HTTP_LIBRARIES)
TRANSPORT_ERRORS = tuple(module.HTTPError for module in _HTTP_LIBRARIES)


class GeminiService:
    def __init__(self, api_key: str, model: str, client=None) -> None:
        self._api_key = api_key
        self.model = model
        self._client = client  # tests pass a fake client
        self._lock = threading.Lock()

    def __repr__(self) -> str:  # never show the key
        return f"GeminiService(model={self.model!r})"

    def _get_client(self):
        if self._client is None:
            with self._lock:
                if self._client is None:
                    if not self._api_key or not self.model:
                        raise ServiceUnavailableError("AI answers are not configured on the server")
                    from google import genai
                    from google.genai import types

                    self._client = genai.Client(
                        api_key=self._api_key,
                        http_options=types.HttpOptions(timeout=TIMEOUT_SECONDS * 1000),
                    )
        return self._client

    def generate_json(self, *, system_instruction: str, prompt: str, schema: type[BaseModel]) -> BaseModel:
        from google.genai import errors, types

        config = types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=schema,
            thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW),
            max_output_tokens=MAX_OUTPUT_TOKENS,
        )
        client = self._get_client()
        try:
            response = client.models.generate_content(model=self.model, contents=prompt, config=config)
        except errors.APIError as exc:
            raise _translate_api_error(exc) from None
        except TIMEOUT_ERRORS:
            logger.warning("Gemini request timed out")
            raise GatewayTimeoutError("The AI took too long to answer. Please try again.") from None
        except TRANSPORT_ERRORS as exc:
            logger.warning("Gemini request failed: %s", type(exc).__name__)
            raise ServiceUnavailableError("The AI service is unreachable right now. Please try again.") from None

        parsed = getattr(response, "parsed", None)
        if isinstance(parsed, schema):
            return parsed
        try:
            return schema.model_validate_json(response.text or "")
        except (ValidationError, ValueError):
            logger.warning("Gemini returned output that does not match %s", schema.__name__)
            raise BadGatewayError("The AI returned an unusable answer. Please try again.") from None


def _translate_api_error(exc) -> Exception:
    code = getattr(exc, "code", None)
    logger.warning("Gemini API error: status=%s", code)
    if code == 429:
        return RateLimitError("The AI usage limit has been reached. Please try again later.", code="ai_quota")
    if code in (401, 403):
        return ServiceUnavailableError("The AI service rejected the server's credentials")
    if code == 404:
        return ServiceUnavailableError("The configured AI model is not available")
    if code == 400:
        return BadGatewayError("The AI could not process this request")
    if code == 504:
        return GatewayTimeoutError("The AI took too long to answer. Please try again.")
    return ServiceUnavailableError("The AI service is unavailable right now. Please try again.")
