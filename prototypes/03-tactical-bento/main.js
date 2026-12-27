import { createAppContainer } from '../core/container.js';
import { createBountyBoardComponent } from '../core/bountyBoardComponent.js';
import { createBentoDashboardView } from './views/bentoDashboardView.js';
import { createArsenalDeckView } from './views/arsenalDeckView.js';
import { createMarketTerminalView } from './views/marketTerminalView.js';
import { createQuestBoardView } from './views/questBoardView.js';
import { createGuidesPanelView } from './views/guidesPanelView.js';
import { createItemModalView } from './views/itemModalView.js';

const ROUTES = new Set(['dashboard', 'arsenal', 'market', 'quests', 'bounties', 'guides']);

async function bootstrap() {
  const stageEl = document.getElementById('appStage');
  const dockEl = document.getElementById('floatingDock');
  const modalHost = document.getElementById('itemModalHost');
  const refreshBtn = document.getElementById('refreshBtn');
  const topMrText = document.getElementById('topMrText');
  const topMasteredText = document.getElementById('topMasteredText');
  const topSourceDot = document.getElementById('topSourceDot');
  const topSourceText = document.getElementById('topSourceText');

  let container;
  try {
    container = await createAppContainer({ basePath: '../../' });
  } catch (error) {
    stageEl.innerHTML = '<div class="boot-card"><h3>初始化失败</h3><p id="bootErrorMsg"></p></div>';
    const msgEl = stageEl.querySelector('#bootErrorMsg');
    if (msgEl) msgEl.textContent = String(error?.message || error);
    return;
  }

  let currentRoute = ROUTES.has(location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard';
  let snapshot = container.initialSnapshot;

  function syncTopbar() {
    const stats = container.mastery.getStats();
    topMrText.textContent = stats.mrLabel;
    topMasteredText.textContent = `${stats.mastered} / ${stats.total}`;

    const sources = snapshot?.sources || {};
    const liveApi = sources.worldstate === 'api' || sources.junk === 'api' || sources.baro === 'api';
    topSourceDot.className = `status-dot ${liveApi ? 'is-api' : 'is-static'}`;
    topSourceText.textContent = liveApi ? '实时 API 联机' : '静态快照 · 离线周期';
  }

  function navigate(route) {
    if (!ROUTES.has(route)) return;
    currentRoute = route;
    if (location.hash.slice(1) !== route) history.replaceState(null, '', `#${route}`);
    dockEl.querySelectorAll('.dock-item').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.route === route);
    });
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const sharedDeps = {
    mastery: container.mastery,
    market: container.market,
    worldState: container.worldState,
    quests: container.quests,
    weekly: container.weekly,
    news: container.news,
    assets: container.assets,
    utils: container.utils,
    getSnapshot: () => snapshot,
    onNavigate: navigate,
    onStateChanged: () => {
      syncTopbar();
      renderCurrentView();
    },
  };

  const itemModal = createItemModalView({
    ...sharedDeps,
    mountEl: modalHost,
  });

  const viewDeps = {
    ...sharedDeps,
    onOpenItem: (itemId) => itemModal.open(itemId),
  };

  const views = {
    dashboard: createBentoDashboardView(viewDeps),
    arsenal: createArsenalDeckView(viewDeps),
    market: createMarketTerminalView(viewDeps),
    quests: createQuestBoardView(viewDeps),
    bounties: createBountyBoardComponent({
      bounties: container.bounties,
      assets: container.assets,
      utils: container.utils,
    }),
    guides: createGuidesPanelView(viewDeps),
  };

  function renderCurrentView() {
    const view = views[currentRoute] || views.dashboard;
    if (currentRoute === 'bounties') {
      view.render(stageEl, { onRefresh: async () => { snapshot = await container.refreshAll({ force: true }); } });
    } else {
      view.render(stageEl);
    }
    syncTopbar();
  }

  dockEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-route]');
    if (btn) navigate(btn.dataset.route);
  });

  document.getElementById('topMrBadge')?.addEventListener('click', () => navigate('arsenal'));

  refreshBtn?.addEventListener('click', async () => {
    if (refreshBtn.classList.contains('is-busy')) return;
    refreshBtn.classList.add('is-busy');
    try {
      snapshot = await container.refreshAll({ force: true });
      renderCurrentView();
    } finally {
      refreshBtn.classList.remove('is-busy');
    }
  });

  window.addEventListener('solrelay:data-updated', (e) => {
    if (e?.detail) {
      snapshot = e.detail;
      renderCurrentView();
    }
  });

  window.addEventListener('hashchange', () => {
    const next = location.hash.slice(1);
    if (ROUTES.has(next) && next !== currentRoute) navigate(next);
  });

  const tickInterval = window.setInterval(() => {
    const activeView = views[currentRoute];
    if (typeof activeView?.tick === 'function') activeView.tick(stageEl);
  }, 1000);

  window.addEventListener('beforeunload', () => window.clearInterval(tickInterval));

  dockEl.querySelectorAll('.dock-item').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.route === currentRoute);
  });
  renderCurrentView();
}

bootstrap();
