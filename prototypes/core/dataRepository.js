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

  async loadMarketJunk({ refresh = false } = {}) {
    const suffix = refresh ? '?refresh=1' : '';
    return this._firstJson('junk', [
      [`/api/market/junk${suffix}`, 'api'],
      [`${this.basePath}market/junk.json`, 'static'],
    ]);
  }

  async loadMarketBaro({ refresh = false } = {}) {
    const suffix = refresh ? '?refresh=1' : '';
    return this._firstJson('baro', [
      [`/api/market/baro${suffix}`, 'api'],
      [`${this.basePath}market/baro.json`, 'static'],
    ]);
  }

  async loadWorldState() {
    const data = await this._firstJson('worldstate', [['/api/worldstate', 'api']]);
    return data;
  }

  async loadAssetConfigs() {
    const [manifest, models3d] = await Promise.all([
      this.fetchJson(`${this.basePath}assets/manifest.json`, { optional: true }),
      this.fetchJson(`${this.basePath}assets/3d/catalog.json`, { optional: true }),
    ]);
    return { manifest: manifest || {}, models3d: models3d || {} };
  }

  sourceOf(kind) {
    return this.sources[kind] || 'unavailable';
  }

  async refreshAll({ force = false } = {}) {
    const data = this.getStaticData();
    const [junk, baro, worldState, assets] = await Promise.all([
      this.loadMarketJunk({ refresh: force }),
      this.loadMarketBaro({ refresh: force }),
      this.loadWorldState(),
      this.loadAssetConfigs(),
    ]);
    return { data, junk, baro, worldState, assets };
  }
}
