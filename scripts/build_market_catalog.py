#!/usr/bin/env python3
"""Build static Prime-part catalog for the market/junk/Baro features.

Sources:
- Warframe Market v2 /items (ducats, slug, gameRef, English name, icon)
- WFCD warframe-items zh.json (Chinese names, downloaded to data/raw if missing)

Output: data/market_catalog.json
"""
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "data", "market_catalog.json")
WM_ITEMS = "https://api.warframe.market/v2/items"
WFCD_ZH = "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/i18n/zh.json"
UA = {"User-Agent": "warframe-mastery-tracker/0.1 (personal project)", "Accept": "application/json"}
WM_ASSET = "https://warframe.market/static/assets/"

TIER = {100: "gold", 65: "gold-", 45: "silver", 25: "silver-", 15: "bronze"}

# English suffix -> Chinese part name. Keys are lower-cased.
SUFFIX_ZH = {
    "blueprint": "蓝图",
    "chassis blueprint": "机体蓝图",
    "neuroptics blueprint": "头部神经光元蓝图",
    "systems blueprint": "系统蓝图",
    "harness blueprint": "机身蓝图",
    "barrel": "枪管",
    "receiver": "枪机",
    "stock": "枪托",
    "blade": "刀刃",
    "handle": "握柄",
    "link": "连接器",
    "head": "头部",
    "gauntlet": "护手",
    "grip": "握把",
    "disc": "圆盘",
    "ornament": "装饰",
    "string": "弓弦",
    "upper limb": "上臂",
    "lower limb": "下臂",
    "pouch": "镖袋",
    "carapace": "甲壳",
    "cerebrum": "脑",
    "systems": "系统",
    "chassis": "机体",
    "neuroptics": "头部神经光元",
    "wings": "翼",
    "wing": "翼",
    "core": "核心",
    "dart": "飞镖",
    "strike": "击",
    "grip": "握把",
}


def fetch_json(url, dest=None):
    path = dest
    if path and os.path.exists(path) and os.path.getsize(path) > 0:
        try:
            return json.load(open(path, encoding="utf-8"))
        except Exception:
            pass
    print(f"下载 {url} ...")
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        raw = r.read()
    data = json.loads(raw.decode("utf-8"))
    if path:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".part"
        with open(tmp, "wb") as f:
            f.write(raw)
        os.replace(tmp, path)
    return data


def norm_url(u):
    return (u or "").strip()


def build():
    wm = fetch_json(WM_ITEMS)
    items = wm.get("data") or wm
    if not isinstance(items, list):
        raise SystemExit("Warframe Market /v2/items 返回格式异常")

    zh_path = os.path.join(RAW, "zh.json")
    try:
        zh = fetch_json(WFCD_ZH, zh_path)
    except Exception as e:
        print(f"警告：读取中文名失败（{e}），将只使用英文名", file=sys.stderr)
        zh = {}
    zh_name = lambda uid: ((zh.get(uid) or {}).get("name") or "").strip()

    by_slug = {}
    for it in items:
        if isinstance(it, dict) and it.get("slug"):
            by_slug[it["slug"]] = it

    set_slugs = {s[:-4] for s in by_slug if s.endswith("_set")}

    def en_name(it):
        return (((it.get("i18n") or {}).get("en") or {}).get("name") or it.get("slug") or "").strip()

    def icon_url(it):
        icon = (((it.get("i18n") or {}).get("en") or {}).get("icon") or "").strip()
        return WM_ASSET + icon if icon else ""

    parts = []
    for it in items:
        if not isinstance(it, dict):
            continue
        tags = it.get("tags") or []
        if "prime" not in tags or "set" in tags or not it.get("ducats"):
            continue
        slug = it.get("slug") or ""
        en = en_name(it)
        ducats = int(it.get("ducats") or 0)

        # Longest matching root set slug (e.g. saryn_prime, akbolto_prime)
        root = ""
        candidates = [root for root in set_slugs if slug == root or slug.startswith(root + "_")]
        if candidates:
            root = max(candidates, key=len)

        root_en = en_name(by_slug.get(root + "_set") or {})
        root_en = re.sub(r"\s+Set$", "", root_en).strip()
        root_zh = ""
        if root:
            root_item = by_slug.get(root + "_set") or {}
            root_zh = zh_name(root_item.get("gameRef"))
        if not root_zh and root_en:
            root_zh = root_en

        suffix_en = ""
        if root_en and en.startswith(root_en):
            suffix_en = en[len(root_en):].strip()
        elif root:
            suffix_en = slug[len(root) + 1:].replace("_", " ").strip()
        suffix_lower = suffix_en.lower()
        suffix_zh = SUFFIX_ZH.get(suffix_lower)
        if not suffix_zh and root:
            suffix_zh = SUFFIX_ZH.get(slug[len(root) + 1:].replace("_", " ").lower())
        direct_zh = zh_name(it.get("gameRef"))
        if root_zh and suffix_zh:
            zhname = f"{root_zh} {suffix_zh}"
        elif direct_zh:
            zhname = direct_zh
        else:
            zhname = en

        parts.append({
            "id": it.get("id") or "",
            "slug": slug,
            "en": en,
            "zh": zhname,
            "gameRef": it.get("gameRef") or "",
            "icon": icon_url(it),
            "ducats": ducats,
            "tier": TIER.get(ducats, "other"),
            "root": root,
            "rootZh": root_zh,
        })

    parts.sort(key=lambda x: (-x["ducats"], x["en"].lower()))
    data = {
        "source": "Warframe Market v2 /items + WFCD warframe-items zh.json",
        "count": len(parts),
        "items": parts,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"写出 {OUT}: {len(parts)} 个 Prime 部件, {os.path.getsize(OUT) / 1024:.0f} KB")
    by_tier = {}
    for p in parts:
        by_tier[p["tier"]] = by_tier.get(p["tier"], 0) + 1
    print("  档位统计:", by_tier)
    for p in parts[:5]:
        print("  样例:", p["zh"], "/", p["en"], p["ducats"], p["tier"])


if __name__ == "__main__":
    build()
