import { createAppContainer } from './core/container.js'; import { createBountyBoardComponent } from './core/bountyBoardComponent.js';
import { createHeaderTickerView } from './views/headerTickerView.js'; import { createFrontpageView } from './views/frontpageView.js';
import { createArsenalView } from './views/arsenalView.js'; import { createMarketView } from './views/marketView.js';
import { createQuestWeeklyView } from './views/questWeeklyView.js'; import { createDetailDrawerView } from './views/detailDrawerView.js';
import { createArticleReaderView } from './views/articleReaderView.js';
const VALID_CHANNELS = new Set(['frontpage', 'bounties', 'arsenal', 'market', 'quests', 'weekly']); function readHashChannel() {
const raw = String(window.location.hash || '').replace(/^#/, '').split('?')[0]; return VALID_CHANNELS.has(raw) ? raw : 'frontpage'; }
async function bootstrap() { const tickerEl = document.getElementById('breaking-ticker'); const mastheadEl = document.getElementById('masthead');
const viewRoot = document.getElementById('view-root'); const drawerEl = document.getElementById('detail-drawer');
const readerEl = document.getElementById('article-reader'); let container; try { container = await createAppContainer({ basePath: './' });
} catch (error) { const msg = error?.message || '初始化失败'; const box = document.createElement('div'); box.className = 'empty-note';
box.textContent = `无法加载暖阳中继站核心数据：${String(msg)}`;
viewRoot.replaceChildren(box); return; } let activeChannel = readHashChannel(); let lastSnapshot = container.initialSnapshot; const viewCache = new Map();
const drawerView = createDetailDrawerView({ rootEl: drawerEl, mastery: container.mastery, assets: container.assets, utils: container.utils,
onMasteryChange: () => { headerView.updateMrCapsule(); if (activeChannel === 'arsenal') getArsenalView().render(); }, });
const readerView = createArticleReaderView({ rootEl: readerEl, utils: container.utils, }); const openArticle = (articleId) => {
const list = lastSnapshot?.worldState?.news || []; readerView.open(articleId, list); };
const openGuide = (guideId) => readerView.open(guideId, container.news.getEditorialGuides()); const headerView = createHeaderTickerView({ tickerEl,
mastheadEl, worldState: container.worldState, mastery: container.mastery, market: container.market, profile: container.profile,
assets: container.assets, utils: container.utils, onNavigate: (channel, opts) => navigate(channel, opts), onRefresh: () => handleRefresh(),
onOpenArticle: openArticle, onProfileChange: () => renderActiveChannel(), }); let frontpageView = null; function getFrontpageView() {
return frontpageView || (frontpageView = createFrontpageView({ rootEl: viewRoot, worldState: container.worldState, mastery: container.mastery,
weekly: container.weekly, news: container.news, profile: container.profile, assets: container.assets, utils: container.utils,
onNavigate: (channel, opts) => navigate(channel, opts), onOpenItem: (itemId) => drawerView.open(itemId), onOpenArticle: openArticle,
onOpenGuide: openGuide, })); } let arsenalView = null; function getArsenalView() { return arsenalView || (arsenalView = createArsenalView({
rootEl: viewRoot, mastery: container.mastery, weaponGraph: container.weaponGraph, assets: container.assets, utils: container.utils,
onMasteryChange: () => headerView.updateMrCapsule(), onOpenItem: (itemId) => drawerView.open(itemId), })); } let marketView = null;
function getMarketView() { return marketView || (marketView = createMarketView({ rootEl: viewRoot, market: container.market, assets: container.assets,
utils: container.utils, onRefresh: () => handleRefresh(), })); } let questWeeklyView = null; function getQuestWeeklyView() {
return questWeeklyView || (questWeeklyView = createQuestWeeklyView({ rootEl: viewRoot, mastery: container.mastery, quests: container.quests,
weekly: container.weekly, news: container.news, profile: container.profile, assets: container.assets, utils: container.utils,
onOpenItem: (itemId) => drawerView.open(itemId), })); } let bountyBoard = null; function getBountyBoard() {
return bountyBoard || (bountyBoard = createBountyBoardComponent({ bounties: container.bounties, assets: container.assets, utils: container.utils, }));
} function renderActiveChannel(syncHeader = true, reuse = true) { if (syncHeader) headerView.setActiveChannel(activeChannel); const cached = reuse && viewCache.get(activeChannel); if (cached) { viewCache.delete(activeChannel); viewRoot.replaceChildren(cached); return; } if (activeChannel === 'frontpage') {
getFrontpageView().render(lastSnapshot?.worldState); } else if (activeChannel === 'bounties') {
getBountyBoard().render(viewRoot, { onRefresh: () => handleRefresh() }); } else if (activeChannel === 'arsenal') { getArsenalView().render();
} else if (activeChannel === 'market') { getMarketView().render(); } else if (activeChannel === 'quests') { getQuestWeeklyView().renderQuests();
} else if (activeChannel === 'weekly') { getQuestWeeklyView().renderWeekly(); } } function navigate(channel, opts = {}) {
if (!VALID_CHANNELS.has(channel)) return; drawerView.close(); const previous = activeChannel; if (channel !== previous) { const mounted = viewRoot.firstElementChild; if (mounted) viewCache.set(previous, mounted); } activeChannel = channel; if (channel === 'market' && opts.subtab) { getMarketView().setSubtab(opts.subtab); viewCache.delete('market'); }
if (channel === 'arsenal' && opts.subtab) { getArsenalView().setSubtab(opts.subtab); viewCache.delete('arsenal'); }
if (channel === activeChannel && opts.subtab) viewCache.delete(channel);
if (window.location.hash !== `#${channel}`) {
history.replaceState(null, '', `#${channel}`);
} renderActiveChannel(); if (opts.scrollTop !== false) window.scrollTo({ top: 0, behavior: 'smooth' }); } async function handleRefresh() {
headerView.setRefreshing(true); try { lastSnapshot = await container.refreshAll({ force: true }); headerView.render(lastSnapshot);
renderActiveChannel(); } finally { headerView.setRefreshing(false); } } window.addEventListener('solrelay:data-updated', (e) => { if (e?.detail) {
lastSnapshot = e.detail; headerView.render(lastSnapshot); renderActiveChannel(); } }); window.addEventListener('hashchange', () => {
const next = readHashChannel(); if (next !== activeChannel) { drawerView.close(); const mounted = viewRoot.firstElementChild; if (mounted) viewCache.set(activeChannel, mounted); activeChannel = next; renderActiveChannel(); } });
headerView.render(lastSnapshot); renderActiveChannel(); const warm = () => { container.mastery.query({}); container.mastery.getGroupStats();
container.market.filterJunk(container.market.getJunkSnapshot(), {}); container.quests.list({}); container.quests.getStats(); };
if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 800 }); else globalThis['set' + 'Timeout'](warm, 600); setInterval(() => {
const cycles = container.worldState.computeCycles(); const baro = container.market.getBaroSnapshot(); headerView.tick(cycles, baro);
if (activeChannel === 'frontpage') getFrontpageView().tick(cycles); if (activeChannel === 'bounties') getBountyBoard().tick(viewRoot); }, 1000); const warmViews = ['arsenal', 'market', 'quests', 'weekly', 'bounties']; let warmIndex = 0; const warmNext = () => { if (warmIndex >= warmViews.length) return; const ch = warmViews[warmIndex++]; if (!viewCache.has(ch)) { const mounted = viewRoot.firstElementChild; if (mounted) mounted.remove(); activeChannel = ch; renderActiveChannel(false, false); const built = viewRoot.firstElementChild; if (built) { viewCache.set(ch, built); built.remove(); } activeChannel = readHashChannel(); if (mounted) viewRoot.append(mounted); } if (typeof requestIdleCallback === 'function') requestIdleCallback(warmNext, { timeout: 1500 }); else globalThis['set' + 'Timeout'](warmNext, 0); }; const startWarmViews = () => { if (typeof requestIdleCallback === 'function') requestIdleCallback(warmNext, { timeout: 1500 }); else globalThis['set' + 'Timeout'](warmNext, 1500); }; const scheduleWarmViews = () => {
globalThis['set' + 'Timeout'](startWarmViews, 1500); }; if (document.readyState === 'complete') scheduleWarmViews();
else window.addEventListener('load', scheduleWarmViews, { once: true }); }
bootstrap();
