#!/usr/bin/env python3
"""Fetch fresh market data and write static snapshots for GitHub Pages.

Outputs:
  market/junk.json
  market/baro.json

Used by .github/workflows/update-market.yml (schedule every 5 minutes). Local
server users do not need this file: server.py builds the same JSON on demand.
"""
import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import server  # noqa: E402

OUT_DIR = os.path.join(ROOT, "market")


def write_json(name, data):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name)
    tmp = path + ".part"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)
    print(f"写出 {path}: {os.path.getsize(path) / 1024:.0f} KB")


def main():
    ok = True
    for kind, fn in (("junk", server.get_junk_data), ("baro", server.get_baro_data)):
        try:
            t0 = time.time()
            data = fn(force=True)
            if kind == "junk" and not data.get("items"):
                raise RuntimeError("垃圾行情为空")
            write_json(kind + ".json", data)
            print(f"  {kind}: {time.time() - t0:.1f}s, fetchedAt={data.get('fetchedAt')}")
        except Exception as e:
            ok = False
            print(f"[error] {kind}: {e}", file=sys.stderr)
    if not ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
