from __future__ import annotations; import json, subprocess, sys, time; from pathlib import Path; from benchmark import ROOT, start_server, stop_server, wait_health
OBSERVER = """<script>
window.__benchBoot = null;
(function(){
  const t = setInterval(() => {
    const root = document.querySelector('#view-root');
    if (!root) return;
    const txt = root.textContent || '';
    if (txt.includes('正在同步')) return;
    if (document.querySelector('.picks-grid') && document.querySelector('.hero-title')) {
      window.__benchBoot = performance.now();
      clearInterval(t);
    }
  }, 4);
})();
</script>
"""
BOOT_JS = """() => new Promise(resolve => {
  const started = performance.now();
  const tick = () => {
    const root = document.querySelector('#view-root');
    const txt = root ? root.textContent : '';
    if (window.__benchBoot !== null && root && !txt.includes('正在同步')) {
      clearInterval(iv);
      resolve({ bootMs: Math.round(window.__benchBoot), picks: document.querySelectorAll('.picks-grid .guide-card').length, paper: document.querySelectorAll('.paper-card').length, news: txt.includes('官方公告'), ticker: (document.querySelector('#breaking-ticker')?.textContent || '').trim().length, bad: /正在同步|无法加载|加载失败/.test(txt) });
    } else if (performance.now() - started > 15000) { clearInterval(iv); resolve({ timeout: true }); }
  };
  const iv = setInterval(tick, 10);
  tick();
})"""
CH_JS = """() => new Promise(resolve => {
  const t0 = performance.now();
  const root = document.querySelector('#view-root');
  window.location.hash = '__HASH__';
  const tick = () => {
    const txt = root.textContent || '';
    if (txt.includes('__MARK__') && !txt.includes('正在同步')) {
      const n = document.querySelectorAll('__SEL__').length;
      const bad = /无法加载|加载失败|正在同步/.test(txt);
      if (n >= __MIN__) { clearInterval(iv); resolve({ ms: Math.round(performance.now() - t0), count: n, bad, hasText: txt.includes('__EXTRA__') }); }
    }
    if (performance.now() - t0 > 12000) { clearInterval(iv); resolve({ timeout: true, count: document.querySelectorAll('__SEL__').length, text: txt.slice(0, 160) }); }
  };
  const iv = setInterval(tick, 10);
  tick();
})"""
CHANNELS = [
    ("arsenal", "#arsenal", "ARSENAL & MASTERY CODEX", ".item-card", 60, "824 件装备档案"),
    ("market", "#market", "虚空市集 · Prime 垃圾五档行情与巴罗比价", ".tier-card", 5, "605 件 Prime 垃圾"),
    ("quests", "#quests", "QUEST CODEX & STAR CHART ROADMAP", ".quest-card", 48, "48 项系列任务"),
    ("weekly", "#weekly", "WEEKLY RITUALS & POPULAR BUILDS", ".wk-card", 14, "本周必做清单"),
    ("bounties", "#bounties", "全平原赏金任务监控", ".sb-job", 10, "赏金"),
]
def cli(session, *args):
    result = subprocess.run(["playwright", "cli", f"-s={session}", *args], check=False, capture_output=True)
    return result.returncode, result.stdout.decode("utf-8", "replace")
def eval_json(session, js):
    code, out = cli(session, "eval", js)
    mark = out.find("### Result")
    if code != 0 or mark < 0: raise RuntimeError("eval failed: " + out[-300:])
    start = out.find("{", mark); depth = 0; quote = None; k = start
    while 0 <= k < len(out):
        c = out[k]
        if quote:
            if c == "\\": k += 2; continue
            if c == quote: quote = None
        elif c in "\"'": quote = c
        elif c == "{": depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0: return json.loads(out[start:k + 1])
        k += 1
    raise RuntimeError("eval returned no JSON: " + out[-200:])
def main():
    original = (ROOT / "index.html").read_text(encoding="utf-8")
    injected = original.replace('<script src="data.js"></script>', OBSERVER + '<script src="data.js"></script>')
    server = None; session = f"ben{int(time.time() * 1000) % 999999}"
    failures = []
    try:
        server, port = start_server({"https_proxy": "http://127.0.0.1:9"})
        base = f"http://127.0.0.1:{port}"
        wait_health(base)
        if cli(session, "open", "about:blank", "--browser", "chromium", "--idle-timeout", "120000")[0] != 0: raise RuntimeError("browser open failed")
        if cli(session, "route", "**/", "--body", injected, "--content-type", "text/html; charset=utf-8")[0] != 0: raise RuntimeError("route setup failed")
        if cli(session, "goto", base + "/")[0] != 0: raise RuntimeError("page goto failed")
        boot = eval_json(session, BOOT_JS)
        if boot.get("timeout") or boot.get("bad") or boot.get("picks", 0) < 1 or boot.get("paper", 0) < 3 or not boot.get("news") or boot.get("ticker", 0) < 10:
            failures.append({"channel": "frontpage", "result": boot})
        channels = {}; content = {}
        for name, hashv, mark, sel, min_count, extra in CHANNELS:
            js = CH_JS.replace("__HASH__", hashv).replace("__MARK__", mark).replace("__SEL__", sel).replace("__MIN__", str(min_count)).replace("__EXTRA__", extra)
            result = eval_json(session, js)
            channels[name] = result.get("ms")
            content[name] = {"count": result.get("count"), "hasText": result.get("hasText"), "bad": result.get("bad"), "timeout": bool(result.get("timeout"))}
            if result.get("timeout") or result.get("bad") or not result.get("hasText") or result.get("count", 0) < min_count:
                failures.append({"channel": name, "result": result})
        report = {"boot_frontpage_ms": boot.get("bootMs"), "channels_ms": channels, "content": content, "frontpage": {k: boot.get(k) for k in ("picks", "paper", "news", "ticker")}, "failures": failures}
        print(json.dumps(report, ensure_ascii=False, indent=2))
        if failures: raise RuntimeError(f"{len(failures)} browse checks failed")
    except Exception as exc:
        print(f"benchmark_browse failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
    finally:
        try: cli(session, "close")
        except Exception: pass
        if server: stop_server(server)
        subprocess.run(["rm", "-rf", str(ROOT / ".playwright-cli")], check=False, capture_output=True)
if __name__ == "__main__": main()
