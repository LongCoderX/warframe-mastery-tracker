import { createAppContainer } from '../core/container.js';
import { createSanctuaryNavView } from './views/sanctuaryNavView.js';
import { createJourneyHallView } from './views/journeyHallView.js';
import { createFoundryHallView } from './views/foundryHallView.js';
import { createBazaarHallView } from './views/bazaarHallView.js';
import { createObservatoryHallView } from './views/observatoryHallView.js';
import { createGalleryHallView } from './views/galleryHallView.js';

const HALLS = new Set(['journey', 'foundry', 'bazaar', 'observatory', 'gallery']);

async function bootstrap() {
  const stageEl = document.getElementById('sanctuaryStage');
  const navEl = document.getElementById('sanctuaryNav');
  const drawerHost = document.getElementById('foundryDrawerHost');
  const refreshBtn = document.getElementById('refreshBtn');
  const mrCrestBtn = document.getElementById('mrCrestBtn');
  const mrCrestRank = document.getElementById('mrCrestRank');
  const mrCrestCount = document.getElementById('mrCrestCount');
  const sourceDot = document.getElementById('sourceDot');
  const sourceLabel = document.getElementById('sourceLabel');

  let container;
  try {
    container = await createAppContainer({ basePath: '../../' });
  } catch (error) {
    stageEl.innerHTML = '<div class="orokin-card boot-panel"><p class="boot-title">圣殿初始化失败</p><p class="boot-sub" id="bootErr"></p></div>';
    const errEl = stageEl.querySelector('#bootErr');
    if (errEl) errEl.textContent = String(error?.message || error);
    return;
  }

  let activeHall = HALLS.has(location.hash.slice(1)) ? location.hash.slice(1) : 'journey';
  let snapshot = container.initialSnapshot;

  function syncMasthead() {
    const stats = container.mastery.getStats();
    mrCrestRank.textContent = stats.mrLabel;
    mrCrestCount.textContent = `${stats.mastered} / ${stats.total}`;

    const sources = snapshot?.sources || {};
    const liveApi = sources.worldstate === 'api' || sources.junk === 'api' || sources.baro === 'api';
    sourceDot.className = `source-dot ${liveApi ? 'is-api' : 'is-static'}`;
    sourceLabel.textContent = liveApi ? '始源星系 API 联机' : '典藏静态快照 · 离线星历';
  }

  const sharedDeps = {
    mastery: container.mastery,
    market: container.market,
    worldState: container.worldState,
    quests: container.quests,
    weekly: container.weekly,
    news: container.news,
    bounties: container.bounties,
    assets: container.assets,
    utils: container.utils,
    drawerHost,
    getSnapshot: () => snapshot,
    onRefresh: async () => {
      snapshot = await container.refreshAll({ force: true });
      renderAll();
    },
    onNavigate: navigate,
    onStateChanged: () => renderAll(),
  };

  const navView = createSanctuaryNavView({
    ...sharedDeps,
    onSelectHall: navigate,
  });

  const views = {
    journey: createJourneyHallView(sharedDeps),
    foundry: createFoundryHallView(sharedDeps),
    bazaar: createBazaarHallView(sharedDeps),
    observatory: createObservatoryHallView(sharedDeps),
    gallery: createGalleryHallView(sharedDeps),
  };

  function renderAll() {
    syncMasthead();
    navView.render(navEl, activeHall);
    const view = views[activeHall] || views.journey;
    view.render(stageEl);
  }

  function navigate(hall) {
    if (!HALLS.has(hall)) return;
    activeHall = hall;
    if (location.hash.slice(1) !== hall) history.replaceState(null, '', `#${hall}`);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  mrCrestBtn?.addEventListener('click', () => navigate('foundry'));

  refreshBtn?.addEventListener('click', async () => {
    if (refreshBtn.classList.contains('is-busy')) return;
    refreshBtn.classList.add('is-busy');
    try {
      snapshot = await container.refreshAll({ force: true });
      renderAll();
    } finally {
      refreshBtn.classList.remove('is-busy');
    }
  });

  window.addEventListener('solrelay:data-updated', (e) => {
    if (e?.detail) {
      snapshot = e.detail;
      renderAll();
    }
  });

  window.addEventListener('hashchange', () => {
    const next = location.hash.slice(1);
    if (HALLS.has(next) && next !== activeHall) navigate(next);
  });

  const tickTimer = window.setInterval(() => {
    const current = views[activeHall];
    if (typeof current?.tick === 'function') current.tick(stageEl);
  }, 1000);
  window.addEventListener('beforeunload', () => window.clearInterval(tickTimer));

  renderAll();
}

bootstrap();
