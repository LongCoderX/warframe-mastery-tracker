"""Open World Plains Bounties service with international zh-hans localization."""
from __future__ import annotations
import re
import time
from .cache import DiskCacheStore
from .catalog import CatalogRepository
from .config import AppConfig
from .market_service import iso
WARFRAMESTAT_SYNDICATES_URL = "https://api.warframestat.us/pc/syndicateMissions"
PLAINS_META = {
    'Ostrons': {'id': 'cetus', 'nameZh': '希图斯', 'nameEn': 'Plains of Eidolon · Cetus', 'factionZh': '奥斯特隆', 'icon': 'cetus-sun'},
    'Solaris United': {'id': 'vallis', 'nameZh': '奥布山谷', 'nameEn': 'Orb Vallis · Fortuna', 'factionZh': '索拉里斯联盟', 'icon': 'vallis-thermia'},
    'Entrati': {'id': 'deimos', 'nameZh': '魔胎之境 · 殁世幽都', 'nameEn': 'Cambion Drift · Necralisk', 'factionZh': '英择谛', 'icon': 'deimos-wyrm'},
}
# Task titles: WFA_Lexicon (WF_Dict.json), exact EN→ZH matches only.
BOUNTY_TITLE_ZH = {
    'Anomaly Retrieval': '异物取回', 'Anomaly Retrieval (Endless)': '古物猎人 (无尽)', 'Archaeology': '考古学', 'Assassinate the Commander': '刺杀指挥官', 'Brute Force': '蛮暴之力', 'Bury Them': '埋葬他们',
    'Capture the Grineer Agent': '捕获Grineer特工', 'Capture the New Grineer Commander': '捕获新任Grineer指挥官', 'Capture Their Leader': '捕获他们的领袖', 'Cleanse the Land': '清净之地', 'Core Samples': '核心样本',
    'Courier Ambush': '伏击信使', 'Cull the Enemy': '宰杀敌人', 'Dirt Unit': '尘土部队', 'Distract and Divert': '分散与裂解', 'Dog Boards': '貌似合法', 'Financial Liberation': '财政解放',
    'Find the Hidden Artifact': '找出遗失的器物', 'For Science!': '为了科学', 'Hunter-Killer': '猎人杀手', 'Proof of Life': '存活证明', 'Protect the Innocent': '保护无辜', 'Reclaim the Stolen Artifact': '取回被偷的器物',
    "Reclaim What's Ours": '重夺领地', 'Resource Theft': '资源掠夺', 'Sabotage Bounty': '破坏原型机', 'Sabotage the Enemy Supply Lines': '破坏Grineer的补给线', 'Salvage': '物资回收', 'Scorched Earth': '焦土大地',
    'Search and Rescue': '搜索并救援', 'Seems Legit': '鹰嘴板', 'Served Cold': '冷餐', 'Software Subterfuge': '软件诡计', 'Spy Catcher': '间谍捕手', 'Strip Mining (Endless)': '露天开采（无尽）',
    'Trash Their Traps': '拆散陷阱', 'Weaken the Grineer Foothold': '削弱Grineer的据点',
}
REWARD_TERM_ZH = {
    'Aya': '阿耶精华', 'Endo': '内融核心', 'Credits Cache': '现金储藏箱', 'Cryotic': '永冻晶矿', 'Kuva': '赤毒', 'Grokdrul': '格罗克德鲁', 'Morphics': '非晶态合金', 'Neural Sensors': '神经传感器', 'Neurodes': '神经元',
    'Orokin Cell': '奥罗金电池', 'Plastids': '生物质', 'Cetus Wisp': '希图斯幽魂', 'Breath Of The Eidolon': '夜灵之息', 'Narmer Isoplast': '合一众塑讯块', 'Thermal Sludge': '热能软泥', 'Tepa Nodule': '提帕瘤',
    'Pustulite': '脓疱石', 'Scintillant': '闪烁体', 'Detonite Injector': '爆燃喷射器', 'Ayatan Amber Star': '阿耶檀识琥珀星', 'Training Debt-Bond': '培训债务债券', 'Shelter Debt-Bond': '庇护债务债券',
    'Medical Debt-Bond': '医疗债务债券', 'Advances Debt-Bond': '预支债务债券', 'Familial Debt-Bond': '家族债务债券', 'Orokin Orientation Matrix': '奥罗金定向矩阵', 'Orokin Ballistics Matrix': '奥罗金弹道矩阵',
    'Orokin Animus Matrix': '奥罗金灵智矩阵', 'Eidolon Lens Blueprint': '夜灵晶体蓝图', 'Vazarin Lens': 'Vazarin晶体', 'Unairu Lens': 'Unairu晶体', 'Zenurik Lens': 'Zenurik晶体', 'Madurai Lens': 'Madurai晶体',
    'Naramon Lens': 'Naramon晶体', 'Pressure Point': '压迫点', 'Hornet Strike': '黄蜂螫刺', 'Stretch': '延伸', 'Speed Trigger': '灵敏扳机', 'Energy Inversion': '能量转化', 'Reaping Spiral': '收割螺旋',
    'Vigilante Armaments': '私法军备', 'Vigilante Vigor': '私法活力', 'Vigilante Supplies': '私法补给', 'Gladiator Might': '角斗士威猛', 'Gladiator Resolve': '角斗士决心', 'Gladiator Vice': '角斗士钳制',
    'Augur Seeker': '预言探求', 'Augur Secrets': '预言神密', 'Augur Message': '预言启示', 'Augur Reach': '预言通灵', 'Swooping Falcon': '猎鹰俯击', 'Mecha Overdrive': '机甲超载', 'Mecha Recharge': '机甲充能',
    'Mecha Empowered': '机甲强化', 'Mecha Pulse': '机甲脉冲', "Boreal's Anguish": '诡文枭主之苦', "Nira's Hatred": '混沌蛇主之恨', "Amar's Contempt": '欺谋狼主之鄙', 'Shrapnel Shot': '破片射击',
    'Sharpened Bullets': '尖锐子弹', 'Bladed Rounds': '尖刃弹头', 'Maiming Strike': '致残突击', 'Residual Boils': '残余沸腾', 'Residual Shock': '残余电击', 'Residual Malodor': '残余恶臭',
    'Residual Viremia': '残余毒血', 'Theorem Contagion': '定理传染', 'Theorem Demulcent': '定理缓和', 'Theorem Infection': '定理感染', 'Necramech Redirection': '殁世机甲蓄能重划',
    'Necramech Steel Fiber': '殁世机甲钢铁纤维', 'Necramech Thrusters': '殁世机甲推进器', 'Necramech Blitz': '殁世机甲闪击', 'Necramech Slipstream': '殁世机甲滑流', 'Necramech Seismic Wave': '殁世机甲震波',
    'Necramech Fury': '殁世机甲狂暴', 'Necramech Stretch': '殁世机甲延伸', 'Necramech Streamline': '殁世机甲简化', 'Damaged Necramech Weapon Barrel': '损坏的殁世机甲武器枪管',
    'Damaged Necramech Weapon Receiver': '损坏的殁世机甲武器枪机', 'Damaged Necramech Weapon Stock': '损坏的殁世机甲武器枪托', 'Arum Spinosa Blueprint': '脊刺长枪蓝图', 'Arum Spinosa Guard': '脊刺长枪护手',
    'Arum Spinosa Rivet': '脊刺长枪铆钉', 'Sporothrix Blueprint': '孢丝感染枪蓝图', 'Sporothrix Barrel': '孢丝感染枪枪管', 'Sporothrix Receiver': '孢丝感染枪枪机', 'Sporothrix Stock': '孢丝感染枪枪托',
    'Quassus Blueprint': '扇舞蓝图', 'Nepheri Blueprint': '赤炎流星蓝图', 'Furax Wraith Right Gauntlet': '弗拉克斯·亡魂 右拳套', 'Furax Wraith Left Gauntlet': '弗拉克斯·亡魂 左拳套', 'Focused Defense': '重点防御',
    'Jugulus Barbs': '喉骨刃者倒刺', 'Carnis Mandible': '肉碾虫巨颚', 'Saxum Carapace': '重岩者壳甲', "Nira's Anguish": '混沌蛇主之苦', "Nira's Contempt": '混沌蛇主之鄙', 'Carnis Carapace': '肉碾虫壳甲',
    'Carnis Stinger': '肉碾虫针刺', "Amar's Anguish": '欺谋狼主之苦', "Amar's Hatred": '欺谋狼主之恨', 'Necramech Drift': '殁世机甲窜升', 'Jugulus Carapace': '喉骨刃者壳甲', 'Narrow Barrel': '狭窄枪膛',
    'Necramech Friction': '殁世机甲摩擦', 'Necramech Reach': '殁世机甲剑风', 'Saxum Thorax': '重岩者胸腔', "Boreal's Hatred": '诡文枭主之恨', 'Saxum Spittle': '重岩者唾液', 'Targeting Subsystem': '定位辅助',
    'Jugulus Spines': '喉骨刃者脊刺', "Boreal's Contempt": '诡文枭主之鄙', 'Guided Ordnance': '制导弹药', 'Vome Residue': 'Vome 残留物', 'Operative Debt-Bond': '预支债务债券',
}
RELIC_ERA_ZH = { 'Lith': '古纪', 'Meso': '前纪', 'Neo': '中纪', 'Axi': '后纪', 'Requiem': '安魂', }
PART_SUFFIX_ZH = [("Neuroptics Blueprint", "头部神经光元蓝图"), ("Chassis Blueprint", "机体蓝图"), ("Systems Blueprint", "系统蓝图"), ("Blueprint", "蓝图")]
def translate_reward(raw: str, en_to_zh: dict[str, str]) -> str:
    text = str(raw or "").strip(); match = re.match(r"^(\d[\d,]*)\s*[xX]\s+(.+)$", text)
    qty, core = (f"{match[1]}× ", match[2].strip()) if match else ("", text)
    if not text: return ""
    if match := re.match(r"^(\d[\d,]*)\s+(Endo|Credits Cache)$", core, re.I):
        return f"{qty}{match[1]} {REWARD_TERM_ZH['Endo' if match[2].lower() == 'endo' else 'Credits Cache']}"
    if match := re.match(r"^(Lith|Meso|Neo|Axi|Requiem)\s+([A-Z0-9]+)\s+Relic$", core):
        return f"{qty}{RELIC_ERA_ZH[match[1]]} {match[2]} 遗物"
    if core in REWARD_TERM_ZH: return qty + REWARD_TERM_ZH[core]
    if hit := en_to_zh.get(core.lower()): return qty + hit
    for suffix_en, suffix_zh in PART_SUFFIX_ZH:
        if core.endswith(" " + suffix_en):
            stem = core[: -(len(suffix_en) + 1)].strip()
            return f"{qty}{en_to_zh.get(stem.lower(), stem)} {suffix_zh}"
    return text
class BountiesService:
    def __init__(self, catalog_repo: CatalogRepository, cache_store: DiskCacheStore, http_client: object,
                 config: AppConfig, *, clock: Callable[[], float] = time.time, logger: Callable[[str], None] | None = None) -> None:
        self._catalog, self._cache, self._http, self._config = catalog_repo, cache_store, http_client, config; self._clock = clock
        self._logger = logger or (lambda _msg: None); self._en_to_zh: dict[str, str] | None = None
    def _build_en_map(self) -> dict[str, str]:
        if self._en_to_zh is None:
            self._en_to_zh = {str(it.get("en") or "").strip().lower(): str(it.get("zh") or "").strip()
                              for it in self._catalog.load_catalog() if str(it.get("en") or "").strip()
                              and str(it.get("zh") or "").strip()}
        return self._en_to_zh
    def _job(self, job: dict, idx: int, meta: dict, en_map: dict[str, str]) -> dict:
        title_en = str(job.get("type") or f"Bounty #{idx + 1}").strip(); levels = job.get("enemyLevels") or [0, 0]
        min_lv = int(levels[0]) if len(levels) > 0 and str(levels[0]).isdigit() else 0
        max_lv = int(levels[1]) if len(levels) > 1 and str(levels[1]).isdigit() else min_lv
        stages = [int(v) for v in (job.get("standingStages") or []) if isinstance(v, (int, float))]; seen: set[str] = set()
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
        en_map = self._build_en_map(); by_key = {entry.get("syndicateKey") or entry.get("syndicate") or "": entry
                  for entry in (raw_syndicates if isinstance(raw_syndicates, list) else []) if isinstance(entry, dict)}
        plains = []
        for key, meta in PLAINS_META.items():
            entry = by_key.get(key) or {}
            jobs = [self._job(job, idx, meta, en_map) for idx, job in enumerate(entry.get("jobs") or []) if isinstance(job, dict)]
            plains.append({**meta, "activation": entry.get("activation") or "", "expiry": entry.get("expiry") or "", "jobs": jobs})
        return {"source": "warframestat.us", "plains": plains, "totalJobs": sum(len(p["jobs"]) for p in plains)}
    def get_data(self, *, force: bool = False) -> dict:
        data, timestamp, stale = self._cache.get_or_fetch( "wf_bounties_v1", self._config.ttl_market,
            lambda: self._normalize(self._http.get_json(WARFRAMESTAT_SYNDICATES_URL)), force=force)
        return {"fetchedAt": iso(timestamp), "stale": bool(stale),
                **(data if isinstance(data, dict) else {"source": "offline", "plains": [], "totalJobs": 0})}
