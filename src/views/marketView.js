const JUNK_SORTS = [
  ['dpp', '杜卡德/白金比'], ['median', '中位价'], ['wa', '加权均价'],
  ['volume', '成交量'], ['ducats', '杜卡德'], ['name', '名称'],
];
const VERDICTS = [
  ['tradable', '仅可交易'], ['coin', '币买更省'], ['plat', '白金更省'], ['even', '两者相当'], ['all', '全部'], ['unknown', '不可交易'],
];
const RELAY_ZH = {
  'Larunda Relay (Mercury)': '水星 · 拉伦达中继站',
  'Strata Relay (Earth)': '地球 · 斯特拉塔中继站',
  'Kronia Relay (Saturn)': '土星 · 克罗尼亚中继站',
  'Orcus Relay (Pluto)': '冥王星 · 奥克斯中继站',
  'Vesper Relay (Venus)': '金星 · 维斯珀中继站',
};
const localizeRelay = (loc) => RELAY_ZH[loc] || loc || '虚空中继站';
const VERDICT_CLASS = { coin: 'tag-pill--olive', plat: 'tag-pill--terracotta', even: 'tag-pill--amber', unknown: '' };
const PAGE_SIZE = 60;

export function createMarketView({ rootEl, market, assets, utils, onRefresh }) {
  const { escapeHtml, formatNumber, debounce, safeUrl } = utils;
  const st = { subtab: 'junk', tier: 'all', search: '', sort: 'dpp', order: 'desc', limit: PAGE_SIZE, baroRate: '', baroFilter: 'tradable', baroSearch: '' };
  let bound = false;

  const setSubtab = (tab) => { if (tab === 'junk' || tab === 'baro') st.subtab = tab; };

  function attachFallbacks(container) {
    container?.querySelectorAll('img[data-mkt-fb]').forEach((img) => assets.attachFallback(img, img.dataset.mktFb));
  }

  function renderJunkTable() {
    const slot = rootEl.querySelector('#junk-table-slot');
    const tiersSlot = rootEl.querySelector('#junk-tiers-slot');
    const snap = market.getJunkSnapshot();
    if (!slot || !snap) return;

    if (tiersSlot) {
      tiersSlot.innerHTML = (snap.tiers || []).map((t) => `
        <button type="button" class="tier-card${st.tier === t.key ? ' is-active' : ''}" data-tier="${escapeHtml(t.key)}">
          <div class="tier-card__head"><strong>${escapeHtml(t.name)}</strong><span class="tag-pill tag-pill--amber">${formatNumber(t.ducats)} 币</span></div>
          <div class="tier-card__price">${formatNumber(t.refPrice, 2)} p</div>
          <div class="tier-card__meta">低位 ${formatNumber(t.lowPrice, 2)}p · ${formatNumber(t.total)} 件 · 量 ${formatNumber(t.volume)}</div>
        </button>`).join('');
    }
    const filtered = market.filterJunk(snap, { tier: st.tier, search: st.search, sort: st.sort, order: st.order });
    const visible = filtered.items.slice(0, st.limit);
    const rowsHtml = visible.map((it) => `
      <tr>
        <td><div class="cell-item">
          <img src="${escapeHtml(assets.resolveMarketIcon(it))}" alt="${escapeHtml(it.zh || it.en)}" loading="lazy" data-mkt-fb="${escapeHtml(it.zh || it.en || 'Prime')}">
          <span><strong>${escapeHtml(it.zh || it.en)}</strong><div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(it.en || '')}</div></span>
        </div></td>
        <td><span class="tag-pill">${formatNumber(it.ducats)} 币</span></td>
        <td class="cell-mono">${formatNumber(it.median, 1)} p</td>
        <td class="cell-mono">${formatNumber(it.wa, 2)} p</td>
        <td class="cell-mono" style="color:var(--terracotta);">${formatNumber(it.dpp, 2)}</td>
        <td class="cell-mono">${formatNumber(it.volume)}</td>
      </tr>`).join('');
    const rem = filtered.items.length - visible.length;
    slot.innerHTML = `
      <div class="table-wrap"><table class="editorial-table">
        <thead><tr><th>部件名称</th><th>杜卡德</th><th>中位价</th><th>加权均价</th><th>币/白金比</th><th>成交量</th></tr></thead>
        <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">无匹配 Prime 部件</td></tr>'}</tbody>
      </table></div>
      ${rem > 0 ? `<div class="pager-bar"><button type="button" class="btn btn-amber" data-junk-more>加载更多（剩余 ${formatNumber(rem)} 条）</button><button type="button" class="btn" data-junk-all>显示全部 ${formatNumber(filtered.items.length)} 条</button></div>` : ''}`;
    attachFallbacks(slot);
  }

  function renderBaroTable() {
    const slot = rootEl.querySelector('#baro-table-slot');
    const pillsSlot = rootEl.querySelector('#baro-pills-slot');
    const baro = market.getBaroSnapshot();
    if (!slot || !baro) return;
    const numRate = Number(st.baroRate);
    const cmp = market.compareBaro(baro, { rate: Number.isFinite(numRate) && numRate > 0 ? numRate : null, auto: true });
    const needle = st.baroSearch.trim().toLowerCase();
    const rows = cmp.rows.filter((r) => (
      (st.baroFilter === 'all' || (st.baroFilter === 'tradable' ? r.tradable : r.conclusion === st.baroFilter))
      && (!needle || [r.zh, r.en, r.item].some((f) => String(f || '').toLowerCase().includes(needle)))
    ));
    if (pillsSlot) {
      pillsSlot.innerHTML = VERDICTS.map(([id, lbl]) => {
        const n = id === 'all' ? cmp.rows.length : (id === 'tradable' ? cmp.summary.tradable : cmp.summary[id] || 0);
        return `<button type="button" class="filter-pill${st.baroFilter === id ? ' is-active' : ''}" data-baro-filter="${id}">${escapeHtml(lbl)} (${n})</button>`;
      }).join('');
    }
    const rowsHtml = rows.map((r) => {
      const wfmHref = safeUrl(r.wfmUrl);
      return `
      <tr>
        <td><div class="cell-item">
          <img src="${escapeHtml(assets.resolveMarketIcon(r))}" alt="${escapeHtml(r.zh || r.en)}" loading="lazy" data-mkt-fb="${escapeHtml(r.zh || r.en || 'Baro')}">
          <span><strong>${escapeHtml(r.zh || r.en || r.item)}</strong>${r.tradable ? ' <span class="tag-pill tag-pill--olive">可交易</span>' : ''}<div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(r.en || '')}${r.marketNote ? ` · ${escapeHtml(r.marketNote)}` : ''}</div></span>
        </div></td>
        <td class="cell-mono">${formatNumber(r.ducats)} 币<div style="font-size:11px;color:var(--ink-muted);">${formatNumber(r.credits)} 星币</div></td>
        <td class="cell-mono">${r.coinCost != null ? `${formatNumber(r.coinCost, 1)} p` : '—'}</td>
        <td class="cell-mono">${r.platCost != null ? `${formatNumber(r.platCost, 1)} p` : '—'}</td>
        <td class="cell-mono">${r.criticalRate != null ? formatNumber(r.criticalRate, 2) : '—'}</td>
        <td><span class="tag-pill ${VERDICT_CLASS[r.conclusion] || ''}">${escapeHtml(r.conclusionLabel)}</span>${wfmHref ? ` <a class="btn btn-sm" style="margin-left:6px" href="${escapeHtml(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ''}</td>
      </tr>`;
    }).join('');
    slot.innerHTML = `
      <div class="table-wrap"><table class="editorial-table">
        <thead><tr><th>奸商商品</th><th>杜卡德 / 星币</th><th>币买折算</th><th>WFM 最低卖价</th><th>临界汇率</th><th>比价结论</th></tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">${(baro.inventory || []).length ? '无匹配奸商商品' : `虚空商人当前离港返航中，下期将抵达「${escapeHtml(localizeRelay(baro.location))}」，届时将自动同步全部可交易商品。`}</td></tr>`}</tbody>
      </table></div>`;
    attachFallbacks(slot);
  }

  function renderSubtabShell() {
    const body = rootEl.querySelector('#market-body');
    if (!body) return;
    if (st.subtab === 'junk') {
      if (!market.getJunkSnapshot()) { body.innerHTML = '<div class="empty-note">暂未加载 Prime 垃圾行情快照。</div>'; return; }
      body.innerHTML = `
        <div class="tier-grid" id="junk-tiers-slot"></div>
        <div class="filter-strip">
          <input type="search" class="search-input" id="junk-search" value="${escapeHtml(st.search)}" placeholder="搜索 Prime 部件中英文名（点击上方档位卡可筛选档位）…">
          <select class="select-input" id="junk-sort" aria-label="排序方式">${JUNK_SORTS.map(([id, l]) => `<option value="${id}" ${st.sort === id ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>
          <button type="button" class="btn btn-sm" id="junk-order-btn" data-junk-order>${st.order === 'desc' ? '降序 ↓' : '升序 ↑'}</button>
          <button type="button" class="btn btn-sm btn-amber" data-tier="all">全部档位</button>
        </div>
        <div id="junk-table-slot"></div>`;
      renderJunkTable();
    } else {
      const baro = market.getBaroSnapshot();
      const suggested = market.suggestedRate();
      if (!st.baroRate && suggested) st.baroRate = String(suggested);
      if (!baro) { body.innerHTML = '<div class="empty-note">暂未加载巴罗奸商库存快照。</div>'; return; }
      body.innerHTML = `
        <div class="rate-bar">
          <img src="${escapeHtml(assets.resolveIcon('baro-prism'))}" alt="巴罗" width="26" height="26">
          <strong>虚空商人巴罗 · ${escapeHtml(localizeRelay(baro.location))}</strong>
          <label style="display:inline-flex;align-items:center;gap:6px;margin-left:auto;">
            <span>换算汇率（币 / 1白金）</span>
            <input type="number" step="0.1" min="0.1" class="rate-input" id="baro-rate-input" value="${escapeHtml(st.baroRate)}">
          </label>
          <button type="button" class="btn btn-sm btn-amber" data-apply-gold-rate ${suggested ? '' : 'disabled'}>一键套用金垃圾汇率${suggested ? ` (${formatNumber(suggested, 2)})` : ''}</button>
        </div>
        <div class="filter-strip">
          <input type="search" class="search-input" id="baro-search" value="${escapeHtml(st.baroSearch)}" placeholder="搜索奸商库存物品名…">
          <div class="pill-group" id="baro-pills-slot"></div>
        </div>
        <div id="baro-table-slot"></div>`;
      renderBaroTable();
    }
  }

  const onJunkSearch = debounce((v) => { st.search = v; st.limit = PAGE_SIZE; renderJunkTable(); }, 160);
  const onBaroSearch = debounce((v) => { st.baroSearch = v; renderBaroTable(); }, 160);

  function render() {
    const junk = market.getJunkSnapshot();
    const baro = market.getBaroSnapshot();
    const suggested = market.suggestedRate(junk);
    rootEl.innerHTML = `
      <section data-view="market">
        <div class="bazaar-banner">
          <img class="bazaar-banner__img" src="${escapeHtml(assets.resolveGenerated('hero-solaris-bazaar'))}" alt="虚空市集横幅">
          <div class="bazaar-banner__scrim"></div>
          <div class="bazaar-banner__inner">
            <div>
              <span class="hero-kicker">VOID BAZAAR &amp; EXCHANGE</span>
              <h2>虚空市集 · Prime 垃圾五档行情与巴罗比价</h2>
              <p>收录 ${formatNumber(junk?.items?.length || 0)} 件 Prime 垃圾与 ${formatNumber(baro?.inventory?.length || 0)} 件奸商库存${suggested ? ` · 当前金垃圾参考汇率 ${formatNumber(suggested, 2)} 杜卡德/白金` : ''}</p>
            </div>
            <div class="pill-group">
              <button type="button" class="btn ${st.subtab === 'junk' ? 'btn-primary' : ''}" data-mkt-tab="junk">Prime 垃圾行情</button>
              <button type="button" class="btn ${st.subtab === 'baro' ? 'btn-primary' : ''}" data-mkt-tab="baro">巴罗奸商比价</button>
              <button type="button" class="btn btn-amber" data-mkt-refresh>刷新数据</button>
            </div>
          </div>
        </div>
        <div id="market-body"></div>
      </section>`;
    renderSubtabShell();

    if (bound) return;
    bound = true;
    rootEl.addEventListener('input', (e) => {
      if (!rootEl.querySelector('[data-view="market"]')) return;
      if (e.target.id === 'junk-search') onJunkSearch(e.target.value);
      else if (e.target.id === 'baro-search') onBaroSearch(e.target.value);
      else if (e.target.id === 'baro-rate-input') { st.baroRate = e.target.value; renderBaroTable(); }
    });
    rootEl.addEventListener('change', (e) => { if (e.target.id === 'junk-sort') { st.sort = e.target.value; renderJunkTable(); } });
    rootEl.addEventListener('click', (e) => {
      if (!rootEl.querySelector('[data-view="market"]')) return;
      const tab = e.target.closest('[data-mkt-tab]');
      if (tab) { st.subtab = tab.dataset.mktTab; render(); return; }
      if (e.target.closest('[data-mkt-refresh]')) { onRefresh?.(); return; }
      const tier = e.target.closest('[data-tier]');
      if (tier) { st.tier = tier.dataset.tier === 'all' ? 'all' : (st.tier === tier.dataset.tier ? 'all' : tier.dataset.tier); st.limit = PAGE_SIZE; renderJunkTable(); return; }
      if (e.target.closest('[data-junk-order]')) {
        st.order = st.order === 'desc' ? 'asc' : 'desc';
        const btn = rootEl.querySelector('#junk-order-btn');
        if (btn) btn.textContent = st.order === 'desc' ? '降序 ↓' : '升序 ↑';
        renderJunkTable();
        return;
      }
      if (e.target.closest('[data-junk-more]')) { st.limit += PAGE_SIZE; renderJunkTable(); return; }
      if (e.target.closest('[data-junk-all]')) { st.limit = 1000; renderJunkTable(); return; }
      if (e.target.closest('[data-apply-gold-rate]')) {
        const r = market.suggestedRate();
        if (r) {
          st.baroRate = String(r);
          const inp = rootEl.querySelector('#baro-rate-input');
          if (inp) inp.value = st.baroRate;
          renderBaroTable();
        }
        return;
      }
      const bf = e.target.closest('[data-baro-filter]');
      if (bf) { st.baroFilter = bf.dataset.baroFilter; renderBaroTable(); }
    });
  }

  return { render, setSubtab };
}
