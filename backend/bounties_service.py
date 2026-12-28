"""Open World Plains Bounties service with international zh-hans localization."""

from __future__ import annotations

import re
import time
from typing import Callable

from .cache import DiskCacheStore
from .catalog import CatalogRepository
from .config import AppConfig
from .market_service import iso

WARFRAMESTAT_SYNDICATES_URL = "https://api.warframestat.us/pc/syndicateMissions"

PLAINS_META = {
    "Ostrons": {"id": "cetus", "nameZh": "夜灵平野 · 希图斯", "nameEn": "Plains of Eidolon · Cetus",
                "factionZh": "奥斯特隆", "icon": "cetus-sun"},
    "Solaris United": {"id": "vallis", "nameZh": "奥布山谷 · 福尔图娜", "nameEn": "Orb Vallis · Fortuna",
                       "factionZh": "索拉里斯联盟", "icon": "vallis-thermia"},
    "Entrati": {"id": "deimos", "nameZh": "魔胎之境 · 殁世幽都", "nameEn": "Cambion Drift · Necralisk",
                "factionZh": "英择谛", "icon": "deimos-wyrm"},
}

BOUNTY_TITLE_ZH = {
    'Sabotage Bounty': '破坏赏金', 'Reclaim the Stolen Artifact': '夺回被盗神器', 'Capture Their Leader': '捕获敌方头目',
    'Assassinate the Commander': '刺杀指挥官', 'Spy Catcher': '反间谍行动', 'Search and Rescue': '搜索与救援', 'Cull the Enemy': '清剿敌军',
    'Weaken the Grineer Foothold': '削弱 Grineer 据点', 'Capture the Grineer Agent': '捕获 Grineer 特工', 'Find the Hidden Artifact': '搜寻隐藏神器',
    'Rise and Fall (Narmer)': '兴衰更迭（合一众）', 'Crush the Cult (Narmer)': '粉碎教团（合一众）', 'Served Cold': '冷酷复仇', 'Dirt Unit': '清污行动',
    'Protect the Innocent': '保护无辜', 'Distract and Divert': '声东击西', 'Seems Legit': '看似合法', 'Financial Liberation': '金融解放',
    'Hunter-Killer': '猎杀行动', 'Proof of Life': '生命证明', 'Archaeology': '考古调查', 'Resource Theft': '资源窃取', 'For Science!': '为了科学！',
    'Core Samples': '核心样本', 'Strip Mining': '露天采矿', 'Anomaly Retrieval': '异常回收', 'Brute Force': '强力突破', 'Cleanse the Land': '净化大地',
    'Salvage': '回收行动', 'Isolation Vault Chamber A': '隔离库 · A 室', 'Isolation Vault Chamber B': '隔离库 · B 室',
    'Isolation Vault Chamber C': '隔离库 · C 室',
}

REWARD_TERM_ZH = {
    'Aya': '阿耶精华', 'Endo': '内融核心', 'Credits Cache': '现金储藏箱', 'Cryotic': '永冻晶矿', 'Kuva': '赤毒', 'Grokdrul': '格罗克德鲁', 'Morphics': '非晶态合金',
    'Neural Sensors': '神经传感器', 'Neurodes': '神经元', 'Orokin Cell': '奥罗金电池', 'Plastids': '生物质', 'Cetus Wisp': '希图斯幽魂',
    'Breath Of The Eidolon': '夜灵气息', 'Narmer Isoplast': '合一众塑讯块', 'Thermal Sludge': '热能软泥', 'Tepa Nodule': '提帕瘤', 'Pustulite': '脓疱石',
    'Scintillant': '闪烁体', 'Detonite Injector': '爆燃喷射器', 'Ayatan Amber Star': '阿耶檀识琥珀星', 'Training Debt-Bond': '培训债券',
    'Shelter Debt-Bond': '庇护债券', 'Medical Debt-Bond': '医学债券', 'Advances Debt-Bond': '预支债券', 'Familial Debt-Bond': '家族债券',
    'Orokin Orientation Matrix': '奥罗金定向矩阵', 'Orokin Ballistics Matrix': '奥罗金弹道矩阵', 'Orokin Animus Matrix': '奥罗金灵智矩阵',
    'Eidolon Lens Blueprint': '夜灵晶体蓝图', 'Vazarin Lens': 'Vazarin 晶体', 'Unairu Lens': 'Unairu 晶体', 'Zenurik Lens': 'Zenurik 晶体',
    'Madurai Lens': 'Madurai 晶体', 'Naramon Lens': 'Naramon 晶体', 'Pressure Point': '压迫点', 'Hornet Strike': '黄蜂螫刺', 'Stretch': '延伸',
    'Speed Trigger': '灵敏扳机', 'Energy Inversion': '能量反转', 'Reaping Spiral': '收割螺旋', 'Vigilante Armaments': '私法 军备',
    'Vigilante Vigor': '私法 活力', 'Vigilante Supplies': '私法 补给', 'Gladiator Might': '角斗士 威猛', 'Gladiator Resolve': '角斗士 决心',
    'Gladiator Vice': '角斗士 钳制', 'Augur Seeker': '预言 探求', 'Augur Secrets': '预言 神密', 'Augur Message': '预言 启示', 'Augur Reach': '预言 通灵',
    'Swooping Falcon': '俯冲猎鹰', 'Mecha Overdrive': '机甲 超载', 'Mecha Recharge': '机甲 充能', 'Mecha Empowered': '机甲 强化',
    'Mecha Pulse': '机甲 脉冲', "Boreal's Anguish": '北风的痛苦', "Nira's Hatred": '妮拉的憎恨', "Amar's Contempt": '阿玛尔的蔑视', 'Shrapnel Shot': '破片射击',
    'Sharpened Bullets': '尖锐子弹', 'Bladed Rounds': '尖刃弹头', 'Maiming Strike': '致残突击', 'Residual Boils': '残余沸腾', 'Residual Shock': '残余电击',
    'Residual Malodor': '残余恶臭', 'Residual Viremia': '残余毒血', 'Theorem Contagion': '定理传染', 'Theorem Demulcent': '定理缓和',
    'Theorem Infection': '定理感染', 'Necramech Redirection': '殁世机甲蓄能重划', 'Necramech Steel Fiber': '殁世机甲钢铁纤维',
    'Necramech Thrusters': '殁世机甲推进器', 'Necramech Blitz': '殁世机甲闪电战', 'Necramech Slipstream': '殁世机甲滑流',
    'Necramech Seismic Wave': '殁世机甲震波', 'Necramech Fury': '殁世机甲狂暴', 'Necramech Stretch': '殁世机甲延伸', 'Necramech Streamline': '殁世机甲简化',
    'Damaged Necramech Weapon Barrel': '损坏的殁世机甲武器枪管', 'Damaged Necramech Weapon Receiver': '损坏的殁世机甲武器枪机',
    'Damaged Necramech Weapon Stock': '损坏的殁世机甲武器枪托', 'Arum Spinosa Blueprint': '脊刺长枪蓝图', 'Arum Spinosa Guard': '脊刺长枪护手',
    'Arum Spinosa Rivet': '脊刺长枪铆钉', 'Sporothrix Blueprint': '孢丝感染枪蓝图', 'Sporothrix Barrel': '孢丝感染枪枪管', 'Sporothrix Receiver': '孢丝感染枪枪机',
    'Sporothrix Stock': '孢丝感染枪枪托', 'Quassus Blueprint': '扇舞蓝图', 'Nepheri Blueprint': '恶炎双刃蓝图',
    'Furax Wraith Right Gauntlet': '弗拉克斯·亡魂 右拳套', 'Furax Wraith Left Gauntlet': '弗拉克斯·亡魂 左拳套',
}

RELIC_ERA_ZH = {
    'Lith': '古纪', 'Meso': '前纪', 'Neo': '中纪', 'Axi': '后纪', 'Requiem': '安魂',
}

PART_SUFFIX_ZH = [("Neuroptics Blueprint", "头部神经光元蓝图"), ("Chassis Blueprint", "机体蓝图"),
                  ("Systems Blueprint", "系统蓝图"), ("Blueprint", "蓝图")]


def translate_reward(raw: str, en_to_zh: dict[str, str]) -> str:
    text = str(raw or "").strip()
    match = re.match(r"^(\d[\d,]*)\s*[xX]\s+(.+)$", text)
    qty, core = (f"{match[1]}× ", match[2].strip()) if match else ("", text)
    if not text:
        return ""
    if match := re.match(r"^(\d[\d,]*)\s+(Endo|Credits Cache)$", core, re.I):
        return f"{qty}{match[1]} {REWARD_TERM_ZH['Endo' if match[2].lower() == 'endo' else 'Credits Cache']}"
    if match := re.match(r"^(Lith|Meso|Neo|Axi|Requiem)\s+([A-Z0-9]+)\s+Relic$", core):
        return f"{qty}{RELIC_ERA_ZH[match[1]]} {match[2]} 遗物"
    if core in REWARD_TERM_ZH:
        return qty + REWARD_TERM_ZH[core]
    if hit := en_to_zh.get(core.lower()):
        return qty + hit
    for suffix_en, suffix_zh in PART_SUFFIX_ZH:
        if core.endswith(" " + suffix_en):
            stem = core[: -(len(suffix_en) + 1)].strip()
            return f"{qty}{en_to_zh.get(stem.lower(), stem)} {suffix_zh}"
    return text


class BountiesService:
    def __init__(self, catalog_repo: CatalogRepository, cache_store: DiskCacheStore, http_client: object,
                 config: AppConfig, *, clock: Callable[[], float] = time.time,
                 logger: Callable[[str], None] | None = None) -> None:
        self._catalog, self._cache, self._http, self._config = catalog_repo, cache_store, http_client, config
        self._clock = clock
        self._logger = logger or (lambda _msg: None)
        self._en_to_zh: dict[str, str] | None = None

    def _build_en_map(self) -> dict[str, str]:
        if self._en_to_zh is None:
            self._en_to_zh = {str(it.get("en") or "").strip().lower(): str(it.get("zh") or "").strip()
                              for it in self._catalog.load_catalog() if str(it.get("en") or "").strip()
                              and str(it.get("zh") or "").strip()}
        return self._en_to_zh

    def _job(self, job: dict, idx: int, meta: dict, en_map: dict[str, str]) -> dict:
        title_en = str(job.get("type") or f"Bounty #{idx + 1}").strip()
        levels = job.get("enemyLevels") or [0, 0]
        min_lv = int(levels[0]) if len(levels) > 0 and str(levels[0]).isdigit() else 0
        max_lv = int(levels[1]) if len(levels) > 1 and str(levels[1]).isdigit() else min_lv
        stages = [int(v) for v in (job.get("standingStages") or []) if isinstance(v, (int, float))]
        seen: set[str] = set()
        rewards = [{"en": en, "zh": translate_reward(en, en_map)} for rw in job.get("rewardPool") or []
                   if (en := str(rw or "").strip()) and en not in seen and not seen.add(en)]
        is_sp, is_narmer, is_vault = min_lv >= 100, "narmer" in title_en.lower(), "isolation vault" in title_en.lower()
        tag = "钢铁之路" if is_sp else ("合一众" if is_narmer else ("隔离库" if is_vault else f"T{min(idx + 1, 5)} 赏金"))
        slug = re.sub(r"[^a-z0-9]+", "-", title_en.lower()).strip("-")
        return {"id": f"{meta['id']}:{idx + 1}:{slug}", "plainId": meta["id"], "plainNameZh": meta["nameZh"],
                "tierTag": tag, "titleEn": title_en, "titleZh": BOUNTY_TITLE_ZH.get(title_en, title_en),
                "minLevel": min_lv, "maxLevel": max_lv, "standing": sum(stages), "stages": len(stages),
                "isSteelPath": is_sp, "isNarmer": is_narmer, "isVault": is_vault, "rewards": rewards}

    def _normalize(self, raw_syndicates: object) -> dict:
        en_map = self._build_en_map()
        by_key = {entry.get("syndicateKey") or entry.get("syndicate") or "": entry
                  for entry in (raw_syndicates if isinstance(raw_syndicates, list) else []) if isinstance(entry, dict)}
        plains = []
        for key, meta in PLAINS_META.items():
            entry = by_key.get(key) or {}
            jobs = [self._job(job, idx, meta, en_map) for idx, job in enumerate(entry.get("jobs") or [])
                    if isinstance(job, dict)]
            plains.append({**meta, "activation": entry.get("activation") or "", "expiry": entry.get("expiry") or "",
                           "jobs": jobs})
        return {"source": "warframestat.us", "plains": plains, "totalJobs": sum(len(p["jobs"]) for p in plains)}

    def get_data(self, *, force: bool = False) -> dict:
        data, timestamp, stale = self._cache.get_or_fetch(
            "wf_bounties_v1", self._config.ttl_market,
            lambda: self._normalize(self._http.get_json(WARFRAMESTAT_SYNDICATES_URL)), force=force)
        return {"fetchedAt": iso(timestamp), "stale": bool(stale),
                **(data if isinstance(data, dict) else {"source": "offline", "plains": [], "totalJobs": 0})}
