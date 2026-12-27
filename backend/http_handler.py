"""Thin HTTP routing and hardened static-file handler factory."""

from __future__ import annotations

import json
import posixpath
import threading
import time
import urllib.parse
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from typing import Callable

from .market_service import iso

PUBLIC_ROOT_FILES = frozenset({
    "/index.html",
    "/app.js",
    "/data.js",
    "/inflate.js",
    "/style.css",
    "/favicon.ico",
    "/favicon.svg",
    "/favicon-32.png",
    "/apple-touch-icon.png",
})
PUBLIC_PREFIXES = ("/prototypes/", "/assets/", "/market/")
PROTOTYPE_CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com; "
    "img-src 'self' data: https://raw.githubusercontent.com https://cdn.warframestat.us https://cdn.jsdelivr.net; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'none'"
)
MIN_FORCE_REFRESH_SECONDS = 30.0


def is_forbidden_path(request_path: str) -> bool:
    decoded = urllib.parse.unquote(request_path or "").replace("\\", "/")
    if "\x00" in decoded:
        return True
    raw_parts = [part for part in decoded.split("/") if part]
    if any(part == ".." or part.startswith(".") for part in raw_parts):
        return True
    normalized = posixpath.normpath("/" + decoded.lstrip("/"))
    if normalized == "/" or normalized in PUBLIC_ROOT_FILES:
        return False
    if normalized.startswith("/api/"):
        return False
    if normalized == "/prototypes":
        return False
    return not normalized.startswith(PUBLIC_PREFIXES)


def create_handler_class(
    container: object,
    *,
    logger: Callable[[str], None] | None = None,
    clock: Callable[[], float] = time.monotonic,
    refresh_cooldown: float = MIN_FORCE_REFRESH_SECONDS,
) -> type:
    log = logger or container.log
    root_resolved = Path(container.config.root_dir).resolve()
    refresh_lock = threading.Lock()
    last_force_refresh: dict[str, float] = {}

    def allow_force_refresh(route: str) -> bool:
        now = clock()
        with refresh_lock:
            prev = last_force_refresh.get(route, float("-inf"))
            if now - prev < refresh_cooldown:
                return False
            last_force_refresh[route] = now
            return True

    class Handler(SimpleHTTPRequestHandler):
        server_version = "SolRelay"
        sys_version = ""

        def __init__(self, *args: object, **kwargs: object) -> None:
            super().__init__(*args, directory=str(root_resolved), **kwargs)

        def end_headers(self) -> None:
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
            req_path = urllib.parse.urlparse(self.path or "").path
            if req_path.startswith("/prototypes/"):
                self.send_header("Content-Security-Policy", PROTOTYPE_CSP)
            if req_path.startswith("/assets/"):
                self.send_header("Cache-Control", "public, max-age=86400")
            super().end_headers()

        def list_directory(self, path: str) -> None:
            self._json_response(404, {"error": "not found"})
            return None

        def translate_path(self, path: str) -> str:
            translated = Path(super().translate_path(path)).resolve()
            if not translated.is_relative_to(root_resolved):
                return str(root_resolved / "__forbidden__")
            return str(translated)

        def log_message(self, fmt: str, *args: object) -> None:
            if "/api/" in (self.path or ""):
                log(fmt % args)
            else:
                super().log_message(fmt, *args)

        def _json_response(self, code: int, payload: object, *, head_only: bool = False) -> None:
            body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if head_only:
                return
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _blocked(self, *, head_only: bool = False) -> bool:
            if is_forbidden_path(urllib.parse.urlparse(self.path or "").path):
                self._json_response(404, {"error": "not found"}, head_only=head_only)
                return True
            return False

        def do_GET(self) -> None:
            if self._blocked():
                return
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path.startswith("/api/"):
                self._handle_api(parsed, head_only=False)
                return
            super().do_GET()

        def do_HEAD(self) -> None:
            if self._blocked(head_only=True):
                return
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path.startswith("/api/"):
                self._handle_api(parsed, head_only=True)
                return
            super().do_HEAD()

        @staticmethod
        def _refresh_requested(query: str) -> bool:
            values = urllib.parse.parse_qs(query or "").get("refresh") or [""]
            return values[0] in ("1", "true", "yes")

        def _handle_api(self, parsed: urllib.parse.ParseResult, *, head_only: bool) -> None:
            if parsed.path.startswith("/api/img/"):
                self._handle_image_proxy(parsed.path[len("/api/img/"):], head_only=head_only)
                return
            want_force = self._refresh_requested(parsed.query)
            force = want_force and not head_only and allow_force_refresh(parsed.path)
            routes = {
                "/api/worldstate": lambda: container.worldstate_service.get_data(force=force),
                "/api/bounties": lambda: container.get_market_fast("bounties", force=force),
                "/api/market/junk": lambda: container.get_market_fast("junk", force=force),
                "/api/market/baro": lambda: container.get_market_fast("baro", force=force),
                "/api/market/health": lambda: {"ok": True, "time": iso(time.time())},
            }
            action = routes.get(parsed.path)
            if action is None:
                self._json_response(404, {"error": "unknown api endpoint"}, head_only=head_only)
                return
            if head_only:
                self._json_response(200, {"ok": True}, head_only=True)
                return
            try:
                self._json_response(200, action())
            except Exception as exc:
                log(f"API 错误 {parsed.path}: {exc}")
                self._json_response(502, {"error": "upstream unavailable", "code": "UPSTREAM_ERROR"})

        def _handle_image_proxy(self, img_name: str, *, head_only: bool) -> None:
            result = container.image_cache_service.get_image(img_name)
            if result is None:
                self._json_response(404, {"error": "image not found"}, head_only=head_only)
                return
            data, ctype = result
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "public, max-age=2592000, immutable")
            self.end_headers()
            if not head_only:
                try:
                    self.wfile.write(data)
                except (BrokenPipeError, ConnectionResetError):
                    pass

    return Handler
