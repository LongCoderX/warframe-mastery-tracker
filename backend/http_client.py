"""Standard-library JSON HTTP clients with bounded gzip reads, retries, and rate limiting."""

from __future__ import annotations

import gzip
import io
import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Callable, Mapping

DEFAULT_MAX_BYTES = 24 * 1024 * 1024


def _read_bounded(stream: object, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = stream.read(65536)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ValueError(f"response exceeds limit ({max_bytes} bytes)")
        chunks.append(chunk)
    return b"".join(chunks)


class HttpJsonClient:
    def __init__(
        self,
        *,
        user_agent: str,
        timeout: float = 25,
        attempts: int = 3,
        retry_delay: float = 0.6,
        max_bytes: int = DEFAULT_MAX_BYTES,
        sleeper: Callable[[float], None] = time.sleep,
    ) -> None:
        self._headers = {
            "User-Agent": user_agent,
            "Accept": "application/json",
            "Accept-Encoding": "gzip",
        }
        self._timeout = timeout
        self._attempts = max(1, attempts)
        self._retry_delay = retry_delay
        self._max_bytes = max(1024, max_bytes)
        self._sleep = sleeper

    def _once(self, url: str, headers: Mapping[str, str] | None, timeout: float) -> object:
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme != "https":
            raise ValueError(f"unsupported url scheme: {parsed.scheme}")
        request = urllib.request.Request(url, headers={**self._headers, **dict(headers or {})})
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = _read_bounded(response, self._max_bytes)
            if (response.headers.get("Content-Encoding") or "").lower() == "gzip":
                with gzip.GzipFile(fileobj=io.BytesIO(raw)) as gz:
                    raw = _read_bounded(gz, self._max_bytes)
            return json.loads(raw.decode("utf-8"))

    def get_json(
        self,
        url: str,
        *,
        headers: Mapping[str, str] | None = None,
        timeout: float | None = None,
    ) -> object:
        last_error: Exception | None = None
        for attempt in range(self._attempts):
            try:
                return self._once(url, headers, timeout or self._timeout)
            except urllib.error.HTTPError as exc:
                last_error = exc
                retryable = exc.code == 429 or exc.code >= 500
                if not retryable or attempt + 1 >= self._attempts:
                    raise
                if exc.code == 429:
                    try:
                        wait = float(exc.headers.get("Retry-After") or 2)
                    except (TypeError, ValueError):
                        wait = 2.0
                    self._sleep(min(max(wait, 1.0), 8.0))
                else:
                    self._sleep(self._retry_delay * (attempt + 1))
            except Exception as exc:
                last_error = exc
                if attempt + 1 >= self._attempts:
                    raise
                self._sleep(self._retry_delay * (attempt + 1))
        raise last_error or RuntimeError(f"Unable to fetch {url}")


class RateLimitedHttpClient:
    """Decorator that guarantees a minimum interval between requests."""

    def __init__(
        self,
        client: HttpJsonClient,
        *,
        min_interval: float = 0.35,
        clock: Callable[[], float] = time.monotonic,
        sleeper: Callable[[float], None] = time.sleep,
    ) -> None:
        self._client = client
        self._interval = max(0.0, min_interval)
        self._clock = clock
        self._sleep = sleeper
        self._lock = threading.Lock()
        self._last_request = float("-inf")

    def get_json(self, url: str, **kwargs: object) -> object:
        with self._lock:
            wait = self._last_request + self._interval - self._clock()
            if wait > 0:
                self._sleep(wait)
            self._last_request = self._clock()
        return self._client.get_json(url, **kwargs)
