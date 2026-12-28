"""Application configuration with filesystem and upstream defaults."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class AppConfig:
    root_dir: Path
    cache_dir: Path
    catalog_path: Path
    zh_raw_path: Path
    zh_cache_path: Path
    zh_url: str
    wm_base: str
    wm_asset_base: str
    wf_baro_url: str
    oracle_worldstate_url: str
    ttl_market: int = 5 * 60
    ttl_wfm_items: int = 24 * 60 * 60
    ttl_worldstate: int = 5 * 60
    request_timeout: int = 25
    wfm_timeout: int = 20
    retry_attempts: int = 3
    retry_delay: float = 0.6
    wm_rate_interval: float = 0.35
    request_fast_timeout: float = 2.5
    user_agent: str = "warframe-mastery-tracker/0.1 (personal project)"

    @classmethod
    def from_root(cls, root: str | Path | None = None) -> "AppConfig":
        root_dir = Path(root or Path(__file__).resolve().parent.parent).resolve()
        cache_dir = root_dir / ".cache"
        return cls(
            root_dir=root_dir, cache_dir=cache_dir,
            catalog_path=root_dir / "data" / "market_catalog.json",
            zh_raw_path=root_dir / "data" / "raw" / "zh.json",
            zh_cache_path=cache_dir / "zh.json",
            zh_url="https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/i18n/zh.json",
            wm_base="https://api.warframe.market",
            wm_asset_base="https://warframe.market/static/assets/",
            wf_baro_url="https://api.warframestat.us/pc/voidTrader",
            oracle_worldstate_url="https://oracle.browse.wf/worldState.min.json",
        )
