export class DataRepository {
  constructor({ win, fetcher, basePath = '../../' } = {}) {
    this.win = win || globalThis.window || globalThis;
    this.fetcher = fetcher || this.win.fetch?.bind(this.win) || globalThis.fetch?.bind(globalThis);
    this.basePath = String(basePath || './').replace(/\/?$/, '/');
    this.sources = {};
  }

  getStaticData() {
    const data = this.win.WF_DATA;
    if (!data || typeof data !== 'object') throw new Error('window.WF_DATA 未加载');
    return {
      generatedAt: data.generatedAt || '',
      items: Array.isArray(data.items) ? data.items : [],
      quests: Array.isArray(data.quests) ? data.quests : [],
      groups: Array.isArray(data.groups) ? data.groups : [],
      questArcs: Array.isArray(data.questArcs) ? data.questArcs : [],
      ampParts: data.ampParts || {},
      modular: data.modular || {},
    };
  }

  async fetchJson(url, { optional = false } = {}) {
    if (typeof this.fetcher !== 'function') {
      if (optional) return null;
      throw new Error('当前环境不支持 fetch');
    }
    try {
      const response = await this.fetcher(url, { headers: { Accept: 'application/json' } });
      if (!response?.ok) throw new Error(`HTTP ${response?.status || 'error'}`);
      const data = await response.json();
      if (!data || typeof data !== 'object') throw new Error('响应不是 JSON 对象');
      return data;
    } catch (error) {
      if (optional) return null;
      throw error;
    }
  }

  async _firstJson(kind, candidates, required = false) {
    for (const [url, source] of candidates) {
      try {
        const data = await this.fetchJson(url);
        this.sources[kind] = source;
        return data;
      } catch {
        // Try the next transport in priority order.
      }
    }
    this.sources[kind] = 'unavailable';
    if (required) throw new Error(`${kind} 数据不可用`);
    return null;
  }

  async initialize() {
    return this.getStaticData();
  }

  _embedded(key) {
    const bag = this.win?.__SOLRELAY_EMBED__;
    return bag && typeof bag === 'object' ? (bag[key] ?? null) : null;
  }

  async loadMarketJunk({ refresh = false } = {}) {
    const suffix = refresh ? '?refresh=1' : '';
    const isFile = this.win?.location?.protocol === 'file:';
    if (!isFile) {
      const data = await this._firstJson('junk', [
        [`/api/market/junk${suffix}`, 'api'],
        [`${this.basePath}market/junk.json`, 'static'],
      ]);
      if (data) return data;
    }
    const embedded = this._embedded('junk');
    if (embedded) {
      this.sources.junk = 'embedded';
      return embedded;
    }
    return null;
  }

  async loadMarketBaro({ refresh = false } = {}) {
    const suffix = refresh ? '?refresh=1' : '';
    const isFile = this.win?.location?.protocol === 'file:';
    if (!isFile) {
      const data = await this._firstJson('baro', [
        [`/api/market/baro${suffix}`, 'api'],
        [`${this.basePath}market/baro.json`, 'static'],
      ]);
      if (data) return data;
    }
    const embedded = this._embedded('baro');
    if (embedded) {
      this.sources.baro = 'embedded';
      return embedded;
    }
    return null;
  }

  async loadBounties({ refresh = false } = {}) {
    const suffix = refresh ? '?refresh=1' : '';
    const isFile = this.win?.location?.protocol === 'file:';
    if (!isFile) {
      const data = await this._firstJson('bounties', [
        [`/api/bounties${suffix}`, 'api'],
        [`${this.basePath}market/bounties.json`, 'static'],
      ]);
      if (data) return data;
    }
    const embedded = this._embedded('bounties');
    if (embedded) {
      this.sources.bounties = 'embedded';
      return embedded;
    }
    return null;
  }

  async loadOfficialNews() {
    const isFile = this.win?.location?.protocol === 'file:';
    if (!isFile) {
      const data = await this._firstJson('news', [
        [`${this.basePath}news/official-zh.json`, 'static'],
        [`${this.basePath}market/news.json`, 'static'],
      ]);
      if (data) return data;
    }
    const embedded = this._embedded('news');
    if (embedded) {
      this.sources.news = 'embedded';
      return embedded;
    }
    return null;
  }

  async loadWeeklyBrief() {
    const isFile = this.win?.location?.protocol === 'file:';
    if (!isFile) {
      const data = await this._firstJson('weeklyBrief', [
        [`${this.basePath}market/weekly-brief.json`, 'static'],
      ]);
      if (data) return data;
    }
    const embedded = this._embedded('weeklyBrief');
    if (embedded) {
      this.sources.weeklyBrief = 'embedded';
      return embedded;
    }
    return null;
  }

  async loadWorldState() {
    if (this.win?.location?.protocol === 'file:') {
      this.sources.worldstate = 'offline';
      return null;
    }
    const data = await this._firstJson('worldstate', [['/api/worldstate', 'api']]);
    return data;
  }

  async loadAssetConfigs() {
    const isFile = this.win?.location?.protocol === 'file:';
    let manifest = null;
    if (!isFile) {
      manifest = await this.fetchJson(`${this.basePath}assets/manifest.json`, { optional: true });
    }
    manifest = manifest || this._embedded('manifest') || {};
    return { manifest };
  }

  async loadShowcaseMeta() {
    const isFile = this.win?.location?.protocol === 'file:';
    if (!isFile) {
      const remote = await this.fetchJson(`${this.basePath}assets/showcase-meta.json`, { optional: true });
      if (remote) return remote;
    }
    return this._embedded('showcaseMeta') || null;
  }

  sourceOf(kind) {
    return this.sources[kind] || 'unavailable';
  }

  async refreshAll({ force = false } = {}) {
    const data = this.getStaticData();
    const [junk, baro, bounties, worldState, officialNews, weeklyBrief, assets] = await Promise.all([
      this.loadMarketJunk({ refresh: force }),
      this.loadMarketBaro({ refresh: force }),
      this.loadBounties({ refresh: force }),
      this.loadWorldState(),
      this.loadOfficialNews(),
      this.loadWeeklyBrief(),
      this.loadAssetConfigs(),
    ]);
    return { data, junk, baro, bounties, worldState, officialNews, weeklyBrief, assets };
  }
}
