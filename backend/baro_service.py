"""Void Trader inventory and Warframe Market comparison service."""

from __future__ import annotations

import concurrent.futures
import re
import time
import urllib.parse
from typing import Callable

SAFE_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,119}$")


def _to_int(value: object, default: int = 0) -> int:
    try:
        return int(value or default)
    except (TypeError, ValueError):
        return default

from .baro_helpers import (
    build_wfm_maps,
    format_iso_now,
    humanize_uid,
    match_wfm_item,
    parse_iso,
    parse_oracle_trader,
    parse_stat_trader,
    parse_top_orders,
)
from .cache import DiskCacheStore
from .catalog import CatalogRepository
from .config import AppConfig
from .market_service import iso


class BaroService:
    def __init__(
        self,
        catalog_repo: CatalogRepository,
        cache_store: DiskCacheStore,
        http_client: object,
        wfm_client: object,
        config: AppConfig,
        *,
        clock: Callable[[], float] = time.time,
        logger: Callable[[str], None] | None = None,
    ) -> None:
        self._catalog = catalog_repo
        self._cache = cache_store
        self._http = http_client
        self._wfm = wfm_client
        self._config = config
        self._clock = clock
        self._logger = logger or (lambda _message: None)

    def _get_trader(self, force: bool) -> tuple[dict, float, bool]:
        try:
            trader, timestamp, stale = self._cache.get_or_fetch(
                "wf_baro_oracle_v1",
                self._config.ttl_market,
                lambda: parse_oracle_trader(
                    self._http.get_json(self._config.oracle_worldstate_url),
                    self._clock() * 1000.0,
                ),
                force=force,
            )
            if trader:
                return trader, timestamp, stale
            raise ValueError("oracle 未返回奸商数据")
        except Exception as exc:
            self._logger(f"Oracle 奸商数据失败，尝试 warframestat: {exc}")
            return self._cache.get_or_fetch(
                "wf_void_trader_v1",
                self._config.ttl_market,
                lambda: parse_stat_trader(self._http.get_json(self._config.wf_baro_url)),
                force=force,
            )

    def _get_wfm_items(self, force: bool) -> list:
        def parse(raw: object) -> list:
            data = raw.get("data") if isinstance(raw, dict) else raw
            return data if isinstance(data, list) else []

        data, _, _ = self._cache.get_or_fetch(
            "wfm_items_v2_zh",
            self._config.ttl_wfm_items,
            lambda: parse(
                self._wfm.get_json(
                    self._config.wm_base + "/v2/items",
                    headers={"Language": "zh-hans"},
                )
            ),
            force=force,
        )
        return data if isinstance(data, list) else []

    def _get_top(self, slug: str, force: bool) -> tuple[dict, float, bool]:
        if not SAFE_SLUG_RE.match(slug or ""):
            raise ValueError(f"invalid slug: {slug!r}")
        url = self._config.wm_base + "/v2/orders/item/" + urllib.parse.quote(slug, safe="") + "/top"
        return self._cache.get_or_fetch(
            "wfm_top_" + slug,
            self._config.ttl_market,
            lambda: parse_top_orders(self._wfm.get_json(url)),
            force=force,
        )

    def _inventory_row(self, entry: dict, uid: str, name: str, wfm_item: dict | None, results: dict) -> dict:
        market = None
        note = ""
        if wfm_item:
            slug = wfm_item.get("slug") or ""
            result, error = results.get(slug, (None, None))
            if error is not None:
                note = "WFM 报价获取失败"
                self._logger(f"WFM top 失败 {slug}: {error}")
            else:
                top, order_timestamp, order_stale = result
                if top and top.get("lowestSell") is not None:
                    market = {
                        "lowestSell": top["lowestSell"],
                        "lowestBuy": top.get("lowestBuy"),
                        "sellCount": top.get("sellCount") or 0,
                        "fetchedAt": iso(order_timestamp),
                        "stale": bool(order_stale),
                    }
                else:
                    note = "WFM 暂无在线卖单"
        else:
            note = "WFM 无可交易条目"
        slug = (wfm_item or {}).get("slug") or ""
        tradable = bool(slug and SAFE_SLUG_RE.match(slug))
        return {
            "item": name,
            "en": self._catalog.wfm_item_name(wfm_item) if wfm_item else name,
            "zh": self._catalog.zh_name(uid, name, wfm_item),
            "uniqueName": uid,
            "ducats": _to_int(entry.get("ducats"), 0),
            "credits": _to_int(entry.get("credits"), 0),
            "slug": slug,
            "tradable": tradable,
            "wfmUrl": f"https://warframe.market/zh-hans/items/{urllib.parse.quote(slug, safe='')}" if tradable else "",
            "icon": self._catalog.wfm_item_icon(wfm_item),
            "market": market,
            "marketNote": note,
        }

    def _fetch_prices(self, slugs: list[str], force: bool) -> dict:
        results = {}
        if not slugs:
            return results
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            futures = {slug: pool.submit(self._get_top, slug, force) for slug in slugs}
            for slug, future in futures.items():
                try:
                    results[slug] = (future.result(), None)
                except Exception as exc:
                    results[slug] = (None, exc)
        return results

    def get_data(self, *, force: bool = False) -> dict:
        trader, timestamp, stale = self._get_trader(force)
        try:
            maps = build_wfm_maps(self._get_wfm_items(force), self._catalog)
        except Exception as exc:
            self._logger(f"无法获取 WFM 物品目录: {exc}")
            maps = {"items": [], "by_ref": {}, "by_name": {}, "by_slug": {}}
        now = format_iso_now(self._clock)
        activation, expiry = parse_iso(trader.get("activation")), parse_iso(trader.get("expiry"))
        active = bool(activation and expiry and activation <= now <= expiry)
        rows = []
        for entry in trader.get("inventory") or []:
            if not isinstance(entry, dict):
                continue
            uid = entry.get("uniqueName") or ""
            name = (entry.get("item") or "").strip()
            wfm_item = match_wfm_item(uid, name, maps, self._catalog)
            if not name:
                name = self._catalog.wfm_item_name(wfm_item) if wfm_item else humanize_uid(uid)
            rows.append((entry, uid, name, wfm_item))
        slugs = list(dict.fromkeys(
            (item or {}).get("slug") for _, _, _, item in rows if (item or {}).get("slug")
        ))
        results = self._fetch_prices(slugs, force)
        return {
            "fetchedAt": iso(timestamp),
            "stale": bool(stale),
            "active": active,
            "activation": trader.get("activation") or "",
            "expiry": trader.get("expiry") or "",
            "location": trader.get("location") or "",
            "character": trader.get("character") or "Baro Ki'Teer",
            "source": trader.get("source") or "",
            "inventory": [
                self._inventory_row(*row, results=results)
                for row in rows
            ],
        }
