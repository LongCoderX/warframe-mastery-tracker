"""Local disk-caching proxy service for Warframe item icons (/api/img/<name>)."""

from __future__ import annotations

import mimetypes
import os
import re
import threading
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Callable

SAFE_IMAGE_NAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,140}\.(?:png|webp|jpg|jpeg)$", re.I)
MAX_IMAGE_BYTES = 4 * 1024 * 1024
DEFAULT_WFCD_BASES = (
    "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/img/",
    "https://cdn.warframestat.us/img/",
    "https://cdn.jsdelivr.net/gh/WFCD/warframe-items@master/data/img/",
)


def is_safe_image_name(name: str) -> bool:
    return bool(name and SAFE_IMAGE_NAME_RE.match(name) and ".." not in name)


class ImageCacheService:
    """Serves item icons from assets/items/ or .cache/img/, fetching from WFCD only once."""

    def __init__(
        self,
        *,
        featured_dir: Path,
        cache_dir: Path,
        user_agent: str = "SolRelay-ImgCache/1.0",
        bases: tuple[str, ...] = DEFAULT_WFCD_BASES,
        timeout: float = 12.0,
        logger: Callable[[str], None] | None = None,
    ) -> None:
        self._featured_dir = Path(featured_dir)
        self._cache_dir = Path(cache_dir)
        self._headers = {"User-Agent": user_agent}
        self._bases = bases
        self._timeout = timeout
        self._logger = logger or (lambda _msg: None)
        self._lock = threading.Lock()

    def _mime_for(self, name: str) -> str:
        ctype, _ = mimetypes.guess_type(name)
        return ctype or "image/png"

    def get_image(self, raw_name: str) -> tuple[bytes, str] | None:
        name = urllib.parse.unquote(raw_name or "").strip()
        if not is_safe_image_name(name):
            return None

        for directory in (self._featured_dir, self._cache_dir):
            candidate = directory / name
            if candidate.is_file() and candidate.stat().st_size > 100:
                return candidate.read_bytes(), self._mime_for(name)

        quoted = urllib.parse.quote(name, safe="")
        for base in self._bases:
            url = base.rstrip("/") + "/" + quoted
            try:
                req = urllib.request.Request(url, headers=self._headers)
                with urllib.request.urlopen(req, timeout=self._timeout) as resp:
                    data = resp.read(MAX_IMAGE_BYTES + 1)
                    if len(data) < 100 or len(data) > MAX_IMAGE_BYTES:
                        continue
                    self._store(name, data)
                    return data, self._mime_for(name)
            except Exception:
                continue

        self._logger(f"图片缓存未命中且拉取失败: {name}")
        return None

    def _store(self, name: str, data: bytes) -> None:
        self._cache_dir.mkdir(parents=True, exist_ok=True)
        target = self._cache_dir / name
        tmp = self._cache_dir / f"{name}.part"
        with self._lock:
            tmp.write_bytes(data)
            os.replace(tmp, target)
