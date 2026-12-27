#!/usr/bin/env python3
"""Thin CLI entry point & legacy snapshot facade for the Warframe tracker server."""

from __future__ import annotations

import argparse
import sys
from http.server import ThreadingHTTPServer

from backend.container import ServiceContainer

_default_container: ServiceContainer | None = None


def _get_container() -> ServiceContainer:
    global _default_container
    if _default_container is None:
        _default_container = ServiceContainer()
    return _default_container


def get_junk_data(force: bool = False) -> dict:
    """Backward-compatible facade used by scripts/build_market_snapshot.py."""
    return _get_container().junk_service.get_data(force=force)


def get_baro_data(force: bool = False) -> dict:
    """Backward-compatible facade used by scripts/build_market_snapshot.py."""
    return _get_container().baro_service.get_data(force=force)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Warframe tracker local server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-warm", action="store_true", help="不在启动时预热行情缓存")
    args = parser.parse_args()
    if not (1 <= args.port <= 65535):
        parser.error("--port 必须在 1 到 65535 之间")
    return args


def main() -> None:
    args = parse_args()
    if args.host not in ("127.0.0.1", "localhost", "::1"):
        print(f"[warn] 正在监听非回环地址 {args.host}，请确保处于可信局域网环境", file=sys.stderr)
    container = ServiceContainer()
    if not args.no_warm:
        container.start_background_warmup()
    httpd = ThreadingHTTPServer((args.host, args.port), container.handler_class())
    print(f"暖阳中继站 · SolRelay: http://{args.host}:{args.port}/prototypes/")
    print(f"原版精通追踪入口:     http://{args.host}:{args.port}/")
    print("行情缓存 TTL: 5 分钟（WFM 物品目录 24 小时），Ctrl+C 停止")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
