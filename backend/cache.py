"""Thread-safe disk cache with atomic writes and stale-cache fallback."""

from __future__ import annotations

import json
import os
import re
import threading
import time
from pathlib import Path
from typing import Callable


class DiskCacheStore:
    def __init__(
        self,
        cache_dir: str | Path,
        *,
        clock: Callable[[], float] = time.time,
        logger: Callable[[str], None] | None = None,
    ) -> None:
        self._dir = Path(cache_dir)
        self._clock = clock
        self._logger = logger or (lambda _message: None)
        self._lock = threading.Lock()

    def path_for(self, key: str) -> Path:
        safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", key).strip(".") or "cache"
        return self._dir / f"{safe}.json"

    def load(self, key: str) -> dict | None:
        try:
            with self.path_for(key).open(encoding="utf-8") as handle:
                value = json.load(handle)
            if isinstance(value, dict) and "fetchedAt" in value and "data" in value:
                return value
        except FileNotFoundError:
            return None
        except Exception as exc:
            self._logger(f"缓存读取失败 {key}: {exc}")
        return None

    def store(self, key: str, data: object, fetched_at: float | None = None) -> float:
        timestamp = self._clock() if fetched_at is None else float(fetched_at)
        path = self.path_for(key)
        payload = {"fetchedAt": timestamp, "data": data}
        temporary = path.with_suffix(path.suffix + ".part")
        with self._lock:
            path.parent.mkdir(parents=True, exist_ok=True)
            with temporary.open("w", encoding="utf-8") as handle:
                json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
            os.replace(temporary, path)
        return timestamp

    def get_or_fetch(
        self,
        key: str,
        ttl: float,
        loader: Callable[[], object],
        *,
        force: bool = False,
    ) -> tuple[object, float, bool]:
        cached = self.load(key)
        if cached and not force and self._clock() - float(cached.get("fetchedAt", 0)) <= ttl:
            return cached["data"], float(cached["fetchedAt"]), False
        try:
            data = loader()
            fetched_at = self.store(key, data)
            return data, fetched_at, False
        except Exception as exc:
            if cached:
                self._logger(f"上游请求失败，使用过期缓存 {key}: {exc}")
                return cached["data"], float(cached["fetchedAt"]), True
            raise
