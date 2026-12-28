"""Official Warframe announcement normalization and Simplified Chinese translation."""

from __future__ import annotations

import json
import re
import urllib.parse
from pathlib import Path

from .baro_helpers import date_iso, date_ms

DEFAULT_TRANSLATIONS_PATH = Path(__file__).resolve().parent.parent / "news" / "translations.json"
DEFAULT_ARTICLES_DIR = Path(__file__).resolve().parent.parent / "news" / "articles"
REPO_SLUG = "LongCoderX/warframe-mastery-tracker"

MONTH_ZH = {
    "january": "1 月", "february": "2 月", "march": "3 月", "april": "4 月",
    "may": "5 月", "june": "6 月", "july": "7 月", "august": "8 月",
    "september": "9 月", "october": "10 月", "november": "11 月", "december": "12 月",
}

TERM_REPLACEMENTS = (
    ("Reinforced Bond", "强固连结"),
    ("Tenacious Bond", "坚韧连结"),
    ("Gift of the Lotus Alerts", "「Lotus 的馈赠」警报"),
    ("Gift of the Lotus Alert", "「Lotus 的馈赠」警报"),
    ("Gift of the Lotus", "「Lotus 的馈赠」"),
    ("Prime Resurgence", "Prime 重生"),
    ("Prime Access", "Prime Access"),
    ("Twitch Drop Campaign", "Twitch 掉宝活动"),
    ("Twitch Drops Campaign", "Twitch 掉宝活动"),
    ("Twitch Drops", "Twitch 掉宝"),
    ("Community Streams", "官方社区直播"),
    ("Known Issues List", "已知问题清单"),
    ("Known Issues", "已知问题"),
    ("Patch Notes", "更新日志"),
    ("Hotfix", "热修"),
    ("Nightwave", "午夜电波"),
    ("Steel Path", "钢铁之路"),
    ("Baro Ki'Teer", "虚空商人 Baro Ki'Teer"),
    ("Workaround", "临时解决方案"),
    ("Fornax", "熔城"),
    ("Perita", "佩里塔"),
    ("Dojo", "道场"),
    ("Alert", "警报"),
    ("Quest", "系列任务"),
)


def clean_announcement_url(raw_url: object) -> str:
    url = str(raw_url or "").strip()
    if not url:
        return ""
    if url.startswith("http://"):
        url = "https://" + url[len("http://"):]
    if not url.startswith("https://"):
        return ""
    if url.count("?") > 1:
        head, _, tail = url.partition("?")
        url = f"{head}?{tail.replace('?', '&')}"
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


def classify_tag(title_zh: str, en_title: str = "", url: str = "") -> str:
    combined = f"{title_zh} {en_title} {url}".lower()
    if any(k in combined for k in ("hotfix", "patch-notes", "patch notes", "热修", "更新日志")):
        return "版本热修"
    if any(k in combined for k in ("psa:", "known issues", "workaround", "官方通告", "已知问题")):
        return "官方通告"
    if any(k in combined for k in ("gift of the lotus", "twitch drop", "alert", "community stream", "prime resurgence", "警报", "掉宝", "直播", "prime 重生")):
        return "活动警报"
    if "prime" in combined:
        return "Prime"
    if "tennogen" in combined:
        return "TennoGen"
    if any(k in combined for k in ("trailer", "soundtrack", "youtube.com", "预告", "原声带", "音频")):
        return "官方影音"
    if any(k in combined for k in ("merch", "store.warframe.com", "dojo", "3d print", "周边", "道场", "打印", "促销")):
        return "官方社区"
    return "官方公告"


def translate_en_title(en_title: str) -> str:
    text = str(en_title or "").strip()
    if not text:
        return ""

    # Pattern 1: "<Name>: Hotfix <ver>" or "Hotfix <ver>"
    m = re.match(r"^(?:(.+?)\s*:\s*)?Hotfix\s+([0-9.]+(?:\s*\+\s*[0-9.]+)?)$", text, re.I)
    if m:
        prefix, ver = (m.group(1) or "").strip(), m.group(2).strip()
        return f"《{prefix}》热修 {ver} 更新日志" if prefix else f"热修 {ver} 更新日志"

    # Pattern 2: "<Name> Patch Notes"
    m = re.match(r"^(.+?)\s+Patch Notes$", text, re.I)
    if m:
        return f"《{m.group(1).strip()}》完整更新日志"

    # Pattern 3: "Devstream #<n>" / "Prime Time #<n>"
    m = re.match(r"^(Devstream|Prime Time)\s*#?(\d+)(.*)$", text, re.I)
    if m:
        kind = "开发者直播" if m.group(1).lower() == "devstream" else "Prime Time 社区直播"
        rest = m.group(3).strip(" :-–—")
        return f"{kind} #{m.group(2)}" + (f"：{rest}" if rest else "")

    # Pattern 4: "Community Streams Return in <Month>"
    m = re.match(r"^Community Streams Return in ([A-Za-z]+)$", text, re.I)
    if m:
        mon = MONTH_ZH.get(m.group(1).lower(), m.group(1))
        return f"官方社区直播将于 {mon} 回归"

    # Pattern 5: "<Name> Twitch Drop(s) Campaign"
    m = re.match(r"^(.+?)\s+Twitch Drops?\s+Campaign$", text, re.I)
    if m:
        return f"《{m.group(1).strip()}》Twitch 掉宝活动"

    # Pattern 6: "Holiday Break Gift of the Lotus Alerts!"
    if re.search(r"Gift of the Lotus Alerts?", text, re.I):
        prefix = "节日假期" if "holiday" in text.lower() else ""
        return f"{prefix}「Lotus 的馈赠」警报开启！"

    # Pattern 7: "Known Issues List"
    if text.lower().startswith("known issues"):
        return "当前版本已知问题清单"

    # Pattern 8: "PSA: ..."
    if text.lower().startswith("psa:"):
        body = text[4:].strip()
        for src, dst in TERM_REPLACEMENTS:
            body = re.sub(re.escape(src), dst, body, flags=re.I)
        return f"官方通告：{body}"

    # Fallback: term-level replacement
    out = text
    for src, dst in TERM_REPLACEMENTS:
        out = re.sub(re.escape(src), dst, out, flags=re.I)
    return out


class NewsTranslator:
    def __init__(
        self,
        translations_path: Path | str | None = None,
        articles_dir: Path | str | None = None,
    ) -> None:
        self._path = Path(translations_path) if translations_path else DEFAULT_TRANSLATIONS_PATH
        self._articles_dir = Path(articles_dir) if articles_dir else DEFAULT_ARTICLES_DIR

    def load_article_md(self, oid: str) -> str:
        safe_id = re.sub(r"[^A-Za-z0-9_-]", "", str(oid or ""))
        if not safe_id:
            return ""
        path = self._articles_dir / f"{safe_id}.md"
        try:
            if path.is_file():
                return path.read_text(encoding="utf-8").strip()
        except Exception:
            pass
        return ""

    def load_overrides(self) -> dict[str, dict]:
        try:
            if self._path.is_file():
                data = json.loads(self._path.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    return data
        except Exception:
            pass
        return {}

    def extract_official_news(self, raw: dict, *, limit: int = 24) -> list[dict]:
        entries = raw.get("Events") if isinstance(raw.get("Events"), list) else []
        overrides = self.load_overrides()
        items: list[dict] = []
        seen_urls: set[str] = set()

        for entry in entries:
            if not isinstance(entry, dict):
                continue
            ts_ms = date_ms(entry.get("Date"))
            if not ts_ms:
                # Skip timeless pinned links ("Visit Forums", "Official Wiki", etc.).
                continue
            messages = entry.get("Messages") if isinstance(entry.get("Messages"), list) else []
            zh_msg = next(
                (str(m.get("Message") or "").strip() for m in messages if isinstance(m, dict) and m.get("LanguageCode") == "zh"),
                "",
            )
            en_msg = next(
                (str(m.get("Message") or "").strip() for m in messages if isinstance(m, dict) and m.get("LanguageCode") == "en"),
                "",
            )
            if zh_msg.startswith("/Lotus/"):
                zh_msg = ""
            if en_msg.startswith("/Lotus/"):
                en_msg = ""
            if not zh_msg and not en_msg:
                continue

            url = clean_announcement_url(entry.get("Prop"))
            if not url or url in seen_urls:
                continue
            seen_urls.add(url)

            raw_id = entry.get("_id")
            oid = str(raw_id.get("$oid") if isinstance(raw_id, dict) else "" or url)
            override = overrides.get(oid) or overrides.get(url) or {}

            if isinstance(override, dict) and override.get("title"):
                title = str(override["title"]).strip()
                source = str(override.get("translationSource") or ("official-zh" if zh_msg else "solrelay-zh"))
            elif zh_msg:
                title = zh_msg
                source = "official-zh"
            else:
                title = translate_en_title(en_msg)
                source = "auto-zh"

            summary = str(override.get("summary") or "").strip() if isinstance(override, dict) else ""
            tag = str(override.get("tag") or "").strip() if isinstance(override, dict) else ""
            if not tag:
                tag = classify_tag(title, en_msg, url)

            published_at = date_iso(entry.get("Date"))
            date_str = published_at[:10] if published_at else ""
            safe_id = re.sub(r"[^A-Za-z0-9_-]", "", oid)
            content_md = self.load_article_md(safe_id)
            article_rel = f"news/articles/{safe_id}.md" if content_md else ""
            github_article_url = (
                f"https://github.com/{REPO_SLUG}/blob/main/{article_rel}" if article_rel else ""
            )

            items.append({
                "id": oid,
                "date": date_str,
                "publishedAt": published_at,
                "tag": tag,
                "title": title,
                "enTitle": en_msg,
                "summary": summary,
                "url": url,
                "translationSource": source,
                "articlePath": article_rel,
                "githubArticleUrl": github_article_url,
                "contentMd": content_md,
                "_ts": ts_ms,
            })

        items.sort(key=lambda item: item["_ts"], reverse=True)
        return [{k: v for k, v in item.items() if k != "_ts"} for item in items[:limit]]
