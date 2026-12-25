#!/usr/bin/env python3
"""Local static server + cached Warframe Market / Baro API proxy.

Usage:
    python3 server.py [--host 127.0.0.1] [--port 8000] [--no-warm]

Why a server? Warframe Market's API only allows CORS for https://warframe.market,
so a local file:// / localhost static page cannot fetch it directly. This server
proxies the few endpoints we need and caches them for 5 minutes on disk.
"""
import argparse
import concurrent.futures
import gzip
import datetime as dt
import json
import math
import os
import re
import statistics
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(ROOT, ".cache")
CATALOG_PATH = os.path.join(ROOT, "data", "market_catalog.json")
RAW_ZH_PATH = os.path.join(ROOT, "data", "raw", "zh.json")
WFCD_ZH_URL = "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/i18n/zh.json"
ZH_CACHE_PATH = os.path.join(CACHE_DIR, "zh.json")

WM_BASE = "https://api.warframe.market"
WM_ASSET = "https://warframe.market/static/assets/"
WF_STAT_BARO = "https://api.warframestat.us/pc/voidTrader"
ORACLE_WORLDSTATE = "https://oracle.browse.wf/worldState.min.json"

TTL_MARKET = 5 * 60          # orders / ducats / Baro inventory
TTL_WFM_ITEMS = 24 * 60 * 60  # tradable item catalog

UA = {"User-Agent": "warframe-mastery-tracker/0.1 (personal project)", "Accept": "application/json", "Accept-Encoding": "gzip"}
WM_HEADERS = {"Platform": "pc"}

_cache_lock = threading.Lock()
_wm_rate_lock = threading.Lock()
_wm_last_request = [0.0]
_wfm_items_mem = {"time": 0.0, "data": None}

TIER_DEFS = [
    ("gold", "金垃圾", 100),
    ("gold-", "假金", 65),
    ("silver", "银垃圾", 45),
    ("silver-", "假银", 25),
    ("bronze", "铜垃圾", 15),
]


def log(msg):
    print(f"[market] {msg}", file=sys.stderr, flush=True)


def iso(ts):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts))


def _http_json_once(url, headers=None, timeout=25):
    req = urllib.request.Request(url, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
        if (r.headers.get("Content-Encoding") or "").lower() == "gzip":
            raw = gzip.decompress(raw)
        return json.loads(raw.decode("utf-8"))


def http_json(url, headers=None, timeout=25):
    last = None
    for attempt in range(3):
        try:
            return _http_json_once(url, headers=headers, timeout=timeout)
        except urllib.error.HTTPError as e:
            last = e
            if e.code == 429 and attempt < 2:
                try:
                    wait = float(e.headers.get("Retry-After") or 2)
                except Exception:
                    wait = 2.0
                time.sleep(min(max(wait, 1.0), 8.0))
                continue
            raise
        except Exception as e:
            last = e
            if attempt < 2:
                time.sleep(0.6 * (attempt + 1))
                continue
            raise
    raise last


def wfm_json(path_or_url, headers=None):
    url = path_or_url if path_or_url.startswith("http") else WM_BASE + path_or_url
    merged = {**WM_HEADERS, **(headers or {})}
    last = None
    for attempt in range(4):
        # Keep WFM requests at <= ~3 req/s.
        with _wm_rate_lock:
            wait = _wm_last_request[0] + 0.35 - time.time()
            if wait > 0:
                time.sleep(wait)
            _wm_last_request[0] = time.time()
        try:
            return _http_json_once(url, headers=merged, timeout=20)
        except urllib.error.HTTPError as e:
            last = e
            if e.code == 429 and attempt < 3:
                try:
                    wait = float(e.headers.get("Retry-After") or 2)
                except Exception:
                    wait = 2.0
                time.sleep(min(max(wait, 1.0), 10.0))
                continue
            if e.code >= 500 and attempt < 2:
                time.sleep(1.0 * (attempt + 1))
                continue
            raise
        except Exception as e:
            last = e
            if attempt < 2:
                time.sleep(0.6 * (attempt + 1))
                continue
            raise
    raise last


def cache_path(key):
    safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", key)
    return os.path.join(CACHE_DIR, safe + ".json")


def cache_load(key):
    path = cache_path(key)
    try:
        with open(path, encoding="utf-8") as f:
            obj = json.load(f)
        if isinstance(obj, dict) and "fetchedAt" in obj and "data" in obj:
            return obj
    except FileNotFoundError:
        pass
    except Exception as e:
        log(f"缓存读取失败 {key}: {e}")
    return None


def cache_store(key, data, fetched_at=None):
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = cache_path(key)
    obj = {"fetchedAt": fetched_at or time.time(), "data": data}
    tmp = path + ".part"
    with _cache_lock:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(tmp, path)


def fetch_cached(key, ttl, url, force=False, transform=None, headers=None, rate_limit=False):
    """Return (data, fetchedAt, stale). Falls back to stale cache on upstream error."""
    cached = cache_load(key)
    if cached and not force and (time.time() - cached.get("fetchedAt", 0)) <= ttl:
        return cached["data"], cached["fetchedAt"], False
    try:
        raw = wfm_json(url, headers=headers) if rate_limit else http_json(url, headers=headers)
        data = transform(raw) if transform else raw
        now = time.time()
        cache_store(key, data, now)
        return data, now, False
    except Exception as e:
        if cached:
            log(f"上游请求失败，使用过期缓存 {key}: {e}")
            return cached["data"], cached["fetchedAt"], True
        raise


# ------------------------------------------------------------ Catalog helpers

_catalog_mem = {"data": None}
_zh_mem = {"data": None}


def load_catalog():
    if _catalog_mem["data"] is None:
        try:
            with open(CATALOG_PATH, encoding="utf-8") as f:
                cat = json.load(f)
            items = cat.get("items") or []
        except Exception as e:
            log(f"无法读取 {CATALOG_PATH}: {e}")
            items = []
        _catalog_mem["data"] = items
    return _catalog_mem["data"]


def load_zh_raw():
    if _zh_mem["data"] is None:
        data = None
        for path in (RAW_ZH_PATH, ZH_CACHE_PATH):
            try:
                with open(path, encoding="utf-8") as f:
                    obj = json.load(f)
                if isinstance(obj, dict) and obj:
                    data = obj
                    break
            except Exception:
                pass
        if data is None:
            try:
                log("下载 WFCD 中文名缓存 zh.json ...")
                req = urllib.request.Request(WFCD_ZH_URL, headers=UA)
                with urllib.request.urlopen(req, timeout=90) as r:
                    raw = r.read()
                data = json.loads(raw.decode("utf-8"))
                os.makedirs(CACHE_DIR, exist_ok=True)
                tmp = ZH_CACHE_PATH + ".part"
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
                os.replace(tmp, ZH_CACHE_PATH)
            except Exception as e:
                log(f"中文名缓存不可用: {e}")
                data = {}
        _zh_mem["data"] = data
    return _zh_mem["data"]


def norm_ref(u):
    return (u or "").strip().replace("/Lotus/StoreItems", "/Lotus")


def norm_item_name(n):
    n = re.sub(r"\s*\((Intact|Exceptional|Flawless|Radiant)\)\s*$", "", (n or "").strip(), flags=re.I)
    return n.strip().lower()


# ------------------------------------------------------------ Market data

def get_tools_ducats(force=False):
    def parse(raw):
        payload = raw.get("payload") or {}
        rows = payload.get("previous_hour")
        if not isinstance(rows, list):
            rows = payload.get("previous_day") or []
        return rows

    rows, ts, stale = fetch_cached(
        "wfm_ducats_v1",
        TTL_MARKET,
        WM_BASE + "/v1/tools/ducats",
        force=force,
        transform=parse,
        rate_limit=True,
    )
    return rows if isinstance(rows, list) else [], ts, stale


def get_junk_data(force=False):
    catalog = load_catalog()
    rows, ts, stale = get_tools_ducats(force)
    stats = {}
    for r in rows:
        if isinstance(r, dict) and r.get("item"):
            stats[r["item"]] = r

    items = []
    stats_at = ""
    for it in catalog:
        s = stats.get(it.get("id")) or {}
        if s.get("datetime") and not stats_at:
            stats_at = s.get("datetime")
        wa = s.get("wa_price")
        if wa is None:
            wa = s.get("median")
        med = s.get("median")
        try:
            wa = round(float(wa), 2) if wa is not None else None
        except Exception:
            wa = None
        try:
            med = round(float(med), 2) if med is not None else None
        except Exception:
            med = None
        dpp = s.get("ducats_per_platinum")
        try:
            dpp = round(float(dpp), 2) if dpp is not None else (round(it["ducats"] / wa, 2) if wa else None)
        except Exception:
            dpp = None
        try:
            vol = int(s.get("volume") or 0)
        except Exception:
            vol = 0
        items.append({
            "id": it.get("id") or "",
            "slug": it.get("slug") or "",
            "en": it.get("en") or "",
            "zh": it.get("zh") or it.get("en") or "",
            "icon": it.get("icon") or "",
            "gameRef": it.get("gameRef") or "",
            "ducats": int(it.get("ducats") or 0),
            "tier": it.get("tier") or "",
            "rootZh": it.get("rootZh") or "",
            "wa": wa,
            "median": med,
            "volume": vol,
            "dpp": dpp,
        })

    tiers = []
    for key, name, ducats in TIER_DEFS:
        arr = [i for i in items if i["ducats"] == ducats and i["wa"] is not None and i["wa"] > 0]
        prices = sorted(i["wa"] for i in arr)
        ref_price = None
        low_price = None
        if prices:
            low_price = prices[0]
            if len(prices) >= 10:
                n = max(5, math.ceil(len(prices) * 0.2))
            else:
                n = max(1, math.ceil(len(prices) * 0.5))
            ref_price = round(float(statistics.median(prices[:n])), 2)
        tiers.append({
            "key": key,
            "name": name,
            "ducats": ducats,
            "total": sum(1 for i in items if i["ducats"] == ducats),
            "priced": len(arr),
            "refPrice": ref_price,
            "lowPrice": low_price,
            "volume": sum(i["volume"] for i in arr),
        })

    gold = next((t for t in tiers if t["key"] == "gold"), None)
    suggested_rate = round(100.0 / gold["refPrice"], 2) if gold and gold.get("refPrice") else 5.0
    return {
        "fetchedAt": iso(ts),
        "statsAt": stats_at,
        "stale": bool(stale),
        "suggestedRate": suggested_rate,
        "tiers": tiers,
        "items": items,
    }


def get_wfm_items(force=False):
    now = time.time()
    if not force and _wfm_items_mem["data"] is not None and now - _wfm_items_mem["time"] < TTL_WFM_ITEMS:
        cached = cache_load("wfm_items_v2")
        if cached and now - cached.get("fetchedAt", 0) < TTL_WFM_ITEMS:
            return cached["data"]

    def parse(raw):
        data = raw.get("data") if isinstance(raw, dict) else raw
        return data if isinstance(data, list) else []

    data, _, _ = fetch_cached(
        "wfm_items_v2",
        TTL_WFM_ITEMS,
        WM_BASE + "/v2/items",
        force=force,
        transform=parse,
        rate_limit=True,
    )
    _wfm_items_mem["time"] = now
    _wfm_items_mem["data"] = data if isinstance(data, list) else []
    return _wfm_items_mem["data"]


def get_orders_top(slug, force=False):
    def parse(raw):
        data = (raw or {}).get("data") or {}
        sells = []
        buys = []
        for o in data.get("sell") or []:
            try:
                if o.get("visible", True) and int(o.get("quantity") or 0) > 0 and o.get("platinum") is not None:
                    sells.append(int(o["platinum"]))
            except Exception:
                pass
        for o in data.get("buy") or []:
            try:
                if o.get("visible", True) and int(o.get("quantity") or 0) > 0 and o.get("platinum") is not None:
                    buys.append(int(o["platinum"]))
            except Exception:
                pass
        return {
            "lowestSell": min(sells) if sells else None,
            "lowestBuy": max(buys) if buys else None,
            "sellCount": len(sells),
            "buyCount": len(buys),
        }

    data, ts, stale = fetch_cached(
        "wfm_top_" + slug,
        TTL_MARKET,
        WM_BASE + "/v2/orders/item/" + urllib.parse.quote(slug) + "/top",
        force=force,
        transform=parse,
        rate_limit=True,
    )
    return data, ts, stale


_baro_match_mem = {"time": 0.0, "maps": None}


def build_wfm_maps():
    items = get_wfm_items()
    by_ref = {}
    by_name = {}
    by_slug = {}
    for it in items:
        if not isinstance(it, dict):
            continue
        slug = it.get("slug") or ""
        if slug:
            by_slug[slug] = it
        ref = norm_ref(it.get("gameRef")).lower()
        if ref:
            by_ref.setdefault(ref, it)
        name = (((it.get("i18n") or {}).get("en") or {}).get("name") or "").strip()
        if name:
            by_name.setdefault(norm_item_name(name), it)
    return {"items": items, "by_ref": by_ref, "by_name": by_name, "by_slug": by_slug}


def match_wfm_item(uid, name, maps):
    ref = norm_ref(uid).lower()
    if ref and ref in maps["by_ref"]:
        return maps["by_ref"][ref]
    key = norm_item_name(name)
    if key and key in maps["by_name"]:
        return maps["by_name"][key]
    # Some Baro relics use an internal Bronze/Silver/Gold suffix.
    n = re.sub(r"(?i)(bronze|silver|gold)$", "", ref)
    if n and n in maps["by_ref"]:
        return maps["by_ref"][n]
    return None


def wfm_item_name(it):
    return (((it or {}).get("i18n") or {}).get("en") or {}).get("name") or ""


def wfm_item_icon(it):
    icon = (((it or {}).get("i18n") or {}).get("en") or {}).get("icon") or ""
    return WM_ASSET + icon if icon else ""


_baro_zh_cat = {"map": None}


def catalog_zh_by_ref():
    if _baro_zh_cat["map"] is None:
        m = {}
        for it in load_catalog():
            ref = norm_ref(it.get("gameRef")).lower()
            if ref and it.get("zh"):
                m[ref] = it["zh"]
        _baro_zh_cat["map"] = m
    return _baro_zh_cat["map"]


def baro_zh_name(uid, en_name, wfm_item):
    zh_raw = load_zh_raw()
    for key in (uid, norm_ref(uid)):
        if key and key in zh_raw:
            nm = (zh_raw.get(key) or {}).get("name")
            if nm:
                return nm
    if wfm_item:
        wref = norm_ref(wfm_item.get("gameRef"))
        for key in (wfm_item.get("gameRef"), wref):
            if key and key in zh_raw:
                nm = (zh_raw.get(key) or {}).get("name")
                if nm:
                    return nm
        ref = wref.lower()
        nm = catalog_zh_by_ref().get(ref)
        if nm:
            return nm
        wnm = wfm_item_name(wfm_item)
        if wnm:
            return wnm
    return en_name


def parse_iso(s):
    if not s:
        return None
    try:
        return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None


RELAY_NAMES = {
    "MercuryHUB": "Larunda Relay (Mercury)",
    "EarthHUB": "Strata Relay (Earth)",
    "SaturnHUB": "Kronia Relay (Saturn)",
    "PlutoHUB": "Orcus Relay (Pluto)",
    "VenusHUB": "Vesper Relay (Venus)",
}


def date_obj_to_iso(v):
    """Parse DE Mongo-style {$date: {$numberLong: 'ms'}} to ISO UTC."""
    try:
        if isinstance(v, dict):
            d = v.get("$date")
            if isinstance(d, dict):
                ms = int(d.get("$numberLong") or 0)
            elif isinstance(d, (int, float)):
                ms = int(d)
            elif isinstance(d, str):
                ms = int(d)
            else:
                ms = 0
            if ms > 0:
                return iso(ms / 1000.0)
    except Exception:
        pass
    return ""


def date_obj_ms(v):
    try:
        if isinstance(v, dict):
            d = v.get("$date")
            if isinstance(d, dict):
                return int(d.get("$numberLong") or 0)
            if isinstance(d, (int, float)):
                return int(d)
            if isinstance(d, str):
                return int(d)
    except Exception:
        pass
    return 0


def parse_oracle_baro(raw):
    traders = raw.get("VoidTraders") if isinstance(raw, dict) else None
    if not isinstance(traders, list) or not traders:
        return {}
    now_ms = time.time() * 1000.0
    best = None
    best_score = None
    for t in traders:
        if not isinstance(t, dict):
            continue
        act = date_obj_ms(t.get("Activation"))
        exp = date_obj_ms(t.get("Expiry"))
        if act and exp and act <= now_ms <= exp:
            score = 0
        elif act and act > now_ms:
            score = act - now_ms
        elif exp:
            score = abs(exp - now_ms) + 1e9
        else:
            score = 1e18
        if best_score is None or score < best_score:
            best_score = score
            best = t
    if not best:
        return {}
    node = best.get("Node") or ""
    inventory = []
    for m in best.get("Manifest") or []:
        if not isinstance(m, dict):
            continue
        inventory.append({
            "item": "",
            "uniqueName": m.get("ItemType") or "",
            "ducats": int(m.get("PrimePrice") or 0),
            "credits": int(m.get("RegularPrice") or 0),
        })
    return {
        "id": ((best.get("_id") or {}).get("$oid") if isinstance(best.get("_id"), dict) else "") or "",
        "activation": date_obj_to_iso(best.get("Activation")),
        "expiry": date_obj_to_iso(best.get("Expiry")),
        "location": RELAY_NAMES.get(node, node or "未知地点"),
        "node": node,
        "character": best.get("Character") or "Baro Ki'Teer",
        "inventory": inventory,
        "source": "oracle.browse.wf",
    }


def humanize_uid(uid):
    last = (uid or "").rstrip("/").split("/")[-1]
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", last).strip() or "Unknown Item"


def get_baro_data(force=False):
    def parse_trader(raw):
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

    # Primary: oracle.browse.wf minutely mirror of DE worldState.php (has full manifest).
    # Fallback: warframestat.us /pc/voidTrader.
    trader = None
    ts = 0.0
    stale = False
    try:
        trader, ts, stale = fetch_cached(
            "wf_baro_oracle_v1",
            TTL_MARKET,
            ORACLE_WORLDSTATE,
            force=force,
            transform=parse_oracle_baro,
        )
        if not trader:
            raise ValueError("oracle 未返回奸商数据")
    except Exception as e:
        log(f"Oracle 奸商数据失败，尝试 warframestat: {e}")
        trader, ts, stale = fetch_cached(
            "wf_void_trader_v1",
            TTL_MARKET,
            WF_STAT_BARO,
            force=force,
            transform=parse_trader,
        )

    try:
        wfm_maps = build_wfm_maps()
    except Exception as e:
        log(f"无法获取 WFM 物品目录: {e}")
        wfm_maps = {"by_ref": {}, "by_name": {}, "by_slug": {}, "items": []}

    now = dt.datetime.now(dt.timezone.utc)
    activation = parse_iso(trader.get("activation"))
    expiry = parse_iso(trader.get("expiry"))
    active = bool(activation and expiry and activation <= now <= expiry)

    rows = []
    slugs = []
    for inv in trader.get("inventory") or []:
        if not isinstance(inv, dict):
            continue
        uid = inv.get("uniqueName") or ""
        en = (inv.get("item") or "").strip()
        wfm_item = match_wfm_item(uid, en, wfm_maps)
        if not en:
            en = wfm_item_name(wfm_item) if wfm_item else humanize_uid(uid)
        rows.append((inv, uid, en, wfm_item))
        slug = (wfm_item or {}).get("slug") or ""
        if slug and slug not in slugs:
            slugs.append(slug)

    top_results = {}

    def fetch_one(slug):
        try:
            return slug, get_orders_top(slug, force=force), None
        except Exception as e:
            return slug, None, e

    if slugs:
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            for slug, res, err in pool.map(fetch_one, slugs):
                top_results[slug] = (res, err)

    out_items = []
    for inv, uid, en, wfm_item in rows:
        market = None
        market_note = ""
        if wfm_item:
            slug = wfm_item.get("slug") or ""
            res, err = top_results.get(slug, (None, None))
            if err is not None:
                market_note = "WFM 报价获取失败"
                log(f"WFM top 失败 {slug}: {err}")
            else:
                top, order_ts, order_stale = res
                if top and top.get("lowestSell") is not None:
                    market = {
                        "lowestSell": top["lowestSell"],
                        "lowestBuy": top.get("lowestBuy"),
                        "sellCount": top.get("sellCount") or 0,
                        "fetchedAt": iso(order_ts),
                        "stale": bool(order_stale),
                    }
                else:
                    market_note = "WFM 暂无在线卖单"
        else:
            market_note = "WFM 无可交易条目"

        zh = baro_zh_name(uid, en, wfm_item)
        out_items.append({
            "item": en,
            "en": wfm_item_name(wfm_item) if wfm_item else en,
            "zh": zh,
            "uniqueName": uid,
            "ducats": int(inv.get("ducats") or 0),
            "credits": int(inv.get("credits") or 0),
            "slug": (wfm_item or {}).get("slug") or "",
            "icon": wfm_item_icon(wfm_item),
            "market": market,
            "marketNote": market_note,
        })

    return {
        "fetchedAt": iso(ts),
        "stale": bool(stale),
        "active": active,
        "activation": trader.get("activation") or "",
        "expiry": trader.get("expiry") or "",
        "location": trader.get("location") or "",
        "character": trader.get("character") or "Baro Ki'Teer",
        "source": trader.get("source") or "",
        "inventory": out_items,
    }


# ------------------------------------------------------------ HTTP handler

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        if "/api/" in (self.path or ""):
            log(fmt % args)
        else:
            super().log_message(fmt, *args)

    def _json_response(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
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

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/market/"):
            qs = urllib.parse.parse_qs(parsed.query or "")
            force = (qs.get("refresh") or [""])[0] in ("1", "true", "yes")
            try:
                if parsed.path == "/api/market/junk":
                    self._json_response(200, get_junk_data(force=force))
                    return
                if parsed.path == "/api/market/baro":
                    self._json_response(200, get_baro_data(force=force))
                    return
                if parsed.path == "/api/market/health":
                    self._json_response(200, {"ok": True, "time": iso(time.time())})
                    return
                self._json_response(404, {"error": "unknown market endpoint"})
                return
            except Exception as e:
                log(f"API 错误 {parsed.path}: {e}")
                self._json_response(502, {"error": str(e)})
                return
        super().do_GET()


def warmup():
    for name, fn in (("junk", get_junk_data), ("baro", get_baro_data)):
        try:
            t0 = time.time()
            data = fn(force=False)
            count = len(data.get("items") or data.get("inventory") or [])
            log(f"预热 {name} 完成: {count} 项, {time.time() - t0:.1f}s")
        except Exception as e:
            log(f"预热 {name} 失败: {e}")


def main():
    parser = argparse.ArgumentParser(description="Warframe tracker local server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-warm", action="store_true", help="不在启动时预热行情缓存")
    args = parser.parse_args()

    if not args.no_warm:
        threading.Thread(target=warmup, daemon=True).start()

    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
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
