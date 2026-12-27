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

export async function createAppContainer(options = {}) {
  const basePath = String(options.basePath ?? '../../').replace(/\/?$/, '/');
  const win = options.win || globalThis.window || globalThis;
  const fetcher = options.fetcher || win.fetch?.bind(win) || globalThis.fetch?.bind(globalThis);
  let browserStorage = null;
  try {
    browserStorage = win.localStorage || null;
  } catch {
    browserStorage = null;
  }
  const storage = new LocalStorageAdapter(browserStorage, { namespace: 'solrelay' });
  const repo = new DataRepository({ win, fetcher, basePath });
  const initialData = await repo.initialize();
  const assetConfig = await repo.loadAssetConfigs();

  const worldState = new WorldStateService({ clock: options.clock, dataRepo: repo });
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
  const weekly = new WeeklyService({ storage, clock: options.clock });
  const news = new NewsGuideService();
  const assets = new AssetResolver({
    basePath,
    manifest: assetConfig.manifest,
    models3d: assetConfig.models3d,
    items: initialData.items,
  });

  async function refreshAll({ force = false } = {}) {
    const refreshed = await repo.refreshAll({ force });
    mastery.setCatalog(refreshed.data.items, refreshed.data.groups);
    quests.setCatalog(refreshed.data.quests, refreshed.data.questArcs);
    if (refreshed.junk) market.ingestJunk(refreshed.junk);
    if (refreshed.baro) market.ingestBaro(refreshed.baro);
    const world = await worldState.getSnapshot(refreshed.worldState);
    return {
      data: refreshed.data,
      junk: refreshed.junk,
      baro: refreshed.baro,
      worldState: world,
      sources: { ...repo.sources },
    };
  }

  const initialSnapshot = await refreshAll({ force: false });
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
    assets,
    initialSnapshot,
    refreshAll,
  };
}

export default createAppContainer;
