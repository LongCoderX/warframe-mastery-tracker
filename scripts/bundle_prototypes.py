#!/usr/bin/env python3
"""Bundle SolRelay prototype ES modules & offline fallback data so pages work on file://, local server, and GitHub Pages."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROTOS = ROOT / "prototypes"

EMBED_SOURCES = {
    "junk": ROOT / "market" / "junk.json",
    "baro": ROOT / "market" / "baro.json",
    "bounties": ROOT / "market" / "bounties.json",
    "manifest": ROOT / "assets" / "manifest.json",
    "models3d": ROOT / "assets" / "3d" / "catalog.json",
    "showcaseMeta": ROOT / "assets" / "showcase-meta.json",
}

ENTRYPOINTS = [
    (PROTOS / "showcase.js", PROTOS / "showcase.bundle.js"),
    (PROTOS / "01-editorial-portal" / "main.js", PROTOS / "01-editorial-portal" / "bundle.js"),
    (PROTOS / "02-wiki-encyclopedia" / "main.js", PROTOS / "02-wiki-encyclopedia" / "bundle.js"),
    (PROTOS / "03-tactical-bento" / "main.js", PROTOS / "03-tactical-bento" / "bundle.js"),
    (PROTOS / "04-orokin-sunlit-guild" / "main.js", PROTOS / "04-orokin-sunlit-guild" / "bundle.js"),
    (PROTOS / "05-community-cards" / "main.js", PROTOS / "05-community-cards" / "bundle.js"),
]


def build_embed_data() -> None:
    payload = {}
    for key, path in EMBED_SOURCES.items():
        if path.exists():
            payload[key] = json.loads(path.read_text(encoding="utf-8"))
    out = PROTOS / "embed-data.js"
    # Escape </script> sequences safely inside JS string literals.
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    out.write_text(f"window.__SOLRELAY_EMBED__={raw};\n", encoding="utf-8")
    print(f"Built {out.relative_to(ROOT)} ({out.stat().st_size / 1024:.1f} KB)")


def bundle_entries() -> None:
    bun = shutil.which("bun")
    if not bun:
        raise RuntimeError("bun is required to bundle ES modules for file:// support")
    for src, dst in ENTRYPOINTS:
        cmd = [bun, "build", str(src), "--target=browser", "--format=iife", f"--outfile={dst}"]
        subprocess.run(cmd, check=True, cwd=ROOT)
        print(f"Bundled {src.relative_to(ROOT)} -> {dst.relative_to(ROOT)} ({dst.stat().st_size / 1024:.1f} KB)")


def main() -> None:
    build_embed_data()
    bundle_entries()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[error] {exc}", file=sys.stderr)
        sys.exit(1)
