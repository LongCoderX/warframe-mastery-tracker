"""Composition root for backend configuration, adapters, and services."""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path

from .baro_service import BaroService
from .bounties_service import BountiesService
from .cache import DiskCacheStore
from .catalog import CatalogRepository
from .config import AppConfig
from .http_client import HttpJsonClient, RateLimitedHttpClient
from .http_handler import create_handler_class
from .image_cache_service import ImageCacheService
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
        self.bounties_service = BountiesService(
            self.catalog_repo,
            self.cache_store,
            self.base_http_client,
            self.config,
            logger=self.log,
        )
        self.image_cache_service = ImageCacheService(
            featured_dir=Path(self.config.root_dir) / "assets" / "items",
            cache_dir=Path(self.config.cache_dir) / "img",
            user_agent=self.config.user_agent,
            logger=self.log,
        )
        self._warm_ready: dict[str, bool] = {}

    @staticmethod
    def log(message: str) -> None:
        print(f"[market] {message}", flush=True)

    def read_static_snapshot(self, kind: str) -> dict | None:
        path = Path(self.config.root_dir) / "market" / f"{kind}.json"
        try:
            if path.is_file():
                data = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    return data
        except Exception:
            pass
        return None

    def get_market_fast(self, kind: str, *, force: bool = False) -> dict:
        """Serve instant cached/snapshot data without blocking cold start, refreshing in background."""
        service = {
            "junk": self.junk_service,
            "baro": self.baro_service,
            "bounties": self.bounties_service,
        }[kind]
        if not force and not self._warm_ready.get(kind):
            snap = self.read_static_snapshot(kind)
            if snap:
                self._trigger_async_refresh(kind, service)
                return snap
        data = service.get_data(force=force)
        self._warm_ready[kind] = True
        return data

    def _trigger_async_refresh(self, kind: str, service: object) -> None:
        if self._warm_ready.get(f"{kind}_inflight"):
            return
        self._warm_ready[f"{kind}_inflight"] = True

        def job() -> None:
            try:
                service.get_data(force=False)
                self._warm_ready[kind] = True
            except Exception as exc:
                self.log(f"后台刷新 {kind} 失败: {exc}")
            finally:
                self._warm_ready[f"{kind}_inflight"] = False

        threading.Thread(target=job, daemon=True).start()

    def handler_class(self) -> type:
        return create_handler_class(self)

    def warmup(self) -> None:
        services = (
            ("junk", self.junk_service.get_data),
            ("baro", self.baro_service.get_data),
            ("bounties", self.bounties_service.get_data),
            ("worldstate", self.worldstate_service.get_data),
        )
        for name, fetch in services:
            try:
                started = time.time()
                data = fetch(force=False)
                self._warm_ready[name] = True
                count = len(data.get("items") or data.get("inventory") or data.get("cycles") or {})
                self.log(f"预热 {name} 完成: {count} 项, {time.time() - started:.1f}s")
            except Exception as exc:
                self.log(f"预热 {name} 失败: {exc}")

    def start_background_warmup(self) -> threading.Thread:
        thread = threading.Thread(target=self.warmup, daemon=True)
        thread.start()
        return thread
