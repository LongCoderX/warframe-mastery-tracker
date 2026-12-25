#!/usr/bin/env python3
"""抓取并解析 wiki 上的组合部件数据（组合枪 / 组合刀 / 增幅器）。

输出缓存到 data/raw/modular_build.json，供 build_data.py 写入 data.js。
只在缺缓存或 --refresh-wiki 时联网。
"""
import concurrent.futures
import html as H
import json
import os
import re
import time
import urllib.parse
import urllib.request
from html.parser import HTMLParser

UA = {"User-Agent": "warframe-mastery-tracker/0.1 (personal project)"}
API = "https://wiki.warframe.com/api.php?"

VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link",
             "meta", "param", "source", "track", "wbr"}


class Node:
    __slots__ = ("tag", "attrs", "kids", "parent")

    def __init__(self, tag, attrs=None, parent=None):
        self.tag = tag
        self.attrs = dict(attrs or [])
        self.kids = []
        self.parent = parent


class DomParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("root")
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.cur)
        self.cur.kids.append(n)
        if tag not in VOID_TAGS:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        self.cur.kids.append(Node(tag, attrs, self.cur))

    def handle_endtag(self, tag):
        c = self.cur
        while c is not self.root and c.tag != tag:
            c = c.parent
        if c is not self.root:
            self.cur = c.parent

    def handle_data(self, data):
        if data.strip():
            self.cur.kids.append(data)


def dom(html_text):
    p = DomParser()
    p.feed(html_text)
    return p.root


def walk(n):
    if isinstance(n, str):
        return
    yield n
    for k in n.kids:
        yield from walk(k)


def ntext(n):
    if isinstance(n, str):
        return n
    return " ".join(ntext(k) for k in n.kids)


def clean(s):
    return re.sub(r"\s+", " ", H.unescape(s or "")).strip()


def cell_text(c):
    return clean(ntext(c))


def find_tables(root):
    return [n for n in walk(root) if n.tag == "table"]


def table_rows(tb):
    out = []
    for n in walk(tb):
        if n.tag == "tr":
            cells = [c for c in n.kids if not isinstance(c, str) and c.tag in ("td", "th")]
            if cells:
                out.append([cell_text(c) for c in cells])
    return out


def ancestors_info(n):
    titles = []
    h2 = None
    cur = n
    while cur is not None:
        if cur.tag == "div" and "tabbertab" in (cur.attrs.get("class") or ""):
            titles.append((cur.attrs.get("data-title") or "").strip())
        if cur.tag in ("h2", "h3") and h2 is None:
            h2 = clean(ntext(cur))
        cur = cur.parent
    return titles, h2


def fetch_html(page):
    q = urllib.parse.urlencode({"action": "parse", "page": page, "prop": "text",
                                "format": "json", "redirects": "1"})
    req = urllib.request.Request(API + q, headers=UA)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=45) as r:
                d = json.load(r)
            if "error" in d or "parse" not in d:
                return ""
            return d["parse"]["text"]["*"]
        except Exception:
            time.sleep(1.5 * (attempt + 1))
    return ""


def fetch_text(page):
    h = fetch_html(page)
    if not h:
        return ""
    t = re.sub(r"<style.*?</style>|<script.*?</script>", " ", h, flags=re.S)
    t = re.sub(r"<[^>]+>", " ", t)
    return clean(t)


NUM_RE = re.compile(r"-?\d+(?:\.\d+)?")


def num(s, default=None):
    if s is None:
        return default
    s = s.replace(",", "")
    m = NUM_RE.search(s)
    return float(m.group(0)) if m else default


def intnum(s, default=None):
    v = num(s, None)
    return int(round(v)) if v is not None else default


# ---------------------------------------------------------------- 组合枪

KITGUN_CHAMBERS = ["Catchmoon", "Gaze", "Rattleguts", "Tombfinger", "Sporelacer", "Vermisplicer"]

KITGUN_CHAMBER_DESC = {
    "Catchmoon": "大范围等离子能量弹（近距伤害衰减、无限穿透）。副武器为半自动；主武器为全自动霰弹、射速更快、弹丸更小",
    "Gaze": "持续光束（Held），凝目基础形态",
    "Rattleguts": "全自动连射",
    "Tombfinger": "半自动充能弹（命中后小范围爆炸）",
    "Sporelacer": "半自动孢子榴弹（命中后范围伤害 + 毒素）",
    "Vermisplicer": "持续光束（Held），附带毒素",
}

KITGUN_KEEP = ("Damage", "Crit. Chance", "Crit. Mult.", "Status", "Fire Rate", "Beam Range",
               "Magazine Size", "Reload Time")
DMG_ZH = {
    "Impact": "冲击", "Puncture": "穿刺", "Slash": "切割", "Heat": "火焰", "Cold": "冰冻",
    "Electricity": "电击", "Toxin": "毒素", "Blast": "爆炸", "Radiation": "辐射", "Magnetic": "磁力",
    "Viral": "病毒", "Corrosive": "腐蚀", "Gas": "毒气", "Void": "虚空",
}


def parse_kitgun(html_text):
    root = dom(html_text)
    tables = find_tables(root)
    sec_tables, pri_tables = [], []
    big = []
    for tb in tables:
        rs = table_rows(tb)
        if len(rs) < 60:
            continue
        hdr = rs[0]
        if not ("Grip" in hdr and "Loader" in hdr):
            continue
        titles, _h2 = ancestors_info(tb)
        chamber = None
        for t in titles:
            if t and t != "All Grips":
                chamber = t
                break
        if not chamber:
            continue
        big.append((chamber, hdr, rs))
        if len(sec_tables) < 6:
            sec_tables.append((chamber, hdr, rs))
        else:
            pri_tables.append((chamber, hdr, rs))

    grips_primary, grips_secondary, loaders = [], [], []

    def parse_table(chamber, hdr, rs, role):
        # 列索引
        idx = {h: i for i, h in enumerate(hdr)}
        dmg_cols = [h for h in hdr if h not in ("Grip", "Loader") and h not in KITGUN_KEEP]
        gi = idx.get("Grip", 0)
        li = idx.get("Loader", 1)
        rows = []
        for r in rs[1:]:
            if len(r) < len(hdr):
                continue
            g, l = r[gi], r[li]
            if not g or not l:
                continue
            vals = []
            vals.append(intnum(r[idx["Damage"]], 0))
            for c in dmg_cols:
                vals.append(num(r[idx[c]], 0))
            vals.append(num(r[idx["Crit. Chance"]], 0))
            vals.append(num(r[idx["Crit. Mult."]], 0))
            vals.append(num(r[idx["Status"]], 0))
            rate_key = "Fire Rate" if "Fire Rate" in idx else "Beam Range"
            vals.append(num(r[idx[rate_key]], 0))
            vals.append(intnum(r[idx["Magazine Size"]], 0))
            vals.append(num(r[idx["Reload Time"]], 0))
            rows.append([g, l] + vals)
            if role == "primary":
                if g not in grips_primary:
                    grips_primary.append(g)
            else:
                if g not in grips_secondary:
                    grips_secondary.append(g)
            if l not in loaders:
                loaders.append(l)
        return {
            "dtypes": dmg_cols,
            "rateLabel": "Fire Rate" if "Fire Rate" in idx else "Beam Range",
            "rows": rows,
        }

    out = {}
    for chamber in KITGUN_CHAMBERS:
        out[chamber] = {}
    for chamber, hdr, rs in sec_tables:
        out[chamber]["secondary"] = parse_table(chamber, hdr, rs, "secondary")
    for chamber, hdr, rs in pri_tables:
        out[chamber]["primary"] = parse_table(chamber, hdr, rs, "primary")
    return {
        "chambers": [c for c in KITGUN_CHAMBERS if c in out and out[c].get("secondary") and out[c].get("primary")],
        "gripsPrimary": grips_primary,
        "gripsSecondary": grips_secondary,
        "loaders": loaders,
        "tables": out,
    }


# ---------------------------------------------------------------- 组合刀

ZAW_TYPE_ZH = {
    "Staff": "长棍", "Dagger": "匕首", "Polearm": "长柄武器", "Machete": "砍刀", "Rapier": "细剑",
    "Heavy Blade": "巨刃", "Sword": "剑", "Scythe": "镰刀", "Hammer": "锤", "Nikana": "侍刃",
    "Two-Handed Nikana": "双手侍刃", "Dual Swords": "双剑", "Fist": "拳套", "Claws": "双爪",
    "Nunchaku": "双截棍", "Tonfa": "拐刃", "Warfan": "武扇", "Gunblade": "枪刃",
    "Sword And Shield": "剑盾", "Whip": "鞭", "Blade And Whip": "剑鞭",
}


def parse_zaw(html_text):
    root = dom(html_text)
    tables = find_tables(root)
    combos = {}
    types = {}
    grip_info = {}
    link_info = {}
    strikes, grips, links = [], [], []
    STD = ("Strike", "Grip", "Link", "Damage", "Impact", "Puncture", "Slash", "Slide",
           "Crit. Chance", "Crit. Mult.", "Status", "Speed")
    for tb in tables:
        rs = table_rows(tb)
        if not rs:
            continue
        hdr = rs[0]
        if hdr[:3] == ["Strike", "Grip", "Link"]:
            idx = {h: i for i, h in enumerate(hdr)}
            extra = [h for h in hdr if h not in STD]
            for r in rs[1:]:
                if len(r) < len(hdr):
                    continue
                key = (r[idx["Strike"]], r[idx["Grip"]], r[idx["Link"]])
                if not all(key) or key[0] == "Strike":
                    continue
                exn = extra[0] if extra else ""
                exv = num(r[idx[exn]], 0) if exn else 0
                if exv <= 0:
                    exn, exv = "", 0
                combos[key] = [
                    num(r[idx["Damage"]], 0), num(r[idx["Impact"]], 0),
                    num(r[idx["Puncture"]], 0), num(r[idx["Slash"]], 0),
                    exn, exv, num(r[idx["Slide"]], 0),
                    num(r[idx["Crit. Chance"]], 0), num(r[idx["Crit. Mult."]], 0),
                    num(r[idx["Status"]], 0), num(r[idx["Speed"]], 0),
                ]
                if key[0] not in strikes:
                    strikes.append(key[0])
                if key[1] not in grips:
                    grips.append(key[1])
                if key[2] not in links:
                    links.append(key[2])
            continue
        if hdr and hdr[0] == "Strike/Grip":
            grip_names = hdr[1:]
            for r in rs[1:]:
                if not r or not r[0]:
                    continue
                for gi, g in enumerate(grip_names):
                    if gi + 1 < len(r) and r[gi + 1]:
                        types[f"{r[0]}|{g}"] = r[gi + 1]
            continue
        if hdr[:2] == ["Grip", "Type"]:
            for r in rs[1:]:
                if len(r) >= 4 and r[0]:
                    grip_info[r[0]] = {"kind": r[1], "dmgBonus": num(r[2], 0), "baseSpeed": num(r[3], 0)}
            continue
        if hdr[:2] == ["Link", "Speed Bonus"]:
            for r in rs[1:]:
                if len(r) >= 5 and r[0]:
                    link_info[r[0]] = {"speed": num(r[1], 0), "crit": num(r[2], 0),
                                       "status": num(r[3], 0), "damage": num(r[4], 0)}
            continue
    return {
        "strikes": strikes, "grips": grips, "links": links,
        "types": types, "gripInfo": grip_info, "linkInfo": link_info,
        "combos": {f"{k[0]}|{k[1]}|{k[2]}": v for k, v in combos.items()},
    }


# ---------------------------------------------------------------- 增幅器

AMP_PRISMS = [
    ("Raplak Prism", 1, "Raplak Prism", "半自动 · 远程精准命中扫描"),
    ("Shwaak Prism", 2, "Shwaak Prism", "半自动 · 中距离穿透弹丸"),
    ("Granmu Prism", 3, "Granmu Prism", "三连发 · 榴弹"),
    ("Rahn Prism", 4, "Rahn Prism", "全自动 · 远程连射"),
    ("Cantic Prism", 5, "Cantic Prism", "三连发 · 快速精准"),
    ("Lega Prism", 6, "Lega Prism", "持续 · 大范围虚空喷流（中距离）"),
    ("Klamora Prism", 7, "Klamora Prism", "持续 · 宽幅短距离光束"),
    ("Mote Prism", 0, "Mote Amp", "初始增幅器（Mote）"),
]
AMP_SCAFFOLDS = [
    ("Pencha Scaffold", 1, "Pencha Scaffold", "蓄力光束"),
    ("Shraksun Scaffold", 2, "Shraksun Scaffold", "近距离散射榴弹"),
    ("Klebrik Scaffold", 3, "Klebrik Scaffold", "持续追踪光束"),
    ("Phahd Scaffold", 4, "Phahd Scaffold", "弹射 · 在目标间弹跳"),
    ("Exard Scaffold", 5, "Exard Scaffold", "自动榴弹（打空为止）"),
    ("Dissic Scaffold", 6, "Dissic Scaffold", "集束炸弹"),
    ("Propa Scaffold", 7, "Propa Scaffold", "定时爆炸 · 碰撞也会引爆"),
    ("Mote Scaffold", 0, "Mote Scaffold", "初始支架（Mote）"),
]
# n, en, zh, 能量上限, 充能延迟(s), 充能速率(/s), 暴击几率(%), 触发几率(%), 效果
AMP_BRACES = [
    (1, "Clapkra Brace", "克拉普拉克曲柄", 40, 0, 0, 0, 0, "增幅器能量上限 +40"),
    (2, "Juttni Brace", "加特尼曲柄", 0, -1, 0, 0, 0, "增幅器充能延迟 -1 秒"),
    (3, "Lohrin Brace", "洛林曲柄", 0, 0, 0, 12, 12, "暴击几率与触发几率 +12%"),
    (4, "Anspatha Brace", "安斯帕萨曲柄", 20, 0, 15, 0, 0, "能量上限 +20，充能速率 +15/秒"),
    (5, "Suo Brace", "梭曲柄", 100, 2, 0, 0, 0, "能量上限 +100，充能延迟 +2 秒"),
    (6, "Plaga Brace", "普拉咖曲柄", -20, -1.5, 0, 0, 0, "能量上限 -20，充能延迟 -1.5 秒"),
    (7, "Certus Brace", "瑟图斯曲柄", 0, 0, 0, 20, 0, "暴击几率 +20%"),
    (0, "Mote Brace", "微尘曲柄", 0, 0, 0, 0, 0, "初始曲柄（Mote），无加成"),
]


def parse_amp_stats(text):
    if not text:
        return None
    s = {"trigger": "", "damage": 0, "dtype": "Void", "crit": 0, "critMult": 0, "fireRate": 0,
         "status": 0, "ammoCost": 0, "range": 0, "punchThrough": 0, "chargeTime": 0, "burst": 0}

    def grab(pat, key, cast=float):
        m = re.search(pat, text)
        if m:
            try:
                s[key] = cast(m.group(1).replace(",", ""))
            except Exception:
                pass

    m = re.search(r"Trigger Type\s+([A-Za-z\-]+)", text)
    if m:
        s["trigger"] = m.group(1)
    m = re.search(r"Total Damage\s+([\d,]+)\s*\(\s*[\d.]+%\s*([A-Za-z]+)", text)
    if m:
        s["damage"] = int(m.group(1).replace(",", ""))
        s["dtype"] = m.group(2)
    grab(r"Crit Chance\s+([\d.]+)%", "crit")
    grab(r"Crit Multiplier\s+([\d.]+)x", "critMult")
    grab(r"Fire Rate\s+([\d.]+)", "fireRate")
    grab(r"Status Chance\s+([\d.]+)%", "status")
    grab(r"Ammo Cost\s+([\d.]+)", "ammoCost")
    grab(r"Range\s+([\d.]+)\s*m", "range")
    grab(r"Punch Through\s+([\d.]+)\s*m", "punchThrough")
    grab(r"Charge Time\s+([\d.]+)\s*s", "chargeTime")
    grab(r"Burst Count\s+(\d+)", "burst", int)
    return s


def parse_amp(prism_texts, scaffold_texts):
    prisms = []
    for en, n, page, desc in AMP_PRISMS:
        st = parse_amp_stats(prism_texts.get(page, ""))
        prisms.append({"n": n, "en": en, "desc": desc, "stats": st})
    scaffolds = []
    for en, n, page, desc in AMP_SCAFFOLDS:
        st = parse_amp_stats(scaffold_texts.get(page, ""))
        scaffolds.append({"n": n, "en": en, "desc": desc, "stats": st})
    braces = []
    for n, en, zh, energy, delay, rate, crit, status, effect in AMP_BRACES:
        braces.append({"n": n, "en": en, "zh": zh, "energy": energy, "delay": delay, "rate": rate,
                       "crit": crit, "status": status, "effect": effect})
    return {"prisms": prisms, "scaffolds": scaffolds, "braces": braces}


# ---------------------------------------------------------------- 主入口

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")


def build_modular_wiki(offline=False, refresh=False):
    cache_path = os.path.join(RAW, "modular_build.json")
    if os.path.exists(cache_path) and not refresh:
        try:
            return json.load(open(cache_path, encoding="utf-8"))
        except Exception:
            pass
    if offline:
        return None
    print("抓取 Wiki 组合部件数据（组合枪 / 组合刀 / 增幅器）...")
    pages = ["Kitgun", "Zaw", "Amp"] + [p for _, _, p, _ in AMP_PRISMS] + [p for _, _, p, _ in AMP_SCAFFOLDS]
    pages = list(dict.fromkeys(pages))
    texts = {}
    with concurrent.futures.ThreadPoolExecutor(6) as ex:
        for p, h in zip(pages, ex.map(fetch_html, pages)):
            texts[p] = h
    kitgun = parse_kitgun(texts.get("Kitgun", ""))
    zaw = parse_zaw(texts.get("Zaw", ""))
    prism_texts = {p: clean(re.sub(r"<[^>]+>", " ", re.sub(
        r"<style.*?</style>|<script.*?</script>", " ", texts.get(p, ""), flags=re.S))) for _, _, p, _ in AMP_PRISMS}
    scaffold_texts = {p: clean(re.sub(r"<[^>]+>", " ", re.sub(
        r"<style.*?</style>|<script.*?</script>", " ", texts.get(p, ""), flags=re.S))) for _, _, p, _ in AMP_SCAFFOLDS}
    amp = parse_amp(prism_texts, scaffold_texts)
    data = {"kitgun": kitgun, "zaw": zaw, "amp": amp}
    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    return data
