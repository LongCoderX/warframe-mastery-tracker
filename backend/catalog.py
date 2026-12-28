"""Read-only catalog and localized-name repository."""

from __future__ import annotations

import json
import os
import re
import threading
from pathlib import Path
from typing import Callable

from .config import AppConfig
from .http_client import HttpJsonClient


class CatalogRepository:
    def __init__(self, config: AppConfig, *, http_client: HttpJsonClient | None = None,
                 logger: Callable[[str], None] | None = None) -> None:
        self._config, self._http = config, http_client
        self._logger = logger or (lambda _message: None)
        self._lock = threading.Lock()
        self._catalog: list[dict] | None = None
        self._zh: dict | None = None
        self._zh_by_ref: dict[str, str] | None = None

    @staticmethod
    def norm_ref(value: object) -> str:
        return str(value or "").strip().replace("/Lotus/StoreItems", "/Lotus")

    @staticmethod
    def norm_item_name(value: object) -> str:
        name = re.sub(r"\s*\((Intact|Exceptional|Flawless|Radiant)\)\s*$", "",
                      str(value or "").strip(), flags=re.IGNORECASE)
        return name.strip().lower()

    def _read_json(self, path: str) -> object:
        with Path(path).open(encoding="utf-8") as handle:
            return json.load(handle)

    def load_catalog(self) -> list[dict]:
        if self._catalog is None:
            with self._lock:
                if self._catalog is None:
                    try:
                        payload = self._read_json(self._config.catalog_path)
                        self._catalog = payload.get("items") if isinstance(payload, dict) else []
                    except Exception as exc:
                        self._logger(f"无法读取 {self._config.catalog_path}: {exc}")
                        self._catalog = []
        return self._catalog or []

    def _download_zh(self) -> dict:
        if self._http is None:
            return {}
        try:
            self._logger("下载 WFCD 中文名缓存 zh.json ...")
            payload = self._http.get_json(self._config.zh_url, timeout=90)
            data = payload if isinstance(payload, dict) else {}
            path = Path(self._config.zh_cache_path)
            path.parent.mkdir(parents=True, exist_ok=True)
            temporary = path.with_suffix(path.suffix + ".part")
            with temporary.open("w", encoding="utf-8") as handle:
                json.dump(data, handle, ensure_ascii=False, separators=(",", ":"))
            os.replace(temporary, path)
            return data
        except Exception as exc:
            self._logger(f"中文名缓存不可用: {exc}")
            return {}

    def load_zh(self) -> dict:
        if self._zh is None:
            with self._lock:
                if self._zh is None:
                    data: dict = {}
                    for path in (self._config.zh_raw_path, self._config.zh_cache_path):
                        try:
                            candidate = self._read_json(path)
                            if isinstance(candidate, dict) and candidate:
                                data = candidate
                                break
                        except Exception:
                            continue
                    self._zh = data or self._download_zh()
        return self._zh or {}

    def catalog_zh_by_ref(self) -> dict[str, str]:
        if self._zh_by_ref is None:
            self._zh_by_ref = {ref: item["zh"] for item in self.load_catalog()
                               if (ref := self.norm_ref(item.get("gameRef")).lower()) and item.get("zh")}
        return self._zh_by_ref

    @staticmethod
    def _zh_entry(zh_raw: dict, key: object) -> str:
        entry = zh_raw.get(key)
        return entry["name"] if isinstance(entry, dict) and entry.get("name") else ""

    def zh_name(self, uid: str, en_name: str, wfm_item: dict | None = None) -> str:
        if wfm_item:
            wfm_zh = ((wfm_item.get("i18n") or {}).get("zh-hans") or {}).get("name")
            if wfm_zh and wfm_zh.strip():
                return wfm_zh.strip()
        zh_raw = self.load_zh()
        for key in (uid, self.norm_ref(uid)):
            if hit := self._zh_entry(zh_raw, key):
                return hit
        if wfm_item:
            wref = self.norm_ref(wfm_item.get("gameRef"))
            for key in (wfm_item.get("gameRef"), wref):
                if hit := self._zh_entry(zh_raw, key):
                    return hit
            for name in (self.catalog_zh_by_ref().get(wref.lower()), self.wfm_item_name(wfm_item)):
                if name:
                    return name
        return en_name

    @staticmethod
    def wfm_item_name(item: dict | None) -> str:
        return ((((item or {}).get("i18n") or {}).get("en") or {}).get("name") or "")

    def wfm_item_icon(self, item: dict | None) -> str:
        icon = ((((item or {}).get("i18n") or {}).get("en") or {}).get("icon") or "")
        return self._config.wm_asset_base + icon if icon else ""
