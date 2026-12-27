const JUNK_PAGE = 60;

export function createBazaarHallView(deps) {
  const { market, assets, utils } = deps;
  const esc = utils.escapeHtml;
  const state = {
    tier: 'all',
    junkSearch: '',
    junkSort: 'dpp',
    junkOrder: 'desc',
    limit: JUNK_PAGE,
    rateInput: '',
    verdict: 'tradable',
    baroSearch: '',
  };

  function baroSeconds(baro) {
    const target = baro?.active ? baro.expiry : baro?.activation;
    const ms = target ? Date.parse(target) - Date.now() : NaN;
    return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
  }

  function renderHero(baro, junk, cmp, goldRate) {
    const heroImg = utils.safeUrl(assets.resolveGenerated('hero-solaris-bazaar'));
    const rem = baroSeconds(baro);
    return `
      <section class="sanctuary-hero">
        <div class="hero-bg" style="background-image:url('${esc(heroImg)}')"></div>
        <div class="hero-veil"></div>
        <div class="hero-body">
          <div>
            <div class="section-kicker">HALL III · VOID BAZAAR &amp; BARO LEDGER</div>
            <h2 class="hero-title">虚空市集 · Prime 行情与巴罗比价</h2>
            <p class="hero-lead">汇集 605 件 Prime 部件五档杜卡德行情与虚空商人实时库存，一键套用金垃圾参考汇率，精准判定杜卡德与白金最优解。</p>
            <div class="toolbar-row">
              <a class="btn-gold" href="#bazaarJunkSection">Prime 垃圾五档行情</a>
              <a class="btn-outline" href="#bazaarBaroSection">巴罗自定义汇率比价</a>
            </div>
          </div>
          <div class="hero-kpi-grid">
            <div class="hero-kpi"><div class="hero-kpi-label">巴罗驻地</div><div class="hero-kpi-val" style="font-size:14.5px">${esc(baro?.location || '虚空旅途中')}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">${baro?.active ? '距离离场' : '距离抵达'}</div><div class="hero-kpi-val mono" data-baro-countdown>${rem != null ? esc(utils.formatCountdown(rem)) : '快照模式'}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">金垃圾参考汇率</div><div class="hero-kpi-val mono">${goldRate ? `${utils.formatNumber(goldRate, 2)} 杜/P` : '—'}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">巴罗币买更省</div><div class="hero-kpi-val mono" style="color:var(--void-indigo)">${cmp.summary.coin} / ${cmp.rows.length} 件</div></div>
          </div>
        </div>
      </section>`;
  }

  function renderJunkSection(junk) {
    const tiers = junk?.tiers || [];
    const filtered = market.filterJunk(junk, {
      tier: state.tier, search: state.junkSearch, sort: state.junkSort, order: state.junkOrder,
    });
    const visible = filtered.items.slice(0, state.limit);
    const tierCards = tiers.map((t) => `
      <button type="button" class="tier-card ${state.tier === t.key ? 'is-active' : ''}" data-junk-tier="${esc(t.key)}">
        <div class="toolbar-row" style="justify-content:space-between">
          <strong style="font-family:var(--font-serif);font-size:16px">${esc(t.name)}</strong>
          <span class="tag-pill tag-gold mono">${t.ducats} 杜</span>
        </div>
        <div class="tier-price mono">${utils.formatNumber(t.refPrice, 2)} P</div>
        <div class="quest-en mono">最低 ${utils.formatNumber(t.lowPrice, 2)}P · ${t.total} 件</div>
      </button>`).join('');

    const rowsHtml = visible.map((it) => `
      <tr>
        <td><div class="table-item"><img class="table-thumb" src="${esc(assets.resolveMarketIcon(it))}" alt="${esc(it.zh || it.en)}" loading="lazy" data-mkt-img /><div><div style="font-weight:600">${esc(it.zh || it.en)}</div><div class="quest-en">${esc(it.en)}</div></div></div></td>
        <td class="mono">${utils.formatNumber(it.ducats)}</td>
        <td class="mono">${utils.formatNumber(it.median, 1)} P</td>
        <td class="mono">${utils.formatNumber(it.wa, 2)} P</td>
        <td class="mono" style="font-weight:700;color:var(--gold-deep)">${utils.formatNumber(it.dpp, 2)}</td>
        <td class="mono">${utils.formatNumber(it.volume)}</td>
      </tr>`).join('');

    return `
      <section class="orokin-card" id="bazaarJunkSection">
        <div class="section-head">
          <div>
            <div class="section-kicker">PRIME JUNK VALUATION · ${junk?.items?.length || 0} PARTS</div>
            <h3 class="section-title">Prime 垃圾五档鎏金行情</h3>
          </div>
          <span class="tag-pill tag-gold mono">匹配 ${filtered.visibleCount} 件</span>
        </div>
        <div class="tier-grid" style="margin-bottom:16px">${tierCards}</div>
        <div class="marble-panel" style="margin-bottom:16px">
          <div class="toolbar-row">
            <button type="button" class="chip-btn ${state.tier === 'all' ? 'is-active' : ''}" data-junk-tier="all">全部五档 (${junk?.items?.length || 0})</button>
            <input type="search" id="bazaarJunkSearch" class="field-input field-search" placeholder="搜索 Prime 部件中英文名…" value="${esc(state.junkSearch)}" />
            <select id="bazaarJunkSort" class="field-select" aria-label="垃圾排序">
              <option value="dpp" ${state.junkSort === 'dpp' ? 'selected' : ''}>按 杜/白金比</option>
              <option value="median" ${state.junkSort === 'median' ? 'selected' : ''}>按中位价</option>
              <option value="wa" ${state.junkSort === 'wa' ? 'selected' : ''}>按加权均价</option>
              <option value="volume" ${state.junkSort === 'volume' ? 'selected' : ''}>按日成交量</option>
              <option value="ducats" ${state.junkSort === 'ducats' ? 'selected' : ''}>按杜卡德</option>
              <option value="name" ${state.junkSort === 'name' ? 'selected' : ''}>按名称</option>
            </select>
            <button type="button" class="btn-outline" id="bazaarJunkOrder">${state.junkOrder === 'desc' ? '降序 ↓' : '升序 ↑'}</button>
          </div>
        </div>
        <div class="codex-table-wrap">
          <table class="codex-table">
            <thead><tr><th>Prime 部件</th><th>杜卡德</th><th>中位价</th><th>加权均价</th><th>杜/P 效率</th><th>日成交</th></tr></thead>
            <tbody>${rowsHtml || '<tr><td colspan="6" class="empty-note">无匹配 Prime 垃圾条目</td></tr>'}</tbody>
          </table>
        </div>
        ${filtered.visibleCount > visible.length ? `<div class="load-more-row"><button type="button" class="btn-gold" id="bazaarMoreBtn">加载更多 (${visible.length}/${filtered.visibleCount})</button><button type="button" class="btn-outline" id="bazaarAllBtn">展开全部</button></div>` : ''}
      </section>`;
  }

  function renderBaroSection(cmp, goldRate) {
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
        <td><div class="table-item"><img class="table-thumb" src="${esc(assets.resolveMarketIcon(r))}" alt="${esc(r.zh || r.en)}" loading="lazy" data-mkt-img /><div><div style="font-weight:600">${esc(r.zh || r.en)}${r.tradable ? ' <span class="verdict-badge verdict-coin" style="font-size:10px;padding:1px 6px">可交易</span>' : ''}</div><div class="quest-en">${esc(r.en || '')}${r.marketNote ? ` · ${esc(r.marketNote)}` : ''}</div></div></div></td>
        <td class="mono">${utils.formatNumber(r.ducats)}</td>
        <td class="mono">${utils.formatNumber(r.credits)}</td>
        <td class="mono">${r.platCost != null ? `${utils.formatNumber(r.platCost, 1)} P` : '—'}</td>
        <td class="mono">${r.coinCost != null ? `${utils.formatNumber(r.coinCost, 1)} P` : '—'}</td>
        <td class="mono" style="font-weight:600">${r.criticalRate != null ? `${utils.formatNumber(r.criticalRate, 2)} 杜/P` : '—'}</td>
        <td><span class="verdict-badge verdict-${esc(r.conclusion)}">${esc(r.conclusionLabel)}</span>${wfmHref ? ` <a class="btn-outline" style="padding:2px 7px;font-size:11px;margin-left:4px;text-decoration:none" href="${esc(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ''}</td>
      </tr>`;
    }).join('');

    return `
      <section class="orokin-card" id="bazaarBaroSection">
        <div class="section-head">
          <div>
            <div class="section-kicker">BARO KI'TEER EXCHANGE COMPARISON</div>
            <h3 class="section-title">虚空奸商自定义汇率比价表</h3>
            <p class="section-desc">当您的杜卡德换取汇率高于「临界汇率」时，使用杜卡德币买更省；反之直接市场收白金更划算。</p>
          </div>
          <div class="toolbar-row">
            <span class="verdict-badge verdict-coin mono">币买更省 ${cmp.summary.coin}</span>
            <span class="verdict-badge verdict-plat mono">白金更省 ${cmp.summary.plat}</span>
            <span class="verdict-badge verdict-unknown mono">不可交易 ${cmp.summary.unknown}</span>
          </div>
        </div>
        <div class="marble-panel" style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px">
          <div class="toolbar-row">
            <img src="${esc(assets.resolveIcon('ducat-coin'))}" alt="" width="20" height="20" />
            <label for="bazaarRateInput" style="font-weight:600;font-size:13px">自定义汇率 (杜卡德/白金)：</label>
            <input type="number" step="0.1" min="0.5" id="bazaarRateInput" class="field-input mono" style="width:120px" placeholder="${esc(String(goldRate || 7.5))}" value="${esc(state.rateInput)}" />
            <button type="button" class="btn-indigo" id="applyGoldRateBtn">一键套用金垃圾汇率 (${goldRate ? utils.formatNumber(goldRate, 2) : '—'})</button>
            <span class="quest-en mono">当前生效：${cmp.rate ? `${utils.formatNumber(cmp.rate, 2)} 杜/P` : '未设定'}</span>
          </div>
          <div class="toolbar-row">
            <input type="search" id="bazaarBaroSearch" class="field-input field-search" placeholder="搜索巴罗库存商品…" value="${esc(state.baroSearch)}" />
            <select id="bazaarVerdictSelect" class="field-select" aria-label="筛选比价结论">
              <option value="tradable" ${state.verdict === 'tradable' ? 'selected' : ''}>仅看可交易 (${cmp.summary.tradable})</option>
              <option value="coin" ${state.verdict === 'coin' ? 'selected' : ''}>仅看币买更省 (${cmp.summary.coin})</option>
              <option value="plat" ${state.verdict === 'plat' ? 'selected' : ''}>仅看白金更省 (${cmp.summary.plat})</option>
              <option value="all" ${state.verdict === 'all' ? 'selected' : ''}>全部库存 (${cmp.rows.length})</option>
              <option value="unknown" ${state.verdict === 'unknown' ? 'selected' : ''}>不可交易外观 (${cmp.summary.unknown})</option>
            </select>
          </div>
        </div>
        <div class="codex-table-wrap">
          <table class="codex-table">
            <thead><tr><th>巴罗商品</th><th>杜卡德</th><th>星币</th><th>市场最低</th><th>折合白金</th><th>临界汇率</th><th>比价判定</th></tr></thead>
            <tbody>${rowsHtml || '<tr><td colspan="7" class="empty-note">无匹配奸商商品</td></tr>'}</tbody>
          </table>
        </div>
      </section>`;
  }

  function render(rootEl) {
    const junk = market.getJunkSnapshot();
    const baro = market.getBaroSnapshot();
    const goldRate = market.suggestedRate(junk);
    const cmp = market.compareBaro(baro, { rate: state.rateInput || null, junkSnapshot: junk, auto: !state.rateInput });
    rootEl.innerHTML = `${renderHero(baro, junk, cmp, goldRate)}${renderBaroSection(cmp, goldRate)}${renderJunkSection(junk)}`;
    rootEl.querySelectorAll('img[data-mkt-img]').forEach((img) => assets.attachFallback(img, 'Aurelia'));

    const bindInput = (sel, key, reset = false) => {
      const el = rootEl.querySelector(sel);
      const deb = utils.debounce((v) => {
        state[key] = v; if (reset) state.limit = JUNK_PAGE; render(rootEl);
        const next = rootEl.querySelector(sel);
        if (next) { next.focus(); try { next.setSelectionRange(v.length, v.length); } catch {} }
      }, 180);
      el?.addEventListener('input', (e) => deb(e.target.value));
    };
    bindInput('#bazaarJunkSearch', 'junkSearch', true);
    bindInput('#bazaarBaroSearch', 'baroSearch');
    bindInput('#bazaarRateInput', 'rateInput');
    rootEl.querySelector('#bazaarJunkSort')?.addEventListener('change', (e) => { state.junkSort = e.target.value; render(rootEl); });
    rootEl.querySelector('#bazaarVerdictSelect')?.addEventListener('change', (e) => { state.verdict = e.target.value; render(rootEl); });

    rootEl.onclick = (event) => {
      const tBtn = event.target.closest('[data-junk-tier]');
      if (tBtn) { state.tier = tBtn.dataset.junkTier; state.limit = JUNK_PAGE; return render(rootEl); }
      if (event.target.closest('#bazaarJunkOrder')) { state.junkOrder = state.junkOrder === 'desc' ? 'asc' : 'desc'; return render(rootEl); }
      if (event.target.closest('#bazaarMoreBtn')) { state.limit += JUNK_PAGE; return render(rootEl); }
      if (event.target.closest('#bazaarAllBtn')) { state.limit = junk?.items?.length || 999; return render(rootEl); }
      if (event.target.closest('#applyGoldRateBtn')) { state.rateInput = goldRate ? String(goldRate) : ''; return render(rootEl); }
    };
  }

  function tick(rootEl) {
    const el = rootEl.querySelector('[data-baro-countdown]');
    const rem = baroSeconds(market.getBaroSnapshot());
    if (el && rem != null) el.textContent = utils.formatCountdown(rem);
  }

  return { render, tick };
}
