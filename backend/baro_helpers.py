"""Pure parsing and matching helpers for Void Trader data."""

from __future__ import annotations

import datetime as dt
import re
from typing import Callable

from .catalog import CatalogRepository
from .market_service import iso


RELAY_NAMES = {
    "MercuryHUB": "Larunda Relay (Mercury)",
    "EarthHUB": "Strata Relay (Earth)",
    "SaturnHUB": "Kronia Relay (Saturn)",
    "PlutoHUB": "Orcus Relay (Pluto)",
    "VenusHUB": "Vesper Relay (Venus)",
}


def date_ms(value: object) -> int:
    try:
        date = value.get("$date") if isinstance(value, dict) else None
        if isinstance(date, dict):
            return int(date.get("$numberLong") or 0)
        if isinstance(date, (int, float, str)):
            return int(date)
    except (TypeError, ValueError):
        pass
    return 0


def date_iso(value: object) -> str:
    milliseconds = date_ms(value)
    return iso(milliseconds / 1000.0) if milliseconds > 0 else ""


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
    best = min(
        (trader for trader in traders if isinstance(trader, dict)),
        key=lambda trader: trader_score(trader, now_ms),
        default=None,
    )
    if not best:
        return {}
    node = best.get("Node") or ""
    inventory = [{
        "item": "",
        "uniqueName": entry.get("ItemType") or "",
        "ducats": int(entry.get("PrimePrice") or 0),
        "credits": int(entry.get("RegularPrice") or 0),
    } for entry in best.get("Manifest") or [] if isinstance(entry, dict)]
    identifier = best.get("_id")
    return {
        "id": identifier.get("$oid") if isinstance(identifier, dict) else "",
        "activation": date_iso(best.get("Activation")),
        "expiry": date_iso(best.get("Expiry")),
        "location": RELAY_NAMES.get(node, node or "未知地点"),
        "node": node,
        "character": best.get("Character") or "Baro Ki'Teer",
        "inventory": inventory,
        "source": "oracle.browse.wf",
    }


def parse_stat_trader(raw: object) -> dict:
    if not isinstance(raw, dict):
        return {}
    return {
        "id": raw.get("id") or "",
        "activation": raw.get("activation") or "",
        "expiry": raw.get("expiry") or "",
        "location": raw.get("location") or "",
        "character": raw.get("character") or "Baro Ki'Teer",
        "inventory": raw.get("inventory") if isinstance(raw.get("inventory"), list) else [],
        "source": "warframestat.us",
    }


def parse_top_orders(raw: object) -> dict:
    data = (raw or {}).get("data") or {}
    sells, buys = [], []
    for order in data.get("sell") or []:
        try:
            if isinstance(order, dict) and order.get("visible", True) and int(order.get("quantity") or 0) > 0 and order.get("platinum") is not None:
                sells.append(int(order["platinum"]))
        except (TypeError, ValueError):
            pass
    for order in data.get("buy") or []:
        try:
            if isinstance(order, dict) and order.get("visible", True) and int(order.get("quantity") or 0) > 0 and order.get("platinum") is not None:
                buys.append(int(order["platinum"]))
        except (TypeError, ValueError):
            pass
    return {
        "lowestSell": min(sells) if sells else None,
        "lowestBuy": max(buys) if buys else None,
        "sellCount": len(sells),
        "buyCount": len(buys),
    }


def build_wfm_maps(items: list, catalog: CatalogRepository) -> dict:
    by_ref, by_name, by_slug = {}, {}, {}
    for item in items:
        if not isinstance(item, dict):
            continue
        slug = item.get("slug") or ""
        if slug:
            by_slug[slug] = item
        ref = catalog.norm_ref(item.get("gameRef")).lower()
        if ref:
            by_ref.setdefault(ref, item)
        name = catalog.wfm_item_name(item)
        if name:
            by_name.setdefault(catalog.norm_item_name(name), item)
    return {"items": items, "by_ref": by_ref, "by_name": by_name, "by_slug": by_slug}


def match_wfm_item(uid: str, name: str, maps: dict, catalog: CatalogRepository) -> dict | None:
    ref = catalog.norm_ref(uid).lower()
    if ref in maps["by_ref"]:
        return maps["by_ref"][ref]
    key = catalog.norm_item_name(name)
    if key in maps["by_name"]:
        return maps["by_name"][key]
    trimmed = re.sub(r"(?i)(bronze|silver|gold)$", "", ref)
    return maps["by_ref"].get(trimmed)


def format_iso_now(clock: Callable[[], float]) -> dt.datetime:
    return dt.datetime.fromtimestamp(clock(), dt.timezone.utc)
