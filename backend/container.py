"""Composition root for backend configuration, adapters, and services."""

from __future__ import annotations

import threading
import time
from typing import Callable

from .baro_service import BaroService
from .cache import DiskCacheStore
from .catalog import CatalogRepository
from .config import AppConfig
from .http_client import HttpJsonClient, RateLimitedHttpClient
from .http_handler import create_handler_class
from .market_service import JunkMarketService
from .worldstate_service import WorldStateService


class ServiceContainer:
    def __init__(self, config: AppConfig | None = None) -> None:
        self.config = config or AppConfig.from_root()
        self.cache_store = DiskCacheStore(self.config.cache_dir, logger=self.log)
        self.base_http_client = HttpJsonClient(
            user_agent=self.config.user_agent,
            timeout=self.config.request_timeout,
            attempts=self.config.retry_attempts,
            retry_delay=self.config.retry_delay,
        )
        self.wfm_client = RateLimitedHttpClient(
            HttpJsonClient(
                user_agent=self.config.user_agent,
                timeout=self.config.wfm_timeout,
                attempts=4,
                retry_delay=self.config.retry_delay,
            ),
            min_interval=self.config.wm_rate_interval,
        )
        self.catalog_repo = CatalogRepository(
            self.config,
            http_client=self.base_http_client,
            logger=self.log,
        )
        self.junk_service = JunkMarketService(
            self.catalog_repo,
            self.cache_store,
            self.wfm_client,
            self.config,
            logger=self.log,
        )
        self.baro_service = BaroService(
            self.catalog_repo,
            self.cache_store,
            self.base_http_client,
            self.wfm_client,
            self.config,
            logger=self.log,
        )
        self.worldstate_service = WorldStateService(
            self.catalog_repo,
            self.cache_store,
            self.base_http_client,
            self.wfm_client,
            self.config,
            logger=self.log,
        )

    @staticmethod
    def log(message: str) -> None:
        print(f"[market] {message}", flush=True)

    def handler_class(self) -> type:
        return create_handler_class(self)

    def warmup(self) -> None:
        services = (
            ("junk", self.junk_service.get_data),
            ("baro", self.baro_service.get_data),
            ("worldstate", self.worldstate_service.get_data),
        )
        for name, fetch in services:
            try:
                started = time.time()
                data = fetch(force=False)
                count = len(data.get("items") or data.get("inventory") or data.get("cycles") or {})
                self.log(f"预热 {name} 完成: {count} 项, {time.time() - started:.1f}s")
            except Exception as exc:
                self.log(f"预热 {name} 失败: {exc}")

    def start_background_warmup(self) -> threading.Thread:
        thread = threading.Thread(target=self.warmup, daemon=True)
        thread.start()
        return thread
