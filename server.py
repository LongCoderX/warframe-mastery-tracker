#!/usr/bin/env python3
"""Thin CLI entry point for the modular Warframe tracker server."""

from __future__ import annotations

import argparse
from http.server import ThreadingHTTPServer

from backend.container import ServiceContainer


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Warframe tracker local server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-warm", action="store_true", help="不在启动时预热行情缓存")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    container = ServiceContainer()
    if not args.no_warm:
        container.start_background_warmup()
    httpd = ThreadingHTTPServer((args.host, args.port), container.handler_class())
    print(f"Warframe 精通追踪: http://{args.host}:{args.port}/")
    print("行情缓存 TTL: 5 分钟（WFM 物品目录 24 小时），Ctrl+C 停止")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
