"""A small in-memory, per-user rate limiter (sliding window).

Used to stop one account from running up Gemini cost or hammering the PDF
parser. It lives in the API process: limits reset when the server restarts
and are not shared between several server instances (one Railway instance is
the plan; see docs/KNOWN_ISSUES.md).
"""

import math
import threading
import time
from collections import defaultdict, deque

from app.errors import RateLimitError


class RateLimiter:
    def __init__(self, limit: int, window_seconds: float, clock=time.monotonic) -> None:
        self.limit = limit
        self.window = window_seconds
        self._clock = clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, what: str = "requests") -> None:
        """Record one request for `key`, or raise 429 if the limit is reached."""
        now = self._clock()
        with self._lock:
            hits = self._hits[key]
            while hits and now - hits[0] >= self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                retry_after = max(1, math.ceil(self.window - (now - hits[0])))
                raise RateLimitError(
                    f"Too many {what}. Please wait {retry_after} seconds and try again.",
                    retry_after=retry_after,
                )
            hits.append(now)
            if len(self._hits) > 10_000:  # forget idle users now and then
                for idle in [k for k, v in self._hits.items() if not v or now - v[-1] >= self.window]:
                    del self._hits[idle]
