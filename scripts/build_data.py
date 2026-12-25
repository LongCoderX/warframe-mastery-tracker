#!/usr/bin/env python3
"""生成 Warframe 精通追踪器所需的数据文件 data.js。

数据来源（全部为公开数据）：
- WFCD/warframe-items：物品清单、制造配方、遗物、中文名
- wiki.warframe.com：各物品的「获取方式」摘要（非 Prime 物品）
- WFCD/warframe-drop-data (drops.warframestat.us)：备用官方掉落表（本脚本未使用，保留缓存）

用法：
    python3 scripts/build_data.py                 # 生成 data.js（缺缓存时会自动下载/抓取）
    python3 scripts/build_data.py --refresh-wiki  # 重新抓取全部 Wiki 获取方式
    python3 scripts/build_data.py --offline       # 只用本地缓存，不联网
"""
import collections
import concurrent.futures
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

import modular_wiki

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "data.js")

WFCD = "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/"
# 需要下载的原始物品文件（若本地缺失）
ITEM_FILES = [
    "Warframes.json", "Primary.json", "Secondary.json", "Melee.json",
    "SentinelWeapons.json", "Sentinels.json", "Pets.json", "Misc.json",
    "Archwing.json", "Arch-Gun.json", "Arch-Melee.json",
]
AUX_FILES = {
    "zh.json": WFCD + "i18n/zh.json",
    "Relics.json": WFCD + "Relics.json",
    "Mods.json": WFCD + "Mods.json",
}
UA = {"User-Agent": "warframe-mastery-tracker/0.1 (personal project)"}

GROUPS = [
    ("warframe", "战甲"),
    ("primary", "主武器"),
    ("secondary", "副武器"),
    ("melee", "近战武器"),
    ("companion", "守护 / 同伴"),
    ("sentinelWeapon", "守护武器"),
    ("archwing", "空战战甲"),
    ("archgun", "空战枪械"),
    ("archmelee", "空战近战"),
    ("modular", "模块化部件"),
    ("amp", "指挥官增幅器"),
]

# 增幅器部件编号（棱镜 / 支架 / 曲柄 各自 1-7，Mote 为初始套件不编号）
AMP_NO = {
    "Raplak Prism": 1, "Shwaak Prism": 2, "Granmu Prism": 3, "Rahn Prism": 4,
    "Cantic Prism": 5, "Lega Prism": 6, "Klamora Prism": 7,
    "Pencha Scaffold": 1, "Shraksun Scaffold": 2, "Klebrik Scaffold": 3, "Phahd Scaffold": 4,
    "Exard Scaffold": 5, "Dissic Scaffold": 6, "Propa Scaffold": 7,
    "Clapkra Brace": 1, "Juttni Brace": 2, "Lohrin Brace": 3, "Anspatha Brace": 4,
    "Suo Brace": 5, "Plaga Brace": 6, "Certus Brace": 7,
}

# 伤害类型中文
DMG_ZH = {
    "Impact": "冲击", "Puncture": "穿刺", "Slash": "切割", "Heat": "火焰", "Cold": "冰冻",
    "Electricity": "电击", "Toxin": "毒素", "Blast": "爆炸", "Radiation": "辐射", "Magnetic": "磁力",
    "Viral": "病毒", "Corrosive": "腐蚀", "Gas": "毒气", "Void": "虚空",
}


def build_en2zh(zh):
    """英文名 -> 中文名（包含不可精通部件，供组合器使用）。"""
    out = {}
    for fname in sorted(os.listdir(RAW)):
        if not fname.endswith(".json") or fname in SKIP_RAW:
            continue
        try:
            data = json.load(open(os.path.join(RAW, fname), encoding="utf-8"))
        except Exception:
            continue
        if not isinstance(data, list):
            continue
        for it in data:
            if not isinstance(it, dict):
                continue
            en = it.get("name")
            if not en:
                continue
            z = zh.get(it.get("uniqueName"), {}).get("name")
            if z:
                out[en] = z
    return out


def build_modular_final(mod_raw, en2zh, zaw_type_zh):
    if not mod_raw:
        return None
    zhof = lambda en: en2zh.get(en, en)
    k = mod_raw.get("kitgun") or {}
    kg = {
        "chambers": [{"en": c, "zh": zhof(c), "desc": modular_wiki.KITGUN_CHAMBER_DESC.get(c, "")}
                     for c in k.get("chambers", [])],
        "gripsPrimary": [{"en": g, "zh": zhof(g)} for g in k.get("gripsPrimary", [])],
        "gripsSecondary": [{"en": g, "zh": zhof(g)} for g in k.get("gripsSecondary", [])],
        "loaders": [{"en": l, "zh": zhof(l)} for l in k.get("loaders", [])],
        "tables": {},
    }
    for c, roles in (k.get("tables") or {}).items():
        kg["tables"][c] = {}
        for role, t in roles.items():
            kg["tables"][c][role] = {
                "dtypes": [[dt, DMG_ZH.get(dt, dt)] for dt in t["dtypes"]],
                "rateLabel": t["rateLabel"],
                "rows": t["rows"],
            }
    z = mod_raw.get("zaw") or {}
    gi = z.get("gripInfo") or {}
    li = z.get("linkInfo") or {}
    zw = {
        "strikes": [{"en": s, "zh": zhof(s)} for s in z.get("strikes", [])],
        "grips": [{"en": g, "zh": zhof(g), "kind": gi.get(g, {}).get("kind", ""),
                   "dmgBonus": gi.get(g, {}).get("dmgBonus", 0), "baseSpeed": gi.get(g, {}).get("baseSpeed", 0)}
                  for g in z.get("grips", [])],
        "links": [{"en": l, "zh": zhof(l), **li.get(l, {})} for l in z.get("links", [])],
        "types": dict(z.get("types") or {}),
        "combos": z.get("combos", {}),
    }
    a = mod_raw.get("amp") or {}
    amp = {
        "prisms": [{"n": p["n"], "en": p["en"], "zh": zhof(p["en"]), "desc": p.get("desc", ""),
                    "stats": p.get("stats")} for p in a.get("prisms", [])],
        "scaffolds": [{"n": p["n"], "en": p["en"], "zh": zhof(p["en"]), "desc": p.get("desc", ""),
                       "stats": p.get("stats")} for p in a.get("scaffolds", [])],
        "braces": [{"n": b["n"], "en": b["en"], "zh": zhof(b["en"]), "energy": b["energy"],
                    "delay": b["delay"], "rate": b["rate"], "crit": b["crit"], "status": b["status"],
                    "effect": b.get("effect", "")} for b in a.get("braces", [])],
    }
    # 组合刀武器类型中文（借助架式类型映射）
    for key, val in list(zw["types"].items()):
        zw["types"][key] = modular_wiki.ZAW_TYPE_ZH.get(val, CLASS_ZH.get(CAT_CLASS.get(val, val), val))
    return {"kitgun": kg, "zaw": zw, "amp": amp}


# 近战武器架式类型（wiki 的 compatName -> 中文类型名）
CLASS_ZH = {
    "Assault Saw": "突击锯", "Bayonet": "刺刀", "Blade And Whip": "剑鞭", "Claws": "双爪",
    "Daggers": "匕首", "Dual Daggers": "双匕首", "Dual Nikanas": "双侍刃",
    "Dual Swords": "双剑", "Fists": "拳套", "Glaives": "战刃",
    "Gunblade": "枪刃", "Hammers": "锤", "Heavy Blade": "巨刃",
    "Heavy Scythe": "重型镰刀", "Machetes": "砍刀", "Nikanas": "侍刃",
    "Nunchaku": "双截棍", "Polearms": "长柄武器", "Rapiers": "细剑",
    "Scythes": "镰刀", "Sparring": "搏击", "Staves": "长棍",
    "Sword And Shield": "剑盾", "Swords": "剑", "Tonfas": "拐刃",
    "Two-Handed Nikana": "双手侍刃", "Warfans": "武扇", "Whips": "鞭",
}

# wiki 分类名（单数）-> 架式类型 compatName
CAT_CLASS = {
    "Assault Saw": "Assault Saw", "Bayonet": "Bayonet", "Blade and Whip": "Blade And Whip",
    "Claws": "Claws", "Dagger": "Daggers", "Dual Daggers": "Dual Daggers",
    "Dual Nikanas": "Dual Nikanas", "Dual Swords": "Dual Swords",
    "Fist": "Fists", "Glaive": "Glaives", "Gunblade": "Gunblade",
    "Hammer": "Hammers", "Heavy Blade": "Heavy Blade", "Heavy Scythe": "Heavy Scythe",
    "Machete": "Machetes", "Nikana": "Nikanas", "Nunchaku": "Nunchaku",
    "Polearm": "Polearms", "Rapier": "Rapiers", "Scythe": "Scythes",
    "Sparring": "Sparring", "Staff": "Staves", "Sword and Shield": "Sword And Shield",
    "Sword": "Swords", "Tonfa": "Tonfas", "Two-Handed Nikana": "Two-Handed Nikana",
    "Warfan": "Warfans", "Whip": "Whips",
}

# 守护武器 -> 专属守护（英文名）
SENTINEL_WEAPON_OWNER = {
    "Artax": ["Taxon"],
    "Multron": ["Oxylus"],
    "Deconstructor": ["Helios", "Helios Prime"],
    "Deconstructor Prime": ["Helios Prime"],
    "Sweeper": ["Carrier"],
    "Sweeper Prime": ["Carrier Prime"],
    "Deth Machine Rifle": ["Dethcube"],
    "Deth Machine Rifle Prime": ["Dethcube Prime"],
    "Laser Rifle": ["Wyrm"],
    "Prime Laser Rifle": ["Wyrm Prime"],
    "Burst Laser": ["Shade"],
    "Burst Laser Prime": ["Shade Prime"],
    "Prisma Burst Laser": ["Prisma Shade"],
    "Stinger": ["Djinn"],
    "Vulklok": ["Diriga"],
    "Verglas": ["Nautilus"],
    "Verglas Prime": ["Nautilus Prime"],
}


def companion_group(it):
    """把「守护 / 同伴」细分成：哨兵、动物（猫/狗）、机械（恐鸟/猎犬）。返回 (子类标签, 具体种类)。"""
    en = it.get("name") or ""
    if "Moa" in en:
        return "机械同伴 · 恐鸟", "恐鸟"
    if "Hound" in en:
        return "机械同伴 · 猎犬", "猎犬"
    if "Vulpaphyla" in en:
        return "动物同伴 · 猫", "狐帕菲拉"
    if "Kavat" in en:
        return "动物同伴 · 猫", "库娃"
    if "Predasite" in en:
        return "动物同伴 · 狗", "扑猎达赛"
    if "Charger" in en:
        return "动物同伴 · 狗", "疾冲者"
    if "Kubrow" in en:
        return "动物同伴 · 狗", "库狛"
    return None, None

# 类型中文名（按英文 type 映射）
TYPE_ZH = {
    "Warframe": "战甲", "Necramech": "殁世机甲", "Rifle": "步枪", "Shotgun": "霰弹枪",
    "Bow": "弓", "Sniper": "狙击枪", "Launcher": "发射器", "Pistol": "手枪",
    "Dual Pistols": "双持手枪", "Throwing": "投掷武器", "Melee": "近战",
    "Zaw Component": "Zaw 部件", "Kitgun Component": "组合枪部件",
    "K-Drive Component": "悬浮板部件", "Amp": "增幅器棱镜",
    "Sentinel": "守护", "Pets": "同伴", "Companion Weapon": "守护武器",
}

SKIP_RAW = {"Relics.json", "zh.json", "drops_all.json", "Components.json", "wiki_acq.json",
           "Mods.json", "melee_stances.json", "melee_categories.json"}


def download(url, dest):
    tmp = dest + ".part"
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r, open(tmp, "wb") as f:
        while True:
            chunk = r.read(1 << 16)
            if not chunk:
                break
            f.write(chunk)
    os.replace(tmp, dest)


def ensure_raw(offline):
    os.makedirs(RAW, exist_ok=True)
    wanted = list(ITEM_FILES) + list(AUX_FILES)
    for name in wanted:
        dest = os.path.join(RAW, name)
        if os.path.exists(dest) and os.path.getsize(dest) > 0:
            continue
        if offline:
            raise SystemExit(f"缺少缓存文件 {name}，且指定了 --offline")
        url = AUX_FILES.get(name, WFCD + urllib.parse.quote(name))
        print(f"下载 {name} ...")
        download(url, dest)


# ---------------------------------------------------------------- 物品与分组

def classify_group(fname, items):
    """按来源文件 / 物品内容判定分组，返回 group key。"""
    names = {it.get("uniqueName", "") for it in items}
    cats = {it.get("category", "") for it in items}
    types = {it.get("type", "") for it in items}
    if fname == "Warframes.json":
        return "warframe"
    if fname == "Primary.json":
        return "primary"
    if fname == "Secondary.json":
        return "secondary"
    if fname == "Melee.json":
        return "melee"
    if fname == "SentinelWeapons.json":
        return "sentinelWeapon"
    if fname == "Sentinels.json":
        return "sentinel"
    if fname == "Pets.json":
        return "pet"
    if fname == "Misc.json":
        return "modular"
    # 三个文件名是特殊字符的档案：按内容识别
    if any("Odonata" in n for n in names) or "Odonata" in " ".join(
            it.get("name", "") for it in items):
        return "archwing"
    if any("ArchSwordWeapon" in n or "ArchSwordHook" in n or "GrnArchHand" in n
           or "ArchAxeWeapon" in n for n in names):
        return "archmelee"
    return "archgun"


def load_items():
    """返回 {uniqueName: item dict}（只保留可精通物品 + 增幅器棱镜）。"""
    items = {}
    for fname in sorted(os.listdir(RAW)):
        if not fname.endswith(".json") or fname in SKIP_RAW:
            continue
        path = os.path.join(RAW, fname)
        try:
            data = json.load(open(path, encoding="utf-8"))
        except Exception:
            continue
        if not isinstance(data, list) or not data or not isinstance(data[0], dict):
            continue
        if "masterable" not in data[0] and "uniqueName" not in data[0]:
            continue
        group = classify_group(fname, data)
        for it in data:
            uid = it.get("uniqueName")
            if not uid:
                continue
            is_amp = (it.get("type") == "Amp" and (it.get("name") or "").endswith("Prism"))
            if not (it.get("masterable") or is_amp):
                continue
            if uid in items:
                continue
            it = dict(it)
            it["_group"] = group
            items[uid] = it
    # 细化：Primary 里的 Companion Weapon -> sentinelWeapon
    for it in items.values():
        if it.get("type") == "Companion Weapon":
            it["_group"] = "sentinelWeapon"
        if it.get("type") == "Zaw Component":
            it["_group"] = "modular"
    return items


# ---------------------------------------------------------------- 精通点数

def mastery_points(it):
    t = it.get("type", "")
    g = it.get("_group", "")
    name = it.get("name") or ""
    if t == "Necramech":
        return 8000
    if name == "Paracesis" or name.startswith("Kuva ") or name.startswith("Tenet ") \
            or name.startswith("Coda "):
        return 4000
    if g in ("warframe", "archwing") or t in ("Sentinel", "Pets"):
        return 6000
    if t == "K-Drive Component":
        return 6000
    return 3000


# ---------------------------------------------------------------- 配方依赖

def build_deps(items):
    """从 recipes 的 components 里提取「需要消耗的其他装备」（按 uniqueName 解析）。"""
    for uid, it in items.items():
        counts = collections.Counter()
        for c in it.get("components") or []:
            cu = c.get("uniqueName")
            n = int(c.get("itemCount") or 1)
            if cu and cu != uid and cu in items:
                counts[cu] += n
        it["_deps"] = sorted(counts.items(), key=lambda kv: items[kv[0]]["name"])
        # 反向：用于制作
    used_by = collections.defaultdict(list)
    for uid, it in items.items():
        for duid, n in it["_deps"]:
            used_by[duid].append((uid, n))
    for uid, it in items.items():
        it["_used_by"] = used_by.get(uid, [])


# ---------------------------------------------------------------- 遗物（Prime）

def clean_relic_name(name):
    n = re.sub(r"\s+(Intact|Exceptional|Flawless|Radiant)$", "", (name or "").strip())
    m = re.match(r"^(Lith|Meso|Neo|Axi|Requiem)\s+(.+)$", n)
    if m:
        return m.group(1), m.group(2)
    return None, n


def build_relics(items):
    path = os.path.join(RAW, "Relics.json")
    if not os.path.exists(path):
        return
    # 部件 uniqueName -> 遗物列表
    part2relics = collections.defaultdict(set)
    seen = set()
    for r in json.load(open(path, encoding="utf-8")):
        if not isinstance(r, dict):
            continue
        rname = r.get("name") or ""
        if not rname.endswith("Intact"):
            continue  # 只取未强化（Intact）遗物，避免同一遗物出现 4 次
        tier, num = clean_relic_name(rname)
        if not tier:
            continue
        key = (tier, num)
        if key in seen:
            continue
        seen.add(key)
        vaulted = bool(r.get("vaulted"))
        for rw in r.get("rewards") or []:
            iu = (rw.get("item") or {}).get("uniqueName")
            if iu:
                part2relics[iu].add((tier, num, vaulted))
    for uid, it in items.items():
        rel = set()
        for c in it.get("components") or []:
            cu = c.get("uniqueName")
            if cu in part2relics:
                rel |= part2relics[cu]
        if rel:
            it["_relics"] = sorted(rel, key=lambda x: (x[0], relic_sort_num(x[1]), x[2]))
        elif it.get("isPrime"):
            it["_relics"] = []


def relic_sort_num(num):
    m = re.match(r"([A-Za-z]*)(\d+)(.*)", num or "")
    if not m:
        return (num or "", 0, "")
    return (m.group(1), int(m.group(2)), m.group(3))


# ---------------------------------------------------------------- Wiki 获取方式

ACQ_CACHE = os.path.join(RAW, "wiki_acq.json")


def wiki_title(it):
    url = it.get("wikiaUrl") or ""
    m = re.search(r"/w/([^?#]+)", url)
    if m:
        return urllib.parse.unquote(m.group(1)).replace("_", " ").replace("%2F", "/")
    return it.get("name") or ""


def clean_acq(text):
    if not text:
        return ""
    text = html.unescape(text)
    text = re.sub(r"\[\s*edit\s*\|\s*edit\s*\]", " ", text)
    text = re.sub(r"&#160;|&nbsp;", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    i = text.find("All drop rates data is obtained from DE's official drop tables")
    if i >= 0:
        text = text[:i].strip()
    for marker in [
        "Manufacturing Requirements", "Historical", "History", "Patch History",
        "Trivia", "Gallery", "Media", "Bugs", "Known Bugs", "Notes",
        "References", "See Also", "See also", "Drop Locations", "Drop Table",
        "Videos",
    ]:
        i = text.find(marker)
        if i > 40:
            text = text[:i].strip()
    text = re.sub(r"(This weapon|It) can be sold for [^.]*\.\s*", "", text)
    text = re.sub(r"\s+([.,;:!?])", r"\1", text)
    text = re.sub(r"\s+", " ", text).strip(" .;,")
    if len(text) > 420:
        cut = text[:420]
        j = max(cut.rfind(". "), cut.rfind("; "))
        text = cut[:j + 1] if j > 120 else cut.rsplit(" ", 1)[0] + "…"
    return text


def static_acq(it):
    """Wiki 通用页面上没有 Acquisition 段落的物品，手写简短说明。"""
    t = it.get("type") or ""
    en = it.get("name") or ""
    if t == "Amp":
        return ("在 Cetus 的 The Quills 或 Fortuna 的 Vox Solaris 处用声望购买增幅器棱镜蓝图，"
                "再与支架、连接器组装成增幅器；升到 30 级后需在对应商人处镀金再升一次才计入精通。"
                "Mote Prism 为 The Quills 预制的入门增幅器（完成 Saya's Vigil 后获得）。")
    if it.get("_group") in ("companion", "pet", "sentinel"):
        if "Moa" in en:
            return ("在 Fortuna 的 Legs 处用声望购买恐鸟部件（型号 Model、核心 Core、陀螺 Gyro、支架 Bracket）并组装；"
                    "升到 30 级后在 Legs 处镀金再升一次才计入精通。不同型号决定自带技能。")
        if "Hound" in en:
            return ("在 Deimos 的 Necralisk 找 Father 用声望购买猎犬部件（型号 Model、核心 Core、支架 Bracket、稳定器 Stabilizer）"
                    "并组装；升到 30 级后在 Father 处镀金再升一次才计入精通。不同型号决定自带技能。")
    return ""


def fetch_acq(title):
    q = urllib.parse.urlencode({
        "action": "parse", "page": title, "prop": "text", "format": "json", "redirects": "1",
    })
    req = urllib.request.Request("https://wiki.warframe.com/api.php?" + q, headers=UA)
    with urllib.request.urlopen(req, timeout=40) as r:
        d = json.load(r)
    if "error" in d or "parse" not in d:
        return None
    html = d["parse"]["text"]["*"]
    for p in re.split(r"<h2[^>]*>", html)[1:]:
        head = re.sub(r"<[^>]+>", "", p.split("</h2>")[0]).strip()
        if "Acquisition" in head:
            body = p.split("</h2>", 1)[1]
            body = re.split(r"<h2", body)[0]
            body = re.sub(r"<(style|script|table)[^>]*>.*?</\1>", " ", body, flags=re.S)
            txt = re.sub(r"<[^>]+>", " ", body)
            return clean_acq(txt)
    return None


def fallback_title(it):
    """部分物品的 Wiki 页面标题与装备名不同，或获取方式写在通用页面上。"""
    en = it.get("name") or ""
    t = it.get("type") or ""
    if t == "Amp":
        return "Mote Amp" if en == "Mote Prism" else "Amp"
    if it.get("_group") == "companion":
        if "Moa" in en:
            return "MOA (Companion)"
        if "Hound" in en:
            return "Hound (Companion)"
    return None


def scrape_acq(items, refresh=False, offline=False):
    cache = {}
    if os.path.exists(ACQ_CACHE):
        try:
            cache = json.load(open(ACQ_CACHE, encoding="utf-8"))
        except Exception:
            cache = {}
    todo = []
    for uid, it in items.items():
        if it.get("isPrime"):
            continue  # Prime 用遗物数据，不抓 Wiki 文本
        if not refresh and uid in cache:
            continue
        todo.append(uid)
    if not todo:
        return cache
    if offline:
        print(f"[offline] 跳过抓取 {len(todo)} 个 Wiki 条目")
        return cache
    print(f"抓取 Wiki 获取方式：{len(todo)} 个条目 ...")
    t0 = time.time()
    done = 0

    def work(uid):
        it = items[uid]
        title = wiki_title(it)
        for attempt in range(3):
            try:
                return uid, fetch_acq(title)
            except Exception:
                time.sleep(1.2 * (attempt + 1))
        return uid, False  # 抓取失败，不写缓存，下次重试

    with concurrent.futures.ThreadPoolExecutor(6) as ex:
        for uid, txt in ex.map(work, todo):
            if txt is False:
                continue
            cache[uid] = txt or ""
            done += 1
            if done % 25 == 0:
                json.dump(cache, open(ACQ_CACHE, "w", encoding="utf-8"), ensure_ascii=False)
                print(f"  {done}/{len(todo)}  ({time.time() - t0:.0f}s)")

    # 第二轮：对没有「Acquisition」段落的条目尝试通用页面
    retry = [uid for uid, it in items.items()
             if not it.get("isPrime") and uid in cache and not cache[uid]
             and fallback_title(it)]
    if retry:
        print(f"回退抓取 {len(retry)} 个通用页面条目 ...")

        def work2(uid):
            title = fallback_title(items[uid])
            for attempt in range(3):
                try:
                    return uid, fetch_acq(title) or ""
                except Exception:
                    time.sleep(1.2 * (attempt + 1))
            return uid, None

        with concurrent.futures.ThreadPoolExecutor(4) as ex:
            for uid, txt in ex.map(work2, retry):
                if txt:
                    cache[uid] = txt

    json.dump(cache, open(ACQ_CACHE, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"Wiki 抓取完成，用时 {time.time() - t0:.0f}s")
    missing = sum(1 for uid, it in items.items() if not it.get("isPrime") and not cache.get(uid))
    print(f"  仍无获取方式文本的非 Prime 条目: {missing}")
    return cache


# ---------------------------------------------------------------- 来源标签

SRC_RULES = [
    ("氏族研究", r"\bdojo\b|Tenno Lab|\bresearch(ed)?\b|Clan Dojo"),
    ("赏金", r"\bBount(y|ies)\b"),
    ("任务", r"\bquest\b"),
    ("午夜电波", r"Nightwave"),
    ("入侵", r"\bInvasion\b"),
    ("Baro", r"Baro Ki|Void Trader"),
    ("突击", r"\bSortie\b"),
    ("集团", r"\bSyndicate\b|Standing"),
    ("王境", r"Circuit|Duviri"),
    ("遗物", r"\bRelic\b|Void Fissure|Prime Resurgence"),
    ("商城", r"\bMarket\b|\.market"),
]


def huiji_url(it, zh_name):
    """中文灰机 Wiki（warframe.huijiwiki.com）的装备页面链接，目前只给战甲组。"""
    if it.get("_group") != "warframe":
        return ""
    en = it.get("name") or ""
    title = zh_name if zh_name and zh_name != en else en
    if title == en:
        m = re.match(r"^(.+) Prime$", en)
        if m:
            title = m.group(1) + "/Prime"
        else:
            m = re.match(r"^(.+) Umbra$", en)
            if m:
                title = m.group(1) + "/Umbra"
    return "https://warframe.huijiwiki.com/wiki/" + urllib.parse.quote(title, safe="/")


def derive_src(acq_text):
    if not acq_text:
        return []
    out = []
    for name, pat in SRC_RULES:
        if re.search(pat, acq_text) and name not in out:
            out.append(name)
    # 更贴近玩家决策的标签排在前面
    order = ["商城", "氏族研究", "任务", "赏金", "遗物", "王境", "集团", "Baro",
             "午夜电波", "入侵", "突击"]
    out.sort(key=lambda x: order.index(x) if x in order else 99)
    return out


# ---------------------------------------------------------------- 近战架势

STANCE_CACHE = os.path.join(RAW, "melee_stances.json")
STANCE_RE = re.compile(r"Stance[^.]{0,120}?(?:matches|matching)\s+([^.]+)", re.I)


def fetch_stance_text(title):
    q = urllib.parse.urlencode({
        "action": "parse", "page": title, "prop": "text", "format": "json", "redirects": "1",
    })
    req = urllib.request.Request("https://wiki.warframe.com/api.php?" + q, headers=UA)
    with urllib.request.urlopen(req, timeout=40) as r:
        d = json.load(r)
    if "error" in d or "parse" not in d:
        return None
    t = d["parse"]["text"]["*"]
    t = re.sub(r"<style.*?</style>|<script.*?</script>", " ", t, flags=re.S)
    t = re.sub(r'<img[^>]*alt="([^"]*)"[^>]*>', r" \1 ", t)
    t = re.sub(r"<[^>]+>", " ", t)
    t = html.unescape(t)
    t = re.sub(r"\s+", " ", t)
    return t


def parse_stances(text):
    m = STANCE_RE.search(text or "")
    if not m:
        return None
    raw = re.sub(r"\s+stance(s)?\s*$", "", m.group(1).strip(), flags=re.I)
    raw = raw.replace(" and ", ", ")
    pve, conclave = [], []
    for p in [x.strip() for x in raw.split(",") if x.strip()]:
        c = "conclave" in p.lower()
        name = re.sub(r"\s*\([^)]*\)\s*", "", p).strip(" ,")
        name = re.sub(r"\s+minor$", "", name)
        name = re.sub(r"^the\s+", "", name, flags=re.I)
        if not name:
            continue
        (conclave if c else pve).append(name)
    return {"pve": pve, "conclave": conclave}


def scrape_stances(items, refresh=False, offline=False):
    cache = {}
    if os.path.exists(STANCE_CACHE):
        try:
            cache = json.load(open(STANCE_CACHE, encoding="utf-8"))
        except Exception:
            cache = {}
    todo = [uid for uid, it in items.items()
            if it.get("_group") == "melee" and (refresh or uid not in cache)]
    if not todo:
        return cache
    if offline:
        print(f"[offline] 跳过抓取 {len(todo)} 个近战架势条目")
        return cache
    print(f"抓取近战架势信息：{len(todo)} 个条目 ...")
    t0 = time.time()
    done = 0

    def work(uid):
        it = items[uid]
        title = wiki_title(it)
        for attempt in range(3):
            try:
                return uid, parse_stances(fetch_stance_text(title))
            except Exception:
                time.sleep(1.2 * (attempt + 1))
        return uid, False

    with concurrent.futures.ThreadPoolExecutor(6) as ex:
        for uid, res in ex.map(work, todo):
            if res is False:
                continue
            cache[uid] = res or {"pve": [], "conclave": []}
            done += 1
            if done % 25 == 0:
                json.dump(cache, open(STANCE_CACHE, "w", encoding="utf-8"), ensure_ascii=False)
                print(f"  {done}/{len(todo)}  ({time.time() - t0:.0f}s)")
    json.dump(cache, open(STANCE_CACHE, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"架势抓取完成，用时 {time.time() - t0:.0f}s")
    return cache


# ---------------------------------------------------------------- 主流程

CAT_CACHE = os.path.join(RAW, "melee_categories.json")


def scrape_categories(items, offline=False):
    """近战武器的 wiki 分类（用于架势缺失时反推架式类型）。"""
    cache = {}
    if os.path.exists(CAT_CACHE):
        try:
            cache = json.load(open(CAT_CACHE, encoding="utf-8")).get("cats", {})
        except Exception:
            cache = {}
    todo = [wiki_title(it) for uid, it in items.items()
            if it.get("_group") == "melee" and wiki_title(it) not in cache]
    if not todo or offline:
        return cache
    print(f"抓取近战分类信息：{len(todo)} 个条目 ...")

    def fetch(batch):
        q = urllib.parse.urlencode({
            "action": "query", "prop": "categories", "titles": "|".join(batch),
            "cllimit": "max", "format": "json", "redirects": "1",
        })
        req = urllib.request.Request("https://wiki.warframe.com/api.php?" + q, headers=UA)
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=40) as r:
                    dd = json.load(r)
                break
            except Exception:
                time.sleep(1.5 * (attempt + 1))
                dd = None
        if not dd:
            return {}
        return {p["title"]: [c["title"].replace("Category:", "") for c in p.get("categories", [])]
                for p in dd["query"]["pages"].values()}

    batches = [todo[i:i + 15] for i in range(0, len(todo), 15)]
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for res in ex.map(fetch, batches):
            cache.update(res)
    json.dump({"titles": todo, "cats": cache}, open(CAT_CACHE, "w", encoding="utf-8"), ensure_ascii=False)
    return cache


def main():
    refresh_wiki = "--refresh-wiki" in sys.argv
    offline = "--offline" in sys.argv
    ensure_raw(offline)
    zh = json.load(open(os.path.join(RAW, "zh.json"), encoding="utf-8"))
    items = load_items()
    build_deps(items)
    build_relics(items)
    acq = scrape_acq(items, refresh=refresh_wiki, offline=offline)
    stances = scrape_stances(items, refresh=refresh_wiki, offline=offline)
    cats = scrape_categories(items, offline=offline)
    modular_raw = modular_wiki.build_modular_wiki(offline=offline, refresh=refresh_wiki)
    modular = build_modular_final(modular_raw, build_en2zh(zh), {})

    stance_info = {}
    stance_pvp = {}
    mods_path = os.path.join(RAW, "Mods.json")
    if os.path.exists(mods_path):
        for m in json.load(open(mods_path, encoding="utf-8")):
            if m.get("type") == "Stance Mod" and m.get("name"):
                z = zh.get(m.get("uniqueName"), {}).get("name")
                stance_info[m["name"]] = (m.get("compatName") or "", z or m["name"])
                stance_pvp[m["name"]] = "/PvPMods/" in (m.get("uniqueName") or "")
    pve_seen = set()
    for stc in stances.values():
        pve_seen.update(stc.get("pve") or [])
    lower_stance = {k.lower(): k for k in stance_info}

    def canon(nm):
        if nm in stance_info:
            return nm
        n2 = re.sub(r"^the\s+", "", nm, flags=re.I).strip()
        return lower_stance.get(n2.lower(), nm)

    def norm_stance(nm):
        """规范化 wiki 里的架式名：去掉 the / Conclave-exclusive 前缀，并返回是否武形秘仪。"""
        is_conclave = "conclave" in nm.lower()
        s0 = re.sub(r"^the\s+", "", nm, flags=re.I)
        s0 = re.sub(r"^conclave[- ]exclusive\s+", "", s0, flags=re.I)
        return canon(s0), is_conclave
    name_by_en = {}
    for _uid, _it in items.items():
        _z = zh.get(_uid) or {}
        name_by_en[_it.get("name") or ""] = _z.get("name") or _it.get("name") or ""

    out = []
    for uid, it in items.items():
        z = zh.get(uid) or {}
        en = it.get("name") or ""
        name = z.get("name") or en
        desc = re.sub(r"<[^>]*>", "", z.get("description") or it.get("description") or "").strip()
        desc = html.unescape(desc)
        desc = re.sub(r"^（英文：[^）]*）\s*", "", desc)
        if len(desc) > 220:
            desc = desc[:220].rstrip() + "…"
        g = it["_group"]
        type_zh = TYPE_ZH.get(it.get("type") or "", it.get("type") or "")
        sub = None
        cls_en = ""
        melee_pve_en, melee_con_en = [], []
        if g == "sentinel":
            g = "companion"
            sub = "守护 · 哨兵"
            type_zh = "守护"
        elif g == "pet":
            cg, ct = companion_group(it)
            g = "companion"
            sub = cg or "动物同伴 · 狗"
            type_zh = ct or "同伴"
        elif g in ("primary", "secondary"):
            sub = type_zh
        elif g == "melee":
            stc = stances.get(uid) or {}
            for nm in stc.get("pve") or []:
                c, isc = norm_stance(nm)
                (melee_con_en if isc else melee_pve_en).append(c)
            for nm in stc.get("conclave") or []:
                c, _isc = norm_stance(nm)
                melee_con_en.append(c)
            for nm in melee_pve_en + melee_con_en:
                if nm in stance_info and stance_info[nm][0]:
                    cls_en = stance_info[nm][0]
                    break
            if not cls_en:
                for cat in cats.get(wiki_title(it), []):
                    if cat in CAT_CLASS:
                        cls_en = CAT_CLASS[cat]
                        break
            sub = CLASS_ZH.get(cls_en, cls_en or "其他")
        elif g == "modular":
            t0 = it.get("type") or ""
            if t0 == "Amp":
                g = "amp"
                sub = "棱镜"
                type_zh = "棱镜"
            else:
                sub = {"Kitgun Component": "组合枪", "Zaw Component": "组合刀",
                       "K-Drive Component": "滑板"}.get(t0, "其他")
        rec = {
            "id": uid,
            "name": name,
            "en": en,
            "group": g,
            "type": type_zh,
            "mr": int(it.get("masteryReq") or 0),
            "img": it.get("imageName") or "",
            "tradable": bool(it.get("tradable")),
            "points": mastery_points(it),
            "desc": desc,
            "wiki": it.get("wikiaUrl") or "",
        }
        if sub:
            rec["sub"] = sub
        if g == "amp":
            rec["ampNo"] = AMP_NO.get(en, 0)
        if g == "sentinelWeapon":
            owners = SENTINEL_WEAPON_OWNER.get(en)
            if owners:
                rec["owner"] = " / ".join(name_by_en.get(o, o) for o in owners)
            elif "/MoaPets/" in uid:
                rec["owner"] = "恐鸟（MOA）"
            elif "/ZanukaPets/" in uid:
                rec["owner"] = "猎犬（Hound）"
        if g == "melee":
            pve_en = list(melee_pve_en)
            con_en = list(melee_con_en)
            if not pve_en and not con_en and cls_en:
                # 页面没写架式时，用该类型全部架式 MOD 兵底
                for nm, (cl, _z) in stance_info.items():
                    if cl != cls_en:
                        continue
                    if stance_pvp.get(nm) and nm not in pve_seen:
                        con_en.append(nm)
                    else:
                        pve_en.append(nm)
            pve_zh = [stance_info[n][1] if n in stance_info else n for n in pve_en]
            con_zh = [stance_info[n][1] if n in stance_info else n for n in con_en]
            if pve_zh:
                rec["stances"] = pve_zh
            if con_zh:
                rec["cStances"] = con_zh
        wz = huiji_url(it, name)
        if wz:
            rec["wikiZh"] = wz
        if it.get("isPrime"):
            rec["prime"] = True
            rec["vaulted"] = bool(it.get("vaulted"))
            if it.get("_relics"):
                rec["relics"] = [[t, n, 1 if v else 0] for t, n, v in it["_relics"]]
        if it.get("marketCost") is not None:
            rec["market"] = it["marketCost"]
        if it.get("bpCost") is not None:
            rec["bp"] = it["bpCost"]
        if it.get("buildPrice") is not None and (it.get("components") or it.get("_deps")):
            rec["build"] = it["buildPrice"]
        if it["_deps"]:
            rec["deps"] = [[d, n] for d, n in it["_deps"]]
        a = clean_acq(acq.get(uid) or "") or static_acq(it)
        if a:
            rec["acq"] = a
        if not it.get("isPrime"):
            src = derive_src(a)
            if not src:
                if it.get("marketCost") is not None or it.get("bpCost") is not None:
                    src = ["商城"]
            if en.startswith("Kuva "):
                src = ["玄骸武器"] + src
            elif en.startswith("Tenet "):
                src = ["姐妹武器"] + src
            elif en.startswith("Coda "):
                src = ["Coda武器"] + src
            if src:
                rec["src"] = src[:3]
        out.append(rec)

    out.sort(key=lambda r: ([g[0] for g in GROUPS].index(r["group"]),
                            r["mr"],
                            (r.get("ampNo") or 99) if r["group"] == "amp" else 0,
                            r["name"].lower()))

    # 增幅器三部件参考表（棱镜 / 支架 / 曲柄，包含不可精通的支架与曲柄）
    amp_parts = {"prism": [], "scaffold": [], "brace": []}
    misc_path = os.path.join(RAW, "Misc.json")
    if os.path.exists(misc_path):
        for x in json.load(open(misc_path, encoding="utf-8")):
            if x.get("type") != "Amp":
                continue
            en = x.get("name") or ""
            z = zh.get(x.get("uniqueName"), {}).get("name") or en
            if en.endswith("Prism"):
                k = "prism"
            elif en.endswith("Scaffold"):
                k = "scaffold"
            elif en.endswith("Brace"):
                k = "brace"
            else:
                continue
            amp_parts[k].append({"n": AMP_NO.get(en, 0), "en": en, "zh": z})
        for k in amp_parts:
            amp_parts[k].sort(key=lambda p: (p["n"] == 0, p["n"]))

    data = {
        "generatedAt": time.strftime("%Y-%m-%d %H:%M"),
        "groups": [{"k": k, "n": n} for k, n in GROUPS],
        "ampParts": amp_parts,
        "modular": modular,
        "items": out,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("window.WF_DATA=")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    with_acq = sum(1 for r in out if r.get("acq"))
    with_deps = sum(1 for r in out if r.get("deps"))
    with_relics = sum(1 for r in out if r.get("relics"))
    print(f"写出 {OUT}：{len(out)} 件物品，{os.path.getsize(OUT) / 1024:.0f} KB")
    print(f"  带获取方式摘要: {with_acq}；带配方依赖: {with_deps}；带遗物信息: {with_relics}")
    print("  分组统计:", {g[1]: sum(1 for r in out if r["group"] == g[0]) for g in GROUPS})


if __name__ == "__main__":
    main()
