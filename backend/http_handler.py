"""Thin HTTP routing and hardened static-file handler factory."""

from __future__ import annotations

import json
import posixpath
import time
import urllib.parse
from http.server import SimpleHTTPRequestHandler
from typing import Callable

from .market_service import iso


def is_forbidden_path(request_path: str) -> bool:
    decoded = urllib.parse.unquote(request_path or "").replace("\\", "/")
    normalized = posixpath.normpath("/" + decoded.lstrip("/"))
    return any(part.startswith(".") for part in normalized.split("/") if part)


def create_handler_class(container: object, *, logger: Callable[[str], None] | None = None) -> type:
    log = logger or container.log

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args: object, **kwargs: object) -> None:
            super().__init__(*args, directory=str(container.config.root_dir), **kwargs)

        def end_headers(self) -> None:
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            super().end_headers()

        def log_message(self, fmt: str, *args: object) -> None:
            if "/api/" in (self.path or ""):
                log(fmt % args)
            else:
                super().log_message(fmt, *args)

        def _json_response(self, code: int, payload: object) -> None:
            body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _blocked(self) -> bool:
            if is_forbidden_path(urllib.parse.urlparse(self.path or "").path):
                self._json_response(404, {"error": "not found"})
                return True
            return False

        def do_GET(self) -> None:
            if self._blocked():
                return
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path == "/api/worldstate":
                force = self._refresh_requested(parsed.query)
                try:
                    self._json_response(200, container.worldstate_service.get_data(force=force))
                except Exception as exc:
                    log(f"API 错误 {parsed.path}: {exc}")
                    self._json_response(502, {"error": str(exc)})
                return
            if parsed.path.startswith("/api/"):
                self._handle_market_api(parsed)
                return
            super().do_GET()

        def do_HEAD(self) -> None:
            if not self._blocked():
                super().do_HEAD()

        @staticmethod
        def _refresh_requested(query: str) -> bool:
            values = urllib.parse.parse_qs(query or "").get("refresh") or [""]
            return values[0] in ("1", "true", "yes")

        def _handle_market_api(self, parsed: urllib.parse.ParseResult) -> None:
            force = self._refresh_requested(parsed.query)
            routes = {
                "/api/market/junk": lambda: container.junk_service.get_data(force=force),
                "/api/market/baro": lambda: container.baro_service.get_data(force=force),
                "/api/market/health": lambda: {"ok": True, "time": iso(time.time())},
            }
            action = routes.get(parsed.path)
            if action is None:
                self._json_response(404, {"error": "unknown market endpoint"})
                return
            try:
                self._json_response(200, action())
            except Exception as exc:
                log(f"API 错误 {parsed.path}: {exc}")
                self._json_response(502, {"error": str(exc)})

    return Handler
