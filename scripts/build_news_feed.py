#!/usr/bin/env python3
"""Fetch official Warframe announcements, translate EN-only posts to zh-Hans, and publish open GitHub feeds.

Outputs:
  news/official-zh.json  — Open structured JSON feed on GitHub & GitHub Pages
  news/README.md         — Human-readable Chinese announcement archive on GitHub
  market/news.json       — Mirror snapshot consumed by frontend & offline embed bundle
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.container import ServiceContainer  # noqa: E402

REPO_SLUG = "LongCoderX/warframe-mastery-tracker"
RAW_URL = f"https://raw.githubusercontent.com/{REPO_SLUG}/main/news/official-zh.json"
PAGES_URL = "https://longcoderx.github.io/warframe-mastery-tracker/news/official-zh.json"
SOURCE_LABEL = {
    "official-zh": "官方中文",
    "solrelay-zh": "站内中译",
    "auto-zh": "自动中译",
}


def write_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".part")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def render_markdown(payload: dict) -> str:
    items = payload.get("items") or []
    lines = [
        "# Warframe 官方公告中文开源归档（国际服简体中文）",
        "",
        "本目录自动同步 Digital Extremes 发布的 Warframe 官方公告（含官方未提供中文的热修日志、Lotus 的馈赠警报、Twitch 掉宝与官方通告），统一整理为国际服简体中文并公开发布。",
        "",
        "## 开放数据接口",
        "",
        f"- **GitHub Raw JSON**：`{RAW_URL}`",
        f"- **GitHub Pages JSON**：`{PAGES_URL}`",
        f"- **最近同步时间（UTC）**：`{payload.get('fetchedAt', '')}`",
        f"- **收录条数**：{len(items)} 条",
        "- **人工校对译文入口**：[`news/translations.json`](./translations.json)（欢迎提交 PR 补充或润色中文译文与摘要）",
        "- **版权说明**：原始公告内容与链接版权归 Digital Extremes 所有；中文整理与结构化索引按 CC-BY-4.0 开放共享。",
        "",
        "## 最新官方中文公告列表",
        "",
        "| 日期 | 分类 | 中文标题与摘要 | 原文标题 | 译文来源 |",
        "| :--- | :--- | :--- | :--- | :--- |",
    ]
    for it in items:
        date = it.get("date") or "—"
        tag = it.get("tag") or "官方公告"
        title = str(it.get("title") or "").replace("|", "\\|")
        summary = str(it.get("summary") or "").replace("|", "\\|")
        en_title = str(it.get("enTitle") or "—").replace("|", "\\|")
        url = it.get("url") or ""
        src = SOURCE_LABEL.get(it.get("translationSource"), "中译")
        cell = f"**{title}**"
        links = []
        if it.get("articlePath"):
            links.append(f"[中文全文](./articles/{it['id']}.md)")
        if url:
            links.append(f"[官方原文]({url})")
        if links:
            cell += " · " + " / ".join(links)
        if summary:
            cell += f"<br>{summary}"
        lines.append(f"| {date} | `{tag}` | {cell} | {en_title} | {src} |")
    lines.append("")
    return "\n".join(lines)


def ensure_article_files(items: list[dict]) -> None:
    articles_dir = ROOT / "news" / "articles"
    articles_dir.mkdir(parents=True, exist_ok=True)
    for item in items:
        oid = item.get("id") or ""
        if not oid or item.get("contentMd"):
            continue
        path = articles_dir / f"{oid}.md"
        if not path.is_file():
            en_line = f"- **原文标题**：{item['enTitle']}\n" if item.get("enTitle") else ""
            summary = item.get("summary") or "本条公告由自动化任务从 Warframe 官方世界状态同步生成，欢迎在 GitHub 提交 PR 补充完整中文全文。"
            stub = (
                f"## {item['title']}\n\n"
                f"> 发布日期：{item.get('date') or '—'} · 分类：{item.get('tag') or '官方公告'}\n\n"
                f"{summary}\n\n"
                f"### 原文信息\n\n"
                f"{en_line}"
                f"- **官方链接**：[{item['url']}]({item['url']})\n"
            )
            write_atomic(path, stub)
            item["contentMd"] = stub.strip()
            item["articlePath"] = f"news/articles/{oid}.md"
            item["githubArticleUrl"] = f"https://github.com/{REPO_SLUG}/blob/main/news/articles/{oid}.md"


def build_feed(*, force: bool = True) -> dict:
    container = ServiceContainer()
    ws = container.worldstate_service.get_data(force=force)
    items = ws.get("news") or []
    if not items:
        raise RuntimeError("未获取到任何官方公告数据")
    ensure_article_files(items)

    payload = {
        "schemaVersion": 1,
        "repo": f"https://github.com/{REPO_SLUG}",
        "rawUrl": RAW_URL,
        "pagesUrl": PAGES_URL,
        "license": "CC-BY-4.0 (original announcements copyright Digital Extremes)",
        "fetchedAt": ws["fetchedAt"],
        "source": "warframe-official-zh-open",
        "count": len(items),
        "items": items,
    }
    json_text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    write_atomic(ROOT / "news" / "official-zh.json", json_text)
    write_atomic(ROOT / "market" / "news.json", json_text)
    write_atomic(ROOT / "news" / "README.md", render_markdown(payload))
    return payload


def main() -> None:
    payload = build_feed(force=True)
    print(f"Published {payload['count']} official Chinese announcements -> news/official-zh.json, news/README.md, market/news.json")
    for item in payload["items"][:8]:
        print(f"  [{item['date']}] ({item['tag']}/{item['translationSource']}) {item['title']}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[error] {exc}", file=sys.stderr)
        sys.exit(1)
