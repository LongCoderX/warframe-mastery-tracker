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

  // prototypes/04-orokin-sunlit-guild/views/sanctuaryNavView.js
  var HALL_ITEMS = [
    {
      id: "journey",
      title: "启程殿",
      sub: "任务与开图",
      icon: '<path d="M12 3l2.6 5.4L20 9.2l-4 3.9.9 5.5L12 16l-4.9 2.6.9-5.5-4-3.9 5.4-.8z"/>'
    },
    {
      id: "foundry",
      title: "铸造殿",
      sub: "军械库精通",
      icon: '<path d="M12 2L4 6v6c0 5.1 3.4 9.5 8 10.8 4.6-1.3 8-5.7 8-10.8V6l-8-4z"/><path d="M9 12l2 2 4-4"/>'
    },
    {
      id: "bazaar",
      title: "虚空市集",
      sub: "垃圾与巴罗",
      icon: '<polygon points="12 2 21 9 12 22 3 9 12 2"/><line x1="3" y1="9" x2="21" y2="9"/>'
    },
    {
      id: "observatory",
      title: "星象厅",
      sub: "时钟与周常",
      icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="1.5"/>'
    },
    {
      id: "gallery",
      title: "典藏馆",
      sub: "3D与配卡",
      icon: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'
    }
  ];
  function createSanctuaryNavView(deps) {
    const { quests, mastery, market, weekly, assets, utils, onSelectHall } = deps;
    const esc = utils.escapeHtml;
    function badgeFor(id) {
      if (id === "journey") {
        const qs = quests.getStats();
        return `${qs.done}/${qs.total}`;
      }
      if (id === "foundry") {
        const ms = mastery.getStats();
        return `${ms.mastered}/${ms.total}`;
      }
      if (id === "bazaar") {
        const rate = market.suggestedRate(market.getJunkSnapshot());
        return rate ? `${utils.formatNumber(rate, 1)}杜/P` : "行情";
      }
      if (id === "observatory") {
        const ws = weekly.getSnapshot();
        return `${ws.completed}/${ws.total}`;
      }
      return `${assets.get3dCatalog().length}件3D`;
    }
    function render(navEl, activeHall) {
      navEl.innerHTML = HALL_ITEMS.map((hall) => `
      <button
        type="button"
        class="hall-tab ${activeHall === hall.id ? "is-active" : ""}"
        data-hall-id="${esc(hall.id)}"
        aria-current="${activeHall === hall.id ? "page" : "false"}"
      >
        <svg class="hall-tab-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          ${hall.icon}
        </svg>
        <span class="hall-tab-copy">
          <span class="hall-tab-title">${esc(hall.title)}</span>
          <span class="hall-tab-sub">${esc(hall.sub)}</span>
        </span>
        <span class="hall-badge mono">${esc(badgeFor(hall.id))}</span>
      </button>
    `).join("");
      navEl.onclick = (event) => {
        const btn = event.target.closest("[data-hall-id]");
        if (btn)
          onSelectHall(btn.dataset.hallId);
      };
    }
    return { render };
  }

  // prototypes/04-orokin-sunlit-guild/views/journeyHallView.js
  var STATUS_META = {
    done: { label: "已完成", cls: "tag-jade" },
    ready: { label: "可开启", cls: "tag-indigo" },
    blocked: { label: "前置未解", cls: "tag-terra" }
  };
  function createJourneyHallView(deps) {
    const { quests, mastery, weekly, news, assets, utils, onNavigate, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    const roadmap = news.getBeginnerRoadmap();
    const state = { arc: "all", status: "all", search: "" };
    function reachedStageCount(qStats, mStats) {
      if (qStats.done >= 22 || mStats.mr >= 14)
        return 5;
      if (qStats.done >= 15 || mStats.mr >= 10)
        return 4;
      if (qStats.done >= 8 || mStats.mr >= 6)
        return 3;
      if (qStats.done >= 3 || mStats.mr >= 3)
        return 2;
      return 1;
    }
    function renderHero(qStats, mStats, wStats) {
      const heroImg = utils.safeUrl(assets.resolveGenerated("hero-orokin-relay"));
      const qPct = qStats.total ? Math.round(qStats.done / qStats.total * 100) : 0;
      return `
      <section class="sanctuary-hero">
        <div class="hero-bg" style="background-image:url('${esc(heroImg)}')"></div>
        <div class="hero-veil"></div>
        <div class="hero-body">
          <div>
            <div class="section-kicker">HALL I · SANCTUARY OF AWAKENING</div>
            <h2 class="hero-title">启程殿 · 天诺成长星图</h2>
            <p class="hero-lead">以奥罗金白玉圣殿为起点，循五阶段开图里程碑与 48 项系列任务脉络，稳步从觉醒走向钢铁之路与 Tau 终局。</p>
            <div class="toolbar-row">
              <button type="button" class="btn-gold" data-jump-hall="foundry">前往铸造殿追踪军械库</button>
              <button type="button" class="btn-outline" data-jump-hall="gallery">鉴赏 3D 暖金典藏</button>
            </div>
          </div>
          <div class="hero-kpi-grid">
            <div class="hero-kpi"><div class="hero-kpi-label">天诺段位</div><div class="hero-kpi-val mono">${esc(mStats.mrLabel)}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">系列任务进度</div><div class="hero-kpi-val mono">${qStats.done} / ${qStats.total} (${qPct}%)</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">军械库精通</div><div class="hero-kpi-val mono">${mStats.mastered} / ${mStats.total}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">本周必做</div><div class="hero-kpi-val mono">${wStats.completed} / ${wStats.total}</div></div>
          </div>
        </div>
      </section>`;
    }
    function renderMilestones(qStats, mStats) {
      const reached = reachedStageCount(qStats, mStats);
      const pct = Math.round(reached / roadmap.length * 100);
      return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">TENNO MILESTONES · FIVE STAGES</div>
            <h3 class="section-title">萌新至钢铁之路 · 五阶段里程碑进度轴</h3>
          </div>
          <span class="tag-pill tag-gold mono">当前第 ${reached} / ${roadmap.length} 阶段</span>
        </div>
        <div class="gold-track" style="margin-bottom:16px"><div class="gold-fill" style="width:${pct}%"></div></div>
        <div class="milestone-track">
          ${roadmap.map((step, idx) => `
            <article class="milestone-card ${idx < reached ? "is-reached" : ""}">
              <div class="toolbar-row" style="justify-content:space-between">
                <span class="milestone-num mono">${esc(step.stage)}</span>
                ${idx < reached ? '<span class="tag-pill tag-jade">已启程</span>' : '<span class="tag-pill">待抵达</span>'}
              </div>
              <h4 class="milestone-goal">${esc(step.goal)}</h4>
              <ul class="milestone-tasks">${step.tasks.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
            </article>`).join("")}
        </div>
      </section>`;
    }
    function renderQuestCard(q) {
      const sm = STATUS_META[q.status] || STATUS_META.blocked;
      const wikiUrl = utils.safeUrl(q.wikiZh || q.wiki);
      const missing = q.missingPrerequisites || [];
      const prereqs = (q.prereqs || []).map((id) => ({
        name: quests.byId.get(id)?.name || id,
        done: quests.isDone(id)
      }));
      return `
      <article class="quest-card is-${esc(q.status)}">
        <div class="quest-head">
          <div>
            <div class="quest-name">${esc(q.name)}</div>
            <div class="quest-en">${esc(q.en)}${q.mr ? ` · MR ${Number(q.mr)}` : ""}</div>
          </div>
          <span class="tag-pill ${sm.cls}">${sm.label}</span>
        </div>
        <p class="quest-desc">${esc(q.desc || q.start || "暂无任务简介。")}</p>
        ${prereqs.length ? `<div class="toolbar-row" style="gap:6px">${prereqs.map((p) => `<span class="tag-pill ${p.done ? "tag-jade" : "tag-terra"}">${p.done ? "✓" : "○"} ${esc(p.name)}</span>`).join("")}</div>` : ""}
        ${Array.isArray(q.rewards) && q.rewards.length ? `<div class="quest-en">关键奖励：${esc(q.rewards.slice(0, 3).join(" · "))}</div>` : ""}
        <div class="quest-foot">
          ${q.status === "done" ? `<button type="button" class="btn-outline" data-uncomplete="${esc(q.id)}">撤销完成</button>` : `<button type="button" class="btn-gold" data-complete="${esc(q.id)}">${missing.length ? `连同 ${missing.length} 前置完成` : "标记完成"}</button>`}
          ${wikiUrl ? `<a class="btn-outline" href="${esc(wikiUrl)}" target="_blank" rel="noopener noreferrer">维基条目 ↗</a>` : ""}
        </div>
      </article>`;
    }
    function render(rootEl) {
      const qStats = quests.getStats();
      const mStats = mastery.getStats();
      const wStats = weekly.getSnapshot();
      const nextMain = quests.nextMainQuest();
      const list = quests.list({ arc: state.arc, status: state.status, search: state.search });
      const pct = qStats.total ? Math.round(qStats.done / qStats.total * 100) : 0;
      const arcChips = [
        `<button type="button" class="chip-btn ${state.arc === "all" ? "is-active" : ""}" data-arc="all">全部章节 (${qStats.total})</button>`,
        ...quests.questArcs.map((a) => `<button type="button" class="chip-btn ${state.arc === a.k ? "is-active" : ""}" data-arc="${esc(a.k)}">${esc(a.n)}</button>`)
      ].join("");
      rootEl.innerHTML = `
      ${renderHero(qStats, mStats, wStats)}
      ${renderMilestones(qStats, mStats)}
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">CODEX OF QUESTS · ${qStats.total} CHRONICLES</div>
            <h3 class="section-title">系列任务全录与前置指引</h3>
            <p class="section-desc">一键标记完成将自动补全缺失的前置主线，随时掌握下一段剧情篇章。</p>
          </div>
          <div class="toolbar-row">
            <span class="tag-pill tag-gold mono">已完成 ${qStats.done}/${qStats.total} (${pct}%)</span>
            <span class="tag-pill tag-indigo mono">当前可开启 ${qStats.ready}</span>
          </div>
        </div>

        <div class="spotlight-card" style="margin-bottom:18px">
          <div>
            <div class="section-kicker" style="color:var(--void-indigo)">NEXT RECOMMENDED MAIN QUEST · 下一推荐主线</div>
            ${nextMain ? `<div class="quest-name" style="font-size:20px;margin-top:2px">${esc(nextMain.name)} <span class="quest-en">(${esc(nextMain.en)})</span></div>
                 <p class="quest-desc" style="margin-top:4px">${esc(nextMain.desc || nextMain.start || "")}</p>` : '<div class="quest-name" style="font-size:19px;margin-top:2px">全部主线剧情已通关</div><p class="quest-desc">可继续推进支线与战甲系列任务，或前往铸造殿精进段位。</p>'}
          </div>
          ${nextMain ? `<button type="button" class="btn-indigo" data-complete="${esc(nextMain.id)}">标记《${esc(nextMain.name)}》完成</button>` : ""}
        </div>

        <div class="marble-panel" style="margin-bottom:18px;display:flex;flex-direction:column;gap:12px">
          <div class="toolbar-row">${arcChips}</div>
          <div class="toolbar-row">
            <input type="search" id="journeyQuestSearch" class="field-input field-search" placeholder="搜索任务中文/英文名或剧情关键词…" value="${esc(state.search)}" />
            <select id="journeyQuestStatus" class="field-select" aria-label="按任务状态过滤">
              <option value="all" ${state.status === "all" ? "selected" : ""}>全部状态</option>
              <option value="ready" ${state.status === "ready" ? "selected" : ""}>当前可开启 (${qStats.ready})</option>
              <option value="blocked" ${state.status === "blocked" ? "selected" : ""}>前置未解锁 (${qStats.blocked})</option>
              <option value="done" ${state.status === "done" ? "selected" : ""}>已完成 (${qStats.done})</option>
            </select>
            <span class="quest-en mono">共显示 ${list.length} 项</span>
          </div>
        </div>

        <div class="quest-grid">${list.map(renderQuestCard).join("") || '<div class="empty-note">当前筛选条件下无匹配系列任务。</div>'}</div>
      </section>`;
      const searchEl = rootEl.querySelector("#journeyQuestSearch");
      const onSearch = utils.debounce((val) => {
        state.search = val;
        render(rootEl);
        const next = rootEl.querySelector("#journeyQuestSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(val.length, val.length);
        }
      }, 180);
      searchEl?.addEventListener("input", (e) => onSearch(e.target.value));
      rootEl.querySelector("#journeyQuestStatus")?.addEventListener("change", (e) => {
        state.status = e.target.value;
        render(rootEl);
      });
      rootEl.onclick = (event) => {
        const jump = event.target.closest("[data-jump-hall]");
        if (jump)
          return onNavigate(jump.dataset.jumpHall);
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

  // prototypes/04-orokin-sunlit-guild/views/foundryHallView.js
  var PAGE_SIZE = 72;
  var STATE_LABELS = ["未做", "已造", "精通"];
  function createFoundryHallView(deps) {
    const { mastery, assets, utils, drawerHost, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    const state = { group: "all", status: "all", search: "", sort: "name", order: "asc", limit: PAGE_SIZE };
    let activeDrawerId = null;
    function renderDepTree(node, depth = 0) {
      if (!node || !node.children?.length) {
        return depth === 0 ? '<p class="quest-desc">无前置武器材料，可直接于铸造厂打造。</p>' : "";
      }
      return `<div class="dep-branch">${node.children.map((child) => {
        const done = child.state >= 1;
        const qty = child.count > 1 ? ` ×${child.count}` : "";
        return `<div><button type="button" class="dep-node ${done ? "is-done" : ""}" data-drawer-jump="${esc(child.item?.id || "")}"><span>${done ? "✓" : "○"}</span><span>${esc(child.item?.name || "未知材料")}${qty}</span><span class="mono" style="opacity:0.75">(${STATE_LABELS[child.state] || "未做"})</span></button>${child.children?.length && !child.cyclic ? `<div style="margin-top:6px">${renderDepTree(child, depth + 1)}</div>` : ""}</div>`;
      }).join("")}</div>`;
    }
    function closeDrawer() {
      activeDrawerId = null;
      if (drawerHost) {
        drawerHost.hidden = true;
        drawerHost.innerHTML = "";
      }
    }
    function renderDrawer() {
      if (!drawerHost || !activeDrawerId)
        return closeDrawer();
      const item = mastery.byId.get(activeDrawerId);
      if (!item)
        return closeDrawer();
      const st = mastery.getState(item.id);
      const tree = mastery.getDependencyTree(item.id);
      const usedFor = mastery.getUsedFor(item.id);
      const wikiZh = utils.safeUrl(item.wikiZh);
      const wikiEn = utils.safeUrl(item.wiki);
      const relics = Array.isArray(item.relics) ? item.relics.slice(0, 12) : [];
      drawerHost.hidden = false;
      drawerHost.innerHTML = `
      <aside class="drawer-panel" role="dialog" aria-modal="true" aria-label="${esc(item.name)} 详情">
        <div class="drawer-top">
          <div class="drawer-item-head">
            <img class="drawer-thumb" id="drawerItemImg" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" />
            <div>
              <div class="section-kicker">${esc(item.type || item.group)}</div>
              <h3 class="section-title" style="font-size:21px">${esc(item.name)}</h3>
              <div class="quest-en">${esc(item.en)} · <span class="mono">MR ${Number(item.mr || 0)}</span> · <span class="mono">${utils.formatNumber(item.points)} pts</span></div>
            </div>
          </div>
          <button type="button" class="btn-outline" id="closeDrawerBtn">关闭</button>
        </div>

        <div class="state-seg" role="group" aria-label="精通状态选择">
          ${STATE_LABELS.map((lbl, idx) => `<button type="button" class="seg-btn ${st === idx ? `is-on-${idx}` : ""}" data-drawer-state="${idx}">${lbl}</button>`).join("")}
        </div>

        ${item.desc ? `<p class="quest-desc">${esc(item.desc)}</p>` : ""}

        <div class="marble-panel" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div><div class="plaque-label">获取来源</div><div style="font-weight:600;font-size:13px">${esc((item.src || []).join(" / ") || (item.prime ? "虚空遗物" : "星图 / 氏族"))}</div></div>
          <div><div class="plaque-label">铸造 / 商城参考</div><div class="mono" style="font-weight:600;font-size:13px">${item.build ? `${utils.formatNumber(item.build)} 星币` : "—"}${item.market ? ` · ${item.market}P` : ""}</div></div>
          ${item.acq ? `<div style="grid-column:1/-1"><div class="plaque-label">获取与掉落途径</div><div style="font-size:12.5px;color:var(--ink-bronze)">${esc(item.acq)}</div></div>` : ""}
        </div>

        ${relics.length ? `<div><div class="plaque-label" style="margin-bottom:6px">关联虚空遗物 ${item.vaulted ? "(已入库)" : ""}</div><div class="toolbar-row" style="gap:6px">${relics.map((r) => `<span class="tag-pill mono">${esc(r[0])} ${esc(r[1])}</span>`).join("")}</div></div>` : ""}

        <div>
          <div class="section-kicker" style="margin-bottom:6px">CRAFTING DEPENDENCIES · 制作依赖树</div>
          ${renderDepTree(tree)}
        </div>

        <div>
          <div class="section-kicker" style="margin-bottom:6px">USED FOR CRAFTING · 用于制作反查</div>
          ${usedFor.length ? `<p class="quest-en" style="margin:0 0 8px">该装备是以下武器的前置材料，建议先升满精通再消耗：</p>
               <div class="toolbar-row" style="gap:6px">${usedFor.map((u) => `<button type="button" class="dep-node ${u.state === 2 ? "is-done" : ""}" data-drawer-jump="${esc(u.item.id)}">${esc(u.item.name)}${u.count > 1 ? ` ×${u.count}` : ""} (${STATE_LABELS[u.state] || "未做"})</button>`).join("")}</div>` : '<p class="quest-desc">暂无其他装备需要消耗此武器作为制作材料。</p>'}
        </div>

        <div class="toolbar-row" style="margin-top:auto;padding-top:12px;border-top:1px dashed var(--gold-line);justify-content:flex-end">
          ${wikiZh ? `<a class="btn-outline" href="${esc(wikiZh)}" target="_blank" rel="noopener noreferrer">灰机中文维基 ↗</a>` : ""}
          ${wikiEn ? `<a class="btn-outline" href="${esc(wikiEn)}" target="_blank" rel="noopener noreferrer">Warframe Wiki ↗</a>` : ""}
        </div>
      </aside>`;
      const img = drawerHost.querySelector("#drawerItemImg");
      if (img)
        assets.attachFallback(img, item);
    }
    drawerHost?.addEventListener("click", (event) => {
      if (event.target === drawerHost || event.target.closest("#closeDrawerBtn"))
        return closeDrawer();
      const stBtn = event.target.closest("[data-drawer-state]");
      if (stBtn && activeDrawerId) {
        mastery.setState(activeDrawerId, Number(stBtn.dataset.drawerState));
        onStateChanged();
        return renderDrawer();
      }
      const jump = event.target.closest("[data-drawer-jump]");
      if (jump && jump.dataset.drawerJump) {
        activeDrawerId = jump.dataset.drawerJump;
        renderDrawer();
      }
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && activeDrawerId)
        closeDrawer();
    });
    function renderCard(item) {
      const st = mastery.getState(item.id);
      const missing = mastery.getMissingDependencies(item.id);
      return `
      <article class="item-card state-${st}">
        <div class="item-main-hit" data-open-drawer="${esc(item.id)}">
          <img class="item-thumb" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" loading="lazy" data-foundry-img="${esc(item.id)}" />
          <div class="item-info">
            <div class="item-title" title="${esc(item.name)}">${esc(item.name)}</div>
            <div class="item-meta">
              <span class="mono">MR ${Number(item.mr || 0)}</span>
              <span class="mono">${utils.formatNumber(item.points)}pts</span>
              ${item.prime ? '<span class="tag-pill tag-gold">Prime</span>' : ""}
              ${item.vaulted ? '<span class="tag-pill tag-terra">入库</span>' : ""}
            </div>
            ${missing.length ? `<div class="item-meta" style="color:var(--terracotta)">缺前置材料 ${missing.length} 项</div>` : ""}
          </div>
        </div>
        <button type="button" class="state-cycle-btn is-s${st}" data-cycle-id="${esc(item.id)}" title="点击循环切换 未做 / 已造 / 精通">${STATE_LABELS[st]}</button>
      </article>`;
    }
    function render(rootEl) {
      const stats = mastery.getStats();
      const gStats = mastery.getGroupStats();
      const rows = mastery.query({ group: state.group, status: state.status, search: state.search, sort: state.sort, order: state.order });
      const visible = rows.slice(0, state.limit);
      const pct = stats.total ? (stats.mastered / stats.total * 100).toFixed(1) : "0.0";
      const chips = [
        `<button type="button" class="chip-btn ${state.group === "all" ? "is-active" : ""}" data-group="all">全部军械 (${stats.total})</button>`,
        ...mastery.groups.map((g) => {
          const gs = gStats[g.k] || { mastered: 0, total: 0 };
          return `<button type="button" class="chip-btn ${state.group === g.k ? "is-active" : ""}" data-group="${esc(g.k)}">${esc(g.n)} <span class="mono">${gs.mastered}/${gs.total}</span></button>`;
        })
      ].join("");
      rootEl.innerHTML = `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">HALL II · OROKIN FOUNDRY ARCHIVE</div>
            <h2 class="section-title">铸造殿 · 军械库精通与依赖档案</h2>
            <p class="section-desc">点击右侧徽章循环切换「未做 / 已造 / 精通」；点击装备展开侧滑典藏抽屉查看制作依赖树与反查。</p>
          </div>
          <div class="toolbar-row">
            <span class="tag-pill tag-gold mono">${esc(stats.mrLabel)} · 精通 ${stats.mastered}/${stats.total} (${pct}%)</span>
            <span class="tag-pill tag-indigo mono">距下段位 ${utils.formatNumber(stats.nextMrRemaining)} pts</span>
          </div>
        </div>
        <div class="gold-track" style="margin-bottom:16px"><div class="gold-fill" style="width:${pct}%"></div></div>
        <div class="marble-panel" style="display:flex;flex-direction:column;gap:12px;margin-bottom:18px">
          <div class="toolbar-row">${chips}</div>
          <div class="toolbar-row">
            <input type="search" id="foundrySearch" class="field-input field-search" placeholder="搜索 824 件装备的中英文名、分类或持有者…" value="${esc(state.search)}" />
            <select id="foundryStatus" class="field-select" aria-label="按精通状态筛选">
              <option value="all" ${state.status === "all" ? "selected" : ""}>全部状态</option>
              <option value="untouched" ${state.status === "untouched" ? "selected" : ""}>未做</option>
              <option value="built" ${state.status === "built" ? "selected" : ""}>已造未精通</option>
              <option value="mastered" ${state.status === "mastered" ? "selected" : ""}>已精通</option>
              <option value="notMastered" ${state.status === "notMastered" ? "selected" : ""}>未精通</option>
              <option value="craftable" ${state.status === "craftable" ? "selected" : ""}>无前置可直造</option>
              <option value="needsDependency" ${state.status === "needsDependency" ? "selected" : ""}>缺少前置材料</option>
            </select>
            <select id="foundrySort" class="field-select" aria-label="排序字段">
              <option value="name" ${state.sort === "name" ? "selected" : ""}>按名称</option>
              <option value="mr" ${state.sort === "mr" ? "selected" : ""}>按段位需求</option>
              <option value="points" ${state.sort === "points" ? "selected" : ""}>按精通点数</option>
              <option value="state" ${state.sort === "state" ? "selected" : ""}>按完成状态</option>
              <option value="dependencies" ${state.sort === "dependencies" ? "selected" : ""}>按前置数量</option>
            </select>
            <button type="button" class="btn-outline" id="foundryOrderBtn">${state.order === "asc" ? "升序 ↑" : "降序 ↓"}</button>
            <span class="quest-en mono">匹配 ${rows.length} 件</span>
          </div>
        </div>
        <div class="foundry-grid">${visible.map(renderCard).join("") || '<div class="empty-note">未找到符合条件的军械装备。</div>'}</div>
        ${rows.length > visible.length ? `<div class="load-more-row"><button type="button" class="btn-gold" id="foundryMoreBtn">继续展开 (${visible.length} / ${rows.length})</button><button type="button" class="btn-outline" id="foundryAllBtn">显示全部</button></div>` : ""}
      </section>`;
      rootEl.querySelectorAll("img[data-foundry-img]").forEach((img) => {
        assets.attachFallback(img, mastery.byId.get(img.dataset.foundryImg) || img.alt);
      });
      const searchEl = rootEl.querySelector("#foundrySearch");
      const onSearch = utils.debounce((val) => {
        state.search = val;
        state.limit = PAGE_SIZE;
        render(rootEl);
        const next = rootEl.querySelector("#foundrySearch");
        if (next) {
          next.focus();
          next.setSelectionRange(val.length, val.length);
        }
      }, 180);
      searchEl?.addEventListener("input", (e) => onSearch(e.target.value));
      rootEl.querySelector("#foundryStatus")?.addEventListener("change", (e) => {
        state.status = e.target.value;
        state.limit = PAGE_SIZE;
        render(rootEl);
      });
      rootEl.querySelector("#foundrySort")?.addEventListener("change", (e) => {
        state.sort = e.target.value;
        render(rootEl);
      });
      rootEl.onclick = (event) => {
        const gBtn = event.target.closest("[data-group]");
        if (gBtn) {
          state.group = gBtn.dataset.group;
          state.limit = PAGE_SIZE;
          return render(rootEl);
        }
        const cyc = event.target.closest("[data-cycle-id]");
        if (cyc) {
          mastery.cycleState(cyc.dataset.cycleId);
          return onStateChanged();
        }
        const openHit = event.target.closest("[data-open-drawer]");
        if (openHit) {
          activeDrawerId = openHit.dataset.openDrawer;
          return renderDrawer();
        }
        if (event.target.closest("#foundryOrderBtn")) {
          state.order = state.order === "asc" ? "desc" : "asc";
          return render(rootEl);
        }
        if (event.target.closest("#foundryMoreBtn")) {
          state.limit += PAGE_SIZE;
          return render(rootEl);
        }
        if (event.target.closest("#foundryAllBtn")) {
          state.limit = rows.length;
          return render(rootEl);
        }
      };
    }
    return { render };
  }

  // prototypes/04-orokin-sunlit-guild/views/bazaarHallView.js
  var JUNK_PAGE = 60;
  function createBazaarHallView(deps) {
    const { market, assets, utils } = deps;
    const esc = utils.escapeHtml;
    const state = {
      tier: "all",
      junkSearch: "",
      junkSort: "dpp",
      junkOrder: "desc",
      limit: JUNK_PAGE,
      rateInput: "",
      verdict: "tradable",
      baroSearch: ""
    };
    function baroSeconds(baro) {
      const target = baro?.active ? baro.expiry : baro?.activation;
      const ms = target ? Date.parse(target) - Date.now() : NaN;
      return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
    }
    function renderHero(baro, junk, cmp, goldRate) {
      const heroImg = utils.safeUrl(assets.resolveGenerated("hero-solaris-bazaar"));
      const rem = baroSeconds(baro);
      return `
      <section class="sanctuary-hero">
        <div class="hero-bg" style="background-image:url('${esc(heroImg)}')"></div>
        <div class="hero-veil"></div>
        <div class="hero-body">
          <div>
            <div class="section-kicker">HALL III · VOID BAZAAR &amp; BARO LEDGER</div>
            <h2 class="hero-title">虚空市集 · Prime 行情与巴罗比价</h2>
            <p class="hero-lead">汇集 605 件 Prime 部件五档杜卡德行情与虚空商人实时库存，一键套用金垃圾参考汇率，精准判定杜卡德与白金最优解。</p>
            <div class="toolbar-row">
              <a class="btn-gold" href="#bazaarJunkSection">Prime 垃圾五档行情</a>
              <a class="btn-outline" href="#bazaarBaroSection">巴罗自定义汇率比价</a>
            </div>
          </div>
          <div class="hero-kpi-grid">
            <div class="hero-kpi"><div class="hero-kpi-label">巴罗驻地</div><div class="hero-kpi-val" style="font-size:14.5px">${esc(baro?.location || "虚空旅途中")}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">${baro?.active ? "距离离场" : "距离抵达"}</div><div class="hero-kpi-val mono" data-baro-countdown>${rem != null ? esc(utils.formatCountdown(rem)) : "快照模式"}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">金垃圾参考汇率</div><div class="hero-kpi-val mono">${goldRate ? `${utils.formatNumber(goldRate, 2)} 杜/P` : "—"}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">巴罗币买更省</div><div class="hero-kpi-val mono" style="color:var(--void-indigo)">${cmp.summary.coin} / ${cmp.rows.length} 件</div></div>
          </div>
        </div>
      </section>`;
    }
    function renderJunkSection(junk) {
      const tiers = junk?.tiers || [];
      const filtered = market.filterJunk(junk, {
        tier: state.tier,
        search: state.junkSearch,
        sort: state.junkSort,
        order: state.junkOrder
      });
      const visible = filtered.items.slice(0, state.limit);
      const tierCards = tiers.map((t) => `
      <button type="button" class="tier-card ${state.tier === t.key ? "is-active" : ""}" data-junk-tier="${esc(t.key)}">
        <div class="toolbar-row" style="justify-content:space-between">
          <strong style="font-family:var(--font-serif);font-size:16px">${esc(t.name)}</strong>
          <span class="tag-pill tag-gold mono">${t.ducats} 杜</span>
        </div>
        <div class="tier-price mono">${utils.formatNumber(t.refPrice, 2)} P</div>
        <div class="quest-en mono">最低 ${utils.formatNumber(t.lowPrice, 2)}P · ${t.total} 件</div>
      </button>`).join("");
      const rowsHtml = visible.map((it) => `
      <tr>
        <td><div class="table-item"><img class="table-thumb" src="${esc(assets.resolveMarketIcon(it))}" alt="${esc(it.zh || it.en)}" loading="lazy" data-mkt-img /><div><div style="font-weight:600">${esc(it.zh || it.en)}</div><div class="quest-en">${esc(it.en)}</div></div></div></td>
        <td class="mono">${utils.formatNumber(it.ducats)}</td>
        <td class="mono">${utils.formatNumber(it.median, 1)} P</td>
        <td class="mono">${utils.formatNumber(it.wa, 2)} P</td>
        <td class="mono" style="font-weight:700;color:var(--gold-deep)">${utils.formatNumber(it.dpp, 2)}</td>
        <td class="mono">${utils.formatNumber(it.volume)}</td>
      </tr>`).join("");
      return `
      <section class="orokin-card" id="bazaarJunkSection">
        <div class="section-head">
          <div>
            <div class="section-kicker">PRIME JUNK VALUATION · ${junk?.items?.length || 0} PARTS</div>
            <h3 class="section-title">Prime 垃圾五档鎏金行情</h3>
          </div>
          <span class="tag-pill tag-gold mono">匹配 ${filtered.visibleCount} 件</span>
        </div>
        <div class="tier-grid" style="margin-bottom:16px">${tierCards}</div>
        <div class="marble-panel" style="margin-bottom:16px">
          <div class="toolbar-row">
            <button type="button" class="chip-btn ${state.tier === "all" ? "is-active" : ""}" data-junk-tier="all">全部五档 (${junk?.items?.length || 0})</button>
            <input type="search" id="bazaarJunkSearch" class="field-input field-search" placeholder="搜索 Prime 部件中英文名…" value="${esc(state.junkSearch)}" />
            <select id="bazaarJunkSort" class="field-select" aria-label="垃圾排序">
              <option value="dpp" ${state.junkSort === "dpp" ? "selected" : ""}>按 杜/白金比</option>
              <option value="median" ${state.junkSort === "median" ? "selected" : ""}>按中位价</option>
              <option value="wa" ${state.junkSort === "wa" ? "selected" : ""}>按加权均价</option>
              <option value="volume" ${state.junkSort === "volume" ? "selected" : ""}>按日成交量</option>
              <option value="ducats" ${state.junkSort === "ducats" ? "selected" : ""}>按杜卡德</option>
              <option value="name" ${state.junkSort === "name" ? "selected" : ""}>按名称</option>
            </select>
            <button type="button" class="btn-outline" id="bazaarJunkOrder">${state.junkOrder === "desc" ? "降序 ↓" : "升序 ↑"}</button>
          </div>
        </div>
        <div class="codex-table-wrap">
          <table class="codex-table">
            <thead><tr><th>Prime 部件</th><th>杜卡德</th><th>中位价</th><th>加权均价</th><th>杜/P 效率</th><th>日成交</th></tr></thead>
            <tbody>${rowsHtml || '<tr><td colspan="6" class="empty-note">无匹配 Prime 垃圾条目</td></tr>'}</tbody>
          </table>
        </div>
        ${filtered.visibleCount > visible.length ? `<div class="load-more-row"><button type="button" class="btn-gold" id="bazaarMoreBtn">加载更多 (${visible.length}/${filtered.visibleCount})</button><button type="button" class="btn-outline" id="bazaarAllBtn">展开全部</button></div>` : ""}
      </section>`;
    }
    function renderBaroSection(cmp, goldRate) {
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
        <td><div class="table-item"><img class="table-thumb" src="${esc(assets.resolveMarketIcon(r))}" alt="${esc(r.zh || r.en)}" loading="lazy" data-mkt-img /><div><div style="font-weight:600">${esc(r.zh || r.en)}${r.tradable ? ' <span class="verdict-badge verdict-coin" style="font-size:10px;padding:1px 6px">可交易</span>' : ""}</div><div class="quest-en">${esc(r.en || "")}${r.marketNote ? ` · ${esc(r.marketNote)}` : ""}</div></div></div></td>
        <td class="mono">${utils.formatNumber(r.ducats)}</td>
        <td class="mono">${utils.formatNumber(r.credits)}</td>
        <td class="mono">${r.platCost != null ? `${utils.formatNumber(r.platCost, 1)} P` : "—"}</td>
        <td class="mono">${r.coinCost != null ? `${utils.formatNumber(r.coinCost, 1)} P` : "—"}</td>
        <td class="mono" style="font-weight:600">${r.criticalRate != null ? `${utils.formatNumber(r.criticalRate, 2)} 杜/P` : "—"}</td>
        <td><span class="verdict-badge verdict-${esc(r.conclusion)}">${esc(r.conclusionLabel)}</span>${wfmHref ? ` <a class="btn-outline" style="padding:2px 7px;font-size:11px;margin-left:4px;text-decoration:none" href="${esc(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ""}</td>
      </tr>`;
      }).join("");
      return `
      <section class="orokin-card" id="bazaarBaroSection">
        <div class="section-head">
          <div>
            <div class="section-kicker">BARO KI'TEER EXCHANGE COMPARISON</div>
            <h3 class="section-title">虚空奸商自定义汇率比价表</h3>
            <p class="section-desc">当您的杜卡德换取汇率高于「临界汇率」时，使用杜卡德币买更省；反之直接市场收白金更划算。</p>
          </div>
          <div class="toolbar-row">
            <span class="verdict-badge verdict-coin mono">币买更省 ${cmp.summary.coin}</span>
            <span class="verdict-badge verdict-plat mono">白金更省 ${cmp.summary.plat}</span>
            <span class="verdict-badge verdict-unknown mono">不可交易 ${cmp.summary.unknown}</span>
          </div>
        </div>
        <div class="marble-panel" style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px">
          <div class="toolbar-row">
            <img src="${esc(assets.resolveIcon("ducat-coin"))}" alt="" width="20" height="20" />
            <label for="bazaarRateInput" style="font-weight:600;font-size:13px">自定义汇率 (杜卡德/白金)：</label>
            <input type="number" step="0.1" min="0.5" id="bazaarRateInput" class="field-input mono" style="width:120px" placeholder="${esc(String(goldRate || 7.5))}" value="${esc(state.rateInput)}" />
            <button type="button" class="btn-indigo" id="applyGoldRateBtn">一键套用金垃圾汇率 (${goldRate ? utils.formatNumber(goldRate, 2) : "—"})</button>
            <span class="quest-en mono">当前生效：${cmp.rate ? `${utils.formatNumber(cmp.rate, 2)} 杜/P` : "未设定"}</span>
          </div>
          <div class="toolbar-row">
            <input type="search" id="bazaarBaroSearch" class="field-input field-search" placeholder="搜索巴罗库存商品…" value="${esc(state.baroSearch)}" />
            <select id="bazaarVerdictSelect" class="field-select" aria-label="筛选比价结论">
              <option value="tradable" ${state.verdict === "tradable" ? "selected" : ""}>仅看可交易 (${cmp.summary.tradable})</option>
              <option value="coin" ${state.verdict === "coin" ? "selected" : ""}>仅看币买更省 (${cmp.summary.coin})</option>
              <option value="plat" ${state.verdict === "plat" ? "selected" : ""}>仅看白金更省 (${cmp.summary.plat})</option>
              <option value="all" ${state.verdict === "all" ? "selected" : ""}>全部库存 (${cmp.rows.length})</option>
              <option value="unknown" ${state.verdict === "unknown" ? "selected" : ""}>不可交易外观 (${cmp.summary.unknown})</option>
            </select>
          </div>
        </div>
        <div class="codex-table-wrap">
          <table class="codex-table">
            <thead><tr><th>巴罗商品</th><th>杜卡德</th><th>星币</th><th>市场最低</th><th>折合白金</th><th>临界汇率</th><th>比价判定</th></tr></thead>
            <tbody>${rowsHtml || '<tr><td colspan="7" class="empty-note">无匹配奸商商品</td></tr>'}</tbody>
          </table>
        </div>
      </section>`;
    }
    function render(rootEl) {
      const junk = market.getJunkSnapshot();
      const baro = market.getBaroSnapshot();
      const goldRate = market.suggestedRate(junk);
      const cmp = market.compareBaro(baro, { rate: state.rateInput || null, junkSnapshot: junk, auto: !state.rateInput });
      rootEl.innerHTML = `${renderHero(baro, junk, cmp, goldRate)}${renderBaroSection(cmp, goldRate)}${renderJunkSection(junk)}`;
      rootEl.querySelectorAll("img[data-mkt-img]").forEach((img) => assets.attachFallback(img, "Aurelia"));
      const bindInput = (sel, key, reset = false) => {
        const el = rootEl.querySelector(sel);
        const deb = utils.debounce((v) => {
          state[key] = v;
          if (reset)
            state.limit = JUNK_PAGE;
          render(rootEl);
          const next = rootEl.querySelector(sel);
          if (next) {
            next.focus();
            try {
              next.setSelectionRange(v.length, v.length);
            } catch {}
          }
        }, 180);
        el?.addEventListener("input", (e) => deb(e.target.value));
      };
      bindInput("#bazaarJunkSearch", "junkSearch", true);
      bindInput("#bazaarBaroSearch", "baroSearch");
      bindInput("#bazaarRateInput", "rateInput");
      rootEl.querySelector("#bazaarJunkSort")?.addEventListener("change", (e) => {
        state.junkSort = e.target.value;
        render(rootEl);
      });
      rootEl.querySelector("#bazaarVerdictSelect")?.addEventListener("change", (e) => {
        state.verdict = e.target.value;
        render(rootEl);
      });
      rootEl.onclick = (event) => {
        const tBtn = event.target.closest("[data-junk-tier]");
        if (tBtn) {
          state.tier = tBtn.dataset.junkTier;
          state.limit = JUNK_PAGE;
          return render(rootEl);
        }
        if (event.target.closest("#bazaarJunkOrder")) {
          state.junkOrder = state.junkOrder === "desc" ? "asc" : "desc";
          return render(rootEl);
        }
        if (event.target.closest("#bazaarMoreBtn")) {
          state.limit += JUNK_PAGE;
          return render(rootEl);
        }
        if (event.target.closest("#bazaarAllBtn")) {
          state.limit = junk?.items?.length || 999;
          return render(rootEl);
        }
        if (event.target.closest("#applyGoldRateBtn")) {
          state.rateInput = goldRate ? String(goldRate) : "";
          return render(rootEl);
        }
      };
    }
    function tick(rootEl) {
      const el = rootEl.querySelector("[data-baro-countdown]");
      const rem = baroSeconds(market.getBaroSnapshot());
      if (el && rem != null)
        el.textContent = utils.formatCountdown(rem);
    }
    return { render, tick };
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

  // prototypes/04-orokin-sunlit-guild/views/observatoryHallView.js
  var REALMS = [
    { key: "cetus", icon: "cetus-sun", subtitle: "地球 · 夜灵平野", coolStates: new Set(["night"]) },
    { key: "vallis", icon: "vallis-thermia", subtitle: "金星 · 福尔图娜", coolStates: new Set(["cold"]) },
    { key: "cambion", icon: "deimos-wyrm", subtitle: "火卫二 · 魔胎之境", coolStates: new Set(["vome"]) },
    { key: "duviri", icon: "duviri-spiral", subtitle: "虚空 · 心境螺旋", coolStates: new Set(["sorrow", "fear", "envy"]) }
  ];
  var DIAL_CIRC = 2 * Math.PI * 52;
  function createObservatoryHallView(deps) {
    const { worldState, weekly, news, bounties, assets, utils, getSnapshot, onRefresh, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    const brief = news.getVersionBrief();
    const bountyBoard = createBountyBoardComponent({ bounties, assets, utils });
    let lastCycleSig = "";
    function weeklyResetSeconds(snap) {
      const ms = snap?.nextResetAt ? Date.parse(snap.nextResetAt) - Date.now() : NaN;
      return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
    }
    function renderAstrolabes(cycles, ws) {
      lastCycleSig = REALMS.map((r) => cycles[r.key]?.state || "").join("|");
      const dials = REALMS.map(({ key, icon, subtitle, coolStates }) => {
        const c = cycles[key];
        const isCool = coolStates.has(c?.state);
        const offset = DIAL_CIRC * (1 - (c?.progress || 0));
        return `
        <article class="astrolabe-card">
          <div class="toolbar-row" style="justify-content:center;gap:6px">
            <img src="${esc(assets.resolveIcon(icon))}" alt="${esc(c?.name || key)}" width="22" height="22" />
            <strong style="font-family:var(--font-serif);font-size:17px">${esc(c?.name || key)}</strong>
          </div>
          <div class="quest-en">${esc(subtitle)}</div>
          <div class="dial-wrap">
            <svg class="dial-svg" viewBox="0 0 126 126" aria-hidden="true">
              <circle class="dial-track" cx="63" cy="63" r="52" />
              <circle class="dial-arc ${isCool ? "is-indigo" : ""}" data-obs-arc="${esc(key)}" cx="63" cy="63" r="52" stroke-dasharray="${DIAL_CIRC.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" />
            </svg>
            <div class="dial-core">
              <span class="tag-pill ${isCool ? "tag-indigo" : "tag-gold"}">${esc(c?.label || "—")}</span>
              <span class="dial-timer mono" data-obs-timer="${esc(key)}">${esc(utils.formatCountdown(c?.remainingSeconds))}</span>
            </div>
          </div>
          <div class="quest-en mono">进度 ${Math.round((c?.progress || 0) * 100)}%</div>
        </article>`;
      }).join("");
      return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">HALL IV · CELESTIAL OBSERVATORY</div>
            <h2 class="section-title">星象厅 · 四界开放世界星象时钟仪</h2>
            <p class="section-desc">按确定性星历实时演算希图斯、奥布山谷、魔胎之境与双衍王境昼夜冷暖螺旋，每秒同步跳动。</p>
          </div>
          <span class="tag-pill ${ws?.offline ? "tag-indigo" : "tag-jade"}">${ws?.offline ? "确定性离线星历" : "实时 API 同步"}</span>
        </div>
        <div class="astrolabe-grid">${dials}</div>
      </section>`;
    }
    function renderWeeklySection(wSnap) {
      const pct = wSnap.total ? Math.round(wSnap.completed / wSnap.total * 100) : 0;
      const rem = weeklyResetSeconds(wSnap);
      const itemsHtml = wSnap.tasks.map((t) => `
      <button type="button" class="weekly-row ${t.done ? "is-done" : ""}" data-weekly-toggle="${esc(t.id)}" aria-pressed="${t.done ? "true" : "false"}">
        <span class="weekly-box" aria-hidden="true">${t.done ? "✓" : ""}</span>
        <span>
          <strong style="display:block;font-size:14px">${esc(t.title)}</strong>
          <span class="quest-en">${esc(t.description)}</span>
        </span>
      </button>`).join("");
      return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">WEEKLY SANCTUARY RITUALS · ${esc(wSnap.weekKey)}</div>
            <h3 class="section-title">本周必做清单（8 项核心周常）</h3>
            <p class="section-desc">每周一 UTC 0:00 自动归档并重置，随时勾选记录本周高收益奖励进度。</p>
          </div>
          <div class="toolbar-row">
            <span class="tag-pill tag-gold mono">已完成 ${wSnap.completed} / ${wSnap.total} (${pct}%)</span>
            <span class="tag-pill tag-indigo mono">距周一 UTC 0:00 重置：<strong data-weekly-countdown>${rem != null ? esc(utils.formatCountdown(rem)) : "--:--:--"}</strong></span>
          </div>
        </div>
        <div class="gold-track" style="margin-bottom:16px"><div class="gold-fill indigo-fill" style="width:${pct}%"></div></div>
        <div class="weekly-grid">${itemsHtml}</div>
      </section>`;
    }
    function renderDispatchSection(ws) {
      const sortie = ws?.sortie;
      const archon = ws?.archonHunt;
      const fissures = ws?.fissures?.active || [];
      const renderMissions = (list = []) => list.length ? `<ul class="milestone-tasks" style="margin-top:8px">${list.map((m) => `<li><strong>${esc(m.mission || m.missionType || "任务")}</strong> · ${esc(m.node || "未知节点")}${m.modifier ? ` (${esc(m.modifier)})` : ""}</li>`).join("")}</ul>` : '<p class="quest-desc" style="margin-top:8px">当前为离线静态快照，连接本地 Python 服务后可同步今日具体节点与词条。</p>';
      return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">SOL SYSTEM DISPATCH · SORTIE · ARCHON · FISSURES</div>
            <h3 class="section-title">突击、执刑官猎杀与虚空裂缝摘要</h3>
          </div>
          <span class="tag-pill tag-gold">${esc(brief.version)} · ${esc(brief.updatedAt)}</span>
        </div>
        <div class="dispatch-grid">
          <article class="marble-panel">
            <div class="toolbar-row" style="justify-content:space-between">
              <strong style="font-family:var(--font-serif);font-size:17px">每日突击 · Sortie</strong>
              <span class="tag-pill ${sortie?.active ? "tag-jade" : ""}">${esc(sortie?.boss || "离线待连")}</span>
            </div>
            ${renderMissions(sortie?.missions)}
          </article>
          <article class="marble-panel">
            <div class="toolbar-row" style="justify-content:space-between">
              <strong style="font-family:var(--font-serif);font-size:17px">执刑官猎杀 · Archon</strong>
              <span class="tag-pill ${archon?.active ? "tag-terra" : ""}">${esc(archon?.boss || "离线待连")}</span>
            </div>
            ${renderMissions(archon?.missions)}
          </article>
          <article class="marble-panel">
            <div class="toolbar-row" style="justify-content:space-between">
              <strong style="font-family:var(--font-serif);font-size:17px">活跃虚空裂缝</strong>
              <span class="tag-pill tag-indigo mono">${ws?.fissures?.count || 0} 处</span>
            </div>
            ${fissures.length ? `<ul class="milestone-tasks" style="margin-top:8px">${fissures.slice(0, 5).map((f) => `<li><strong>${esc(f.mission || "裂缝")}</strong> · ${esc(f.node || "")}${f.hard ? " [钢铁]" : ""}</li>`).join("")}</ul>` : `<p class="quest-desc" style="margin-top:8px">${esc((ws?.notices || [])[0] || "连接本地服务后可实时拉取活跃虚空裂缝列表。")}</p>`}
          </article>
        </div>
      </section>`;
    }
    function render(rootEl) {
      const cycles = worldState.getCycles();
      const ws = getSnapshot()?.worldState || null;
      const wSnap = weekly.getSnapshot();
      rootEl.innerHTML = `${renderAstrolabes(cycles, ws)}<div id="obsBountySlot"></div>${renderWeeklySection(wSnap)}${renderDispatchSection(ws)}`;
      const bountySlot = rootEl.querySelector("#obsBountySlot");
      if (bountySlot)
        bountyBoard.render(bountySlot, { onRefresh });
      rootEl.onclick = (event) => {
        const btn = event.target.closest("[data-weekly-toggle]");
        if (btn) {
          weekly.toggle(btn.dataset.weeklyToggle);
          onStateChanged();
        }
      };
    }
    function tick(rootEl) {
      const cycles = worldState.getCycles();
      if (REALMS.map((r) => cycles[r.key]?.state || "").join("|") !== lastCycleSig)
        return render(rootEl);
      for (const { key } of REALMS) {
        const c = cycles[key];
        const tEl = rootEl.querySelector(`[data-obs-timer="${key}"]`);
        const aEl = rootEl.querySelector(`[data-obs-arc="${key}"]`);
        if (tEl && c)
          tEl.textContent = utils.formatCountdown(c.remainingSeconds);
        if (aEl && c)
          aEl.setAttribute("stroke-dashoffset", (DIAL_CIRC * (1 - (c.progress || 0))).toFixed(1));
      }
      const wEl = rootEl.querySelector("[data-weekly-countdown]");
      const rem = weeklyResetSeconds(weekly.getSnapshot());
      if (wEl && rem != null)
        wEl.textContent = utils.formatCountdown(rem);
      bountyBoard.tick(rootEl.querySelector("#obsBountySlot"));
    }
    return { render, tick };
  }

  // prototypes/04-orokin-sunlit-guild/views/galleryHallView.js
  function createGalleryHallView(deps) {
    const { assets, news, mastery, quests, utils, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    const catalog = assets.get3dCatalog();
    const builds = news.getPopularBuilds();
    let selectedId = catalog[0]?.id || "void-relic";
    let viewMode = "render";
    let tipCategory = "all";
    let vaultNotice = "";
    function findFrame(name) {
      return mastery.items.find((it) => it.name === name || it.en === name) || null;
    }
    function render3dExhibit() {
      const active = catalog.find((m) => m.id === selectedId) || catalog[0];
      if (!active) {
        return '<section class="orokin-card"><p class="empty-note">暂未加载到 3D 器物典藏目录。</p></section>';
      }
      const st = active.stats || {};
      const isBp = viewMode === "blueprint";
      const mediaUrl = utils.safeUrl(isBp ? active.blueprintUrl : active.previewUrl) || assets.resolveIcon("solrelay-mark");
      const glbUrl = utils.safeUrl(active.glbUrl);
      const partBadges = Object.entries(st.partStats || {}).slice(0, 8).map(([name, info]) => `
      <span class="tag-pill mono">${esc(name)} · ${utils.formatNumber(info.faces)}面</span>`).join("");
      return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">HALL V · SCULTA 3D OROKIN TREASURY</div>
            <h2 class="section-title">典藏馆 · 暖金 3D 器物大展台</h2>
            <p class="section-desc">收录 3 件 Sculta 精密建模的奥罗金暖金圣物，支持实景渲染与工程三视图蓝图切换及原模 GLB 下载。</p>
          </div>
          <div class="toolbar-row">
            ${catalog.map((m) => `<button type="button" class="chip-btn ${m.id === active.id ? "is-active" : ""}" data-exhibit-id="${esc(m.id)}">${esc(m.nameZh)}</button>`).join("")}
          </div>
        </div>

        <div class="exhibit-layout">
          <div class="exhibit-stage ${isBp ? "is-blueprint" : ""}">
            <img class="exhibit-img" id="galleryExhibitImg" src="${esc(mediaUrl)}" alt="${esc(active.nameZh)}" />
            <div class="toolbar-row" style="position:absolute;top:14px;left:14px;right:14px;justify-content:space-between">
              <span class="tag-pill ${isBp ? "tag-indigo" : "tag-gold"}">${isBp ? "工程三视图蓝图 · SVG" : "暖金实景渲染 · PNG"}</span>
              <div class="toolbar-row" style="gap:6px">
                <button type="button" class="${!isBp ? "btn-gold" : "btn-outline"}" data-exhibit-mode="render">渲染图</button>
                <button type="button" class="${isBp ? "btn-indigo" : "btn-outline"}" data-exhibit-mode="blueprint">工程三视图蓝图</button>
              </div>
            </div>
          </div>

          <div class="marble-panel" style="display:flex;flex-direction:column;justify-content:space-between">
            <div>
              <div class="toolbar-row" style="justify-content:space-between">
                <span class="section-kicker">${esc(active.category || "Orokin Artifact")}</span>
                <span class="tag-pill ${st.watertight ? "tag-jade" : "tag-terra"}">${st.watertight && !st.nonManifoldEdges ? "水密流形 · 零破面 ✓" : "非水密"}</span>
              </div>
              <h3 class="section-title" style="font-size:23px;margin-top:4px">${esc(active.nameZh)}</h3>
              <div class="quest-en" style="margin-bottom:10px">${esc(active.nameEn)}</div>
              <p class="quest-desc">${esc(active.desc)}</p>

              <div class="plaque-grid">
                <div class="plaque-cell"><div class="plaque-label">顶点数量 (Vertices)</div><div class="plaque-val mono">${utils.formatNumber(st.vertices)}</div></div>
                <div class="plaque-cell"><div class="plaque-label">多边形面数 (Faces)</div><div class="plaque-val mono">${utils.formatNumber(st.faces)}</div></div>
                <div class="plaque-cell"><div class="plaque-label">三角面 / 部件数</div><div class="plaque-val mono">${utils.formatNumber(st.triangles)} / ${utils.formatNumber(st.parts)} 件</div></div>
                <div class="plaque-cell"><div class="plaque-label">水密工艺检验</div><div class="plaque-val mono" style="color:var(--void-indigo)">${st.watertight ? "PASS · 0 边界边" : "待检验"}</div></div>
              </div>

              ${partBadges ? `<div><div class="plaque-label" style="margin-bottom:6px">结构分件铭牌</div><div class="toolbar-row" style="gap:6px">${partBadges}</div></div>` : ""}
            </div>

            <div class="toolbar-row" style="margin-top:16px;padding-top:12px;border-top:1px dashed var(--gold-line);justify-content:space-between">
              <span class="quest-en mono">格式：glTF Binary (.glb)</span>
              ${glbUrl ? `<a class="btn-gold" href="${esc(glbUrl)}" download="${esc(active.id)}.glb">下载 3D 模型 (.glb) ↓</a>` : ""}
            </div>
          </div>
        </div>
      </section>`;
    }
    function renderBuildsSection() {
      const cards = builds.map((b) => {
        const match = findFrame(b.frame);
        return `
        <article class="build-card">
          <div class="toolbar-row" style="align-items:center;gap:12px">
            <img class="item-thumb" style="width:56px;height:56px" src="${esc(assets.resolveItemIcon(match || {}))}" alt="${esc(b.frame)}" data-build-img="${esc(b.frame)}" />
            <div style="flex:1;min-width:0">
              <div class="toolbar-row" style="justify-content:space-between">
                <h4 class="quest-name" style="margin:0;font-size:18px">${esc(b.frame)}</h4>
                <span class="tag-pill tag-gold">${esc(b.role)}</span>
              </div>
              <p class="quest-desc" style="margin-top:4px">${esc(b.playstyle)}</p>
            </div>
          </div>
          <div>
            <div class="plaque-label" style="margin-bottom:5px">核心 MOD 配置</div>
            <div class="toolbar-row" style="gap:6px">${b.mods.map((m) => `<span class="tag-pill">${esc(m)}</span>`).join("")}</div>
          </div>
          <div>
            <div class="plaque-label" style="margin-bottom:5px">推荐赋能</div>
            <div class="toolbar-row" style="gap:6px">${b.arcanes.map((a) => `<span class="tag-pill tag-indigo">${esc(a)}</span>`).join("")}</div>
          </div>
        </article>`;
      }).join("");
      return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">WARFRAME LOADOUT CODEX · 4 ARCHETYPES</div>
            <h3 class="section-title">热门战甲流派配卡典籍</h3>
          </div>
          <span class="tag-pill tag-gold mono">4 套主流终局流派</span>
        </div>
        <div class="builds-grid">${cards}</div>
      </section>`;
    }
    function renderTipsAndVault() {
      const tips = news.getQuickTips(tipCategory);
      const mStats = mastery.getStats();
      const qStats = quests.getStats();
      const cats = ["all", "紫卡", "遗物", "交易"];
      return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">RIVEN &amp; RELIC COMPENDIUM</div>
            <h3 class="section-title">紫卡与遗物速查秘典</h3>
          </div>
          <div class="toolbar-row">
            ${cats.map((c) => `<button type="button" class="chip-btn ${tipCategory === c ? "is-active" : ""}" data-tip-cat="${esc(c)}">${c === "all" ? "全部秘典" : esc(c)}</button>`).join("")}
          </div>
        </div>
        <div class="tips-grid">
          ${tips.map((t) => `
            <article class="marble-panel">
              <div class="toolbar-row" style="justify-content:space-between;margin-bottom:6px">
                <strong style="font-size:14px">${esc(t.title)}</strong>
                <span class="tag-pill tag-indigo">${esc(t.category)}</span>
              </div>
              <p class="quest-desc">${esc(t.detail)}</p>
            </article>`).join("")}
        </div>
      </section>

      <section class="orokin-card">
        <div class="vault-panel">
          <div>
            <div class="section-kicker">ARCHIVE BACKUP · PROGRESS EXPORT &amp; IMPORT</div>
            <h3 class="section-title" style="font-size:21px">圣殿进度备份与迁移工具</h3>
            <p class="section-desc">当前已记录 <strong class="mono">${mStats.mastered}</strong> 件精通 / <strong class="mono">${mStats.built}</strong> 件已造，及 <strong class="mono">${qStats.done}</strong> 项系列任务进度。</p>
            ${vaultNotice ? `<p style="margin:6px 0 0;font-size:12.5px;color:var(--void-indigo);font-weight:600">${esc(vaultNotice)}</p>` : ""}
          </div>
          <div class="toolbar-row">
            <button type="button" class="btn-gold" id="exportVaultBtn">导出精通备份 (.json)</button>
            <label class="btn-outline" style="cursor:pointer">导入备份 JSON<input type="file" id="importVaultInput" accept=".json,application/json" hidden /></label>
          </div>
        </div>
      </section>`;
    }
    function render(rootEl) {
      rootEl.innerHTML = `${render3dExhibit()}${renderBuildsSection()}${renderTipsAndVault()}`;
      const exhibitImg = rootEl.querySelector("#galleryExhibitImg");
      if (exhibitImg)
        assets.attachFallback(exhibitImg, "Aurelia 3D");
      rootEl.querySelectorAll("img[data-build-img]").forEach((img) => {
        assets.attachFallback(img, findFrame(img.dataset.buildImg) || img.dataset.buildImg);
      });
      rootEl.querySelector("#importVaultInput")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file)
          return;
        const res = mastery.importJSON(await file.text());
        vaultNotice = res.ok ? `导入成功：已同步 ${res.imported} 件装备进度（忽略 ${res.skipped} 项无效记录）。` : `导入失败：${res.error}`;
        onStateChanged();
      });
      rootEl.onclick = (event) => {
        const exBtn = event.target.closest("[data-exhibit-id]");
        if (exBtn) {
          selectedId = exBtn.dataset.exhibitId;
          return render(rootEl);
        }
        const modeBtn = event.target.closest("[data-exhibit-mode]");
        if (modeBtn) {
          viewMode = modeBtn.dataset.exhibitMode;
          return render(rootEl);
        }
        const catBtn = event.target.closest("[data-tip-cat]");
        if (catBtn) {
          tipCategory = catBtn.dataset.tipCat;
          return render(rootEl);
        }
        if (event.target.closest("#exportVaultBtn")) {
          const blob = new Blob([mastery.exportJSON()], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "aurelia-codex-mastery.json";
          a.click();
          URL.revokeObjectURL(a.href);
          vaultNotice = "已导出精通备份文件 aurelia-codex-mastery.json。";
          render(rootEl);
        }
      };
    }
    return { render };
  }

  // prototypes/04-orokin-sunlit-guild/main.js
  var HALLS = new Set(["journey", "foundry", "bazaar", "observatory", "gallery"]);
  async function bootstrap() {
    const stageEl = document.getElementById("sanctuaryStage");
    const navEl = document.getElementById("sanctuaryNav");
    const drawerHost = document.getElementById("foundryDrawerHost");
    const refreshBtn = document.getElementById("refreshBtn");
    const mrCrestBtn = document.getElementById("mrCrestBtn");
    const mrCrestRank = document.getElementById("mrCrestRank");
    const mrCrestCount = document.getElementById("mrCrestCount");
    const sourceDot = document.getElementById("sourceDot");
    const sourceLabel = document.getElementById("sourceLabel");
    let container;
    try {
      container = await createAppContainer({ basePath: "../../" });
    } catch (error) {
      stageEl.innerHTML = '<div class="orokin-card boot-panel"><p class="boot-title">圣殿初始化失败</p><p class="boot-sub" id="bootErr"></p></div>';
      const errEl = stageEl.querySelector("#bootErr");
      if (errEl)
        errEl.textContent = String(error?.message || error);
      return;
    }
    let activeHall = HALLS.has(location.hash.slice(1)) ? location.hash.slice(1) : "journey";
    let snapshot = container.initialSnapshot;
    function syncMasthead() {
      const stats = container.mastery.getStats();
      mrCrestRank.textContent = stats.mrLabel;
      mrCrestCount.textContent = `${stats.mastered} / ${stats.total}`;
      const sources = snapshot?.sources || {};
      const liveApi = sources.worldstate === "api" || sources.junk === "api" || sources.baro === "api";
      sourceDot.className = `source-dot ${liveApi ? "is-api" : "is-static"}`;
      sourceLabel.textContent = liveApi ? "始源星系 API 联机" : "典藏静态快照 · 离线星历";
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
      onStateChanged: () => renderAll()
    };
    const navView = createSanctuaryNavView({
      ...sharedDeps,
      onSelectHall: navigate
    });
    const views = {
      journey: createJourneyHallView(sharedDeps),
      foundry: createFoundryHallView(sharedDeps),
      bazaar: createBazaarHallView(sharedDeps),
      observatory: createObservatoryHallView(sharedDeps),
      gallery: createGalleryHallView(sharedDeps)
    };
    function renderAll() {
      syncMasthead();
      navView.render(navEl, activeHall);
      const view = views[activeHall] || views.journey;
      view.render(stageEl);
    }
    function navigate(hall) {
      if (!HALLS.has(hall))
        return;
      activeHall = hall;
      if (location.hash.slice(1) !== hall)
        history.replaceState(null, "", `#${hall}`);
      renderAll();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    mrCrestBtn?.addEventListener("click", () => navigate("foundry"));
    refreshBtn?.addEventListener("click", async () => {
      if (refreshBtn.classList.contains("is-busy"))
        return;
      refreshBtn.classList.add("is-busy");
      try {
        snapshot = await container.refreshAll({ force: true });
        renderAll();
      } finally {
        refreshBtn.classList.remove("is-busy");
      }
    });
    window.addEventListener("solrelay:data-updated", (e) => {
      if (e?.detail) {
        snapshot = e.detail;
        renderAll();
      }
    });
    window.addEventListener("hashchange", () => {
      const next = location.hash.slice(1);
      if (HALLS.has(next) && next !== activeHall)
        navigate(next);
    });
    const tickTimer = window.setInterval(() => {
      const current = views[activeHall];
      if (typeof current?.tick === "function")
        current.tick(stageEl);
    }, 1000);
    window.addEventListener("beforeunload", () => window.clearInterval(tickTimer));
    renderAll();
  }
  bootstrap();
})();
