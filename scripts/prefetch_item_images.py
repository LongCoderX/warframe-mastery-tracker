#!/usr/bin/env python3
"""Pre-fetch Warframe item icons into local disk cache (.cache/img) and featured icons into assets/items."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_JS = ROOT / "data.js"
MANIFEST = ROOT / "assets" / "manifest.json"
FEATURED_DIR = ROOT / "assets" / "items"
CACHE_IMG_DIR = ROOT / ".cache" / "img"

SAFE_IMG_RE = re.compile(r"^[A-Za-z0-9._-]{1,140}\.(?:png|webp|jpg|jpeg)$", re.I)
UA = {"User-Agent": "SolRelay-Prefetch/1.0"}
DEFAULT_BASES = [
    "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/img/",
    "https://cdn.warframestat.us/img/",
    "https://cdn.jsdelivr.net/gh/WFCD/warframe-items@master/data/img/",
]


def load_bases() -> list[str]:
    try:
        m = json.loads(MANIFEST.read_text(encoding="utf-8"))
        cdn = m.get("cdn") or {}
        bases = [
            cdn.get("wfcdImgBase"),
            cdn.get("wfcdImgFallbackBase"),
            cdn.get("jsdelivrImgBase"),
        ]
        return [b for b in bases if isinstance(b, str) and b.startswith("https://")] or DEFAULT_BASES
    except Exception:
        return DEFAULT_BASES


def load_featured_imgs() -> list[str]:
    try:
        m = json.loads(MANIFEST.read_text(encoding="utf-8"))
        return sorted({
            str(it.get("img") or "").strip()
            for it in (m.get("featuredItems") or [])
            if SAFE_IMG_RE.match(str(it.get("img") or "").strip())
        })
    except Exception:
        return []


def load_all_imgs() -> list[str]:
    text = DATA_JS.read_text(encoding="utf-8")
    obj = json.loads(text[text.index("{") : text.rindex("}") + 1])
    return sorted({
        str(it.get("img") or "").strip()
        for it in (obj.get("items") or [])
        if SAFE_IMG_RE.match(str(it.get("img") or "").strip())
    })


def fetch_one(name: str, dest: Path, bases: list[str], timeout: float = 12.0) -> tuple[str, str]:
    target = dest / name
    if target.exists() and target.stat().st_size > 200:
        return name, "cached"
    quoted = urllib.parse.quote(name, safe="")
    for base in bases:
        url = base.rstrip("/") + "/" + quoted
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read(4 * 1024 * 1024 + 1)
                if len(data) < 200 or len(data) > 4 * 1024 * 1024:
                    continue
                tmp = target.with_suffix(target.suffix + ".part")
                tmp.write_bytes(data)
                os.replace(tmp, target)
                return name, "fetched"
        except Exception:
            continue
    return name, "failed"


def run_batch(names: list[str], dest: Path, bases: list[str], workers: int) -> dict[str, int]:
    dest.mkdir(parents=True, exist_ok=True)
    counts = {"cached": 0, "fetched": 0, "failed": 0}
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futs = [pool.submit(fetch_one, name, dest, bases) for name in names]
        for fut in concurrent.futures.as_completed(futs):
            _, status = fut.result()
            counts[status] += 1
    return counts


def update_manifest_local_items() -> list[str]:
    local_files = sorted(
        p.name for p in FEATURED_DIR.glob("*") if p.is_file() and SAFE_IMG_RE.match(p.name)
    )
    if MANIFEST.exists():
        m = json.loads(MANIFEST.read_text(encoding="utf-8"))
        m["localCachedItems"] = local_files
        MANIFEST.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return local_files


def main() -> None:
    parser = argparse.ArgumentParser(description="Pre-fetch Warframe item icons locally")
    parser.add_argument("--featured-only", action="store_true", help="仅预缓存精选图标到 assets/items/")
    parser.add_argument("--workers", type=int, default=12)
    args = parser.parse_args()

    bases = load_bases()
    featured = load_featured_imgs()
    f_counts = run_batch(featured, FEATURED_DIR, bases, min(args.workers, 8))
    local_items = update_manifest_local_items()
    print(f"[featured] assets/items/: {f_counts} (total={len(local_items)})")

    if not args.featured_only:
        all_imgs = load_all_imgs()
        # Copy already-fetched featured icons into .cache/img to avoid duplicate downloads.
        CACHE_IMG_DIR.mkdir(parents=True, exist_ok=True)
        for name in local_items:
            src, dst = FEATURED_DIR / name, CACHE_IMG_DIR / name
            if src.exists() and not dst.exists():
                dst.write_bytes(src.read_bytes())
        a_counts = run_batch(all_imgs, CACHE_IMG_DIR, bases, args.workers)
        print(f"[all] .cache/img/: {a_counts} (target={len(all_imgs)})")


if __name__ == "__main__":
    main()
