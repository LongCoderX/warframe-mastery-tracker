/* Warframe 精通追踪 — 前端逻辑（无依赖，直接打开 index.html 即可用） */
(function () {
  "use strict";

  const DATA = window.WF_DATA;
  if (!DATA || !Array.isArray(DATA.items)) {
    document.body.innerHTML = "<p style='padding:40px;color:#fff'>没有找到 data.js，请先运行 <code>python3 scripts/build_data.py</code>。</p>";
    return;
  }

  const ITEMS = DATA.items;
  const BY_ID = new Map();
  const USED_BY = new Map(); // id -> [[userId, n], ...]
  const GROUP_NAME = {};
  for (const g of DATA.groups) GROUP_NAME[g.k] = g.n;

  for (const it of ITEMS) {
    BY_ID.set(it.id, it);
  }
  for (const it of ITEMS) {
    for (const [did, n] of it.deps || []) {
      if (!USED_BY.has(did)) USED_BY.set(did, []);
      USED_BY.get(did).push([it.id, n]);
    }
  }

  const IMG = "https://cdn.warframestat.us/img/";
  const STORE_KEY = "wf-mastery-tracker:v1";
  const STATUS_LABEL = ["未做", "已造", "精通"];
  const GROUP_ORDER = DATA.groups.map((g) => g.k);

  // ------------------------------------------------------------ 状态

  const state = {
    status: {}, // id -> 1 (已造) | 2 (已精通)
    mr: null,   // 当前段位（仅用于提示 MR 需求）
    group: "all",
    sub: null,   // 页内子分类 Tab（武器类别 / 近战架式 / 同伴分类）
    filter: "all",
    sort: "default",
    q: "",
    view: "list",
    selected: null,
    // 武器依赖树画布状态
    tv: { tx: 0, ty: 0, k: 0.8, mode: "mat", dim: false, inited: false, layout: null, panelOpen: false },
    // 组合器（组合枪 / 组合刀 / 增幅器）
    builder: {
      kind: "kitgun",
      kitgun: { chamber: null, grip: null, loader: null },
      zaw: { strike: null, grip: null, link: null },
      amp: { prism: null, scaffold: null, brace: null },
    },
    builds: [],
  };

  const BUILDS_KEY = "wfModularBuilds.v1";

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && typeof d === "object") {
          if (d.status && typeof d.status === "object") {
            for (const [id, s] of Object.entries(d.status)) {
              if (BY_ID.has(id) && (s === 1 || s === 2)) state.status[id] = s;
            }
          }
          if (typeof d.mr === "number" && d.mr >= 0) state.mr = d.mr;
        }
      }
    } catch (e) { /* ignore */ }
    try {
      const b = JSON.parse(localStorage.getItem(BUILDS_KEY) || "[]");
      if (Array.isArray(b)) state.builds = b.filter((x) => x && x.kind && x.parts);
    } catch (e) { /* ignore */ }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, mr: state.mr, status: state.status }));
    } catch (e) { /* ignore */ }
  }

  function saveBuilds() {
    try {
      localStorage.setItem(BUILDS_KEY, JSON.stringify(state.builds));
    } catch (e) { /* ignore */ }
  }

  const st = (id) => state.status[id] || 0;
  const depSatisfied = (id) => st(id) >= 1;
  const mrOk = (it) => !state.mr || it.mr <= state.mr;

  function depsMissing(it) {
    return (it.deps || []).filter(([did]) => !depSatisfied(did));
  }

  // ------------------------------------------------------------ 工具

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));

  const fmt = (n) => (n == null ? "" : Number(n).toLocaleString("zh-CN"));

  function thumbHtml(it, cls) {
    const ch = esc((it.name || it.en || "?").trim().charAt(0).toUpperCase());
    const src = it.img ? IMG + encodeURIComponent(it.img) : "";
    return `<span class="thumb-wrap ${cls || ""}"><span class="thumb-ch">${ch}</span><img loading="lazy" decoding="async" src="${src}" alt="" onload="this.parentNode.classList.add('has-img')" onerror="this.remove()"></span>`;
  }

  function statusSegHtml(id, big) {
    const s = st(id);
    const cls = big ? "d-status" : "status-seg";
    const tips = ["未拥有 / 还没做", "已做好但还没升满", "已升满，拿到精通点数"];
    return `<span class="${cls}" data-id="${esc(id)}">` +
      [0, 1, 2].map((v) =>
        `<button type="button" data-s="${v}" class="${s === v ? "on" : ""}" title="${tips[v]}">${STATUS_LABEL[v]}</button>`
      ).join("") + "</span>";
  }

  function tagsHtml(it) {
    const out = [];
    if (it.prime) {
      out.push('<span class="tag prime">Prime</span>');
      if (it.vaulted) out.push('<span class="tag red">已入库</span>');
      else if ((it.relics || []).length) out.push('<span class="tag cyan">遗物可刷</span>');
    }
    for (const s of it.src || []) {
      const cls = s === "商城" ? "gold" : s === "氏族研究" ? "cyan" : s === "任务" ? "green" : s === "赏金" ? "amber" : "";
      out.push(`<span class="tag ${cls}">${esc(s)}</span>`);
    }
    if (it.owner) out.push(`<span class="tag gold" title="专属武器">${esc(it.owner)} 专属</span>`);
    if (it.group === "amp") {
      out.push(it.ampNo
        ? `<span class="tag gold" title="增幅器棱镜编号">棱镜 #${it.ampNo}</span>`
        : `<span class="tag">Mote 初始</span>`);
    }
    if (state.mr && it.mr > state.mr) out.push(`<span class="tag red">需 MR ${it.mr}</span>`);
    return out.join("");
  }

  function depChipsHtml(it) {
    if (!it.deps || !it.deps.length) return "";
    return it.deps.map(([did, n]) => {
      const d = BY_ID.get(did);
      const s = st(did);
      const cls = s === 2 ? "ok" : s === 1 ? "half" : "miss";
      const label = (d ? d.name : did) + (n > 1 ? ` ×${n}` : "");
      return `<span class="dep-chip ${cls}" data-open="${esc(did)}" title="制作材料：${esc(label)}（${STATUS_LABEL[s]}）">${esc(label)}</span>`;
    }).join("");
  }

  // ------------------------------------------------------------ 统计

  function computeStats() {
    const out = { total: ITEMS.length, done: 0, pts: 0, totalPts: 0, byGroup: {} };
    for (const k of GROUP_ORDER) out.byGroup[k] = { total: 0, done: 0 };
    for (const it of ITEMS) {
      out.totalPts += it.points || 0;
      const g = out.byGroup[it.group] || (out.byGroup[it.group] = { total: 0, done: 0 });
      g.total++;
      if (st(it.id) === 2) {
        out.done++; g.done++; out.pts += it.points || 0;
      }
    }
    return out;
  }

  function mrFromPoints(p) {
    if (p < 2250000) {
      const r = Math.min(30, Math.floor(Math.sqrt(Math.max(0, p) / 2500)));
      const nextAt = 2500 * Math.pow(Math.min(30, r + 1), 2);
      return { label: "MR " + r, nextLabel: "MR " + Math.min(30, r + 1), need: Math.max(0, nextAt - p) };
    }
    const extra = p - 2250000;
    const lr = Math.min(6, Math.floor(extra / 147500));
    const nextAt = 2250000 + (lr + 1) * 147500;
    return {
      label: lr === 0 ? "MR 30" : "传奇 " + lr,
      nextLabel: "传奇 " + Math.min(6, lr + 1),
      need: Math.max(0, nextAt - p),
    };
  }

  // ------------------------------------------------------------ 渲染：顶栏 / 侧栏

  const $ = (sel) => document.querySelector(sel);

  function renderTop(stats) {
    const pct = stats.total ? (stats.done / stats.total) * 100 : 0;
    $("#ovDone").textContent = fmt(stats.done);
    $("#ovTotal").textContent = "/ " + fmt(stats.total);
    $("#ovPct").textContent = pct.toFixed(1) + "%";
    $("#ovBar").style.width = pct.toFixed(2) + "%";
    const mr = mrFromPoints(stats.pts);
    $("#ovMeta").innerHTML =
      `装备精通点 <b>${fmt(stats.pts)}</b> / ${fmt(stats.totalPts)}` +
      ` · 折算 <b>${mr.label}</b>` +
      (mr.need > 0 ? ` · 距 ${mr.nextLabel} 还差 <b>${fmt(mr.need)}</b> 点` : "");
    $("#dataInfo").textContent = `数据更新 ${DATA.generatedAt} · 共 ${ITEMS.length} 件装备`;
  }

  function renderNav(stats) {
    const mk = (key, name, s) => {
      const pct = s.total ? (s.done / s.total) * 100 : 0;
      return `<button class="gnav ${state.group === key ? "on" : ""}" data-g="${esc(key)}">
        <span class="gnav-top">
          <span class="gnav-name">${esc(name)}</span>
          <span class="gnav-count">${s.done}/${s.total}</span>
        </span>
        <span class="bar ${pct >= 100 ? "green" : ""}"><i style="width:${pct.toFixed(1)}%"></i></span>
      </button>`;
    };
    let html = mk("all", "全部装备", stats);
    for (const g of DATA.groups) {
      html += mk(g.k, g.n, stats.byGroup[g.k] || { total: 0, done: 0 });
    }
    $("#groupNav").innerHTML = html;
  }

  // ------------------------------------------------------------ 筛选 / 排序

  function filterItems() {
    const q = state.q.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    let list = ITEMS.filter((it) => {
      if (state.group !== "all" && it.group !== state.group) return false;
      if (state.sub && it.sub !== state.sub) return false;
      const s = st(it.id);
      if (state.filter === "todo" && s === 2) return false;
      if (state.filter === "done" && s !== 2) return false;
      if (state.filter === "blocked") {
        if (s === 2 || !it.deps || !it.deps.length) return false;
        if (!depsMissing(it).length) return false;
      }
      if (state.filter === "ready") {
        if (s === 2) return false;
        if (depsMissing(it).length) return false;
        if (!mrOk(it)) return false;
      }
      if (terms.length) {
        const hay = (it.name + " " + it.en + " " + it.type + " " + (it.src || []).join(" ")).toLowerCase();
        for (const t of terms) if (!hay.includes(t)) return false;
      }
      return true;
    });

    if (state.sort === "mr-asc") list = list.slice().sort((a, b) => a.mr - b.mr || a.name.localeCompare(b.name, "zh"));
    else if (state.sort === "mr-desc") list = list.slice().sort((a, b) => b.mr - a.mr || a.name.localeCompare(b.name, "zh"));
    else if (state.sort === "name") list = list.slice().sort((a, b) => a.name.localeCompare(b.name, "zh"));
    else if (state.sort === "deps") list = list.slice().sort((a, b) => (b.deps || []).length - (a.deps || []).length);

    return list;
  }

  // 页内子分类 Tab：主/副武器按武器类别、近战按架式、守护/同伴按种类
  const SUB_ORDER = {
    primary: ["步枪", "霰弹枪", "弓", "狙击枪", "发射器", "手枪"],
    secondary: ["手枪", "双持手枪", "投掷武器"],
    melee: [],
    companion: ["守护 · 哨兵", "动物同伴 · 猫", "动物同伴 · 狗", "机械同伴 · 恐鸟", "机械同伴 · 猎犬"],
    modular: ["组合枪", "组合刀", "滑板"],
  };

  function renderSubTabs() {
    const el = $("#subTabs");
    if (!el) return;
    if (state.view !== "list" || !(state.group in SUB_ORDER)) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    const items = ITEMS.filter((it) => it.group === state.group);
    const map = new Map();
    for (const it of items) {
      const k = it.sub || "其他";
      let m = map.get(k);
      if (!m) { m = { total: 0, done: 0 }; map.set(k, m); }
      m.total++;
      if (st(it.id) === 2) m.done++;
    }
    let names = Array.from(map.keys());
    if (state.group === "melee") {
      names.sort((a, b) => map.get(b).total - map.get(a).total || a.localeCompare(b, "zh"));
    } else {
      const order = SUB_ORDER[state.group];
      names.sort((a, b) => {
        const ia = order.indexOf(a), ib = order.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
    }
    if (state.sub && !map.has(state.sub)) state.sub = null;
    const doneAll = items.filter((it) => st(it.id) === 2).length;
    const tab = (key, label, m) => {
      let cnt;
      if (m) cnt = m.done > 0 ? `${m.done}/${m.total}` : `${m.total}`;
      else cnt = doneAll > 0 ? `${doneAll}/${items.length}` : `${items.length}`;
      const on = (state.sub || null) === key ? " on" : "";
      return `<button type="button" class="sub-tab${on}" data-sub="${key == null ? "" : esc(key)}" title="${esc(label)}">${esc(label)}<span class="cnt">${cnt}</span></button>`;
    };
    el.hidden = false;
    el.innerHTML = tab(null, "全部", null) + names.map((n) => tab(n, n, map.get(n))).join("");
  }

  // 增幅器三部件编号参考（棱镜 / 支架 / 曲柄）
  function ampColsHtml(highlightEn) {
    const ap = DATA.ampParts || {};
    const cats = [["prism", "棱镜", "第 1 位"], ["scaffold", "支架", "第 2 位"], ["brace", "曲柄", "第 3 位"]];
    return `<div class="amp-cols">${cats.map(([k, label, pos]) => `
      <div class="amp-col">
        <div class="amp-col-h">${label}<span class="dim"> · ${pos}</span></div>
        <div class="amp-col-list">
          ${(ap[k] || []).map((p) => `<span class="amp-chip${p.n ? "" : " mote"}${highlightEn && p.en === highlightEn ? " hl" : ""}"><b>${p.n ? p.n : "M"}</b>${esc(p.zh)}</span>`).join("")}
        </div>
      </div>`).join("")}</div>`;
  }

  function ampExample() {
    const ap = DATA.ampParts || {};
    const find = (k, n) => (ap[k] || []).find((p) => p.n === n);
    const a = find("prism", 7), b = find("scaffold", 7), c = find("brace", 4);
    if (!a || !b || !c) return "";
    return `<b>774</b> = ${esc(a.zh)}(7) + ${esc(b.zh)}(7) + ${esc(c.zh)}(4)`;
  }

  function ampRefHtml() {
    return `<div class="amp-ref">
      <div class="amp-ref-head">
        <b>增幅器编号怎么读：</b>三位数字 = 棱镜号 + 支架号 + 曲柄号（社区通用叫法；1–4 来自 Cetus 的 The Quills，5–7 来自 Fortuna 的 Vox Solaris，不代表强弱）。
        例如 ${ampExample()}；Mote 为初始赠送部件。只有棱镜计入精通。
      </div>
      ${ampColsHtml(null)}
    </div>`;
  }

  // ------------------------------------------------------------ 渲染：列表

  function rowHtml(it) {
    const s = st(it.id);
    const meta = [];
    meta.push(esc(it.group === "melee" ? "近战" : (it.type || "")));
    if (it.group === "melee" && it.sub) meta.push(esc(it.sub));
    meta.push(it.mr > 0 ? `MR ${it.mr}` : "无段位要求");
    if (it.tradable) meta.push("可交易");
    const depHtml = it.deps && it.deps.length
      ? `<span class="meta-sep">|</span><span>材料</span>${depChipsHtml(it)}`
      : "";
    return `<div class="row s${s} ${state.selected === it.id ? "sel" : ""}" data-id="${esc(it.id)}">
      ${thumbHtml(it)}
      <div class="row-main">
        <div class="row-l1">
          <span class="row-zh">${esc(it.name)}</span>
          ${it.en && it.en !== it.name ? `<span class="row-en">${esc(it.en)}</span>` : ""}
          ${tagsHtml(it)}
        </div>
        <div class="row-l2">
          <span>${meta.join("</span><span>·</span><span>")}</span>
          ${depHtml}
        </div>
      </div>
      ${statusSegHtml(it.id)}
    </div>`;
  }

  function renderList() {
    const el = $("#listView");
    const list = filterItems();
    if (!list.length) {
      el.innerHTML = `<div class="empty">没有符合条件的装备。<br>换个筛选条件或搜索词试试。</div>`;
      return;
    }
    if (state.group === "all" && state.sort === "default") {
      // 按分组分段
      const byG = new Map();
      for (const it of list) {
        if (!byG.has(it.group)) byG.set(it.group, []);
        byG.get(it.group).push(it);
      }
      const stats = computeStats();
      let html = "";
      for (const g of GROUP_ORDER) {
        const arr = byG.get(g);
        if (!arr || !arr.length) continue;
        const gs = stats.byGroup[g] || { total: 0, done: 0 };
        const pct = gs.total ? (gs.done / gs.total) * 100 : 0;
        html += `<section>
          <div class="group-head">
            <h3>${esc(GROUP_NAME[g])}</h3>
            <span class="gh-count">${gs.done}/${gs.total}</span>
            <span class="bar ${pct >= 100 ? "green" : ""}"><i style="width:${pct.toFixed(1)}%"></i></span>
            <span class="gh-note">显示 ${arr.length} 件</span>
          </div>
          <div class="rows">${arr.map(rowHtml).join("")}</div>
        </section>`;
      }
      el.innerHTML = html;
    } else {
      el.innerHTML = (state.group === "amp" ? ampRefHtml() : "") + `<div class="rows">${list.map(rowHtml).join("")}</div>`;
    }
  }

  // ------------------------------------------------------------ 依赖树

  function treeHtml(id, n, visited, depth) {
    const it = BY_ID.get(id);
    if (!it) return "";
    const s = st(id);
    const cls = s === 2 ? "ok" : s === 1 ? "half" : "miss";
    const label = STATUS_LABEL[s];
    const node = `<span class="tree-node ${cls}" data-open="${esc(id)}" title="${esc(it.en)} · ${label}">
        <span class="n">${esc(it.name)}</span>${n > 1 ? `<span class="c">×${n}</span>` : ""}
        <span class="st">${label}</span>
      </span>`;
    // 已满足的依赖不必再展开；深度限制防止极端链条
    if (s >= 1 || depth >= 6 || visited.has(id)) return `<li>${node}</li>`;
    visited.add(id);
    const kids = (it.deps || []).map(([did, k]) => treeHtml(did, k, visited, depth + 1)).join("");
    visited.delete(id);
    return `<li>${node}${kids ? `<ul>${kids}</ul>` : ""}</li>`;
  }

  function depsTreeHtml(it) {
    if (!it.deps || !it.deps.length) return "";
    const visited = new Set([it.id]);
    return `<ul class="tree">${it.deps.map(([did, n]) => treeHtml(did, n, visited, 1)).join("")}</ul>`;
  }

  // ------------------------------------------------------------ 总需制作数量 & 材料清单

  // 计算「总共需要制作数量」：
  // - 未做的目标装备（含依赖树里的每一件）各需 1 把；
  // - 被其它装备当材料消耗的份数沿依赖树累加（例如 3 把螺钉手枪需要 3 把拉托）；
  // - 若某件未做装备本身就要被消耗，那一把可以先水满再当材料，不重复计数。
  function computeCraftNeed() {
    const graphIds = new Set();
    for (const it of ITEMS) for (const [did] of it.deps || []) { graphIds.add(did); graphIds.add(it.id); }
    const layerMemo = new Map();
    const layerOf = (id) => {
      if (layerMemo.has(id)) return layerMemo.get(id);
      let l = 0;
      for (const [did] of (BY_ID.get(id) || {}).deps || []) l = Math.max(l, layerOf(did) + 1);
      layerMemo.set(id, l);
      return l;
    };
    const order = Array.from(graphIds).sort((a, b) => layerOf(b) - layerOf(a));
    const need = {};
    for (const id of order) {
      let consumed = 0;
      for (const [uid, n] of USED_BY.get(id) || []) consumed += n * (need[uid] || 0);
      need[id] = Math.max(st(id) === 0 ? 1 : 0, consumed);
    }
    return need;
  }

  // 材料武器清单：被别的武器当材料消耗的武器，总需制作数量 + 直接用于哪些装备
  function materialList() {
    const need = computeCraftNeed();
    const list = [];
    for (const [id, qty] of Object.entries(need)) {
      if (!qty || !USED_BY.has(id)) continue;
      const users = (USED_BY.get(id) || [])
        .map(([uid, n]) => [uid, n * (need[uid] || 0)])
        .filter(([, c]) => c > 0);
      if (!users.length) continue;
      list.push({ id, qty, users });
    }
    const nm = (id) => (BY_ID.get(id) || {}).name || id;
    list.sort((a, b) => b.qty - a.qty || nm(a.id).localeCompare(nm(b.id), "zh"));
    return list;
  }

  function materialText(mats) {
    const lines = ["Warframe 材料武器制作清单（总需制作数量）"];
    for (const m of mats) {
      const d = BY_ID.get(m.id);
      const used = m.users.map(([uid, c]) => `${(BY_ID.get(uid) || {}).name || uid}${c > 1 ? " ×" + c : ""}`).join("、");
      lines.push(`${d ? d.name : m.id} ×${m.qty}（用于 ${used}）`);
    }
    return lines.join("\n");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
        resolve();
      } catch (e) { reject(e); }
    });
  }

  // ------------------------------------------------------------ 武器依赖树（画布）

  const T_NODE_W = 196, T_NODE_H = 46, T_COL_W = 256, T_ROW_H = 58;
  const T_PAD = 28, T_GAP_X = 52, T_GAP_Y = 44, T_SHELF_W = 1500;
  const HUIJI_ACQ_LIST = "https://warframe.huijiwiki.com/wiki/" + encodeURIComponent("战甲对比") + "/" + encodeURIComponent("获取方式");

  function truncStr(s, n) {
    s = String(s == null ? "" : s);
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  }

  function clampNum(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // 根据「材料/成品」方向计算分层布局：每个连通分量是一棵小树（左 -> 右），再把小树排成网格
  function layoutWeaponGraph(mode) {
    const rawEdges = [];
    for (const it of ITEMS) {
      for (const [did, n] of it.deps || []) rawEdges.push({ mat: did, prod: it.id, n });
    }
    const edges = rawEdges.map((e) => (mode === "mat"
      ? { a: e.mat, b: e.prod, n: e.n, prod: e.prod }
      : { a: e.prod, b: e.mat, n: e.n, prod: e.prod }));
    const ids = new Set();
    const und = new Map();
    for (const e of edges) {
      ids.add(e.a); ids.add(e.b);
      if (!und.has(e.a)) und.set(e.a, new Set());
      if (!und.has(e.b)) und.set(e.b, new Set());
      und.get(e.a).add(e.b); und.get(e.b).add(e.a);
    }
    const preds = new Map(), succs = new Map();
    for (const id of ids) { preds.set(id, []); succs.set(id, []); }
    for (const e of edges) { preds.get(e.b).push(e.a); succs.get(e.a).push(e.b); }

    // 连通分量
    const compOf = new Map();
    const comps = [];
    for (const id of ids) {
      if (compOf.has(id)) continue;
      const idx = comps.length;
      const comp = [];
      const stack = [id];
      compOf.set(id, idx);
      while (stack.length) {
        const x = stack.pop();
        comp.push(x);
        for (const y of und.get(x)) {
          if (!compOf.has(y)) { compOf.set(y, idx); stack.push(y); }
        }
      }
      comps.push(comp);
    }

    const nameOf = (id) => (BY_ID.get(id) || {}).name || id;
    const pos = {};
    const compInfo = [];

    for (const comp of comps) {
      // 层号 = 从源头起的最长路径
      const layer = new Map();
      const visiting = new Set();
      const lay = (id) => {
        if (layer.has(id)) return layer.get(id);
        if (visiting.has(id)) return 0;
        visiting.add(id);
        let l = 0;
        for (const p of preds.get(id)) l = Math.max(l, lay(p) + 1);
        visiting.delete(id);
        layer.set(id, l);
        return l;
      };
      let maxL = 0;
      for (const id of comp) maxL = Math.max(maxL, lay(id));
      const cols = Array.from({ length: maxL + 1 }, () => []);
      for (const id of comp) cols[layer.get(id)].push(id);

      const yPos = new Map();
      const assign = (col) => col.forEach((id, i) => yPos.set(id, i * T_ROW_H));
      for (const col of cols) col.sort((a, b) => nameOf(a).localeCompare(nameOf(b), "zh"));
      cols.forEach(assign);
      const reorder = (col, neighbors) => {
        const key = new Map();
        for (const id of col) {
          const nb = neighbors(id);
          key.set(id, nb.length ? nb.reduce((s, x) => s + yPos.get(x), 0) / nb.length : yPos.get(id));
        }
        col.sort((a, b) => (key.get(a) - key.get(b)) || nameOf(a).localeCompare(nameOf(b), "zh"));
        assign(col);
      };
      for (let iter = 0; iter < 2; iter++) {
        for (let c = 1; c <= maxL; c++) reorder(cols[c], (id) => preds.get(id));
        for (let c = maxL - 1; c >= 0; c--) reorder(cols[c], (id) => succs.get(id));
      }

      let w = 0, h = 0;
      for (let c = 0; c <= maxL; c++) {
        for (const id of cols[c]) {
          pos[id] = { x: c * T_COL_W, y: yPos.get(id) };
          w = Math.max(w, c * T_COL_W + T_NODE_W);
          h = Math.max(h, yPos.get(id) + T_NODE_H);
        }
      }
      compInfo.push({ ids: comp, w, h, key: nameOf(comp[0]) });
    }

    // 按高度从大到小排，再一行行摆（货架式），整体接近方形，方便在画布里看
    compInfo.sort((a, b) => b.h - a.h || b.w - a.w || a.key.localeCompare(b.key, "zh"));
    let cx = T_PAD, cy = T_PAD, shelfH = 0, maxX = T_PAD;
    for (const c of compInfo) {
      if (cx > T_PAD && cx + c.w > T_PAD + T_SHELF_W) {
        cx = T_PAD; cy += shelfH + T_GAP_Y; shelfH = 0;
      }
      for (const id of c.ids) { pos[id].x += cx; pos[id].y += cy; }
      cx += c.w + T_GAP_X;
      shelfH = Math.max(shelfH, c.h);
      maxX = Math.max(maxX, cx - T_GAP_X);
    }
    const width = maxX + T_PAD;
    const height = cy + shelfH + T_PAD;

    return { nodes: Array.from(ids), edges, pos, width, height };
  }

  function applyTransform() {
    const tv = state.tv;
    const root = document.getElementById("treeRoot");
    if (root) root.setAttribute("transform", `translate(${tv.tx.toFixed(1)},${tv.ty.toFixed(1)}) scale(${tv.k.toFixed(3)})`);
    const pct = document.getElementById("zoomPct");
    if (pct) pct.textContent = Math.round(tv.k * 100) + "%";
    const cv = document.getElementById("treeCanvas");
    if (cv) {
      cv.style.backgroundPosition = `${tv.tx.toFixed(1)}px ${tv.ty.toFixed(1)}px`;
      cv.style.backgroundSize = `${(26 * tv.k).toFixed(1)}px ${(26 * tv.k).toFixed(1)}px`;
    }
  }

  function zoomAt(mx, my, factor) {
    const tv = state.tv;
    const k2 = clampNum(tv.k * factor, 0.2, 2.5);
    const r = k2 / tv.k;
    tv.tx = mx - (mx - tv.tx) * r;
    tv.ty = my - (my - tv.ty) * r;
    tv.k = k2;
    applyTransform();
  }

  function fitTree() {
    const cv = document.getElementById("treeCanvas");
    const tv = state.tv;
    if (!cv || !tv.layout) return;
    const cw = cv.clientWidth, ch = cv.clientHeight;
    const k = clampNum(Math.min((cw - 28) / tv.layout.width, (ch - 28) / tv.layout.height), 0.2, 1.2);
    tv.k = k;
    tv.tx = (cw - tv.layout.width * k) / 2;
    tv.ty = (ch - tv.layout.height * k) / 2;
    applyTransform();
  }

  function initTreeView() {
    const cv = document.getElementById("treeCanvas");
    const tv = state.tv;
    if (!cv || !tv.layout) return;
    const cw = cv.clientWidth, ch = cv.clientHeight;
    const fitK = Math.min((cw - 28) / tv.layout.width, (ch - 28) / tv.layout.height);
    const k = clampNum(Math.max(fitK * 1.55, 0.62), 0.2, 1.1);
    tv.k = k;
    const contentW = tv.layout.width * k;
    tv.tx = contentW < cw ? (cw - contentW) / 2 : 12;
    tv.ty = 12;
    applyTransform();
  }

  function zoomAction(kind) {
    const cv = document.getElementById("treeCanvas");
    if (!cv) return;
    const cw = cv.clientWidth, ch = cv.clientHeight;
    if (kind === "in") zoomAt(cw / 2, ch / 2, 1.25);
    else if (kind === "out") zoomAt(cw / 2, ch / 2, 0.8);
    else if (kind === "fit") fitTree();
    else if (kind === "reset") zoomAt(cw / 2, ch / 2, 1 / state.tv.k);
  }

  function treeSearch(center) {
    const q = state.q.trim().toLowerCase();
    const terms = q ? q.split(/\s+/) : [];
    let first = null;
    document.querySelectorAll("#treeView .tnode").forEach((n) => {
      const it = BY_ID.get(n.getAttribute("data-open"));
      const hay = it ? (it.name + " " + it.en).toLowerCase() : "";
      const hit = terms.length > 0 && terms.every((t) => hay.includes(t));
      n.classList.toggle("hit", hit);
      if (hit && !first) first = n;
    });
    if (!first || !center) return;
    const id = first.getAttribute("data-open");
    const cv = document.getElementById("treeCanvas");
    const p = state.tv.layout && state.tv.layout.pos[id];
    if (!cv || !p) return;
    if (state.tv.k < 0.7) state.tv.k = 0.85;
    state.tv.tx = cv.clientWidth / 2 - (p.x + T_NODE_W / 2) * state.tv.k;
    state.tv.ty = cv.clientHeight / 2 - (p.y + T_NODE_H / 2) * state.tv.k;
    applyTransform();
  }

  let treeHoverId = null;

  // 悬停节点时高亮它的所有前置（材料）与后置（用途）依赖节点和相关连线
  function applyHover(id) {
    treeHoverId = id;
    const cv = document.getElementById("treeCanvas");
    if (!cv) return;
    cv.querySelectorAll(".rel, .hov").forEach((el) => el.classList.remove("rel", "hov"));
    if (!id) { cv.classList.remove("has-hover"); return; }
    const anc = new Set();
    const st1 = [id];
    while (st1.length) {
      const cur = st1.pop();
      for (const [did] of (BY_ID.get(cur) || {}).deps || []) if (!anc.has(did)) { anc.add(did); st1.push(did); }
    }
    const desc = new Set();
    const st2 = [id];
    while (st2.length) {
      const cur = st2.pop();
      for (const [uid] of USED_BY.get(cur) || []) if (!desc.has(uid)) { desc.add(uid); st2.push(uid); }
    }
    const rel = new Set([id, ...anc, ...desc]);
    cv.classList.add("has-hover");
    cv.querySelectorAll(".tnode").forEach((n) => {
      const nid = n.getAttribute("data-open");
      if (nid === id) n.classList.add("rel", "hov");
      else if (rel.has(nid)) n.classList.add("rel");
    });
    cv.querySelectorAll(".tedge, .elabel").forEach((el) => {
      if (rel.has(el.getAttribute("data-a")) && rel.has(el.getAttribute("data-b"))) el.classList.add("rel");
    });
  }

  function bindTreeCanvas() {
    const cv = document.getElementById("treeCanvas");
    if (!cv) return;
    let drag = null;
    cv.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      applyHover(null);
      drag = {
        x: e.clientX, y: e.clientY, tx: state.tv.tx, ty: state.tv.ty,
        moved: false, node: e.target.closest ? e.target.closest(".tnode") : null, pid: e.pointerId,
      };
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      cv.classList.add("grabbing");
    });
    cv.addEventListener("pointermove", (e) => {
      if (!drag) {
        const tn = e.target.closest ? e.target.closest(".tnode") : null;
        const id = tn ? tn.getAttribute("data-open") : null;
        if (id !== treeHoverId) applyHover(id);
        return;
      }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
      if (drag.moved) {
        state.tv.tx = drag.tx + dx;
        state.tv.ty = drag.ty + dy;
        applyTransform();
      }
    });
    cv.addEventListener("pointerleave", () => applyHover(null));
    const endDrag = (e) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      cv.classList.remove("grabbing");
      try { cv.releasePointerCapture(d.pid); } catch (err) { /* ignore */ }
      if (!d.moved && d.node && e.type === "pointerup") {
        const id = d.node.getAttribute("data-open");
        if (id) selectItem(id);
      }
    };
    cv.addEventListener("pointerup", endDrag);
    cv.addEventListener("pointercancel", endDrag);
    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      const rect = cv.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomAt(mx, my, factor);
    }, { passive: false });
  }

  function renderTree() {
    const el = $("#treeView");
    const tv = state.tv;
    const L = layoutWeaponGraph(tv.mode);
    tv.layout = L;
    treeHoverId = null;

    // 总需制作数量（沿依赖树累加）与材料武器清单
    const need = computeCraftNeed();
    const mats = materialList();
    const totalQty = mats.reduce((s, m) => s + m.qty, 0);

    const edgeSvg = L.edges.map((e) => {
      const a = L.pos[e.a], b = L.pos[e.b];
      const x1 = a.x + T_NODE_W, y1 = a.y + T_NODE_H / 2;
      const x2 = b.x, y2 = b.y + T_NODE_H / 2;
      const mid = (x1 + x2) / 2;
      const d = `M${x1.toFixed(1)},${y1.toFixed(1)} C${mid.toFixed(1)},${y1.toFixed(1)} ${mid.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
      const dim = st(e.prod) === 2 ? " dim" : "";
      const attrs = `data-a="${esc(e.a)}" data-b="${esc(e.b)}"`;
      let label = "";
      if (e.n > 1) {
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        label = `<g class="elabel${dim}" ${attrs} transform="translate(${mx.toFixed(1)},${my.toFixed(1)})"><rect x="-13" y="-9" width="26" height="18" rx="9"/><text y="3.5" text-anchor="middle">×${e.n}</text></g>`;
      }
      return `<path class="tedge${e.n > 1 ? " multi" : ""}${dim}" ${attrs} d="${d}"/>${label}`;
    }).join("");

    const nodeSvg = L.nodes.map((id) => {
      const it = BY_ID.get(id);
      const s = st(id);
      const p = L.pos[id];
      const sel = state.selected === id ? " sel" : "";
      const qty = need[id] || 0;
      const badge = (USED_BY.has(id) && qty > 0)
        ? `<g class="tneed" transform="translate(${T_NODE_W - 50},4)"><rect width="46" height="17" rx="8.5"/><text x="23" y="12.5" text-anchor="middle">共需 ${qty}</text></g>`
        : "";
      return `<g class="tnode s${s}${sel}" data-open="${esc(id)}" transform="translate(${p.x},${p.y})">
        <rect class="tbox" width="${T_NODE_W}" height="${T_NODE_H}" rx="9"/>
        <circle class="tdot" cx="15" cy="${T_NODE_H / 2}" r="4.5"/>
        <text class="tname" x="27" y="20">${esc(truncStr(it.name, 11))}</text>
        <text class="ten" x="27" y="36">${esc(truncStr(it.en, 25))}</text>
        ${badge}
      </g>`;
    }).join("");

    const matPanel = mats.length ? `
      <div class="mat-card mat-panel" id="matPanel" ${tv.panelOpen ? "" : "hidden"}>
        <h3>材料武器制作清单
          <span class="tag gold">${mats.length} 种 · 共 ${totalQty} 把</span>
        </h3>
        <p class="plan-intro" style="margin:0">按「未做」的目标装备沿依赖树累加：每件未做装备至少做 1 把，被其它装备消耗的份数也计入（做出来可先水满再当材料，不重复计）。
        节点右上角「共需 N」= 总需制作数量；边上 ×N = 单件配方用量。点名字可看获取方式；已精通的材料若还在仓库里可直接消耗。</p>
        <div class="mat-list">
          ${mats.map((m) => {
            const d = BY_ID.get(m.id);
            const s = st(m.id);
            const used = m.users.map(([uid, c]) =>
              `<span class="mat-used-item" data-open="${esc(uid)}">${esc((BY_ID.get(uid) || {}).name || uid)}${c > 1 ? ` ×${c}` : ""}</span>`
            ).join("、");
            return `<div class="mat-row">
              <span class="dot s${s}"></span>
              <span class="mat-name" data-open="${esc(m.id)}">${esc(d ? d.name : m.id)}${d && d.en !== d.name ? `<small>${esc(d.en)}</small>` : ""}</span>
              <span class="mat-qty" title="总需制作 ${m.qty} 把">×${m.qty}</span>
              <span class="tag ${s === 2 ? "green" : s === 1 ? "amber" : "red"}">${STATUS_LABEL[s]}</span>
              <span class="mat-used">用于 ${used}</span>
            </div>`;
          }).join("")}
        </div>
      </div>` : "";

    el.innerHTML = `
      <div class="tree-bar">
        <div class="seg" id="treeModeSeg">
          <button type="button" data-m="mat" class="${tv.mode === "mat" ? "on" : ""}" title="左边是材料，右边是用它造出来的武器">材料 → 成品</button>
          <button type="button" data-m="prod" class="${tv.mode === "prod" ? "on" : ""}" title="左边是成品，右边是它需要的材料">成品 → 材料</button>
        </div>
        <label class="tree-chk"><input type="checkbox" id="chkDim" ${tv.dim ? "checked" : ""}> 淡化已精通</label>
        <div class="legend">
          <span><i class="dot s0"></i>未做</span>
          <span><i class="dot s1"></i>已造</span>
          <span><i class="dot s2"></i>精通</span>
          <span class="legend-note">角标 共需 N = 总需制作 N 把 · 边 ×N = 单件配方用量</span>
        </div>
        <span class="tree-hint">悬停高亮前后依赖 · 拖动平移 · 滚轮缩放 · 点节点看详情</span>
        <span class="tree-actions">
          ${mats.length ? `<button type="button" class="btn mini" id="btnMatPanel" title="展开 / 收起材料武器制作清单">${tv.panelOpen ? "收起清单" : `制作清单 (${totalQty} 把)`}</button>
          <button type="button" class="btn mini" id="btnCopyMats" title="复制材料武器制作清单">复制清单</button>` : ""}
        </span>
        <div class="zoom-ctl">
          <button type="button" data-z="out" title="缩小">−</button>
          <span id="zoomPct">100%</span>
          <button type="button" data-z="in" title="放大">＋</button>
          <button type="button" data-z="fit" title="适应画布">适应</button>
          <button type="button" data-z="reset" title="恢复 100%">100%</button>
        </div>
      </div>
      ${matPanel}
      <div class="tree-canvas${tv.dim ? " dim-done" : ""}" id="treeCanvas">
        <svg id="treeSvg" width="100%" height="100%">
          <g id="treeRoot">
            <g class="tedges">${edgeSvg}</g>
            <g class="tnodes">${nodeSvg}</g>
          </g>
        </svg>
      </div>`;

    bindTreeCanvas();
    applyTransform();
    if (!tv.inited) {
      tv.inited = true;
      requestAnimationFrame(() => initTreeView());
    }
    if (state.q.trim()) treeSearch(false);
  }

  // ------------------------------------------------------------ 详情抽屉

  function kvHtml(it) {
    const rows = [];
    if (it.owner) rows.push(["专属对象", it.owner]);
    if (it.market != null) rows.push(["商城成品", `${fmt(it.market)} 白金`]);
    if (it.bp != null) rows.push(["商城图纸", `${fmt(it.bp)} 星币`]);
    if (it.build != null) rows.push(["制造花费", `${fmt(it.build)} 星币`]);
    rows.push(["精通点数", `${fmt(it.points)} 点`]);
    rows.push(["段位要求", it.mr > 0 ? `MR ${it.mr}` : "无"]);
    rows.push(["可交易", it.tradable ? "是" : "否"]);
    if (!rows.length) return "";
    return `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
  }

  function renderDrawer() {
    const drawer = $("#drawer");
    const back = $("#drawerBackdrop");
    const it = state.selected ? BY_ID.get(state.selected) : null;
    if (!it) {
      drawer.hidden = true;
      back.hidden = true;
      return;
    }
    drawer.hidden = false;
    back.hidden = false;

    const s = st(it.id);
    const primeBlock = it.prime ? (() => {
      const relics = it.relics || [];
      let inner;
      if (!relics.length) {
        inner = `<p class="d-note">暂无遗物数据。可通过玩家交易或 Prime 重生（Prime Resurgence）等方式获取。</p>`;
      } else {
        const vCount = relics.filter((r) => r[2]).length;
        inner = `<div class="relic-list">${relics.map(([t, n, v]) =>
          `<span class="relic ${v ? "v" : ""}">${esc(t + " " + n)}${v ? " · 已入库" : ""}</span>`
        ).join("")}</div>
        <p class="d-note">共 ${relics.length} 种遗物，其中 ${vCount} 种已入库。入库遗物可通过玩家交易或 Prime 重生获取。</p>`;
      }
      return `<div class="d-block"><h4>遗物来源</h4>${inner}</div>`;
    })() : "";

    const depsBlock = it.deps && it.deps.length ? `
      <div class="d-block">
        <h4>制作材料（需先拥有 / 精通）</h4>
        <div class="d-deps">
          ${it.deps.map(([did, n]) => {
            const d = BY_ID.get(did);
            const ds = st(did);
            return `<div class="d-dep" data-open="${esc(did)}">
              <span class="dot s${ds}"></span>
              <span class="n"><b>${esc(d ? d.name : did)}</b><small>${esc(d ? d.en : "")}</small></span>
              ${n > 1 ? `<span class="x">×${n}</span>` : ""}
              <span class="tag ${ds === 2 ? "green" : ds === 1 ? "amber" : "red"}">${STATUS_LABEL[ds]}</span>
            </div>`;
          }).join("")}
        </div>
        <p class="d-note">点材料可查看它的获取方式。材料被消耗不影响已获得的精通点数。</p>
      </div>` : "";

    const usedBy = USED_BY.get(it.id) || [];
    const ampBlock = it.group === "amp" ? `
      <div class="d-block">
        <h4>增幅器部件编号</h4>
        <p class="d-acq">该物品是 <b>${esc(it.type || "棱镜")}</b>${it.ampNo ? ` · <b>${it.ampNo} 号</b>` : " · <b>Mote（初始）</b>"}：${esc(it.name)}</p>
        <p class="d-note">三位编号读法：棱镜号 + 支架号 + 曲柄号，例如 ${ampExample()}。只有棱镜计入精通，支架与曲柄仅作参考。</p>
        ${ampColsHtml(it.en)}
      </div>` : "";
    const stanceBlock = it.group === "melee" && (it.stances || it.cStances || it.sub) ? `
      <div class="d-block">
        <h4>架式${it.sub ? `（${esc(it.sub)}）` : ""}</h4>
        <div class="relic-list">
          ${(it.stances || []).map((s) => `<span class="relic stance">${esc(s)}</span>`).join("")}
          ${(it.cStances || []).map((s) => `<span class="relic">${esc(s)} · 武形秘仪</span>`).join("")}
        </div>
        ${(it.stances || it.cStances)
          ? `<p class="d-note">该武器可用的架式 MOD（游戏内中文名）；灰色为仅限武形秘仪的架式。</p>`
          : `<p class="d-note">暂无架式数据。</p>`}
      </div>` : "";
    const usedBlock = usedBy.length ? `
      <div class="d-block">
        <h4>用于制作</h4>
        <div class="used-list">
          ${usedBy.map(([uid, n]) => {
            const u = BY_ID.get(uid);
            const us = st(uid);
            return `<span class="used-chip" data-open="${esc(uid)}"><span class="dot s${us}"></span>${esc(u ? u.name : uid)}${n > 1 ? ` ×${n}` : ""}</span>`;
          }).join("")}
        </div>
      </div>` : "";

    let acqBlock;
    if (it.wikiZh) {
      acqBlock = `
      <div class="d-block">
        <h4>获取方式 · 灰机 Wiki（中文）</h4>
        <div class="zh-links">
          <a class="zh-link" href="${esc(it.wikiZh)}" target="_blank" rel="noopener">
            <span class="zh-link-t">${esc(it.name)} · 中文 Wiki 页面</span>
            <span class="zh-link-s">查看该战甲的获取方式与详细数据 ↗</span>
          </a>
          <a class="zh-link" href="${HUIJI_ACQ_LIST}" target="_blank" rel="noopener">
            <span class="zh-link-t">战甲对比 / 获取方式</span>
            <span class="zh-link-s">全部战甲的中文获取途径一览 ↗</span>
          </a>
        </div>
        ${it.acq ? `<details class="en-acq"><summary>英文 Wiki 摘要（备用参考）</summary><p class="d-acq">${esc(it.acq)}</p></details>` : ""}
        ${it.wiki ? `<a class="d-wiki" href="${esc(it.wiki)}" target="_blank" rel="noopener">英文 Wiki 原页面 ↗</a>` : ""}
      </div>`;
    } else if (it.acq || it.market != null || it.bp != null) {
      acqBlock = `
      <div class="d-block">
        <h4>获取方式</h4>
        ${it.acq ? `<p class="d-acq">${esc(it.acq)}</p><p class="d-note">以上为英文 Wiki 的「Acquisition」段落摘要，以游戏内实际为准。</p>` : ""}
        ${it.wiki ? `<a class="d-wiki" href="${esc(it.wiki)}" target="_blank" rel="noopener">在 Wiki 查看完整页面 ↗</a>` : ""}
      </div>`;
    } else if (it.wiki) {
      acqBlock = `
      <div class="d-block">
        <h4>获取方式</h4>
        <a class="d-wiki" href="${esc(it.wiki)}" target="_blank" rel="noopener">在 Wiki 查看获取方式 ↗</a>
      </div>`;
    } else {
      acqBlock = "";
    }

    const descBlock = it.desc ? `<div class="d-block"><h4>描述</h4><p class="d-acq">${esc(it.desc)}</p></div>` : "";

    const treeBlock = it.deps && it.deps.length ? `
      <div class="d-block">
        <h4>完整依赖树</h4>
        ${depsTreeHtml(it)}
      </div>` : "";

    drawer.innerHTML = `
      <div class="drawer-top"><button class="drawer-close" id="drawerClose" aria-label="关闭">✕</button></div>
      <div class="d-hero">
        ${thumbHtml(it, "d-hero-img")}
        <div style="min-width:0">
          <h2>${esc(it.name)}</h2>
          ${it.en && it.en !== it.name ? `<div class="en">${esc(it.en)}</div>` : ""}
          <div class="badges">
            <span class="tag">${esc(GROUP_NAME[it.group] || it.group)} · ${esc(it.group === "melee" ? (it.sub || "近战") : (it.type || ""))}</span>
            ${tagsHtml(it)}
          </div>
        </div>
      </div>
      <div class="d-block">
        <h4>我的进度</h4>
        <div class="d-status-wrap">${statusSegHtml(it.id, true)}</div>
      </div>
      ${acqBlock}
      ${primeBlock}
      ${stanceBlock}
      ${ampBlock}
      ${depsBlock}
      ${treeBlock}
      ${usedBlock}
      <div class="d-block"><h4>基本信息</h4>${kvHtml(it)}</div>
      ${descBlock}
    `;
  }

  // ------------------------------------------------------------ 组合器（组合枪 / 组合刀 / 增幅器）

  const MOD = DATA.modular || null;
  const GRIP_KIND_ZH = { "One-handed": "单手", "Two-handed": "双手" };
  const TRIGGER_ZH = { "Semi-Auto": "半自动", "Auto": "全自动", "Burst": "连发", "Charge": "蓄力", "Held": "持续" };
  const DMG_ZH = {
    "Impact": "冲击", "Puncture": "穿刺", "Slash": "切割", "Heat": "火焰", "Cold": "冰冻",
    "Electricity": "电击", "Toxin": "毒素", "Blast": "爆炸", "Radiation": "辐射", "Magnetic": "磁力",
    "Viral": "病毒", "Corrosive": "腐蚀", "Gas": "毒气", "Void": "虚空",
  };

  function findOpt(list, en) { return (list || []).find((x) => x.en === en) || null; }
  function round1(v) { return Math.round((Number(v) || 0) * 10) / 10; }

  function builderDefaults(kind) {
    if (!MOD) return;
    const b = state.builder;
    if (kind === "kitgun" && MOD.kitgun) {
      const k = MOD.kitgun;
      if (!b.kitgun.chamber || !findOpt(k.chambers, b.kitgun.chamber)) {
        b.kitgun.chamber = (findOpt(k.chambers, "Catchmoon") || k.chambers[0] || {}).en || null;
      }
      if (!b.kitgun.grip) {
        const g = findOpt(k.gripsSecondary, "Haymaker") || k.gripsSecondary[0] || k.gripsPrimary[0];
        b.kitgun.grip = g ? g.en : null;
      }
      if (!b.kitgun.loader) {
        const l = findOpt(k.loaders, "Splat") || k.loaders[0];
        b.kitgun.loader = l ? l.en : null;
      }
    } else if (kind === "zaw" && MOD.zaw) {
      const z = MOD.zaw;
      if (!b.zaw.strike || !findOpt(z.strikes, b.zaw.strike)) b.zaw.strike = (findOpt(z.strikes, "Balla") || z.strikes[0] || {}).en || null;
      if (!b.zaw.grip || !findOpt(z.grips, b.zaw.grip)) b.zaw.grip = (findOpt(z.grips, "Korb") || z.grips[0] || {}).en || null;
      if (!b.zaw.link || !findOpt(z.links, b.zaw.link)) b.zaw.link = (findOpt(z.links, "Jai") || z.links[0] || {}).en || null;
    } else if (kind === "amp" && MOD.amp) {
      const a = MOD.amp;
      if (!b.amp.prism || !findOpt(a.prisms, b.amp.prism)) b.amp.prism = (a.prisms.find((p) => p.n === 7) || a.prisms[0] || {}).en || null;
      if (!b.amp.scaffold || !findOpt(a.scaffolds, b.amp.scaffold)) b.amp.scaffold = (a.scaffolds.find((p) => p.n === 7) || a.scaffolds[0] || {}).en || null;
      if (!b.amp.brace || !findOpt(a.braces, b.amp.brace)) b.amp.brace = (a.braces.find((p) => p.n === 4) || a.braces[0] || {}).en || null;
    }
  }

  function optList(list, cur, prefixFn) {
    return (list || []).map((o) => {
      const label = prefixFn ? prefixFn(o) : (o.zh || o.en);
      return `<option value="${esc(o.en)}" ${o.en === cur ? "selected" : ""}>${esc(label)}</option>`;
    }).join("");
  }

  function statsGrid(rows) {
    return `<div class="bstats">${rows.map(([k, v]) => `<div class="bstat"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>`;
  }

  function kitgunResult() {
    const k = MOD.kitgun;
    const sel = state.builder.kitgun;
    const chamber = findOpt(k.chambers, sel.chamber);
    const gripP = findOpt(k.gripsPrimary, sel.grip);
    const gripS = findOpt(k.gripsSecondary, sel.grip);
    const grip = gripP || gripS;
    const loader = findOpt(k.loaders, sel.loader);
    if (!chamber || !grip || !loader) return null;
    const role = gripP ? "primary" : "secondary";
    const table = (k.tables[chamber.en] || {})[role];
    const row = table && table.rows.find((r) => r[0] === grip.en && r[1] === loader.en);
    if (!row) return null;
    const dtypes = table.dtypes;
    const nums = row.slice(2);
    const rest = nums.slice(1 + dtypes.length);
    const [crit, critMult, status, rate, mag, reload] = rest;
    const dmg = dtypes.map(([en, zh], i) => `${zh} ${round1(nums[1 + i])}`).join(" · ");
    return {
      kind: "kitgun",
      title: `${chamber.zh} · ${grip.zh} · ${loader.zh}`,
      sub: `${role === "primary" ? "主武器" : "副武器"} · 组合枪`,
      tags: [role === "primary" ? "主武器" : "副武器", "组合枪"],
      desc: chamber.desc,
      stats: [
        ["伤害", String(nums[0])],
        ["伤害构成", dmg],
        ["暴击几率", `${crit}%`],
        ["暴击倍率", `${critMult}x`],
        ["触发几率", `${status}%`],
        [table.rateLabel === "Beam Range" ? "光束射程" : "射速", table.rateLabel === "Beam Range" ? `${rate} m` : `${rate}`],
        ["弹匣容量", String(mag)],
        ["装填时间", `${reload} s`],
      ],
    };
  }

  function zawResult() {
    const z = MOD.zaw;
    const sel = state.builder.zaw;
    const strike = findOpt(z.strikes, sel.strike);
    const grip = findOpt(z.grips, sel.grip);
    const link = findOpt(z.links, sel.link);
    if (!strike || !grip || !link) return null;
    const combo = z.combos[`${strike.en}|${grip.en}|${link.en}`];
    if (!combo) return null;
    const [damage, impact, puncture, slash, exn, exv, slide, crit, critMult, status, speed] = combo;
    const dmgParts = [`冲击 ${impact}`, `穿刺 ${puncture}`, `切割 ${slash}`];
    if (exn && exv) dmgParts.push(`${DMG_ZH[exn] || exn} ${exv}`);
    const typeZh = z.types[`${strike.en}|${grip.en}`] || "近战";
    const kindZh = GRIP_KIND_ZH[grip.kind] || "";
    const linkNote = link.en in {} ? "" : (link.damage != null
      ? `${link.zh}：射速 ${link.speed >= 0 ? "+" : ""}${link.speed} / 暴击 ${link.crit >= 0 ? "+" : ""}${link.crit}% / 触发 ${link.status >= 0 ? "+" : ""}${link.status}% / 伤害 ${link.damage >= 0 ? "+" : ""}${link.damage}%`
      : "");
    return {
      kind: "zaw",
      title: `${strike.zh} · ${grip.zh} · ${link.zh}`,
      sub: `${typeZh}${kindZh ? " · " + kindZh : ""} · 组合刀（Zaw）`,
      tags: [typeZh, "组合刀", kindZh].filter(Boolean),
      desc: `${grip.zh} 握柄（${kindZh}）决定武器形态，${strike.zh} 刀头决定基础伤害 / 暴击 / 触发，${link.zh} 环扣微调属性。`,
      stats: [
        ["伤害", String(damage)],
        ["伤害构成", dmgParts.join(" · ")],
        ["暴击几率", `${crit}%`],
        ["暴击倍率", `${critMult}x`],
        ["触发几率", `${status}%`],
        ["攻击速度", String(speed)],
        ["滑行攻击", String(slide)],
      ],
      notes: linkNote,
    };
  }

  function ampStatRows(st) {
    if (!st) return [["数据", "暂无（Mote 套件无独立页面）"]];
    const rows = [];
    rows.push(["伤害", `${fmt(st.damage)} ${DMG_ZH[st.dtype] || st.dtype}`]);
    rows.push(["射击方式", TRIGGER_ZH[st.trigger] || st.trigger || "-"]);
    rows.push(["暴击几率", `${round1(st.crit)}%`]);
    rows.push(["暴击倍率", `${st.critMult}x`]);
    rows.push(["触发几率", `${round1(st.status)}%`]);
    rows.push(["射速", `${st.fireRate}/s`]);
    rows.push(["耗能", `${st.ammoCost}`]);
    if (st.range) rows.push(["射程", `${st.range} m`]);
    if (st.punchThrough) rows.push(["穿透", `${st.punchThrough} m`]);
    if (st.chargeTime) rows.push(["蓄力时间", `${st.chargeTime} s`]);
    if (st.burst) rows.push(["连发数", `${st.burst}`]);
    return rows;
  }

  function ampResult() {
    const a = MOD.amp;
    const sel = state.builder.amp;
    const prism = findOpt(a.prisms, sel.prism);
    const scaffold = findOpt(a.scaffolds, sel.scaffold);
    const brace = findOpt(a.braces, sel.brace);
    if (!prism || !scaffold || !brace) return null;
    const code = `${prism.n || "M"}${scaffold.n || "M"}${brace.n || "M"}`;
    const withBrace = (st) => {
      if (!st) return null;
      return { ...st, crit: (st.crit || 0) + (brace.crit || 0), status: (st.status || 0) + (brace.status || 0) };
    };
    const energy = 100 + (brace.energy || 0);
    const delay = Math.max(0, 2 + (brace.delay || 0));
    const rate = 30 + (brace.rate || 0);
    return {
      kind: "amp",
      code,
      subtitle: `${prism.zh} + ${scaffold.zh} + ${brace.zh}`,
      tags: [`编号 ${code}`, "增幅器"],
      prism, scaffold, brace,
      primaryRows: ampStatRows(withBrace(prism.stats)),
      altRows: ampStatRows(withBrace(scaffold.stats)),
      energyRows: [
        ["能量上限", `${energy}`],
        ["充能速率", `${rate}/s`],
        ["充能延迟", `${delay} s`],
        ["曲柄效果", brace.effect || "-"],
      ],
    };
  }

  function buildSavedTitle(kind, parts) {
    if (!MOD) return kind;
    if (kind === "kitgun" && MOD.kitgun) {
      const k = MOD.kitgun;
      const c = findOpt(k.chambers, parts.chamber);
      const g = findOpt(k.gripsPrimary, parts.grip) || findOpt(k.gripsSecondary, parts.grip);
      const l = findOpt(k.loaders, parts.loader);
      return [c, g, l].map((x) => (x ? x.zh : "?")).join(" · ");
    }
    if (kind === "zaw" && MOD.zaw) {
      const z = MOD.zaw;
      const s = findOpt(z.strikes, parts.strike);
      const g = findOpt(z.grips, parts.grip);
      const l = findOpt(z.links, parts.link);
      const t = z.types[`${parts.strike}|${parts.grip}`];
      return `${[s, g, l].map((x) => (x ? x.zh : "?")).join(" · ")}${t ? `（${t}）` : ""}`;
    }
    if (kind === "amp" && MOD.amp) {
      const a = MOD.amp;
      const p = findOpt(a.prisms, parts.prism);
      const s = findOpt(a.scaffolds, parts.scaffold);
      const b = findOpt(a.braces, parts.brace);
      const code = `${p ? (p.n || "M") : "?"}${s ? (s.n || "M") : "?"}${b ? (b.n || "M") : "?"}`;
      return `${code} · ${[p, s, b].map((x) => (x ? x.zh : "?")).join(" + ")}`;
    }
    return kind;
  }

  function saveCurrentBuild(btn) {
    const kind = state.builder.kind;
    const parts = { ...state.builder[kind] };
    const dup = state.builds.find((b) => b.kind === kind && JSON.stringify(b.parts) === JSON.stringify(parts));
    if (dup) {
      if (btn) {
        const old = btn.textContent;
        btn.textContent = "已存在 ✓";
        setTimeout(() => { btn.textContent = old; }, 1200);
      }
      return;
    }
    state.builds.unshift({ id: String(Date.now()), kind, parts, savedAt: Date.now() });
    saveBuilds();
    renderBuilder();
  }

  function renderBuilder() {
    const el = $("#builderView");
    if (!MOD) {
      el.innerHTML = `<div class="empty">没有组合部件数据，请先运行 python3 scripts/build_data.py。</div>`;
      return;
    }
    const b = state.builder;
    const kind = b.kind;
    builderDefaults(kind);

    const kinds = [["kitgun", "组合枪"], ["zaw", "组合刀"], ["amp", "增幅器"]];
    const kindSeg = `<div class="seg" id="builderKindSeg">${kinds.map(([k, n]) =>
      `<button type="button" data-k="${k}" class="${kind === k ? "on" : ""}">${n}</button>`).join("")}</div>`;

    let partsHtml = "";
    let result = null;
    if (kind === "kitgun") {
      const k = MOD.kitgun;
      const sel = b.kitgun;
      partsHtml = `
        <label class="bfield"><span>弹膛 Chamber</span>
          <select data-slot="chamber">${optList(k.chambers, sel.chamber)}</select>
        </label>
        <label class="bfield"><span>握把 Grip（决定主武器 / 副武器）</span>
          <select data-slot="grip">
            <optgroup label="主武器握把">${optList(k.gripsPrimary, sel.grip)}</optgroup>
            <optgroup label="副武器握把">${optList(k.gripsSecondary, sel.grip)}</optgroup>
          </select>
        </label>
        <label class="bfield"><span>弹匣 Loader</span>
          <select data-slot="loader">${optList(k.loaders, sel.loader)}</select>
        </label>`;
      result = kitgunResult();
    } else if (kind === "zaw") {
      const z = MOD.zaw;
      const sel = b.zaw;
      partsHtml = `
        <label class="bfield"><span>刀头 Strike（决定伤害 / 暴击 / 触发）</span>
          <select data-slot="strike">${optList(z.strikes, sel.strike)}</select>
        </label>
        <label class="bfield"><span>握柄 Grip（决定形态，单手 / 双手）</span>
          <select data-slot="grip">${optList(z.grips, sel.grip, (g) => `${g.zh}（${GRIP_KIND_ZH[g.kind] || g.kind || "握柄"}）`)}</select>
        </label>
        <label class="bfield"><span>环扣 Link（微调属性）</span>
          <select data-slot="link">${optList(z.links, sel.link)}</select>
        </label>`;
      result = zawResult();
    } else {
      const a = MOD.amp;
      const sel = b.amp;
      const ampLabel = (p) => `${p.n ? p.n + " · " : "M · "}${p.zh}`;
      partsHtml = `
        <label class="bfield"><span>棱镜 Prism（主射击）</span>
          <select data-slot="prism">${optList(a.prisms, sel.prism, ampLabel)}</select>
        </label>
        <label class="bfield"><span>支架 Scaffold（副射击 Alt-fire）</span>
          <select data-slot="scaffold">${optList(a.scaffolds, sel.scaffold, ampLabel)}</select>
        </label>
        <label class="bfield"><span>曲柄 Brace（供能 / 暴击 / 触发加成）</span>
          <select data-slot="brace">${optList(a.braces, sel.brace, (p) => `${ampLabel(p)}${p.effect ? " — " + p.effect : ""}`)}</select>
        </label>`;
      result = ampResult();
    }

    let resHtml;
    if (!result) {
      resHtml = `<div class="bresult"><div class="empty">请选择部件</div></div>`;
    } else if (result.kind === "amp") {
      resHtml = `<div class="bresult">
        <div class="bresult-head">
          <div>
            <div class="bresult-title">增幅器 <span class="amp-code">${esc(result.code)}</span></div>
            <div class="bresult-sub">${esc(result.subtitle)}</div>
          </div>
          <div class="bresult-tags">${result.tags.map((t) => `<span class="tag gold">${esc(t)}</span>`).join("")}</div>
        </div>
        <div class="bstats-block">
          <h5>主射击 · ${esc(result.prism.zh)}</h5>
          <p class="bresult-desc">${esc(result.prism.desc || "")}</p>
          ${statsGrid(result.primaryRows)}
        </div>
        <div class="bstats-block">
          <h5>副射击（Alt-fire）· ${esc(result.scaffold.zh)}</h5>
          <p class="bresult-desc">${esc(result.scaffold.desc || "")}</p>
          ${statsGrid(result.altRows)}
        </div>
        <div class="bstats-block">
          <h5>供能与曲柄 · ${esc(result.brace.zh)}</h5>
          ${statsGrid(result.energyRows)}
        </div>
        <div class="bresult-actions"><button type="button" class="btn" id="btnSaveBuild">保存方案</button></div>
      </div>`;
    } else {
      resHtml = `<div class="bresult">
        <div class="bresult-head">
          <div>
            <div class="bresult-title">${esc(result.title)}</div>
            <div class="bresult-sub">${esc(result.sub || "")}</div>
          </div>
          <div class="bresult-tags">${result.tags.map((t) => `<span class="tag gold">${esc(t)}</span>`).join("")}</div>
        </div>
        ${result.desc ? `<p class="bresult-desc">${esc(result.desc)}</p>` : ""}
        ${statsGrid(result.stats)}
        ${result.notes ? `<p class="d-note">${esc(result.notes)}</p>` : ""}
        <div class="bresult-actions"><button type="button" class="btn" id="btnSaveBuild">保存方案</button></div>
      </div>`;
    }

    const saved = state.builds || [];
    const savedHtml = `<div class="saved-builds">
      <h4>已保存的方案 <span class="tag">${saved.length}</span></h4>
      ${saved.length ? saved.map((bd) => `<div class="bbuild">
        <div class="bbuild-main">
          <div class="bbuild-title">${esc(buildSavedTitle(bd.kind, bd.parts))}</div>
          <div class="bbuild-sub">${bd.kind === "kitgun" ? "组合枪" : bd.kind === "zaw" ? "组合刀" : "增幅器"} · ${esc(new Date(bd.savedAt).toLocaleString("zh-CN", { hour12: false }))}</div>
        </div>
        <div class="bbuild-actions">
          <button type="button" class="btn mini" data-build-act="load" data-id="${esc(bd.id)}">载入</button>
          <button type="button" class="btn mini ghost" data-build-act="del" data-id="${esc(bd.id)}">删除</button>
        </div>
      </div>`).join("") : `<div class="empty">还没有保存的方案。选好部件后点「保存方案」，方案会保存在这个浏览器里。</div>`}
    </div>`;

    el.innerHTML = `
      <div class="builder">
        <div class="builder-head">
          ${kindSeg}
          <span class="builder-hint">选三个部件预览属性与形态；满意后点「保存方案」</span>
        </div>
        <div class="builder-parts">${partsHtml}</div>
        ${resHtml}
        ${savedHtml}
      </div>`;
  }

  // ------------------------------------------------------------ 总渲染 & 事件

  // 只有武器大类（及全部装备）才显示「武器依赖树」分页
  const TREE_GROUPS = ["all", "primary", "secondary", "melee", "archgun", "archmelee"];
  const BUILDER_GROUPS = ["all", "modular", "amp"];

  function syncViewTabs() {
    const canTree = TREE_GROUPS.includes(state.group);
    const canBuilder = BUILDER_GROUPS.includes(state.group);
    const treeBtn = document.querySelector('#viewTabs button[data-v="tree"]');
    const builderBtn = document.querySelector('#viewTabs button[data-v="builder"]');
    if (treeBtn) treeBtn.hidden = !canTree;
    if (builderBtn) builderBtn.hidden = !canBuilder;
    if (state.view === "tree" && !canTree) state.view = "list";
    if (state.view === "builder" && !canBuilder) state.view = "list";
    const vt = $("#viewTabs");
    if (vt) vt.hidden = !(canTree || canBuilder);
    document.querySelectorAll("#viewTabs button").forEach((x) => x.classList.toggle("on", x.dataset.v === state.view));
  }

  function renderMain() {
    syncViewTabs();
    const view = state.view;
    $("#listView").hidden = view !== "list";
    $("#treeView").hidden = view !== "tree";
    $("#builderView").hidden = view !== "builder";
    $("#searchWrap").hidden = view === "builder";
    $("#filterSeg").hidden = view !== "list";
    $("#sortSel").hidden = view !== "list";
    $("#search").placeholder = view === "tree" ? "在依赖树中查找武器…" : "搜索中文名 / 英文名…";
    renderSubTabs();
    if (view === "list") renderList();
    else if (view === "tree") renderTree();
    else renderBuilder();
  }

  function refresh(opts) {
    const stats = computeStats();
    renderTop(stats);
    renderNav(stats);
    renderMain();
    renderDrawer();
  }

  function setStatus(id, s) {
    if (s === 0) delete state.status[id];
    else state.status[id] = s;
    saveStore();
    refresh();
  }

  function selectItem(id) {
    state.selected = id;
    renderDrawer();
    // 更新列表 / 依赖树里的选中态
    document.querySelectorAll(".row.sel").forEach((r) => r.classList.remove("sel"));
    const row = document.querySelector(`.row[data-id="${cssEsc(id)}"]`);
    if (row) row.classList.add("sel");
    document.querySelectorAll(".tnode.sel").forEach((n) => n.classList.remove("sel"));
    const tn = document.querySelector(`.tnode[data-open="${cssEsc(id)}"]`);
    if (tn) tn.classList.add("sel");
  }

  function closeDrawer() {
    state.selected = null;
    renderDrawer();
    document.querySelectorAll(".row.sel").forEach((r) => r.classList.remove("sel"));
    document.querySelectorAll(".tnode.sel").forEach((n) => n.classList.remove("sel"));
  }

  function cssEsc(s) {
    if (window.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/["\\]/g, "\\$&");
  }

  function bindEvents() {
    // 侧栏分组
    $("#groupNav").addEventListener("click", (e) => {
      const b = e.target.closest(".gnav");
      if (!b) return;
      state.group = b.dataset.g;
      state.sub = null;
      refresh();
      window.scrollTo({ top: 0 });
    });

    // 页内子分类 Tab
    $("#subTabs").addEventListener("click", (e) => {
      const b = e.target.closest(".sub-tab");
      if (!b) return;
      state.sub = b.dataset.sub || null;
      renderMain();
    });

    // 筛选
    $("#filterSeg").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-f]");
      if (!b) return;
      state.filter = b.dataset.f;
      document.querySelectorAll("#filterSeg button").forEach((x) => x.classList.toggle("on", x === b));
      renderMain();
    });

    // 搜索
    let tId = null;
    $("#search").addEventListener("input", (e) => {
      clearTimeout(tId);
      const v = e.target.value;
      tId = setTimeout(() => {
        state.q = v;
        if (state.view === "tree") treeSearch(true);
        else {
          if (state.view === "list" && v.trim() && state.sub) state.sub = null;
          renderMain();
        }
      }, 120);
    });

    // 排序
    $("#sortSel").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderMain();
    });

    // 视图切换
    $("#viewTabs").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-v]");
      if (!b) return;
      state.view = b.dataset.v;
      document.querySelectorAll("#viewTabs button").forEach((x) => x.classList.toggle("on", x === b));
      renderMain();
      if (state.view === "tree" && state.q.trim()) treeSearch(true);
    });

    // 依赖树工具栏 / 画布缩放
    $("#treeView").addEventListener("click", (e) => {
      const copyBtn = e.target.closest("#btnCopyMats");
      if (copyBtn) {
        e.stopPropagation();
        copyText(materialText(materialList())).then(() => {
          const old = copyBtn.textContent;
          copyBtn.textContent = "已复制 ✓";
          setTimeout(() => { copyBtn.textContent = old; }, 1200);
        }).catch(() => { /* ignore */ });
        return;
      }
      const panelBtn = e.target.closest("#btnMatPanel");
      if (panelBtn) {
        e.stopPropagation();
        state.tv.panelOpen = !state.tv.panelOpen;
        const panel = document.getElementById("matPanel");
        if (panel) panel.hidden = !state.tv.panelOpen;
        const totalQty = materialList().reduce((s, m) => s + m.qty, 0);
        panelBtn.textContent = state.tv.panelOpen ? "收起清单" : `制作清单 (${totalQty} 把)`;
        return;
      }
      const open = e.target.closest("[data-open]");
      if (open && !e.target.closest("#treeCanvas")) {
        e.stopPropagation();
        selectItem(open.getAttribute("data-open"));
        return;
      }
      const mb = e.target.closest("#treeModeSeg button");
      if (mb) {
        const m = mb.dataset.m;
        if (state.tv.mode !== m) {
          state.tv.mode = m;
          state.tv.inited = false;
          state.tv.tx = 0; state.tv.ty = 0;
          renderTree();
        }
        return;
      }
      const zb = e.target.closest(".zoom-ctl button");
      if (zb) zoomAction(zb.dataset.z);
    });
    $("#treeView").addEventListener("change", (e) => {
      if (e.target.id === "chkDim") {
        state.tv.dim = e.target.checked;
        const cv = document.getElementById("treeCanvas");
        if (cv) cv.classList.toggle("dim-done", state.tv.dim);
      }
    });

    // 组合器：切换类型 / 改部件 / 保存 / 载入 / 删除
    $("#builderView").addEventListener("change", (e) => {
      const sel = e.target.closest("select[data-slot]");
      if (!sel) return;
      state.builder[state.builder.kind][sel.dataset.slot] = sel.value;
      renderBuilder();
    });
    $("#builderView").addEventListener("click", (e) => {
      const kb = e.target.closest("#builderKindSeg button");
      if (kb) {
        state.builder.kind = kb.dataset.k;
        renderBuilder();
        return;
      }
      const saveBtn = e.target.closest("#btnSaveBuild");
      if (saveBtn) {
        saveCurrentBuild(saveBtn);
        return;
      }
      const act = e.target.closest("[data-build-act]");
      if (act) {
        const bd = state.builds.find((x) => x.id === act.dataset.id);
        if (!bd) return;
        if (act.dataset.buildAct === "load") {
          state.builder.kind = bd.kind;
          Object.assign(state.builder[bd.kind], bd.parts);
          renderBuilder();
        } else if (act.dataset.buildAct === "del") {
          state.builds = state.builds.filter((x) => x.id !== bd.id);
          saveBuilds();
          renderBuilder();
        }
      }
    });

    // 列表点击（状态按钮 / 依赖 chip / 行）
    $("#listView").addEventListener("click", (e) => {
      const segBtn = e.target.closest(".status-seg button");
      if (segBtn) {
        e.stopPropagation();
        const seg = segBtn.closest(".status-seg");
        setStatus(seg.dataset.id, Number(segBtn.dataset.s));
        return;
      }
      const chip = e.target.closest("[data-open]");
      if (chip) {
        e.stopPropagation();
        selectItem(chip.dataset.open);
        return;
      }
      const row = e.target.closest(".row");
      if (row) selectItem(row.dataset.id);
    });

    // 抽屉点击
    $("#drawer").addEventListener("click", (e) => {
      if (e.target.closest("#drawerClose")) { closeDrawer(); return; }
      const segBtn = e.target.closest(".d-status button");
      if (segBtn) {
        const seg = segBtn.closest(".d-status");
        setStatus(seg.dataset.id, Number(segBtn.dataset.s));
        return;
      }
      const open = e.target.closest("[data-open]");
      if (open) { selectItem(open.dataset.open); return; }
    });
    $("#drawerBackdrop").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDrawer();
      if (e.key === "/" && document.activeElement !== $("#search")) {
        e.preventDefault();
        $("#search").focus();
      }
    });

    // 段位选择
    const sel = $("#mrSelect");
    let opts = `<option value="">未设置</option>`;
    for (let i = 1; i <= 30; i++) opts += `<option value="${i}">MR ${i}</option>`;
    for (let i = 1; i <= 6; i++) opts += `<option value="30.${i}">传奇 ${i}</option>`;
    sel.innerHTML = opts;
    sel.addEventListener("change", () => {
      state.mr = sel.value ? Number(sel.value) : null;
      saveStore();
      refresh();
    });

    // 导出
    $("#btnExport").addEventListener("click", () => {
      const payload = {
        app: "warframe-mastery-tracker",
        version: 1,
        exportedAt: new Date().toISOString(),
        mr: state.mr,
        status: state.status,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      const d = new Date();
      const pad = (x) => String(x).padStart(2, "0");
      a.href = URL.createObjectURL(blob);
      a.download = `warframe-mastery-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    // 导入
    $("#btnImport").addEventListener("click", () => $("#fileImport").click());
    $("#fileImport").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const d = JSON.parse(String(reader.result));
          let incoming = null, mr = null;
          if (d && typeof d === "object") {
            if (d.status && typeof d.status === "object") { incoming = d.status; mr = d.mr; }
            else incoming = d; // 兼容直接存 {id: status} 的格式
          }
          if (!incoming) throw new Error("格式不对");
          let count = 0;
          const next = {};
          for (const [id, s] of Object.entries(incoming)) {
            if (BY_ID.has(id) && (s === 1 || s === 2)) { next[id] = s; count++; }
          }
          if (!confirm(`将用导入的存档覆盖当前记录（约 ${count} 条已标记），确定吗？`)) return;
          state.status = next;
          if (typeof mr === "number" && mr >= 0) state.mr = mr;
          saveStore();
          $("#mrSelect").value = state.mr ? String(state.mr) : "";
          refresh();
          alert(`已导入 ${count} 条记录。`);
        } catch (err) {
          alert("导入失败：不是有效的存档 JSON 文件。");
        }
      };
      reader.readAsText(f);
      e.target.value = "";
    });

    // 清空
    $("#btnReset").addEventListener("click", () => {
      if (!confirm("清空本机所有精通记录？此操作不可撤销（除非你有导出的备份）。")) return;
      state.status = {};
      saveStore();
      refresh();
    });
  }

  // ------------------------------------------------------------ 启动

  loadStore();
  bindEvents();
  $("#mrSelect").value = state.mr == null ? "" : String(state.mr);
  refresh();
})();
