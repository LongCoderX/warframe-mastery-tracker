import { createAppContainer } from './core/container.js';
import { createBountyBoardComponent } from './core/bountyBoardComponent.js';
import { createHeaderTickerView } from './views/headerTickerView.js';
import { createFrontpageView } from './views/frontpageView.js';
import { createArsenalView } from './views/arsenalView.js';
import { createMarketView } from './views/marketView.js';
import { createQuestWeeklyView } from './views/questWeeklyView.js';
import { createDetailDrawerView } from './views/detailDrawerView.js';
import { createArticleReaderView } from './views/articleReaderView.js';

const VALID_CHANNELS = new Set(['frontpage', 'bounties', 'arsenal', 'market', 'quests', 'weekly']);

function readHashChannel() {
  const raw = String(window.location.hash || '').replace(/^#/, '').split('?')[0];
  return VALID_CHANNELS.has(raw) ? raw : 'frontpage';
}

async function bootstrap() {
  const tickerEl = document.getElementById('breaking-ticker');
  const mastheadEl = document.getElementById('masthead');
  const viewRoot = document.getElementById('view-root');
  const drawerEl = document.getElementById('detail-drawer');
  const readerEl = document.getElementById('article-reader');

  let container;
  try {
    container = await createAppContainer({ basePath: './' });
  } catch (error) {
    const msg = error?.message || '初始化失败';
    const box = document.createElement('div');
    box.className = 'empty-note';
    box.textContent = `无法加载暖阳中继站核心数据：${String(msg)}`;
    viewRoot.replaceChildren(box);
    return;
  }

  let activeChannel = readHashChannel();
  let lastSnapshot = container.initialSnapshot;

  const drawerView = createDetailDrawerView({
    rootEl: drawerEl,
    mastery: container.mastery,
    assets: container.assets,
    utils: container.utils,
    onMasteryChange: () => {
      headerView.updateMrCapsule();
      if (activeChannel === 'arsenal') arsenalView.render();
    },
  });

  const readerView = createArticleReaderView({
    rootEl: readerEl,
    utils: container.utils,
  });

  const openArticle = (articleId) => {
    const list = lastSnapshot?.worldState?.news || [];
    readerView.open(articleId, list);
  };

  const openGuide = (guideId) => readerView.open(guideId, container.news.getEditorialGuides());

  const headerView = createHeaderTickerView({
    tickerEl,
    mastheadEl,
    worldState: container.worldState,
    mastery: container.mastery,
    market: container.market,
    profile: container.profile,
    assets: container.assets,
    utils: container.utils,
    onNavigate: (channel, opts) => navigate(channel, opts),
    onRefresh: () => handleRefresh(),
    onOpenArticle: openArticle,
    onProfileChange: () => renderActiveChannel(),
  });

  const frontpageView = createFrontpageView({
    rootEl: viewRoot,
    worldState: container.worldState,
    mastery: container.mastery,
    weekly: container.weekly,
    news: container.news,
    profile: container.profile,
    assets: container.assets,
    utils: container.utils,
    onNavigate: (channel, opts) => navigate(channel, opts),
    onOpenItem: (itemId) => drawerView.open(itemId),
    onOpenArticle: openArticle,
    onOpenGuide: openGuide,
  });

  const arsenalView = createArsenalView({
    rootEl: viewRoot,
    mastery: container.mastery,
    weaponGraph: container.weaponGraph,
    assets: container.assets,
    utils: container.utils,
    onMasteryChange: () => headerView.updateMrCapsule(),
    onOpenItem: (itemId) => drawerView.open(itemId),
  });

  const marketView = createMarketView({
    rootEl: viewRoot,
    market: container.market,
    assets: container.assets,
    utils: container.utils,
    onRefresh: () => handleRefresh(),
  });

  const questWeeklyView = createQuestWeeklyView({
    rootEl: viewRoot,
    mastery: container.mastery,
    quests: container.quests,
    weekly: container.weekly,
    news: container.news,
    profile: container.profile,
    assets: container.assets,
    utils: container.utils,
    onOpenItem: (itemId) => drawerView.open(itemId),
  });

  const bountyBoard = createBountyBoardComponent({
    bounties: container.bounties,
    assets: container.assets,
    utils: container.utils,
  });

  function renderActiveChannel() {
    headerView.setActiveChannel(activeChannel);
    if (activeChannel === 'frontpage') {
      frontpageView.render(lastSnapshot?.worldState);
    } else if (activeChannel === 'bounties') {
      bountyBoard.render(viewRoot, { onRefresh: () => handleRefresh() });
    } else if (activeChannel === 'arsenal') {
      arsenalView.render();
    } else if (activeChannel === 'market') {
      marketView.render();
    } else if (activeChannel === 'quests') {
      questWeeklyView.renderQuests();
    } else if (activeChannel === 'weekly') {
      questWeeklyView.renderWeekly();
    }
  }

  function navigate(channel, opts = {}) {
    if (!VALID_CHANNELS.has(channel)) return;
    drawerView.close();
    activeChannel = channel;
    if (channel === 'market' && opts.subtab) marketView.setSubtab(opts.subtab);
    if (channel === 'arsenal' && opts.subtab) arsenalView.setSubtab(opts.subtab);
    if (window.location.hash !== `#${channel}`) {
      history.replaceState(null, '', `#${channel}`);
    }
    renderActiveChannel();
    if (opts.scrollTop !== false) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleRefresh() {
    headerView.setRefreshing(true);
    try {
      lastSnapshot = await container.refreshAll({ force: true });
      headerView.render(lastSnapshot);
      renderActiveChannel();
    } finally {
      headerView.setRefreshing(false);
    }
  }

  window.addEventListener('solrelay:data-updated', (e) => {
    if (e?.detail) {
      lastSnapshot = e.detail;
      headerView.render(lastSnapshot);
      renderActiveChannel();
    }
  });

  window.addEventListener('hashchange', () => {
    const next = readHashChannel();
    if (next !== activeChannel) {
      drawerView.close();
      activeChannel = next;
      renderActiveChannel();
    }
  });

  headerView.render(lastSnapshot);
  renderActiveChannel();

  setInterval(() => {
    const cycles = container.worldState.computeCycles();
    const baro = container.market.getBaroSnapshot();
    headerView.tick(cycles, baro);
    if (activeChannel === 'frontpage') frontpageView.tick(cycles);
    if (activeChannel === 'bounties') bountyBoard.tick(viewRoot);
  }, 1000);
}

bootstrap();
