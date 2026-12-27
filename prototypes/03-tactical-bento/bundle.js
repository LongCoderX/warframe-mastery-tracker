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

  // prototypes/03-tactical-bento/views/bentoDashboardView.js
  var REALMS = [
    { key: "cetus", icon: "cetus-sun", warm: new Set(["day"]) },
    { key: "vallis", icon: "vallis-thermia", warm: new Set(["warm"]) },
    { key: "cambion", icon: "deimos-wyrm", warm: new Set(["fass"]) },
    { key: "duviri", icon: "duviri-spiral", warm: new Set(["joy", "anger"]) }
  ];
  var MODEL_NAMES = { "void-relic": "虚空遗物", "orokin-forma": "塑形块", "solaris-emblem": "暖阳莲徽" };
  function createBentoDashboardView(deps) {
    const { mastery, market, worldState, quests, weekly, news, assets, utils, getSnapshot, onNavigate, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    const models3d = assets.get3dCatalog();
    const builds = news.getPopularBuilds();
    let selectedModelId = models3d[0]?.id || "void-relic";
    let blueprintMode = false;
    let buildIndex = 0;
    let lastCycleSig = "";
    const head = (kicker, title, badge, cls = "") => `<div class="card-head"><div><div class="card-kicker">${kicker}</div><h2 class="card-title">${title}</h2></div><span class="card-badge ${cls}">${badge}</span></div>`;
    const statBox = (label, val, cls = "") => `<div class="kpi-stat"><div class="kpi-stat-label">${label}</div><div class="kpi-stat-val mono ${cls}">${val}</div></div>`;
    const baroSec = (baro) => {
      const t = baro?.active ? baro.expiry : baro?.activation;
      const ms = t ? Date.parse(t) - Date.now() : NaN;
      return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
    };
    function kpiCard() {
      const s = mastery.getStats();
      const ratio = s.total ? s.mastered / s.total : 0;
      const circ = 2 * Math.PI * 52;
      const heroBg = utils.safeUrl(assets.resolveGenerated("hero-foundry-amber"));
      return `<section class="bento-card kpi-card col-4">
      <div class="kpi-bg" style="background-image:url('${esc(heroBg)}')"></div><div class="kpi-scrim"></div>
      <div class="kpi-content">
        ${head("MASTERY TELEMETRY", "段位与军械库总览", `${(ratio * 100).toFixed(1)}%`, "mono")}
        <div class="kpi-ring-row">
          <div class="ring-wrap">
            <svg class="ring-svg" viewBox="0 0 128 128" aria-hidden="true">
              <defs><linearGradient id="solRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></linearGradient></defs>
              <circle class="ring-track" cx="64" cy="64" r="52"/>
              <circle class="ring-fill" cx="64" cy="64" r="52" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${(circ * (1 - ratio)).toFixed(1)}"/>
            </svg>
            <div class="ring-center"><span class="ring-mr mono">${esc(s.mrLabel)}</span><span class="ring-pct mono">${s.mastered}/${s.total}</span></div>
          </div>
          <div class="kpi-metrics">
            ${statBox("已精通", utils.formatNumber(s.mastered), "is-copper")}
            ${statBox("已铸造", utils.formatNumber(s.built))}
            ${statBox("距下一段位", utils.formatNumber(s.nextMrRemaining))}
            ${statBox("待收集", utils.formatNumber(s.untouched))}
          </div>
        </div>
        <div class="kpi-footer">
          <span class="kpi-next-hint">累计精通 <strong class="mono">${utils.formatNumber(s.masteryPoints)}</strong> pts</span>
          <button type="button" class="btn-primary" data-nav="arsenal">进入军械库 →</button>
        </div>
      </div>
    </section>`;
    }
    function realmCard() {
      const cycles = worldState.getCycles();
      const ws = getSnapshot()?.worldState;
      lastCycleSig = REALMS.map((r) => cycles[r.key]?.state || "").join("|");
      const tiles = REALMS.map(({ key, icon, warm }) => {
        const c = cycles[key];
        return `<article class="realm-tile ${warm.has(c?.state) ? "is-warm" : "is-dusk"}">
        <div class="realm-top">
          <div class="realm-id"><img class="realm-icon" src="${esc(assets.resolveIcon(icon))}" alt="${esc(c?.name || key)}" width="26" height="26"/><span class="realm-name">${esc(c?.name || key)}</span></div>
          <span class="realm-state">${esc(c?.label || "—")}</span>
        </div>
        <div class="realm-timer mono" data-cycle-timer="${esc(key)}">${esc(utils.formatCountdown(c?.remainingSeconds))}</div>
        <div class="progress-track"><div class="progress-fill" data-cycle-bar="${esc(key)}" style="width:${Math.round((c?.progress || 0) * 100)}%"></div></div>
      </article>`;
      }).join("");
      const fis = ws?.fissures?.count || 0;
      return `<section class="bento-card col-5">
      ${head("SOL SYSTEM CLOCKS", "四界实时时钟矩阵", ws?.offline ? "确定性引擎" : "实时同步")}
      <div class="realm-grid">${tiles}</div>
      <div class="world-strip"><span>${esc(ws?.sortie?.boss ? `突击: ${ws.sortie.boss}` : "四界周期本地实时演算中")}</span><span class="mono">${fis ? `活跃裂缝 ${fis}` : "1s 实时跳动"}</span></div>
    </section>`;
    }
    function showcaseCard() {
      const active = models3d.find((m) => m.id === selectedModelId) || models3d[0];
      const st = active?.stats || {};
      const tabs = models3d.map((m) => `<button type="button" class="chip-tab ${m.id === active?.id ? "is-active" : ""}" data-model-id="${esc(m.id)}">${esc(MODEL_NAMES[m.id] || m.nameZh)}</button>`).join("");
      return `<section class="bento-card col-3">
      ${head("SCULTA 3D VAULT", esc(active?.nameZh || "3D 器物陈列"), st.watertight ? "水密 ✓" : "模型", "is-olive")}
      <div class="showcase-tabs">${tabs}</div>
      <div class="showcase-stage ${blueprintMode ? "is-blueprint" : ""}">
        <img src="${esc((blueprintMode ? active?.blueprintUrl : active?.previewUrl) || assets.resolveIcon("solrelay-mark"))}" alt="${esc(active?.nameZh || "3D模型")}"/>
        <button type="button" class="showcase-flip-btn" data-flip-3d>${blueprintMode ? "切回渲染" : "工程蓝图"}</button>
      </div>
      <div class="showcase-meta">
        <div class="mini-stat"><span>顶点</span><strong class="mono">${utils.formatNumber(st.vertices)}</strong></div>
        <div class="mini-stat"><span>面数</span><strong class="mono">${utils.formatNumber(st.faces)}</strong></div>
        <div class="mini-stat"><span>部件</span><strong class="mono">${utils.formatNumber(st.parts)}</strong></div>
      </div>
    </section>`;
    }
    function weeklyCard() {
      const snap = weekly.getSnapshot();
      const pct = snap.total ? Math.round(snap.completed / snap.total * 100) : 0;
      const rows = snap.tasks.map((t) => `<button type="button" class="weekly-item ${t.done ? "is-done" : ""}" data-weekly-id="${esc(t.id)}">
      <span class="weekly-check" aria-hidden="true">${t.done ? "✓" : ""}</span>
      <span><span class="weekly-title">${esc(t.title)}</span><span class="weekly-desc">${esc(t.description)}</span></span>
    </button>`).join("");
      return `<section class="bento-card col-5">
      ${head("TODAY ACTION · WEEKLY", "今日行动 · 本周必做打卡", `${snap.completed} / ${snap.total}`, "mono")}
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="weekly-list">${rows}</div>
    </section>`;
    }
    function marketCard() {
      const junk = market.getJunkSnapshot();
      const baro = market.getBaroSnapshot();
      const cmp = market.compareBaro(baro, { auto: true, junkSnapshot: junk });
      const rate = cmp.rate ?? market.suggestedRate(junk);
      const tiers = ["gold", "silver", "bronze"].map((k) => junk?.tiers?.find((t) => t.key === k)).filter(Boolean);
      const maxRef = Math.max(15, ...tiers.map((t) => Number(t.refPrice) || 0));
      const platIcon = esc(assets.resolveIcon("platinum-gem"));
      const ducatIcon = esc(assets.resolveIcon("ducat-coin"));
      const bars = tiers.map((t) => `<div class="tier-bar-row">
      <span>${esc(t.name)}</span>
      <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.round((Number(t.refPrice) || 0) / maxRef * 100))}%"></div></div>
      <span class="tier-bar-val mono"><img src="${platIcon}" alt="" width="12" height="12" style="vertical-align:-1px;margin-right:3px"/>${utils.formatNumber(t.refPrice, 2)}</span>
    </div>`).join("");
      const rem = baroSec(baro);
      return `<section class="bento-card col-4">
      ${head("VOID MARKET BAROMETER", "巴罗与金垃圾行情", baro?.active ? "营业中" : "休市", baro?.active ? "is-coral" : "")}
      <div class="baro-banner">
        <div class="baro-left">
          <img src="${esc(assets.resolveIcon("baro-prism"))}" alt="巴罗" width="30" height="30"/>
          <div><div class="baro-loc">${esc(baro?.location || "中继站待定")}</div><div class="baro-sub">${baro?.active ? "巴罗在岗 · 距离场" : "巴罗旅途中 · 距抵达"}</div></div>
        </div>
        <div class="mono" style="font-weight:700;font-size:15px" data-baro-timer>${rem != null ? esc(utils.formatCountdown(rem)) : "已更新"}</div>
      </div>
      <div class="tier-bars">${bars || '<p style="margin:0;color:var(--ink-muted)">暂无垃圾行情快照</p>'}</div>
      <div class="baro-kpi-row">
        ${statBox(`<img src="${ducatIcon}" alt="" width="12" height="12" style="vertical-align:-1px;margin-right:3px"/>参考汇率 (杜/P)`, rate ? utils.formatNumber(rate, 2) : "—", "is-copper")}
        ${statBox("币买更省件数", `${cmp.summary.coin} 件`)}
      </div>
      <div class="kpi-footer"><span class="kpi-next-hint">追踪 ${junk?.items?.length || 0} 件 Prime 部件</span><button type="button" class="btn-primary" data-nav="market">进入市场终端 →</button></div>
    </section>`;
    }
    function questBuildCard() {
      const nextQ = quests.nextMainQuest();
      const qs = quests.getStats();
      const build = builds[buildIndex % builds.length];
      const match = mastery.items.find((i) => i.name === build?.frame || i.en === build?.frame);
      return `<section class="bento-card col-3">
      ${head("NEXT OBJECTIVE", "主线推进 & 热门配卡", `${qs.done}/${qs.total}`, "mono")}
      <div class="quest-spot">
        <div class="card-kicker">下一可开启主线</div>
        ${nextQ ? `<div class="quest-spot-name">${esc(nextQ.name)}</div><div class="quest-spot-desc">${esc(nextQ.desc || nextQ.start || "")}</div>
             <div class="filter-row" style="margin-top:4px"><button type="button" class="btn-primary" data-complete-quest="${esc(nextQ.id)}">一键完成</button><button type="button" class="btn-ghost" data-nav="quests">任务星图</button></div>` : '<div class="quest-spot-name">全部主线已通关 ✓</div><button type="button" class="btn-ghost" data-nav="quests">查看支线任务</button>'}
      </div>
      ${build ? `<div class="build-spot">
        <div class="build-spot-head">
          <img class="build-thumb" src="${esc(assets.resolveItemIcon(match || {}))}" alt="${esc(build.frame)}" data-fallback-name="${esc(build.frame)}"/>
          <div style="min-width:0;flex:1"><div class="item-name">${esc(build.frame)}</div><div class="item-sub">${esc(build.role)}</div></div>
          <button type="button" class="btn-ghost" style="padding:4px 9px;font-size:11px" data-rotate-build>换一个</button>
        </div>
        <div class="tag-list">${build.mods.slice(0, 4).map((m) => `<span class="tag-pill">${esc(m)}</span>`).join("")}</div>
        <button type="button" class="btn-ghost" data-nav="guides">查看全部配卡与攻略 →</button>
      </div>` : ""}
    </section>`;
    }
    function render(rootEl) {
      rootEl.innerHTML = `<div class="bento-grid">${kpiCard()}${realmCard()}${showcaseCard()}${weeklyCard()}${marketCard()}${questBuildCard()}</div>`;
      rootEl.querySelectorAll("img[data-fallback-name]").forEach((img) => assets.attachFallback(img, img.dataset.fallbackName));
      rootEl.onclick = (event) => {
        const nav = event.target.closest("[data-nav]");
        if (nav)
          return onNavigate(nav.dataset.nav);
        const wBtn = event.target.closest("[data-weekly-id]");
        if (wBtn) {
          weekly.toggle(wBtn.dataset.weeklyId);
          return onStateChanged();
        }
        const mBtn = event.target.closest("[data-model-id]");
        if (mBtn) {
          selectedModelId = mBtn.dataset.modelId;
          return render(rootEl);
        }
        if (event.target.closest("[data-flip-3d]")) {
          blueprintMode = !blueprintMode;
          return render(rootEl);
        }
        const qBtn = event.target.closest("[data-complete-quest]");
        if (qBtn) {
          quests.complete(qBtn.dataset.completeQuest, { withPrerequisites: true });
          return onStateChanged();
        }
        if (event.target.closest("[data-rotate-build]")) {
          buildIndex = (buildIndex + 1) % builds.length;
          return render(rootEl);
        }
      };
    }
    function tick(rootEl) {
      const cycles = worldState.getCycles();
      if (REALMS.map((r) => cycles[r.key]?.state || "").join("|") !== lastCycleSig)
        return render(rootEl);
      for (const { key } of REALMS) {
        const c = cycles[key];
        const tEl = rootEl.querySelector(`[data-cycle-timer="${key}"]`);
        const bEl = rootEl.querySelector(`[data-cycle-bar="${key}"]`);
        if (tEl && c)
          tEl.textContent = utils.formatCountdown(c.remainingSeconds);
        if (bEl && c)
          bEl.style.width = `${Math.round((c.progress || 0) * 100)}%`;
      }
      const baroEl = rootEl.querySelector("[data-baro-timer]");
      const rem = baroSec(market.getBaroSnapshot());
      if (baroEl && rem != null)
        baroEl.textContent = utils.formatCountdown(rem);
    }
    return { render, tick };
  }

  // prototypes/03-tactical-bento/views/arsenalDeckView.js
  var PAGE_STEP = 72;
  function createArsenalDeckView(deps) {
    const { mastery, assets, utils, onOpenItem, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    const state = {
      group: "all",
      status: "all",
      search: "",
      sort: "name",
      order: "asc",
      limit: PAGE_STEP,
      notice: ""
    };
    function renderCard(item) {
      const st = mastery.getState(item.id);
      const missing = mastery.getMissingDependencies(item.id);
      const imgUrl = assets.resolveItemIcon(item);
      return `
      <article class="item-card state-${st}" data-item-card="${esc(item.id)}">
        <div class="item-top" data-open-item="${esc(item.id)}">
          <img class="item-thumb" src="${esc(imgUrl)}" alt="${esc(item.name)}" loading="lazy" data-item-img="${esc(item.id)}" />
          <div class="item-meta">
            <div class="item-name" title="${esc(item.name)}">${esc(item.name)}</div>
            <div class="item-sub">
              <span class="mono">MR ${Number(item.mr || 0)}</span>
              <span>·</span>
              <span class="mono">${utils.formatNumber(item.points)} pts</span>
              ${item.prime ? '<span class="tag-pill">Prime</span>' : ""}
              ${item.vaulted ? '<span class="tag-pill" style="color:var(--accent-coral);background:var(--accent-coral-soft)">入库</span>' : ""}
            </div>
            ${missing.length ? `<div class="item-sub" style="color:var(--accent-coral);margin-top:2px">缺前置材料 ${missing.length} 项</div>` : ""}
          </div>
        </div>
        <div class="state-seg" role="group" aria-label="${esc(item.name)} 进度状态">
          <button type="button" class="seg-btn ${st === 0 ? "is-on-0" : ""}" data-set-state="0" data-item-id="${esc(item.id)}">未做</button>
          <button type="button" class="seg-btn ${st === 1 ? "is-on-1" : ""}" data-set-state="1" data-item-id="${esc(item.id)}">已造</button>
          <button type="button" class="seg-btn ${st === 2 ? "is-on-2" : ""}" data-set-state="2" data-item-id="${esc(item.id)}">精通</button>
        </div>
      </article>`;
    }
    function render(rootEl) {
      const stats = mastery.getStats();
      const groupStats = mastery.getGroupStats();
      const rows = mastery.query({
        group: state.group,
        status: state.status,
        search: state.search,
        sort: state.sort,
        order: state.order
      });
      const visible = rows.slice(0, state.limit);
      const groupChips = [
        `<button type="button" class="chip-tab ${state.group === "all" ? "is-active" : ""}" data-group="all">全部 (${stats.total})</button>`,
        ...mastery.groups.map((g) => {
          const gs = groupStats[g.k] || { mastered: 0, total: 0 };
          return `<button type="button" class="chip-tab ${state.group === g.k ? "is-active" : ""}" data-group="${esc(g.k)}">${esc(g.n)} <span class="mono">${gs.mastered}/${gs.total}</span></button>`;
        })
      ].join("");
      rootEl.innerHTML = `
      <div class="view-header">
        <div>
          <div class="card-kicker">ARSENAL DECK · ${stats.total} ITEMS</div>
          <h1 class="view-title">军械库三态精通追踪</h1>
        </div>
        <div class="filter-row">
          <span class="pill mono">${esc(stats.mrLabel)} · 精通 ${stats.mastered}/${stats.total} · 已造 ${stats.built}</span>
          <button type="button" class="btn-ghost" id="exportMasteryBtn">导出进度</button>
          <label class="btn-ghost" style="cursor:pointer">导入 JSON<input type="file" id="importMasteryInput" accept=".json,application/json" hidden /></label>
        </div>
      </div>

      ${state.notice ? `<div class="toolbar-card" style="padding:10px 14px;color:var(--accent-copper-dark);font-size:13px">${esc(state.notice)}</div>` : ""}

      <section class="toolbar-card">
        <div class="filter-row">${groupChips}</div>
        <div class="filter-row">
          <input type="search" id="arsenalSearch" class="input-field input-search" placeholder="搜索中文/英文名、武器子类或持有者…" value="${esc(state.search)}" />
          <select id="arsenalStatus" class="select-field" aria-label="按状态筛选">
            <option value="all" ${state.status === "all" ? "selected" : ""}>全部状态</option>
            <option value="untouched" ${state.status === "untouched" ? "selected" : ""}>未做</option>
            <option value="built" ${state.status === "built" ? "selected" : ""}>已造未精通</option>
            <option value="mastered" ${state.status === "mastered" ? "selected" : ""}>已精通</option>
            <option value="notMastered" ${state.status === "notMastered" ? "selected" : ""}>未精通</option>
            <option value="craftable" ${state.status === "craftable" ? "selected" : ""}>无前置可直造</option>
            <option value="needsDependency" ${state.status === "needsDependency" ? "selected" : ""}>缺少前置材料</option>
          </select>
          <select id="arsenalSort" class="select-field" aria-label="排序方式">
            <option value="name" ${state.sort === "name" ? "selected" : ""}>按名称</option>
            <option value="mr" ${state.sort === "mr" ? "selected" : ""}>按段位需求</option>
            <option value="points" ${state.sort === "points" ? "selected" : ""}>按精通点数</option>
            <option value="state" ${state.sort === "state" ? "selected" : ""}>按完成状态</option>
            <option value="dependencies" ${state.sort === "dependencies" ? "selected" : ""}>按前置数量</option>
          </select>
          <button type="button" class="btn-ghost" id="arsenalOrderBtn">${state.order === "asc" ? "升序 ↑" : "降序 ↓"}</button>
          <span class="kpi-next-hint mono">匹配 ${rows.length} 件</span>
        </div>
      </section>

      <div class="arsenal-grid">${visible.map(renderCard).join("") || '<div class="bento-card col-12">没有匹配的装备，请调整筛选条件。</div>'}</div>

      ${rows.length > visible.length ? `
        <div class="load-more-bar">
          <button type="button" class="btn-primary" id="arsenalMoreBtn">加载更多 (已显示 ${visible.length} / ${rows.length})</button>
          <button type="button" class="btn-ghost" id="arsenalAllBtn">全部展开</button>
        </div>` : ""}
    `;
      rootEl.querySelectorAll("img[data-item-img]").forEach((img) => {
        const item = mastery.byId.get(img.dataset.itemImg);
        assets.attachFallback(img, item || img.alt);
      });
      const searchInput = rootEl.querySelector("#arsenalSearch");
      const onSearch = utils.debounce((val) => {
        state.search = val;
        state.limit = PAGE_STEP;
        render(rootEl);
        const nextInput = rootEl.querySelector("#arsenalSearch");
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(val.length, val.length);
        }
      }, 180);
      searchInput?.addEventListener("input", (e) => onSearch(e.target.value));
      rootEl.querySelector("#arsenalStatus")?.addEventListener("change", (e) => {
        state.status = e.target.value;
        state.limit = PAGE_STEP;
        render(rootEl);
      });
      rootEl.querySelector("#arsenalSort")?.addEventListener("change", (e) => {
        state.sort = e.target.value;
        render(rootEl);
      });
      rootEl.querySelector("#importMasteryInput")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file)
          return;
        const res = mastery.importJSON(await file.text());
        state.notice = res.ok ? `已导入 ${res.imported} 件装备进度（忽略 ${res.skipped} 项）。` : `导入失败：${res.error}`;
        onStateChanged();
      });
      rootEl.onclick = (event) => {
        const gBtn = event.target.closest("[data-group]");
        if (gBtn) {
          state.group = gBtn.dataset.group;
          state.limit = PAGE_STEP;
          return render(rootEl);
        }
        const stBtn = event.target.closest("[data-set-state]");
        if (stBtn) {
          mastery.setState(stBtn.dataset.itemId, Number(stBtn.dataset.setState));
          return onStateChanged();
        }
        const openEl = event.target.closest("[data-open-item]");
        if (openEl)
          return onOpenItem(openEl.dataset.openItem);
        if (event.target.closest("#arsenalOrderBtn")) {
          state.order = state.order === "asc" ? "desc" : "asc";
          return render(rootEl);
        }
        if (event.target.closest("#arsenalMoreBtn")) {
          state.limit += PAGE_STEP;
          return render(rootEl);
        }
        if (event.target.closest("#arsenalAllBtn")) {
          state.limit = rows.length;
          return render(rootEl);
        }
        if (event.target.closest("#exportMasteryBtn")) {
          const blob = new Blob([mastery.exportJSON()], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "solframe-mastery.json";
          a.click();
          URL.revokeObjectURL(a.href);
        }
      };
    }
    return { render };
  }

  // prototypes/03-tactical-bento/views/marketTerminalView.js
  var JUNK_PAGE = 80;
  function createMarketTerminalView(deps) {
    const { market, assets, utils } = deps;
    const esc = utils.escapeHtml;
    const state = {
      tab: "junk",
      tier: "all",
      search: "",
      sort: "dpp",
      order: "desc",
      limit: JUNK_PAGE,
      customRate: "",
      verdict: "tradable",
      baroSearch: ""
    };
    function baroRem(baro) {
      const t = baro?.active ? baro.expiry : baro?.activation;
      const ms = t ? Date.parse(t) - Date.now() : NaN;
      return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
    }
    function renderJunkSection(junk) {
      const tiers = junk?.tiers || [];
      const filtered = market.filterJunk(junk, {
        tier: state.tier,
        search: state.search,
        sort: state.sort,
        order: state.order
      });
      const visible = filtered.items.slice(0, state.limit);
      const tierCards = tiers.map((t) => `
      <button type="button" class="tier-card ${state.tier === t.key ? "is-active" : ""}" data-tier="${esc(t.key)}">
        <div class="card-head">
          <strong>${esc(t.name)}</strong>
          <span class="tag-pill mono">${t.ducats} 杜</span>
        </div>
        <div class="kpi-stat-val mono is-copper" style="margin-top:6px">${utils.formatNumber(t.refPrice, 2)} P</div>
        <div class="item-sub mono">最低 ${utils.formatNumber(t.lowPrice, 2)}P · ${t.total}件</div>
      </button>`).join("");
      const rowsHtml = visible.map((it) => `
      <tr>
        <td>
          <div class="table-item-cell">
            <img class="table-thumb" src="${esc(assets.resolveMarketIcon(it))}" alt="${esc(it.zh || it.en)}" loading="lazy" data-mkt-fallback />
            <div>
              <div style="font-weight:700">${esc(it.zh || it.en)}</div>
              <div style="font-size:11px;color:var(--ink-muted)">${esc(it.en)}</div>
            </div>
          </div>
        </td>
        <td class="mono">${utils.formatNumber(it.ducats)}</td>
        <td class="mono">${utils.formatNumber(it.median, 1)} P</td>
        <td class="mono">${utils.formatNumber(it.wa, 2)} P</td>
        <td class="mono" style="font-weight:700;color:var(--accent-copper)">${utils.formatNumber(it.dpp, 2)}</td>
        <td class="mono">${utils.formatNumber(it.volume)}</td>
      </tr>`).join("");
      return `
      <div class="tier-cards">${tierCards}</div>
      <section class="toolbar-card">
        <div class="filter-row">
          <button type="button" class="chip-tab ${state.tier === "all" ? "is-active" : ""}" data-tier="all">全部五档 (${junk?.items?.length || 0})</button>
          <input type="search" id="junkSearch" class="input-field input-search" placeholder="搜索 Prime 部件中/英文名…" value="${esc(state.search)}" />
          <select id="junkSort" class="select-field" aria-label="排序">
            <option value="dpp" ${state.sort === "dpp" ? "selected" : ""}>按 杜/白金比</option>
            <option value="median" ${state.sort === "median" ? "selected" : ""}>按中位价</option>
            <option value="wa" ${state.sort === "wa" ? "selected" : ""}>按加权均价</option>
            <option value="volume" ${state.sort === "volume" ? "selected" : ""}>按成交量</option>
            <option value="ducats" ${state.sort === "ducats" ? "selected" : ""}>按杜卡德</option>
            <option value="name" ${state.sort === "name" ? "selected" : ""}>按名称</option>
          </select>
          <button type="button" class="btn-ghost" id="junkOrderBtn">${state.order === "desc" ? "降序 ↓" : "升序 ↑"}</button>
          <span class="kpi-next-hint mono">匹配 ${filtered.visibleCount} 件</span>
        </div>
      </section>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Prime 部件</th><th>杜卡德</th><th>中位价</th><th>加权均价</th><th>杜/P 效率</th><th>日成交</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted)">无匹配数据</td></tr>'}</tbody>
        </table>
      </div>
      ${filtered.visibleCount > visible.length ? `
        <div class="load-more-bar">
          <button type="button" class="btn-primary" id="junkMoreBtn">加载更多 (${visible.length}/${filtered.visibleCount})</button>
          <button type="button" class="btn-ghost" id="junkAllBtn">显示全部</button>
        </div>` : ""}`;
    }
    function renderBaroSection(baro, junk) {
      const auto = !state.customRate;
      const cmp = market.compareBaro(baro, { rate: state.customRate || null, junkSnapshot: junk, auto });
      const needle = state.baroSearch.trim().toLowerCase();
      const rows = cmp.rows.filter((r) => {
        if (state.verdict === "tradable" && !r.tradable)
          return false;
        if (state.verdict !== "all" && state.verdict !== "tradable" && r.conclusion !== state.verdict)
          return false;
        if (!needle)
          return true;
        return [r.zh, r.en, r.item].some((f) => String(f || "").toLowerCase().includes(needle));
      });
      const rowsHtml = rows.map((r) => {
        const wfmHref = utils.safeUrl(r.wfmUrl);
        return `
      <tr>
        <td>
          <div class="table-item-cell">
            <img class="table-thumb" src="${esc(assets.resolveMarketIcon(r))}" alt="${esc(r.zh || r.en)}" loading="lazy" data-mkt-fallback />
            <div>
              <div style="font-weight:700">${esc(r.zh || r.en)} ${r.tradable ? '<span class="verdict-pill verdict-coin" style="font-size:10px;padding:1px 6px">可交易</span>' : ""}</div>
              <div style="font-size:11px;color:var(--ink-muted)">${esc(r.en || "")}${r.marketNote ? ` · ${esc(r.marketNote)}` : ""}</div>
            </div>
          </div>
        </td>
        <td class="mono">${utils.formatNumber(r.ducats)}</td>
        <td class="mono">${utils.formatNumber(r.credits)}</td>
        <td class="mono">${r.platCost != null ? `${utils.formatNumber(r.platCost, 1)} P` : "—"}</td>
        <td class="mono">${r.coinCost != null ? `${utils.formatNumber(r.coinCost, 1)} P` : "—"}</td>
        <td class="mono">${r.criticalRate != null ? utils.formatNumber(r.criticalRate, 2) : "—"}</td>
        <td><span class="verdict-pill verdict-${esc(r.conclusion)}">${esc(r.conclusionLabel)}</span>${wfmHref ? ` <a class="btn-ghost" style="padding:2px 7px;font-size:11px;text-decoration:none;margin-left:4px" href="${esc(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ""}</td>
      </tr>`;
      }).join("");
      return `
      <section class="toolbar-card">
        <div class="filter-row">
          <img src="${esc(assets.resolveIcon("ducat-coin"))}" alt="" width="20" height="20" />
          <label for="baroRateInput" style="font-size:13px;font-weight:700">自定义汇率 (杜/P)：</label>
          <input type="number" step="0.1" min="0.5" id="baroRateInput" class="input-field mono" style="width:110px" placeholder="${esc(String(market.suggestedRate(junk) || 7.5))}" value="${esc(state.customRate)}" />
          <button type="button" class="btn-ghost" id="baroAutoRateBtn">恢复参考汇率 (${utils.formatNumber(market.suggestedRate(junk), 2)})</button>
          <span class="verdict-pill verdict-coin mono">币买更省 ${cmp.summary.coin}</span>
          <span class="verdict-pill verdict-plat mono">白金更省 ${cmp.summary.plat}</span>
        </div>
        <div class="filter-row">
          <input type="search" id="baroSearchInput" class="input-field input-search" placeholder="搜索奸商商品名称…" value="${esc(state.baroSearch)}" />
          <select id="baroVerdictSelect" class="select-field" aria-label="结论筛选">
            <option value="tradable" ${state.verdict === "tradable" ? "selected" : ""}>仅看可交易 (${cmp.summary.tradable})</option>
            <option value="coin" ${state.verdict === "coin" ? "selected" : ""}>仅看币买更省 (${cmp.summary.coin})</option>
            <option value="plat" ${state.verdict === "plat" ? "selected" : ""}>仅看白金更省 (${cmp.summary.plat})</option>
            <option value="all" ${state.verdict === "all" ? "selected" : ""}>全部库存 (${cmp.rows.length})</option>
            <option value="unknown" ${state.verdict === "unknown" ? "selected" : ""}>不可交易 / 外观 (${cmp.summary.unknown})</option>
          </select>
        </div>
      </section>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>奸商商品</th><th>杜卡德</th><th>星币</th><th>市场最低</th><th>折合白金</th><th>临界汇率</th><th>比价结论</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="7" style="text-align:center;color:var(--ink-muted)">无匹配商品</td></tr>'}</tbody>
        </table>
      </div>`;
    }
    function render(rootEl) {
      const junk = market.getJunkSnapshot();
      const baro = market.getBaroSnapshot();
      const rem = baroRem(baro);
      rootEl.innerHTML = `
      <div class="view-header">
        <div>
          <div class="card-kicker">VOID MARKET TERMINAL</div>
          <h1 class="view-title">市场终端 · Prime 垃圾与奸商比价</h1>
        </div>
        <div class="filter-row">
          <span class="pill">
            <img src="${esc(assets.resolveIcon("baro-prism"))}" alt="" width="16" height="16" />
            <span>${esc(baro?.location || "巴罗")}</span>
            <span class="mono" data-baro-timer>${rem != null ? esc(utils.formatCountdown(rem)) : "快照"}</span>
          </span>
          <button type="button" class="chip-tab ${state.tab === "junk" ? "is-active" : ""}" data-mkt-tab="junk">Prime 垃圾五档 (${junk?.items?.length || 0})</button>
          <button type="button" class="chip-tab ${state.tab === "baro" ? "is-active" : ""}" data-mkt-tab="baro">巴罗比价终端 (${baro?.inventory?.length || 0})</button>
        </div>
      </div>
      ${state.tab === "junk" ? renderJunkSection(junk) : renderBaroSection(baro, junk)}
    `;
      rootEl.querySelectorAll("img[data-mkt-fallback]").forEach((img) => assets.attachFallback(img, "SolFrame"));
      const bindInput = (selector, prop, resetLimit = false) => {
        const el = rootEl.querySelector(selector);
        const debounced = utils.debounce((v) => {
          state[prop] = v;
          if (resetLimit)
            state.limit = JUNK_PAGE;
          render(rootEl);
          const next = rootEl.querySelector(selector);
          if (next) {
            next.focus();
            next.setSelectionRange(v.length, v.length);
          }
        }, 180);
        el?.addEventListener("input", (e) => debounced(e.target.value));
      };
      bindInput("#junkSearch", "search", true);
      bindInput("#baroSearchInput", "baroSearch");
      bindInput("#baroRateInput", "customRate");
      rootEl.querySelector("#junkSort")?.addEventListener("change", (e) => {
        state.sort = e.target.value;
        render(rootEl);
      });
      rootEl.querySelector("#baroVerdictSelect")?.addEventListener("change", (e) => {
        state.verdict = e.target.value;
        render(rootEl);
      });
      rootEl.onclick = (event) => {
        const tabBtn = event.target.closest("[data-mkt-tab]");
        if (tabBtn) {
          state.tab = tabBtn.dataset.mktTab;
          return render(rootEl);
        }
        const tierBtn = event.target.closest("[data-tier]");
        if (tierBtn) {
          state.tier = tierBtn.dataset.tier;
          state.limit = JUNK_PAGE;
          return render(rootEl);
        }
        if (event.target.closest("#junkOrderBtn")) {
          state.order = state.order === "desc" ? "asc" : "desc";
          return render(rootEl);
        }
        if (event.target.closest("#junkMoreBtn")) {
          state.limit += JUNK_PAGE;
          return render(rootEl);
        }
        if (event.target.closest("#junkAllBtn")) {
          state.limit = junk?.items?.length || 999;
          return render(rootEl);
        }
        if (event.target.closest("#baroAutoRateBtn")) {
          state.customRate = "";
          return render(rootEl);
        }
      };
    }
    function tick(rootEl) {
      const el = rootEl.querySelector("[data-baro-timer]");
      const rem = baroRem(market.getBaroSnapshot());
      if (el && rem != null)
        el.textContent = utils.formatCountdown(rem);
    }
    return { render, tick };
  }

  // prototypes/03-tactical-bento/views/questBoardView.js
  var STATUS_META = {
    done: { label: "已完成", cls: "is-olive" },
    ready: { label: "可开启", cls: "" },
    blocked: { label: "前置未解", cls: "is-coral" }
  };
  function createQuestBoardView(deps) {
    const { quests, utils, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    const state = {
      arc: "all",
      status: "all",
      search: ""
    };
    function renderQuestCard(q) {
      const sm = STATUS_META[q.status] || STATUS_META.blocked;
      const wikiUrl = utils.safeUrl(q.wikiZh || q.wiki);
      const missingNames = (q.missingPrerequisites || []).map((id) => quests.byId.get(id)?.name || id);
      const prereqNames = (q.prereqs || []).map((id) => ({ id, name: quests.byId.get(id)?.name || id, done: quests.isDone(id) }));
      return `
      <article class="quest-card is-${esc(q.status)}">
        <div class="card-head">
          <div style="min-width:0">
            <div class="item-name">${esc(q.name)}</div>
            <div class="item-sub">${esc(q.en)} ${q.mr ? `· MR ${Number(q.mr)}` : ""}</div>
          </div>
          <span class="card-badge ${sm.cls}">${sm.label}</span>
        </div>

        <p style="margin:0;font-size:12.5px;color:var(--ink-secondary)">${esc(q.desc || q.start || "暂无说明")}</p>

        ${prereqNames.length ? `
          <div class="tag-list">
            ${prereqNames.map((p) => `<span class="tag-pill" style="${p.done ? "background:var(--accent-olive-soft);color:var(--accent-olive)" : "background:var(--accent-coral-soft);color:var(--accent-coral)"}">${p.done ? "✓" : "○"} ${esc(p.name)}</span>`).join("")}
          </div>` : ""}

        ${Array.isArray(q.rewards) && q.rewards.length ? `
          <div class="item-sub">奖励：${esc(q.rewards.slice(0, 3).join(" · "))}</div>` : ""}

        <div class="filter-row" style="margin-top:auto;padding-top:4px;justify-content:space-between">
          <div>
            ${q.status === "done" ? `<button type="button" class="btn-ghost" data-uncomplete="${esc(q.id)}">撤销完成</button>` : `<button type="button" class="btn-primary" data-complete="${esc(q.id)}">${missingNames.length ? `连同 ${missingNames.length} 前置完成` : "标记完成"}</button>`}
          </div>
          ${wikiUrl ? `<a class="btn-ghost" href="${esc(wikiUrl)}" target="_blank" rel="noopener noreferrer">百科 ↗</a>` : ""}
        </div>
      </article>`;
    }
    function render(rootEl) {
      const stats = quests.getStats();
      const pct = stats.total ? Math.round(stats.done / stats.total * 100) : 0;
      const nextMain = quests.nextMainQuest();
      const list = quests.list({ arc: state.arc, status: state.status, search: state.search });
      const arcChips = [
        `<button type="button" class="chip-tab ${state.arc === "all" ? "is-active" : ""}" data-arc="all">全部章节 (${stats.total})</button>`,
        ...quests.questArcs.map((a) => `
        <button type="button" class="chip-tab ${state.arc === a.k ? "is-active" : ""}" data-arc="${esc(a.k)}">${esc(a.n)}</button>`)
      ].join("");
      rootEl.innerHTML = `
      <div class="view-header">
        <div>
          <div class="card-kicker">QUEST CODEX · ${stats.total} QUESTS</div>
          <h1 class="view-title">任务星图与前置链追踪</h1>
        </div>
        <div class="filter-row">
          <span class="pill mono">已完成 ${stats.done} / ${stats.total} (${pct}%)</span>
          <span class="pill mono">可开启 ${stats.ready}</span>
          ${nextMain ? `<button type="button" class="btn-primary" data-complete="${esc(nextMain.id)}">完成下一主线：${esc(nextMain.name)}</button>` : ""}
        </div>
      </div>

      <section class="toolbar-card">
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="filter-row">${arcChips}</div>
        <div class="filter-row">
          <input type="search" id="questSearch" class="input-field input-search" placeholder="搜索系列任务名称或剧情简介…" value="${esc(state.search)}" />
          <select id="questStatus" class="select-field" aria-label="任务状态过滤">
            <option value="all" ${state.status === "all" ? "selected" : ""}>全部状态</option>
            <option value="ready" ${state.status === "ready" ? "selected" : ""}>当前可开启 (${stats.ready})</option>
            <option value="blocked" ${state.status === "blocked" ? "selected" : ""}>前置未解锁 (${stats.blocked})</option>
            <option value="done" ${state.status === "done" ? "selected" : ""}>已完成 (${stats.done})</option>
          </select>
          <span class="kpi-next-hint mono">显示 ${list.length} 项</span>
        </div>
      </section>

      <div class="quest-grid">
        ${list.map(renderQuestCard).join("") || '<div class="bento-card col-12">没有符合条件的任务。</div>'}
      </div>
    `;
      const searchEl = rootEl.querySelector("#questSearch");
      const onSearch = utils.debounce((v) => {
        state.search = v;
        render(rootEl);
        const next = rootEl.querySelector("#questSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(v.length, v.length);
        }
      }, 180);
      searchEl?.addEventListener("input", (e) => onSearch(e.target.value));
      rootEl.querySelector("#questStatus")?.addEventListener("change", (e) => {
        state.status = e.target.value;
        render(rootEl);
      });
      rootEl.onclick = (event) => {
        const arcBtn = event.target.closest("[data-arc]");
        if (arcBtn) {
          state.arc = arcBtn.dataset.arc;
          return render(rootEl);
        }
        const compBtn = event.target.closest("[data-complete]");
        if (compBtn) {
          quests.complete(compBtn.dataset.complete, { withPrerequisites: true });
          return onStateChanged();
        }
        const uncompBtn = event.target.closest("[data-uncomplete]");
        if (uncompBtn) {
          quests.uncomplete(uncompBtn.dataset.uncomplete);
          return onStateChanged();
        }
      };
    }
    return { render };
  }

  // prototypes/03-tactical-bento/views/guidesPanelView.js
  function createGuidesPanelView(deps) {
    const { news, mastery, assets, utils } = deps;
    const esc = utils.escapeHtml;
    const data = news.getAll();
    let tipCategory = "all";
    function findFrame(frameName) {
      return mastery.items.find((i) => i.name === frameName || i.en === frameName) || null;
    }
    function render(rootEl) {
      const tips = news.getQuickTips(tipCategory);
      const categories = ["all", "紫卡", "遗物", "交易"];
      const highlightsHtml = data.version.highlights.map((h) => `
      <div class="kpi-stat" style="padding:12px 14px">
        <div class="card-head">
          <strong style="font-size:13.5px">${esc(h.title)}</strong>
          <span class="tag-pill">${esc(h.tag)}</span>
        </div>
        <p style="margin:6px 0 0;font-size:12.5px;color:var(--ink-secondary)">${esc(h.detail)}</p>
      </div>`).join("");
      const buildsHtml = data.builds.map((b) => {
        const match = findFrame(b.frame);
        const img = assets.resolveItemIcon(match || {});
        return `
        <article class="build-card col-6">
          <div class="build-spot-head">
            <img class="build-thumb" style="width:54px;height:54px" src="${esc(img)}" alt="${esc(b.frame)}" data-guide-img="${esc(b.frame)}" />
            <div style="min-width:0;flex:1">
              <div class="card-head">
                <h3 class="card-title" style="margin:0">${esc(b.frame)}</h3>
                <span class="card-badge">${esc(b.role)}</span>
              </div>
              <p style="margin:4px 0 0;font-size:12.5px;color:var(--ink-secondary)">${esc(b.playstyle)}</p>
            </div>
          </div>
          <div>
            <div class="kpi-stat-label" style="margin-bottom:5px">核心 MOD 配置</div>
            <div class="tag-list">${b.mods.map((m) => `<span class="tag-pill">${esc(m)}</span>`).join("")}</div>
          </div>
          <div>
            <div class="kpi-stat-label" style="margin-bottom:5px">推荐赋能</div>
            <div class="tag-list">${b.arcanes.map((a) => `<span class="tag-pill" style="background:var(--accent-olive-soft);color:var(--accent-olive)">${esc(a)}</span>`).join("")}</div>
          </div>
        </article>`;
      }).join("");
      const roadmapHtml = data.roadmap.map((r) => `
      <article class="roadmap-step">
        <div class="card-kicker">${esc(r.stage)}</div>
        <strong style="font-size:13.5px">${esc(r.goal)}</strong>
        <ul>${r.tasks.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      </article>`).join("");
      const tipsHtml = tips.map((t) => `
      <article class="kpi-stat" style="padding:12px 14px">
        <div class="card-head">
          <strong style="font-size:13.5px">${esc(t.title)}</strong>
          <span class="tag-pill">${esc(t.category)}</span>
        </div>
        <p style="margin:6px 0 0;font-size:12.5px;color:var(--ink-secondary)">${esc(t.detail)}</p>
      </article>`).join("");
      rootEl.innerHTML = `
      <div class="view-header">
        <div>
          <div class="card-kicker">SOLFRAME TACTICAL GUIDES</div>
          <h1 class="view-title">攻略与热门战甲流派</h1>
        </div>
        <span class="pill mono">${esc(data.version.version)} · 更新 ${esc(data.version.updatedAt)}</span>
      </div>

      <div class="guides-grid">
        <section class="bento-card col-12">
          <div class="card-head">
            <div>
              <div class="card-kicker">VERSION BRIEF</div>
              <h2 class="card-title">${esc(data.version.edition)} · ${esc(data.version.version)}</h2>
            </div>
            <span class="card-badge">版本焦点</span>
          </div>
          <p style="margin:0;font-size:13.5px;color:var(--ink-secondary)">${esc(data.version.summary)}</p>
          <div class="bento-grid" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px">${highlightsHtml}</div>
        </section>

        ${buildsHtml}

        <section class="bento-card col-12">
          <div class="card-head">
            <div>
              <div class="card-kicker">PROGRESSION ROADMAP</div>
              <h2 class="card-title">萌新到终局 5 阶段开图路线</h2>
            </div>
            <span class="card-badge is-olive">5 阶段里程碑</span>
          </div>
          <div class="roadmap-list">${roadmapHtml}</div>
        </section>

        <section class="bento-card col-12">
          <div class="card-head">
            <div>
              <div class="card-kicker">RIVEN · RELIC · TRADE TIPS</div>
              <h2 class="card-title">紫卡、遗物与交易速查贴士</h2>
            </div>
            <div class="filter-row">
              ${categories.map((c) => `<button type="button" class="chip-tab ${tipCategory === c ? "is-active" : ""}" data-tip-cat="${esc(c)}">${c === "all" ? "全部" : esc(c)}</button>`).join("")}
            </div>
          </div>
          <div class="bento-grid" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px">${tipsHtml}</div>
        </section>
      </div>
    `;
      rootEl.querySelectorAll("img[data-guide-img]").forEach((img) => {
        const match = findFrame(img.dataset.guideImg);
        assets.attachFallback(img, match || img.dataset.guideImg);
      });
      rootEl.onclick = (event) => {
        const catBtn = event.target.closest("[data-tip-cat]");
        if (catBtn) {
          tipCategory = catBtn.dataset.tipCat;
          render(rootEl);
        }
      };
    }
    return { render };
  }

  // prototypes/03-tactical-bento/views/itemModalView.js
  function createItemModalView(deps) {
    const { mastery, assets, utils, mountEl, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    let activeId = null;
    function close() {
      activeId = null;
      mountEl.hidden = true;
      mountEl.innerHTML = "";
    }
    function renderTreeNodes(children = []) {
      if (!children.length)
        return '<span style="font-size:12.5px;color:var(--ink-muted)">无前置武器材料，可直接铸造。</span>';
      return `<div class="dep-list">${children.map((node) => {
        const done = node.state >= 1;
        const name = node.item?.name || "未知材料";
        return `<button type="button" class="dep-btn ${done ? "is-done" : ""}" data-jump-item="${esc(node.item?.id || "")}">
        ${done ? "✓" : "○"} ${esc(name)}${node.count > 1 ? ` ×${node.count}` : ""}
      </button>`;
      }).join("")}</div>`;
    }
    function renderModal() {
      const item = mastery.byId.get(activeId);
      if (!item)
        return close();
      const st = mastery.getState(item.id);
      const tree = mastery.getDependencyTree(item.id);
      const usedFor = mastery.getUsedFor(item.id);
      const wikiZh = utils.safeUrl(item.wikiZh);
      const wikiEn = utils.safeUrl(item.wiki);
      const relics = Array.isArray(item.relics) ? item.relics.slice(0, 10) : [];
      mountEl.hidden = false;
      mountEl.innerHTML = `
      <div class="modal-panel" role="dialog" aria-modal="true" aria-label="${esc(item.name)}">
        <div class="card-head">
          <div style="display:flex;align-items:center;gap:12px;min-width:0">
            <img class="item-thumb" style="width:60px;height:60px" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" id="modalItemImg" />
            <div style="min-width:0">
              <h2 class="card-title" style="font-size:19px;margin:0">${esc(item.name)}</h2>
              <div class="item-sub">
                <span>${esc(item.en)}</span>
                <span>·</span>
                <span>${esc(item.type || item.group)}</span>
                <span class="mono">MR ${Number(item.mr || 0)}</span>
                <span class="mono">${utils.formatNumber(item.points)} pts</span>
              </div>
            </div>
          </div>
          <button type="button" class="btn-ghost" id="closeModalBtn">关闭 ✕</button>
        </div>

        <div class="state-seg">
          <button type="button" class="seg-btn ${st === 0 ? "is-on-0" : ""}" data-modal-state="0">未获取</button>
          <button type="button" class="seg-btn ${st === 1 ? "is-on-1" : ""}" data-modal-state="1">已铸造</button>
          <button type="button" class="seg-btn ${st === 2 ? "is-on-2" : ""}" data-modal-state="2">已精通</button>
        </div>

        ${item.desc ? `<p style="margin:0;font-size:13px;color:var(--ink-secondary)">${esc(item.desc)}</p>` : ""}

        <div class="baro-kpi-row">
          <div class="kpi-stat"><div class="kpi-stat-label">获取来源</div><div style="font-size:12.5px;font-weight:700;margin-top:2px">${esc((item.src || []).join(" / ") || (item.prime ? "虚空遗物" : "星图 / 氏族"))}</div></div>
          <div class="kpi-stat"><div class="kpi-stat-label">铸造 / 商城参考</div><div class="mono" style="font-size:12.5px;font-weight:700;margin-top:2px">${item.build ? `铸造 ${utils.formatNumber(item.build)} 星币` : "—"}${item.market ? ` · ${item.market} P` : ""}</div></div>
        </div>

        ${item.acq ? `<div class="kpi-stat"><div class="kpi-stat-label">掉落与获取详情</div><div style="font-size:12px;color:var(--ink-secondary);margin-top:4px">${esc(item.acq)}</div></div>` : ""}

        ${relics.length ? `
          <div>
            <div class="kpi-stat-label" style="margin-bottom:6px">关联虚空遗物 ${item.vaulted ? "(已入库)" : ""}</div>
            <div class="tag-list">${relics.map((r) => `<span class="tag-pill mono">${esc(r[0])} ${esc(r[1])}</span>`).join("")}</div>
          </div>` : ""}

        <div>
          <div class="kpi-stat-label" style="margin-bottom:6px">铸造前置武器依赖</div>
          ${renderTreeNodes(tree?.children)}
        </div>

        ${usedFor.length ? `
          <div>
            <div class="kpi-stat-label" style="margin-bottom:6px">作为其他武器铸造材料 (请先精通再消耗)</div>
            <div class="dep-list">${usedFor.map((u) => `
              <button type="button" class="dep-btn ${u.state === 2 ? "is-done" : ""}" data-jump-item="${esc(u.item.id)}">
                ${esc(u.item.name)}${u.count > 1 ? ` ×${u.count}` : ""}
              </button>`).join("")}
            </div>
          </div>` : ""}

        <div class="filter-row" style="justify-content:flex-end;padding-top:4px;border-top:1px dashed var(--card-border)">
          ${wikiZh ? `<a class="btn-ghost" href="${esc(wikiZh)}" target="_blank" rel="noopener noreferrer">灰机中文维基 ↗</a>` : ""}
          ${wikiEn ? `<a class="btn-ghost" href="${esc(wikiEn)}" target="_blank" rel="noopener noreferrer">官方 Wiki ↗</a>` : ""}
        </div>
      </div>`;
      const imgEl = mountEl.querySelector("#modalItemImg");
      if (imgEl)
        assets.attachFallback(imgEl, item);
    }
    mountEl.addEventListener("click", (event) => {
      if (event.target === mountEl || event.target.closest("#closeModalBtn"))
        return close();
      const stBtn = event.target.closest("[data-modal-state]");
      if (stBtn && activeId) {
        mastery.setState(activeId, Number(stBtn.dataset.modalState));
        onStateChanged();
        return renderModal();
      }
      const jump = event.target.closest("[data-jump-item]");
      if (jump && jump.dataset.jumpItem) {
        activeId = jump.dataset.jumpItem;
        renderModal();
      }
    });
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && activeId)
        close();
    });
    return {
      open(itemId) {
        activeId = itemId;
        renderModal();
      },
      close
    };
  }

  // prototypes/03-tactical-bento/main.js
  var ROUTES = new Set(["dashboard", "arsenal", "market", "quests", "bounties", "guides"]);
  async function bootstrap() {
    const stageEl = document.getElementById("appStage");
    const dockEl = document.getElementById("floatingDock");
    const modalHost = document.getElementById("itemModalHost");
    const refreshBtn = document.getElementById("refreshBtn");
    const topMrText = document.getElementById("topMrText");
    const topMasteredText = document.getElementById("topMasteredText");
    const topSourceDot = document.getElementById("topSourceDot");
    const topSourceText = document.getElementById("topSourceText");
    let container;
    try {
      container = await createAppContainer({ basePath: "../../" });
    } catch (error) {
      stageEl.innerHTML = '<div class="boot-card"><h3>初始化失败</h3><p id="bootErrorMsg"></p></div>';
      const msgEl = stageEl.querySelector("#bootErrorMsg");
      if (msgEl)
        msgEl.textContent = String(error?.message || error);
      return;
    }
    let currentRoute = ROUTES.has(location.hash.slice(1)) ? location.hash.slice(1) : "dashboard";
    let snapshot = container.initialSnapshot;
    function syncTopbar() {
      const stats = container.mastery.getStats();
      topMrText.textContent = stats.mrLabel;
      topMasteredText.textContent = `${stats.mastered} / ${stats.total}`;
      const sources = snapshot?.sources || {};
      const liveApi = sources.worldstate === "api" || sources.junk === "api" || sources.baro === "api";
      topSourceDot.className = `status-dot ${liveApi ? "is-api" : "is-static"}`;
      topSourceText.textContent = liveApi ? "实时 API 联机" : "静态快照 · 离线周期";
    }
    function navigate(route) {
      if (!ROUTES.has(route))
        return;
      currentRoute = route;
      if (location.hash.slice(1) !== route)
        history.replaceState(null, "", `#${route}`);
      dockEl.querySelectorAll(".dock-item").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.route === route);
      });
      renderCurrentView();
      window.scrollTo({ top: 0, behavior: "smooth" });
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
      }
    };
    const itemModal = createItemModalView({
      ...sharedDeps,
      mountEl: modalHost
    });
    const viewDeps = {
      ...sharedDeps,
      onOpenItem: (itemId) => itemModal.open(itemId)
    };
    const views = {
      dashboard: createBentoDashboardView(viewDeps),
      arsenal: createArsenalDeckView(viewDeps),
      market: createMarketTerminalView(viewDeps),
      quests: createQuestBoardView(viewDeps),
      bounties: createBountyBoardComponent({
        bounties: container.bounties,
        assets: container.assets,
        utils: container.utils
      }),
      guides: createGuidesPanelView(viewDeps)
    };
    function renderCurrentView() {
      const view = views[currentRoute] || views.dashboard;
      if (currentRoute === "bounties") {
        view.render(stageEl, { onRefresh: async () => {
          snapshot = await container.refreshAll({ force: true });
        } });
      } else {
        view.render(stageEl);
      }
      syncTopbar();
    }
    dockEl.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-route]");
      if (btn)
        navigate(btn.dataset.route);
    });
    document.getElementById("topMrBadge")?.addEventListener("click", () => navigate("arsenal"));
    refreshBtn?.addEventListener("click", async () => {
      if (refreshBtn.classList.contains("is-busy"))
        return;
      refreshBtn.classList.add("is-busy");
      try {
        snapshot = await container.refreshAll({ force: true });
        renderCurrentView();
      } finally {
        refreshBtn.classList.remove("is-busy");
      }
    });
    window.addEventListener("solrelay:data-updated", (e) => {
      if (e?.detail) {
        snapshot = e.detail;
        renderCurrentView();
      }
    });
    window.addEventListener("hashchange", () => {
      const next = location.hash.slice(1);
      if (ROUTES.has(next) && next !== currentRoute)
        navigate(next);
    });
    const tickInterval = window.setInterval(() => {
      const activeView = views[currentRoute];
      if (typeof activeView?.tick === "function")
        activeView.tick(stageEl);
    }, 1000);
    window.addEventListener("beforeunload", () => window.clearInterval(tickInterval));
    dockEl.querySelectorAll(".dock-item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.route === currentRoute);
    });
    renderCurrentView();
  }
  bootstrap();
})();
