"""Prime junk market analysis service."""

from __future__ import annotations

import datetime as dt
import math
import statistics
from typing import Callable

from .cache import DiskCacheStore
from .catalog import CatalogRepository
from .config import AppConfig


TIER_DEFS = [
    ("gold", "金垃圾", 100),
    ("gold-", "假金", 65),
    ("silver", "银垃圾", 45),
    ("silver-", "假银", 25),
    ("bronze", "铜垃圾", 15),
]


def iso(timestamp: float) -> str:
    return dt.datetime.fromtimestamp(timestamp, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _number(value: object, digits: int = 2) -> float | None:
    try:
        return round(float(value), digits) if value is not None else None
    except (TypeError, ValueError):
        return None


class JunkMarketService:
    def __init__(
        self,
        catalog_repo: CatalogRepository,
        cache_store: DiskCacheStore,
        wfm_client: object,
        config: AppConfig,
        *,
        logger: Callable[[str], None] | None = None,
    ) -> None:
        self._catalog = catalog_repo
        self._cache = cache_store
        self._wfm = wfm_client
        self._config = config
        self._logger = logger or (lambda _message: None)

    def _get_ducats(self, force: bool = False) -> tuple[list, float, bool]:
        def parse(raw: object) -> list:
            payload = raw.get("payload") if isinstance(raw, dict) else {}
            rows = (payload or {}).get("previous_hour")
            if not isinstance(rows, list):
                rows = (payload or {}).get("previous_day") or []
            return rows if isinstance(rows, list) else []

        rows, timestamp, stale = self._cache.get_or_fetch(
            "wfm_ducats_v1",
            self._config.ttl_market,
            lambda: parse(self._wfm.get_json(self._config.wm_base + "/v1/tools/ducats")),
            force=force,
        )
        return rows if isinstance(rows, list) else [], timestamp, stale

    @staticmethod
    def _item_row(item: dict, stat: dict) -> dict:
        wa = _number(stat.get("wa_price") if stat.get("wa_price") is not None else stat.get("median"))
        median = _number(stat.get("median"))
        ducats_per_platinum = _number(stat.get("ducats_per_platinum"))
        if ducats_per_platinum is None and wa:
            ducats_per_platinum = round(float(item.get("ducats") or 0) / wa, 2)
        try:
            volume = int(stat.get("volume") or 0)
        except (TypeError, ValueError):
            volume = 0
        return {
            "id": item.get("id") or "",
            "slug": item.get("slug") or "",
            "en": item.get("en") or "",
            "zh": item.get("zh") or item.get("en") or "",
            "icon": item.get("icon") or "",
            "gameRef": item.get("gameRef") or "",
            "ducats": int(item.get("ducats") or 0),
            "tier": item.get("tier") or "",
            "rootZh": item.get("rootZh") or "",
            "wa": wa,
            "median": median,
            "volume": volume,
            "dpp": ducats_per_platinum,
        }

    @staticmethod
    def _tier_rows(items: list[dict]) -> list[dict]:
        tiers = []
        for key, name, ducats in TIER_DEFS:
            priced = [item for item in items if item["ducats"] == ducats and item["wa"] is not None and item["wa"] > 0]
            prices = sorted(item["wa"] for item in priced)
            reference = low = None
            if prices:
                low = prices[0]
                sample_size = max(5, math.ceil(len(prices) * 0.2)) if len(prices) >= 10 else max(1, math.ceil(len(prices) * 0.5))
                reference = round(float(statistics.median(prices[:sample_size])), 2)
            tiers.append({
                "key": key,
                "name": name,
                "ducats": ducats,
                "total": sum(1 for item in items if item["ducats"] == ducats),
                "priced": len(priced),
                "refPrice": reference,
                "lowPrice": low,
                "volume": sum(item["volume"] for item in priced),
            })
        return tiers

    def get_data(self, *, force: bool = False) -> dict:
        rows, timestamp, stale = self._get_ducats(force)
        stats = {
            row["item"]: row
            for row in rows
            if isinstance(row, dict) and row.get("item")
        }
        catalog = self._catalog.load_catalog()
        items = [self._item_row(item, stats.get(item.get("id")) or {}) for item in catalog]
        stats_at = next(
            (
                stats[item["id"]]["datetime"]
                for item in catalog
                if item.get("id") in stats and stats[item["id"]].get("datetime")
            ),
            "",
        )
        tiers = self._tier_rows(items)
        gold = next((tier for tier in tiers if tier["key"] == "gold"), None)
        suggested_rate = round(100.0 / gold["refPrice"], 2) if gold and gold.get("refPrice") else 5.0
        return {
            "fetchedAt": iso(timestamp),
            "statsAt": stats_at,
            "stale": bool(stale),
            "suggestedRate": suggested_rate,
            "tiers": tiers,
            "items": items,
        }
