(() => {
  // prototypes/core/uiUtils.js
  var HTML_ENTITIES = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
  }
  var INVISIBLE_CHARS = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/;
  function safeUrl(value, { allowHttp = false } = {}) {
    const raw = String(value ?? "").trim();
    if (!raw || INVISIBLE_CHARS.test(raw) || /[\\"'<>]/.test(raw) || raw.startsWith("//"))
      return "";
    if (/&#/i.test(raw))
      return "";
    if (/^https?:\/\//i.test(raw)) {
      try {
        const parsed = new URL(raw);
        if (parsed.username || parsed.password)
          return "";
        const allowed = allowHttp ? ["http:", "https:"] : ["https:"];
        return allowed.includes(parsed.protocol) ? parsed.href : "";
      } catch {
        return "";
      }
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.includes(":"))
      return "";
    return raw;
  }
  function formatCountdown(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value))
      return "--:--:--";
    let remaining = Math.max(0, Math.floor(value));
    const days = Math.floor(remaining / 86400);
    remaining %= 86400;
    const hours = Math.floor(remaining / 3600);
    remaining %= 3600;
    const minutes = Math.floor(remaining / 60);
    const secs = remaining % 60;
    const clock = [hours, minutes, secs].map((part) => String(part).padStart(2, "0")).join(":");
    return days ? `${days}天 ${clock}` : clock;
  }
  function formatNumber(value, maximumFractionDigits = 0) {
    const number = Number(value);
    if (!Number.isFinite(number))
      return "—";
    return new Intl.NumberFormat("zh-CN", { maximumFractionDigits }).format(number);
  }
  function debounce(callback, wait = 200) {
    let timer;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => callback.apply(this, args), Math.max(0, Number(wait) || 0));
    };
  }
  function clsx(...values) {
    const classes = [];
    const append = (value) => {
      if (!value)
        return;
      if (Array.isArray(value))
        value.forEach(append);
      else if (typeof value === "object") {
        Object.entries(value).forEach(([key, enabled]) => enabled && classes.push(key));
      } else {
        classes.push(String(value));
      }
    };
    values.forEach(append);
    return classes.join(" ");
  }
  var uiUtils = {
    escapeHtml,
    safeUrl,
    formatCountdown,
    formatNumber,
    debounce,
    clsx
  };

  // prototypes/core/storageAdapter.js
  var BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
  var KEY_PATTERN = /^[A-Za-z0-9._:-]{1,80}$/;
  var encoder = new TextEncoder;
  function byteLength(value) {
    return encoder.encode(typeof value === "string" ? value : JSON.stringify(value)).length;
  }
  function sanitizeImport(value, depth = 0) {
    if (depth > 32)
      throw new Error("导入数据嵌套过深");
    if (value === null || ["string", "number", "boolean"].includes(typeof value))
      return value;
    if (Array.isArray(value))
      return value.map((entry) => sanitizeImport(entry, depth + 1));
    if (typeof value !== "object")
      throw new Error("导入数据包含不支持的值");
    const result = {};
    for (const [key, entry] of Object.entries(value)) {
      if (BLOCKED_KEYS.has(key))
        continue;
      result[key] = sanitizeImport(entry, depth + 1);
    }
    return result;
  }
  function memoryStorage() {
    const values = new Map;
    return {
      get length() {
        return values.size;
      },
      key(index) {
        return [...values.keys()][index] ?? null;
      },
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key, value) {
        values.set(String(key), String(value));
      },
      removeItem(key) {
        values.delete(String(key));
      }
    };
  }

  class LocalStorageAdapter {
    constructor(storage, options = {}) {
      this.storage = storage || memoryStorage();
      this.namespace = String(options.namespace || "solrelay");
      this.maxValueBytes = options.maxValueBytes || 512 * 1024;
      this.maxImportBytes = options.maxImportBytes || 1024 * 1024;
    }
    _physicalKey(key) {
      if (typeof key !== "string" || !KEY_PATTERN.test(key)) {
        throw new TypeError("存储键必须是 1-80 位安全字符");
      }
      return `${this.namespace}:${key}`;
    }
    get(key, fallback = null) {
      try {
        const raw = this.storage.getItem(this._physicalKey(key));
        if (raw == null)
          return fallback;
        const parsed = JSON.parse(raw);
        return sanitizeImport(parsed);
      } catch {
        return fallback;
      }
    }
    set(key, value) {
      try {
        const serialized = JSON.stringify(sanitizeImport(value));
        if (byteLength(serialized) > this.maxValueBytes)
          return false;
        this.storage.setItem(this._physicalKey(key), serialized);
        return true;
      } catch {
        return false;
      }
    }
    remove(key) {
      try {
        this.storage.removeItem(this._physicalKey(key));
        return true;
      } catch {
        return false;
      }
    }
    keys() {
      const prefix = `${this.namespace}:`;
      const result = [];
      for (let index = 0;index < this.storage.length; index += 1) {
        const key = this.storage.key(index);
        if (key?.startsWith(prefix))
          result.push(key.slice(prefix.length));
      }
      return result;
    }
    exportAll() {
      const result = {};
      for (const key of this.keys()) {
        const value = this.get(key);
        if (value !== null)
          result[key] = value;
      }
      return result;
    }
    importAll(payload, { replace = false } = {}) {
      try {
        if (typeof payload === "string" && byteLength(payload) > this.maxImportBytes) {
          throw new Error("导入文件超过体积限制");
        }
        const parsed = typeof payload === "string" ? JSON.parse(payload) : payload;
        if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
          throw new Error("导入内容必须是 JSON 对象");
        }
        const safe = sanitizeImport(parsed);
        const entries = Object.entries(safe);
        const prepared = [];
        let total = 0;
        for (const [key, value] of entries) {
          const physical = this._physicalKey(key);
          const serialized = JSON.stringify(value);
          const size = byteLength(serialized);
          if (size > this.maxValueBytes)
            throw new Error(`键 ${key} 超过单项体积限制`);
          total += size;
          if (total > this.maxImportBytes)
            throw new Error("导入文件超过体积限制");
          prepared.push([key, physical, serialized]);
        }
        if (replace)
          this.keys().forEach((key) => this.remove(key));
        const imported = [];
        for (const [key, physical, serialized] of prepared) {
          this.storage.setItem(physical, serialized);
          imported.push(key);
        }
        return { ok: imported.length === prepared.length, imported, error: "" };
      } catch (error) {
        return { ok: false, imported: [], error: error.message || "导入失败" };
      }
    }
  }

  // prototypes/core/dataRepository.js
  class DataRepository {
    constructor({ win, fetcher, basePath = "../../" } = {}) {
      this.win = win || globalThis.window || globalThis;
      this.fetcher = fetcher || this.win.fetch?.bind(this.win) || globalThis.fetch?.bind(globalThis);
      this.basePath = String(basePath || "./").replace(/\/?$/, "/");
      this.sources = {};
    }
    getStaticData() {
      const data = this.win.WF_DATA;
      if (!data || typeof data !== "object")
        throw new Error("window.WF_DATA 未加载");
      return {
        generatedAt: data.generatedAt || "",
        items: Array.isArray(data.items) ? data.items : [],
        quests: Array.isArray(data.quests) ? data.quests : [],
        groups: Array.isArray(data.groups) ? data.groups : [],
        questArcs: Array.isArray(data.questArcs) ? data.questArcs : [],
        ampParts: data.ampParts || {},
        modular: data.modular || {}
      };
    }
    async fetchJson(url, { optional = false } = {}) {
      if (typeof this.fetcher !== "function") {
        if (optional)
          return null;
        throw new Error("当前环境不支持 fetch");
      }
      try {
        const response = await this.fetcher(url, { headers: { Accept: "application/json" } });
        if (!response?.ok)
          throw new Error(`HTTP ${response?.status || "error"}`);
        const data = await response.json();
        if (!data || typeof data !== "object")
          throw new Error("响应不是 JSON 对象");
        return data;
      } catch (error) {
        if (optional)
          return null;
        throw error;
      }
    }
    async _firstJson(kind, candidates, required = false) {
      for (const [url, source] of candidates) {
        try {
          const data = await this.fetchJson(url);
          this.sources[kind] = source;
          return data;
        } catch {}
      }
      this.sources[kind] = "unavailable";
      if (required)
        throw new Error(`${kind} 数据不可用`);
      return null;
    }
    async initialize() {
      return this.getStaticData();
    }
    _embedded(key) {
      const bag = this.win?.__SOLRELAY_EMBED__;
      return bag && typeof bag === "object" ? bag[key] ?? null : null;
    }
    async loadMarketJunk({ refresh = false } = {}) {
      const suffix = refresh ? "?refresh=1" : "";
      const isFile = this.win?.location?.protocol === "file:";
      if (!isFile) {
        const data = await this._firstJson("junk", [
          [`/api/market/junk${suffix}`, "api"],
          [`${this.basePath}market/junk.json`, "static"]
        ]);
        if (data)
          return data;
      }
      const embedded = this._embedded("junk");
      if (embedded) {
        this.sources.junk = "embedded";
        return embedded;
      }
      return null;
    }
    async loadMarketBaro({ refresh = false } = {}) {
      const suffix = refresh ? "?refresh=1" : "";
      const isFile = this.win?.location?.protocol === "file:";
      if (!isFile) {
        const data = await this._firstJson("baro", [
          [`/api/market/baro${suffix}`, "api"],
          [`${this.basePath}market/baro.json`, "static"]
        ]);
        if (data)
          return data;
      }
      const embedded = this._embedded("baro");
      if (embedded) {
        this.sources.baro = "embedded";
        return embedded;
      }
      return null;
    }
    async loadBounties({ refresh = false } = {}) {
      const suffix = refresh ? "?refresh=1" : "";
      const isFile = this.win?.location?.protocol === "file:";
      if (!isFile) {
        const data = await this._firstJson("bounties", [
          [`/api/bounties${suffix}`, "api"],
          [`${this.basePath}market/bounties.json`, "static"]
        ]);
        if (data)
          return data;
      }
      const embedded = this._embedded("bounties");
      if (embedded) {
        this.sources.bounties = "embedded";
        return embedded;
      }
      return null;
    }
    async loadWorldState() {
      if (this.win?.location?.protocol === "file:") {
        this.sources.worldstate = "offline";
        return null;
      }
      const data = await this._firstJson("worldstate", [["/api/worldstate", "api"]]);
      return data;
    }
    async loadAssetConfigs() {
      const isFile = this.win?.location?.protocol === "file:";
      let manifest = null;
      let models3d = null;
      if (!isFile) {
        [manifest, models3d] = await Promise.all([
          this.fetchJson(`${this.basePath}assets/manifest.json`, { optional: true }),
          this.fetchJson(`${this.basePath}assets/3d/catalog.json`, { optional: true })
        ]);
      }
      manifest = manifest || this._embedded("manifest") || {};
      models3d = models3d || this._embedded("models3d") || [];
      return { manifest, models3d };
    }
    async loadShowcaseMeta() {
      const isFile = this.win?.location?.protocol === "file:";
      if (!isFile) {
        const remote = await this.fetchJson(`${this.basePath}assets/showcase-meta.json`, { optional: true });
        if (remote)
          return remote;
      }
      return this._embedded("showcaseMeta") || null;
    }
    sourceOf(kind) {
      return this.sources[kind] || "unavailable";
    }
    async refreshAll({ force = false } = {}) {
      const data = this.getStaticData();
      const [junk, baro, bounties, worldState, assets] = await Promise.all([
        this.loadMarketJunk({ refresh: force }),
        this.loadMarketBaro({ refresh: force }),
        this.loadBounties({ refresh: force }),
        this.loadWorldState(),
        this.loadAssetConfigs()
      ]);
      return { data, junk, baro, bounties, worldState, assets };
    }
  }

  // prototypes/core/worldStateService.js
  var CETUS_EPOCH = Date.UTC(2018, 0, 1, 0, 0, 38, 81);
  var VALLIS_EPOCH = Date.UTC(2018, 10, 10, 8, 13, 48);
  var DUVIRI_MOODS = [
    ["sorrow", "悲伤"],
    ["fear", "恐惧"],
    ["joy", "喜悦"],
    ["anger", "愤怒"],
    ["envy", "嫉妒"]
  ];
  function iso(timestamp) {
    return new Date(timestamp).toISOString().replace(".000Z", "Z");
  }
  function cycle(key, name, state, label, start, end, duration, now) {
    return {
      key,
      name,
      state,
      label,
      startedAt: iso(start),
      expiresAt: iso(end),
      remainingSeconds: Math.max(0, Math.ceil((end - now) / 1000)),
      durationSeconds: duration,
      progress: Math.max(0, Math.min(1, (now - start) / (duration * 1000)))
    };
  }

  class WorldStateService {
    constructor({ clock = () => Date.now(), dataRepo } = {}) {
      this.clock = clock;
      this.dataRepo = dataRepo;
    }
    computeCycles(nowValue = this.clock()) {
      const now = Number(nowValue);
      const cetusIndex = Math.floor((now - CETUS_EPOCH) / 9000000);
      const cetusStart = CETUS_EPOCH + cetusIndex * 9000000;
      const day = now - cetusStart < 6000000;
      const cetusEnd = cetusStart + (day ? 6000000 : 9000000);
      const cetus = cycle("cetus", "希图斯 / 夜灵平野", day ? "day" : "night", day ? "白昼" : "黑夜", cetusStart, cetusEnd, 9000, now);
      const cambion = cycle("cambion", "魔胎之境", day ? "fass" : "vome", day ? "Fass" : "Vome", cetusStart, cetusEnd, 9000, now);
      const vallisIndex = Math.floor((now - VALLIS_EPOCH) / 1600000);
      const vallisStart = VALLIS_EPOCH + vallisIndex * 1600000;
      const warm = now - vallisStart < 400000;
      const vallisEnd = vallisStart + (warm ? 400000 : 1600000);
      const vallis = cycle("vallis", "奥布山谷", warm ? "warm" : "cold", warm ? "温暖" : "寒冷", vallisStart, vallisEnd, 1600, now);
      const moodIndex = Math.floor(now / 7200000);
      const moodStart = moodIndex * 7200000;
      const [mood, moodLabel] = DUVIRI_MOODS[(moodIndex % 5 + 5) % 5];
      const duviri = cycle("duviri", "双衍王境", mood, moodLabel, moodStart, moodStart + 7200000, 7200, now);
      return { cetus, vallis, cambion, duviri };
    }
    getCycles(nowValue) {
      return this.computeCycles(nowValue);
    }
    async getSnapshot(remoteOverride) {
      let remote = remoteOverride;
      if (remote === undefined) {
        try {
          remote = await this.dataRepo?.loadWorldState?.();
        } catch {
          remote = null;
        }
      }
      const now = this.clock();
      const computed = this.computeCycles(now);
      const remoteCycles = remote?.cycles && typeof remote.cycles === "object" ? remote.cycles : {};
      const cycles = {};
      for (const key of Object.keys(computed)) {
        const candidate = remoteCycles[key];
        cycles[key] = candidate && candidate.state && candidate.expiresAt ? { ...computed[key], ...candidate } : computed[key];
      }
      const hasRemote = Boolean(remote);
      const notices = hasRemote ? Array.isArray(remote.notices) ? [...remote.notices] : ["周期由确定性公式计算，可离线使用。"] : ["未连接实时世界状态，当前显示完整离线周期推算。", "突击、执刑官猎杀、裂缝与奸商摘要需连接本地服务。"];
      return {
        generatedAt: iso(now),
        fetchedAt: remote?.fetchedAt || iso(now),
        source: hasRemote ? remote.source || "hybrid" : "offline",
        cycleSource: "formula",
        offline: Boolean(remote?.offline) || !hasRemote,
        stale: Boolean(remote?.stale),
        cycles,
        sortie: remote?.sortie || null,
        archonHunt: remote?.archonHunt || null,
        fissures: remote?.fissures || { count: 0, active: [], available: false },
        voidTrader: remote?.voidTrader || null,
        notices
      };
    }
  }

  // prototypes/core/masteryService.js
  var STORAGE_KEY = "masteryProgress";
  var VALID_STATES = new Set([0, 1, 2]);
  var BLOCKED_KEYS2 = new Set(["__proto__", "constructor", "prototype"]);
  function compareValues(left, right, key) {
    if (key === "name")
      return String(left.name || "").localeCompare(String(right.name || ""), "zh-CN");
    return Number(left[key] || 0) - Number(right[key] || 0);
  }

  class MasteryService {
    constructor({ storage, items = [], groups = [] } = {}) {
      this.storage = storage;
      this.setCatalog(items, groups);
      this.states = this._load();
    }
    setCatalog(items = [], groups = []) {
      this.items = Array.isArray(items) ? items : [];
      this.groups = Array.isArray(groups) ? groups : [];
      this.byId = new Map(this.items.map((item) => [item.id, item]));
      if (this.states)
        this._prune();
    }
    _load() {
      const stored = this.storage?.get?.(STORAGE_KEY, {}) || {};
      const source = stored.states && typeof stored.states === "object" ? stored.states : stored;
      const states = {};
      for (const [id, value] of Object.entries(source)) {
        if (this.byId.has(id) && VALID_STATES.has(Number(value)))
          states[id] = Number(value);
      }
      return states;
    }
    _prune() {
      for (const id of Object.keys(this.states)) {
        if (!this.byId.has(id))
          delete this.states[id];
      }
    }
    _save() {
      return this.storage?.set?.(STORAGE_KEY, { version: 1, states: this.states }) ?? false;
    }
    getState(id) {
      return this.states[id] || 0;
    }
    setState(id, state) {
      const value = Number(state);
      if (!this.byId.has(id) || !VALID_STATES.has(value))
        return false;
      if (value === 0)
        delete this.states[id];
      else
        this.states[id] = value;
      this._save();
      return true;
    }
    cycleState(id) {
      if (!this.byId.has(id))
        return -1;
      const next = (this.getState(id) + 1) % 3;
      this.setState(id, next);
      return next;
    }
    getStats() {
      const stats = { total: this.items.length, untouched: 0, built: 0, mastered: 0, masteryPoints: 0 };
      for (const item of this.items) {
        const state = this.getState(item.id);
        if (state === 0)
          stats.untouched += 1;
        if (state >= 1)
          stats.built += 1;
        if (state === 2) {
          stats.mastered += 1;
          stats.masteryPoints += Number(item.points || 0);
        }
      }
      const pts = stats.masteryPoints;
      if (pts < 2250000) {
        stats.mr = Math.floor(Math.sqrt(pts / 2500));
        stats.nextMrPoints = 2500 * (stats.mr + 1) * (stats.mr + 1);
        stats.mrLabel = `MR ${stats.mr}`;
      } else {
        const lr = Math.floor((pts - 2250000) / 147500);
        stats.mr = 30 + lr;
        stats.nextMrPoints = 2250000 + (lr + 1) * 147500;
        stats.mrLabel = lr > 0 ? `LR ${lr}` : "MR 30";
      }
      stats.nextMrRemaining = Math.max(0, stats.nextMrPoints - pts);
      return stats;
    }
    getGroupStats() {
      const stats = {};
      for (const group of this.groups) {
        stats[group.k] = { key: group.k, name: group.n, total: 0, built: 0, mastered: 0, points: 0 };
      }
      for (const item of this.items) {
        const key = item.group || "other";
        stats[key] ||= { key, name: key, total: 0, built: 0, mastered: 0, points: 0 };
        const state = this.getState(item.id);
        stats[key].total += 1;
        if (state >= 1)
          stats[key].built += 1;
        if (state === 2) {
          stats[key].mastered += 1;
          stats[key].points += Number(item.points || 0);
        }
      }
      return stats;
    }
    getMissingDependencies(id) {
      const item = this.byId.get(id);
      if (!item)
        return [];
      return (item.deps || []).filter(([dependencyId]) => this.getState(dependencyId) < 1).map(([dependencyId, count]) => ({ id: dependencyId, count, item: this.byId.get(dependencyId) || null }));
    }
    query({ group = "all", status = "all", search = "", sort = "name", order = "asc" } = {}) {
      const needle = String(search || "").trim().toLowerCase();
      const rows = this.items.filter((item) => {
        const state = this.getState(item.id);
        if (group !== "all" && item.group !== group)
          return false;
        if (status === "untouched" && state !== 0)
          return false;
        if (status === "built" && state !== 1)
          return false;
        if (status === "mastered" && state !== 2)
          return false;
        if (status === "notMastered" && state === 2)
          return false;
        if (status === "needsDependency" && !this.getMissingDependencies(item.id).length)
          return false;
        if (status === "craftable" && this.getMissingDependencies(item.id).length)
          return false;
        if (!needle)
          return true;
        return [item.name, item.en, item.type, item.sub, item.owner].some((field) => String(field || "").toLowerCase().includes(needle));
      });
      const direction = order === "desc" ? -1 : 1;
      return rows.sort((left, right) => {
        let result;
        if (sort === "state")
          result = this.getState(left.id) - this.getState(right.id);
        else if (sort === "dependencies")
          result = (left.deps?.length || 0) - (right.deps?.length || 0);
        else
          result = compareValues(left, right, sort);
        return result * direction || String(left.name).localeCompare(String(right.name), "zh-CN");
      });
    }
    getDependencyTree(id, ancestors = new Set) {
      const item = this.byId.get(id);
      if (!item)
        return null;
      if (ancestors.has(id))
        return { item, count: 1, state: this.getState(id), children: [], cyclic: true };
      const nextAncestors = new Set(ancestors).add(id);
      const children = (item.deps || []).map(([dependencyId, count]) => ({
        ...this.getDependencyTree(dependencyId, nextAncestors),
        count,
        state: this.getState(dependencyId)
      }));
      return { item, count: 1, state: this.getState(id), children };
    }
    getUsedFor(id) {
      return this.items.filter((item) => (item.deps || []).some(([dependencyId]) => dependencyId === id)).map((item) => ({
        item,
        count: item.deps.find(([dependencyId]) => dependencyId === id)?.[1] || 1,
        state: this.getState(item.id)
      }));
    }
    exportJSON() {
      return JSON.stringify({ version: 1, states: this.states }, null, 2);
    }
    importJSON(input) {
      try {
        if (typeof input === "string" && input.length > 1024 * 1024) {
          throw new Error("导入文件超过 1MB 限制");
        }
        const parsed = typeof input === "string" ? JSON.parse(input) : input;
        const source = parsed?.states && typeof parsed.states === "object" ? parsed.states : parsed;
        if (!source || Array.isArray(source) || typeof source !== "object")
          throw new Error("进度格式无效");
        const next = {};
        let skipped = 0;
        for (const [id, rawState] of Object.entries(source)) {
          const validInt = typeof rawState === "number" && Number.isInteger(rawState) && VALID_STATES.has(rawState);
          if (BLOCKED_KEYS2.has(id) || !this.byId.has(id) || !validInt) {
            skipped += 1;
            continue;
          }
          if (rawState > 0)
            next[id] = rawState;
        }
        this.states = next;
        this._save();
        return { ok: true, imported: Object.keys(next).length, skipped, error: "" };
      } catch (error) {
        return { ok: false, imported: 0, skipped: 0, error: error.message || "导入失败" };
      }
    }
  }

  // prototypes/core/marketService.js
  var JUNK_KEY = "market.junk";
  var BARO_KEY = "market.baro";
  function finiteNumber(value) {
    if (value === null || value === undefined || value === "")
      return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  function sortValue(row, key) {
    if (key === "name")
      return String(row.zh || row.en || "").toLowerCase();
    if (key === "tier")
      return String(row.tier || "");
    return finiteNumber(row[key]);
  }

  class MarketService {
    constructor({ storage } = {}) {
      this.storage = storage;
    }
    ingestJunk(snapshot) {
      if (!snapshot || !Array.isArray(snapshot.items))
        return false;
      return this.storage?.set?.(JUNK_KEY, snapshot) ?? false;
    }
    getJunkSnapshot() {
      return this.storage?.get?.(JUNK_KEY, null) || null;
    }
    ingestBaro(snapshot) {
      if (!snapshot || !Array.isArray(snapshot.inventory))
        return false;
      return this.storage?.set?.(BARO_KEY, snapshot) ?? false;
    }
    getBaroSnapshot() {
      return this.storage?.get?.(BARO_KEY, null) || null;
    }
    filterJunk(snapshot, { tier = "all", search = "", sort = "dpp", order = "desc" } = {}) {
      if (!snapshot || !Array.isArray(snapshot.items)) {
        return { ...snapshot || {}, items: [], visibleCount: 0 };
      }
      const needle = String(search || "").trim().toLowerCase();
      const rows = snapshot.items.filter((item) => {
        if (tier !== "all" && item.tier !== tier)
          return false;
        if (!needle)
          return true;
        return [item.zh, item.en, item.rootZh, item.slug].some((field) => String(field || "").toLowerCase().includes(needle));
      });
      const direction = order === "asc" ? 1 : -1;
      rows.sort((left, right) => {
        const a = sortValue(left, sort);
        const b = sortValue(right, sort);
        if (typeof a === "string" || typeof b === "string") {
          return String(a ?? "").localeCompare(String(b ?? ""), "zh-CN") * direction;
        }
        if (a == null && b == null)
          return 0;
        if (a == null)
          return 1;
        if (b == null)
          return -1;
        return (a - b) * direction;
      });
      return { ...snapshot, items: rows, visibleCount: rows.length };
    }
    suggestedRate(snapshot = this.getJunkSnapshot()) {
      const direct = finiteNumber(snapshot?.suggestedRate);
      if (direct && direct > 0)
        return direct;
      const gold = snapshot?.tiers?.find?.((tier) => tier.key === "gold");
      const reference = finiteNumber(gold?.refPrice);
      return reference && reference > 0 ? Math.round(100 / reference * 100) / 100 : null;
    }
    compareBaro(baro, { rate = null, junkSnapshot = null, auto = false } = {}) {
      const resolvedRate = finiteNumber(rate) > 0 ? finiteNumber(rate) : auto ? this.suggestedRate(junkSnapshot || this.getJunkSnapshot()) : null;
      const rows = (baro?.inventory || []).map((item) => {
        const ducats = finiteNumber(item.ducats);
        const platCost = finiteNumber(item.market?.lowestSell);
        const criticalRate = ducats > 0 && platCost > 0 ? ducats / platCost : null;
        const coinCost = ducats != null && resolvedRate ? ducats / resolvedRate : null;
        let conclusion = "unknown";
        if (coinCost != null && platCost != null && criticalRate != null) {
          if (Math.abs(resolvedRate - criticalRate) <= 0.01)
            conclusion = "even";
          else
            conclusion = resolvedRate > criticalRate ? "coin" : "plat";
        }
        const savings = coinCost != null && platCost != null ? platCost - coinCost : null;
        const slug = String(item.slug || "").trim();
        const tradable = Boolean(slug);
        const wfmUrl = tradable ? `https://warframe.market/zh-hans/items/${encodeURIComponent(slug)}` : "";
        return {
          ...item,
          slug,
          tradable,
          wfmUrl,
          coinCost: coinCost == null ? null : Math.round(coinCost * 100) / 100,
          platCost,
          criticalRate: criticalRate == null ? null : Math.round(criticalRate * 100) / 100,
          savings: savings == null ? null : Math.round(savings * 100) / 100,
          conclusion,
          conclusionLabel: {
            coin: "币买更省",
            plat: "白金更省",
            even: "两者相当",
            unknown: "不可交易"
          }[conclusion]
        };
      });
      rows.sort((a, b) => Number(b.tradable) - Number(a.tradable) || (b.savings ?? -9999) - (a.savings ?? -9999));
      const summary = { coin: 0, plat: 0, even: 0, unknown: 0, tradable: 0 };
      rows.forEach((row) => {
        summary[row.conclusion] += 1;
        if (row.tradable)
          summary.tradable += 1;
      });
      return { rate: resolvedRate, auto, rows, summary };
    }
    getTopTradableBaro(baro, { rate = null, junkSnapshot = null, limit = 5 } = {}) {
      const cmp = this.compareBaro(baro, {
        rate,
        junkSnapshot,
        auto: !(Number(rate) > 0)
      });
      const tradablePriced = cmp.rows.filter((r) => r.tradable && r.platCost != null && r.ducats > 0);
      const coinDeals = tradablePriced.filter((r) => (r.savings ?? -1) > 0);
      const pool = coinDeals.length >= limit ? coinDeals : tradablePriced;
      return {
        ...cmp,
        rows: pool.slice(0, limit)
      };
    }
  }

  // prototypes/core/questService.js
  var STORAGE_KEY2 = "quests.completed";

  class QuestService {
    constructor({ storage, quests = [], questArcs = [] } = {}) {
      this.storage = storage;
      this.quests = Array.isArray(quests) ? quests : [];
      this.questArcs = Array.isArray(questArcs) ? questArcs : [];
      this.byId = new Map(this.quests.map((quest) => [quest.id, quest]));
      const saved = this.storage?.get?.(STORAGE_KEY2, []);
      this.completed = new Set((Array.isArray(saved) ? saved : []).filter((id) => this.byId.has(id)));
    }
    setCatalog(quests = [], questArcs = []) {
      this.quests = Array.isArray(quests) ? quests : [];
      this.questArcs = Array.isArray(questArcs) ? questArcs : [];
      this.byId = new Map(this.quests.map((quest) => [quest.id, quest]));
      this.completed = new Set([...this.completed].filter((id) => this.byId.has(id)));
      this._save();
    }
    _save() {
      return this.storage?.set?.(STORAGE_KEY2, [...this.completed]) ?? false;
    }
    isDone(id) {
      return this.completed.has(id);
    }
    getStatus(id) {
      const quest = this.byId.get(id);
      if (!quest)
        return "blocked";
      if (this.isDone(id))
        return "done";
      const missing = (quest.prereqs || []).filter((prereq) => !this.isDone(prereq));
      return missing.length ? "blocked" : "ready";
    }
    getMissingPrerequisites(id) {
      const quest = this.byId.get(id);
      return (quest?.prereqs || []).filter((prereq) => !this.isDone(prereq));
    }
    list({ arc = "all", cat = "all", status = "all", search = "" } = {}) {
      const needle = String(search || "").trim().toLowerCase();
      return this.quests.filter((quest) => {
        if (arc !== "all" && quest.arc !== arc)
          return false;
        if (cat !== "all" && quest.cat !== cat)
          return false;
        if (status !== "all" && this.getStatus(quest.id) !== status)
          return false;
        if (!needle)
          return true;
        return [quest.name, quest.en, quest.desc].some((field) => String(field || "").toLowerCase().includes(needle));
      }).map((quest) => ({
        ...quest,
        status: this.getStatus(quest.id),
        missingPrerequisites: this.getMissingPrerequisites(quest.id)
      }));
    }
    _collectPrerequisites(id, ordered, visiting) {
      const quest = this.byId.get(id);
      if (!quest || this.completed.has(id) || visiting.has(id))
        return;
      visiting.add(id);
      for (const prereq of quest.prereqs || []) {
        this._collectPrerequisites(prereq, ordered, visiting);
      }
      visiting.delete(id);
      ordered.push(id);
    }
    complete(id, { withPrerequisites = true } = {}) {
      if (!this.byId.has(id))
        return { ok: false, completed: [] };
      if (this.completed.has(id))
        return { ok: true, completed: [] };
      const ordered = [];
      if (withPrerequisites)
        this._collectPrerequisites(id, ordered, new Set);
      else if (this.getStatus(id) === "ready")
        ordered.push(id);
      if (!ordered.length)
        return { ok: false, completed: [] };
      ordered.forEach((questId) => this.completed.add(questId));
      this._save();
      return { ok: true, completed: ordered };
    }
    uncomplete(id) {
      if (!this.completed.has(id))
        return { ok: true, removed: [] };
      const removed = [];
      const remove = (questId) => {
        if (!this.completed.has(questId))
          return;
        removed.push(questId);
        this.completed.delete(questId);
        for (const quest of this.quests) {
          if ((quest.prereqs || []).includes(questId))
            remove(quest.id);
        }
      };
      remove(id);
      this._save();
      return { ok: true, removed };
    }
    nextMainQuest() {
      return this.quests.find((quest) => quest.cat === "main" && this.getStatus(quest.id) === "ready") || null;
    }
    getStats() {
      const stats = { total: this.quests.length, done: 0, ready: 0, blocked: 0 };
      this.quests.forEach((quest) => {
        stats[this.getStatus(quest.id)] += 1;
      });
      return stats;
    }
  }

  // prototypes/core/weeklyService.js
  var STORAGE_KEY3 = "weekly.state";
  var WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  var TASKS = [
    { id: "archon-hunt", title: "执刑官猎杀", description: "完成本周执刑官猎杀并领取执刑官源力石。" },
    { id: "deep-research", title: "深层科研 / 时光科研", description: "完成深层科研或时光科研的每周奖励。" },
    { id: "netracells", title: "网细胞 ×5", description: "完成五次网细胞任务并取得每周奖励。" },
    { id: "steel-path-rivers", title: "钢铁之路河畔每周奖励", description: "领取钢铁之路与河畔的每周奖励。" },
    { id: "iron-wake-fragment", title: "铁醒裂罅碎片", description: "在铁醒兑换本周裂罅碎片。" },
    { id: "kahl-garrison", title: "卡尔驻军", description: "完成卡尔驻军的每周破障任务。" },
    { id: "duviri-circuit", title: "双衍王境无尽回廊", description: "完成本周无尽回廊奖励轨道。" },
    { id: "nightwave-weekly", title: "午夜电波每周挑战", description: "完成本周午夜电波挑战。" }
  ];
  function weekInfo(now) {
    const date = new Date(Number(now));
    const daysSinceMonday = (date.getUTCDay() + 6) % 7;
    const resetMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday);
    const key = new Date(resetMs).toISOString().slice(0, 10);
    return { key, resetAt: new Date(resetMs).toISOString(), nextResetAt: new Date(resetMs + WEEK_MS).toISOString() };
  }

  class WeeklyService {
    constructor({ storage, clock = () => Date.now() } = {}) {
      this.storage = storage;
      this.clock = clock;
    }
    getWeekKey(now = this.clock()) {
      return weekInfo(now).key;
    }
    _load() {
      const stored = this.storage?.get?.(STORAGE_KEY3, {}) || {};
      return {
        weekKey: String(stored.weekKey || ""),
        done: Array.isArray(stored.done) ? stored.done : [],
        history: Array.isArray(stored.history) ? stored.history : []
      };
    }
    _save(state) {
      return this.storage?.set?.(STORAGE_KEY3, state) ?? false;
    }
    _currentState() {
      const info = weekInfo(this.clock());
      const state = this._load();
      if (state.weekKey === info.key)
        return { state, info };
      if (state.weekKey) {
        state.history = [
          { weekKey: state.weekKey, done: state.done },
          ...state.history.filter((entry) => entry.weekKey !== state.weekKey)
        ].slice(0, 12);
      }
      state.weekKey = info.key;
      state.done = [];
      this._save(state);
      return { state, info };
    }
    getSnapshot() {
      const { state, info } = this._currentState();
      const done = new Set(state.done.filter((id) => TASKS.some((task) => task.id === id)));
      return {
        ...info,
        tasks: TASKS.map((task) => ({ ...task, done: done.has(task.id) })),
        completed: done.size,
        total: TASKS.length,
        history: state.history
      };
    }
    setDone(id, done = true) {
      if (!TASKS.some((task) => task.id === id))
        return false;
      const { state } = this._currentState();
      const values = new Set(state.done);
      if (done)
        values.add(id);
      else
        values.delete(id);
      state.done = TASKS.map((task) => task.id).filter((taskId) => values.has(taskId));
      this._save(state);
      return true;
    }
    toggle(id) {
      const snapshot = this.getSnapshot();
      const task = snapshot.tasks.find((entry) => entry.id === id);
      return task ? this.setDone(id, !task.done) : false;
    }
    archiveCurrent() {
      const { state } = this._currentState();
      state.history = [{ weekKey: state.weekKey, done: state.done }, ...state.history].slice(0, 12);
      state.done = [];
      this._save(state);
      return state.history[0];
    }
  }

  // prototypes/core/newsGuideService.js
  var VERSION_BRIEF = {
    edition: "暖阳中继站 · 版本速报",
    version: "版本 45 · Tau",
    updatedAt: "2026-12",
    summary: "以 Tau 主线更新、每周科研奖励与交易市场为核心，整理当前值得优先体验的内容。",
    highlights: [
      { title: "Tau 主线继续推进", detail: "优先完成前置主线与节点解锁，再进入 Tau 相关任务链。", tag: "主线" },
      { title: "每周科研与执刑官", detail: "深层科研、时光科研与执刑官源力石仍是稳定的周常收益。", tag: "周常" },
      { title: "Prime 与奸商轮换", detail: "先查杜卡德/白金临界汇率，再决定币买或白金购买。", tag: "市场" }
    ]
  };
  var POPULAR_BUILDS = [
    {
      id: "revenant",
      frame: "Revenant Prime",
      role: "坦度 / 控场",
      mods: ["Mesmer Skin 强化", "盲怒", "瞬时坚毅", "简化", "延伸", "适应"],
      arcanes: ["赋能·优雅", "赋能·充沛"],
      playstyle: "用催眠皮肤抵消伤害，以亡者幽影覆盖战场，适合高难生存与仲裁。"
    },
    {
      id: "wisp",
      frame: "Wisp Prime",
      role: "辅助 / 持续输出",
      mods: ["技能强度", "技能持续时间", "川流不息 Prime", "有备而来", "延伸"],
      arcanes: ["赋能·充沛", "赋能·迅速"],
      playstyle: "用储能微粒提供生命、移速与攻速，兼顾团队续航和裂隙输出。"
    },
    {
      id: "saryn",
      frame: "Saryn Prime",
      role: "范围清图",
      mods: ["盲怒", "瞬时坚毅", "延伸", "简化", "强度 / 持续平衡"],
      arcanes: ["赋能·充沛", "赋能·加速"],
      playstyle: "孢子扩散配合毒雾，适合圣殿、防御和普通星图清图。"
    },
    {
      id: "mesa",
      frame: "Mesa Prime",
      role: "枪械爆发",
      mods: ["心智偏狭", "瞬时坚毅", "盲怒", "简化", "川流不息 Prime"],
      arcanes: ["赋能·迅速", "赋能·加速"],
      playstyle: "和平使者负责大范围自动瞄准，注意保持技能效率与生存位。"
    }
  ];
  var BEGINNER_ROADMAP = [
    { stage: "1 · 启程", goal: "完成觉醒与沃尔的战利品", tasks: ["熟悉移动与传识", "解锁铸造厂", "制作第一套完整装备"] },
    { stage: "2 · 开图", goal: "打通地球至木星主线节点", tasks: ["完成接合点", "加入氏族", "建立稳定的 MOD 与内融核心来源"] },
    { stage: "3 · 体系", goal: "完成内战并解锁核心系统", tasks: ["解锁突击与裂罅", "开始专精与执刑官", "配置第一套钢铁之路武器"] },
    { stage: "4 · 钢铁之路", goal: "完成星图并进入钢铁之路", tasks: ["收集 8 个钢铁精华", "兑换钢铁之路 MOD", "准备生存、清图与单体三套配置"] },
    { stage: "5 · 终局", goal: "稳定处理每周与高难内容", tasks: ["执刑官 / 科研", "无尽回廊", "仲裁与深层裂缝"] }
  ];
  var QUICK_TIPS = [
    { category: "紫卡", title: "先看武器倾向", detail: "低倾向武器更看重功能词条；高倾向武器再追求多重、暴击与元素组合。" },
    { category: "紫卡", title: "锁定核心属性", detail: "先确定武器流派，再判断暴击、触发、射速与负词条是否真正有效。" },
    { category: "遗物", title: "按需选择裂隙等级", detail: "金部件与稀有奖励通常值得无瑕；普通铜部件可优先控制时间成本。" },
    { category: "遗物", title: "组队轮换提高效率", detail: "同等级遗物四人轮选能增加高稀有度奖励的获取机会。" },
    { category: "交易", title: "先算临界汇率", detail: "临界汇率 = 杜卡德 ÷ 白金。当前汇率更高时，币买更省。" }
  ];

  class NewsGuideService {
    getVersionBrief() {
      return structuredCloneSafe(VERSION_BRIEF);
    }
    getPopularBuilds() {
      return structuredCloneSafe(POPULAR_BUILDS);
    }
    getBeginnerRoadmap() {
      return structuredCloneSafe(BEGINNER_ROADMAP);
    }
    getQuickTips(category = "all") {
      const tips = category === "all" ? QUICK_TIPS : QUICK_TIPS.filter((tip) => tip.category === category);
      return structuredCloneSafe(tips);
    }
    getAll() {
      return {
        version: this.getVersionBrief(),
        builds: this.getPopularBuilds(),
        roadmap: this.getBeginnerRoadmap(),
        tips: this.getQuickTips()
      };
    }
  }
  function structuredCloneSafe(value) {
    return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  }

  // prototypes/core/assetResolver.js
  var DEFAULT_WFCD_PRIMARY = "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/img/";
  var DEFAULT_WFCD_FALLBACK = "https://cdn.warframestat.us/img/";
  var DEFAULT_WFCD_TERTIARY = "https://cdn.jsdelivr.net/gh/WFCD/warframe-items@master/data/img/";
  function baseWithSlash(basePath) {
    return String(basePath || "./").replace(/\/?$/, "/");
  }
  function isRemoteOrData(value) {
    return /^(https?:\/\/|data:image\/)/i.test(String(value || ""));
  }
  function isBlockedWfmUrl(url) {
    return /^https?:\/\/warframe\.market\/static\/assets\//i.test(String(url || ""));
  }
  function isLocalHttpServer(win) {
    try {
      const proto = win?.location?.protocol;
      const host = win?.location?.hostname;
      return (proto === "http:" || proto === "https:") && (host === "127.0.0.1" || host === "localhost");
    } catch {
      return false;
    }
  }

  class AssetResolver {
    constructor({ basePath = "../../", manifest = {}, models3d = [], items = [], win = null } = {}) {
      this.basePath = baseWithSlash(basePath);
      this.manifest = manifest || {};
      this.win = win || globalThis.window || null;
      this.useLocalImgProxy = isLocalHttpServer(this.win);
      this.localItems = new Set(Array.isArray(this.manifest.localCachedItems) ? this.manifest.localCachedItems : []);
      this.models3dList = Array.isArray(models3d) ? models3d : [];
      this.models3dById = new Map(this.models3dList.map((m) => [m.id, m]));
      this.itemImgByName = new Map;
      for (const it of Array.isArray(items) ? items : []) {
        if (!it?.img)
          continue;
        if (it.name)
          this.itemImgByName.set(String(it.name).toLowerCase(), it.img);
        if (it.en)
          this.itemImgByName.set(String(it.en).toLowerCase(), it.img);
      }
      const cdn = this.manifest.cdn || {};
      this.wfcdBases = [
        cdn.wfcdImgBase || DEFAULT_WFCD_PRIMARY,
        cdn.wfcdImgFallbackBase || DEFAULT_WFCD_FALLBACK,
        cdn.jsdelivrImgBase || DEFAULT_WFCD_TERTIARY
      ];
    }
    _localPath(relPath) {
      const safe = safeUrl(relPath);
      if (!safe)
        return "";
      if (isRemoteOrData(safe))
        return safe;
      return `${this.basePath}${safe.replace(/^\.?\//, "")}`;
    }
    _wfcdUrl(imgName, baseIndex = 0) {
      if (!imgName)
        return "";
      const clean = String(imgName).replace(/^\/+/, "");
      if (clean.includes("..") || clean.includes("\\"))
        return "";
      const base = this.wfcdBases[baseIndex] || DEFAULT_WFCD_PRIMARY;
      return `${base}${encodeURIComponent(clean).replace(/%2F/g, "/")}`;
    }
    _itemUrlCandidates(imgName) {
      const clean = String(imgName || "").replace(/^\/+/, "");
      if (!clean || clean.includes("..") || clean.includes("\\"))
        return [];
      const urls = [];
      if (this.localItems.has(clean)) {
        urls.push(this._localPath(`assets/items/${clean}`));
      }
      if (this.useLocalImgProxy) {
        urls.push(`/api/img/${encodeURIComponent(clean)}`);
      }
      for (let i = 0;i < this.wfcdBases.length; i += 1) {
        urls.push(this._wfcdUrl(clean, i));
      }
      return urls;
    }
    resolveItemIcon(item = {}, baseIndex = 0) {
      if (item?.img) {
        const chain = this._itemUrlCandidates(item.img);
        return chain[baseIndex] || chain[0] || this.resolveIcon("solrelay-mark");
      }
      if (item?.icon && !isBlockedWfmUrl(item.icon)) {
        return isRemoteOrData(item.icon) ? safeUrl(item.icon) : this._localPath(item.icon);
      }
      return this.resolveIcon("solrelay-mark");
    }
    resolveItemFallbackChain(item = {}) {
      const urls = item?.img ? this._itemUrlCandidates(item.img) : [];
      urls.push(this.resolveIcon("solrelay-mark"));
      return urls;
    }
    resolveMarketIcon(item = {}) {
      const candidates = [
        item.rootZh,
        item.zh?.replace(/\s+(总图|蓝图|机体|头部神经光元|系统|枪管|枪机|枪托|刀刃|握柄|弦|弓臂|链路|外壳|圆盘|护手).*$/, ""),
        item.en?.replace(/\s+(Blueprint|Chassis|Neuroptics|Systems|Barrel|Receiver|Stock|Blade|Handle|String|Limb|Link|Carapace|Disc|Guard).*$/i, "")
      ];
      for (const key of candidates) {
        const hit = key && this.itemImgByName.get(String(key).trim().toLowerCase());
        if (hit) {
          const urls = this._itemUrlCandidates(hit);
          if (urls[0])
            return urls[0];
        }
      }
      return this.resolveIcon(item.ducats ? "ducat-coin" : "baro-prism");
    }
    resolveIcon(name) {
      const icons = this.manifest.icons || {};
      const entry = icons[name];
      const rel = typeof entry === "string" ? entry : entry?.path || `assets/icons/${name}.svg`;
      return this._localPath(rel);
    }
    resolveGenerated(name) {
      const raw = String(name || "").replace(/\.png$/i, ".webp");
      const file = /\.(webp|png|jpg|jpeg|svg)$/i.test(raw) ? raw : `${raw}.webp`;
      const rel = file.startsWith("assets/") ? file : `assets/generated/${file}`;
      return this._localPath(rel);
    }
    get3dCatalog() {
      return this.models3dList.map((m) => ({
        ...m,
        previewUrl: this._localPath(m.previewPng),
        blueprintUrl: this._localPath(m.blueprintSvg),
        glbUrl: this._localPath(m.glb)
      }));
    }
    resolve3d(id, field = "previewPng") {
      const model = this.models3dById.get(id);
      if (model && model[field])
        return this._localPath(model[field]);
      if (field === "previewPng")
        return this._localPath(`assets/3d/${id}.png`);
      if (field === "blueprintSvg")
        return this._localPath(`assets/3d/${id}-blueprint.svg`);
      if (field === "glb")
        return this._localPath(`assets/3d/${id}.glb`);
      return this.fallbackSvg(id);
    }
    getFeaturedItems() {
      return (Array.isArray(this.manifest.featuredItems) ? this.manifest.featuredItems : []).map((it) => ({
        ...it,
        url: this.resolveItemIcon(it)
      }));
    }
    fallbackSvg(label = "SolRelay") {
      const text = escapeHtml(String(label || "SolRelay").slice(0, 14));
      const svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">',
        '<defs><radialGradient id="s"><stop stop-color="#fef3c7"/><stop offset="1" stop-color="#d97706"/></radialGradient></defs>',
        '<rect width="160" height="160" rx="28" fill="#fdf6eb"/>',
        '<circle cx="80" cy="64" r="32" fill="url(#s)"/>',
        '<path d="M80 20v12M80 96v12M36 64h12M112 64h12" stroke="#b45309" stroke-width="5" stroke-linecap="round"/>',
        `<text x="80" y="136" text-anchor="middle" fill="#78350f" font-family="sans-serif" font-size="16" font-weight="600">${text}</text>`,
        "</svg>"
      ].join("");
      return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
    }
    attachFallback(imgEl, itemOrLabel = "SolRelay") {
      if (!imgEl?.addEventListener)
        return imgEl;
      const chain = typeof itemOrLabel === "object" && itemOrLabel?.img ? this.resolveItemFallbackChain(itemOrLabel) : [this.resolveIcon("solrelay-mark"), this.fallbackSvg(String(itemOrLabel || "SolRelay"))];
      let step = 1;
      imgEl.addEventListener("error", () => {
        if (step < chain.length) {
          imgEl.src = chain[step++];
        } else {
          imgEl.src = this.fallbackSvg(typeof itemOrLabel === "object" ? itemOrLabel.name : itemOrLabel);
        }
      });
      return imgEl;
    }
  }

  // prototypes/core/bountyWatchService.js
  var SNAPSHOT_KEY = "bounties.snapshot";
  var WATCHES_KEY = "bounties.watches";
  var PREFS_KEY = "bounties.prefs";
  var NOTIFIED_KEY = "bounties.notified";
  var PRESET_WATCH_KEYWORDS = [
    { keyword: "阿耶檀识", label: "阿耶檀识 (Aya)", plainId: "all" },
    { keyword: "闪烁体", label: "闪烁体", plainId: "deimos" },
    { keyword: "家族债券", label: "家族债券", plainId: "vallis" },
    { keyword: "医学债券", label: "医学债券", plainId: "vallis" },
    { keyword: "希图斯幽魂", label: "希图斯幽魂", plainId: "cetus" },
    { keyword: "合一众等距体", label: "合一众等距体", plainId: "all" },
    { keyword: "钢铁之路", label: "钢铁之路赏金", plainId: "all" },
    { keyword: "隔离库", label: "魔胎隔离库", plainId: "deimos" },
    { keyword: "Xaku", label: "Xaku 部件", plainId: "deimos" },
    { keyword: "Revenant", label: "Revenant 部件", plainId: "cetus" },
    { keyword: "Garuda", label: "Garuda 部件", plainId: "vallis" },
    { keyword: "Gara", label: "Gara 部件", plainId: "cetus" }
  ];
  var DEFAULT_WATCHES = [
    { id: "w-aya", keyword: "阿耶檀识", plainId: "all", enabled: true, createdAt: 1 }
  ];

  class BountyWatchService {
    constructor({ storage, win = null, clock = () => Date.now() } = {}) {
      this.storage = storage;
      this.win = win || globalThis.window || null;
      this.clock = clock;
    }
    ingestSnapshot(snapshot) {
      if (!snapshot || !Array.isArray(snapshot.plains))
        return false;
      return this.storage?.set?.(SNAPSHOT_KEY, snapshot) ?? false;
    }
    getSnapshot() {
      return this.storage?.get?.(SNAPSHOT_KEY, null) || null;
    }
    getWatches() {
      const saved = this.storage?.get?.(WATCHES_KEY, null);
      if (!Array.isArray(saved))
        return DEFAULT_WATCHES.map((w) => ({ ...w }));
      return saved.filter((w) => w && typeof w.keyword === "string" && w.keyword.trim());
    }
    _saveWatches(list) {
      return this.storage?.set?.(WATCHES_KEY, list.slice(0, 40)) ?? false;
    }
    addWatch({ keyword, plainId = "all" } = {}) {
      const clean = String(keyword || "").trim().slice(0, 60);
      if (!clean)
        return { ok: false, reason: "请输入监控关键词（奖励或任务名）" };
      const list = this.getWatches();
      const dup = list.find((w) => w.keyword.toLowerCase() === clean.toLowerCase() && w.plainId === plainId);
      if (dup) {
        if (!dup.enabled) {
          dup.enabled = true;
          this._saveWatches(list);
        }
        return { ok: true, watch: dup, duplicate: true };
      }
      const watch = {
        id: `w-${this.clock()}-${Math.random().toString(36).slice(2, 6)}`,
        keyword: clean,
        plainId: ["all", "cetus", "vallis", "deimos"].includes(plainId) ? plainId : "all",
        enabled: true,
        createdAt: this.clock()
      };
      list.unshift(watch);
      this._saveWatches(list);
      return { ok: true, watch };
    }
    removeWatch(id) {
      const list = this.getWatches().filter((w) => w.id !== id);
      this._saveWatches(list);
      return true;
    }
    toggleWatch(id) {
      const list = this.getWatches();
      const hit = list.find((w) => w.id === id);
      if (!hit)
        return false;
      hit.enabled = !hit.enabled;
      this._saveWatches(list);
      return true;
    }
    getPrefs() {
      const saved = this.storage?.get?.(PREFS_KEY, {}) || {};
      return {
        desktopNotify: Boolean(saved.desktopNotify),
        soundAlert: saved.soundAlert !== false
      };
    }
    setPrefs(patch = {}) {
      const next = { ...this.getPrefs(), ...patch };
      this.storage?.set?.(PREFS_KEY, next);
      return next;
    }
    async requestNotificationPermission() {
      const Notif = this.win?.Notification;
      if (!Notif)
        return "unsupported";
      if (Notif.permission === "granted") {
        this.setPrefs({ desktopNotify: true });
        return "granted";
      }
      const perm = await Notif.requestPermission();
      this.setPrefs({ desktopNotify: perm === "granted" });
      return perm;
    }
    getNotificationPermission() {
      return this.win?.Notification?.permission || "unsupported";
    }
    _jobMatchesWatch(job, watch) {
      if (!watch?.enabled)
        return false;
      if (watch.plainId !== "all" && job.plainId !== watch.plainId)
        return false;
      const needle = watch.keyword.toLowerCase();
      const fields = [
        job.titleZh,
        job.titleEn,
        job.tierTag,
        job.plainNameZh,
        ...(job.rewards || []).flatMap((r) => [r.zh, r.en])
      ];
      return fields.some((f) => String(f || "").toLowerCase().includes(needle));
    }
    evaluate(snapshot = this.getSnapshot()) {
      const plains = Array.isArray(snapshot?.plains) ? snapshot.plains : [];
      const watches = this.getWatches();
      const matchedJobIds = new Map;
      const alerts = [];
      for (const plain of plains) {
        for (const job of plain.jobs || []) {
          const hitWatches = watches.filter((w) => this._jobMatchesWatch(job, w));
          if (!hitWatches.length)
            continue;
          matchedJobIds.set(job.id, hitWatches.map((w) => w.keyword));
          for (const watch of hitWatches) {
            alerts.push({
              key: `${watch.id}::${plain.expiry || "static"}::${job.id}`,
              watchId: watch.id,
              keyword: watch.keyword,
              plainId: plain.id,
              plainNameZh: plain.nameZh,
              expiry: plain.expiry || "",
              job
            });
          }
        }
      }
      return { watches, matchedJobIds, alerts, totalAlerts: alerts.length };
    }
    triggerNotifications(snapshot = this.getSnapshot()) {
      const evalRes = this.evaluate(snapshot);
      const prefs = this.getPrefs();
      const seen = new Set(this.storage?.get?.(NOTIFIED_KEY, []) || []);
      const newlyTriggered = evalRes.alerts.filter((a) => !seen.has(a.key));
      if (!newlyTriggered.length)
        return { ...evalRes, newlyTriggered: [] };
      newlyTriggered.forEach((a) => seen.add(a.key));
      this.storage?.set?.(NOTIFIED_KEY, [...seen].slice(-120));
      if (prefs.soundAlert)
        this._playChime();
      if (prefs.desktopNotify && this.win?.Notification?.permission === "granted") {
        const top = newlyTriggered[0];
        const extra = newlyTriggered.length > 1 ? ` 等 ${newlyTriggered.length} 条命中` : "";
        try {
          new this.win.Notification(`暖阳中继站 · 平原赏金监控命中`, {
            body: `【${top.plainNameZh}】${top.job.titleZh} 命中「${top.keyword}」${extra}`
          });
        } catch {}
      }
      return { ...evalRes, newlyTriggered };
    }
    _playChime() {
      try {
        const AudioCtx = this.win?.AudioContext || this.win?.webkitAudioContext;
        if (!AudioCtx)
          return;
        const ctx = new AudioCtx;
        const now = ctx.currentTime;
        [523.25, 659.25, 783.99].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.001, now + idx * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.08 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.08);
          osc.stop(now + idx * 0.08 + 0.38);
        });
      } catch {}
    }
  }

  // prototypes/core/container.js
  var FRESH_TTL_MS = 5 * 60 * 1000;
  function isFreshSnapshot(snapshot, nowMs) {
    const ts = Date.parse(snapshot?.fetchedAt || "");
    return Number.isFinite(ts) && nowMs - ts < FRESH_TTL_MS;
  }
  function hasCjkText(value) {
    return /[\u4e00-\u9fff]/.test(String(value || ""));
  }
  function baroLocalizedRatio(snapshot) {
    const tradable = (snapshot?.inventory || []).filter((it) => it?.slug);
    if (!tradable.length)
      return 0;
    const localized = tradable.filter((it) => hasCjkText(it.zh)).length;
    return localized / tradable.length;
  }
  function pickBetterSnapshot(cached, embedded, { checkBaroLocale = false } = {}) {
    if (!cached)
      return embedded || null;
    if (!embedded)
      return cached;
    if (checkBaroLocale) {
      const cachedRatio = baroLocalizedRatio(cached);
      const embRatio = baroLocalizedRatio(embedded);
      if (embRatio > cachedRatio + 0.2)
        return embedded;
    }
    const cTs = Date.parse(cached?.fetchedAt || "") || 0;
    const eTs = Date.parse(embedded?.fetchedAt || "") || 0;
    return eTs > cTs ? embedded : cached;
  }
  async function createAppContainer(options = {}) {
    const basePath = String(options.basePath ?? "../../").replace(/\/?$/, "/");
    const win = options.win || globalThis.window || globalThis;
    const fetcher = options.fetcher || win.fetch?.bind(win) || globalThis.fetch?.bind(globalThis);
    const clock = options.clock || (() => Date.now());
    let browserStorage = null;
    try {
      browserStorage = win.localStorage || null;
    } catch {
      browserStorage = null;
    }
    const storage = new LocalStorageAdapter(browserStorage, { namespace: "solrelay" });
    const repo = new DataRepository({ win, fetcher, basePath });
    const initialData = await repo.initialize();
    const embedded = win?.__SOLRELAY_EMBED__ && typeof win.__SOLRELAY_EMBED__ === "object" ? win.__SOLRELAY_EMBED__ : null;
    const assetConfig = embedded?.manifest && embedded?.models3d ? { manifest: embedded.manifest, models3d: embedded.models3d } : await repo.loadAssetConfigs();
    const worldState = new WorldStateService({ clock, dataRepo: repo });
    const mastery = new MasteryService({
      storage,
      items: initialData.items,
      groups: initialData.groups
    });
    const market = new MarketService({ storage });
    const quests = new QuestService({
      storage,
      quests: initialData.quests,
      questArcs: initialData.questArcs
    });
    const weekly = new WeeklyService({ storage, clock });
    const news = new NewsGuideService;
    const bounties = new BountyWatchService({ storage, win, clock });
    const assets = new AssetResolver({
      basePath,
      manifest: assetConfig.manifest,
      models3d: assetConfig.models3d,
      items: initialData.items,
      win
    });
    let junk = pickBetterSnapshot(market.getJunkSnapshot(), embedded?.junk);
    if (junk) {
      market.ingestJunk(junk);
      repo.sources.junk = "cached";
    }
    let baro = pickBetterSnapshot(market.getBaroSnapshot(), embedded?.baro, { checkBaroLocale: true });
    if (baro) {
      market.ingestBaro(baro);
      repo.sources.baro = "cached";
    }
    let bountySnap = pickBetterSnapshot(bounties.getSnapshot(), embedded?.bounties);
    if (bountySnap) {
      bounties.ingestSnapshot(bountySnap);
      repo.sources.bounties = "cached";
    }
    const cachedWorld = storage.get("worldState.last", null);
    const initialWorld = await worldState.getSnapshot(cachedWorld || null);
    async function refreshAll({ force = false } = {}) {
      const refreshed = await repo.refreshAll({ force });
      mastery.setCatalog(refreshed.data.items, refreshed.data.groups);
      quests.setCatalog(refreshed.data.quests, refreshed.data.questArcs);
      if (refreshed.junk)
        market.ingestJunk(refreshed.junk);
      if (refreshed.baro)
        market.ingestBaro(refreshed.baro);
      if (refreshed.bounties) {
        bounties.ingestSnapshot(refreshed.bounties);
        bounties.triggerNotifications(refreshed.bounties);
      }
      if (refreshed.worldState)
        storage.set("worldState.last", refreshed.worldState);
      const world = await worldState.getSnapshot(refreshed.worldState);
      const snapshot = {
        data: refreshed.data,
        junk: refreshed.junk || market.getJunkSnapshot(),
        baro: refreshed.baro || market.getBaroSnapshot(),
        bounties: refreshed.bounties || bounties.getSnapshot(),
        worldState: world,
        sources: { ...repo.sources }
      };
      if (typeof win.dispatchEvent === "function" && typeof CustomEvent === "function") {
        win.dispatchEvent(new CustomEvent("solrelay:data-updated", { detail: snapshot }));
      }
      return snapshot;
    }
    const initialSnapshot = {
      data: initialData,
      junk,
      baro,
      bounties: bountySnap,
      worldState: initialWorld,
      sources: { ...repo.sources }
    };
    const isFile = win?.location?.protocol === "file:";
    const nowMs = clock();
    const needsRevalidate = !isFile && (!junk || !baro || !bountySnap || !isFreshSnapshot(junk, nowMs) || !isFreshSnapshot(baro, nowMs) || !isFreshSnapshot(bountySnap, nowMs));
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
      assets,
      initialSnapshot,
      refreshAll
    };
  }

  // prototypes/core/bountyBoardComponent.js
  var PLAIN_OPTIONS = [
    ["all", "全部平原"],
    ["cetus", "夜灵平野 · 希图斯"],
    ["vallis", "奥布山谷 · 福尔图娜"],
    ["deimos", "魔胎之境 · 殁世幽都"]
  ];
  function injectStylesOnce() {
    if (typeof document === "undefined" || document.getElementById("solrelay-bounty-css"))
      return;
    const style = document.createElement("style");
    style.id = "solrelay-bounty-css";
    style.textContent = `
    .sb-wrap{display:flex;flex-direction:column;gap:16px}
    .sb-card{background:var(--surface,var(--card,#fffdf9));border:1px solid var(--border,rgba(180,83,9,.18));border-radius:16px;padding:18px;box-shadow:0 6px 20px rgba(146,86,16,.06)}
    .sb-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
    .sb-title{margin:0;font-size:18px;font-weight:700;color:var(--ink,#271f18)}
    .sb-sub{margin:2px 0 0;font-size:12.5px;color:var(--muted,var(--ink-muted,#6b5b4b))}
    .sb-alert-banner{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:12px;background:linear-gradient(135deg,#fff4db,#fde8c4);border:1px solid #f59e0b;color:#78350f;font-size:13px}
    .sb-alert-banner strong{color:#9a3412}
    .sb-watch-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sb-input,.sb-select{height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--border,#e5d6bf);background:#fff;color:#271f18;font-size:13px}
    .sb-input{flex:1;min-width:190px}
    .sb-btn{height:36px;padding:0 14px;border-radius:10px;border:1px solid transparent;cursor:pointer;font-size:13px;font-weight:600;transition:opacity .15s}
    .sb-btn-primary{background:linear-gradient(135deg,#d97706,#c2410c);color:#fff}
    .sb-btn-ghost{background:#fff8ec;border-color:#e5d2b5;color:#6c4b2a}
    .sb-btn-sm{height:28px;padding:0 10px;font-size:12px;border-radius:8px}
    .sb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
    .sb-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;font-size:12px;border:1px solid #e6d5bc;background:#fbf5ea;color:#5a442d;cursor:pointer}
    .sb-chip.is-hit{background:#dcfce7;border-color:#4ade80;color:#166534;font-weight:600}
    .sb-chip.is-off{opacity:.55;text-decoration:line-through}
    .sb-chip-x{border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px}
    .sb-tabs{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sb-tab{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;border:1px solid #e5d5bc;background:#fffaf1;color:#4a3826;font-size:13px;font-weight:600;cursor:pointer}
    .sb-tab.is-active{background:#d97706;border-color:#d97706;color:#fff}
    .sb-plain-grid{display:flex;flex-direction:column;gap:14px}
    .sb-plain-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px dashed #e7d9c3;margin-bottom:12px}
    .sb-plain-id{display:flex;align-items:center;gap:10px}
    .sb-plain-id img{width:28px;height:28px}
    .sb-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px}
    .sb-job{border:1px solid #eadcc7;border-radius:12px;padding:12px 14px;background:#fffdf9;display:flex;flex-direction:column;gap:8px}
    .sb-job.is-matched{border-color:#ea580c;background:linear-gradient(180deg,#fff9ee,#fff3df);box-shadow:0 0 0 2px rgba(234,88,12,.14)}
    .sb-job-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
    .sb-job-title{font-size:14.5px;font-weight:700;color:#271f18}
    .sb-job-en{font-size:11.5px;color:#7c6a58}
    .sb-badges{display:flex;flex-wrap:wrap;gap:5px}
    .sb-badge{font-size:11px;padding:2px 7px;border-radius:999px;background:#f5ead8;color:#6c4b2a;font-weight:600}
    .sb-badge.sp{background:#fee2e2;color:#991b1b}
    .sb-badge.narmer{background:#fef3c7;color:#92400e}
    .sb-badge.vault{background:#e0f2fe;color:#075985}
    .sb-badge.hit{background:#ea580c;color:#fff}
    .sb-rewards{display:flex;flex-wrap:wrap;gap:5px}
    .sb-rw{font-size:11.5px;padding:3px 8px;border-radius:8px;border:1px solid #ede1ce;background:#faf5ec;color:#4a3c2e;cursor:pointer}
    .sb-rw:hover{border-color:#d97706;background:#fff3d6}
    .sb-rw.is-hit{background:#fef08a;border-color:#ca8a04;color:#713f12;font-weight:700}
  `;
    document.head.appendChild(style);
  }
  function createBountyBoardComponent({ bounties, assets, utils, onNotify } = {}) {
    const esc = utils.escapeHtml;
    const state = { plainFilter: "all", search: "", onlyMatched: false, addPlain: "all" };
    function expiryCountdown(expiry) {
      const ms = Date.parse(expiry || "") - Date.now();
      return Number.isFinite(ms) && ms > 0 ? utils.formatCountdown(Math.floor(ms / 1000)) : "轮换中";
    }
    function render(mountEl, { onRefresh } = {}) {
      if (!mountEl)
        return;
      injectStylesOnce();
      const snap = bounties.getSnapshot();
      const evalRes = bounties.evaluate(snap);
      const prefs = bounties.getPrefs();
      const perm = bounties.getNotificationPermission();
      const plains = Array.isArray(snap?.plains) ? snap.plains : [];
      const needle = state.search.trim().toLowerCase();
      const alertBanner = evalRes.totalAlerts ? `<div class="sb-alert-banner">
          <strong>\uD83D\uDD14 监控命中 ${evalRes.totalAlerts} 项赏金！</strong>
          <span>${evalRes.alerts.slice(0, 4).map((a) => `【${esc(a.plainNameZh.split("·")[0].trim())}】${esc(a.job.titleZh)}（${esc(a.keyword)}）`).join("；")}${evalRes.alerts.length > 4 ? " …" : ""}</span>
          <button type="button" class="sb-btn sb-btn-sm sb-btn-ghost" data-sb-only-matched="1">${state.onlyMatched ? "显示全部任务" : "仅看命中任务"}</button>
        </div>` : "";
      const watchesHtml = evalRes.watches.map((w) => {
        const hitCount = evalRes.alerts.filter((a) => a.watchId === w.id).length;
        const plainLbl = PLAIN_OPTIONS.find(([k]) => k === w.plainId)?.[1]?.split("·")[0]?.trim() || "全部";
        return `<span class="sb-chip ${hitCount ? "is-hit" : ""} ${w.enabled ? "" : "is-off"}">
        <span data-sb-toggle-watch="${esc(w.id)}" title="点击暂停/启用">${hitCount ? "\uD83D\uDD14" : "○"} ${esc(w.keyword)} (${esc(plainLbl)}${hitCount ? ` · 命中 ${hitCount}` : ""})</span>
        <button type="button" class="sb-chip-x" data-sb-del-watch="${esc(w.id)}" aria-label="删除监控">×</button>
      </span>`;
      }).join("");
      const presetsHtml = PRESET_WATCH_KEYWORDS.map((p) => `<button type="button" class="sb-chip" data-sb-preset-kw="${esc(p.keyword)}" data-sb-preset-plain="${esc(p.plainId)}">+ ${esc(p.label)}</button>`).join("");
      const filteredPlains = plains.filter((p) => state.plainFilter === "all" || p.id === state.plainFilter).map((plain) => {
        const jobs = (plain.jobs || []).filter((job) => {
          if (state.onlyMatched && !evalRes.matchedJobIds.has(job.id))
            return false;
          if (!needle)
            return true;
          return [job.titleZh, job.titleEn, job.tierTag, ...(job.rewards || []).flatMap((r) => [r.zh, r.en])].some((v) => String(v || "").toLowerCase().includes(needle));
        });
        return { ...plain, jobs };
      });
      const plainsHtml = filteredPlains.map((plain) => `
      <section class="sb-card">
        <div class="sb-plain-head">
          <div class="sb-plain-id">
            <img src="${esc(assets.resolveIcon(plain.icon || "cetus-sun"))}" alt="${esc(plain.nameZh)}" />
            <div>
              <h3 class="sb-title" style="font-size:16px">${esc(plain.nameZh)}</h3>
              <div class="sb-sub">${esc(plain.factionZh)} · 共 ${plain.jobs.length} 个赏金任务</div>
            </div>
          </div>
          <div class="sb-badges">
            <span class="sb-badge">轮换倒计时 <strong class="mono" data-sb-expiry="${esc(plain.expiry || "")}">${esc(expiryCountdown(plain.expiry))}</strong></span>
          </div>
        </div>
        <div class="sb-jobs">
          ${plain.jobs.length ? plain.jobs.map((job) => {
        const matchedKws = evalRes.matchedJobIds.get(job.id) || [];
        const isHit = matchedKws.length > 0;
        const tagCls = job.isSteelPath ? "sp" : job.isNarmer ? "narmer" : job.isVault ? "vault" : "";
        return `<article class="sb-job ${isHit ? "is-matched" : ""}">
              <div class="sb-job-top">
                <div>
                  <div class="sb-job-title">${esc(job.titleZh)}</div>
                  <div class="sb-job-en">${esc(job.titleEn)} · Lv.${utils.formatNumber(job.minLevel)}-${utils.formatNumber(job.maxLevel)} · 声望 ${utils.formatNumber(job.standing)}</div>
                </div>
                <button type="button" class="sb-btn sb-btn-sm sb-btn-ghost" data-sb-watch-job="${esc(job.titleZh)}" data-sb-watch-plain="${esc(plain.id)}" title="加入监控提醒">\uD83D\uDD14 监控</button>
              </div>
              <div class="sb-badges">
                <span class="sb-badge ${tagCls}">${esc(job.tierTag)}</span>
                <span class="sb-badge">${utils.formatNumber(job.stages)} 阶段</span>
                ${matchedKws.map((k) => `<span class="sb-badge hit">命中: ${esc(k)}</span>`).join("")}
              </div>
              <div class="sb-rewards" title="点击任意奖励一键添加监控">
                ${(job.rewards || []).map((rw) => {
          const rwHit = matchedKws.some((k) => rw.zh.toLowerCase().includes(k.toLowerCase()) || rw.en.toLowerCase().includes(k.toLowerCase()));
          return `<button type="button" class="sb-rw ${rwHit ? "is-hit" : ""}" data-sb-watch-job="${esc(rw.zh.replace(/^\d[\d,]*×\s*/, ""))}" data-sb-watch-plain="${esc(plain.id)}">${esc(rw.zh)}</button>`;
        }).join("")}
              </div>
            </article>`;
      }).join("") : '<div class="sb-sub">当前筛选条件下无赏金任务。</div>'}
        </div>
      </section>
    `).join("");
      mountEl.innerHTML = `
      <div class="sb-wrap">
        <section class="sb-card">
          <div class="sb-head">
            <div>
              <h2 class="sb-title">全平原赏金任务监控中心</h2>
              <p class="sb-sub">实时同步夜灵平野、奥布山谷、魔胎之境全部赏金与掉落池；点击任意奖励标签或任务即可添加监控提醒。</p>
            </div>
            <div class="sb-tabs">
              <button type="button" class="sb-btn sb-btn-sm sb-btn-ghost" data-sb-toggle-sound="1">${prefs.soundAlert ? "\uD83D\uDD0A 提示音：开" : "\uD83D\uDD07 提示音：关"}</button>
              <button type="button" class="sb-btn sb-btn-sm sb-btn-ghost" data-sb-req-notif="1">${perm === "granted" && prefs.desktopNotify ? "\uD83D\uDD14 桌面通知：已开" : "\uD83D\uDD14 开启桌面通知"}</button>
              ${onRefresh ? '<button type="button" class="sb-btn sb-btn-sm sb-btn-primary" data-sb-refresh="1">刷新赏金</button>' : ""}
            </div>
          </div>
          ${alertBanner}
          <form class="sb-watch-form" id="sbWatchForm" style="margin-top:10px">
            <input type="text" class="sb-input" id="sbWatchInput" placeholder="输入想监控的奖励或任务名（如 阿耶檀识 / 闪烁体 / 家族债券 / Xaku）…" />
            <select class="sb-select" id="sbWatchPlain">
              ${PLAIN_OPTIONS.map(([k, lbl]) => `<option value="${k}" ${state.addPlain === k ? "selected" : ""}>${esc(lbl)}</option>`).join("")}
            </select>
            <button type="submit" class="sb-btn sb-btn-primary">+ 添加监控</button>
          </form>
          <div class="sb-chips">${watchesHtml || '<span class="sb-sub">暂无监控规则，点下方快捷标签或任一赏金奖励即可添加。</span>'}</div>
          <div class="sb-chips" style="margin-top:8px"><span class="sb-sub" style="align-self:center">快捷添加：</span>${presetsHtml}</div>
        </section>

        <section class="sb-card" style="padding:14px 18px">
          <div class="sb-head" style="margin-bottom:0">
            <div class="sb-tabs">
              ${PLAIN_OPTIONS.map(([k, lbl]) => `<button type="button" class="sb-tab ${state.plainFilter === k ? "is-active" : ""}" data-sb-plain="${k}">${esc(lbl)}</button>`).join("")}
            </div>
            <input type="search" class="sb-input" id="sbFilterSearch" style="max-width:280px" placeholder="检索任务或掉落奖励…" value="${esc(state.search)}" />
          </div>
        </section>

        <div class="sb-plain-grid">${plainsHtml || '<div class="sb-card">暂未获取到平原赏金数据，请点击刷新赏金。</div>'}</div>
      </div>`;
      mountEl.querySelector("#sbWatchForm")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = mountEl.querySelector("#sbWatchInput");
        const plainSel = mountEl.querySelector("#sbWatchPlain");
        state.addPlain = plainSel?.value || "all";
        const res = bounties.addWatch({ keyword: input?.value || "", plainId: state.addPlain });
        if (res.ok) {
          const trig = bounties.triggerNotifications();
          onNotify?.(`已添加监控「${res.watch.keyword}」${trig.alerts.some((a) => a.watchId === res.watch.id) ? "（当前已命中！）" : ""}`);
          render(mountEl, { onRefresh });
        }
      });
      const onSearch = utils.debounce((val) => {
        state.search = val;
        render(mountEl, { onRefresh });
        const el = mountEl.querySelector("#sbFilterSearch");
        if (el) {
          el.focus();
          el.setSelectionRange(val.length, val.length);
        }
      }, 180);
      mountEl.querySelector("#sbFilterSearch")?.addEventListener("input", (e) => onSearch(e.target.value));
      mountEl.onclick = async (e) => {
        const pTab = e.target.closest("[data-sb-plain]");
        if (pTab) {
          state.plainFilter = pTab.dataset.sbPlain;
          return render(mountEl, { onRefresh });
        }
        if (e.target.closest("[data-sb-only-matched]")) {
          state.onlyMatched = !state.onlyMatched;
          return render(mountEl, { onRefresh });
        }
        const delBtn = e.target.closest("[data-sb-del-watch]");
        if (delBtn) {
          bounties.removeWatch(delBtn.dataset.sbDelWatch);
          return render(mountEl, { onRefresh });
        }
        const togBtn = e.target.closest("[data-sb-toggle-watch]");
        if (togBtn) {
          bounties.toggleWatch(togBtn.dataset.sbToggleWatch);
          return render(mountEl, { onRefresh });
        }
        const preset = e.target.closest("[data-sb-preset-kw]");
        if (preset) {
          const res = bounties.addWatch({ keyword: preset.dataset.sbPresetKw, plainId: preset.dataset.sbPresetPlain || "all" });
          if (res.ok) {
            bounties.triggerNotifications();
            onNotify?.(`已监控「${res.watch.keyword}」`);
            render(mountEl, { onRefresh });
          }
          return;
        }
        const watchJob = e.target.closest("[data-sb-watch-job]");
        if (watchJob) {
          const res = bounties.addWatch({ keyword: watchJob.dataset.sbWatchJob, plainId: watchJob.dataset.sbWatchPlain || "all" });
          if (res.ok) {
            bounties.triggerNotifications();
            onNotify?.(`已添加监控「${res.watch.keyword}」`);
            render(mountEl, { onRefresh });
          }
          return;
        }
        if (e.target.closest("[data-sb-toggle-sound]")) {
          bounties.setPrefs({ soundAlert: !prefs.soundAlert });
          return render(mountEl, { onRefresh });
        }
        if (e.target.closest("[data-sb-req-notif]")) {
          const permRes = await bounties.requestNotificationPermission();
          onNotify?.(permRes === "granted" ? "桌面通知已开启" : "浏览器未授予桌面通知权限，将使用站内提醒");
          return render(mountEl, { onRefresh });
        }
        if (e.target.closest("[data-sb-refresh]") && onRefresh) {
          await onRefresh();
          bounties.triggerNotifications();
          render(mountEl, { onRefresh });
        }
      };
    }
    function tick(mountEl) {
      mountEl?.querySelectorAll("[data-sb-expiry]").forEach((el) => {
        el.textContent = expiryCountdown(el.dataset.sbExpiry);
      });
    }
    return { render, tick };
  }

  // prototypes/02-wiki-encyclopedia/views/topSearchView.js
  var ICONS = {
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    exp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
    imp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
    panel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>'
  };
  var matchText = (fields, q) => fields.some((v) => String(v || "").toLowerCase().includes(q));
  function createTopSearchView({
    el,
    mastery,
    quests,
    market,
    assets,
    utils,
    onSelectHit,
    onImportResult,
    onToggleSidebar,
    onToggleInspector,
    onToast
  }) {
    const { escapeHtml, formatNumber, debounce } = utils;
    let query = "";
    let dropdownOpen = false;
    let hitsMap = new Map;
    function updateMr() {
      const s = mastery.getStats();
      const pct = s.total ? Math.round(s.mastered / s.total * 100) : 0;
      const pill = el.querySelector('[data-role="mr-pill"]');
      if (!pill)
        return;
      pill.innerHTML = `<span class="hdr-mr-label">${escapeHtml(s.mrLabel)}</span>
      <span class="hdr-mr-track"><i class="hdr-mr-fill" style="width:${pct}%"></i></span>
      <span class="hdr-mr-sub mono">${s.mastered}/${s.total}</span>`;
    }
    function collectHits(term) {
      const q = term.trim().toLowerCase();
      if (!q)
        return [];
      const groups = [];
      const pushGroup = (label, list, limit, mapper) => {
        if (list.length)
          groups.push({ label, total: list.length, rows: list.slice(0, limit).map(mapper) });
      };
      pushGroup("军械库装备", mastery.items.filter((i) => matchText([i.name, i.en, i.type, i.sub], q)), 6, (item) => ({
        key: `item:${item.id}`,
        kind: "item",
        data: item,
        title: item.name,
        sub: `${item.en || ""} · ${item.type || ""} · MR ${item.mr || 0}`,
        thumb: assets.resolveItemIcon(item),
        fallback: item
      }));
      pushGroup("系列任务", quests.quests.filter((x) => matchText([x.name, x.en, x.desc], q)), 4, (quest) => ({
        key: `quest:${quest.id}`,
        kind: "quest",
        data: quest,
        title: quest.name,
        sub: `${quest.en || ""} · ${quest.cat}`,
        thumb: assets.resolveIcon("solrelay-mark"),
        fallback: quest.name
      }));
      const junk = market.getJunkSnapshot()?.items || [];
      pushGroup("Prime 垃圾部件", junk.filter((j) => matchText([j.zh, j.en, j.rootZh], q)), 4, (j) => ({
        key: `junk:${j.slug || j.id}`,
        kind: "junk",
        data: j,
        title: j.zh || j.en,
        sub: `${j.ducats} 杜卡德 · 均价 ${j.wa ?? "—"}p · ${j.dpp ?? "—"} 币/白金`,
        thumb: assets.resolveMarketIcon(j),
        fallback: j.rootZh || j.zh
      }));
      const baro = market.getBaroSnapshot()?.inventory || [];
      pushGroup("巴罗虚空商人", baro.filter((b) => matchText([b.zh, b.en, b.item], q)), 4, (b, idx) => ({
        key: `baro:${b.slug || b.uniqueName || idx}`,
        kind: "baro",
        data: b,
        title: b.zh || b.en || b.item,
        sub: `${formatNumber(b.ducats)} 杜卡德 · WFM ${b.market?.lowestSell ?? "不可交易"}p`,
        thumb: assets.resolveMarketIcon(b),
        fallback: b.zh || b.item
      }));
      const m3d = assets.get3dCatalog().filter((m) => matchText([m.nameZh, m.nameEn, m.category, m.desc], q));
      pushGroup("3D 器物档案", m3d, 3, (m) => ({
        key: `model3d:${m.id}`,
        kind: "model3d",
        data: m,
        title: m.nameZh,
        sub: `${m.nameEn} · ${m.category}`,
        thumb: m.previewUrl,
        fallback: m.nameZh
      }));
      return groups;
    }
    function renderDropdown() {
      const drop = el.querySelector('[data-role="cmd-drop"]');
      const clearBtn = el.querySelector('[data-act="clear"]');
      if (!drop)
        return;
      if (clearBtn)
        clearBtn.hidden = !query;
      if (!dropdownOpen || !query.trim()) {
        drop.hidden = true;
        return;
      }
      const groups = collectHits(query);
      hitsMap = new Map;
      if (!groups.length) {
        drop.innerHTML = `<div class="cmd-empty">未找到与「${escapeHtml(query)}」匹配的百科条目</div>`;
        drop.hidden = false;
        return;
      }
      drop.innerHTML = groups.map((g) => `
      <div class="cmd-group-title"><span>${escapeHtml(g.label)}</span><span class="mono">${g.total} 条命中</span></div>
      ${g.rows.map((r) => {
        hitsMap.set(r.key, r);
        return `<button type="button" class="cmd-hit" data-hit-key="${escapeHtml(r.key)}" role="option">
          <img class="cmd-hit-thumb" src="${escapeHtml(r.thumb)}" alt="" loading="lazy">
          <span class="cmd-hit-main">
            <span class="cmd-hit-name">${escapeHtml(r.title)}</span>
            <span class="cmd-hit-meta">${escapeHtml(r.sub)}</span>
          </span>
        </button>`;
      }).join("")}`).join("");
      drop.querySelectorAll(".cmd-hit").forEach((btn) => {
        const hit = hitsMap.get(btn.dataset.hitKey);
        const img = btn.querySelector("img");
        if (hit && img)
          assets.attachFallback(img, hit.fallback);
      });
      drop.hidden = false;
    }
    el.innerHTML = `
    <button type="button" class="btn btn-icon mobile-only mobile-menu-btn" data-act="menu" aria-label="展开目录">${ICONS.menu}</button>
    <div class="hdr-brand">
      <img class="hdr-logo" src="${escapeHtml(assets.resolveIcon("solrelay-mark"))}" alt="日冕秘典">
      <div class="hdr-title-wrap">
        <span class="hdr-title">日冕秘典 · Heliodex</span>
        <span class="hdr-sub">暖阳中继站 · 百科方案</span>
      </div>
    </div>
    <div class="cmd-search-wrap" data-role="search-wrap">
      <div class="cmd-search-box">
        ${ICONS.search}
        <input type="search" class="cmd-search-input" data-role="cmd-input"
          placeholder="跨库检索 824 装备、48 任务、Prime 行情、巴罗商品…" aria-label="全局跨库检索" autocomplete="off">
        <button type="button" class="cmd-clear-btn" data-act="clear" hidden aria-label="清除搜索">✕</button>
        <span class="kbd-badge" aria-hidden="true">/</span>
      </div>
      <div class="cmd-dropdown" data-role="cmd-drop" hidden role="listbox"></div>
    </div>
    <div class="hdr-right">
      <div class="hdr-mr" data-role="mr-pill" title="基于已精通装备折算的段位进度"></div>
      <button type="button" class="btn" data-act="export" title="导出进度 JSON">${ICONS.exp}<span>导出</span></button>
      <button type="button" class="btn" data-act="import" title="导入进度 JSON">${ICONS.imp}<span>导入</span></button>
      <input type="file" data-role="import-file" accept=".json,application/json" hidden>
      <a class="btn btn-soft" href="../index.html">${ICONS.back}<span>评选大厅</span></a>
      <button type="button" class="btn btn-icon mobile-only mobile-insp-btn" data-act="inspector" aria-label="打开详情栏">${ICONS.panel}</button>
    </div>`;
    const input = el.querySelector('[data-role="cmd-input"]');
    const fileInput = el.querySelector('[data-role="import-file"]');
    const debounced = debounce(() => {
      dropdownOpen = true;
      renderDropdown();
    }, 100);
    input.addEventListener("input", () => {
      query = input.value;
      debounced();
    });
    input.addEventListener("focus", () => {
      if (query.trim()) {
        dropdownOpen = true;
        renderDropdown();
      }
    });
    el.addEventListener("click", (ev) => {
      const hitBtn = ev.target.closest("[data-hit-key]");
      if (hitBtn) {
        const hit = hitsMap.get(hitBtn.dataset.hitKey);
        dropdownOpen = false;
        renderDropdown();
        if (hit)
          onSelectHit(hit);
        return;
      }
      const act = ev.target.closest("[data-act]")?.dataset.act;
      if (act === "clear") {
        query = "";
        input.value = "";
        dropdownOpen = false;
        renderDropdown();
        input.focus();
      } else if (act === "menu")
        onToggleSidebar?.();
      else if (act === "inspector")
        onToggleInspector?.();
      else if (act === "export") {
        const url = URL.createObjectURL(new Blob([mastery.exportJSON()], { type: "application/json" }));
        Object.assign(document.createElement("a"), { href: url, download: "heliodex-mastery.json" }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        onToast?.("已导出精通进度 JSON 存档", "ok");
      } else if (act === "import") {
        fileInput.value = "";
        fileInput.click();
      }
    });
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (file)
        onImportResult?.(mastery.importJSON(await file.text()));
    });
    document.addEventListener("click", (ev) => {
      if (dropdownOpen && !el.querySelector('[data-role="search-wrap"]')?.contains(ev.target)) {
        dropdownOpen = false;
        renderDropdown();
      }
    });
    document.addEventListener("keydown", (ev) => {
      const tag = document.activeElement?.tagName;
      if (ev.key === "/" && !ev.metaKey && !ev.ctrlKey && !["INPUT", "TEXTAREA", "SELECT"].includes(tag)) {
        ev.preventDefault();
        input.focus();
        input.select();
      } else if (ev.key === "Escape" && dropdownOpen) {
        dropdownOpen = false;
        renderDropdown();
        input.blur();
      }
    });
    updateMr();
    return { render: updateMr };
  }

  // prototypes/02-wiki-encyclopedia/views/treeSidebarView.js
  var SVG = {
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6l7-3z"/></svg>',
    compass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/></svg>',
    coins: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/></svg>'
  };
  var QUEST_CATS = [
    { key: "main", label: "主线剧情" },
    { key: "side", label: "支线任务" },
    { key: "warframe", label: "战甲系列" }
  ];
  function createTreeSidebarView({ el, mastery, quests, market, bounties, assets, utils, onNavigate }) {
    const { escapeHtml } = utils;
    const expanded = { arsenal: true, quests: true, market: true, guides: true };
    function questCatCounts() {
      const counts = { main: { d: 0, t: 0 }, side: { d: 0, t: 0 }, warframe: { d: 0, t: 0 } };
      for (const q of quests.quests) {
        const bucket = counts[q.cat];
        if (!bucket)
          continue;
        bucket.t += 1;
        if (quests.isDone(q.id))
          bucket.d += 1;
      }
      return counts;
    }
    function renderBranch(key, title, icon, countText, isActive, navPayload, childrenHtml) {
      const open = expanded[key];
      return `
      <div class="tree-section">
        <div class="tree-node-row">
          <button type="button" class="tree-toggle" data-toggle="${key}" aria-expanded="${open}" aria-label="折叠或展开${escapeHtml(title)}">${SVG.chevron}</button>
          <button type="button" class="tree-link${isActive ? " active" : ""}" data-nav='${escapeHtml(JSON.stringify(navPayload))}'>
            ${icon}
            <span class="tree-label">${escapeHtml(title)}</span>
            ${countText ? `<span class="tree-count">${escapeHtml(countText)}</span>` : ""}
          </button>
        </div>
        ${open ? `<div class="tree-children">${childrenHtml}</div>` : ""}
      </div>`;
    }
    function render(state) {
      const mStats = mastery.getStats();
      const gStats = mastery.getGroupStats();
      const qStats = quests.getStats();
      const qCats = questCatCounts();
      const junkTotal = market.getJunkSnapshot()?.items?.length || 0;
      const baroTotal = market.getBaroSnapshot()?.inventory?.length || 0;
      const bountyAlerts = bounties?.evaluate?.()?.totalAlerts || 0;
      const bountyJobs = bounties?.getSnapshot?.()?.totalJobs || 0;
      const modelsCount = assets.get3dCatalog().length;
      const arsenalChildren = [
        `<button type="button" class="tree-link tree-child-link${state.section === "arsenal" && state.arsenalGroup === "all" ? " active" : ""}"
        data-nav='${escapeHtml(JSON.stringify({ section: "arsenal", arsenalGroup: "all" }))}'>
        <span class="tree-label">全部装备</span>
        <span class="tree-count">${mStats.mastered}/${mStats.total}</span>
      </button>`,
        ...mastery.groups.map((g) => {
          const gs = gStats[g.k] || { mastered: 0, total: 0 };
          const on = state.section === "arsenal" && state.arsenalGroup === g.k;
          return `<button type="button" class="tree-link tree-child-link${on ? " active" : ""}"
          data-nav='${escapeHtml(JSON.stringify({ section: "arsenal", arsenalGroup: g.k }))}'>
          <span class="tree-label">${escapeHtml(g.n)}</span>
          <span class="tree-count">${gs.mastered}/${gs.total}</span>
        </button>`;
        })
      ].join("");
      const questChildren = QUEST_CATS.map((c) => {
        const cc = qCats[c.key];
        const on = state.section === "quests" && state.questCat === c.key;
        return `<button type="button" class="tree-link tree-child-link${on ? " active" : ""}"
        data-nav='${escapeHtml(JSON.stringify({ section: "quests", questCat: c.key }))}'>
        <span class="tree-label">${escapeHtml(c.label)}</span>
        <span class="tree-count">${cc.d}/${cc.t}</span>
      </button>`;
      }).join("");
      const marketChildren = [
        { tab: "junk", label: "垃圾五档速查表", count: `${junkTotal}` },
        { tab: "baro", label: "奸商汇率比价", count: `${baroTotal}` }
      ].map((m) => {
        const on = state.section === "market" && state.marketTab === m.tab;
        return `<button type="button" class="tree-link tree-child-link${on ? " active" : ""}"
        data-nav='${escapeHtml(JSON.stringify({ section: "market", marketTab: m.tab }))}'>
        <span class="tree-label">${m.label}</span>
        <span class="tree-count">${m.count}</span>
      </button>`;
      }).join("");
      const guidesChildren = [
        { tab: "builds", label: "战甲配卡表", count: "4" },
        { tab: "roadmap", label: "萌新 5 阶段路线", count: "5" },
        { tab: "models3d", label: "3D 器物三视图档案", count: `${modelsCount}` }
      ].map((g) => {
        const on = state.section === "guides" && state.guidesTab === g.tab;
        return `<button type="button" class="tree-link tree-child-link${on ? " active" : ""}"
        data-nav='${escapeHtml(JSON.stringify({ section: "guides", guidesTab: g.tab }))}'>
        <span class="tree-label">${g.label}</span>
        <span class="tree-count">${g.count}</span>
      </button>`;
      }).join("");
      el.innerHTML = `
      <div class="tree-section">
        <div class="tree-node-row">
          <span class="tree-spacer"></span>
          <button type="button" class="tree-link${state.section === "overview" ? " active" : ""}"
            data-nav='{"section":"overview"}'>
            ${SVG.sun}
            <span class="tree-label">始源总览</span>
          </button>
        </div>
        <div class="tree-node-row">
          <span class="tree-spacer"></span>
          <button type="button" class="tree-link${state.section === "bounties" ? " active" : ""}"
            data-nav='{"section":"bounties"}'>
            ${SVG.compass}
            <span class="tree-label">全平原赏金监控</span>
            <span class="tree-count">${bountyAlerts ? `\uD83D\uDD14 ${bountyAlerts}` : `${bountyJobs}`}</span>
          </button>
        </div>
      </div>
      ${renderBranch("arsenal", "军械库图鉴", SVG.shield, `${mStats.mastered}/${mStats.total}`, state.section === "arsenal" && state.arsenalGroup === "all", { section: "arsenal", arsenalGroup: "all" }, arsenalChildren)}
      ${renderBranch("quests", "任务与开图线", SVG.compass, `${qStats.done}/${qStats.total}`, state.section === "quests" && state.questCat === "all", { section: "quests", questCat: "all" }, questChildren)}
      ${renderBranch("market", "Prime 经济与巴罗", SVG.coins, "", state.section === "market", { section: "market", marketTab: state.marketTab || "junk" }, marketChildren)}
      ${renderBranch("guides", "配卡、贴士与 3D 档案", SVG.book, "", state.section === "guides", { section: "guides", guidesTab: state.guidesTab || "builds" }, guidesChildren)}
      <div class="tree-footer-note">
        按 <span class="kbd-badge">/</span> 跨库检索全站资料；点击条目即在右侧展开档案卡，无需跳页。本地进度自动保存。
      </div>`;
    }
    let lastState = null;
    el.addEventListener("click", (ev) => {
      const toggleBtn = ev.target.closest("[data-toggle]");
      if (toggleBtn) {
        const k = toggleBtn.dataset.toggle;
        expanded[k] = !expanded[k];
        if (lastState)
          render(lastState);
        return;
      }
      const navBtn = ev.target.closest("[data-nav]");
      if (navBtn) {
        try {
          onNavigate(JSON.parse(navBtn.dataset.nav));
        } catch {}
      }
    });
    return {
      render(state) {
        lastState = state;
        render(state);
      }
    };
  }

  // prototypes/02-wiki-encyclopedia/views/overviewWikiView.js
  var CYCLE_META = {
    cetus: { icon: "cetus-sun", rule: "100m 白昼 / 50m 黑夜" },
    vallis: { icon: "vallis-thermia", rule: "6m40s 温暖 / 20m 寒冷" },
    cambion: { icon: "deimos-wyrm", rule: "100m Fass / 50m Vome" },
    duviri: { icon: "duviri-spiral", rule: "2h 心境螺旋轮换" }
  };
  function createOverviewWikiView({
    el,
    mastery,
    quests,
    weekly,
    worldState,
    news,
    market,
    assets,
    utils,
    onNavigate,
    onToggleWeekly
  }) {
    const { escapeHtml, formatCountdown, formatNumber } = utils;
    function render(worldSnapshot) {
      const mStats = mastery.getStats();
      const qStats = quests.getStats();
      const wk = weekly.getSnapshot();
      const brief = news.getVersionBrief();
      const cycles = worldState.getCycles();
      const junkTotal = market.getJunkSnapshot()?.items?.length || 0;
      const heroUrl = assets.resolveGenerated("hero-foundry-amber");
      const mPct = mStats.total ? Math.round(mStats.mastered / mStats.total * 100) : 0;
      const cycleRows = Object.values(cycles).map((c) => {
        const meta = CYCLE_META[c.key] || { icon: "cetus-sun", rule: "实时轮换" };
        const pct = Math.round((c.progress || 0) * 100);
        return `<tr>
        <td><span style="display:flex;align-items:center;gap:8px">
          <img class="cycle-icon" src="${escapeHtml(assets.resolveIcon(meta.icon))}" alt="">
          <strong>${escapeHtml(c.name)}</strong>
        </span></td>
        <td><span class="badge badge-amber" data-ov-lbl="${escapeHtml(c.key)}">${escapeHtml(c.label)}</span></td>
        <td style="color:var(--ink-muted)">${escapeHtml(meta.rule)}</td>
        <td><span class="progress-mini"><i data-ov-bar="${escapeHtml(c.key)}" style="width:${pct}%"></i></span></td>
        <td class="num-col" data-ov-cd="${escapeHtml(c.key)}">${escapeHtml(formatCountdown(c.remainingSeconds))}</td>
      </tr>`;
      }).join("");
      const notices = worldSnapshot?.notices || [];
      const noticeHtml = notices.length ? `<div style="padding:8px 14px;background:var(--bg-subtle);border-top:1px solid var(--border);font-size:12px;color:var(--ink-muted)">${notices.map((n) => escapeHtml(n)).join(" · ")}</div>` : "";
      el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑"><span>日冕秘典</span><span>/</span><strong>始源总览</strong></nav>
      <section class="hero-banner">
        <img class="hero-banner-img" data-role="hero-banner-img" src="${escapeHtml(heroUrl)}" alt="天诺铸造台暖阳横幅">
        <div class="hero-banner-scrim"></div>
        <div class="hero-banner-content">
          <div class="hero-eyebrow">${escapeHtml(brief.version)} · 晨光结构化百科</div>
          <h1>日冕秘典 · 始源星系全量档案</h1>
          <p>收录 ${mStats.total} 件军械库装备、${qStats.total} 条任务线、${junkTotal} 项 Prime 行情与 3D 器物三视图档案。按 / 即刻跨库检索。</p>
        </div>
      </section>

      <section class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">折算段位</div>
          <div class="kpi-val">${escapeHtml(mStats.mrLabel)}</div>
          <div class="kpi-sub">${formatNumber(mStats.masteryPoints)} 精通点 · 距下段 ${formatNumber(mStats.nextMrRemaining)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">军械库精通</div>
          <div class="kpi-val">${mStats.mastered} <span style="font-size:13px;color:var(--ink-faint)">/ ${mStats.total}</span></div>
          <div class="kpi-sub">完成度 ${mPct}% · 已造 ${mStats.built} 件</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">系列任务线</div>
          <div class="kpi-val">${qStats.done} <span style="font-size:13px;color:var(--ink-faint)">/ ${qStats.total}</span></div>
          <div class="kpi-sub">可接取 ${qStats.ready} 项 · 前置未满 ${qStats.blocked} 项</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">本周必做打卡</div>
          <div class="kpi-val">${wk.completed} <span style="font-size:13px;color:var(--ink-faint)">/ ${wk.total}</span></div>
          <div class="kpi-sub">周期键 ${escapeHtml(wk.weekKey)} (周一 UTC 重置)</div>
        </div>
      </section>

      <section class="wiki-card">
        <div class="wiki-card-head">
          <h2 class="wiki-card-title">四界实时周期表</h2>
          <span class="badge badge-neutral">${worldSnapshot?.offline ? "确定性公式离线推算" : "在线实况同步"}</span>
        </div>
        <div class="table-wrap">
          <table class="wiki-table">
            <thead><tr><th>区域</th><th>当前状态</th><th>轮换周期</th><th>阶段进度</th><th class="num-col">剩余时间</th></tr></thead>
            <tbody>${cycleRows}</tbody>
          </table>
        </div>
        ${noticeHtml}
      </section>

      <div class="two-col-grid">
        <section class="wiki-card">
          <div class="wiki-card-head">
            <h2 class="wiki-card-title">${escapeHtml(brief.edition)}</h2>
            <span class="badge badge-amber">${escapeHtml(brief.version)}</span>
          </div>
          <div class="wiki-card-body">
            <p class="insp-desc" style="margin-bottom:10px">${escapeHtml(brief.summary)}</p>
            <div class="weekly-list">
              ${brief.highlights.map((h) => `
                <div style="padding:8px 10px;border:1px solid var(--border);border-radius:6px;background:var(--bg-subtle)">
                  <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
                    <span class="badge badge-amber">${escapeHtml(h.tag)}</span>
                    <strong style="font-size:13px">${escapeHtml(h.title)}</strong>
                  </div>
                  <div style="font-size:12px;color:var(--ink-muted)">${escapeHtml(h.detail)}</div>
                </div>`).join("")}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
              <button type="button" class="btn btn-soft" data-jump='{"section":"arsenal","arsenalGroup":"all"}'>进入军械库图鉴</button>
              <button type="button" class="btn" data-jump='{"section":"market","marketTab":"baro"}'>查看巴罗比价</button>
              <button type="button" class="btn" data-jump='{"section":"guides","guidesTab":"models3d"}'>浏览 3D 档案</button>
            </div>
          </div>
        </section>

        <section class="wiki-card">
          <div class="wiki-card-head">
            <h2 class="wiki-card-title">本周必做清单</h2>
            <span class="badge badge-done mono">${wk.completed}/${wk.total}</span>
          </div>
          <div class="wiki-card-body">
            <div class="weekly-list">
              ${wk.tasks.map((t) => `
                <label class="weekly-row${t.done ? " is-done" : ""}">
                  <input type="checkbox" data-ov-weekly="${escapeHtml(t.id)}"${t.done ? " checked" : ""}>
                  <span>
                    <span class="weekly-row-title">${escapeHtml(t.title)}</span>
                    <span class="weekly-row-desc" style="display:block">${escapeHtml(t.description)}</span>
                  </span>
                </label>`).join("")}
            </div>
          </div>
        </section>
      </div>`;
      assets.attachFallback(el.querySelector('[data-role="hero-banner-img"]'), "SolRelay");
    }
    function updateCycles() {
      const cycles = worldState.getCycles();
      for (const c of Object.values(cycles)) {
        const cd = el.querySelector(`[data-ov-cd="${c.key}"]`);
        const lbl = el.querySelector(`[data-ov-lbl="${c.key}"]`);
        const bar = el.querySelector(`[data-ov-bar="${c.key}"]`);
        if (cd)
          cd.textContent = formatCountdown(c.remainingSeconds);
        if (lbl)
          lbl.textContent = c.label;
        if (bar)
          bar.style.width = `${Math.round((c.progress || 0) * 100)}%`;
      }
    }
    function handleClick(ev) {
      const jump = ev.target.closest("[data-jump]")?.dataset.jump;
      if (jump) {
        try {
          onNavigate(JSON.parse(jump));
        } catch {}
      }
    }
    function handleChange(ev) {
      const wkId = ev.target.closest("[data-ov-weekly]")?.dataset.ovWeekly;
      if (wkId)
        onToggleWeekly?.(wkId);
    }
    return { render, updateCycles, handleClick, handleChange };
  }

  // prototypes/02-wiki-encyclopedia/views/catalogTableView.js
  var STATE_LABELS = ["未做", "已造", "精通"];
  var PAGE_SIZE = 60;
  function createCatalogTableView({
    el,
    mastery,
    assets,
    utils,
    onSelectItem,
    onCycleState,
    onNavigate
  }) {
    const { escapeHtml, formatNumber } = utils;
    const filter = { search: "", status: "all", sort: "name", order: "asc", mode: "table", page: 1 };
    let activeGroup = "all";
    let selectedId = null;
    function groupLabel(key) {
      if (key === "all")
        return "全部装备";
      return mastery.groups.find((g) => g.k === key)?.n || key;
    }
    function renderRows(rows) {
      if (!rows.length)
        return '<tr><td colspan="6" class="loading-state">当前筛选条件下无匹配装备</td></tr>';
      return rows.map((item) => {
        const st = mastery.getState(item.id);
        const missing = mastery.getMissingDependencies(item.id);
        const sel = item.id === selectedId ? " is-selected" : "";
        const srcs = (item.src || []).slice(0, 2).map((s) => `<span class="badge badge-neutral">${escapeHtml(s)}</span>`).join(" ");
        const depTag = missing.length ? `<span class="badge badge-warn">缺 ${missing.length} 前置</span>` : "";
        return `<tr class="clickable${sel}" data-row-item="${escapeHtml(item.id)}">
        <td><button type="button" class="state-btn s-${st}" data-cycle-item="${escapeHtml(item.id)}" title="单击切换 未做/已造/精通">${STATE_LABELS[st]}</button></td>
        <td><div class="item-cell">
          <img class="item-thumb" data-item-id="${escapeHtml(item.id)}" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="" loading="lazy">
          <div>
            <div class="item-name-zh">${escapeHtml(item.name)} ${item.vaulted ? '<span class="badge badge-warn">入库</span>' : ""}</div>
            <div class="item-name-en">${escapeHtml(item.en || "")}</div>
          </div>
        </div></td>
        <td><span class="badge badge-neutral">${escapeHtml(item.type || item.group)}</span></td>
        <td class="num-col"><span class="badge badge-amber mono">MR ${item.mr || 0}</span></td>
        <td class="num-col">${formatNumber(item.points || 0)}</td>
        <td><div style="display:flex;gap:4px;flex-wrap:wrap">${srcs} ${depTag}</div></td>
      </tr>`;
      }).join("");
    }
    function renderCards(rows) {
      if (!rows.length)
        return '<div class="loading-state">当前筛选条件下无匹配装备</div>';
      return `<div class="catalog-cards">${rows.map((item) => {
        const st = mastery.getState(item.id);
        const missing = mastery.getMissingDependencies(item.id);
        const sel = item.id === selectedId ? " is-selected" : "";
        return `<article class="equip-card${sel}" data-row-item="${escapeHtml(item.id)}">
        <div class="equip-card-top">
          <img class="equip-card-img" data-item-id="${escapeHtml(item.id)}" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="" loading="lazy">
          <div style="min-width:0;flex:1">
            <div class="item-name-zh" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.name)}</div>
            <div class="item-name-en" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.en || "")}</div>
          </div>
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <span class="badge badge-amber mono">MR ${item.mr || 0}</span>
          <span class="badge badge-neutral">${escapeHtml(item.type || item.group)}</span>
          ${(item.src || []).slice(0, 1).map((s) => `<span class="badge badge-neutral">${escapeHtml(s)}</span>`).join("")}
          ${missing.length ? `<span class="badge badge-warn">缺 ${missing.length} 前置</span>` : ""}
        </div>
        <div class="equip-card-foot">
          <span class="mono" style="font-size:11.5px;color:var(--ink-faint)">${formatNumber(item.points || 0)} pts</span>
          <button type="button" class="state-btn s-${st}" data-cycle-item="${escapeHtml(item.id)}">${STATE_LABELS[st]}</button>
        </div>
      </article>`;
      }).join("")}</div>`;
    }
    function render(group = "all", currentSelected = null) {
      if (group !== activeGroup) {
        activeGroup = group;
        filter.page = 1;
      }
      selectedId = currentSelected?.kind === "item" ? currentSelected.data?.id : null;
      const allRows = mastery.query({
        group: activeGroup,
        status: filter.status,
        search: filter.search,
        sort: filter.sort,
        order: filter.order
      });
      const totalPages = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
      filter.page = Math.min(filter.page, totalPages);
      const start = (filter.page - 1) * PAGE_SIZE;
      const pageRows = allRows.slice(start, start + PAGE_SIZE);
      const gStats = activeGroup === "all" ? mastery.getStats() : mastery.getGroupStats()[activeGroup] || { total: 0, built: 0, mastered: 0 };
      const title = groupLabel(activeGroup);
      el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑">
        <button type="button" data-bc='{"section":"overview"}'>日冕秘典</button><span>/</span>
        <button type="button" data-bc='{"section":"arsenal","arsenalGroup":"all"}'>军械库图鉴</button>
        ${activeGroup !== "all" ? `<span>/</span><strong>${escapeHtml(title)}</strong>` : ""}
      </nav>
      <div class="page-head">
        <div>
          <h1>${escapeHtml(title)}</h1>
          <p class="page-head-sub">共 ${gStats.total} 件 · 已精通 ${gStats.mastered} · 已造 ${gStats.built} · 当前匹配 ${allRows.length} 件</p>
        </div>
        <div class="segmented" role="group" aria-label="切换视图">
          <button type="button" class="${filter.mode === "table" ? "active" : ""}" data-cat-mode="table">紧凑表格</button>
          <button type="button" class="${filter.mode === "card" ? "active" : ""}" data-cat-mode="card">图鉴卡片</button>
        </div>
      </div>

      <div class="toolbar">
        <input type="search" data-cat-search value="${escapeHtml(filter.search)}" placeholder="在「${escapeHtml(title)}」内筛选中英文名 / 类型…">
        <select data-cat-status aria-label="按精通状态筛选">
          <option value="all"${filter.status === "all" ? " selected" : ""}>全部状态</option>
          <option value="untouched"${filter.status === "untouched" ? " selected" : ""}>未做</option>
          <option value="built"${filter.status === "built" ? " selected" : ""}>已造未精通</option>
          <option value="mastered"${filter.status === "mastered" ? " selected" : ""}>已精通</option>
          <option value="notMastered"${filter.status === "notMastered" ? " selected" : ""}>未精通</option>
          <option value="needsDependency"${filter.status === "needsDependency" ? " selected" : ""}>有前置缺口</option>
          <option value="craftable"${filter.status === "craftable" ? " selected" : ""}>前置已齐可造</option>
        </select>
        <select data-cat-sort aria-label="排序字段">
          <option value="name"${filter.sort === "name" ? " selected" : ""}>按名称</option>
          <option value="mr"${filter.sort === "mr" ? " selected" : ""}>按段位 MR</option>
          <option value="points"${filter.sort === "points" ? " selected" : ""}>按精通点</option>
          <option value="state"${filter.sort === "state" ? " selected" : ""}>按完成态</option>
          <option value="dependencies"${filter.sort === "dependencies" ? " selected" : ""}>按前置数</option>
        </select>
        <button type="button" class="btn" data-cat-order>${filter.order === "asc" ? "升序 ↑" : "降序 ↓"}</button>
      </div>

      <section class="wiki-card">
        ${filter.mode === "table" ? `
          <div class="table-wrap"><table class="wiki-table">
            <thead><tr><th>状态</th><th>装备</th><th>类型</th><th class="num-col">MR</th><th class="num-col">精通点</th><th>来源与依赖</th></tr></thead>
            <tbody>${renderRows(pageRows)}</tbody>
          </table></div>` : `<div class="wiki-card-body">${renderCards(pageRows)}</div>`}
        <div class="pager-bar">
          <span>显示第 ${allRows.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, allRows.length)} / ${allRows.length} 条</span>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn" data-cat-page="${filter.page - 1}"${filter.page <= 1 ? " disabled" : ""}>上一页</button>
            <span class="mono" style="line-height:32px">${filter.page}/${totalPages}</span>
            <button type="button" class="btn" data-cat-page="${filter.page + 1}"${filter.page >= totalPages ? " disabled" : ""}>下一页</button>
          </div>
        </div>
      </section>`;
      el.querySelectorAll("img[data-item-id]").forEach((img) => {
        const it = mastery.byId.get(img.dataset.itemId);
        if (it)
          assets.attachFallback(img, it);
      });
    }
    function handleClick(ev) {
      const bc = ev.target.closest("[data-bc]")?.dataset.bc;
      if (bc) {
        try {
          onNavigate(JSON.parse(bc));
        } catch {}
        return;
      }
      const cycleId = ev.target.closest("[data-cycle-item]")?.dataset.cycleItem;
      if (cycleId) {
        ev.stopPropagation();
        onCycleState(cycleId);
        return;
      }
      const mode = ev.target.closest("[data-cat-mode]")?.dataset.catMode;
      if (mode) {
        filter.mode = mode;
        render(activeGroup, selectedId ? { kind: "item", data: mastery.byId.get(selectedId) } : null);
        return;
      }
      if (ev.target.closest("[data-cat-order]")) {
        filter.order = filter.order === "asc" ? "desc" : "asc";
        render(activeGroup, selectedId ? { kind: "item", data: mastery.byId.get(selectedId) } : null);
        return;
      }
      const pageBtn = ev.target.closest("[data-cat-page]");
      if (pageBtn && !pageBtn.disabled) {
        filter.page = Math.max(1, Number(pageBtn.dataset.catPage));
        render(activeGroup, selectedId ? { kind: "item", data: mastery.byId.get(selectedId) } : null);
        return;
      }
      const rowId = ev.target.closest("[data-row-item]")?.dataset.rowItem;
      if (rowId)
        onSelectItem(rowId);
    }
    function handleInput(ev) {
      if (ev.target.matches("[data-cat-search]")) {
        filter.search = ev.target.value;
        filter.page = 1;
        const pos = ev.target.selectionStart;
        render(activeGroup, selectedId ? { kind: "item", data: mastery.byId.get(selectedId) } : null);
        const next = el.querySelector("[data-cat-search]");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      }
    }
    function handleChange(ev) {
      if (ev.target.matches("[data-cat-status]")) {
        filter.status = ev.target.value;
        filter.page = 1;
        render(activeGroup, selectedId ? { kind: "item", data: mastery.byId.get(selectedId) } : null);
      }
      if (ev.target.matches("[data-cat-sort]")) {
        filter.sort = ev.target.value;
        filter.page = 1;
        render(activeGroup, selectedId ? { kind: "item", data: mastery.byId.get(selectedId) } : null);
      }
    }
    return { render, handleClick, handleInput, handleChange };
  }

  // prototypes/02-wiki-encyclopedia/views/questWikiView.js
  var CAT_LABELS = { all: "全部任务", main: "主线剧情", side: "支线任务", warframe: "战甲系列" };
  function createQuestWikiView({
    el,
    quests,
    utils,
    onSelectQuest,
    onToggleQuest,
    onNavigate
  }) {
    const { escapeHtml } = utils;
    const filter = { search: "", status: "all" };
    let activeCat = "all";
    let selectedId = null;
    function renderPrereqBadges(quest) {
      if (!quest.prereqs?.length)
        return '<span class="badge badge-neutral">无前置</span>';
      return quest.prereqs.map((pid) => {
        const p = quests.byId.get(pid);
        const done = quests.isDone(pid);
        const cls = done ? "badge-done" : "badge-warn";
        const label = p ? p.name : pid;
        return `<span class="badge ${cls}">${done ? "✓" : "○"} ${escapeHtml(label)}</span>`;
      }).join(" ");
    }
    function render(cat = "all", currentSelected = null) {
      activeCat = cat;
      selectedId = currentSelected?.kind === "quest" ? currentSelected.data?.id : null;
      const stats = quests.getStats();
      const rows = quests.list({ cat: activeCat, status: filter.status, search: filter.search });
      const byArc = new Map;
      for (const q of rows) {
        const k = q.arc || "other";
        if (!byArc.has(k))
          byArc.set(k, []);
        byArc.get(k).push(q);
      }
      const arcBlocks = quests.questArcs.filter((arc) => byArc.has(arc.k)).map((arc) => {
        const list = byArc.get(arc.k);
        const doneCount = list.filter((q) => q.status === "done").length;
        return `<section class="wiki-card">
          <div class="wiki-card-head">
            <h2 class="wiki-card-title">${escapeHtml(arc.n)}</h2>
            <span class="badge badge-done mono">${doneCount}/${list.length}</span>
          </div>
          <div class="table-wrap"><table class="wiki-table">
            <thead><tr><th>操作</th><th>任务名称</th><th class="num-col">MR</th><th>前置依赖链</th><th>主要奖励</th></tr></thead>
            <tbody>
              ${list.map((q) => {
          const done = q.status === "done";
          const sel = q.id === selectedId ? " is-selected" : "";
          const btnCls = done ? "s-2" : q.status === "ready" ? "s-1" : "";
          const btnTxt = done ? "已完成" : q.status === "ready" ? "可完成" : "含前置完成";
          return `<tr class="clickable${sel}" data-row-quest="${escapeHtml(q.id)}">
                  <td><button type="button" class="state-btn ${btnCls}" data-toggle-quest="${escapeHtml(q.id)}" title="${done ? "撤销完成" : "勾选完成并自动补齐前置"}">${btnTxt}</button></td>
                  <td>
                    <div class="item-name-zh">${escapeHtml(q.name)}</div>
                    <div class="item-name-en">${escapeHtml(q.en || "")}</div>
                  </td>
                  <td class="num-col"><span class="badge badge-neutral mono">MR ${q.mr || 0}</span></td>
                  <td><div style="display:flex;gap:4px;flex-wrap:wrap">${renderPrereqBadges(q)}</div></td>
                  <td style="font-size:12px;color:var(--ink-muted)">${escapeHtml((q.rewards || []).slice(0, 2).join(" · ") || "—")}</td>
                </tr>`;
        }).join("")}
            </tbody>
          </table></div>
        </section>`;
      }).join("");
      el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑">
        <button type="button" data-qbc='{"section":"overview"}'>日冕秘典</button><span>/</span>
        <button type="button" data-qbc='{"section":"quests","questCat":"all"}'>任务与开图线</button>
        ${activeCat !== "all" ? `<span>/</span><strong>${escapeHtml(CAT_LABELS[activeCat] || activeCat)}</strong>` : ""}
      </nav>
      <div class="page-head">
        <div>
          <h1>${escapeHtml(CAT_LABELS[activeCat] || "任务与开图线")}</h1>
          <p class="page-head-sub">共 ${stats.total} 项任务 · 已完成 ${stats.done} · 可接取 ${stats.ready} · 前置未满 ${stats.blocked} · 支持一键含前置完成</p>
        </div>
      </div>
      <div class="subtabs">
        ${Object.entries(CAT_LABELS).map(([k, lbl]) => `
          <button type="button" class="subtab-btn${activeCat === k ? " active" : ""}" data-qcat="${k}">${lbl}</button>`).join("")}
      </div>
      <div class="toolbar">
        <input type="search" data-q-search value="${escapeHtml(filter.search)}" placeholder="搜索任务名称、英文名或简介…">
        <select data-q-status aria-label="按任务状态筛选">
          <option value="all"${filter.status === "all" ? " selected" : ""}>全部状态</option>
          <option value="ready"${filter.status === "ready" ? " selected" : ""}>当前可接取</option>
          <option value="done"${filter.status === "done" ? " selected" : ""}>已完成</option>
          <option value="blocked"${filter.status === "blocked" ? " selected" : ""}>前置未满</option>
        </select>
      </div>
      ${arcBlocks || '<div class="wiki-card"><div class="loading-state">当前条件下没有匹配的任务条目</div></div>'}`;
    }
    function handleClick(ev) {
      const bc = ev.target.closest("[data-qbc]")?.dataset.qbc;
      if (bc) {
        try {
          onNavigate(JSON.parse(bc));
        } catch {}
        return;
      }
      const cat = ev.target.closest("[data-qcat]")?.dataset.qcat;
      if (cat) {
        onNavigate({ section: "quests", questCat: cat });
        return;
      }
      const togId = ev.target.closest("[data-toggle-quest]")?.dataset.toggleQuest;
      if (togId) {
        ev.stopPropagation();
        onToggleQuest(togId);
        return;
      }
      const rowId = ev.target.closest("[data-row-quest]")?.dataset.rowQuest;
      if (rowId)
        onSelectQuest(rowId);
    }
    function handleInput(ev) {
      if (ev.target.matches("[data-q-search]")) {
        filter.search = ev.target.value;
        const pos = ev.target.selectionStart;
        render(activeCat, selectedId ? { kind: "quest", data: quests.byId.get(selectedId) } : null);
        const next = el.querySelector("[data-q-search]");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      }
    }
    function handleChange(ev) {
      if (ev.target.matches("[data-q-status]")) {
        filter.status = ev.target.value;
        render(activeCat, selectedId ? { kind: "quest", data: quests.byId.get(selectedId) } : null);
      }
    }
    return { render, handleClick, handleInput, handleChange };
  }

  // prototypes/02-wiki-encyclopedia/views/marketWikiView.js
  var TIER_LABELS = { gold: "金垃圾", "gold-": "假金", silver: "银垃圾", "silver-": "假银", bronze: "铜垃圾" };
  var CONCLUSION_BADGE = { coin: "badge-done", plat: "badge-amber", even: "badge-info", unknown: "badge-neutral" };
  var PAGE_SIZE2 = 60;
  function createMarketWikiView({
    el,
    market,
    assets,
    utils,
    onSelectMarket,
    onNavigate
  }) {
    const { escapeHtml, formatNumber, safeUrl } = utils;
    const junkState = { tier: "all", search: "", sort: "dpp", order: "desc", page: 1 };
    const baroState = { search: "", conclusion: "tradable", customRate: null, auto: true };
    let activeTab = "junk";
    let rowIndex = new Map;
    function renderJunk() {
      const snap = market.getJunkSnapshot();
      if (!snap)
        return '<div class="wiki-card"><div class="loading-state">暂未获取到 Prime 垃圾行情数据</div></div>';
      const filtered = market.filterJunk(snap, junkState);
      const totalPages = Math.max(1, Math.ceil(filtered.items.length / PAGE_SIZE2));
      junkState.page = Math.min(junkState.page, totalPages);
      const start = (junkState.page - 1) * PAGE_SIZE2;
      const pageRows = filtered.items.slice(start, start + PAGE_SIZE2);
      rowIndex = new Map;
      const tierCards = (snap.tiers || []).map((t) => `
      <button type="button" class="tier-card${junkState.tier === t.key ? " active" : ""}" data-tier="${escapeHtml(t.key)}">
        <div class="tier-name"><span>${escapeHtml(t.name)}</span><span class="mono">${t.ducats}币</span></div>
        <div class="tier-price">${t.refPrice ?? "—"}p</div>
        <div class="tier-meta">低位 ${t.lowPrice ?? "—"}p · 量 ${formatNumber(t.volume)}</div>
      </button>`).join("");
      const tbody = pageRows.length ? pageRows.map((item, idx) => {
        const k = `j:${start + idx}`;
        rowIndex.set(k, { kind: "junk", data: item });
        return `<tr class="clickable" data-mkt-key="${k}">
        <td><div class="item-cell">
          <img class="item-thumb" data-mkt-thumb="${k}" src="${escapeHtml(assets.resolveMarketIcon(item))}" alt="" loading="lazy">
          <div><div class="item-name-zh">${escapeHtml(item.zh || item.en)}</div><div class="item-name-en">${escapeHtml(item.en || "")}</div></div>
        </div></td>
        <td><span class="badge badge-amber">${escapeHtml(TIER_LABELS[item.tier] || item.tier)}</span></td>
        <td class="num-col">${formatNumber(item.ducats)}</td>
        <td class="num-col">${item.wa ?? "—"}p</td>
        <td class="num-col">${item.median ?? "—"}p</td>
        <td class="num-col">${formatNumber(item.volume)}</td>
        <td class="num-col"><strong>${item.dpp ?? "—"}</strong></td>
      </tr>`;
      }).join("") : '<tr><td colspan="7" class="loading-state">没有匹配的 Prime 部件</td></tr>';
      return `
      <div class="tier-grid">${tierCards}</div>
      <div class="toolbar">
        <input type="search" data-mkt-jsearch value="${escapeHtml(junkState.search)}" placeholder="搜索 605 件 Prime 部件中英文名…">
        <select data-mkt-jsort aria-label="排序方式">
          <option value="dpp"${junkState.sort === "dpp" ? " selected" : ""}>按杜卡德/白金比</option>
          <option value="wa"${junkState.sort === "wa" ? " selected" : ""}>按 48h 均价</option>
          <option value="median"${junkState.sort === "median" ? " selected" : ""}>按中位价</option>
          <option value="volume"${junkState.sort === "volume" ? " selected" : ""}>按成交量</option>
          <option value="ducats"${junkState.sort === "ducats" ? " selected" : ""}>按杜卡德</option>
          <option value="name"${junkState.sort === "name" ? " selected" : ""}>按名称</option>
        </select>
        <button type="button" class="btn" data-mkt-jorder>${junkState.order === "desc" ? "降序 ↓" : "升序 ↑"}</button>
        ${junkState.tier !== "all" ? '<button type="button" class="btn btn-soft" data-tier="all">重置五档</button>' : ""}
      </div>
      <section class="wiki-card">
        <div class="table-wrap"><table class="wiki-table">
          <thead><tr><th>Prime 部件</th><th>档位</th><th class="num-col">杜卡德</th><th class="num-col">小时均价</th><th class="num-col">中位价</th><th class="num-col">成交量</th><th class="num-col">杜卡德/白金</th></tr></thead>
          <tbody>${tbody}</tbody>
        </table></div>
        <div class="pager-bar">
          <span>参考推荐汇率 <strong class="mono">${snap.suggestedRate ?? "—"}</strong> 币/白金 · 显示 ${filtered.items.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE2, filtered.items.length)} / ${filtered.items.length}</span>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn" data-mkt-page="${junkState.page - 1}"${junkState.page <= 1 ? " disabled" : ""}>上一页</button>
            <span class="mono" style="line-height:32px">${junkState.page}/${totalPages}</span>
            <button type="button" class="btn" data-mkt-page="${junkState.page + 1}"${junkState.page >= totalPages ? " disabled" : ""}>下一页</button>
          </div>
        </div>
      </section>`;
    }
    function renderBaro() {
      const baro = market.getBaroSnapshot();
      if (!baro)
        return '<div class="wiki-card"><div class="loading-state">暂未获取到巴罗虚空商人库存</div></div>';
      const junk = market.getJunkSnapshot();
      const suggested = market.suggestedRate(junk) || 7.5;
      const rateVal = baroState.auto ? suggested : baroState.customRate || suggested;
      const cmp = market.compareBaro(baro, { rate: rateVal, junkSnapshot: junk, auto: baroState.auto });
      const needle = baroState.search.trim().toLowerCase();
      const rows = cmp.rows.filter((r) => {
        if (baroState.conclusion === "tradable" && !r.tradable)
          return false;
        if (baroState.conclusion !== "all" && baroState.conclusion !== "tradable" && r.conclusion !== baroState.conclusion)
          return false;
        if (!needle)
          return true;
        return [r.zh, r.en, r.item].some((v) => String(v || "").toLowerCase().includes(needle));
      });
      rowIndex = new Map;
      const tbody = rows.length ? rows.map((r, idx) => {
        const k = `b:${idx}`;
        rowIndex.set(k, { kind: "baro", data: r });
        const wfmHref = safeUrl(r.wfmUrl);
        return `<tr class="clickable" data-mkt-key="${k}">
        <td><div class="item-cell">
          <img class="item-thumb" data-mkt-thumb="${k}" src="${escapeHtml(assets.resolveMarketIcon(r))}" alt="" loading="lazy">
          <div><div class="item-name-zh">${escapeHtml(r.zh || r.en || r.item)}${r.tradable ? ' <span class="badge badge-done" style="font-size:10px">可交易</span>' : ""}</div><div class="item-name-en">${escapeHtml(r.en || "")}</div></div>
        </div></td>
        <td class="num-col">${formatNumber(r.ducats)}</td>
        <td class="num-col">${r.coinCost != null ? `${formatNumber(r.coinCost, 1)}p` : "—"}</td>
        <td class="num-col">${r.platCost != null ? `${formatNumber(r.platCost, 1)}p` : "—"}</td>
        <td class="num-col">${r.criticalRate != null ? formatNumber(r.criticalRate, 2) : "—"}</td>
        <td><span class="badge ${CONCLUSION_BADGE[r.conclusion] || "badge-neutral"}">${escapeHtml(r.conclusionLabel)}</span>${wfmHref ? ` <a class="btn" style="padding:2px 7px;font-size:11px;margin-left:4px" href="${escapeHtml(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ""}</td>
      </tr>`;
      }).join("") : '<tr><td colspan="6" class="loading-state">没有匹配的巴罗商品</td></tr>';
      return `
      <div class="rate-bar">
        <img class="cycle-icon" src="${escapeHtml(assets.resolveIcon("baro-prism"))}" alt="">
        <div style="flex:1;min-width:200px">
          <div style="font-size:13px;font-weight:700;color:var(--accent-ink)">巴罗 · ${escapeHtml(baro.location || "中继站")} ${baro.active ? "（在站）" : "（已离站/上次清单）"}</div>
          <div style="font-size:12px;color:var(--ink-muted)">当前对比汇率：<strong class="mono">${cmp.rate ?? suggested}</strong> 杜卡德/白金（高于临界汇率则币买更省）</div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px">
          <span>汇率</span>
          <input class="rate-slider" type="range" min="3" max="20" step="0.1" value="${escapeHtml(rateVal)}" data-rate-slider>
          <input type="number" min="1" max="50" step="0.1" value="${escapeHtml(rateVal)}" data-rate-input style="width:72px;height:30px;padding:0 6px;border:1px solid var(--border-strong);border-radius:6px;background:#fff">
        </label>
        <button type="button" class="btn${baroState.auto ? " btn-primary" : ""}" data-rate-auto>推荐 (${suggested})</button>
      </div>
      <div class="toolbar">
        <input type="search" data-mkt-bsearch value="${escapeHtml(baroState.search)}" placeholder="搜索巴罗库存商品…">
        <select data-mkt-bconc aria-label="按比价结论筛选">
          <option value="tradable"${baroState.conclusion === "tradable" ? " selected" : ""}>仅可交易 (${cmp.summary.tradable})</option>
          <option value="coin"${baroState.conclusion === "coin" ? " selected" : ""}>币买更省 (${cmp.summary.coin})</option>
          <option value="plat"${baroState.conclusion === "plat" ? " selected" : ""}>白金更省 (${cmp.summary.plat})</option>
          <option value="all"${baroState.conclusion === "all" ? " selected" : ""}>全部库存 (${cmp.rows.length})</option>
          <option value="unknown"${baroState.conclusion === "unknown" ? " selected" : ""}>不可交易 (${cmp.summary.unknown})</option>
        </select>
      </div>
      <section class="wiki-card">
        <div class="table-wrap"><table class="wiki-table">
          <thead><tr><th>巴罗商品</th><th class="num-col">杜卡德</th><th class="num-col">折算白金</th><th class="num-col">WFM 最低卖</th><th class="num-col">临界汇率</th><th>比价结论</th></tr></thead>
          <tbody>${tbody}</tbody>
        </table></div>
      </section>`;
    }
    function render(tab = "junk") {
      activeTab = tab;
      const subLabel = activeTab === "baro" ? "奸商汇率比价" : "垃圾五档速查表";
      el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑">
        <button type="button" data-mbc='{"section":"overview"}'>日冕秘典</button><span>/</span>
        <span>Prime 经济与巴罗</span><span>/</span><strong>${subLabel}</strong>
      </nav>
      <div class="page-head">
        <div><h1>${subLabel}</h1><p class="page-head-sub">实时杜卡德收益评估与巴罗虚空商人汇率比价表，点击任意行查看详情</p></div>
      </div>
      <div class="subtabs">
        <button type="button" class="subtab-btn${activeTab === "junk" ? " active" : ""}" data-mtab="junk">垃圾五档速查表</button>
        <button type="button" class="subtab-btn${activeTab === "baro" ? " active" : ""}" data-mtab="baro">奸商汇率比价</button>
      </div>
      ${activeTab === "baro" ? renderBaro() : renderJunk()}`;
      el.querySelectorAll("img[data-mkt-thumb]").forEach((img) => {
        const entry = rowIndex.get(img.dataset.mktThumb);
        if (entry)
          assets.attachFallback(img, entry.data.zh || entry.data.en || "Market");
      });
    }
    function handleClick(ev) {
      const bc = ev.target.closest("[data-mbc]")?.dataset.mbc;
      if (bc) {
        try {
          onNavigate(JSON.parse(bc));
        } catch {}
        return;
      }
      const tab = ev.target.closest("[data-mtab]")?.dataset.mtab;
      if (tab) {
        onNavigate({ section: "market", marketTab: tab });
        return;
      }
      const tier = ev.target.closest("[data-tier]")?.dataset.tier;
      if (tier) {
        junkState.tier = junkState.tier === tier ? "all" : tier;
        junkState.page = 1;
        render(activeTab);
        return;
      }
      if (ev.target.closest("[data-mkt-jorder]")) {
        junkState.order = junkState.order === "desc" ? "asc" : "desc";
        render(activeTab);
        return;
      }
      const pg = ev.target.closest("[data-mkt-page]");
      if (pg && !pg.disabled) {
        junkState.page = Math.max(1, Number(pg.dataset.mktPage));
        render(activeTab);
        return;
      }
      if (ev.target.closest("[data-rate-auto]")) {
        baroState.auto = true;
        render(activeTab);
        return;
      }
      const key = ev.target.closest("[data-mkt-key]")?.dataset.mktKey;
      if (key && rowIndex.has(key))
        onSelectMarket(rowIndex.get(key));
    }
    function handleInput(ev) {
      if (ev.target.matches("[data-mkt-jsearch]")) {
        junkState.search = ev.target.value;
        junkState.page = 1;
        const p = ev.target.selectionStart;
        render(activeTab);
        const n = el.querySelector("[data-mkt-jsearch]");
        if (n) {
          n.focus();
          n.setSelectionRange(p, p);
        }
      } else if (ev.target.matches("[data-mkt-bsearch]")) {
        baroState.search = ev.target.value;
        const p = ev.target.selectionStart;
        render(activeTab);
        const n = el.querySelector("[data-mkt-bsearch]");
        if (n) {
          n.focus();
          n.setSelectionRange(p, p);
        }
      } else if (ev.target.matches("[data-rate-slider], [data-rate-input]")) {
        const v = Number(ev.target.value);
        if (Number.isFinite(v) && v > 0) {
          baroState.auto = false;
          baroState.customRate = v;
          const isSlider = ev.target.matches("[data-rate-slider]");
          render(activeTab);
          const focusEl = el.querySelector(isSlider ? "[data-rate-slider]" : "[data-rate-input]");
          if (focusEl && !isSlider)
            focusEl.focus();
        }
      }
    }
    function handleChange(ev) {
      if (ev.target.matches("[data-mkt-jsort]")) {
        junkState.sort = ev.target.value;
        junkState.page = 1;
        render(activeTab);
      }
      if (ev.target.matches("[data-mkt-bconc]")) {
        baroState.conclusion = ev.target.value;
        render(activeTab);
      }
    }
    return { render, handleClick, handleInput, handleChange };
  }

  // prototypes/02-wiki-encyclopedia/views/guidesWikiView.js
  var SUB_LABELS = { builds: "战甲配卡表", roadmap: "萌新 5 阶段路线", models3d: "3D 器物三视图档案" };
  function createGuidesWikiView({
    el,
    news,
    mastery,
    assets,
    utils,
    onSelectItem,
    onSelectModel3d,
    onNavigate
  }) {
    const { escapeHtml, formatNumber } = utils;
    let activeTab = "builds";
    let tipCategory = "all";
    const modelModes = {};
    function findFrameItem(frameName) {
      const low = String(frameName || "").toLowerCase();
      return mastery.items.find((i) => i.group === "warframe" && (i.name.toLowerCase() === low || String(i.en || "").toLowerCase() === low)) || null;
    }
    function renderBuilds() {
      const builds = news.getPopularBuilds();
      return `<section class="wiki-card">
      <div class="wiki-card-head"><h2 class="wiki-card-title">热门战甲流派与核心配卡</h2><span class="badge badge-amber">${builds.length} 套精选</span></div>
      <div class="table-wrap"><table class="wiki-table">
        <thead><tr><th>战甲</th><th>定位</th><th>核心 MOD 组合</th><th>推荐赋能</th><th>玩法要点</th></tr></thead>
        <tbody>
          ${builds.map((b) => {
        const item = findFrameItem(b.frame);
        const thumb = item ? assets.resolveItemIcon(item) : assets.resolveIcon("solrelay-mark");
        return `<tr class="${item ? "clickable" : ""}"${item ? ` data-guide-item="${escapeHtml(item.id)}"` : ""}>
              <td><div class="item-cell">
                <img class="item-thumb" data-guide-img="${escapeHtml(item?.id || b.id)}" src="${escapeHtml(thumb)}" alt="">
                <div><div class="item-name-zh">${escapeHtml(b.frame)}</div><div class="item-name-en">${item ? "点击查看战甲档案" : "配卡参考"}</div></div>
              </div></td>
              <td><span class="badge badge-amber">${escapeHtml(b.role)}</span></td>
              <td><div style="display:flex;gap:4px;flex-wrap:wrap">${b.mods.map((m) => `<span class="badge badge-neutral">${escapeHtml(m)}</span>`).join("")}</div></td>
              <td><div style="display:flex;gap:4px;flex-wrap:wrap">${b.arcanes.map((a) => `<span class="badge badge-done">${escapeHtml(a)}</span>`).join("")}</div></td>
              <td style="font-size:12.5px;color:var(--ink-muted);max-width:260px">${escapeHtml(b.playstyle)}</td>
            </tr>`;
      }).join("")}
        </tbody>
      </table></div>
    </section>`;
    }
    function renderRoadmap() {
      const stages = news.getBeginnerRoadmap();
      const tips = news.getQuickTips(tipCategory);
      const cats = ["all", "紫卡", "遗物", "交易"];
      return `
      <section class="wiki-card">
        <div class="wiki-card-head"><h2 class="wiki-card-title">萌新 5 阶段开图与养成路线</h2><span class="badge badge-done">主线循序</span></div>
        <div class="table-wrap"><table class="wiki-table">
          <thead><tr><th>阶段</th><th>核心目标</th><th>关键行动清单</th></tr></thead>
          <tbody>
            ${stages.map((s) => `<tr>
              <td><span class="badge badge-amber">${escapeHtml(s.stage)}</span></td>
              <td><strong>${escapeHtml(s.goal)}</strong></td>
              <td><div style="display:flex;gap:5px;flex-wrap:wrap">${s.tasks.map((t) => `<span class="badge badge-neutral">• ${escapeHtml(t)}</span>`).join("")}</div></td>
            </tr>`).join("")}
          </tbody>
        </table></div>
      </section>
      <section class="wiki-card">
        <div class="wiki-card-head">
          <h2 class="wiki-card-title">百科实用贴士</h2>
          <div class="segmented">${cats.map((c) => `<button type="button" class="${tipCategory === c ? "active" : ""}" data-tip-cat="${c}">${c === "all" ? "全部" : c}</button>`).join("")}</div>
        </div>
        <div class="wiki-card-body">
          <div class="weekly-list">
            ${tips.map((t) => `<div style="padding:9px 11px;border:1px solid var(--border);border-radius:6px;background:var(--bg-subtle)">
              <span class="badge badge-amber" style="margin-right:6px">${escapeHtml(t.category)}</span>
              <strong style="font-size:13px">${escapeHtml(t.title)}</strong>
              <p class="insp-desc" style="margin-top:4px">${escapeHtml(t.detail)}</p>
            </div>`).join("")}
          </div>
        </div>
      </section>`;
    }
    function renderModels3d() {
      const models = assets.get3dCatalog();
      if (!models.length)
        return '<div class="wiki-card"><div class="loading-state">暂未读取到 3D 器物档案目录</div></div>';
      return `<div class="models-grid">
      ${models.map((m) => {
        const mode = modelModes[m.id] || "preview";
        const src = mode === "blueprint" ? m.blueprintUrl : m.previewUrl;
        const st = m.stats || {};
        return `<article class="wiki-card" style="margin-bottom:0">
          <div class="wiki-card-head">
            <h2 class="wiki-card-title">${escapeHtml(m.nameZh)}</h2>
            <span class="badge badge-amber">${escapeHtml(m.category)}</span>
          </div>
          <div class="wiki-card-body">
            <div class="model-stage" style="margin-bottom:10px;cursor:pointer" data-open-model="${escapeHtml(m.id)}">
              <img src="${escapeHtml(src)}" alt="${escapeHtml(m.nameZh)}">
            </div>
            <div class="segmented" style="width:100%;display:grid;grid-template-columns:1fr 1fr;margin-bottom:10px">
              <button type="button" class="${mode === "preview" ? "active" : ""}" data-m3d-id="${escapeHtml(m.id)}" data-m3d-mode="preview">渲染预览 PNG</button>
              <button type="button" class="${mode === "blueprint" ? "active" : ""}" data-m3d-id="${escapeHtml(m.id)}" data-m3d-mode="blueprint">工程三视图 SVG</button>
            </div>
            <p class="insp-desc" style="margin-bottom:10px">${escapeHtml(m.desc || "")}</p>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
              <span class="badge badge-neutral mono">${formatNumber(st.triangles)} tris · ${st.parts || 0} 部件</span>
              <button type="button" class="btn btn-soft" data-open-model="${escapeHtml(m.id)}">右侧详览</button>
            </div>
          </div>
        </article>`;
      }).join("")}
    </div>`;
    }
    function render(tab = "builds") {
      activeTab = tab;
      const title = SUB_LABELS[activeTab] || "百科专题";
      el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑">
        <button type="button" data-gbc='{"section":"overview"}'>日冕秘典</button><span>/</span>
        <span>配卡、贴士与 3D 档案</span><span>/</span><strong>${escapeHtml(title)}</strong>
      </nav>
      <div class="page-head">
        <div><h1>${escapeHtml(title)}</h1><p class="page-head-sub">结构化战甲配卡、萌新开图阶段路线、实用贴士与奥罗金 3D 工程三视图档案</p></div>
      </div>
      <div class="subtabs">
        ${Object.entries(SUB_LABELS).map(([k, lbl]) => `<button type="button" class="subtab-btn${activeTab === k ? " active" : ""}" data-gtab="${k}">${lbl}</button>`).join("")}
      </div>
      ${activeTab === "roadmap" ? renderRoadmap() : activeTab === "models3d" ? renderModels3d() : renderBuilds()}`;
      el.querySelectorAll("img[data-guide-img]").forEach((img) => {
        const it = mastery.byId.get(img.dataset.guideImg);
        assets.attachFallback(img, it || "Warframe");
      });
    }
    function handleClick(ev) {
      const bc = ev.target.closest("[data-gbc]")?.dataset.gbc;
      if (bc) {
        try {
          onNavigate(JSON.parse(bc));
        } catch {}
        return;
      }
      const tab = ev.target.closest("[data-gtab]")?.dataset.gtab;
      if (tab) {
        onNavigate({ section: "guides", guidesTab: tab });
        return;
      }
      const tc = ev.target.closest("[data-tip-cat]")?.dataset.tipCat;
      if (tc) {
        tipCategory = tc;
        render(activeTab);
        return;
      }
      const modeBtn = ev.target.closest("[data-m3d-mode]");
      if (modeBtn) {
        modelModes[modeBtn.dataset.m3dId] = modeBtn.dataset.m3dMode;
        render(activeTab);
        return;
      }
      const open3d = ev.target.closest("[data-open-model]")?.dataset.openModel;
      if (open3d) {
        const model = assets.get3dCatalog().find((m) => m.id === open3d);
        if (model)
          onSelectModel3d(model);
        return;
      }
      const itemId = ev.target.closest("[data-guide-item]")?.dataset.guideItem;
      if (itemId)
        onSelectItem(itemId);
    }
    return { render, handleClick };
  }

  // prototypes/02-wiki-encyclopedia/views/inspectorRailView.js
  var CYCLE_ICONS = { cetus: "cetus-sun", vallis: "vallis-thermia", cambion: "deimos-wyrm", duviri: "duviri-spiral" };
  var STATE_LABELS2 = ["未做", "已造", "精通"];
  function createInspectorRailView({
    el,
    mastery,
    quests,
    weekly,
    worldState,
    assets,
    utils,
    onClear,
    onSelectItem,
    onSelectQuest,
    onToggleWeekly,
    onSetItemState,
    onCompleteQuest,
    onUncompleteQuest
  }) {
    const { escapeHtml, safeUrl, formatCountdown, formatNumber } = utils;
    let modelMode = "preview";
    let currentSelected = null;
    const headHtml = (title) => `<div class="insp-head"><h2 class="insp-title">${title}</h2><button type="button" class="btn" data-act="clear">返回速览</button></div>`;
    const wikiLinks = (wikiZh, wiki) => {
      const zh = safeUrl(wikiZh);
      const en = safeUrl(wiki);
      if (!zh && !en)
        return "";
      return `<div class="insp-section-label">百科外链</div><div style="display:flex;gap:6px;flex-wrap:wrap">
      ${zh ? `<a class="btn btn-soft" href="${escapeHtml(zh)}" target="_blank" rel="noopener noreferrer">灰机中文 Wiki ↗</a>` : ""}
      ${en ? `<a class="btn" href="${escapeHtml(en)}" target="_blank" rel="noopener noreferrer">官方英文 Wiki ↗</a>` : ""}
    </div>`;
    };
    function renderDefault() {
      const cycles = worldState.getCycles();
      const nextQ = quests.nextMainQuest();
      const wk = weekly.getSnapshot();
      const cycleRows = Object.values(cycles).map((c) => `
      <div class="rail-cycle-row">
        <span style="display:flex;align-items:center;gap:7px">
          <img class="cycle-icon" src="${escapeHtml(assets.resolveIcon(CYCLE_ICONS[c.key] || "cetus-sun"))}" alt="">
          <strong>${escapeHtml(c.name.split(" / ")[0])}</strong>
        </span>
        <span style="display:flex;align-items:center;gap:6px">
          <span class="badge badge-amber" data-cycle-label="${escapeHtml(c.key)}">${escapeHtml(c.label)}</span>
          <span class="mono" data-cycle-cd="${escapeHtml(c.key)}">${escapeHtml(formatCountdown(c.remainingSeconds))}</span>
        </span>
      </div>`).join("");
      const nextHtml = nextQ ? `
      <div style="font-weight:700;margin-bottom:4px">${escapeHtml(nextQ.name)}</div>
      <p class="insp-desc" style="margin-bottom:8px">${escapeHtml(nextQ.desc || "")}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="btn btn-soft" data-inspect-quest="${escapeHtml(nextQ.id)}">查看任务档案</button>
        <button type="button" class="btn btn-primary" data-complete-quest="${escapeHtml(nextQ.id)}">标记已完成</button>
      </div>` : '<p class="insp-desc">全部主线剧情已完成，可前往军械库与终局周常冲刺。</p>';
      el.innerHTML = `
      <section class="insp-card"><div class="insp-head"><h2 class="insp-title">四界实时周期</h2><span class="badge badge-neutral">实时</span></div>${cycleRows}</section>
      <section class="insp-card"><div class="insp-head"><h2 class="insp-title">下一主线推荐</h2><span class="badge badge-amber">主线</span></div>${nextHtml}</section>
      <section class="insp-card">
        <div class="insp-head"><h2 class="insp-title">本周必做速勾</h2><span class="badge badge-done mono">${wk.completed}/${wk.total}</span></div>
        <div class="weekly-list">${wk.tasks.map((t) => `<label class="weekly-row${t.done ? " is-done" : ""}">
          <input type="checkbox" data-weekly-id="${escapeHtml(t.id)}"${t.done ? " checked" : ""}>
          <span class="weekly-row-title">${escapeHtml(t.title)}</span>
        </label>`).join("")}</div>
      </section>`;
    }
    function renderDepNodes(node, depth = 0) {
      return (node?.children || []).map((child) => {
        const c = child.item;
        if (!c)
          return "";
        const st = mastery.getState(c.id);
        return `<li><button type="button" class="dep-btn" style="padding-left:${8 + depth * 12}px" data-inspect-item="${escapeHtml(c.id)}">
        <span>${depth > 0 ? "↳ " : ""}${escapeHtml(c.name)} ×${child.count || 1}</span>
        <span class="badge ${st === 2 ? "badge-done" : st === 1 ? "badge-amber" : "badge-neutral"}">${STATE_LABELS2[st]}</span>
      </button></li>${renderDepNodes(child, depth + 1)}`;
      }).join("");
    }
    function renderItem(item) {
      const state = mastery.getState(item.id);
      const tree = mastery.getDependencyTree(item.id);
      const usedFor = mastery.getUsedFor(item.id);
      const relics = Array.isArray(item.relics) ? item.relics.slice(0, 12) : [];
      el.innerHTML = `<section class="insp-card">
      ${headHtml("装备百科档案")}
      <div class="insp-hero">
        <img data-role="hero-img" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="${escapeHtml(item.name)}">
        <strong style="font-size:16px">${escapeHtml(item.name)}</strong>
        <span style="font-size:12px;color:var(--ink-faint)">${escapeHtml(item.en || "")}</span>
        <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:center;margin-top:8px">
          <span class="badge badge-neutral">MR ${item.mr || 0}</span>
          <span class="badge badge-amber">${formatNumber(item.points || 0)} 精通点</span>
          ${item.prime ? '<span class="badge badge-amber">Prime</span>' : ""}
          ${item.vaulted ? '<span class="badge badge-warn">已入库</span>' : ""}
        </div>
      </div>
      <div class="segmented" style="width:100%;display:grid;grid-template-columns:repeat(3,1fr);margin-bottom:10px">
        ${STATE_LABELS2.map((lbl, idx) => `<button type="button" class="${state === idx ? "active" : ""}" data-set-state="${escapeHtml(item.id)}" data-state="${idx}">${lbl}</button>`).join("")}
      </div>
      ${item.desc ? `<div class="insp-section-label">简介</div><p class="insp-desc">${escapeHtml(item.desc)}</p>` : ""}
      <div class="insp-section-label">获取与铸造</div>
      <dl class="insp-kv">
        <dt>分类</dt><dd>${escapeHtml(item.type || item.group)}</dd>
        ${item.src?.length ? `<dt>来源</dt><dd>${escapeHtml(item.src.join(" / "))}</dd>` : ""}
        ${item.bp ? `<dt>蓝图星币</dt><dd class="mono">${formatNumber(item.bp)}</dd>` : ""}
        ${item.build ? `<dt>铸造费</dt><dd class="mono">${formatNumber(item.build)}</dd>` : ""}
        ${item.market ? `<dt>商城白金</dt><dd class="mono">${formatNumber(item.market)}p</dd>` : ""}
      </dl>
      ${item.acq ? `<p class="insp-desc" style="margin-top:8px">${escapeHtml(item.acq)}</p>` : ""}
      ${relics.length ? `<div class="insp-section-label">关联遗物</div><div style="display:flex;flex-wrap:wrap;gap:4px">${relics.map((r) => `<span class="badge ${r[2] ? "badge-neutral" : "badge-amber"} mono">${escapeHtml(r[0])} ${escapeHtml(r[1])}</span>`).join("")}</div>` : ""}
      ${tree?.children?.length ? `<div class="insp-section-label">制作前置依赖</div><ul class="dep-list">${renderDepNodes(tree)}</ul>` : ""}
      ${usedFor.length ? `<div class="insp-section-label">用于制作（反查）</div><ul class="dep-list">${usedFor.map((u) => `<li><button type="button" class="dep-btn" data-inspect-item="${escapeHtml(u.item.id)}"><span>${escapeHtml(u.item.name)} ×${u.count}</span><span class="badge ${u.state === 2 ? "badge-done" : "badge-neutral"}">${STATE_LABELS2[u.state]}</span></button></li>`).join("")}</ul>` : ""}
      ${wikiLinks(item.wikiZh, item.wiki)}
    </section>`;
      assets.attachFallback(el.querySelector('[data-role="hero-img"]'), item);
    }
    function renderQuest(quest) {
      const status = quests.getStatus(quest.id);
      const done = status === "done";
      const prereqs = (quest.prereqs || []).map((id) => quests.byId.get(id)).filter(Boolean);
      const rewardItems = (quest.rewardIds || []).map((id) => mastery.byId.get(id)).filter(Boolean);
      el.innerHTML = `<section class="insp-card">
      ${headHtml("任务档案")}
      <strong style="font-size:16px;display:block">${escapeHtml(quest.name)}</strong>
      <div style="font-size:12px;color:var(--ink-faint);margin-bottom:8px">${escapeHtml(quest.en || "")}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        <span class="badge ${done ? "badge-done" : status === "ready" ? "badge-amber" : "badge-neutral"}">${done ? "已完成" : status === "ready" ? "可接取" : "前置未满"}</span>
        <span class="badge badge-neutral">MR ${quest.mr || 0}</span>
      </div>
      <button type="button" class="btn ${done ? "" : "btn-primary"}" style="width:100%;margin-bottom:10px"
        data-${done ? "uncomplete" : "complete"}-quest="${escapeHtml(quest.id)}">${done ? "撤销完成状态" : "一键勾选完成（含前置）"}</button>
      <p class="insp-desc">${escapeHtml(quest.desc || "")}</p>
      ${quest.start ? `<div class="insp-section-label">触发方式</div><p class="insp-desc">${escapeHtml(quest.start)}</p>` : ""}
      ${prereqs.length ? `<div class="insp-section-label">前置任务</div><ul class="dep-list">${prereqs.map((p) => `<li><button type="button" class="dep-btn" data-inspect-quest="${escapeHtml(p.id)}"><span>${escapeHtml(p.name)}</span><span class="badge ${quests.isDone(p.id) ? "badge-done" : "badge-warn"}">${quests.isDone(p.id) ? "已完成" : "未完成"}</span></button></li>`).join("")}</ul>` : ""}
      ${quest.rewards?.length ? `<div class="insp-section-label">任务奖励</div><ul class="dep-list">${quest.rewards.map((r) => `<li class="insp-desc">• ${escapeHtml(r)}</li>`).join("")}</ul>` : ""}
      ${rewardItems.length ? `<div class="insp-section-label">关联图鉴装备</div><ul class="dep-list">${rewardItems.map((it) => `<li><button type="button" class="dep-btn" data-inspect-item="${escapeHtml(it.id)}"><span>${escapeHtml(it.name)}</span><span class="badge badge-amber">查看</span></button></li>`).join("")}</ul>` : ""}
      ${wikiLinks(quest.wikiZh, quest.wiki)}
    </section>`;
    }
    function renderModel3d(model) {
      const imgSrc = modelMode === "blueprint" ? model.blueprintUrl : model.previewUrl;
      const glbUrl = safeUrl(model.glbUrl);
      const st = model.stats || {};
      el.innerHTML = `<section class="insp-card">
      ${headHtml("3D 器物档案")}
      <div class="segmented" style="width:100%;display:grid;grid-template-columns:1fr 1fr;margin-bottom:8px">
        <button type="button" class="${modelMode === "preview" ? "active" : ""}" data-model-mode="preview">渲染图 PNG</button>
        <button type="button" class="${modelMode === "blueprint" ? "active" : ""}" data-model-mode="blueprint">三视图 SVG</button>
      </div>
      <div class="model-stage" style="height:210px;margin-bottom:10px"><img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(model.nameZh)}"></div>
      <strong style="font-size:15px;display:block">${escapeHtml(model.nameZh)}</strong>
      <div style="font-size:12px;color:var(--ink-faint);margin-bottom:8px">${escapeHtml(model.nameEn)} · ${escapeHtml(model.category)}</div>
      <p class="insp-desc">${escapeHtml(model.desc || "")}</p>
      <div class="insp-section-label">网格几何参数</div>
      <dl class="insp-kv">
        <dt>顶点 / 面</dt><dd class="mono">${formatNumber(st.vertices)} / ${formatNumber(st.faces)} (${formatNumber(st.triangles)} tris)</dd>
        <dt>子构件 / 闭水</dt><dd>${formatNumber(st.parts)} 组 · ${st.watertight ? "Watertight" : "开放"}</dd>
      </dl>
      ${glbUrl ? `<div style="margin-top:12px"><a class="btn btn-soft" style="width:100%" href="${escapeHtml(glbUrl)}" download>下载 .GLB 模型文件</a></div>` : ""}
    </section>`;
    }
    function renderMarket(kind, row) {
      const parent = mastery.items.find((i) => row.rootZh && i.name === row.rootZh || row.en && i.en?.toLowerCase() === String(row.en).toLowerCase());
      el.innerHTML = `<section class="insp-card">
      ${headHtml(kind === "baro" ? "巴罗商品档案" : "Prime 部件行情")}
      <div class="insp-hero">
        <img data-role="mkt-img" src="${escapeHtml(assets.resolveMarketIcon(row))}" alt="${escapeHtml(row.zh || row.en || "")}">
        <strong style="font-size:15px">${escapeHtml(row.zh || row.en || row.item)}</strong>
        <span style="font-size:12px;color:var(--ink-faint)">${escapeHtml(row.en || "")}</span>
      </div>
      <dl class="insp-kv">
        <dt>杜卡德</dt><dd class="mono">${formatNumber(row.ducats)}</dd>
        ${kind === "junk" ? `<dt>48h 均价</dt><dd class="mono">${row.wa ?? "—"}p</dd><dt>中位价</dt><dd class="mono">${row.median ?? "—"}p</dd><dt>成交量</dt><dd class="mono">${formatNumber(row.volume)}</dd><dt>杜卡德/白金</dt><dd class="mono">${row.dpp ?? "—"}</dd>` : `<dt>星币费用</dt><dd class="mono">${formatNumber(row.credits)}</dd><dt>WFM 最低卖价</dt><dd class="mono">${row.market?.lowestSell ?? "不可交易"}</dd><dt>备注</dt><dd>${escapeHtml(row.marketNote || "可交易")}</dd>`}
      </dl>
      ${parent ? `<button type="button" class="btn btn-soft" style="width:100%;margin-top:12px" data-inspect-item="${escapeHtml(parent.id)}">查看关联装备：${escapeHtml(parent.name)}</button>` : ""}
    </section>`;
      assets.attachFallback(el.querySelector('[data-role="mkt-img"]'), row.zh || row.en || "Market");
    }
    function render(selected) {
      currentSelected = selected || null;
      if (!currentSelected)
        renderDefault();
      else if (currentSelected.kind === "item")
        renderItem(currentSelected.data);
      else if (currentSelected.kind === "quest")
        renderQuest(currentSelected.data);
      else if (currentSelected.kind === "model3d")
        renderModel3d(currentSelected.data);
      else
        renderMarket(currentSelected.kind, currentSelected.data);
    }
    function updateCycles() {
      if (currentSelected)
        return;
      for (const c of Object.values(worldState.getCycles())) {
        const cd = el.querySelector(`[data-cycle-cd="${c.key}"]`);
        const lb = el.querySelector(`[data-cycle-label="${c.key}"]`);
        if (cd)
          cd.textContent = formatCountdown(c.remainingSeconds);
        if (lb)
          lb.textContent = c.label;
      }
    }
    el.addEventListener("click", (ev) => {
      if (ev.target.closest('[data-act="clear"]'))
        return onClear?.();
      const m3d = ev.target.closest("[data-model-mode]")?.dataset.modelMode;
      if (m3d && currentSelected?.kind === "model3d") {
        modelMode = m3d;
        return renderModel3d(currentSelected.data);
      }
      const itemId = ev.target.closest("[data-inspect-item]")?.dataset.inspectItem;
      if (itemId)
        return onSelectItem?.(itemId);
      const qId = ev.target.closest("[data-inspect-quest]")?.dataset.inspectQuest;
      if (qId)
        return onSelectQuest?.(qId);
      const setBtn = ev.target.closest("[data-set-state]");
      if (setBtn)
        return onSetItemState?.(setBtn.dataset.setState, Number(setBtn.dataset.state));
      const compQ = ev.target.closest("[data-complete-quest]")?.dataset.completeQuest;
      if (compQ)
        return onCompleteQuest?.(compQ);
      const uncompQ = ev.target.closest("[data-uncomplete-quest]")?.dataset.uncompleteQuest;
      if (uncompQ)
        return onUncompleteQuest?.(uncompQ);
    });
    el.addEventListener("change", (ev) => {
      const wkId = ev.target.closest("[data-weekly-id]")?.dataset.weeklyId;
      if (wkId)
        onToggleWeekly?.(wkId);
    });
    return { render, updateCycles };
  }

  // prototypes/02-wiki-encyclopedia/main.js
  var STATE_NAMES = ["未做", "已造", "精通"];
  async function bootstrap() {
    const mainEl = document.getElementById("workspaceMain");
    const topEl = document.getElementById("topBar");
    const treeEl = document.getElementById("treeSidebar");
    const inspEl = document.getElementById("inspectorRail");
    const backdropEl = document.getElementById("drawerBackdrop");
    const toastEl = document.getElementById("toastStack");
    let app;
    try {
      app = await createAppContainer({ basePath: "../../" });
    } catch (err) {
      const card = document.createElement("div");
      card.className = "wiki-card";
      const msg = document.createElement("div");
      msg.className = "loading-state";
      msg.textContent = `数据核心初始化失败：${String(err?.message || err)}`;
      card.appendChild(msg);
      mainEl.replaceChildren(card);
      return;
    }
    const { mastery, market, quests, weekly, worldState, news, bounties, assets, utils, initialSnapshot } = app;
    const state = {
      section: "overview",
      arsenalGroup: "all",
      questCat: "all",
      marketTab: "junk",
      guidesTab: "builds",
      selected: null,
      worldSnapshot: initialSnapshot.worldState
    };
    function showToast(message, kind = "info") {
      const node = document.createElement("div");
      node.className = `toast${kind === "ok" ? " is-ok" : kind === "err" ? " is-err" : ""}`;
      node.textContent = message;
      toastEl.appendChild(node);
      setTimeout(() => node.remove(), 3200);
    }
    function closeDrawers() {
      treeEl.classList.remove("is-open");
      inspEl.classList.remove("is-open");
      backdropEl.hidden = true;
    }
    function openInspectorOnCompact() {
      if (window.innerWidth <= 1240) {
        treeEl.classList.remove("is-open");
        inspEl.classList.add("is-open");
        backdropEl.hidden = false;
      }
    }
    const views = {};
    function renderAll() {
      views.top.render();
      views.tree.render(state);
      if (state.section === "overview")
        views.overview.render(state.worldSnapshot);
      else if (state.section === "bounties")
        views.bounties.render(mainEl, { onRefresh: () => app.refreshAll({ force: true }) });
      else if (state.section === "arsenal")
        views.catalog.render(state.arsenalGroup, state.selected);
      else if (state.section === "quests")
        views.quests.render(state.questCat, state.selected);
      else if (state.section === "market")
        views.market.render(state.marketTab);
      else if (state.section === "guides")
        views.guides.render(state.guidesTab);
      views.inspector.render(state.selected);
    }
    function navigate(patch) {
      Object.assign(state, patch);
      closeDrawers();
      renderAll();
      mainEl.scrollIntoView({ behavior: "auto", block: "start" });
    }
    function selectItemById(id) {
      const item = mastery.byId.get(id);
      if (!item)
        return;
      state.selected = { kind: "item", data: item };
      renderAll();
      openInspectorOnCompact();
    }
    function selectQuestById(id) {
      const quest = quests.byId.get(id);
      if (!quest)
        return;
      state.selected = { kind: "quest", data: quest };
      renderAll();
      openInspectorOnCompact();
    }
    views.top = createTopSearchView({
      el: topEl,
      mastery,
      quests,
      market,
      assets,
      utils,
      onToast: showToast,
      onToggleSidebar: () => {
        const opening = !treeEl.classList.contains("is-open");
        closeDrawers();
        if (opening) {
          treeEl.classList.add("is-open");
          backdropEl.hidden = false;
        }
      },
      onToggleInspector: () => {
        const opening = !inspEl.classList.contains("is-open");
        closeDrawers();
        if (opening) {
          inspEl.classList.add("is-open");
          backdropEl.hidden = false;
        }
      },
      onImportResult: (res) => {
        if (res.ok) {
          showToast(`导入成功：载入 ${res.imported} 条进度${res.skipped ? `（跳过 ${res.skipped} 项无效记录）` : ""}`, "ok");
          renderAll();
        } else {
          showToast(`导入失败：${res.error || "JSON 格式不正确"}`, "err");
        }
      },
      onSelectHit: (hit) => {
        if (hit.kind === "item") {
          state.section = "arsenal";
          state.arsenalGroup = hit.data.group || "all";
          state.selected = { kind: "item", data: hit.data };
        } else if (hit.kind === "quest") {
          state.section = "quests";
          state.questCat = hit.data.cat || "all";
          state.selected = { kind: "quest", data: hit.data };
        } else if (hit.kind === "junk" || hit.kind === "baro") {
          state.section = "market";
          state.marketTab = hit.kind;
          state.selected = { kind: hit.kind, data: hit.data };
        } else if (hit.kind === "model3d") {
          state.section = "guides";
          state.guidesTab = "models3d";
          state.selected = { kind: "model3d", data: hit.data };
        }
        renderAll();
        openInspectorOnCompact();
      }
    });
    views.tree = createTreeSidebarView({
      el: treeEl,
      mastery,
      quests,
      market,
      bounties,
      assets,
      utils,
      onNavigate: navigate
    });
    views.bounties = createBountyBoardComponent({
      bounties,
      assets,
      utils,
      onNotify: (msg) => {
        showToast(msg, "ok");
        views.tree.render(state);
      }
    });
    views.overview = createOverviewWikiView({
      el: mainEl,
      mastery,
      quests,
      weekly,
      worldState,
      news,
      market,
      assets,
      utils,
      onNavigate: navigate,
      onToggleWeekly: (id) => {
        weekly.toggle(id);
        renderAll();
      }
    });
    views.catalog = createCatalogTableView({
      el: mainEl,
      mastery,
      assets,
      utils,
      onNavigate: navigate,
      onSelectItem: selectItemById,
      onCycleState: (id) => {
        const next = mastery.cycleState(id);
        const item = mastery.byId.get(id);
        if (item && next >= 0)
          showToast(`${item.name} → ${STATE_NAMES[next]}`, next === 2 ? "ok" : "info");
        renderAll();
      }
    });
    views.quests = createQuestWikiView({
      el: mainEl,
      quests,
      utils,
      onNavigate: navigate,
      onSelectQuest: selectQuestById,
      onToggleQuest: (id) => {
        if (quests.isDone(id)) {
          const res = quests.uncomplete(id);
          showToast(`已撤销 ${res.removed.length} 项任务完成状态`);
        } else {
          const res = quests.complete(id, { withPrerequisites: true });
          showToast(`已标记完成 ${res.completed.length} 项任务（含前置）`, "ok");
        }
        renderAll();
      }
    });
    views.market = createMarketWikiView({
      el: mainEl,
      market,
      assets,
      utils,
      onNavigate: navigate,
      onSelectMarket: (entry) => {
        state.selected = entry;
        renderAll();
        openInspectorOnCompact();
      }
    });
    views.guides = createGuidesWikiView({
      el: mainEl,
      news,
      mastery,
      assets,
      utils,
      onNavigate: navigate,
      onSelectItem: selectItemById,
      onSelectModel3d: (model) => {
        state.selected = { kind: "model3d", data: model };
        renderAll();
        openInspectorOnCompact();
      }
    });
    views.inspector = createInspectorRailView({
      el: inspEl,
      mastery,
      quests,
      weekly,
      worldState,
      assets,
      utils,
      onClear: () => {
        state.selected = null;
        renderAll();
      },
      onSelectItem: selectItemById,
      onSelectQuest: selectQuestById,
      onToggleWeekly: (id) => {
        weekly.toggle(id);
        renderAll();
      },
      onSetItemState: (id, st) => {
        mastery.setState(id, st);
        renderAll();
      },
      onCompleteQuest: (id) => {
        const res = quests.complete(id, { withPrerequisites: true });
        showToast(`已标记完成 ${res.completed.length} 项任务`, "ok");
        renderAll();
      },
      onUncompleteQuest: (id) => {
        quests.uncomplete(id);
        renderAll();
      }
    });
    const activeWorkspace = () => ({
      overview: views.overview,
      arsenal: views.catalog,
      quests: views.quests,
      market: views.market,
      guides: views.guides
    })[state.section];
    mainEl.addEventListener("click", (ev) => activeWorkspace()?.handleClick?.(ev));
    mainEl.addEventListener("input", (ev) => activeWorkspace()?.handleInput?.(ev));
    mainEl.addEventListener("change", (ev) => activeWorkspace()?.handleChange?.(ev));
    backdropEl.addEventListener("click", closeDrawers);
    window.addEventListener("solrelay:data-updated", (e) => {
      if (e?.detail?.worldState)
        state.worldSnapshot = e.detail.worldState;
      renderAll();
    });
    renderAll();
    setInterval(() => {
      views.inspector.updateCycles();
      if (state.section === "overview")
        views.overview.updateCycles();
      if (state.section === "bounties")
        views.bounties.tick(mainEl);
    }, 1000);
  }
  bootstrap();
})();
