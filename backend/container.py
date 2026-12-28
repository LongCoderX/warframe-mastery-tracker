"""Composition root wiring config, adapters, and services."""
from __future__ import annotations
import json
import os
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
MARKET_CACHE_KEYS = {"junk": "wfm_ducats_v1", "baro": "wf_baro_oracle_v1", "bounties": "wf_bounties_v1"}
def encode_json(payload: object) -> bytes: return json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
class ServiceContainer:
    def __init__(self, config: AppConfig | None = None) -> None:
        self.config = config or AppConfig.from_root(); c = self.config
        self.cache_store = DiskCacheStore(c.cache_dir, logger=self.log)
        self.base_http_client = HttpJsonClient(user_agent=c.user_agent, timeout=c.request_timeout,
                                               attempts=c.retry_attempts, retry_delay=c.retry_delay)
        self.wfm_client = RateLimitedHttpClient(
            HttpJsonClient(user_agent=c.user_agent, timeout=c.wfm_timeout, attempts=4, retry_delay=c.retry_delay),
            min_interval=c.wm_rate_interval)
        self.catalog_repo = CatalogRepository(c, http_client=self.base_http_client, logger=self.log)
        args = (self.catalog_repo, self.cache_store)
        self.junk_service = JunkMarketService(*args, self.wfm_client, c, logger=self.log)
        self.baro_service = BaroService(*args, self.base_http_client, self.wfm_client, c, logger=self.log)
        self.worldstate_service = WorldStateService(*args, self.base_http_client, self.wfm_client, c, logger=self.log)
        self.bounties_service = BountiesService(*args, self.base_http_client, c, logger=self.log)
        self.image_cache_service = ImageCacheService(
            featured_dir=Path(c.root_dir) / "assets" / "items", cache_dir=Path(c.cache_dir) / "img",
            user_agent=c.user_agent, logger=self.log)
        self._warm_ready: dict[str, bool] = {}; self._body_cache: dict[str, tuple[int, bytes]] = {}
    @staticmethod
    def log(message: str) -> None: print(f"[market] {message}", flush=True)
    def read_static_snapshot(self, kind: str) -> dict | None:
        path = Path(self.config.root_dir) / "market" / f"{kind}.json"
        try:
            if path.is_file():
                data = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(data, dict): return data
        except Exception: pass
        return None
    def get_market_fast(self, kind: str, *, force: bool = False) -> dict:
        """Serve instant cached/snapshot data without blocking cold start, refreshing in background."""
        service = {"junk": self.junk_service, "baro": self.baro_service, "bounties": self.bounties_service}[kind]
        if not force and not self._warm_ready.get(kind):
            snap = self.read_static_snapshot(kind)
            if snap:
                self._trigger_async_refresh(kind, service)
                return snap
        data = service.get_data(force=force); self._warm_ready[kind] = True
        return data
    def get_market_body(self, kind: str, *, force: bool = False) -> bytes:
        """Return pre-encoded JSON bytes, reusing them while the backing cache file is unchanged."""
        if force: return encode_json(self.get_market_fast(kind, force=True))
        try: sig = os.stat(self.cache_store.path_for(MARKET_CACHE_KEYS[kind])).st_mtime_ns
        except OSError: sig = None
        hit = self._body_cache.get(kind)
        if sig is not None and hit and hit[0] == sig: return hit[1]
        body = encode_json(self.get_market_fast(kind, force=False)); self._cache_body(kind, body)
        return body
    def _cache_body(self, kind: str, data: object) -> None:
        try: sig = os.stat(self.cache_store.path_for(MARKET_CACHE_KEYS[kind])).st_mtime_ns
        except OSError: return
        self._body_cache[kind] = (sig, data if isinstance(data, bytes) else encode_json(data))
    def _trigger_async_refresh(self, kind: str, service: object) -> None:
        if self._warm_ready.get(f"{kind}_inflight"): return
        self._warm_ready[f"{kind}_inflight"] = True
        def job() -> None:
            try:
                data = service.get_data(force=False); self._warm_ready[kind] = True; self._cache_body(kind, data)
            except Exception as exc: self.log(f"后台刷新 {kind} 失败: {exc}")
            finally: self._warm_ready[f"{kind}_inflight"] = False
        threading.Thread(target=job, daemon=True).start()
    def handler_class(self) -> type: return create_handler_class(self)
    def warmup(self) -> None:
        services = (("junk", self.junk_service.get_data), ("baro", self.baro_service.get_data),
                    ("bounties", self.bounties_service.get_data), ("worldstate", self.worldstate_service.get_data))
        for name, fetch in services:
            try:
                started = time.time(); data = fetch(force=False)
                self._warm_ready[name] = True
                if name in MARKET_CACHE_KEYS: self._cache_body(name, data)
                count = len(data.get("items") or data.get("inventory") or data.get("cycles") or {})
                self.log(f"预热 {name} 完成: {count} 项, {time.time() - started:.1f}s")
            except Exception as exc: self.log(f"预热 {name} 失败: {exc}")
    def start_background_warmup(self) -> threading.Thread:
        thread = threading.Thread(target=self.warmup, daemon=True); thread.start()
        return thread
