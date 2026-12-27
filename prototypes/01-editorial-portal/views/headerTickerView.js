const CHANNELS = [
  { id: 'frontpage', label: '今日头版' },
  { id: 'bounties', label: '平原赏金' },
  { id: 'arsenal', label: '军械库图鉴' },
  { id: 'market', label: '虚空市集' },
  { id: 'quests', label: '任务与开图' },
  { id: 'weekly', label: '周常与配卡' },
];

const CYCLE_META = [
  { key: 'cetus', short: '希图斯' },
  { key: 'vallis', short: '奥布山谷' },
  { key: 'cambion', short: '魔胎之境' },
  { key: 'duviri', short: '双衍螺旋' },
];

function computeBaroSummary(baro, formatCountdown) {
  if (!baro) return { status: '奸商待同步', countdown: '--:--:--' };
  const now = Date.now();
  const exp = baro.expiry ? Date.parse(baro.expiry) : NaN;
  const act = baro.activation ? Date.parse(baro.activation) : NaN;
  if (baro.active && Number.isFinite(exp) && exp > now) {
    return { status: `巴罗在港 · ${baro.location || '中继站'}`, countdown: formatCountdown((exp - now) / 1000) };
  }
  if (Number.isFinite(act) && act > now) {
    return { status: '巴罗返航倒计时', countdown: formatCountdown((act - now) / 1000) };
  }
  return { status: `巴罗上期 · ${baro.location || '虚空商队'}`, countdown: `${(baro.inventory || []).length} 件存档` };
}

export function createHeaderTickerView({
  tickerEl,
  mastheadEl,
  worldState,
  mastery,
  market,
  assets,
  utils,
  onNavigate,
  onRefresh,
}) {
  const { escapeHtml, formatCountdown, formatNumber } = utils;
  let activeChannel = 'frontpage';
  let refreshing = false;
  let lastSources = {};

  function renderMrInner() {
    const stats = mastery.getStats();
    const pct = stats.total ? Math.round((stats.mastered / stats.total) * 100) : 0;
    return `
      <span class="mr-badge">${escapeHtml(stats.mrLabel)}</span>
      <span class="mr-meta">
        <span class="mr-counts">
          <span>精通 ${formatNumber(stats.mastered)}/${formatNumber(stats.total)}</span>
          <span>${pct}%</span>
        </span>
        <span class="mr-bar"><span class="mr-bar-fill" style="width:${pct}%"></span></span>
      </span>
    `;
  }

  function renderTicker() {
    const cycles = worldState.computeCycles();
    const baro = market.getBaroSnapshot();
    const junk = market.getJunkSnapshot();
    const baroInfo = computeBaroSummary(baro, formatCountdown);
    const goldTier = junk?.tiers?.find?.((t) => t.key === 'gold');
    const rate = market.suggestedRate(junk);

    const cycleHtml = CYCLE_META.map(({ key, short }) => {
      const c = cycles[key];
      return `
        <span class="ticker-chip" data-ticker-cycle="${key}">
          <strong>${escapeHtml(short)}</strong>
          <span data-cycle-label>${escapeHtml(c?.label || '—')}</span>
          <span class="ticker-mono" data-cycle-time>${escapeHtml(formatCountdown(c?.remainingSeconds))}</span>
        </span>
      `;
    }).join('<span class="ticker-sep" aria-hidden="true">|</span>');

    const goldLabel = goldTier?.refPrice != null
      ? `金垃圾 ${escapeHtml(formatNumber(goldTier.refPrice, 2))}p${rate ? ` · ${escapeHtml(formatNumber(rate, 2))}币/p` : ''}`
      : '金垃圾行情待加载';

    tickerEl.innerHTML = `
      <div class="ticker-inner">
        <span class="ticker-flag"><span class="ticker-dot"></span>始源快讯</span>
        <div class="ticker-items">
          ${cycleHtml}
          <span class="ticker-sep" aria-hidden="true">|</span>
          <span class="ticker-chip" data-ticker-baro>
            <strong data-baro-label>${escapeHtml(baroInfo.status)}</strong>
            <span class="ticker-mono" data-baro-time>${escapeHtml(baroInfo.countdown)}</span>
          </span>
          <span class="ticker-sep" aria-hidden="true">|</span>
          <span class="ticker-chip"><strong>${goldLabel}</strong></span>
        </div>
        <a class="ticker-back" href="../index.html">← 5 方案评选大厅</a>
      </div>
    `;
  }

  function renderMasthead() {
    const today = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(new Date());
    const modeLabel = lastSources.junk === 'api' || lastSources.worldstate === 'api' ? '在线实时模式' : '静态快照 + 确定性时钟';
    const markUrl = assets.resolveIcon('solrelay-mark');

    const tabsHtml = CHANNELS.map((ch) => `
      <button type="button" class="channel-tab${ch.id === activeChannel ? ' is-active' : ''}"
        data-channel="${ch.id}" aria-current="${ch.id === activeChannel ? 'page' : 'false'}">
        ${escapeHtml(ch.label)}
      </button>
    `).join('');

    mastheadEl.innerHTML = `
      <div class="masthead-topline">
        <span>NO. 45 · TAU 刊 · ${escapeHtml(today)} · ${escapeHtml(modeLabel)}</span>
        <button type="button" class="btn btn-sm" data-action="refresh" ${refreshing ? 'disabled' : ''}>
          ${refreshing ? '同步中…' : '刷新行情实况'}
        </button>
      </div>
      <div class="masthead-main">
        <button type="button" class="brand-lockup" data-channel="frontpage" aria-label="返回今日头版">
          <img class="brand-mark" src="${escapeHtml(markUrl)}" alt="SolRelay 徽标" width="42" height="42">
          <span>
            <h1 class="brand-title">暖阳中继站 <span>· SolRelay</span></h1>
            <p class="brand-sub">始源星系每日情报与天诺军械库</p>
          </span>
        </button>
        <nav class="channel-nav" aria-label="频道导航">${tabsHtml}</nav>
        <button type="button" class="mr-capsule" data-channel="arsenal" title="点击进入军械库图鉴" id="mr-capsule">
          ${renderMrInner()}
        </button>
      </div>
    `;
  }

  mastheadEl.addEventListener('click', (event) => {
    const refreshBtn = event.target.closest('[data-action="refresh"]');
    if (refreshBtn) {
      onRefresh?.();
      return;
    }
    const navBtn = event.target.closest('[data-channel]');
    if (navBtn) {
      onNavigate?.(navBtn.dataset.channel);
    }
  });

  function render(snapshot) {
    if (snapshot?.sources) lastSources = snapshot.sources;
    renderTicker();
    renderMasthead();
  }

  function setActiveChannel(channel) {
    activeChannel = channel;
    mastheadEl.querySelectorAll('.channel-tab').forEach((btn) => {
      const isCurrent = btn.dataset.channel === channel;
      btn.classList.toggle('is-active', isCurrent);
      btn.setAttribute('aria-current', isCurrent ? 'page' : 'false');
    });
  }

  function updateMrCapsule() {
    const el = mastheadEl.querySelector('#mr-capsule');
    if (el) el.innerHTML = renderMrInner();
  }

  function setRefreshing(next) {
    refreshing = Boolean(next);
    const btn = mastheadEl.querySelector('[data-action="refresh"]');
    if (btn) {
      btn.disabled = refreshing;
      btn.textContent = refreshing ? '同步中…' : '刷新行情实况';
    }
  }

  function tick(cycles, baro) {
    for (const { key } of CYCLE_META) {
      const node = tickerEl.querySelector(`[data-ticker-cycle="${key}"]`);
      const c = cycles[key];
      if (!node || !c) continue;
      const lbl = node.querySelector('[data-cycle-label]');
      const tm = node.querySelector('[data-cycle-time]');
      if (lbl) lbl.textContent = c.label;
      if (tm) tm.textContent = formatCountdown(c.remainingSeconds);
    }
    const baroNode = tickerEl.querySelector('[data-ticker-baro]');
    if (baroNode) {
      const info = computeBaroSummary(baro, formatCountdown);
      const lbl = baroNode.querySelector('[data-baro-label]');
      const tm = baroNode.querySelector('[data-baro-time]');
      if (lbl) lbl.textContent = info.status;
      if (tm) tm.textContent = info.countdown;
    }
  }

  return { render, setActiveChannel, updateMrCapsule, setRefreshing, tick };
}
