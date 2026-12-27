const TIER_LABELS = { gold: '金垃圾', 'gold-': '假金', silver: '银垃圾', 'silver-': '假银', bronze: '铜垃圾' };
const CONCLUSION_BADGE = { coin: 'badge-done', plat: 'badge-amber', even: 'badge-info', unknown: 'badge-neutral' };
const PAGE_SIZE = 60;

export function createMarketWikiView({
  el, market, assets, utils, onSelectMarket, onNavigate,
}) {
  const { escapeHtml, formatNumber, safeUrl } = utils;
  const junkState = { tier: 'all', search: '', sort: 'dpp', order: 'desc', page: 1 };
  const baroState = { search: '', conclusion: 'tradable', customRate: null, auto: true };
  let activeTab = 'junk';
  let rowIndex = new Map();

  function renderJunk() {
    const snap = market.getJunkSnapshot();
    if (!snap) return '<div class="wiki-card"><div class="loading-state">暂未获取到 Prime 垃圾行情数据</div></div>';
    const filtered = market.filterJunk(snap, junkState);
    const totalPages = Math.max(1, Math.ceil(filtered.items.length / PAGE_SIZE));
    junkState.page = Math.min(junkState.page, totalPages);
    const start = (junkState.page - 1) * PAGE_SIZE;
    const pageRows = filtered.items.slice(start, start + PAGE_SIZE);
    rowIndex = new Map();

    const tierCards = (snap.tiers || []).map((t) => `
      <button type="button" class="tier-card${junkState.tier === t.key ? ' active' : ''}" data-tier="${escapeHtml(t.key)}">
        <div class="tier-name"><span>${escapeHtml(t.name)}</span><span class="mono">${t.ducats}币</span></div>
        <div class="tier-price">${t.refPrice ?? '—'}p</div>
        <div class="tier-meta">低位 ${t.lowPrice ?? '—'}p · 量 ${formatNumber(t.volume)}</div>
      </button>`).join('');

    const tbody = pageRows.length ? pageRows.map((item, idx) => {
      const k = `j:${start + idx}`;
      rowIndex.set(k, { kind: 'junk', data: item });
      return `<tr class="clickable" data-mkt-key="${k}">
        <td><div class="item-cell">
          <img class="item-thumb" data-mkt-thumb="${k}" src="${escapeHtml(assets.resolveMarketIcon(item))}" alt="" loading="lazy">
          <div><div class="item-name-zh">${escapeHtml(item.zh || item.en)}</div><div class="item-name-en">${escapeHtml(item.en || '')}</div></div>
        </div></td>
        <td><span class="badge badge-amber">${escapeHtml(TIER_LABELS[item.tier] || item.tier)}</span></td>
        <td class="num-col">${formatNumber(item.ducats)}</td>
        <td class="num-col">${item.wa ?? '—'}p</td>
        <td class="num-col">${item.median ?? '—'}p</td>
        <td class="num-col">${formatNumber(item.volume)}</td>
        <td class="num-col"><strong>${item.dpp ?? '—'}</strong></td>
      </tr>`;
    }).join('') : '<tr><td colspan="7" class="loading-state">没有匹配的 Prime 部件</td></tr>';

    return `
      <div class="tier-grid">${tierCards}</div>
      <div class="toolbar">
        <input type="search" data-mkt-jsearch value="${escapeHtml(junkState.search)}" placeholder="搜索 605 件 Prime 部件中英文名…">
        <select data-mkt-jsort aria-label="排序方式">
          <option value="dpp"${junkState.sort === 'dpp' ? ' selected' : ''}>按杜卡德/白金比</option>
          <option value="wa"${junkState.sort === 'wa' ? ' selected' : ''}>按 48h 均价</option>
          <option value="median"${junkState.sort === 'median' ? ' selected' : ''}>按中位价</option>
          <option value="volume"${junkState.sort === 'volume' ? ' selected' : ''}>按成交量</option>
          <option value="ducats"${junkState.sort === 'ducats' ? ' selected' : ''}>按杜卡德</option>
          <option value="name"${junkState.sort === 'name' ? ' selected' : ''}>按名称</option>
        </select>
        <button type="button" class="btn" data-mkt-jorder>${junkState.order === 'desc' ? '降序 ↓' : '升序 ↑'}</button>
        ${junkState.tier !== 'all' ? '<button type="button" class="btn btn-soft" data-tier="all">重置五档</button>' : ''}
      </div>
      <section class="wiki-card">
        <div class="table-wrap"><table class="wiki-table">
          <thead><tr><th>Prime 部件</th><th>档位</th><th class="num-col">杜卡德</th><th class="num-col">小时均价</th><th class="num-col">中位价</th><th class="num-col">成交量</th><th class="num-col">杜卡德/白金</th></tr></thead>
          <tbody>${tbody}</tbody>
        </table></div>
        <div class="pager-bar">
          <span>参考推荐汇率 <strong class="mono">${snap.suggestedRate ?? '—'}</strong> 币/白金 · 显示 ${filtered.items.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, filtered.items.length)} / ${filtered.items.length}</span>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn" data-mkt-page="${junkState.page - 1}"${junkState.page <= 1 ? ' disabled' : ''}>上一页</button>
            <span class="mono" style="line-height:32px">${junkState.page}/${totalPages}</span>
            <button type="button" class="btn" data-mkt-page="${junkState.page + 1}"${junkState.page >= totalPages ? ' disabled' : ''}>下一页</button>
          </div>
        </div>
      </section>`;
  }

  function renderBaro() {
    const baro = market.getBaroSnapshot();
    if (!baro) return '<div class="wiki-card"><div class="loading-state">暂未获取到巴罗虚空商人库存</div></div>';
    const junk = market.getJunkSnapshot();
    const suggested = market.suggestedRate(junk) || 7.5;
    const rateVal = baroState.auto ? suggested : (baroState.customRate || suggested);
    const cmp = market.compareBaro(baro, { rate: rateVal, junkSnapshot: junk, auto: baroState.auto });
    const needle = baroState.search.trim().toLowerCase();
    const rows = cmp.rows.filter((r) => {
      if (baroState.conclusion === 'tradable' && !r.tradable) return false;
      if (baroState.conclusion !== 'all' && baroState.conclusion !== 'tradable' && r.conclusion !== baroState.conclusion) return false;
      if (!needle) return true;
      return [r.zh, r.en, r.item].some((v) => String(v || '').toLowerCase().includes(needle));
    });
    rowIndex = new Map();

    const tbody = rows.length ? rows.map((r, idx) => {
      const k = `b:${idx}`;
      rowIndex.set(k, { kind: 'baro', data: r });
      const wfmHref = safeUrl(r.wfmUrl);
      return `<tr class="clickable" data-mkt-key="${k}">
        <td><div class="item-cell">
          <img class="item-thumb" data-mkt-thumb="${k}" src="${escapeHtml(assets.resolveMarketIcon(r))}" alt="" loading="lazy">
          <div><div class="item-name-zh">${escapeHtml(r.zh || r.en || r.item)}${r.tradable ? ' <span class="badge badge-done" style="font-size:10px">可交易</span>' : ''}</div><div class="item-name-en">${escapeHtml(r.en || '')}</div></div>
        </div></td>
        <td class="num-col">${formatNumber(r.ducats)}</td>
        <td class="num-col">${r.coinCost != null ? `${formatNumber(r.coinCost, 1)}p` : '—'}</td>
        <td class="num-col">${r.platCost != null ? `${formatNumber(r.platCost, 1)}p` : '—'}</td>
        <td class="num-col">${r.criticalRate != null ? formatNumber(r.criticalRate, 2) : '—'}</td>
        <td><span class="badge ${CONCLUSION_BADGE[r.conclusion] || 'badge-neutral'}">${escapeHtml(r.conclusionLabel)}</span>${wfmHref ? ` <a class="btn" style="padding:2px 7px;font-size:11px;margin-left:4px" href="${escapeHtml(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ''}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" class="loading-state">没有匹配的巴罗商品</td></tr>';

    return `
      <div class="rate-bar">
        <img class="cycle-icon" src="${escapeHtml(assets.resolveIcon('baro-prism'))}" alt="">
        <div style="flex:1;min-width:200px">
          <div style="font-size:13px;font-weight:700;color:var(--accent-ink)">巴罗 · ${escapeHtml(baro.location || '中继站')} ${baro.active ? '（在站）' : '（已离站/上次清单）'}</div>
          <div style="font-size:12px;color:var(--ink-muted)">当前对比汇率：<strong class="mono">${cmp.rate ?? suggested}</strong> 杜卡德/白金（高于临界汇率则币买更省）</div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px">
          <span>汇率</span>
          <input class="rate-slider" type="range" min="3" max="20" step="0.1" value="${escapeHtml(rateVal)}" data-rate-slider>
          <input type="number" min="1" max="50" step="0.1" value="${escapeHtml(rateVal)}" data-rate-input style="width:72px;height:30px;padding:0 6px;border:1px solid var(--border-strong);border-radius:6px;background:#fff">
        </label>
        <button type="button" class="btn${baroState.auto ? ' btn-primary' : ''}" data-rate-auto>推荐 (${suggested})</button>
      </div>
      <div class="toolbar">
        <input type="search" data-mkt-bsearch value="${escapeHtml(baroState.search)}" placeholder="搜索巴罗库存商品…">
        <select data-mkt-bconc aria-label="按比价结论筛选">
          <option value="tradable"${baroState.conclusion === 'tradable' ? ' selected' : ''}>仅可交易 (${cmp.summary.tradable})</option>
          <option value="coin"${baroState.conclusion === 'coin' ? ' selected' : ''}>币买更省 (${cmp.summary.coin})</option>
          <option value="plat"${baroState.conclusion === 'plat' ? ' selected' : ''}>白金更省 (${cmp.summary.plat})</option>
          <option value="all"${baroState.conclusion === 'all' ? ' selected' : ''}>全部库存 (${cmp.rows.length})</option>
          <option value="unknown"${baroState.conclusion === 'unknown' ? ' selected' : ''}>不可交易 (${cmp.summary.unknown})</option>
        </select>
      </div>
      <section class="wiki-card">
        <div class="table-wrap"><table class="wiki-table">
          <thead><tr><th>巴罗商品</th><th class="num-col">杜卡德</th><th class="num-col">折算白金</th><th class="num-col">WFM 最低卖</th><th class="num-col">临界汇率</th><th>比价结论</th></tr></thead>
          <tbody>${tbody}</tbody>
        </table></div>
      </section>`;
  }

  function render(tab = 'junk') {
    activeTab = tab;
    const subLabel = activeTab === 'baro' ? '奸商汇率比价' : '垃圾五档速查表';
    el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑">
        <button type="button" data-mbc='{"section":"overview"}'>日冕秘典</button><span>/</span>
        <span>Prime 经济与巴罗</span><span>/</span><strong>${subLabel}</strong>
      </nav>
      <div class="page-head">
        <div><h1>${subLabel}</h1><p class="page-head-sub">实时杜卡德收益评估与巴罗虚空商人汇率比价表，点击任意行查看详情</p></div>
      </div>
      <div class="subtabs">
        <button type="button" class="subtab-btn${activeTab === 'junk' ? ' active' : ''}" data-mtab="junk">垃圾五档速查表</button>
        <button type="button" class="subtab-btn${activeTab === 'baro' ? ' active' : ''}" data-mtab="baro">奸商汇率比价</button>
      </div>
      ${activeTab === 'baro' ? renderBaro() : renderJunk()}`;

    el.querySelectorAll('img[data-mkt-thumb]').forEach((img) => {
      const entry = rowIndex.get(img.dataset.mktThumb);
      if (entry) assets.attachFallback(img, entry.data.zh || entry.data.en || 'Market');
    });
  }

  function handleClick(ev) {
    const bc = ev.target.closest('[data-mbc]')?.dataset.mbc;
    if (bc) { try { onNavigate(JSON.parse(bc)); } catch { /* ignore */ } return; }
    const tab = ev.target.closest('[data-mtab]')?.dataset.mtab;
    if (tab) { onNavigate({ section: 'market', marketTab: tab }); return; }
    const tier = ev.target.closest('[data-tier]')?.dataset.tier;
    if (tier) { junkState.tier = junkState.tier === tier ? 'all' : tier; junkState.page = 1; render(activeTab); return; }
    if (ev.target.closest('[data-mkt-jorder]')) { junkState.order = junkState.order === 'desc' ? 'asc' : 'desc'; render(activeTab); return; }
    const pg = ev.target.closest('[data-mkt-page]');
    if (pg && !pg.disabled) { junkState.page = Math.max(1, Number(pg.dataset.mktPage)); render(activeTab); return; }
    if (ev.target.closest('[data-rate-auto]')) { baroState.auto = true; render(activeTab); return; }
    const key = ev.target.closest('[data-mkt-key]')?.dataset.mktKey;
    if (key && rowIndex.has(key)) onSelectMarket(rowIndex.get(key));
  }

  function handleInput(ev) {
    if (ev.target.matches('[data-mkt-jsearch]')) {
      junkState.search = ev.target.value; junkState.page = 1;
      const p = ev.target.selectionStart; render(activeTab);
      const n = el.querySelector('[data-mkt-jsearch]'); if (n) { n.focus(); n.setSelectionRange(p, p); }
    } else if (ev.target.matches('[data-mkt-bsearch]')) {
      baroState.search = ev.target.value;
      const p = ev.target.selectionStart; render(activeTab);
      const n = el.querySelector('[data-mkt-bsearch]'); if (n) { n.focus(); n.setSelectionRange(p, p); }
    } else if (ev.target.matches('[data-rate-slider], [data-rate-input]')) {
      const v = Number(ev.target.value);
      if (Number.isFinite(v) && v > 0) {
        baroState.auto = false; baroState.customRate = v;
        const isSlider = ev.target.matches('[data-rate-slider]');
        render(activeTab);
        const focusEl = el.querySelector(isSlider ? '[data-rate-slider]' : '[data-rate-input]');
        if (focusEl && !isSlider) focusEl.focus();
      }
    }
  }

  function handleChange(ev) {
    if (ev.target.matches('[data-mkt-jsort]')) { junkState.sort = ev.target.value; junkState.page = 1; render(activeTab); }
    if (ev.target.matches('[data-mkt-bconc]')) { baroState.conclusion = ev.target.value; render(activeTab); }
  }

  return { render, handleClick, handleInput, handleChange };
}
