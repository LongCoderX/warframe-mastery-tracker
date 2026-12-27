const TIER_LABELS = {
  gold: '金垃圾 100D',
  'gold-': '假金 65D',
  silver: '银垃圾 45D',
  'silver-': '假银 25D',
  bronze: '铜垃圾 15D',
};
const PAGE_SIZE = 50;

export function createMarketCardsView(deps) {
  const { market, assets, utils, getSnapshot, onNavigate } = deps;
  const esc = utils.escapeHtml;
  const junkState = { tier: 'all', search: '', sort: 'dpp', order: 'desc', limit: PAGE_SIZE };
  const baroState = { filter: 'tradable', search: '', rate: null };

  const attachFallbacks = (root) => {
    root.querySelectorAll('img[data-fb-mkt]').forEach((img) => assets.attachFallback(img, img.dataset.fbMkt));
  };

  function renderJunk(mountEl, junk) {
    const tiers = Array.isArray(junk?.tiers) ? junk.tiers : [];
    const filtered = market.filterJunk(junk, junkState);
    const visible = filtered.items.slice(0, junkState.limit);
    const rate = market.suggestedRate(junk);

    const tierCardsHtml = tiers.map((t) => `<button type="button" class="tier-card ${junkState.tier === t.key ? 'is-active' : ''}" data-junk-tier="${esc(t.key)}">
      <div style="font-size:12px;font-weight:700;color:var(--ink-sub)">${esc(t.name)} · ${t.ducats}D</div>
      <div class="tier-price mono">${utils.formatNumber(t.refPrice, 2)} P</div>
      <div class="section-sub mono" style="margin:2px 0 0;font-size:11px">低价 ${utils.formatNumber(t.lowPrice, 1)}P · 量 ${utils.formatNumber(t.volume)}</div>
    </button>`).join('');

    const rowsHtml = visible.map((item) => `<div class="market-row">
      <img class="rank-thumb" src="${esc(assets.resolveMarketIcon(item))}" alt="${esc(item.zh || item.en)}" data-fb-mkt="${esc(item.zh || item.en)}" loading="lazy" />
      <div class="rank-body">
        <div class="rank-title">${esc(item.zh || item.en)}</div>
        <div class="rank-meta"><span>${esc(item.en)}</span><span class="badge badge-muted">${esc(TIER_LABELS[item.tier] || item.tier)}</span></div>
      </div>
      <div class="market-metrics mono">
        <div class="metric-cell"><div class="metric-label">均价</div><div class="metric-val">${utils.formatNumber(item.wa, 1)}P</div></div>
        <div class="metric-cell"><div class="metric-label">中位</div><div class="metric-val">${utils.formatNumber(item.median, 1)}P</div></div>
        <div class="metric-cell"><div class="metric-label">成交量</div><div class="metric-val">${utils.formatNumber(item.volume)}</div></div>
        <span class="badge">${utils.formatNumber(item.dpp, 2)} D/P</span>
      </div>
    </div>`).join('');

    mountEl.innerHTML = `
      <section class="card toolbar">
        <div class="section-head" style="margin-bottom:0">
          <div><div class="section-kicker">PRIME JUNK MARKET · ${junk?.items?.length || 0} ITEMS</div><h1 class="section-title">Prime 垃圾五档行情看板</h1></div>
          <div class="tag-row"><span class="badge mono">金垃圾参考汇率 ${rate ? `${rate} D/P` : '—'}</span><button type="button" class="btn-pill" data-switch-mkt="baro">切换巴罗比价 →</button></div>
        </div>
        <div class="tier-strip">
          <button type="button" class="tier-card ${junkState.tier === 'all' ? 'is-active' : ''}" data-junk-tier="all">
            <div style="font-size:12px;font-weight:700;color:var(--ink-sub)">全部档位</div>
            <div class="tier-price mono">${junk?.items?.length || 0} 件</div>
            <div class="section-sub" style="margin:2px 0 0;font-size:11px">覆盖金/假金/银/假银/铜</div>
          </button>${tierCardsHtml}
        </div>
        <div class="filter-bar">
          <input type="search" id="junkSearch" class="input-box" placeholder="搜索部件中英文名或所属装备…" value="${esc(junkState.search)}" />
          <select id="junkSort" class="select-box" aria-label="排序字段">
            <option value="dpp" ${junkState.sort === 'dpp' ? 'selected' : ''}>性价比 (D/P)</option>
            <option value="wa" ${junkState.sort === 'wa' ? 'selected' : ''}>加权均价</option>
            <option value="median" ${junkState.sort === 'median' ? 'selected' : ''}>中位价</option>
            <option value="volume" ${junkState.sort === 'volume' ? 'selected' : ''}>成交量</option>
            <option value="name" ${junkState.sort === 'name' ? 'selected' : ''}>名称</option>
          </select>
          <button type="button" class="btn-ghost" id="junkOrderBtn">${junkState.order === 'desc' ? '降序 ↓' : '升序 ↑'}</button>
          <span class="section-sub mono" style="margin:0">显示 ${visible.length}/${filtered.visibleCount}</span>
        </div>
      </section>
      <section class="market-list">${rowsHtml || '<div class="card">没有匹配的 Prime 垃圾条目。</div>'}</section>
      ${filtered.visibleCount > visible.length ? `<div style="text-align:center"><button type="button" class="btn-pill" id="loadMoreJunk">加载更多（剩余 ${filtered.visibleCount - visible.length} 件）</button></div>` : ''}`;

    attachFallbacks(mountEl);
    const onSearch = utils.debounce((val) => {
      junkState.search = val; junkState.limit = PAGE_SIZE; renderJunk(mountEl, junk);
      const next = mountEl.querySelector('#junkSearch');
      if (next) { next.focus(); next.setSelectionRange(val.length, val.length); }
    }, 180);
    mountEl.querySelector('#junkSearch')?.addEventListener('input', (e) => onSearch(e.target.value));
    mountEl.querySelector('#junkSort')?.addEventListener('change', (e) => { junkState.sort = e.target.value; renderJunk(mountEl, junk); });
    mountEl.onclick = (event) => {
      const sw = event.target.closest('[data-switch-mkt]');
      if (sw) return onNavigate(sw.dataset.switchMkt);
      const tierBtn = event.target.closest('[data-junk-tier]');
      if (tierBtn) { junkState.tier = tierBtn.dataset.junkTier; junkState.limit = PAGE_SIZE; return renderJunk(mountEl, junk); }
      if (event.target.closest('#junkOrderBtn')) { junkState.order = junkState.order === 'desc' ? 'asc' : 'desc'; return renderJunk(mountEl, junk); }
      if (event.target.closest('#loadMoreJunk')) { junkState.limit += PAGE_SIZE; renderJunk(mountEl, junk); }
    };
  }

  function renderBaro(mountEl, baro, junk) {
    const suggested = market.suggestedRate(junk) || 7.5;
    const activeRate = Number(baroState.rate) > 0 ? Number(baroState.rate) : suggested;
    const compared = market.compareBaro(baro, { rate: activeRate, junkSnapshot: junk });
    const needle = baroState.search.trim().toLowerCase();
    const rows = compared.rows.filter((r) => {
      if (baroState.filter === 'tradable' && !r.tradable) return false;
      if (baroState.filter !== 'all' && baroState.filter !== 'tradable' && r.conclusion !== baroState.filter) return false;
      return !needle || [r.zh, r.en, r.item].some((f) => String(f || '').toLowerCase().includes(needle));
    });
    const badgeOf = (c) => ({ coin: 'badge-green', plat: 'badge-rose', even: 'badge-amber', unknown: 'badge-muted' }[c] || 'badge-muted');

    const rowsHtml = rows.map((r) => {
      const wfmHref = utils.safeUrl(r.wfmUrl);
      return `<div class="market-row">
      <img class="rank-thumb" src="${esc(assets.resolveMarketIcon(r))}" alt="${esc(r.zh || r.en)}" data-fb-mkt="${esc(r.zh || r.en)}" loading="lazy" />
      <div class="rank-body">
        <div class="rank-title">${esc(r.zh || r.en)} ${r.tradable ? '<span class="badge badge-green" style="font-size:10.5px;padding:1px 6px">可交易</span>' : ''}</div>
        <div class="rank-meta mono"><span>${esc(r.en || '')}</span><span>·</span><span>${utils.formatNumber(r.ducats)} 杜卡德</span><span>·</span><span>${utils.formatNumber(r.credits)} 星币</span>${r.criticalRate != null ? `<span>· 临界 ${utils.formatNumber(r.criticalRate, 2)} D/P</span>` : ''}</div>
      </div>
      <div class="market-metrics mono">
        <div class="metric-cell"><div class="metric-label">币买折算</div><div class="metric-val">${r.coinCost != null ? `${utils.formatNumber(r.coinCost, 1)}P` : '—'}</div></div>
        <div class="metric-cell"><div class="metric-label">市场最低</div><div class="metric-val">${r.platCost != null ? `${utils.formatNumber(r.platCost, 1)}P` : '不可交易'}</div></div>
        <span class="badge ${badgeOf(r.conclusion)}">${esc(r.conclusionLabel)}${r.savings != null ? ` (${r.savings >= 0 ? '+' : ''}${utils.formatNumber(r.savings, 1)}P)` : ''}</span>
        ${wfmHref ? `<a class="btn-ghost" style="padding:4px 9px;font-size:11.5px;text-decoration:none" href="${esc(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ''}
      </div>
    </div>`;
    }).join('');

    mountEl.innerHTML = `
      <section class="card toolbar">
        <div class="section-head" style="margin-bottom:0">
          <div style="display:flex;align-items:center;gap:11px">
            <img src="${esc(assets.resolveIcon('baro-prism'))}" alt="巴罗奸商" width="38" height="38" />
            <div><div class="section-kicker">BARO KI'TEER · ${esc(baro?.location || '虚空中继站')}</div><h1 class="section-title">虚空商人实时比价台</h1></div>
          </div>
          <button type="button" class="btn-pill" data-switch-mkt="junk">查看 605 件垃圾行情 →</button>
        </div>
        <div class="tag-row">
          <span class="badge ${baro?.active ? 'badge-green' : 'badge-amber'}">${baro?.active ? '奸商正在营业' : '等待下期到来'}</span>
          <span class="badge badge-green mono">币买更省 ${compared.summary.coin}</span>
          <span class="badge badge-rose mono">白金更省 ${compared.summary.plat}</span>
          <span class="badge badge-muted mono">不可交易 ${compared.summary.unknown}</span>
        </div>
        <div class="filter-bar">
          <input type="search" id="baroSearch" class="input-box" placeholder="搜索巴罗本期商品…" value="${esc(baroState.search)}" />
          <label class="section-sub" style="margin:0;white-space:nowrap">自定义汇率(D/P)</label>
          <input type="number" id="baroRateInput" class="input-box mono" style="max-width:105px;flex:0 0 auto" min="1" step="0.1" value="${esc(activeRate.toFixed(2))}" />
          <button type="button" class="btn-ghost" id="baroResetRate">用参考汇率 (${suggested})</button>
        </div>
        <div class="tag-row">
          ${[['tradable', `仅可交易 (${compared.summary.tradable})`], ['coin', `币买更省 (${compared.summary.coin})`], ['plat', `白金更省 (${compared.summary.plat})`], ['all', `全部库存 (${compared.rows.length})`], ['unknown', `不可交易 (${compared.summary.unknown})`]].map(([k, lbl]) => `<button type="button" class="chip-btn ${baroState.filter === k ? 'is-active' : ''}" data-baro-filter="${k}">${lbl}</button>`).join('')}
        </div>
      </section>
      <section class="market-list">${rowsHtml || '<div class="card">当前筛选下没有巴罗商品。</div>'}</section>`;

    attachFallbacks(mountEl);
    const onSearch = utils.debounce((val) => {
      baroState.search = val; renderBaro(mountEl, baro, junk);
      const next = mountEl.querySelector('#baroSearch');
      if (next) { next.focus(); next.setSelectionRange(val.length, val.length); }
    }, 180);
    mountEl.querySelector('#baroSearch')?.addEventListener('input', (e) => onSearch(e.target.value));
    mountEl.querySelector('#baroRateInput')?.addEventListener('change', (e) => {
      const v = Number(e.target.value);
      if (Number.isFinite(v) && v > 0) { baroState.rate = v; renderBaro(mountEl, baro, junk); }
    });
    mountEl.onclick = (event) => {
      const sw = event.target.closest('[data-switch-mkt]');
      if (sw) return onNavigate(sw.dataset.switchMkt);
      const fb = event.target.closest('[data-baro-filter]');
      if (fb) { baroState.filter = fb.dataset.baroFilter; return renderBaro(mountEl, baro, junk); }
      if (event.target.closest('#baroResetRate')) { baroState.rate = null; renderBaro(mountEl, baro, junk); }
    };
  }

  return {
    render(mountEl, mode = 'junk') {
      const snap = getSnapshot() || {};
      const junk = snap.junk || market.getJunkSnapshot();
      const baro = snap.baro || market.getBaroSnapshot();
      if (mode === 'baro') renderBaro(mountEl, baro, junk);
      else renderJunk(mountEl, junk);
    },
    setJunkTier(tier) { junkState.tier = tier || 'all'; junkState.limit = PAGE_SIZE; },
    setSearch(q, mode = 'junk') {
      if (mode === 'baro') baroState.search = String(q || '');
      else { junkState.search = String(q || ''); junkState.limit = PAGE_SIZE; }
    },
  };
}
