#!/usr/bin/env python3
"""Bundle SolRelay ES modules and offline fallback snapshots into dist/ for file://, localhost, and GitHub Pages."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

EMBED_SOURCES = {
    "junk": ROOT / "market" / "junk.json",
    "baro": ROOT / "market" / "baro.json",
    "bounties": ROOT / "market" / "bounties.json",
    "weeklyBrief": ROOT / "market" / "weekly-brief.json",
    "news": ROOT / "news" / "official-zh.json",
    "manifest": ROOT / "assets" / "manifest.json",
}


def build_embed_data() -> None:
    DIST.mkdir(parents=True, exist_ok=True)
    payload = {}
    for key, path in EMBED_SOURCES.items():
        if path.exists():
            payload[key] = json.loads(path.read_text(encoding="utf-8"))
    out = DIST / "embed-data.js"
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    out.write_text(f"window.__SOLRELAY_EMBED__={raw};\n", encoding="utf-8")
    print(f"Built {out.relative_to(ROOT)} ({out.stat().st_size / 1024:.1f} KB)")


def bundle_app() -> None:
    bun = shutil.which("bun")
    if not bun:
        raise RuntimeError("bun is required to bundle src/main.js into dist/app.bundle.js")
    src = ROOT / "src" / "main.js"
    dst = DIST / "app.bundle.js"
    subprocess.run(
        [bun, "build", str(src), "--target=browser", "--format=iife", f"--outfile={dst}"],
        check=True,
        cwd=ROOT,
    )
    print(f"Bundled {src.relative_to(ROOT)} -> {dst.relative_to(ROOT)} ({dst.stat().st_size / 1024:.1f} KB)")


def main() -> None:
    build_embed_data()
    bundle_app()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[error] {exc}", file=sys.stderr)
        sys.exit(1)
