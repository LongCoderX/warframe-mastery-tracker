const ICONS = {
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  exp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
  imp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
  panel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>',
};

const matchText = (fields, q) => fields.some((v) => String(v || '').toLowerCase().includes(q));

export function createTopSearchView({
  el, mastery, quests, market, assets, utils,
  onSelectHit, onImportResult, onToggleSidebar, onToggleInspector, onToast,
}) {
  const { escapeHtml, formatNumber, debounce } = utils;
  let query = '';
  let dropdownOpen = false;
  let hitsMap = new Map();

  function updateMr() {
    const s = mastery.getStats();
    const pct = s.total ? Math.round((s.mastered / s.total) * 100) : 0;
    const pill = el.querySelector('[data-role="mr-pill"]');
    if (!pill) return;
    pill.innerHTML = `<span class="hdr-mr-label">${escapeHtml(s.mrLabel)}</span>
      <span class="hdr-mr-track"><i class="hdr-mr-fill" style="width:${pct}%"></i></span>
      <span class="hdr-mr-sub mono">${s.mastered}/${s.total}</span>`;
  }

  function collectHits(term) {
    const q = term.trim().toLowerCase();
    if (!q) return [];
    const groups = [];
    const pushGroup = (label, list, limit, mapper) => {
      if (list.length) groups.push({ label, total: list.length, rows: list.slice(0, limit).map(mapper) });
    };
    pushGroup('军械库装备', mastery.items.filter((i) => matchText([i.name, i.en, i.type, i.sub], q)), 6, (item) => ({
      key: `item:${item.id}`, kind: 'item', data: item, title: item.name,
      sub: `${item.en || ''} · ${item.type || ''} · MR ${item.mr || 0}`,
      thumb: assets.resolveItemIcon(item), fallback: item,
    }));
    pushGroup('系列任务', quests.quests.filter((x) => matchText([x.name, x.en, x.desc], q)), 4, (quest) => ({
      key: `quest:${quest.id}`, kind: 'quest', data: quest, title: quest.name,
      sub: `${quest.en || ''} · ${quest.cat}`, thumb: assets.resolveIcon('solrelay-mark'), fallback: quest.name,
    }));
    const junk = market.getJunkSnapshot()?.items || [];
    pushGroup('Prime 垃圾部件', junk.filter((j) => matchText([j.zh, j.en, j.rootZh], q)), 4, (j) => ({
      key: `junk:${j.slug || j.id}`, kind: 'junk', data: j, title: j.zh || j.en,
      sub: `${j.ducats} 杜卡德 · 均价 ${j.wa ?? '—'}p · ${j.dpp ?? '—'} 币/白金`,
      thumb: assets.resolveMarketIcon(j), fallback: j.rootZh || j.zh,
    }));
    const baro = market.getBaroSnapshot()?.inventory || [];
    pushGroup('巴罗虚空商人', baro.filter((b) => matchText([b.zh, b.en, b.item], q)), 4, (b, idx) => ({
      key: `baro:${b.slug || b.uniqueName || idx}`, kind: 'baro', data: b, title: b.zh || b.en || b.item,
      sub: `${formatNumber(b.ducats)} 杜卡德 · WFM ${b.market?.lowestSell ?? '不可交易'}p`,
      thumb: assets.resolveMarketIcon(b), fallback: b.zh || b.item,
    }));
    const m3d = assets.get3dCatalog().filter((m) => matchText([m.nameZh, m.nameEn, m.category, m.desc], q));
    pushGroup('3D 器物档案', m3d, 3, (m) => ({
      key: `model3d:${m.id}`, kind: 'model3d', data: m, title: m.nameZh,
      sub: `${m.nameEn} · ${m.category}`, thumb: m.previewUrl, fallback: m.nameZh,
    }));
    return groups;
  }

  function renderDropdown() {
    const drop = el.querySelector('[data-role="cmd-drop"]');
    const clearBtn = el.querySelector('[data-act="clear"]');
    if (!drop) return;
    if (clearBtn) clearBtn.hidden = !query;
    if (!dropdownOpen || !query.trim()) { drop.hidden = true; return; }
    const groups = collectHits(query);
    hitsMap = new Map();
    if (!groups.length) {
      drop.innerHTML = `<div class="cmd-empty">未找到与「${escapeHtml(query)}」匹配的百科条目</div>`;
      drop.hidden = false;
      return;
    }
    drop.innerHTML = groups.map((g) => `
      <div class="cmd-group-title"><span>${escapeHtml(g.label)}</span><span class="mono">${g.total} 条命中</span></div>
      ${g.rows.map((r) => {
        hitsMap.set(r.key, r);
        return `<button type="button" class="cmd-hit" data-hit-key="${escapeHtml(r.key)}" role="option">
          <img class="cmd-hit-thumb" src="${escapeHtml(r.thumb)}" alt="" loading="lazy">
          <span class="cmd-hit-main">
            <span class="cmd-hit-name">${escapeHtml(r.title)}</span>
            <span class="cmd-hit-meta">${escapeHtml(r.sub)}</span>
          </span>
        </button>`;
      }).join('')}`).join('');
    drop.querySelectorAll('.cmd-hit').forEach((btn) => {
      const hit = hitsMap.get(btn.dataset.hitKey);
      const img = btn.querySelector('img');
      if (hit && img) assets.attachFallback(img, hit.fallback);
    });
    drop.hidden = false;
  }

  el.innerHTML = `
    <button type="button" class="btn btn-icon mobile-only mobile-menu-btn" data-act="menu" aria-label="展开目录">${ICONS.menu}</button>
    <div class="hdr-brand">
      <img class="hdr-logo" src="${escapeHtml(assets.resolveIcon('solrelay-mark'))}" alt="日冕秘典">
      <div class="hdr-title-wrap">
        <span class="hdr-title">日冕秘典 · Heliodex</span>
        <span class="hdr-sub">暖阳中继站 · 百科方案</span>
      </div>
    </div>
    <div class="cmd-search-wrap" data-role="search-wrap">
      <div class="cmd-search-box">
        ${ICONS.search}
        <input type="search" class="cmd-search-input" data-role="cmd-input"
          placeholder="跨库检索 824 装备、48 任务、Prime 行情、巴罗商品…" aria-label="全局跨库检索" autocomplete="off">
        <button type="button" class="cmd-clear-btn" data-act="clear" hidden aria-label="清除搜索">✕</button>
        <span class="kbd-badge" aria-hidden="true">/</span>
      </div>
      <div class="cmd-dropdown" data-role="cmd-drop" hidden role="listbox"></div>
    </div>
    <div class="hdr-right">
      <div class="hdr-mr" data-role="mr-pill" title="基于已精通装备折算的段位进度"></div>
      <button type="button" class="btn" data-act="export" title="导出进度 JSON">${ICONS.exp}<span>导出</span></button>
      <button type="button" class="btn" data-act="import" title="导入进度 JSON">${ICONS.imp}<span>导入</span></button>
      <input type="file" data-role="import-file" accept=".json,application/json" hidden>
      <a class="btn btn-soft" href="../index.html">${ICONS.back}<span>评选大厅</span></a>
      <button type="button" class="btn btn-icon mobile-only mobile-insp-btn" data-act="inspector" aria-label="打开详情栏">${ICONS.panel}</button>
    </div>`;

  const input = el.querySelector('[data-role="cmd-input"]');
  const fileInput = el.querySelector('[data-role="import-file"]');
  const debounced = debounce(() => { dropdownOpen = true; renderDropdown(); }, 100);
  input.addEventListener('input', () => { query = input.value; debounced(); });
  input.addEventListener('focus', () => { if (query.trim()) { dropdownOpen = true; renderDropdown(); } });

  el.addEventListener('click', (ev) => {
    const hitBtn = ev.target.closest('[data-hit-key]');
    if (hitBtn) {
      const hit = hitsMap.get(hitBtn.dataset.hitKey);
      dropdownOpen = false; renderDropdown();
      if (hit) onSelectHit(hit);
      return;
    }
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (act === 'clear') { query = ''; input.value = ''; dropdownOpen = false; renderDropdown(); input.focus(); }
    else if (act === 'menu') onToggleSidebar?.();
    else if (act === 'inspector') onToggleInspector?.();
    else if (act === 'export') {
      const url = URL.createObjectURL(new Blob([mastery.exportJSON()], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'heliodex-mastery.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast?.('已导出精通进度 JSON 存档', 'ok');
    } else if (act === 'import') { fileInput.value = ''; fileInput.click(); }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (file) onImportResult?.(mastery.importJSON(await file.text()));
  });

  document.addEventListener('click', (ev) => {
    if (dropdownOpen && !el.querySelector('[data-role="search-wrap"]')?.contains(ev.target)) {
      dropdownOpen = false; renderDropdown();
    }
  });

  document.addEventListener('keydown', (ev) => {
    const tag = document.activeElement?.tagName;
    if (ev.key === '/' && !ev.metaKey && !ev.ctrlKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
      ev.preventDefault(); input.focus(); input.select();
    } else if (ev.key === 'Escape' && dropdownOpen) {
      dropdownOpen = false; renderDropdown(); input.blur();
    }
  });

  updateMr();
  return { render: updateMr };
}
