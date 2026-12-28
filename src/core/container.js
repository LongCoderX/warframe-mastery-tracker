import { uiUtils } from './uiUtils.js';
import { LocalStorageAdapter } from './storageAdapter.js';
import { DataRepository } from './dataRepository.js';
import { WorldStateService } from './worldStateService.js';
import { MasteryService } from './masteryService.js';
import { MarketService } from './marketService.js';
import { QuestService } from './questService.js';
import { WeeklyService } from './weeklyService.js';
import { NewsGuideService } from './newsGuideService.js';
import { AssetResolver } from './assetResolver.js';
import { BountyWatchService } from './bountyWatchService.js';
import { PlayerProfileService } from './playerProfileService.js';
import { WeaponGraphService } from './weaponGraphService.js';

const FRESH_TTL_MS = 5 * 60 * 1000;

function isFreshSnapshot(snapshot, nowMs) {
  const ts = Date.parse(snapshot?.fetchedAt || '');
  return Number.isFinite(ts) && (nowMs - ts) < FRESH_TTL_MS;
}

function hasCjkText(value) {
  return /[\u4e00-\u9fff]/.test(String(value || ''));
}

function baroLocalizedRatio(snapshot) {
  const tradable = (snapshot?.inventory || []).filter((it) => it?.slug);
  if (!tradable.length) return 0;
  const localized = tradable.filter((it) => hasCjkText(it.zh)).length;
  return localized / tradable.length;
}

function pickBetterSnapshot(cached, embedded, { checkBaroLocale = false } = {}) {
  if (!cached) return embedded || null;
  if (!embedded) return cached;
  if (checkBaroLocale) {
    const cachedRatio = baroLocalizedRatio(cached);
    const embRatio = baroLocalizedRatio(embedded);
    if (embRatio > cachedRatio + 0.2) return embedded;
  }
  const cTs = Date.parse(cached?.fetchedAt || '') || 0;
  const eTs = Date.parse(embedded?.fetchedAt || '') || 0;
  return eTs > cTs ? embedded : cached;
}

export async function createAppContainer(options = {}) {
  const basePath = String(options.basePath ?? '../../').replace(/\/?$/, '/');
  const win = options.win || globalThis.window || globalThis;
  const fetcher = options.fetcher || win.fetch?.bind(win) || globalThis.fetch?.bind(globalThis);
  const clock = options.clock || (() => Date.now());

  let browserStorage = null;
  try {
    browserStorage = win.localStorage || null;
  } catch {
    browserStorage = null;
  }
  const storage = new LocalStorageAdapter(browserStorage, { namespace: 'solrelay' });
  const repo = new DataRepository({ win, fetcher, basePath });
  const initialData = await repo.initialize();

  // Instant 0ms bootstrap from embedded manifest/market snapshots + localStorage cache (SWR).
  const embedded = win?.__SOLRELAY_EMBED__ && typeof win.__SOLRELAY_EMBED__ === 'object'
    ? win.__SOLRELAY_EMBED__
    : null;
  const assetConfig = embedded?.manifest
    ? { manifest: embedded.manifest }
    : await repo.loadAssetConfigs();

  const worldState = new WorldStateService({ clock, dataRepo: repo });
  const mastery = new MasteryService({
    storage,
    items: initialData.items,
    groups: initialData.groups,
  });
  const market = new MarketService({ storage });
  const quests = new QuestService({
    storage,
    quests: initialData.quests,
    questArcs: initialData.questArcs,
  });
  const weekly = new WeeklyService({
    storage,
    clock,
    brief: embedded?.weeklyBrief || null,
  });
  const news = new NewsGuideService();
  const bounties = new BountyWatchService({ storage, win, clock });
  const profile = new PlayerProfileService({ storage });
  const weaponGraph = new WeaponGraphService({ mastery });
  const assets = new AssetResolver({
    basePath,
    manifest: assetConfig.manifest,
    items: initialData.items,
    win,
  });

  // Seed market instantly from localStorage or embedded snapshot (upgrading stale/English cache automatically).
  let junk = pickBetterSnapshot(market.getJunkSnapshot(), embedded?.junk);
  if (junk) {
    market.ingestJunk(junk);
    repo.sources.junk = 'cached';
  }

  let baro = pickBetterSnapshot(market.getBaroSnapshot(), embedded?.baro, { checkBaroLocale: true });
  if (baro) {
    market.ingestBaro(baro);
    repo.sources.baro = 'cached';
  }

  let bountySnap = pickBetterSnapshot(bounties.getSnapshot(), embedded?.bounties);
  if (bountySnap) {
    bounties.ingestSnapshot(bountySnap);
    repo.sources.bounties = 'cached';
  }

  const cachedWorld = storage.get('worldState.last', null);
  const embeddedNews = Array.isArray(embedded?.news?.items) ? embedded.news.items : [];
  const cachedNewsHasDocs = Array.isArray(cachedWorld?.news)
    && cachedWorld.news.length > 0
    && cachedWorld.news.some((it) => Boolean(it?.contentMd));
  const seededWorld = cachedWorld
    ? {
        ...cachedWorld,
        news: cachedNewsHasDocs ? cachedWorld.news : (embeddedNews.length ? embeddedNews : cachedWorld.news || []),
      }
    : (embeddedNews.length ? { news: embeddedNews } : null);
  const initialWorld = await worldState.getSnapshot(seededWorld);

  async function refreshAll({ force = false } = {}) {
    const refreshed = await repo.refreshAll({ force });
    mastery.setCatalog(refreshed.data.items, refreshed.data.groups);
    quests.setCatalog(refreshed.data.quests, refreshed.data.questArcs);
    if (refreshed.junk) market.ingestJunk(refreshed.junk);
    if (refreshed.baro) market.ingestBaro(refreshed.baro);
    if (refreshed.bounties) {
      bounties.ingestSnapshot(refreshed.bounties);
      bounties.triggerNotifications(refreshed.bounties);
    }
    if (refreshed.weeklyBrief) {
      weekly.setBrief(refreshed.weeklyBrief);
    }
    const fallbackNews = Array.isArray(refreshed.officialNews?.items)
      ? refreshed.officialNews.items
      : embeddedNews;
    const mergedRemoteWorld = refreshed.worldState
      ? {
          ...refreshed.worldState,
          news: Array.isArray(refreshed.worldState.news) && refreshed.worldState.news.length
            ? refreshed.worldState.news
            : fallbackNews,
        }
      : (fallbackNews.length ? { news: fallbackNews } : null);
    if (mergedRemoteWorld) storage.set('worldState.last', mergedRemoteWorld);
    const world = await worldState.getSnapshot(mergedRemoteWorld);
    const snapshot = {
      data: refreshed.data,
      junk: refreshed.junk || market.getJunkSnapshot(),
      baro: refreshed.baro || market.getBaroSnapshot(),
      bounties: refreshed.bounties || bounties.getSnapshot(),
      worldState: world,
      sources: { ...repo.sources },
    };
    if (typeof win.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      win.dispatchEvent(new CustomEvent('solrelay:data-updated', { detail: snapshot }));
    }
    return snapshot;
  }

  const initialSnapshot = {
    data: initialData,
    junk,
    baro,
    bounties: bountySnap,
    worldState: initialWorld,
    sources: { ...repo.sources },
  };

  // Stale-while-revalidate: never block initial render; refresh quietly only if stale on HTTP.
  const isFile = win?.location?.protocol === 'file:';
  const nowMs = clock();
  const hasWeeklyBrief = Boolean(embedded?.weeklyBrief?.tasks?.length);
  const needsRevalidate = !isFile && (
    !junk || !baro || !bountySnap || !hasWeeklyBrief || !(initialWorld?.news?.length) || !isFreshSnapshot(junk, nowMs) || !isFreshSnapshot(baro, nowMs) || !isFreshSnapshot(bountySnap, nowMs)
  );
  if (needsRevalidate) {
    Promise.resolve().then(() => refreshAll({ force: false }).catch(() => {}));
  }

  return {
    utils: uiUtils,
    storage,
    repo,
    worldState,
    mastery,
    market,
    quests,
    weekly,
    news,
    bounties,
    profile,
    weaponGraph,
    assets,
    initialSnapshot,
    refreshAll,
  };
}

export default createAppContainer;
