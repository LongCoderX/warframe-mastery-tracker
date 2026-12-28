from __future__ import annotations; import json, os, socket, subprocess, sys, threading, time, urllib.request; from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path: sys.path.insert(0, str(ROOT))
CACHE = ROOT / ".cache" / "oracle_worldstate_v1.json"
EXTS = (".py", ".js", ".html", ".css")
AREAS = ("src", "backend", "scripts", "tests", "server.py", "index.html")
ARTS = ("data.js", "dist/app.bundle.js", "dist/embed-data.js", "src/styles.css")
def get_json(url, timeout=30):
    response = urllib.request.urlopen(url, timeout=timeout)
    try:
        raw = response.read()
        return json.loads(raw.decode("utf-8") if isinstance(raw, bytes) else raw)
    finally:
        response.close()
def free_port():
    sock = socket.socket(); sock.bind(("127.0.0.1", 0)); port = sock.getsockname()[1]; sock.close()
    return port
def start_server(extra_env=None):
    port = free_port(); env = dict(os.environ); env.update(extra_env or {})
    process = subprocess.Popen([sys.executable, "server.py", "--port", str(port), "--no-warm"], cwd=str(ROOT), env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return process, port
def stop_server(process):
    try: process.terminate()
    except Exception: pass
    try: process.wait(timeout=5)
    except Exception:
        try: process.kill()
        except Exception: pass
def wait_health(base, deadline=15.0):
    started = time.time(); last = None
    while time.time() - started < deadline:
        try:
            data = get_json(base + "/api/market/health", 3)
            if isinstance(data, dict) and data.get("ok") is True: return round((time.time() - started) * 1000, 1)
        except Exception as exc: last = exc
        time.sleep(0.05)
    raise RuntimeError(f"server did not become healthy: {last}")
def hole_server(hold=5.0):
    sock = socket.socket(); sock.bind(("127.0.0.1", 0)); sock.listen(8); port = sock.getsockname()[1]
    def loop():
        while True:
            try: conn, _ = sock.accept()
            except Exception: return
            try: time.sleep(hold)
            except Exception: pass
            try: conn.close()
            except Exception: pass
    threading.Thread(target=loop, daemon=True).start()
    return sock, port
def area_lines(area):
    target = ROOT / area
    if target.is_file(): files = [target]
    else:
        files = []
        for dirpath, dirs, names in os.walk(str(target)):
            dirs[:] = [d for d in dirs if d not in ("node_modules", "__pycache__", "dist")]
            files += [Path(dirpath) / name for name in names if name.endswith(EXTS)]
    return sum(path.read_bytes().count(b"\n") for path in files)
def run_timed(args):
    started = time.time()
    result = subprocess.run(args, cwd=str(ROOT), check=False, capture_output=True)
    return round((time.time() - started) * 1000, 1), result
def main():
    original_cache = CACHE.read_bytes() if CACHE.exists() else None
    original_data = (ROOT / "data.js").read_bytes(); hole = None; server = None
    try:
        hole, hole_port = hole_server(); env = {"https_proxy": f"http://127.0.0.1:{hole_port}"}
        cached = json.loads(original_cache.decode("utf-8")) if original_cache else {"fetchedAt": 0, "data": {}}
        cached["fetchedAt"] = time.time() - 3600
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(cached, ensure_ascii=False), encoding="utf-8")
        server, port = start_server(env); base = f"http://127.0.0.1:{port}"
        cold_ms = wait_health(base); started = time.time()
        worldstate = get_json(base + "/api/worldstate", 60)
        worldstate_ms = round((time.time() - started) * 1000, 1)
        if not (isinstance(worldstate, dict) and "cycles" in worldstate and "source" in worldstate):
            raise RuntimeError("worldstate response contract invalid")
        endpoints = [("market_junk", "/api/market/junk"), ("market_baro", "/api/market/baro"), ("bounties", "/api/bounties"), ("market_health", "/api/market/health")]
        validators = {
            "market_junk": lambda d: len(d.get("items") or []) > 0 and len(d.get("tiers") or []) == 5,
            "market_baro": lambda d: isinstance(d, dict) and "inventory" in d,
            "bounties": lambda d: len(d.get("plains") or []) == 3,
            "market_health": lambda d: d.get("ok") is True,
        }
        metrics = {}
        for name, route in endpoints:
            get_json(base + route, 15); samples = []; payload = None
            for _ in range(5):
                started = time.time(); payload = get_json(base + route, 15); samples.append((time.time() - started) * 1000)
            samples.sort()
            if not validators[name](payload): raise RuntimeError(f"{name} response contract invalid")
            metrics[name + "_ms"] = round(samples[2], 2)
        stop_server(server); server = None
        build_ms, build_result = run_timed([sys.executable, "scripts/build_data.py", "--offline"])
        if build_result.returncode != 0: raise RuntimeError("build_data --offline failed: " + str(build_result.stderr)[:300])
        subprocess.run(["git", "checkout", "--", "data.js"], cwd=str(ROOT), check=True, capture_output=True)
        if (ROOT / "data.js").read_bytes() != original_data: raise RuntimeError("data.js was not restored")
        lines = {area: area_lines(area) for area in AREAS}; lines["total"] = sum(lines.values())
        artifacts = {}
        for name in ARTS:
            raw = (ROOT / name).read_bytes(); artifacts[name] = {"bytes": len(raw), "lines": raw.count(b"\n")}
        report = {"worldstate_stale_ms": worldstate_ms, "server_cold_start_ms": cold_ms, "build_data_offline_ms": build_ms, **metrics, "code_lines": lines, "artifacts": artifacts, "upstream": "unreachable_via_local_blackhole_proxy"}
        print(json.dumps(report, ensure_ascii=False, indent=2))
    except Exception as exc:
        print(f"benchmark failed: {type(exc).__name__}: {exc}", file=sys.stderr); sys.exit(1)
    finally:
        if server: stop_server(server)
        if hole:
            try: hole.close()
            except Exception: pass
        if original_cache is not None: CACHE.write_bytes(original_cache)
        else: subprocess.run(["rm", "-f", str(CACHE)], check=False, capture_output=True)
        if (ROOT / "data.js").read_bytes() != original_data:
            subprocess.run(["git", "checkout", "--", "data.js"], cwd=str(ROOT), check=False, capture_output=True)
if __name__ == "__main__": main()
