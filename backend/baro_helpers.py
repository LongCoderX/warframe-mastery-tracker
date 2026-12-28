"""Pure parsing and matching helpers for Void Trader data."""

from __future__ import annotations

import datetime as dt
import re
from typing import Callable

from .catalog import CatalogRepository
from .market_service import iso

RELAY_NAMES = {"MercuryHUB": "水星 · 拉伦达中继站", "EarthHUB": "地球 · 斯特拉塔中继站",
               "SaturnHUB": "土星 · 克罗尼亚中继站", "PlutoHUB": "冥王星 · 奥克斯中继站",
               "VenusHUB": "金星 · 维斯珀中继站"}


def date_ms(value: object) -> int:
    try:
        date = value.get("$date") if isinstance(value, dict) else value
        if isinstance(date, dict):
            return int(date.get("$numberLong") or 0)
        if isinstance(date, (int, float, str)):
            return int(date)
    except (TypeError, ValueError):
        pass
    return 0


def date_iso(value: object) -> str:
    ms = date_ms(value)
    return iso(ms / 1000.0) if ms > 0 else ""


def parse_iso(value: object) -> dt.datetime | None:
    try:
        parsed = dt.datetime.fromisoformat(str(value or "").replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return None


def humanize_uid(uid: object) -> str:
    last = str(uid or "").rstrip("/").split("/")[-1]
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", last).strip() or "Unknown Item"


def trader_score(trader: dict, now_ms: float) -> float:
    activation, expiry = date_ms(trader.get("Activation")), date_ms(trader.get("Expiry"))
    if activation and expiry and activation <= now_ms <= expiry:
        return 0
    if activation and activation > now_ms:
        return activation - now_ms
    return abs(expiry - now_ms) + 1e9 if expiry else 1e18


def parse_oracle_trader(raw: object, now_ms: float) -> dict:
    traders = raw.get("VoidTraders") if isinstance(raw, dict) else None
    if not isinstance(traders, list) or not traders:
        return {}
    best = min((t for t in traders if isinstance(t, dict)), key=lambda t: trader_score(t, now_ms), default=None)
    if not best:
        return {}
    node = best.get("Node") or ""
    inventory = [{"item": "", "uniqueName": e.get("ItemType") or "", "ducats": int(e.get("PrimePrice") or 0),
                  "credits": int(e.get("RegularPrice") or 0)}
                 for e in best.get("Manifest") or [] if isinstance(e, dict)]
    identifier = best.get("_id")
    return {"id": identifier.get("$oid") if isinstance(identifier, dict) else "",
            "activation": date_iso(best.get("Activation")), "expiry": date_iso(best.get("Expiry")),
            "location": RELAY_NAMES.get(node, node or "未知地点"), "node": node,
            "character": best.get("Character") or "Baro Ki'Teer", "inventory": inventory,
            "source": "oracle.browse.wf"}


def parse_stat_trader(raw: object) -> dict:
    if not isinstance(raw, dict):
        return {}
    return {"id": raw.get("id") or "", "activation": raw.get("activation") or "",
            "expiry": raw.get("expiry") or "", "location": raw.get("location") or "",
            "character": raw.get("character") or "Baro Ki'Teer",
            "inventory": raw.get("inventory") if isinstance(raw.get("inventory"), list) else [],
            "source": "warframestat.us"}


def _order_prices(orders: object) -> list[int]:
    prices = []
    for order in orders or []:
        try:
            if (isinstance(order, dict) and order.get("visible", True) and int(order.get("quantity") or 0) > 0
                    and order.get("platinum") is not None):
                prices.append(int(order["platinum"]))
        except (TypeError, ValueError):
            pass
    return prices


def parse_top_orders(raw: object) -> dict:
    data = (raw or {}).get("data") or {}
    sells, buys = _order_prices(data.get("sell")), _order_prices(data.get("buy"))
    return {"lowestSell": min(sells) if sells else None, "lowestBuy": max(buys) if buys else None,
            "sellCount": len(sells), "buyCount": len(buys)}


def build_wfm_maps(items: list, catalog: CatalogRepository) -> dict:
    by_ref, by_name, by_slug = {}, {}, {}
    for item in items:
        if not isinstance(item, dict):
            continue
        if slug := item.get("slug") or "":
            by_slug[slug] = item
        if ref := catalog.norm_ref(item.get("gameRef")).lower():
            by_ref.setdefault(ref, item)
        if name := catalog.wfm_item_name(item):
            by_name.setdefault(catalog.norm_item_name(name), item)
    return {"items": items, "by_ref": by_ref, "by_name": by_name, "by_slug": by_slug}


def match_wfm_item(uid: str, name: str, maps: dict, catalog: CatalogRepository) -> dict | None:
    ref = catalog.norm_ref(uid).lower()
    if ref in maps["by_ref"]:
        return maps["by_ref"][ref]
    if (key := catalog.norm_item_name(name)) in maps["by_name"]:
        return maps["by_name"][key]
    trimmed = re.sub(r"(?i)(bronze|silver|gold)$", "", ref)
    return maps["by_ref"].get(trimmed)


def format_iso_now(clock: Callable[[], float]) -> dt.datetime:
    return dt.datetime.fromtimestamp(clock(), dt.timezone.utc)
