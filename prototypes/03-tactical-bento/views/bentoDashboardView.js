const REALMS = [
  { key: 'cetus', icon: 'cetus-sun', warm: new Set(['day']) },
  { key: 'vallis', icon: 'vallis-thermia', warm: new Set(['warm']) },
  { key: 'cambion', icon: 'deimos-wyrm', warm: new Set(['fass']) },
  { key: 'duviri', icon: 'duviri-spiral', warm: new Set(['joy', 'anger']) },
];
const MODEL_NAMES = { 'void-relic': '虚空遗物', 'orokin-forma': '塑形块', 'solaris-emblem': '暖阳莲徽' };

export function createBentoDashboardView(deps) {
  const { mastery, market, worldState, quests, weekly, news, assets, utils, getSnapshot, onNavigate, onStateChanged } = deps;
  const esc = utils.escapeHtml;
  const models3d = assets.get3dCatalog();
  const builds = news.getPopularBuilds();

  let selectedModelId = models3d[0]?.id || 'void-relic';
  let blueprintMode = false;
  let buildIndex = 0;
  let lastCycleSig = '';

  const head = (kicker, title, badge, cls = '') =>
    `<div class="card-head"><div><div class="card-kicker">${kicker}</div><h2 class="card-title">${title}</h2></div><span class="card-badge ${cls}">${badge}</span></div>`;

  const statBox = (label, val, cls = '') =>
    `<div class="kpi-stat"><div class="kpi-stat-label">${label}</div><div class="kpi-stat-val mono ${cls}">${val}</div></div>`;

  const baroSec = (baro) => {
    const t = baro?.active ? baro.expiry : baro?.activation;
    const ms = t ? Date.parse(t) - Date.now() : NaN;
    return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
  };

  function kpiCard() {
    const s = mastery.getStats();
    const ratio = s.total ? s.mastered / s.total : 0;
    const circ = 2 * Math.PI * 52;
    const heroBg = utils.safeUrl(assets.resolveGenerated('hero-foundry-amber'));
    return `<section class="bento-card kpi-card col-4">
      <div class="kpi-bg" style="background-image:url('${esc(heroBg)}')"></div><div class="kpi-scrim"></div>
      <div class="kpi-content">
        ${head('MASTERY TELEMETRY', '段位与军械库总览', `${(ratio * 100).toFixed(1)}%`, 'mono')}
        <div class="kpi-ring-row">
          <div class="ring-wrap">
            <svg class="ring-svg" viewBox="0 0 128 128" aria-hidden="true">
              <defs><linearGradient id="solRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></linearGradient></defs>
              <circle class="ring-track" cx="64" cy="64" r="52"/>
              <circle class="ring-fill" cx="64" cy="64" r="52" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${(circ * (1 - ratio)).toFixed(1)}"/>
            </svg>
            <div class="ring-center"><span class="ring-mr mono">${esc(s.mrLabel)}</span><span class="ring-pct mono">${s.mastered}/${s.total}</span></div>
          </div>
          <div class="kpi-metrics">
            ${statBox('已精通', utils.formatNumber(s.mastered), 'is-copper')}
            ${statBox('已铸造', utils.formatNumber(s.built))}
            ${statBox('距下一段位', utils.formatNumber(s.nextMrRemaining))}
            ${statBox('待收集', utils.formatNumber(s.untouched))}
          </div>
        </div>
        <div class="kpi-footer">
          <span class="kpi-next-hint">累计精通 <strong class="mono">${utils.formatNumber(s.masteryPoints)}</strong> pts</span>
          <button type="button" class="btn-primary" data-nav="arsenal">进入军械库 →</button>
        </div>
      </div>
    </section>`;
  }

  function realmCard() {
    const cycles = worldState.getCycles();
    const ws = getSnapshot()?.worldState;
    lastCycleSig = REALMS.map((r) => cycles[r.key]?.state || '').join('|');
    const tiles = REALMS.map(({ key, icon, warm }) => {
      const c = cycles[key];
      return `<article class="realm-tile ${warm.has(c?.state) ? 'is-warm' : 'is-dusk'}">
        <div class="realm-top">
          <div class="realm-id"><img class="realm-icon" src="${esc(assets.resolveIcon(icon))}" alt="${esc(c?.name || key)}" width="26" height="26"/><span class="realm-name">${esc(c?.name || key)}</span></div>
          <span class="realm-state">${esc(c?.label || '—')}</span>
        </div>
        <div class="realm-timer mono" data-cycle-timer="${esc(key)}">${esc(utils.formatCountdown(c?.remainingSeconds))}</div>
        <div class="progress-track"><div class="progress-fill" data-cycle-bar="${esc(key)}" style="width:${Math.round((c?.progress || 0) * 100)}%"></div></div>
      </article>`;
    }).join('');
    const fis = ws?.fissures?.count || 0;
    return `<section class="bento-card col-5">
      ${head('SOL SYSTEM CLOCKS', '四界实时时钟矩阵', ws?.offline ? '确定性引擎' : '实时同步')}
      <div class="realm-grid">${tiles}</div>
      <div class="world-strip"><span>${esc(ws?.sortie?.boss ? `突击: ${ws.sortie.boss}` : '四界周期本地实时演算中')}</span><span class="mono">${fis ? `活跃裂缝 ${fis}` : '1s 实时跳动'}</span></div>
    </section>`;
  }

  function showcaseCard() {
    const active = models3d.find((m) => m.id === selectedModelId) || models3d[0];
    const st = active?.stats || {};
    const tabs = models3d.map((m) => `<button type="button" class="chip-tab ${m.id === active?.id ? 'is-active' : ''}" data-model-id="${esc(m.id)}">${esc(MODEL_NAMES[m.id] || m.nameZh)}</button>`).join('');
    return `<section class="bento-card col-3">
      ${head('SCULTA 3D VAULT', esc(active?.nameZh || '3D 器物陈列'), st.watertight ? '水密 ✓' : '模型', 'is-olive')}
      <div class="showcase-tabs">${tabs}</div>
      <div class="showcase-stage ${blueprintMode ? 'is-blueprint' : ''}">
        <img src="${esc((blueprintMode ? active?.blueprintUrl : active?.previewUrl) || assets.resolveIcon('solrelay-mark'))}" alt="${esc(active?.nameZh || '3D模型')}"/>
        <button type="button" class="showcase-flip-btn" data-flip-3d>${blueprintMode ? '切回渲染' : '工程蓝图'}</button>
      </div>
      <div class="showcase-meta">
        <div class="mini-stat"><span>顶点</span><strong class="mono">${utils.formatNumber(st.vertices)}</strong></div>
        <div class="mini-stat"><span>面数</span><strong class="mono">${utils.formatNumber(st.faces)}</strong></div>
        <div class="mini-stat"><span>部件</span><strong class="mono">${utils.formatNumber(st.parts)}</strong></div>
      </div>
    </section>`;
  }

  function weeklyCard() {
    const snap = weekly.getSnapshot();
    const pct = snap.total ? Math.round((snap.completed / snap.total) * 100) : 0;
    const rows = snap.tasks.map((t) => `<button type="button" class="weekly-item ${t.done ? 'is-done' : ''}" data-weekly-id="${esc(t.id)}">
      <span class="weekly-check" aria-hidden="true">${t.done ? '✓' : ''}</span>
      <span><span class="weekly-title">${esc(t.title)}</span><span class="weekly-desc">${esc(t.description)}</span></span>
    </button>`).join('');
    return `<section class="bento-card col-5">
      ${head('TODAY ACTION · WEEKLY', '今日行动 · 本周必做打卡', `${snap.completed} / ${snap.total}`, 'mono')}
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="weekly-list">${rows}</div>
    </section>`;
  }

  function marketCard() {
    const junk = market.getJunkSnapshot();
    const baro = market.getBaroSnapshot();
    const cmp = market.compareBaro(baro, { auto: true, junkSnapshot: junk });
    const rate = cmp.rate ?? market.suggestedRate(junk);
    const tiers = ['gold', 'silver', 'bronze'].map((k) => junk?.tiers?.find((t) => t.key === k)).filter(Boolean);
    const maxRef = Math.max(15, ...tiers.map((t) => Number(t.refPrice) || 0));
    const platIcon = esc(assets.resolveIcon('platinum-gem'));
    const ducatIcon = esc(assets.resolveIcon('ducat-coin'));
    const bars = tiers.map((t) => `<div class="tier-bar-row">
      <span>${esc(t.name)}</span>
      <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.round(((Number(t.refPrice) || 0) / maxRef) * 100))}%"></div></div>
      <span class="tier-bar-val mono"><img src="${platIcon}" alt="" width="12" height="12" style="vertical-align:-1px;margin-right:3px"/>${utils.formatNumber(t.refPrice, 2)}</span>
    </div>`).join('');
    const rem = baroSec(baro);
    return `<section class="bento-card col-4">
      ${head('VOID MARKET BAROMETER', '巴罗与金垃圾行情', baro?.active ? '营业中' : '休市', baro?.active ? 'is-coral' : '')}
      <div class="baro-banner">
        <div class="baro-left">
          <img src="${esc(assets.resolveIcon('baro-prism'))}" alt="巴罗" width="30" height="30"/>
          <div><div class="baro-loc">${esc(baro?.location || '中继站待定')}</div><div class="baro-sub">${baro?.active ? '巴罗在岗 · 距离场' : '巴罗旅途中 · 距抵达'}</div></div>
        </div>
        <div class="mono" style="font-weight:700;font-size:15px" data-baro-timer>${rem != null ? esc(utils.formatCountdown(rem)) : '已更新'}</div>
      </div>
      <div class="tier-bars">${bars || '<p style="margin:0;color:var(--ink-muted)">暂无垃圾行情快照</p>'}</div>
      <div class="baro-kpi-row">
        ${statBox(`<img src="${ducatIcon}" alt="" width="12" height="12" style="vertical-align:-1px;margin-right:3px"/>参考汇率 (杜/P)`, rate ? utils.formatNumber(rate, 2) : '—', 'is-copper')}
        ${statBox('币买更省件数', `${cmp.summary.coin} 件`)}
      </div>
      <div class="kpi-footer"><span class="kpi-next-hint">追踪 ${junk?.items?.length || 0} 件 Prime 部件</span><button type="button" class="btn-primary" data-nav="market">进入市场终端 →</button></div>
    </section>`;
  }

  function questBuildCard() {
    const nextQ = quests.nextMainQuest();
    const qs = quests.getStats();
    const build = builds[buildIndex % builds.length];
    const match = mastery.items.find((i) => i.name === build?.frame || i.en === build?.frame);
    return `<section class="bento-card col-3">
      ${head('NEXT OBJECTIVE', '主线推进 & 热门配卡', `${qs.done}/${qs.total}`, 'mono')}
      <div class="quest-spot">
        <div class="card-kicker">下一可开启主线</div>
        ${nextQ
          ? `<div class="quest-spot-name">${esc(nextQ.name)}</div><div class="quest-spot-desc">${esc(nextQ.desc || nextQ.start || '')}</div>
             <div class="filter-row" style="margin-top:4px"><button type="button" class="btn-primary" data-complete-quest="${esc(nextQ.id)}">一键完成</button><button type="button" class="btn-ghost" data-nav="quests">任务星图</button></div>`
          : '<div class="quest-spot-name">全部主线已通关 ✓</div><button type="button" class="btn-ghost" data-nav="quests">查看支线任务</button>'}
      </div>
      ${build ? `<div class="build-spot">
        <div class="build-spot-head">
          <img class="build-thumb" src="${esc(assets.resolveItemIcon(match || {}))}" alt="${esc(build.frame)}" data-fallback-name="${esc(build.frame)}"/>
          <div style="min-width:0;flex:1"><div class="item-name">${esc(build.frame)}</div><div class="item-sub">${esc(build.role)}</div></div>
          <button type="button" class="btn-ghost" style="padding:4px 9px;font-size:11px" data-rotate-build>换一个</button>
        </div>
        <div class="tag-list">${build.mods.slice(0, 4).map((m) => `<span class="tag-pill">${esc(m)}</span>`).join('')}</div>
        <button type="button" class="btn-ghost" data-nav="guides">查看全部配卡与攻略 →</button>
      </div>` : ''}
    </section>`;
  }

  function render(rootEl) {
    rootEl.innerHTML = `<div class="bento-grid">${kpiCard()}${realmCard()}${showcaseCard()}${weeklyCard()}${marketCard()}${questBuildCard()}</div>`;
    rootEl.querySelectorAll('img[data-fallback-name]').forEach((img) => assets.attachFallback(img, img.dataset.fallbackName));
    rootEl.onclick = (event) => {
      const nav = event.target.closest('[data-nav]');
      if (nav) return onNavigate(nav.dataset.nav);
      const wBtn = event.target.closest('[data-weekly-id]');
      if (wBtn) { weekly.toggle(wBtn.dataset.weeklyId); return onStateChanged(); }
      const mBtn = event.target.closest('[data-model-id]');
      if (mBtn) { selectedModelId = mBtn.dataset.modelId; return render(rootEl); }
      if (event.target.closest('[data-flip-3d]')) { blueprintMode = !blueprintMode; return render(rootEl); }
      const qBtn = event.target.closest('[data-complete-quest]');
      if (qBtn) { quests.complete(qBtn.dataset.completeQuest, { withPrerequisites: true }); return onStateChanged(); }
      if (event.target.closest('[data-rotate-build]')) { buildIndex = (buildIndex + 1) % builds.length; return render(rootEl); }
    };
  }

  function tick(rootEl) {
    const cycles = worldState.getCycles();
    if (REALMS.map((r) => cycles[r.key]?.state || '').join('|') !== lastCycleSig) return render(rootEl);
    for (const { key } of REALMS) {
      const c = cycles[key];
      const tEl = rootEl.querySelector(`[data-cycle-timer="${key}"]`);
      const bEl = rootEl.querySelector(`[data-cycle-bar="${key}"]`);
      if (tEl && c) tEl.textContent = utils.formatCountdown(c.remainingSeconds);
      if (bEl && c) bEl.style.width = `${Math.round((c.progress || 0) * 100)}%`;
    }
    const baroEl = rootEl.querySelector('[data-baro-timer]');
    const rem = baroSec(market.getBaroSnapshot());
    if (baroEl && rem != null) baroEl.textContent = utils.formatCountdown(rem);
  }

  return { render, tick };
}
