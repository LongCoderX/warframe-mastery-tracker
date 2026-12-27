import { createAppContainer } from '../core/container.js';
import { createBountyBoardComponent } from '../core/bountyBoardComponent.js';
import { createTopCapsulesView } from './views/topCapsulesView.js';
import { createCommunityFeedView } from './views/communityFeedView.js';
import { createAssistantSidebarView } from './views/assistantSidebarView.js';
import { createArsenalCardsView } from './views/arsenalCardsView.js';
import { createMarketCardsView } from './views/marketCardsView.js';
import { createQuestGuide3dView } from './views/questGuide3dView.js';

const ROUTES = new Set([
  'feed', 'bounties', 'arsenal', 'junk', 'baro', 'quests', 'builds', 'roadmap', 'showcase3d',
]);

async function bootstrap() {
  const topEl = document.getElementById('topBarMount');
  const mainEl = document.getElementById('mainColumn');
  const sidebarEl = document.getElementById('assistantSidebar');
  const modalHost = document.getElementById('detailModalHost');
  const toastHost = document.getElementById('toastHost');

  let container;
  try {
    container = await createAppContainer({ basePath: '../../' });
  } catch (error) {
    mainEl.innerHTML = '<div class="card boot-card"><h2>初始化失败</h2><p id="bootErrText"></p></div>';
    const errEl = mainEl.querySelector('#bootErrText');
    if (errEl) errEl.textContent = String(error?.message || error);
    return;
  }

  let currentRoute = ROUTES.has(location.hash.slice(1)) ? location.hash.slice(1) : 'feed';
  let snapshot = container.initialSnapshot;

  function showToast(message) {
    if (!toastHost) return;
    const node = document.createElement('div');
    node.className = 'toast-msg';
    node.textContent = String(message || '');
    toastHost.appendChild(node);
    window.setTimeout(() => node.remove(), 2600);
  }

  function navigate(route, { scroll = true } = {}) {
    if (!ROUTES.has(route)) return;
    currentRoute = route;
    if (location.hash.slice(1) !== route) history.replaceState(null, '', `#${route}`);
    topView.setActive(route);
    renderMain();
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const shared = {
    mastery: container.mastery,
    market: container.market,
    worldState: container.worldState,
    quests: container.quests,
    weekly: container.weekly,
    news: container.news,
    assets: container.assets,
    utils: container.utils,
    getSnapshot: () => snapshot,
    onNavigate: (route) => navigate(route),
    onToast: showToast,
  };

  const arsenalView = createArsenalCardsView({
    ...shared,
    modalHost,
    onStateChanged: () => renderAll(),
  });

  const marketView = createMarketCardsView(shared);

  const questGuideView = createQuestGuide3dView({
    ...shared,
    onOpenItem: (id) => arsenalView.openDetail(id),
    onStateChanged: () => renderAll(),
  });

  const bountyBoard = createBountyBoardComponent({
    bounties: container.bounties,
    assets: container.assets,
    utils: container.utils,
    onNotify: showToast,
  });

  const feedView = createCommunityFeedView({
    ...shared,
    onOpenItem: (id) => arsenalView.openDetail(id),
    onSelectJunkTier: (tier) => marketView.setJunkTier(tier),
  });

  const assistantView = createAssistantSidebarView({
    ...shared,
    onStateChanged: () => renderAll(),
  });

  const topView = createTopCapsulesView({
    assets: container.assets,
    utils: container.utils,
    onNavigate: (route) => navigate(route),
    onSearch: (query) => {
      if (currentRoute === 'junk' || currentRoute === 'baro') {
        marketView.setSearch(query, currentRoute);
        return renderMain();
      }
      if (currentRoute === 'quests') {
        questGuideView.setSearch(query);
        return renderMain();
      }
      arsenalView.setSearch(query);
      navigate('arsenal');
    },
    onRefresh: async () => {
      snapshot = await container.refreshAll({ force: true });
      topView.setSourceStatus(snapshot);
      renderAll();
      showToast('已刷新星图实况与市场行情');
    },
  });

  function renderMain() {
    if (currentRoute === 'feed') feedView.render(mainEl);
    else if (currentRoute === 'bounties') bountyBoard.render(mainEl, { onRefresh: async () => { snapshot = await container.refreshAll({ force: true }); } });
    else if (currentRoute === 'arsenal') arsenalView.render(mainEl);
    else if (currentRoute === 'junk' || currentRoute === 'baro') marketView.render(mainEl, currentRoute);
    else questGuideView.render(mainEl, currentRoute);
  }

  function renderAll() {
    renderMain();
    assistantView.render(sidebarEl);
  }

  topView.render(topEl);
  topView.setActive(currentRoute);
  topView.setSourceStatus(snapshot);
  renderAll();

  window.addEventListener('solrelay:data-updated', (e) => {
    if (e?.detail) {
      snapshot = e.detail;
      topView.setSourceStatus(snapshot);
      renderAll();
    }
  });

  window.addEventListener('hashchange', () => {
    const next = location.hash.slice(1);
    if (ROUTES.has(next) && next !== currentRoute) navigate(next);
  });

  const timer = window.setInterval(() => {
    assistantView.tick(sidebarEl);
    if (currentRoute === 'bounties') bountyBoard.tick(mainEl);
  }, 1000);
  window.addEventListener('beforeunload', () => window.clearInterval(timer));
}

bootstrap();
