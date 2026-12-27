const CAPSULES = [
  {
    id: 'feed',
    label: '社区广场',
    tone: 'tone-orange',
    svg: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z"/>',
  },
  {
    id: 'bounties',
    label: '平原赏金监控',
    tone: 'tone-coral',
    svg: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  },
  {
    id: 'arsenal',
    label: '查段位/军械库',
    tone: 'tone-amber',
    svg: '<path d="M12 3 4.5 6.5V12c0 4.8 3.2 8.7 7.5 10 4.3-1.3 7.5-5.2 7.5-10V6.5z"/><path d="m9 12 2 2 4-4"/>',
  },
  {
    id: 'junk',
    label: '查垃圾行情',
    tone: 'tone-gold',
    svg: '<circle cx="9.5" cy="14.5" r="5.5"/><path d="M14.5 9.5A5.5 5.5 0 1 0 10 4.2"/><path d="M9.5 12v5M7.5 14.5h4"/>',
  },
  {
    id: 'baro',
    label: '巴罗比价',
    tone: 'tone-rose',
    svg: '<polygon points="12 2 20 8.5 12 22 4 8.5 12 2"/><path d="M4 8.5h16M12 2v20"/>',
  },
  {
    id: 'quests',
    label: '系列任务',
    tone: 'tone-violet',
    svg: '<polygon points="12 2.5 14.9 8.4 21.5 9.3 16.7 13.9 17.9 20.5 12 17.3 6.1 20.5 7.3 13.9 2.5 9.3 9.1 8.4 12 2.5"/>',
  },
  {
    id: 'builds',
    label: '配卡流派',
    tone: 'tone-coral',
    svg: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9h8M8 13h5M8 17h3"/>',
  },
  {
    id: 'roadmap',
    label: '萌新路线',
    tone: 'tone-green',
    svg: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H13a3 3 0 0 0 3-3V8.5"/>',
  },
  {
    id: 'showcase3d',
    label: '3D 展柜',
    tone: 'tone-sky',
    svg: '<path d="M12 2.5 20 7v10l-8 4.5L4 17V7z"/><path d="M4 7l8 4.5L20 7M12 11.5V21.5"/>',
  },
];

export function createTopCapsulesView(deps) {
  const { assets, utils, onNavigate, onSearch, onRefresh } = deps;
  const esc = utils.escapeHtml;
  let rootEl = null;
  let activeRoute = 'feed';

  function iconSvg(path) {
    return `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  }

  function render(mountEl) {
    rootEl = mountEl;
    const brandSrc = esc(assets.resolveIcon('solrelay-mark'));
    const capsulesHtml = CAPSULES.map((item) => `
      <button
        type="button"
        class="tool-capsule ${item.id === activeRoute ? 'is-active' : ''}"
        data-route="${esc(item.id)}"
        aria-current="${item.id === activeRoute ? 'page' : 'false'}"
      >
        <span class="capsule-icon ${esc(item.tone)}">${iconSvg(item.svg)}</span>
        <span>${esc(item.label)}</span>
      </button>`).join('');

    mountEl.innerHTML = `
      <div class="topbar-row">
        <button type="button" class="brand-link" data-route="feed" aria-label="回到曦光天诺社区广场">
          <img class="brand-logo" src="${brandSrc}" alt="曦光天诺徽标" width="38" height="38" />
          <div>
            <div class="brand-name">曦光天诺 <span>DawnTenno</span></div>
            <div class="brand-sub">暖阳中继站 · 社区攻略工具箱</div>
          </div>
        </button>

        <form class="top-search" id="globalSearchForm" role="search">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--ink-muted);flex-shrink:0" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <line x1="20" y1="20" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            id="globalSearchInput"
            placeholder="搜 824 装备、Prime 垃圾、巴罗库存或系列任务…"
            aria-label="快捷搜索"
          />
          <button type="submit" class="top-search-btn">直达</button>
        </form>

        <div class="top-actions">
          <div class="source-chip" id="sourceStatusChip" title="当前数据源状态">
            <span class="source-dot" id="sourceStatusDot"></span>
            <span id="sourceStatusText">载入中…</span>
          </div>

          <button type="button" class="btn-ghost" id="refreshDataBtn" title="刷新实时行情与星图状态">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
            <span>刷新</span>
          </button>

          <a class="btn-pill" href="../index.html">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M19 12H5" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>返回 5 方案评选大厅</span>
          </a>
        </div>
      </div>

      <nav class="capsule-row" aria-label="八大高频工具快捷入口">
        <div class="capsule-dock" id="capsuleDock">${capsulesHtml}</div>
      </nav>
    `;

    mountEl.addEventListener('click', (event) => {
      const routeBtn = event.target.closest('[data-route]');
      if (routeBtn) onNavigate(routeBtn.dataset.route);
    });

    const form = mountEl.querySelector('#globalSearchForm');
    const input = mountEl.querySelector('#globalSearchInput');
    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      onSearch(input?.value.trim() || '');
    });

    const refreshBtn = mountEl.querySelector('#refreshDataBtn');
    refreshBtn?.addEventListener('click', async () => {
      if (refreshBtn.classList.contains('is-busy')) return;
      refreshBtn.classList.add('is-busy');
      try {
        await onRefresh();
      } finally {
        refreshBtn.classList.remove('is-busy');
      }
    });
  }

  function setActive(route) {
    activeRoute = route;
    if (!rootEl) return;
    rootEl.querySelectorAll('.tool-capsule[data-route]').forEach((btn) => {
      const on = btn.dataset.route === route;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-current', on ? 'page' : 'false');
    });
  }

  function setSourceStatus(snapshot) {
    if (!rootEl) return;
    const sources = snapshot?.sources || {};
    const live = sources.worldstate === 'api' || sources.junk === 'api' || sources.baro === 'api';
    const dot = rootEl.querySelector('#sourceStatusDot');
    const text = rootEl.querySelector('#sourceStatusText');
    if (dot) dot.className = `source-dot ${live ? 'is-api' : ''}`;
    if (text) text.textContent = live ? '实时 API 在线' : '静态快照 · 离线时钟';
  }

  function setSearchValue(val) {
    const input = rootEl?.querySelector('#globalSearchInput');
    if (input) input.value = String(val || '');
  }

  return { render, setActive, setSourceStatus, setSearchValue };
}
