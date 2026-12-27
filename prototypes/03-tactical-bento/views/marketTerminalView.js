const JUNK_PAGE = 80;

export function createMarketTerminalView(deps) {
  const { market, assets, utils } = deps;
  const esc = utils.escapeHtml;

  const state = {
    tab: 'junk',
    tier: 'all',
    search: '',
    sort: 'dpp',
    order: 'desc',
    limit: JUNK_PAGE,
    customRate: '',
    verdict: 'tradable',
    baroSearch: '',
  };

  function baroRem(baro) {
    const t = baro?.active ? baro.expiry : baro?.activation;
    const ms = t ? Date.parse(t) - Date.now() : NaN;
    return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
  }

  function renderJunkSection(junk) {
    const tiers = junk?.tiers || [];
    const filtered = market.filterJunk(junk, {
      tier: state.tier, search: state.search, sort: state.sort, order: state.order,
    });
    const visible = filtered.items.slice(0, state.limit);
    const tierCards = tiers.map((t) => `
      <button type="button" class="tier-card ${state.tier === t.key ? 'is-active' : ''}" data-tier="${esc(t.key)}">
        <div class="card-head">
          <strong>${esc(t.name)}</strong>
          <span class="tag-pill mono">${t.ducats} 杜</span>
        </div>
        <div class="kpi-stat-val mono is-copper" style="margin-top:6px">${utils.formatNumber(t.refPrice, 2)} P</div>
        <div class="item-sub mono">最低 ${utils.formatNumber(t.lowPrice, 2)}P · ${t.total}件</div>
      </button>`).join('');

    const rowsHtml = visible.map((it) => `
      <tr>
        <td>
          <div class="table-item-cell">
            <img class="table-thumb" src="${esc(assets.resolveMarketIcon(it))}" alt="${esc(it.zh || it.en)}" loading="lazy" data-mkt-fallback />
            <div>
              <div style="font-weight:700">${esc(it.zh || it.en)}</div>
              <div style="font-size:11px;color:var(--ink-muted)">${esc(it.en)}</div>
            </div>
          </div>
        </td>
        <td class="mono">${utils.formatNumber(it.ducats)}</td>
        <td class="mono">${utils.formatNumber(it.median, 1)} P</td>
        <td class="mono">${utils.formatNumber(it.wa, 2)} P</td>
        <td class="mono" style="font-weight:700;color:var(--accent-copper)">${utils.formatNumber(it.dpp, 2)}</td>
        <td class="mono">${utils.formatNumber(it.volume)}</td>
      </tr>`).join('');

    return `
      <div class="tier-cards">${tierCards}</div>
      <section class="toolbar-card">
        <div class="filter-row">
          <button type="button" class="chip-tab ${state.tier === 'all' ? 'is-active' : ''}" data-tier="all">全部五档 (${junk?.items?.length || 0})</button>
          <input type="search" id="junkSearch" class="input-field input-search" placeholder="搜索 Prime 部件中/英文名…" value="${esc(state.search)}" />
          <select id="junkSort" class="select-field" aria-label="排序">
            <option value="dpp" ${state.sort === 'dpp' ? 'selected' : ''}>按 杜/白金比</option>
            <option value="median" ${state.sort === 'median' ? 'selected' : ''}>按中位价</option>
            <option value="wa" ${state.sort === 'wa' ? 'selected' : ''}>按加权均价</option>
            <option value="volume" ${state.sort === 'volume' ? 'selected' : ''}>按成交量</option>
            <option value="ducats" ${state.sort === 'ducats' ? 'selected' : ''}>按杜卡德</option>
            <option value="name" ${state.sort === 'name' ? 'selected' : ''}>按名称</option>
          </select>
          <button type="button" class="btn-ghost" id="junkOrderBtn">${state.order === 'desc' ? '降序 ↓' : '升序 ↑'}</button>
          <span class="kpi-next-hint mono">匹配 ${filtered.visibleCount} 件</span>
        </div>
      </section>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Prime 部件</th><th>杜卡德</th><th>中位价</th><th>加权均价</th><th>杜/P 效率</th><th>日成交</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted)">无匹配数据</td></tr>'}</tbody>
        </table>
      </div>
      ${filtered.visibleCount > visible.length ? `
        <div class="load-more-bar">
          <button type="button" class="btn-primary" id="junkMoreBtn">加载更多 (${visible.length}/${filtered.visibleCount})</button>
          <button type="button" class="btn-ghost" id="junkAllBtn">显示全部</button>
        </div>` : ''}`;
  }

  function renderBaroSection(baro, junk) {
    const auto = !state.customRate;
    const cmp = market.compareBaro(baro, { rate: state.customRate || null, junkSnapshot: junk, auto });
    const needle = state.baroSearch.trim().toLowerCase();
    const rows = cmp.rows.filter((r) => {
      if (state.verdict === 'tradable' && !r.tradable) return false;
      if (state.verdict !== 'all' && state.verdict !== 'tradable' && r.conclusion !== state.verdict) return false;
      if (!needle) return true;
      return [r.zh, r.en, r.item].some((f) => String(f || '').toLowerCase().includes(needle));
    });
    const rowsHtml = rows.map((r) => {
      const wfmHref = utils.safeUrl(r.wfmUrl);
      return `
      <tr>
        <td>
          <div class="table-item-cell">
            <img class="table-thumb" src="${esc(assets.resolveMarketIcon(r))}" alt="${esc(r.zh || r.en)}" loading="lazy" data-mkt-fallback />
            <div>
              <div style="font-weight:700">${esc(r.zh || r.en)} ${r.tradable ? '<span class="verdict-pill verdict-coin" style="font-size:10px;padding:1px 6px">可交易</span>' : ''}</div>
              <div style="font-size:11px;color:var(--ink-muted)">${esc(r.en || '')}${r.marketNote ? ` · ${esc(r.marketNote)}` : ''}</div>
            </div>
          </div>
        </td>
        <td class="mono">${utils.formatNumber(r.ducats)}</td>
        <td class="mono">${utils.formatNumber(r.credits)}</td>
        <td class="mono">${r.platCost != null ? `${utils.formatNumber(r.platCost, 1)} P` : '—'}</td>
        <td class="mono">${r.coinCost != null ? `${utils.formatNumber(r.coinCost, 1)} P` : '—'}</td>
        <td class="mono">${r.criticalRate != null ? utils.formatNumber(r.criticalRate, 2) : '—'}</td>
        <td><span class="verdict-pill verdict-${esc(r.conclusion)}">${esc(r.conclusionLabel)}</span>${wfmHref ? ` <a class="btn-ghost" style="padding:2px 7px;font-size:11px;text-decoration:none;margin-left:4px" href="${esc(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ''}</td>
      </tr>`;
    }).join('');

    return `
      <section class="toolbar-card">
        <div class="filter-row">
          <img src="${esc(assets.resolveIcon('ducat-coin'))}" alt="" width="20" height="20" />
          <label for="baroRateInput" style="font-size:13px;font-weight:700">自定义汇率 (杜/P)：</label>
          <input type="number" step="0.1" min="0.5" id="baroRateInput" class="input-field mono" style="width:110px" placeholder="${esc(String(market.suggestedRate(junk) || 7.5))}" value="${esc(state.customRate)}" />
          <button type="button" class="btn-ghost" id="baroAutoRateBtn">恢复参考汇率 (${utils.formatNumber(market.suggestedRate(junk), 2)})</button>
          <span class="verdict-pill verdict-coin mono">币买更省 ${cmp.summary.coin}</span>
          <span class="verdict-pill verdict-plat mono">白金更省 ${cmp.summary.plat}</span>
        </div>
        <div class="filter-row">
          <input type="search" id="baroSearchInput" class="input-field input-search" placeholder="搜索奸商商品名称…" value="${esc(state.baroSearch)}" />
          <select id="baroVerdictSelect" class="select-field" aria-label="结论筛选">
            <option value="tradable" ${state.verdict === 'tradable' ? 'selected' : ''}>仅看可交易 (${cmp.summary.tradable})</option>
            <option value="coin" ${state.verdict === 'coin' ? 'selected' : ''}>仅看币买更省 (${cmp.summary.coin})</option>
            <option value="plat" ${state.verdict === 'plat' ? 'selected' : ''}>仅看白金更省 (${cmp.summary.plat})</option>
            <option value="all" ${state.verdict === 'all' ? 'selected' : ''}>全部库存 (${cmp.rows.length})</option>
            <option value="unknown" ${state.verdict === 'unknown' ? 'selected' : ''}>不可交易 / 外观 (${cmp.summary.unknown})</option>
          </select>
        </div>
      </section>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>奸商商品</th><th>杜卡德</th><th>星币</th><th>市场最低</th><th>折合白金</th><th>临界汇率</th><th>比价结论</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="7" style="text-align:center;color:var(--ink-muted)">无匹配商品</td></tr>'}</tbody>
        </table>
      </div>`;
  }

  function render(rootEl) {
    const junk = market.getJunkSnapshot();
    const baro = market.getBaroSnapshot();
    const rem = baroRem(baro);
    rootEl.innerHTML = `
      <div class="view-header">
        <div>
          <div class="card-kicker">VOID MARKET TERMINAL</div>
          <h1 class="view-title">市场终端 · Prime 垃圾与奸商比价</h1>
        </div>
        <div class="filter-row">
          <span class="pill">
            <img src="${esc(assets.resolveIcon('baro-prism'))}" alt="" width="16" height="16" />
            <span>${esc(baro?.location || '巴罗')}</span>
            <span class="mono" data-baro-timer>${rem != null ? esc(utils.formatCountdown(rem)) : '快照'}</span>
          </span>
          <button type="button" class="chip-tab ${state.tab === 'junk' ? 'is-active' : ''}" data-mkt-tab="junk">Prime 垃圾五档 (${junk?.items?.length || 0})</button>
          <button type="button" class="chip-tab ${state.tab === 'baro' ? 'is-active' : ''}" data-mkt-tab="baro">巴罗比价终端 (${baro?.inventory?.length || 0})</button>
        </div>
      </div>
      ${state.tab === 'junk' ? renderJunkSection(junk) : renderBaroSection(baro, junk)}
    `;
    rootEl.querySelectorAll('img[data-mkt-fallback]').forEach((img) => assets.attachFallback(img, 'SolFrame'));

    const bindInput = (selector, prop, resetLimit = false) => {
      const el = rootEl.querySelector(selector);
      const debounced = utils.debounce((v) => {
        state[prop] = v;
        if (resetLimit) state.limit = JUNK_PAGE;
        render(rootEl);
        const next = rootEl.querySelector(selector);
        if (next) { next.focus(); next.setSelectionRange(v.length, v.length); }
      }, 180);
      el?.addEventListener('input', (e) => debounced(e.target.value));
    };
    bindInput('#junkSearch', 'search', true);
    bindInput('#baroSearchInput', 'baroSearch');
    bindInput('#baroRateInput', 'customRate');

    rootEl.querySelector('#junkSort')?.addEventListener('change', (e) => { state.sort = e.target.value; render(rootEl); });
    rootEl.querySelector('#baroVerdictSelect')?.addEventListener('change', (e) => { state.verdict = e.target.value; render(rootEl); });

    rootEl.onclick = (event) => {
      const tabBtn = event.target.closest('[data-mkt-tab]');
      if (tabBtn) { state.tab = tabBtn.dataset.mktTab; return render(rootEl); }
      const tierBtn = event.target.closest('[data-tier]');
      if (tierBtn) { state.tier = tierBtn.dataset.tier; state.limit = JUNK_PAGE; return render(rootEl); }
      if (event.target.closest('#junkOrderBtn')) { state.order = state.order === 'desc' ? 'asc' : 'desc'; return render(rootEl); }
      if (event.target.closest('#junkMoreBtn')) { state.limit += JUNK_PAGE; return render(rootEl); }
      if (event.target.closest('#junkAllBtn')) { state.limit = junk?.items?.length || 999; return render(rootEl); }
      if (event.target.closest('#baroAutoRateBtn')) { state.customRate = ''; return render(rootEl); }
    };
  }

  function tick(rootEl) {
    const el = rootEl.querySelector('[data-baro-timer]');
    const rem = baroRem(market.getBaroSnapshot());
    if (el && rem != null) el.textContent = utils.formatCountdown(rem);
  }

  return { render, tick };
}
