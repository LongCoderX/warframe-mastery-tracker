"""World-state summaries with deterministic offline planet cycles."""

from __future__ import annotations

import datetime as dt
import math
import time
import urllib.parse
from typing import Callable

from .baro_helpers import RELAY_NAMES, date_iso, date_ms
from .cache import DiskCacheStore
from .catalog import CatalogRepository
from .config import AppConfig
from .market_service import iso


CETUS_EPOCH = dt.datetime(2018, 1, 1, 0, 0, 38, 81000, tzinfo=dt.timezone.utc).timestamp()
VALLIS_EPOCH = dt.datetime(2018, 11, 10, 8, 13, 48, tzinfo=dt.timezone.utc).timestamp()
DUVIRI_MOODS = [("sorrow", "悲伤"), ("fear", "恐惧"), ("joy", "喜悦"), ("anger", "愤怒"), ("envy", "嫉妒")]
MISSION_NAMES = {
    "MT_DEFENSE": "防御", "MT_MOBILE_DEFENSE": "移动防御", "MT_SURVIVAL": "生存",
    "MT_EXTERMINATION": "歼灭", "MT_RESCUE": "救援", "MT_CAPTURE": "捕获",
    "MT_ASSASSINATION": "刺杀", "MT_ARTIFACT": "中断", "MT_TERRITORY": "领土战",
    "MT_VOID_CASCADE": "虚空洪流", "MT_VOID_FLOOD": "虚空泛滥",
    "MT_VOID_ARMAGEDDON": "虚空决战", "MT_CONVOY_DEFENSE": "车队防御",
}


def _ceil(value: float) -> int:
    return max(0, int(math.ceil(value)))


def _clean_announcement_url(raw_url: object) -> str:
    url = str(raw_url or "").strip()
    if not url:
        return ""
    if url.startswith("http://"):
        url = "https://" + url[len("http://"):]
    if not url.startswith("https://"):
        return ""
    # Some official DE news URLs append a second '?' before utm_* (e.g. youtube watch?v=xxx?utm_medium=...).
    if url.count("?") > 1:
        head, _, tail = url.partition("?")
        tail = tail.replace("?", "&")
        url = f"{head}?{tail}"
    parsed = urllib.parse.urlsplit(url)
    if not parsed.netloc:
        return ""
    kept_query = [
        (k, v)
        for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
        if not k.lower().startswith("utm_")
    ]
    return urllib.parse.urlunsplit((
        parsed.scheme,
        parsed.netloc,
        parsed.path,
        urllib.parse.urlencode(kept_query),
        "",
    ))


def _news_tag(title: str) -> str:
    low = title.lower()
    if "prime" in low:
        return "Prime"
    if "tennogen" in low:
        return "TennoGen"
    if any(k in title for k in ("预告", "原声带", "观看", "音频")):
        return "官方影音"
    if any(k in title for k in ("周边", "打印", "促销")):
        return "官方社区"
    return "官方公告"


class WorldStateService:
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

    @staticmethod
    def _cycle(key: str, name: str, state: str, label: str, start: float, end: float, duration: int, now: float) -> dict:
        return {
            "key": key,
            "name": name,
            "state": state,
            "label": label,
            "startedAt": iso(start),
            "expiresAt": iso(end),
            "remainingSeconds": _ceil(end - now),
            "durationSeconds": duration,
            "progress": round(max(0.0, min(1.0, (now - start) / duration)), 3),
        }

    def offline_cycles(self, now: float) -> dict:
        cetus_index = math.floor((now - CETUS_EPOCH) / 9000)
        cetus_start = CETUS_EPOCH + cetus_index * 9000
        elapsed = now - cetus_start
        day = elapsed < 6000
        cetus_end = cetus_start + (6000 if day else 9000)
        cetus = self._cycle("cetus", "希图斯 / 夜灵平野", "day" if day else "night", "白昼" if day else "黑夜", cetus_start, cetus_end, 9000, now)
        cambion = self._cycle("cambion", "魔胎之境", "fass" if day else "vome", "Fass" if day else "Vome", cetus_start, cetus_end, 9000, now)
        vallis_index = math.floor((now - VALLIS_EPOCH) / 1600)
        vallis_start = VALLIS_EPOCH + vallis_index * 1600
        warm = now - vallis_start < 400
        vallis_end = vallis_start + (400 if warm else 1600)
        vallis = self._cycle("vallis", "奥布山谷", "warm" if warm else "cold", "温暖" if warm else "寒冷", vallis_start, vallis_end, 1600, now)
        mood_index = math.floor(now / 7200)
        mood_start, mood_end = mood_index * 7200, (mood_index + 1) * 7200
        mood, mood_label = DUVIRI_MOODS[mood_index % 5]
        duviri = self._cycle("duviri", "双衍王境", mood, mood_label, mood_start, mood_end, 7200, now)
        return {"cetus": cetus, "vallis": vallis, "cambion": cambion, "duviri": duviri}

    def _remote(self, force: bool) -> tuple[dict, float, bool]:
        try:
            payload, timestamp, stale = self._cache.get_or_fetch(
                "oracle_worldstate_v1",
                self._config.ttl_worldstate,
                lambda: self._http.get_json(self._config.oracle_worldstate_url),
                force=force,
            )
            return payload if isinstance(payload, dict) else {}, timestamp, stale
        except Exception as exc:
            self._logger(f"worldState 上游不可用，使用离线周期: {exc}")
            return {}, 0.0, False

    @staticmethod
    def _active(raw: object, now_ms: float) -> dict | None:
        if not isinstance(raw, dict):
            return None
        activation, expiry = date_ms(raw.get("Activation")), date_ms(raw.get("Expiry"))
        if (not activation or activation <= now_ms) and (not expiry or expiry >= now_ms):
            return raw
        return None

    @staticmethod
    def _mission(raw: dict) -> dict:
        mission_type = raw.get("missionType") or raw.get("MissionType") or ""
        modifier = raw.get("modifierType") or raw.get("Modifier") or ""
        return {
            "node": raw.get("node") or raw.get("Node") or "",
            "missionType": mission_type,
            "mission": MISSION_NAMES.get(mission_type, mission_type),
            "modifier": modifier,
            "hard": bool(raw.get("Hard")),
        }

    def _sortie(self, raw: dict, now_ms: float) -> dict | None:
        entries = raw.get("Sorties") if isinstance(raw.get("Sorties"), list) else []
        entry = next((item for item in entries if self._active(item, now_ms)), None)
        if not entry:
            return None
        return {
            "active": True,
            "activation": date_iso(entry.get("Activation")),
            "expiry": date_iso(entry.get("Expiry")),
            "boss": entry.get("Boss") or "",
            "missions": [self._mission(item) for item in entry.get("Variants") or [] if isinstance(item, dict)],
        }

    def _archon(self, raw: dict, now_ms: float) -> dict | None:
        entries = raw.get("LiteSorties") if isinstance(raw.get("LiteSorties"), list) else []
        entry = next((item for item in entries if self._active(item, now_ms)), None)
        if not entry:
            return None
        bosses = {"SORTIE_BOSS_AMAR": "Amar", "SORTIE_BOSS_NIRA": "Nira", "SORTIE_BOSS_BOREAL": "Boreal"}
        return {
            "active": True,
            "activation": date_iso(entry.get("Activation")),
            "expiry": date_iso(entry.get("Expiry")),
            "boss": bosses.get(entry.get("Boss"), entry.get("Boss") or ""),
            "missions": [self._mission(item) for item in entry.get("Missions") or [] if isinstance(item, dict)],
        }

    def _fissures(self, raw: dict, now_ms: float) -> dict:
        entries = raw.get("ActiveMissions") if isinstance(raw.get("ActiveMissions"), list) else []
        active = [self._mission(item) | {"expiry": date_iso(item.get("Expiry"))} for item in entries if self._active(item, now_ms)]
        return {"count": len(active), "active": active, "available": isinstance(raw.get("ActiveMissions"), list)}

    def _trader(self, raw: dict, now_ms: float) -> dict | None:
        entries = [item for item in raw.get("VoidTraders") or [] if isinstance(item, dict)]
        if not entries:
            return None
        current = next((item for item in entries if self._active(item, now_ms)), None)
        upcoming = sorted((item for item in entries if date_ms(item.get("Activation")) > now_ms), key=lambda item: date_ms(item.get("Activation")))
        entry = current or (upcoming[0] if upcoming else max(entries, key=lambda item: date_ms(item.get("Expiry"))))
        node = entry.get("Node") or ""
        return {
            "active": current is not None,
            "activation": date_iso(entry.get("Activation")),
            "expiry": date_iso(entry.get("Expiry")),
            "location": RELAY_NAMES.get(node, node or ""),
            "character": entry.get("Character") or "Baro Ki'Teer",
        }

    @staticmethod
    def _official_news(raw: dict) -> list[dict]:
        entries = raw.get("Events") if isinstance(raw.get("Events"), list) else []
        items: list[dict] = []
        seen_urls: set[str] = set()
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            messages = entry.get("Messages") if isinstance(entry.get("Messages"), list) else []
            zh_msg = next(
                (str(m.get("Message") or "").strip() for m in messages if isinstance(m, dict) and m.get("LanguageCode") == "zh"),
                "",
            )
            if not zh_msg or zh_msg.startswith("/Lotus/"):
                continue
            url = _clean_announcement_url(entry.get("Prop"))
            if not url or url in seen_urls:
                continue
            seen_urls.add(url)
            en_msg = next(
                (str(m.get("Message") or "").strip() for m in messages if isinstance(m, dict) and m.get("LanguageCode") == "en"),
                "",
            )
            ts_ms = date_ms(entry.get("Date"))
            published_at = date_iso(entry.get("Date"))
            date_str = published_at[:10] if published_at else ""
            raw_id = entry.get("_id")
            oid = raw_id.get("$oid") if isinstance(raw_id, dict) else ""
            items.append({
                "id": str(oid or url),
                "title": zh_msg,
                "enTitle": en_msg if en_msg and not en_msg.startswith("/Lotus/") else "",
                "url": url,
                "tag": _news_tag(zh_msg),
                "date": date_str,
                "publishedAt": published_at,
                "_ts": ts_ms,
            })
        items.sort(key=lambda item: item["_ts"], reverse=True)
        return [{k: v for k, v in item.items() if k != "_ts"} for item in items[:12]]

    def get_data(self, *, force: bool = False) -> dict:
        now = self._clock()
        now_ms = now * 1000.0
        raw, timestamp, stale = self._remote(force)
        cycles = self.offline_cycles(now)
        remote = bool(raw)
        notices = ["周期由确定性公式计算，可离线使用。"] if remote else ["上游不可用，已切换至确定性离线周期与结构化提示。"]
        if not remote:
            notices.append("突击、执刑官猎杀、虚空裂缝与奸商时间暂无实时数据。")
        return {
            "fetchedAt": iso(timestamp or now),
            "generatedAt": iso(now),
            "stale": bool(stale),
            "source": "oracle" if remote else "offline",
            "cycleSource": "formula",
            "offline": not remote,
            "cycles": cycles,
            "sortie": self._sortie(raw, now_ms),
            "archonHunt": self._archon(raw, now_ms),
            "fissures": self._fissures(raw, now_ms),
            "voidTrader": self._trader(raw, now_ms),
            "news": self._official_news(raw),
            "notices": notices,
        }
