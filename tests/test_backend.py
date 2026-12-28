from __future__ import annotations

import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from backend.cache import DiskCacheStore
from backend.config import AppConfig
from backend.http_handler import is_forbidden_path
from backend.market_service import JunkMarketService
from backend.worldstate_service import WorldStateService


class FakeClock:
    def __init__(self, now: float = 1_000.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


class DiskCacheStoreTests(unittest.TestCase):
    def test_fresh_read_and_atomic_write(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            clock = FakeClock()
            cache = DiskCacheStore(directory, clock=clock)
            timestamp = cache.store("market/key", {"value": 7})
            self.assertEqual(timestamp, 1000.0)
            self.assertEqual(cache.load("market/key")["data"], {"value": 7})
            self.assertEqual(list(Path(directory).glob("*.part")), [])

            loader = Mock(return_value={"value": 8})
            data, _, stale = cache.get_or_fetch("market/key", 300, loader)
            self.assertEqual(data, {"value": 7})
            self.assertFalse(stale)
            loader.assert_not_called()

    def test_expired_cache_falls_back_when_upstream_fails(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            clock = FakeClock()
            cache = DiskCacheStore(directory, clock=clock)
            cache.store("market/key", {"value": 7})
            clock.now += 301
            data, timestamp, stale = cache.get_or_fetch(
                "market/key",
                300,
                Mock(side_effect=OSError("offline")),
            )
            self.assertEqual(data, {"value": 7})
            self.assertEqual(timestamp, 1000.0)
            self.assertTrue(stale)


class JunkMarketServiceTests(unittest.TestCase):
    def test_preserves_legacy_response_contract(self) -> None:
        config = AppConfig.from_root()
        catalog = []
        rows = []
        tier_prices = [
            ("gold", "金垃圾", 100, list(range(8, 18))),
            ("gold-", "假金", 65, [10, 11]),
            ("silver", "银垃圾", 45, [4, 5]),
            ("silver-", "假银", 25, [3]),
            ("bronze", "铜垃圾", 15, [1]),
        ]
        for tier, _name, ducats, prices in tier_prices:
            for index, price in enumerate(prices):
                identifier = f"{tier}-{index}"
                catalog.append({
                    "id": identifier,
                    "slug": identifier,
                    "en": identifier,
                    "zh": f"物品{index}",
                    "gameRef": f"/Lotus/{identifier}",
                    "ducats": ducats,
                    "tier": tier,
                    "rootZh": "根",
                })
                rows.append({
                    "item": identifier,
                    "datetime": "2026-12-27T00:00:00Z",
                    "wa_price": price,
                    "median": price + 0.5,
                    "volume": 2,
                })
        catalog_repo = Mock()
        catalog_repo.load_catalog.return_value = catalog
        cache = Mock()
        cache.get_or_fetch.side_effect = lambda key, ttl, loader, force=False: (loader(), 1234.0, False)
        wfm_client = Mock()
        wfm_client.get_json.return_value = {"payload": {"previous_hour": rows}}
        service = JunkMarketService(catalog_repo, cache, wfm_client, config)

        result = service.get_data()

        self.assertEqual(
            set(result),
            {"fetchedAt", "statsAt", "stale", "suggestedRate", "tiers", "items"},
        )
        self.assertEqual(result["statsAt"], "2026-12-27T00:00:00Z")
        self.assertEqual(result["suggestedRate"], 10.0)
        gold = result["tiers"][0]
        self.assertEqual(gold["refPrice"], 10.0)
        self.assertEqual(gold["lowPrice"], 8.0)
        self.assertEqual(gold["priced"], 10)
        self.assertEqual(result["items"][0]["wa"], 8.0)
        self.assertEqual(result["items"][0]["median"], 8.5)


class WorldStateServiceTests(unittest.TestCase):
    def _service(self, now: float) -> WorldStateService:
        config = AppConfig.from_root()
        cache = Mock()
        cache.get_or_fetch.side_effect = OSError("offline")
        return WorldStateService(
            Mock(),
            cache,
            Mock(),
            Mock(),
            config,
            clock=lambda: now,
        )

    def test_offline_cycles_are_deterministic(self) -> None:
        now = dt.datetime(2026, 12, 27, 9, 7, 17, tzinfo=dt.timezone.utc).timestamp()
        result = self._service(now).get_data()

        self.assertTrue(result["offline"])
        self.assertEqual(result["source"], "offline")
        self.assertEqual(result["cycles"]["cetus"]["state"], "night")
        self.assertEqual(result["cycles"]["cetus"]["expiresAt"], "2026-12-27T09:30:38Z")
        self.assertEqual(result["cycles"]["cambion"]["state"], "vome")
        self.assertEqual(result["cycles"]["vallis"]["state"], "warm")
        self.assertEqual(result["cycles"]["vallis"]["expiresAt"], "2026-12-27T09:13:48Z")
        self.assertEqual(result["cycles"]["duviri"]["state"], "joy")
        self.assertEqual(result["cycles"]["duviri"]["expiresAt"], "2026-12-27T10:00:00Z")
        self.assertEqual(result["fissures"]["count"], 0)
        self.assertIsNone(result["sortie"])
        self.assertIsNone(result["voidTrader"])
        self.assertTrue(result["notices"])

    def test_remote_summary_is_merged_with_cycle_formulas(self) -> None:
        now = dt.datetime(2026, 12, 27, 9, 7, 17, tzinfo=dt.timezone.utc).timestamp()
        now_ms = int(now * 1000)
        remote = {
            "Sorties": [{
                "Activation": {"$date": {"$numberLong": str(now_ms - 1000)}},
                "Expiry": {"$date": {"$numberLong": str(now_ms + 1000)}},
                "Boss": "SORTIE_BOSS_KRIL",
                "Variants": [{"missionType": "MT_DEFENSE", "modifierType": "HAZARD", "node": "SolNode1"}],
            }],
            "LiteSorties": [],
            "ActiveMissions": [{
                "Activation": {"$date": {"$numberLong": str(now_ms - 1000)}},
                "Expiry": {"$date": {"$numberLong": str(now_ms + 1000)}},
                "MissionType": "MT_SURVIVAL",
                "Node": "SolNode2",
            }],
            "VoidTraders": [],
        }
        config = AppConfig.from_root()
        cache = Mock()
        cache.get_or_fetch.return_value = (remote, now, False)
        service = WorldStateService(Mock(), cache, Mock(), Mock(), config, clock=lambda: now)

        result = service.get_data()

        self.assertFalse(result["offline"])
        self.assertEqual(result["sortie"]["missions"][0]["mission"], "防御")
        self.assertEqual(result["fissures"]["count"], 1)
        self.assertEqual(result["cycles"]["cetus"]["state"], "night")

    def test_official_chinese_news_extraction_and_sanitization(self) -> None:
        from backend.news_translator import NewsTranslator, translate_en_title

        self.assertEqual(translate_en_title("Tau: Hotfix 45.0.5"), "《Tau》热修 45.0.5 更新日志")
        self.assertEqual(translate_en_title("Holiday Break Gift of the Lotus Alerts!"), "节日假期「Lotus 的馈赠」警报开启！")
        self.assertIn("强固连结", translate_en_title("PSA: Performance Issues with Reinforced Bond & Tenacious Bond"))
        self.assertIn("坚韧连结", translate_en_title("PSA: Performance Issues with Reinforced Bond & Tenacious Bond"))

        now = dt.datetime(2026, 12, 28, 0, 0, 0, tzinfo=dt.timezone.utc).timestamp()
        remote = {
            "Events": [
                {
                    "_id": {"$oid": "skip-lotus"},
                    "Date": {"$date": {"$numberLong": "1796960220000"}},
                    "Messages": [{"LanguageCode": "zh", "Message": "/Lotus/Language/JoinDiscord"}],
                    "Prop": "https://discord.com/invite/playwarframe",
                },
                {
                    "_id": {"$oid": "en-only-hotfix"},
                    "Date": {"$date": {"$numberLong": "1797525060000"}},
                    "Messages": [{"LanguageCode": "en", "Message": "Tau: Hotfix 45.0.9"}],
                    "Prop": "https://www.warframe.com/en/patch-notes/pc/45-0-9",
                },
                {
                    "_id": {"$oid": "news-old"},
                    "Date": {"$date": {"$numberLong": "1796960220000"}},
                    "Messages": [{"LanguageCode": "zh", "Message": "立即观看 – 《Warframe：Tau 赞誉预告片》"}],
                    "Prop": "https://www.youtube.com/watch?v=wqIZvGwcezw?utm_medium=in-game&utm_source=in-game",
                },
                {
                    "_id": {"$oid": "news-new"},
                    "Date": {"$date": {"$numberLong": "1797940800000"}},
                    "Messages": [
                        {"LanguageCode": "en", "Message": "Prime Resurgence New Year"},
                        {"LanguageCode": "zh", "Message": "Prime 重生新年活动即将上线"},
                    ],
                    "Prop": "http://www.warframe.com/en/news/prime-resurgence?utm_campaign=test",
                },
            ],
        }
        config = AppConfig.from_root()
        cache = Mock()
        cache.get_or_fetch.return_value = (remote, now, False)
        translator = NewsTranslator(translations_path=Path("/nonexistent/translations.json"))
        service = WorldStateService(Mock(), cache, Mock(), Mock(), config, clock=lambda: now, news_translator=translator)

        result = service.get_data()
        news = result["news"]
        self.assertEqual(len(news), 3)
        self.assertEqual(news[0]["title"], "Prime 重生新年活动即将上线")
        self.assertEqual(news[0]["url"], "https://www.warframe.com/en/news/prime-resurgence")
        self.assertEqual(news[0]["tag"], "活动警报")
        self.assertEqual(news[0]["translationSource"], "official-zh")
        self.assertEqual(news[1]["title"], "《Tau》热修 45.0.9 更新日志")
        self.assertEqual(news[1]["tag"], "版本热修")
        self.assertEqual(news[1]["translationSource"], "auto-zh")
        self.assertEqual(news[2]["url"], "https://www.youtube.com/watch?v=wqIZvGwcezw")
        self.assertEqual(news[2]["tag"], "官方影音")


class HttpHandlerSecurityTests(unittest.TestCase):
    def test_hidden_sensitive_paths_are_blocked(self) -> None:
        blocked = [
            "/.git/config",
            "/%2egit/HEAD",
            "/.cache/wfm_items_v2.json",
            "/assets/../.git/config",
            "/.env",
            "/../../etc/passwd",
            "/%2e%2e/%2e%2e/etc/passwd",
            "/backend/config.py",
            "/team/roster.json",
            "/team/dispatch.sh",
            "/server.py",
            "/scripts/build_data.py",
            "/docs/ARCHITECTURE.md",
            "/ORCHESTRATION.md",
        ]
        allowed = [
            "/",
            "/index.html",
            "/data.js",
            "/market/junk.json",
            "/news/official-zh.json",
            "/assets/generated/hero-cetus-dawn.webp",
            "/src/styles.css",
            "/dist/app.bundle.js",
            "/api/market/health",
            "/api/bounties",
        ]
        for path in blocked:
            self.assertTrue(is_forbidden_path(path), path)
        for path in allowed:
            self.assertFalse(is_forbidden_path(path), path)


class ServerFacadeCompatibilityTests(unittest.TestCase):
    def test_snapshot_script_facades_exist(self) -> None:
        import server

        self.assertTrue(callable(server.get_junk_data))
        self.assertTrue(callable(server.get_baro_data))


class ImageCacheServiceTests(unittest.TestCase):
    def test_safe_name_and_local_cache_hit(self) -> None:
        from backend.image_cache_service import ImageCacheService, is_safe_image_name

        self.assertTrue(is_safe_image_name("Ash.png"))
        self.assertFalse(is_safe_image_name("../etc/passwd"))
        self.assertFalse(is_safe_image_name("evil.svg"))
        with tempfile.TemporaryDirectory() as tmp:
            feat = Path(tmp) / "featured"
            cache = Path(tmp) / "cache"
            feat.mkdir()
            sample = b"\x89PNG\r\n\x1a\n" + b"0" * 200
            (feat / "Ash.png").write_bytes(sample)
            svc = ImageCacheService(featured_dir=feat, cache_dir=cache, bases=())
            res = svc.get_image("Ash.png")
            self.assertIsNotNone(res)
            self.assertEqual(res[0], sample)
            self.assertEqual(res[1], "image/png")
            self.assertIsNone(svc.get_image("../Ash.png"))


class BountiesServiceTests(unittest.TestCase):
    def test_translate_and_normalize_plains(self) -> None:
        from backend.bounties_service import BountiesService, translate_reward

        self.assertEqual(translate_reward("Aya", {}), "阿耶精华")
        self.assertEqual(translate_reward("Axi A25 Relic", {}), "后纪 A25 遗物")
        self.assertEqual(translate_reward("Gara Chassis Blueprint", {}), "Gara 机体蓝图")
        self.assertEqual(translate_reward("2X Familial Debt-Bond", {}), "2× 家族债券")

        config = AppConfig.from_root()
        catalog_repo = Mock()
        catalog_repo.load_catalog.return_value = []
        cache = Mock()
        cache.get_or_fetch.side_effect = lambda key, ttl, loader, force=False: (loader(), 1000.0, False)
        http = Mock()
        http.get_json.return_value = [{
            "syndicateKey": "Ostrons",
            "expiry": "2026-12-27T14:30:00Z",
            "jobs": [{
                "type": "Sabotage Bounty",
                "enemyLevels": [5, 15],
                "standingStages": [390, 390],
                "rewardPool": ["Aya", "Aya", "50 Endo"],
            }],
        }]
        svc = BountiesService(catalog_repo, cache, http, config)
        res = svc.get_data()
        self.assertEqual(res["totalJobs"], 1)
        self.assertEqual(len(res["plains"]), 3)
        job = res["plains"][0]["jobs"][0]
        self.assertEqual(job["titleZh"], "破坏赏金")
        self.assertEqual([r["zh"] for r in job["rewards"]], ["阿耶精华", "50 内融核心"])


if __name__ == "__main__":
    unittest.main()
