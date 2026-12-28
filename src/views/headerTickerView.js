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

const RELAY_ZH = {
  'Larunda Relay (Mercury)': '水星·拉伦达中继站',
  'Strata Relay (Earth)': '地球·斯特拉塔中继站',
  'Kronia Relay (Saturn)': '土星·克罗尼亚中继站',
  'Orcus Relay (Pluto)': '冥王星·奥克斯中继站',
  'Vesper Relay (Venus)': '金星·维斯珀中继站',
};

function localizeRelay(location) {
  return RELAY_ZH[location] || location || '中继站';
}

function computeBaroSummary(baro, formatCountdown) {
  if (!baro) return { status: '巴罗待同步', countdown: '--:--:--' };
  const now = Date.now();
  const exp = baro.expiry ? Date.parse(baro.expiry) : NaN;
  const act = baro.activation ? Date.parse(baro.activation) : NaN;
  const place = localizeRelay(baro.location);
  if (baro.active && Number.isFinite(exp) && exp > now) {
    return { status: `巴罗在港 · ${place}`, countdown: formatCountdown((exp - now) / 1000) };
  }
  if (Number.isFinite(act) && act > now) {
    return { status: `巴罗返航 · ${place}`, countdown: formatCountdown((act - now) / 1000) };
  }
  return { status: `巴罗商队 · ${place}`, countdown: `${(baro.inventory || []).length} 件` };
}

export function createHeaderTickerView({
  tickerEl,
  mastheadEl,
  worldState,
  mastery,
  market,
  profile,
  assets,
  utils,
  onNavigate,
  onRefresh,
  onOpenArticle,
  onProfileChange,
}) {
  const { escapeHtml, safeUrl, formatCountdown, formatNumber } = utils;
  let activeChannel = 'frontpage';
  let refreshing = false;
  let officialNews = [];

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

  function buildTickerSegment() {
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
    }).join('<span class="ticker-sep" aria-hidden="true">·</span>');

    const goldLabel = goldTier?.refPrice != null
      ? `金垃圾参考 ${escapeHtml(formatNumber(goldTier.refPrice, 2))}p${rate ? ` (${escapeHtml(formatNumber(rate, 2))} 币/p)` : ''}`
      : '金垃圾行情待同步';

    const topNews = officialNews[0];
    const newsChip = topNews?.id
      ? `<button type="button" class="ticker-chip ticker-link ticker-link-btn" data-open-news="${escapeHtml(topNews.id)}"><strong>官方公告</strong> <span>${escapeHtml(topNews.title)} · 站内阅读</span></button>`
      : '';

    return `
      <div class="ticker-group">
        ${cycleHtml}
        <span class="ticker-sep" aria-hidden="true">·</span>
        <span class="ticker-chip" data-ticker-baro>
          <strong data-baro-label>${escapeHtml(baroInfo.status)}</strong>
          <span class="ticker-mono" data-baro-time>${escapeHtml(baroInfo.countdown)}</span>
        </span>
        <span class="ticker-sep" aria-hidden="true">·</span>
        <span class="ticker-chip"><strong>${goldLabel}</strong></span>
        ${newsChip ? `<span class="ticker-sep" aria-hidden="true">·</span>${newsChip}` : ''}
        <span class="ticker-sep" aria-hidden="true">·</span>
      </div>
    `;
  }

  function renderTicker() {
    const seg = buildTickerSegment();
    tickerEl.innerHTML = `
      <div class="ticker-inner">
        <span class="ticker-flag"><span class="ticker-dot"></span>始源快讯</span>
        <div class="ticker-viewport" title="鼠标悬停可暂停滚动">
          <div class="ticker-track">
            ${seg}
            ${seg}
          </div>
        </div>
      </div>
    `;
  }

  function renderMasthead() {
    const markUrl = assets.resolveIcon('solrelay-mark');
    const mode = profile?.getMode?.() || 'newbie';

    const tabsHtml = CHANNELS.map((ch) => `
      <button type="button" class="channel-tab${ch.id === activeChannel ? ' is-active' : ''}"
        data-channel="${ch.id}" aria-current="${ch.id === activeChannel ? 'page' : 'false'}">
        ${escapeHtml(ch.label)}
      </button>
    `).join('');

    mastheadEl.innerHTML = `
      <div class="masthead-main">
        <button type="button" class="brand-lockup" data-channel="frontpage" aria-label="返回今日头版">
          <img class="brand-mark" src="${escapeHtml(markUrl)}" alt="暖阳中继站徽标" width="42" height="42">
          <span>
            <h1 class="brand-title">暖阳中继站 <span>· SolRelay</span></h1>
            <p class="brand-sub">始源星系每日情报与天诺军械库</p>
          </span>
        </button>
        <nav class="channel-nav" aria-label="频道导航">${tabsHtml}</nav>
        <div class="masthead-right">
          <div class="profile-switch" role="group" aria-label="仓鼠模式切换">
            <button type="button" class="profile-switch__btn${mode === 'newbie' ? ' is-active' : ''}" data-profile-mode="newbie" aria-pressed="${mode === 'newbie' ? 'true' : 'false'}" title="显示萌新开图主线与配装引导">新仓鼠</button>
            <button type="button" class="profile-switch__btn${mode === 'veteran' ? ' is-active' : ''}" data-profile-mode="veteran" aria-pressed="${mode === 'veteran' ? 'true' : 'false'}" title="隐藏萌新开图引导，聚焦终局工具">老仓鼠</button>
          </div>
          <button type="button" class="btn btn-sm masthead-sync" data-action="refresh" ${refreshing ? 'disabled' : ''} title="手动刷新行情、赏金与世界状态">
            ${refreshing ? '同步中…' : '同步实况'}
          </button>
          <button type="button" class="mr-capsule" data-channel="arsenal" title="点击进入军械库图鉴" id="mr-capsule">
            ${renderMrInner()}
          </button>
        </div>
      </div>
    `;
  }

  tickerEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-open-news]');
    if (btn?.dataset.openNews) onOpenArticle?.(btn.dataset.openNews);
  });

  mastheadEl.addEventListener('click', (event) => {
    const modeBtn = event.target.closest('[data-profile-mode]');
    if (modeBtn && profile) {
      const nextMode = modeBtn.dataset.profileMode;
      if (nextMode !== profile.getMode() && profile.setMode(nextMode)) {
        mastheadEl.querySelectorAll('[data-profile-mode]').forEach((btn) => {
          const active = btn.dataset.profileMode === nextMode;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        onProfileChange?.(nextMode);
      }
      return;
    }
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
    if (Array.isArray(snapshot?.worldState?.news)) {
      officialNews = snapshot.worldState.news;
    }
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
      btn.textContent = refreshing ? '同步中…' : '同步实况';
    }
  }

  function tick(cycles, baro) {
    for (const { key } of CYCLE_META) {
      const c = cycles[key];
      if (!c) continue;
      tickerEl.querySelectorAll(`[data-ticker-cycle="${key}"]`).forEach((node) => {
        const lbl = node.querySelector('[data-cycle-label]');
        const tm = node.querySelector('[data-cycle-time]');
        if (lbl) lbl.textContent = c.label;
        if (tm) tm.textContent = formatCountdown(c.remainingSeconds);
      });
    }
    const info = computeBaroSummary(baro, formatCountdown);
    tickerEl.querySelectorAll('[data-ticker-baro]').forEach((baroNode) => {
      const lbl = baroNode.querySelector('[data-baro-label]');
      const tm = baroNode.querySelector('[data-baro-time]');
      if (lbl) lbl.textContent = info.status;
      if (tm) tm.textContent = info.countdown;
    });
  }

  return { render, setActiveChannel, updateMrCapsule, setRefreshing, tick };
}
