"""World-state summaries with deterministic offline planet cycles."""

from __future__ import annotations

import datetime as dt
import math
import threading
import time
from typing import Callable

from .baro_helpers import RELAY_NAMES, date_iso, date_ms
from .cache import DiskCacheStore
from .catalog import CatalogRepository
from .config import AppConfig
from .market_service import iso
from .news_translator import NewsTranslator

CACHE_KEY = "oracle_worldstate_v1"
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
ARCHON_BOSSES = {"SORTIE_BOSS_AMAR": "Amar", "SORTIE_BOSS_NIRA": "Nira", "SORTIE_BOSS_BOREAL": "Boreal"}


def _ceil(value: float) -> int:
    return max(0, int(math.ceil(value)))


class WorldStateService:
    def __init__(self, catalog_repo: CatalogRepository, cache_store: DiskCacheStore, http_client: object,
                 wfm_client: object, config: AppConfig, *, clock: Callable[[], float] = time.time,
                 logger: Callable[[str], None] | None = None, news_translator: NewsTranslator | None = None) -> None:
        self._catalog = catalog_repo
        self._cache = cache_store
        self._http = http_client
        self._wfm = wfm_client
        self._config = config
        self._clock = clock
        self._logger = logger or (lambda _message: None)
        self._news_translator = news_translator or NewsTranslator()
        self._refreshing = False
        self._lock = threading.Lock()

    @staticmethod
    def _cycle(key: str, name: str, state: str, label: str, start: float, end: float, duration: int, now: float) -> dict:
        return {"key": key, "name": name, "state": state, "label": label, "startedAt": iso(start),
                "expiresAt": iso(end), "remainingSeconds": _ceil(end - now), "durationSeconds": duration,
                "progress": round(max(0.0, min(1.0, (now - start) / duration)), 3)}

    def offline_cycles(self, now: float) -> dict:
        ci = math.floor((now - CETUS_EPOCH) / 9000)
        cs = CETUS_EPOCH + ci * 9000
        day = now - cs < 6000
        ce = cs + (6000 if day else 9000)
        cetus = self._cycle("cetus", "希图斯 / 夜灵平野", "day" if day else "night", "白昼" if day else "黑夜", cs, ce, 9000, now)
        cambion = self._cycle("cambion", "魔胎之境", "fass" if day else "vome", "Fass" if day else "Vome", cs, ce, 9000, now)
        vi = math.floor((now - VALLIS_EPOCH) / 1600)
        vs = VALLIS_EPOCH + vi * 1600
        warm = now - vs < 400
        ve = vs + (400 if warm else 1600)
        vallis = self._cycle("vallis", "奥布山谷", "warm" if warm else "cold", "温暖" if warm else "寒冷", vs, ve, 1600, now)
        mi = math.floor(now / 7200)
        mood, mood_label = DUVIRI_MOODS[mi % 5]
        duviri = self._cycle("duviri", "双衍王境", mood, mood_label, mi * 7200, (mi + 1) * 7200, 7200, now)
        return {"cetus": cetus, "vallis": vallis, "cambion": cambion, "duviri": duviri}

    def _fetch(self, timeout: float | None, attempts: int | None) -> object:
        return self._http.get_json(self._config.oracle_worldstate_url, timeout=timeout, attempts=attempts)

    def _remote(self, force: bool) -> tuple[dict, float, bool]:
        try:
            payload, timestamp, stale = self._cache.get_or_fetch(
                CACHE_KEY, self._config.ttl_worldstate, lambda: self._fetch(None, None), force=force)
            return payload if isinstance(payload, dict) else {}, timestamp, stale
        except Exception as exc:
            self._logger(f"worldState 上游不可用，使用离线周期: {exc}")
            return {}, 0.0, False

    def _refresh_async(self, timeout: float, attempts: int | None) -> None:
        with self._lock:
            if self._refreshing:
                return
            self._refreshing = True

        def job() -> None:
            try:
                payload = self._fetch(timeout, attempts)
                if isinstance(payload, dict) and payload:
                    self._cache.store(CACHE_KEY, payload)
            except Exception as exc:
                self._logger(f"worldState 后台刷新失败: {exc}")
            finally:
                self._refreshing = False

        threading.Thread(target=job, daemon=True).start()

    def _cached(self, now: float) -> tuple[dict, float, bool] | None:
        cached = self._cache.load(CACHE_KEY)
        if not cached:
            return None
        timestamp = float(cached.get("fetchedAt", 0))
        payload = cached.get("data") if isinstance(cached.get("data"), dict) else {}
        staled = now - timestamp > self._config.ttl_worldstate
        if staled:
            self._refresh_async(max(self._config.request_fast_timeout, 12.0), 2)
        return payload, timestamp, staled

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
        mtype = raw.get("missionType") or raw.get("MissionType") or ""
        modifier = raw.get("modifierType") or raw.get("Modifier") or ""
        return {"node": raw.get("node") or raw.get("Node") or "", "missionType": mtype,
                "mission": MISSION_NAMES.get(mtype, mtype), "modifier": modifier, "hard": bool(raw.get("Hard"))}

    def _entry(self, raw: dict, now_ms: float, kind: str, miss_key: str, boss_map: dict | None = None) -> dict | None:
        entries = raw.get(kind) if isinstance(raw.get(kind), list) else []
        entry = next((item for item in entries if self._active(item, now_ms)), None)
        if not entry:
            return None
        boss = entry.get("Boss") or ""
        missions = entry.get(miss_key) or []
        return {"active": True, "activation": date_iso(entry.get("Activation")), "expiry": date_iso(entry.get("Expiry")),
                "boss": (boss_map or {}).get(boss, boss),
                "missions": [self._mission(item) for item in missions if isinstance(item, dict)]}

    def _fissures(self, raw: dict, now_ms: float) -> dict:
        entries = raw.get("ActiveMissions") if isinstance(raw.get("ActiveMissions"), list) else []
        active = [self._mission(item) | {"expiry": date_iso(item.get("Expiry"))} for item in entries if self._active(item, now_ms)]
        return {"count": len(active), "active": active, "available": isinstance(raw.get("ActiveMissions"), list)}

    def _trader(self, raw: dict, now_ms: float) -> dict | None:
        entries = [item for item in raw.get("VoidTraders") or [] if isinstance(item, dict)]
        if not entries:
            return None
        current = next((item for item in entries if self._active(item, now_ms)), None)
        upcoming = sorted((it for it in entries if date_ms(it.get("Activation")) > now_ms), key=lambda it: date_ms(it.get("Activation")))
        entry = current or (upcoming[0] if upcoming else max(entries, key=lambda it: date_ms(it.get("Expiry"))))
        node = entry.get("Node") or ""
        return {"active": current is not None, "activation": date_iso(entry.get("Activation")),
                "expiry": date_iso(entry.get("Expiry")), "location": RELAY_NAMES.get(node, node or ""),
                "character": entry.get("Character") or "Baro Ki'Teer"}

    def get_data(self, *, force: bool = False) -> dict:
        now = self._clock()
        now_ms = now * 1000.0
        source = None
        if not force and isinstance(self._cache, DiskCacheStore):
            source = self._cached(now)
            if source is None:
                try:
                    raw = self._fetch(self._config.request_fast_timeout, 1)
                    raw = raw if isinstance(raw, dict) else {}
                    source = (raw, self._cache.store(CACHE_KEY, raw) if raw else 0.0, False)
                except Exception as exc:
                    self._logger(f"worldState 上游不可用，使用离线周期: {exc}")
                    source = ({}, 0.0, False)
        if source is None:
            source = self._remote(force)
        raw, timestamp, stale = source
        remote = bool(raw)
        notices = ["周期由确定性公式计算，可离线使用。"] if remote else ["上游不可用，已切换至确定性离线周期与结构化提示。"]
        if not remote:
            notices.append("突击、执刑官猎杀、虚空裂缝与奸商时间暂无实时数据。")
        return {"fetchedAt": iso(timestamp or now), "generatedAt": iso(now), "stale": bool(stale),
                "source": "oracle" if remote else "offline", "cycleSource": "formula", "offline": not remote,
                "cycles": self.offline_cycles(now), "sortie": self._entry(raw, now_ms, "Sorties", "Variants"),
                "archonHunt": self._entry(raw, now_ms, "LiteSorties", "Missions", ARCHON_BOSSES),
                "fissures": self._fissures(raw, now_ms), "voidTrader": self._trader(raw, now_ms),
                "news": self._news_translator.extract_official_news(raw), "notices": notices}
