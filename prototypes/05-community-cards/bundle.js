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

  // prototypes/05-community-cards/views/topCapsulesView.js
  var CAPSULES = [
    {
      id: "feed",
      label: "社区广场",
      tone: "tone-orange",
      svg: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z"/>'
    },
    {
      id: "bounties",
      label: "平原赏金监控",
      tone: "tone-coral",
      svg: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'
    },
    {
      id: "arsenal",
      label: "查段位/军械库",
      tone: "tone-amber",
      svg: '<path d="M12 3 4.5 6.5V12c0 4.8 3.2 8.7 7.5 10 4.3-1.3 7.5-5.2 7.5-10V6.5z"/><path d="m9 12 2 2 4-4"/>'
    },
    {
      id: "junk",
      label: "查垃圾行情",
      tone: "tone-gold",
      svg: '<circle cx="9.5" cy="14.5" r="5.5"/><path d="M14.5 9.5A5.5 5.5 0 1 0 10 4.2"/><path d="M9.5 12v5M7.5 14.5h4"/>'
    },
    {
      id: "baro",
      label: "巴罗比价",
      tone: "tone-rose",
      svg: '<polygon points="12 2 20 8.5 12 22 4 8.5 12 2"/><path d="M4 8.5h16M12 2v20"/>'
    },
    {
      id: "quests",
      label: "系列任务",
      tone: "tone-violet",
      svg: '<polygon points="12 2.5 14.9 8.4 21.5 9.3 16.7 13.9 17.9 20.5 12 17.3 6.1 20.5 7.3 13.9 2.5 9.3 9.1 8.4 12 2.5"/>'
    },
    {
      id: "builds",
      label: "配卡流派",
      tone: "tone-coral",
      svg: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9h8M8 13h5M8 17h3"/>'
    },
    {
      id: "roadmap",
      label: "萌新路线",
      tone: "tone-green",
      svg: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H13a3 3 0 0 0 3-3V8.5"/>'
    },
    {
      id: "showcase3d",
      label: "3D 展柜",
      tone: "tone-sky",
      svg: '<path d="M12 2.5 20 7v10l-8 4.5L4 17V7z"/><path d="M4 7l8 4.5L20 7M12 11.5V21.5"/>'
    }
  ];
  function createTopCapsulesView(deps) {
    const { assets, utils, onNavigate, onSearch, onRefresh } = deps;
    const esc = utils.escapeHtml;
    let rootEl = null;
    let activeRoute = "feed";
    function iconSvg(path) {
      return `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    }
    function render(mountEl) {
      rootEl = mountEl;
      const brandSrc = esc(assets.resolveIcon("solrelay-mark"));
      const capsulesHtml = CAPSULES.map((item) => `
      <button
        type="button"
        class="tool-capsule ${item.id === activeRoute ? "is-active" : ""}"
        data-route="${esc(item.id)}"
        aria-current="${item.id === activeRoute ? "page" : "false"}"
      >
        <span class="capsule-icon ${esc(item.tone)}">${iconSvg(item.svg)}</span>
        <span>${esc(item.label)}</span>
      </button>`).join("");
      mountEl.innerHTML = `
      <div class="topbar-row">
        <button type="button" class="brand-link" data-route="feed" aria-label="回到曦光天诺社区广场">
          <img class="brand-logo" src="${brandSrc}" alt="曦光天诺徽标" width="38" height="38" />
          <div>
            <div class="brand-name">曦光天诺 <span>DawnTenno</span></div>
            <div class="brand-sub">暖阳中继站 · 社区攻略工具箱</div>
          </div>
        </button>

        <form class="top-search" id="globalSearchForm" role="search">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--ink-muted);flex-shrink:0" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <line x1="20" y1="20" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            id="globalSearchInput"
            placeholder="搜 824 装备、Prime 垃圾、巴罗库存或系列任务…"
            aria-label="快捷搜索"
          />
          <button type="submit" class="top-search-btn">直达</button>
        </form>

        <div class="top-actions">
          <div class="source-chip" id="sourceStatusChip" title="当前数据源状态">
            <span class="source-dot" id="sourceStatusDot"></span>
            <span id="sourceStatusText">载入中…</span>
          </div>

          <button type="button" class="btn-ghost" id="refreshDataBtn" title="刷新实时行情与星图状态">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
            <span>刷新</span>
          </button>

          <a class="btn-pill" href="../index.html">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M19 12H5" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>返回 5 方案评选大厅</span>
          </a>
        </div>
      </div>

      <nav class="capsule-row" aria-label="八大高频工具快捷入口">
        <div class="capsule-dock" id="capsuleDock">${capsulesHtml}</div>
      </nav>
    `;
      mountEl.addEventListener("click", (event) => {
        const routeBtn = event.target.closest("[data-route]");
        if (routeBtn)
          onNavigate(routeBtn.dataset.route);
      });
      const form = mountEl.querySelector("#globalSearchForm");
      const input = mountEl.querySelector("#globalSearchInput");
      form?.addEventListener("submit", (event) => {
        event.preventDefault();
        onSearch(input?.value.trim() || "");
      });
      const refreshBtn = mountEl.querySelector("#refreshDataBtn");
      refreshBtn?.addEventListener("click", async () => {
        if (refreshBtn.classList.contains("is-busy"))
          return;
        refreshBtn.classList.add("is-busy");
        try {
          await onRefresh();
        } finally {
          refreshBtn.classList.remove("is-busy");
        }
      });
    }
    function setActive(route) {
      activeRoute = route;
      if (!rootEl)
        return;
      rootEl.querySelectorAll(".tool-capsule[data-route]").forEach((btn) => {
        const on = btn.dataset.route === route;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-current", on ? "page" : "false");
      });
    }
    function setSourceStatus(snapshot) {
      if (!rootEl)
        return;
      const sources = snapshot?.sources || {};
      const live = sources.worldstate === "api" || sources.junk === "api" || sources.baro === "api";
      const dot = rootEl.querySelector("#sourceStatusDot");
      const text = rootEl.querySelector("#sourceStatusText");
      if (dot)
        dot.className = `source-dot ${live ? "is-api" : ""}`;
      if (text)
        text.textContent = live ? "实时 API 在线" : "静态快照 · 离线时钟";
    }
    function setSearchValue(val) {
      const input = rootEl?.querySelector("#globalSearchInput");
      if (input)
        input.value = String(val || "");
    }
    return { render, setActive, setSourceStatus, setSearchValue };
  }

  // prototypes/05-community-cards/views/communityFeedView.js
  function createCommunityFeedView(deps) {
    const {
      mastery,
      market,
      quests,
      news,
      assets,
      utils,
      getSnapshot,
      onNavigate,
      onOpenItem,
      onSelectJunkTier
    } = deps;
    const esc = utils.escapeHtml;
    const findMasteryItem = (name) => {
      const key = String(name || "").toLowerCase();
      return mastery.items.find((i) => i.name?.toLowerCase() === key || i.en?.toLowerCase() === key) || null;
    };
    const rankCls = (i) => i === 0 ? "is-top1" : i === 1 ? "is-top2" : i === 2 ? "is-top3" : "";
    function render(mountEl) {
      const snap = getSnapshot() || {};
      const junk = snap.junk || market.getJunkSnapshot();
      const baro = snap.baro || market.getBaroSnapshot();
      const mStats = mastery.getStats();
      const qStats = quests.getStats();
      const guideData = news.getAll();
      const featured = assets.getFeaturedItems().slice(0, 5);
      const models3d = assets.get3dCatalog();
      const topBaro = market.getTopTradableBaro(baro, { junkSnapshot: junk, limit: 5 }).rows;
      const goldJunk = market.filterJunk(junk, { tier: "gold", sort: "wa", order: "asc" }).items.slice(0, 5);
      const heroUrl = esc(assets.resolveGenerated("hero-community-plaza"));
      const featuredHtml = featured.map((f) => {
        const match = findMasteryItem(f.name);
        return `<button type="button" class="featured-mini" data-featured-item="${esc(match?.id || "")}">
        <img src="${esc(assets.resolveItemIcon(f))}" alt="${esc(f.name)}" data-fb-featured="${esc(f.name)}" />
        <div style="min-width:0"><div class="featured-mini-name">${esc(f.name)}</div><div class="featured-mini-role">${esc(f.type || "人气战甲")}</div></div>
      </button>`;
      }).join("");
      const baroRowsHtml = topBaro.length ? topBaro.map((row, idx) => {
        const saveText = row.savings != null ? row.savings >= 0 ? `币买省 ${utils.formatNumber(row.savings, 1)}P` : `白金省 ${utils.formatNumber(Math.abs(row.savings), 1)}P` : row.conclusionLabel;
        const wfmHref = utils.safeUrl(row.wfmUrl);
        return `<div class="rank-row" style="cursor:pointer" data-jump-route="baro">
          <span class="rank-num ${rankCls(idx)}">${idx + 1}</span>
          <img class="rank-thumb" src="${esc(assets.resolveMarketIcon(row))}" alt="${esc(row.zh || row.en)}" data-fb-label="${esc(row.zh || row.en)}" />
          <div class="rank-body">
            <div class="rank-title">${esc(row.zh || row.en)} <span class="badge badge-green" style="font-size:10.5px;padding:1px 6px;vertical-align:middle">可交易</span></div>
            <div class="rank-meta mono"><span>${esc(row.en || "")}</span><span>·</span><span>${utils.formatNumber(row.ducats)}D</span><span>·</span><span>市场 ${utils.formatNumber(row.platCost)}P</span></div>
          </div>
          <div class="rank-right" style="display:flex;align-items:center;gap:6px">
            <span class="badge ${row.conclusion === "coin" ? "badge-green" : "badge-amber"}">${esc(saveText)}</span>
            ${wfmHref ? `<a class="btn-ghost" style="padding:3px 8px;font-size:11.5px;text-decoration:none" href="${esc(wfmHref)}" target="_blank" rel="noopener noreferrer" data-stop-jump="1">WFM ↗</a>` : ""}
          </div>
        </div>`;
      }).join("") : '<div class="section-sub">暂无可交易巴罗库存数据，点击右上角刷新同步。</div>';
      const junkRowsHtml = goldJunk.length ? goldJunk.map((row, idx) => `<button type="button" class="rank-row" data-jump-gold="1">
          <span class="rank-num ${rankCls(idx)}">${idx + 1}</span>
          <img class="rank-thumb" src="${esc(assets.resolveMarketIcon(row))}" alt="${esc(row.zh || row.en)}" data-fb-label="${esc(row.zh || row.en)}" />
          <div class="rank-body"><div class="rank-title">${esc(row.zh || row.en)}</div><div class="rank-meta mono"><span>均价 ${utils.formatNumber(row.wa, 1)}P</span><span>·</span><span>中位 ${utils.formatNumber(row.median, 1)}P</span></div></div>
          <div class="rank-right"><span class="badge mono">${utils.formatNumber(row.dpp, 2)} D/P</span></div>
        </button>`).join("") : '<div class="section-sub">暂无垃圾行情快照。</div>';
      const buildsHtml = guideData.builds.map((b) => {
        const match = findMasteryItem(b.frame);
        return `<article class="card card-hover build-card">
        <div class="build-head">
          <img class="build-avatar" src="${esc(assets.resolveItemIcon(match || {}))}" alt="${esc(b.frame)}" data-fb-frame="${esc(b.frame)}" />
          <div style="min-width:0;flex:1">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px"><strong style="font-size:15px">${esc(b.frame)}</strong><span class="badge">${esc(b.role)}</span></div>
            <div class="section-sub" style="margin-top:3px;font-size:12.5px">${esc(b.playstyle)}</div>
          </div>
        </div>
        <div class="tag-row">${b.mods.slice(0, 4).map((m) => `<span class="tag-chip">${esc(m)}</span>`).join("")}</div>
        <div style="display:flex;gap:8px;margin-top:auto">
          ${match ? `<button type="button" class="btn-pill" data-open-item="${esc(match.id)}">查看装备详情</button>` : ""}
          <button type="button" class="btn-ghost" data-jump-route="builds">完整配卡 →</button>
        </div>
      </article>`;
      }).join("");
      const tipsHtml = [
        ...guideData.version.highlights.map((h) => `<button type="button" class="tip-card" data-jump-route="roadmap">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%"><strong style="font-size:13.5px">${esc(h.title)}</strong><span class="badge">${esc(h.tag)}</span></div>
        <span class="section-sub" style="margin:0;font-size:12.5px">${esc(h.detail)}</span>
      </button>`),
        ...guideData.tips.slice(0, 3).map((t) => `<button type="button" class="tip-card" data-jump-route="roadmap">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%"><strong style="font-size:13.5px">${esc(t.title)}</strong><span class="badge badge-amber">${esc(t.category)}</span></div>
        <span class="section-sub" style="margin:0;font-size:12.5px">${esc(t.detail)}</span>
      </button>`)
      ].join("");
      const galleryHtml = models3d.map((m) => `<button type="button" class="featured-mini" data-jump-route="showcase3d" style="padding:10px">
      <img src="${esc(m.previewUrl)}" alt="${esc(m.nameZh)}" style="width:46px;height:46px;object-fit:contain" />
      <div style="min-width:0"><div class="featured-mini-name">${esc(m.nameZh)}</div><div class="featured-mini-role mono">${m.stats?.triangles || 0} 三角面 · 3D 展柜</div></div>
    </button>`).join("");
      mountEl.innerHTML = `
      <section class="hero-banner">
        <img class="hero-bg" src="${heroUrl}" alt="暖橘晨光中继站社区广场" />
        <div class="hero-scrim" aria-hidden="true"></div>
        <div class="hero-content">
          <div class="hero-pill-row">
            <span class="hero-tag">DAWNTENNO · 社区广场</span>
            <span class="hero-tag mono">${mStats.total} 装备 · ${junk?.items?.length || 605} 行情 · ${qStats.total} 任务</span>
            <span class="hero-tag">${esc(guideData.version.version)}</span>
          </div>
          <h1 class="hero-title">早安，天诺战士！今天从哪条星图攻略开始？</h1>
          <p class="hero-desc">轻快暖橘社区流 + 随身工具箱：一眼看懂巴罗比价与金垃圾低价榜，点开卡片即刻直达军械库、配卡流派与 3D 展柜。</p>
          <div class="hero-cta-row">
            <button type="button" class="btn-primary" data-jump-route="baro">直达巴罗比价</button>
            <button type="button" class="btn-pill" data-jump-route="arsenal">勾选军械库精通</button>
            <button type="button" class="btn-ghost" data-jump-route="roadmap" style="background:rgba(255,255,255,0.92)">萌新 5 阶段路线</button>
          </div>
        </div>
      </section>
      ${featured.length ? `<section class="featured-strip" aria-label="人气装备精选">${featuredHtml}</section>` : ""}
      <section class="two-col-grid">
        <div class="card">
          <div class="section-head"><div><div class="section-kicker">BARO HOT DEALS · 国际服中文 / 可交易</div><h2 class="section-title">今日巴罗可交易最值 Top 5</h2></div><button type="button" class="btn-pill" data-jump-route="baro">全部比价</button></div>
          <div class="rank-list">${baroRowsHtml}</div>
        </div>
        <div class="card">
          <div class="section-head"><div><div class="section-kicker">GOLD JUNK LOWEST</div><h2 class="section-title">今日金垃圾最低价榜 Top 5</h2></div><button type="button" class="btn-pill" data-jump-gold="1">605 件行情</button></div>
          <div class="rank-list">${junkRowsHtml}</div>
        </div>
      </section>
      <section class="card">
        <div class="section-head"><div><div class="section-kicker">META BUILDS FEED</div><h2 class="section-title">热门战甲配卡速递</h2></div><button type="button" class="btn-pill" data-jump-route="builds">全部流派 →</button></div>
        <div class="build-grid">${buildsHtml}</div>
      </section>
      <section class="card">
        <div class="section-head"><div><div class="section-kicker">BRIEF · TIPS · 3D VAULT</div><h2 class="section-title">版本速报、玩家贴士与 3D 展柜精选</h2></div><button type="button" class="btn-pill" data-jump-route="showcase3d">进 3D 展柜</button></div>
        <div class="waterfall-grid">${tipsHtml}</div>
        ${models3d.length ? `<div class="featured-strip" style="margin-top:12px">${galleryHtml}</div>` : ""}
      </section>`;
      mountEl.querySelectorAll("img[data-fb-featured]").forEach((img) => {
        assets.attachFallback(img, featured.find((i) => i.name === img.dataset.fbFeatured) || img.dataset.fbFeatured);
      });
      mountEl.querySelectorAll("img[data-fb-frame]").forEach((img) => {
        assets.attachFallback(img, findMasteryItem(img.dataset.fbFrame) || img.dataset.fbFrame);
      });
      mountEl.querySelectorAll("img[data-fb-label]").forEach((img) => assets.attachFallback(img, img.dataset.fbLabel));
      mountEl.onclick = (event) => {
        if (event.target.closest("[data-stop-jump]"))
          return;
        const feat = event.target.closest("[data-featured-item]");
        if (feat)
          return feat.dataset.featuredItem ? onOpenItem(feat.dataset.featuredItem) : onNavigate("arsenal");
        const openBtn = event.target.closest("[data-open-item]");
        if (openBtn)
          return onOpenItem(openBtn.dataset.openItem);
        if (event.target.closest("[data-jump-gold]")) {
          onSelectJunkTier("gold");
          return onNavigate("junk");
        }
        const routeBtn = event.target.closest("[data-jump-route]");
        if (routeBtn)
          onNavigate(routeBtn.dataset.jumpRoute);
      };
    }
    return { render };
  }

  // prototypes/05-community-cards/views/assistantSidebarView.js
  var REALMS = [
    { key: "cetus", label: "希图斯", icon: "cetus-sun", coolStates: new Set(["night"]) },
    { key: "vallis", label: "福尔图娜", icon: "vallis-thermia", coolStates: new Set(["cold"]) },
    { key: "cambion", label: "魔胎之境", icon: "deimos-wyrm", coolStates: new Set(["vome"]) },
    { key: "duviri", label: "双衍王境", icon: "duviri-spiral", coolStates: new Set(["sorrow", "fear"]) }
  ];
  function createAssistantSidebarView(deps) {
    const {
      mastery,
      market,
      worldState,
      weekly,
      assets,
      utils,
      getSnapshot,
      onNavigate,
      onStateChanged,
      onToast
    } = deps;
    const esc = utils.escapeHtml;
    const calcState = {
      ducats: 350,
      rate: null
    };
    function getDefaultRate() {
      const suggested = market.suggestedRate(getSnapshot()?.junk);
      return Number.isFinite(suggested) && suggested > 0 ? suggested : 7.5;
    }
    function currentRate() {
      return Number.isFinite(calcState.rate) && calcState.rate > 0 ? calcState.rate : getDefaultRate();
    }
    function exportMasteryJson() {
      const json = mastery.exportJSON();
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `dawntenno-mastery-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast("已导出个人段位与军械库进度 JSON");
    }
    function renderClockRows(cycles) {
      return REALMS.map((realm) => {
        const c = cycles[realm.key];
        const isCool = realm.coolStates.has(c?.state);
        return `
        <div class="clock-row" data-cycle-row="${esc(realm.key)}">
          <img class="clock-icon" src="${esc(assets.resolveIcon(realm.icon))}" alt="${esc(realm.label)}" width="22" height="22" />
          <span class="clock-name">${esc(realm.label)}</span>
          <span class="clock-state ${isCool ? "is-cool" : ""}" data-cycle-state="${esc(realm.key)}">${esc(c?.label || "—")}</span>
          <span class="clock-time mono" data-cycle-time="${esc(realm.key)}">${esc(utils.formatCountdown(c?.remainingSeconds))}</span>
        </div>`;
      }).join("");
    }
    function render(mountEl) {
      const stats = mastery.getStats();
      const masteryPct = stats.total ? Math.round(stats.mastered / stats.total * 100) : 0;
      const week = weekly.getSnapshot();
      const weekPct = week.total ? Math.round(week.completed / week.total * 100) : 0;
      const cycles = worldState.getCycles();
      const rate = currentRate();
      const platValue = rate > 0 ? calcState.ducats / rate : 0;
      mountEl.innerHTML = `
      <section class="card side-card">
        <div class="side-head">
          <h2 class="side-title">随身段位胶囊</h2>
          <span class="badge mono">${stats.mastered} / ${stats.total}</span>
        </div>
        <div class="mr-hero">
          <div>
            <div class="mr-badge mono">${esc(stats.mrLabel)}</div>
            <div class="section-sub" style="margin-top:2px">已铸造 ${stats.built} · 经验 ${utils.formatNumber(stats.masteryPoints)}</div>
          </div>
          <span class="badge badge-amber mono">${masteryPct}%</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${masteryPct}%"></div></div>
        <div class="section-sub" style="margin-top:6px;font-size:12px">距下一段位还需 <strong class="mono">${utils.formatNumber(stats.nextMrRemaining)}</strong> 经验</div>
        <div class="side-btn-row">
          <button type="button" class="btn-primary" id="exportJsonBtn" style="flex:1">导出进度 JSON</button>
          <button type="button" class="btn-pill" id="goArsenalBtn">去勾选</button>
        </div>
      </section>

      <section class="card side-card">
        <div class="side-head">
          <h2 class="side-title">四界实时时钟</h2>
          <span class="badge badge-green">每秒同步</span>
        </div>
        <div class="clock-list">${renderClockRows(cycles)}</div>
      </section>

      <section class="card side-card">
        <div class="side-head">
          <h2 class="side-title">本周必做打卡</h2>
          <span class="badge ${week.completed === week.total ? "badge-green" : ""} mono">${week.completed}/${week.total}</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${weekPct}%"></div></div>
        <div class="weekly-list">
          ${week.tasks.map((task) => `
            <button type="button" class="weekly-item ${task.done ? "is-done" : ""}" data-weekly-toggle="${esc(task.id)}" title="${esc(task.description)}">
              <span class="weekly-box" aria-hidden="true">${task.done ? "✓" : ""}</span>
              <span class="weekly-label">${esc(task.title)}</span>
            </button>`).join("")}
        </div>
      </section>

      <section class="card side-card">
        <div class="side-head">
          <h2 class="side-title">
            <img src="${esc(assets.resolveIcon("ducat-coin"))}" alt="" width="18" height="18" />
            <span>白金 ↔ 杜卡德换算器</span>
          </h2>
          <button type="button" class="chip-btn" id="resetCalcRateBtn">金垃圾汇率</button>
        </div>
        <div class="calc-grid">
          <div class="calc-field">
            <label for="calcDucatsInput">杜卡德 (Ducats)</label>
            <input id="calcDucatsInput" class="input-box mono" type="number" min="0" step="5" value="${esc(calcState.ducats)}" />
          </div>
          <div class="calc-field">
            <label for="calcRateInput">汇率 (杜卡德/白金)</label>
            <input id="calcRateInput" class="input-box mono" type="number" min="0.5" step="0.1" value="${esc(rate.toFixed(2))}" />
          </div>
        </div>
        <div class="preset-row">
          ${[100, 350, 500, 1000].map((v) => `
            <button type="button" class="chip-btn mono" data-ducat-preset="${v}">${v}D</button>`).join("")}
        </div>
        <div class="calc-result">
          <div style="display:flex;align-items:center;gap:7px">
            <img src="${esc(assets.resolveIcon("platinum-gem"))}" alt="白金" width="20" height="20" />
            <span style="font-size:12.5px;font-weight:700;color:var(--ink-sub)">等价白金</span>
          </div>
          <div class="calc-result-val mono" id="calcPlatOut">${utils.formatNumber(platValue, 1)} P</div>
        </div>
        <div class="calc-field" style="margin-top:8px">
          <label for="calcPlatReverse">反向输入白金 (P) → 实时换算杜卡德</label>
          <input id="calcPlatReverse" class="input-box mono" type="number" min="0" step="1" value="${esc(platValue.toFixed(1))}" />
        </div>
      </section>
    `;
      bindEvents(mountEl);
    }
    function bindEvents(mountEl) {
      const ducatEl = mountEl.querySelector("#calcDucatsInput");
      const rateEl = mountEl.querySelector("#calcRateInput");
      const platRevEl = mountEl.querySelector("#calcPlatReverse");
      const platOutEl = mountEl.querySelector("#calcPlatOut");
      function syncFromDucats() {
        const d = Math.max(0, Number(ducatEl.value) || 0);
        const r = Math.max(0.1, Number(rateEl.value) || getDefaultRate());
        calcState.ducats = d;
        calcState.rate = r;
        const p = d / r;
        if (platOutEl)
          platOutEl.textContent = `${utils.formatNumber(p, 1)} P`;
        if (platRevEl)
          platRevEl.value = p.toFixed(1);
      }
      ducatEl?.addEventListener("input", syncFromDucats);
      rateEl?.addEventListener("input", syncFromDucats);
      platRevEl?.addEventListener("input", () => {
        const p = Math.max(0, Number(platRevEl.value) || 0);
        const r = Math.max(0.1, Number(rateEl.value) || getDefaultRate());
        calcState.rate = r;
        calcState.ducats = Math.round(p * r);
        if (ducatEl)
          ducatEl.value = String(calcState.ducats);
        if (platOutEl)
          platOutEl.textContent = `${utils.formatNumber(p, 1)} P`;
      });
      mountEl.onclick = (event) => {
        if (event.target.closest("#exportJsonBtn"))
          return exportMasteryJson();
        if (event.target.closest("#goArsenalBtn"))
          return onNavigate("arsenal");
        if (event.target.closest("#resetCalcRateBtn")) {
          calcState.rate = getDefaultRate();
          if (rateEl)
            rateEl.value = calcState.rate.toFixed(2);
          return syncFromDucats();
        }
        const preset = event.target.closest("[data-ducat-preset]");
        if (preset && ducatEl) {
          ducatEl.value = preset.dataset.ducatPreset;
          return syncFromDucats();
        }
        const wk = event.target.closest("[data-weekly-toggle]");
        if (wk) {
          weekly.toggle(wk.dataset.weeklyToggle);
          onStateChanged();
        }
      };
    }
    function tick(mountEl) {
      if (!mountEl)
        return;
      const cycles = worldState.getCycles();
      for (const realm of REALMS) {
        const c = cycles[realm.key];
        const timeEl = mountEl.querySelector(`[data-cycle-time="${realm.key}"]`);
        const stateEl = mountEl.querySelector(`[data-cycle-state="${realm.key}"]`);
        if (timeEl)
          timeEl.textContent = utils.formatCountdown(c?.remainingSeconds);
        if (stateEl && c?.label) {
          stateEl.textContent = c.label;
          stateEl.classList.toggle("is-cool", realm.coolStates.has(c.state));
        }
      }
    }
    return { render, tick };
  }

  // prototypes/05-community-cards/views/arsenalCardsView.js
  var STATE_LABELS = ["未获取", "已铸造", "已精通"];
  var PAGE_SIZE = 48;
  function createArsenalCardsView(deps) {
    const { mastery, assets, utils, modalHost, onStateChanged } = deps;
    const esc = utils.escapeHtml;
    const filter = { group: "all", status: "all", search: "", sort: "name", order: "asc", limit: PAGE_SIZE };
    let activeModalId = null;
    function renderDetailModal() {
      if (!modalHost)
        return;
      const item = mastery.byId.get(activeModalId);
      if (!item) {
        activeModalId = null;
        modalHost.hidden = true;
        modalHost.innerHTML = "";
        return;
      }
      const st = mastery.getState(item.id);
      const tree = mastery.getDependencyTree(item.id);
      const usedFor = mastery.getUsedFor(item.id);
      const relics = Array.isArray(item.relics) ? item.relics.slice(0, 10) : [];
      const wikiZh = utils.safeUrl(item.wikiZh);
      const wikiEn = utils.safeUrl(item.wiki);
      const depsHtml = tree?.children?.length ? `<div class="tag-row">${tree.children.map((n) => `<button type="button" class="dep-btn ${n.state >= 1 ? "is-done" : ""}" data-jump-item="${esc(n.item?.id || "")}">${n.state >= 1 ? "✓" : "○"} ${esc(n.item?.name || "未知材料")}${n.count > 1 ? ` ×${n.count}` : ""}</button>`).join("")}</div>` : '<div class="section-sub" style="margin:0">无前置武器依赖，可直接铸造。</div>';
      modalHost.hidden = false;
      modalHost.innerHTML = `
      <div class="modal-panel" role="dialog" aria-modal="true" aria-label="${esc(item.name)}">
        <div class="section-head" style="margin-bottom:0">
          <div style="display:flex;align-items:center;gap:12px;min-width:0">
            <img id="modalThumb" class="item-img" style="width:58px;height:58px" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" />
            <div style="min-width:0">
              <h2 class="section-title" style="margin:0">${esc(item.name)}</h2>
              <div class="section-sub" style="margin:2px 0 0">${esc(item.en)} · ${esc(item.type || item.group)} · <span class="mono">MR ${Number(item.mr || 0)}</span> · <span class="mono">${utils.formatNumber(item.points)} pts</span></div>
            </div>
          </div>
          <button type="button" class="btn-ghost" id="closeModalBtn">关闭 ✕</button>
        </div>
        <div class="seg-group">
          ${STATE_LABELS.map((lbl, idx) => `<button type="button" class="seg-btn ${st === idx ? `is-on-${idx}` : ""}" data-modal-state="${idx}">${lbl}</button>`).join("")}
        </div>
        ${item.desc ? `<p class="section-sub" style="margin:0">${esc(item.desc)}</p>` : ""}
        <div class="two-col-grid">
          <div class="info-box"><div class="section-kicker">获取来源</div><div style="font-size:13px;font-weight:700;margin-top:4px">${esc((item.src || []).join(" / ") || (item.prime ? "虚空遗物" : "星图 / 氏族"))}</div></div>
          <div class="info-box"><div class="section-kicker">铸造与商城参考</div><div class="mono" style="font-size:13px;font-weight:700;margin-top:4px">${item.build ? `${utils.formatNumber(item.build)} 星币` : "—"}${item.market ? ` · ${item.market}P` : ""}</div></div>
        </div>
        ${item.acq ? `<div class="info-box"><div class="section-kicker">掉落与获取途径</div><div class="section-sub" style="margin-top:4px">${esc(item.acq)}</div></div>` : ""}
        ${relics.length ? `<div><div class="section-kicker" style="margin-bottom:6px">关联虚空遗物 ${item.vaulted ? "(已入库)" : ""}</div><div class="tag-row">${relics.map((r) => `<span class="tag-chip mono">${esc(r[0])} ${esc(r[1])}</span>`).join("")}</div></div>` : ""}
        <div><div class="section-kicker" style="margin-bottom:6px">铸造前置武器依赖</div>${depsHtml}</div>
        ${usedFor.length ? `<div><div class="section-kicker" style="margin-bottom:6px">作为其他装备材料（建议先精通再消耗）</div><div class="tag-row">${usedFor.map((u) => `<button type="button" class="dep-btn ${u.state === 2 ? "is-done" : ""}" data-jump-item="${esc(u.item.id)}">${esc(u.item.name)}${u.count > 1 ? ` ×${u.count}` : ""}</button>`).join("")}</div></div>` : ""}
        <div style="display:flex;justify-content:flex-end;gap:8px;border-top:1px dashed var(--border);padding-top:10px">
          ${wikiZh ? `<a class="btn-pill" href="${esc(wikiZh)}" target="_blank" rel="noopener noreferrer">灰机中文维基 ↗</a>` : ""}
          ${wikiEn ? `<a class="btn-ghost" href="${esc(wikiEn)}" target="_blank" rel="noopener noreferrer">官方 Wiki ↗</a>` : ""}
        </div>
      </div>`;
      const thumb = modalHost.querySelector("#modalThumb");
      if (thumb)
        assets.attachFallback(thumb, item);
    }
    modalHost?.addEventListener("click", (event) => {
      if (event.target === modalHost || event.target.closest("#closeModalBtn")) {
        activeModalId = null;
        return renderDetailModal();
      }
      const stBtn = event.target.closest("[data-modal-state]");
      if (stBtn && activeModalId) {
        mastery.setState(activeModalId, Number(stBtn.dataset.modalState));
        onStateChanged();
        return renderDetailModal();
      }
      const jump = event.target.closest("[data-jump-item]");
      if (jump?.dataset.jumpItem) {
        activeModalId = jump.dataset.jumpItem;
        renderDetailModal();
      }
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && activeModalId) {
        activeModalId = null;
        renderDetailModal();
      }
    });
    function render(mountEl) {
      const stats = mastery.getStats();
      const gStats = mastery.getGroupStats();
      const rows = mastery.query(filter);
      const visible = rows.slice(0, filter.limit);
      const groupChips = [
        `<button type="button" class="chip-btn ${filter.group === "all" ? "is-active" : ""}" data-group="all">全部 (${stats.total})</button>`,
        ...mastery.groups.map((g) => {
          const gs = gStats[g.k] || { mastered: 0, total: 0 };
          return `<button type="button" class="chip-btn ${filter.group === g.k ? "is-active" : ""}" data-group="${esc(g.k)}">${esc(g.n)} <span class="mono">${gs.mastered}/${gs.total}</span></button>`;
        })
      ].join("");
      const cardsHtml = visible.map((item) => {
        const st = mastery.getState(item.id);
        const missing = mastery.getMissingDependencies(item.id);
        return `
        <article class="card card-hover item-card">
          <div class="item-top" data-open-detail="${esc(item.id)}" style="cursor:pointer">
            <img class="item-img" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" data-fb-id="${esc(item.id)}" loading="lazy" />
            <div class="item-info">
              <div class="item-title">${esc(item.name)}</div>
              <div class="item-en">${esc(item.en)}</div>
              <div class="tag-row" style="margin-top:4px">
                <span class="badge badge-muted mono">MR ${Number(item.mr || 0)}</span>
                <span class="badge badge-amber mono">${utils.formatNumber(item.points)} pts</span>
                ${missing.length ? `<span class="badge badge-rose">缺 ${missing.length} 前置</span>` : ""}
              </div>
            </div>
          </div>
          <div class="item-foot">
            <button type="button" class="state-btn state-${st}" data-cycle-id="${esc(item.id)}">${STATE_LABELS[st]}</button>
            <button type="button" class="btn-ghost" style="padding:5px 11px" data-open-detail="${esc(item.id)}">详情 / 依赖</button>
          </div>
        </article>`;
      }).join("");
      mountEl.innerHTML = `
      <section class="card toolbar">
        <div class="section-head" style="margin-bottom:0">
          <div><div class="section-kicker">ARSENAL & MASTERY · ${stats.total} ITEMS</div><h1 class="section-title">军械库三态精通追踪</h1></div>
          <div class="tag-row">
            <span class="badge mono">${esc(stats.mrLabel)}</span>
            <span class="badge badge-green mono">精通 ${stats.mastered}</span>
            <span class="badge badge-amber mono">已造 ${stats.built}</span>
          </div>
        </div>
        <div class="filter-bar">
          <input type="search" id="arsenalSearch" class="input-box" placeholder="搜索中英文名称、武器类型或子分类…" value="${esc(filter.search)}" />
          <select id="arsenalStatus" class="select-box" aria-label="状态筛选">
            <option value="all" ${filter.status === "all" ? "selected" : ""}>全部状态</option>
            <option value="untouched" ${filter.status === "untouched" ? "selected" : ""}>未获取</option>
            <option value="built" ${filter.status === "built" ? "selected" : ""}>已铸造</option>
            <option value="mastered" ${filter.status === "mastered" ? "selected" : ""}>已精通</option>
            <option value="notMastered" ${filter.status === "notMastered" ? "selected" : ""}>未精通</option>
            <option value="needsDependency" ${filter.status === "needsDependency" ? "selected" : ""}>缺前置武器</option>
            <option value="craftable" ${filter.status === "craftable" ? "selected" : ""}>可直接铸造</option>
          </select>
          <select id="arsenalSort" class="select-box" aria-label="排序方式">
            <option value="name" ${filter.sort === "name" ? "selected" : ""}>按名称</option>
            <option value="mr" ${filter.sort === "mr" ? "selected" : ""}>按段位要求</option>
            <option value="points" ${filter.sort === "points" ? "selected" : ""}>按精通经验</option>
            <option value="state" ${filter.sort === "state" ? "selected" : ""}>按进度状态</option>
          </select>
        </div>
        <div class="tag-row">${groupChips}</div>
        <div class="section-sub" style="margin:0">匹配 <strong class="mono">${rows.length}</strong> 件装备 · 点击状态胶囊可循环切换（未获取 → 已铸造 → 已精通）</div>
      </section>
      <section class="arsenal-grid">${cardsHtml || '<div class="card" style="grid-column:1/-1">没有符合筛选条件的装备。</div>'}</section>
      ${rows.length > visible.length ? `<div style="text-align:center"><button type="button" class="btn-pill" id="loadMoreArsenal">加载更多（剩余 ${rows.length - visible.length} 件）</button></div>` : ""}`;
      mountEl.querySelectorAll("img[data-fb-id]").forEach((img) => {
        assets.attachFallback(img, mastery.byId.get(img.dataset.fbId) || "SolRelay");
      });
      const onSearch = utils.debounce((val) => {
        filter.search = val;
        filter.limit = PAGE_SIZE;
        render(mountEl);
        const next = mountEl.querySelector("#arsenalSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(val.length, val.length);
        }
      }, 180);
      mountEl.querySelector("#arsenalSearch")?.addEventListener("input", (e) => onSearch(e.target.value));
      mountEl.querySelector("#arsenalStatus")?.addEventListener("change", (e) => {
        filter.status = e.target.value;
        filter.limit = PAGE_SIZE;
        render(mountEl);
      });
      mountEl.querySelector("#arsenalSort")?.addEventListener("change", (e) => {
        filter.sort = e.target.value;
        render(mountEl);
      });
      mountEl.onclick = (event) => {
        const grp = event.target.closest("[data-group]");
        if (grp) {
          filter.group = grp.dataset.group;
          filter.limit = PAGE_SIZE;
          return render(mountEl);
        }
        const cyc = event.target.closest("[data-cycle-id]");
        if (cyc) {
          mastery.cycleState(cyc.dataset.cycleId);
          return onStateChanged();
        }
        const det = event.target.closest("[data-open-detail]");
        if (det) {
          activeModalId = det.dataset.openDetail;
          return renderDetailModal();
        }
        if (event.target.closest("#loadMoreArsenal")) {
          filter.limit += PAGE_SIZE;
          render(mountEl);
        }
      };
    }
    return {
      render,
      setSearch(q) {
        filter.search = String(q || "");
        filter.limit = PAGE_SIZE;
      },
      openDetail(itemId) {
        activeModalId = itemId;
        renderDetailModal();
      }
    };
  }

  // prototypes/05-community-cards/views/marketCardsView.js
  var TIER_LABELS = {
    gold: "金垃圾 100D",
    "gold-": "假金 65D",
    silver: "银垃圾 45D",
    "silver-": "假银 25D",
    bronze: "铜垃圾 15D"
  };
  var PAGE_SIZE2 = 50;
  function createMarketCardsView(deps) {
    const { market, assets, utils, getSnapshot, onNavigate } = deps;
    const esc = utils.escapeHtml;
    const junkState = { tier: "all", search: "", sort: "dpp", order: "desc", limit: PAGE_SIZE2 };
    const baroState = { filter: "tradable", search: "", rate: null };
    const attachFallbacks = (root) => {
      root.querySelectorAll("img[data-fb-mkt]").forEach((img) => assets.attachFallback(img, img.dataset.fbMkt));
    };
    function renderJunk(mountEl, junk) {
      const tiers = Array.isArray(junk?.tiers) ? junk.tiers : [];
      const filtered = market.filterJunk(junk, junkState);
      const visible = filtered.items.slice(0, junkState.limit);
      const rate = market.suggestedRate(junk);
      const tierCardsHtml = tiers.map((t) => `<button type="button" class="tier-card ${junkState.tier === t.key ? "is-active" : ""}" data-junk-tier="${esc(t.key)}">
      <div style="font-size:12px;font-weight:700;color:var(--ink-sub)">${esc(t.name)} · ${t.ducats}D</div>
      <div class="tier-price mono">${utils.formatNumber(t.refPrice, 2)} P</div>
      <div class="section-sub mono" style="margin:2px 0 0;font-size:11px">低价 ${utils.formatNumber(t.lowPrice, 1)}P · 量 ${utils.formatNumber(t.volume)}</div>
    </button>`).join("");
      const rowsHtml = visible.map((item) => `<div class="market-row">
      <img class="rank-thumb" src="${esc(assets.resolveMarketIcon(item))}" alt="${esc(item.zh || item.en)}" data-fb-mkt="${esc(item.zh || item.en)}" loading="lazy" />
      <div class="rank-body">
        <div class="rank-title">${esc(item.zh || item.en)}</div>
        <div class="rank-meta"><span>${esc(item.en)}</span><span class="badge badge-muted">${esc(TIER_LABELS[item.tier] || item.tier)}</span></div>
      </div>
      <div class="market-metrics mono">
        <div class="metric-cell"><div class="metric-label">均价</div><div class="metric-val">${utils.formatNumber(item.wa, 1)}P</div></div>
        <div class="metric-cell"><div class="metric-label">中位</div><div class="metric-val">${utils.formatNumber(item.median, 1)}P</div></div>
        <div class="metric-cell"><div class="metric-label">成交量</div><div class="metric-val">${utils.formatNumber(item.volume)}</div></div>
        <span class="badge">${utils.formatNumber(item.dpp, 2)} D/P</span>
      </div>
    </div>`).join("");
      mountEl.innerHTML = `
      <section class="card toolbar">
        <div class="section-head" style="margin-bottom:0">
          <div><div class="section-kicker">PRIME JUNK MARKET · ${junk?.items?.length || 0} ITEMS</div><h1 class="section-title">Prime 垃圾五档行情看板</h1></div>
          <div class="tag-row"><span class="badge mono">金垃圾参考汇率 ${rate ? `${rate} D/P` : "—"}</span><button type="button" class="btn-pill" data-switch-mkt="baro">切换巴罗比价 →</button></div>
        </div>
        <div class="tier-strip">
          <button type="button" class="tier-card ${junkState.tier === "all" ? "is-active" : ""}" data-junk-tier="all">
            <div style="font-size:12px;font-weight:700;color:var(--ink-sub)">全部档位</div>
            <div class="tier-price mono">${junk?.items?.length || 0} 件</div>
            <div class="section-sub" style="margin:2px 0 0;font-size:11px">覆盖金/假金/银/假银/铜</div>
          </button>${tierCardsHtml}
        </div>
        <div class="filter-bar">
          <input type="search" id="junkSearch" class="input-box" placeholder="搜索部件中英文名或所属装备…" value="${esc(junkState.search)}" />
          <select id="junkSort" class="select-box" aria-label="排序字段">
            <option value="dpp" ${junkState.sort === "dpp" ? "selected" : ""}>性价比 (D/P)</option>
            <option value="wa" ${junkState.sort === "wa" ? "selected" : ""}>加权均价</option>
            <option value="median" ${junkState.sort === "median" ? "selected" : ""}>中位价</option>
            <option value="volume" ${junkState.sort === "volume" ? "selected" : ""}>成交量</option>
            <option value="name" ${junkState.sort === "name" ? "selected" : ""}>名称</option>
          </select>
          <button type="button" class="btn-ghost" id="junkOrderBtn">${junkState.order === "desc" ? "降序 ↓" : "升序 ↑"}</button>
          <span class="section-sub mono" style="margin:0">显示 ${visible.length}/${filtered.visibleCount}</span>
        </div>
      </section>
      <section class="market-list">${rowsHtml || '<div class="card">没有匹配的 Prime 垃圾条目。</div>'}</section>
      ${filtered.visibleCount > visible.length ? `<div style="text-align:center"><button type="button" class="btn-pill" id="loadMoreJunk">加载更多（剩余 ${filtered.visibleCount - visible.length} 件）</button></div>` : ""}`;
      attachFallbacks(mountEl);
      const onSearch = utils.debounce((val) => {
        junkState.search = val;
        junkState.limit = PAGE_SIZE2;
        renderJunk(mountEl, junk);
        const next = mountEl.querySelector("#junkSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(val.length, val.length);
        }
      }, 180);
      mountEl.querySelector("#junkSearch")?.addEventListener("input", (e) => onSearch(e.target.value));
      mountEl.querySelector("#junkSort")?.addEventListener("change", (e) => {
        junkState.sort = e.target.value;
        renderJunk(mountEl, junk);
      });
      mountEl.onclick = (event) => {
        const sw = event.target.closest("[data-switch-mkt]");
        if (sw)
          return onNavigate(sw.dataset.switchMkt);
        const tierBtn = event.target.closest("[data-junk-tier]");
        if (tierBtn) {
          junkState.tier = tierBtn.dataset.junkTier;
          junkState.limit = PAGE_SIZE2;
          return renderJunk(mountEl, junk);
        }
        if (event.target.closest("#junkOrderBtn")) {
          junkState.order = junkState.order === "desc" ? "asc" : "desc";
          return renderJunk(mountEl, junk);
        }
        if (event.target.closest("#loadMoreJunk")) {
          junkState.limit += PAGE_SIZE2;
          renderJunk(mountEl, junk);
        }
      };
    }
    function renderBaro(mountEl, baro, junk) {
      const suggested = market.suggestedRate(junk) || 7.5;
      const activeRate = Number(baroState.rate) > 0 ? Number(baroState.rate) : suggested;
      const compared = market.compareBaro(baro, { rate: activeRate, junkSnapshot: junk });
      const needle = baroState.search.trim().toLowerCase();
      const rows = compared.rows.filter((r) => {
        if (baroState.filter === "tradable" && !r.tradable)
          return false;
        if (baroState.filter !== "all" && baroState.filter !== "tradable" && r.conclusion !== baroState.filter)
          return false;
        return !needle || [r.zh, r.en, r.item].some((f) => String(f || "").toLowerCase().includes(needle));
      });
      const badgeOf = (c) => ({ coin: "badge-green", plat: "badge-rose", even: "badge-amber", unknown: "badge-muted" })[c] || "badge-muted";
      const rowsHtml = rows.map((r) => {
        const wfmHref = utils.safeUrl(r.wfmUrl);
        return `<div class="market-row">
      <img class="rank-thumb" src="${esc(assets.resolveMarketIcon(r))}" alt="${esc(r.zh || r.en)}" data-fb-mkt="${esc(r.zh || r.en)}" loading="lazy" />
      <div class="rank-body">
        <div class="rank-title">${esc(r.zh || r.en)} ${r.tradable ? '<span class="badge badge-green" style="font-size:10.5px;padding:1px 6px">可交易</span>' : ""}</div>
        <div class="rank-meta mono"><span>${esc(r.en || "")}</span><span>·</span><span>${utils.formatNumber(r.ducats)} 杜卡德</span><span>·</span><span>${utils.formatNumber(r.credits)} 星币</span>${r.criticalRate != null ? `<span>· 临界 ${utils.formatNumber(r.criticalRate, 2)} D/P</span>` : ""}</div>
      </div>
      <div class="market-metrics mono">
        <div class="metric-cell"><div class="metric-label">币买折算</div><div class="metric-val">${r.coinCost != null ? `${utils.formatNumber(r.coinCost, 1)}P` : "—"}</div></div>
        <div class="metric-cell"><div class="metric-label">市场最低</div><div class="metric-val">${r.platCost != null ? `${utils.formatNumber(r.platCost, 1)}P` : "不可交易"}</div></div>
        <span class="badge ${badgeOf(r.conclusion)}">${esc(r.conclusionLabel)}${r.savings != null ? ` (${r.savings >= 0 ? "+" : ""}${utils.formatNumber(r.savings, 1)}P)` : ""}</span>
        ${wfmHref ? `<a class="btn-ghost" style="padding:4px 9px;font-size:11.5px;text-decoration:none" href="${esc(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ""}
      </div>
    </div>`;
      }).join("");
      mountEl.innerHTML = `
      <section class="card toolbar">
        <div class="section-head" style="margin-bottom:0">
          <div style="display:flex;align-items:center;gap:11px">
            <img src="${esc(assets.resolveIcon("baro-prism"))}" alt="巴罗奸商" width="38" height="38" />
            <div><div class="section-kicker">BARO KI'TEER · ${esc(baro?.location || "虚空中继站")}</div><h1 class="section-title">虚空商人实时比价台</h1></div>
          </div>
          <button type="button" class="btn-pill" data-switch-mkt="junk">查看 605 件垃圾行情 →</button>
        </div>
        <div class="tag-row">
          <span class="badge ${baro?.active ? "badge-green" : "badge-amber"}">${baro?.active ? "奸商正在营业" : "等待下期到来"}</span>
          <span class="badge badge-green mono">币买更省 ${compared.summary.coin}</span>
          <span class="badge badge-rose mono">白金更省 ${compared.summary.plat}</span>
          <span class="badge badge-muted mono">不可交易 ${compared.summary.unknown}</span>
        </div>
        <div class="filter-bar">
          <input type="search" id="baroSearch" class="input-box" placeholder="搜索巴罗本期商品…" value="${esc(baroState.search)}" />
          <label class="section-sub" style="margin:0;white-space:nowrap">自定义汇率(D/P)</label>
          <input type="number" id="baroRateInput" class="input-box mono" style="max-width:105px;flex:0 0 auto" min="1" step="0.1" value="${esc(activeRate.toFixed(2))}" />
          <button type="button" class="btn-ghost" id="baroResetRate">用参考汇率 (${suggested})</button>
        </div>
        <div class="tag-row">
          ${[["tradable", `仅可交易 (${compared.summary.tradable})`], ["coin", `币买更省 (${compared.summary.coin})`], ["plat", `白金更省 (${compared.summary.plat})`], ["all", `全部库存 (${compared.rows.length})`], ["unknown", `不可交易 (${compared.summary.unknown})`]].map(([k, lbl]) => `<button type="button" class="chip-btn ${baroState.filter === k ? "is-active" : ""}" data-baro-filter="${k}">${lbl}</button>`).join("")}
        </div>
      </section>
      <section class="market-list">${rowsHtml || '<div class="card">当前筛选下没有巴罗商品。</div>'}</section>`;
      attachFallbacks(mountEl);
      const onSearch = utils.debounce((val) => {
        baroState.search = val;
        renderBaro(mountEl, baro, junk);
        const next = mountEl.querySelector("#baroSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(val.length, val.length);
        }
      }, 180);
      mountEl.querySelector("#baroSearch")?.addEventListener("input", (e) => onSearch(e.target.value));
      mountEl.querySelector("#baroRateInput")?.addEventListener("change", (e) => {
        const v = Number(e.target.value);
        if (Number.isFinite(v) && v > 0) {
          baroState.rate = v;
          renderBaro(mountEl, baro, junk);
        }
      });
      mountEl.onclick = (event) => {
        const sw = event.target.closest("[data-switch-mkt]");
        if (sw)
          return onNavigate(sw.dataset.switchMkt);
        const fb = event.target.closest("[data-baro-filter]");
        if (fb) {
          baroState.filter = fb.dataset.baroFilter;
          return renderBaro(mountEl, baro, junk);
        }
        if (event.target.closest("#baroResetRate")) {
          baroState.rate = null;
          renderBaro(mountEl, baro, junk);
        }
      };
    }
    return {
      render(mountEl, mode = "junk") {
        const snap = getSnapshot() || {};
        const junk = snap.junk || market.getJunkSnapshot();
        const baro = snap.baro || market.getBaroSnapshot();
        if (mode === "baro")
          renderBaro(mountEl, baro, junk);
        else
          renderJunk(mountEl, junk);
      },
      setJunkTier(tier) {
        junkState.tier = tier || "all";
        junkState.limit = PAGE_SIZE2;
      },
      setSearch(q, mode = "junk") {
        if (mode === "baro")
          baroState.search = String(q || "");
        else {
          junkState.search = String(q || "");
          junkState.limit = PAGE_SIZE2;
        }
      }
    };
  }

  // prototypes/05-community-cards/views/questGuide3dView.js
  var QUEST_STATUS = {
    done: { label: "已完成", cls: "badge-green" },
    ready: { label: "可开启", cls: "badge-amber" },
    blocked: { label: "前置未解", cls: "badge-rose" }
  };
  function createQuestGuide3dView(deps) {
    const { quests, news, mastery, assets, utils, onStateChanged, onOpenItem } = deps;
    const esc = utils.escapeHtml;
    const questState = { arc: "all", status: "all", search: "" };
    let tipCategory = "all";
    const blueprintModes = new Set;
    const findFrame = (name) => {
      const key = String(name || "").toLowerCase();
      return mastery.items.find((i) => i.name?.toLowerCase() === key || i.en?.toLowerCase() === key) || null;
    };
    function renderQuests(mountEl) {
      const stats = quests.getStats();
      const pct = stats.total ? Math.round(stats.done / stats.total * 100) : 0;
      const nextMain = quests.nextMainQuest();
      const list = quests.list(questState);
      const arcChips = [
        `<button type="button" class="chip-btn ${questState.arc === "all" ? "is-active" : ""}" data-arc="all">全部章节 (${stats.total})</button>`,
        ...quests.questArcs.map((a) => `<button type="button" class="chip-btn ${questState.arc === a.k ? "is-active" : ""}" data-arc="${esc(a.k)}">${esc(a.n)}</button>`)
      ].join("");
      const cardsHtml = list.map((q) => {
        const meta = QUEST_STATUS[q.status] || QUEST_STATUS.blocked;
        const wikiUrl = utils.safeUrl(q.wikiZh || q.wiki);
        const prereqs = (q.prereqs || []).map((id) => ({ name: quests.byId.get(id)?.name || id, done: quests.isDone(id) }));
        return `<article class="card card-hover quest-card is-${esc(q.status)}">
        <div class="section-head" style="margin-bottom:0">
          <div style="min-width:0"><strong style="font-size:15px">${esc(q.name)}</strong><div class="section-sub" style="margin:2px 0 0;font-size:12px">${esc(q.en)}${q.mr ? ` · MR ${Number(q.mr)}` : ""}</div></div>
          <span class="badge ${meta.cls}">${meta.label}</span>
        </div>
        <p class="section-sub" style="margin:0;font-size:12.5px">${esc(q.desc || q.start || "暂无剧情说明")}</p>
        ${prereqs.length ? `<div class="tag-row">${prereqs.map((p) => `<span class="tag-chip ${p.done ? "is-green" : ""}">${p.done ? "✓" : "○"} ${esc(p.name)}</span>`).join("")}</div>` : ""}
        ${Array.isArray(q.rewards) && q.rewards.length ? `<div class="section-sub" style="margin:0;font-size:12px">奖励：${esc(q.rewards.slice(0, 3).join(" · "))}</div>` : ""}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:auto;padding-top:4px">
          ${q.status === "done" ? `<button type="button" class="btn-ghost" data-uncomplete="${esc(q.id)}">撤销完成</button>` : `<button type="button" class="btn-primary" data-complete="${esc(q.id)}">${q.missingPrerequisites.length ? `连同 ${q.missingPrerequisites.length} 前置完成` : "标记完成"}</button>`}
          ${wikiUrl ? `<a class="btn-ghost" href="${esc(wikiUrl)}" target="_blank" rel="noopener noreferrer">百科 ↗</a>` : ""}
        </div>
      </article>`;
      }).join("");
      mountEl.innerHTML = `
      <section class="card toolbar">
        <div class="section-head" style="margin-bottom:0">
          <div><div class="section-kicker">QUEST TRACKER · ${stats.total} QUESTS</div><h1 class="section-title">系列任务与前置链追踪</h1></div>
          <div class="tag-row">
            <span class="badge badge-green mono">已完成 ${stats.done}/${stats.total} (${pct}%)</span>
            ${nextMain ? `<button type="button" class="btn-primary" data-complete="${esc(nextMain.id)}">推进主线：${esc(nextMain.name)}</button>` : ""}
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="tag-row">${arcChips}</div>
        <div class="filter-bar">
          <input type="search" id="questSearch" class="input-box" placeholder="搜索系列任务名称或简介…" value="${esc(questState.search)}" />
          <select id="questStatus" class="select-box" aria-label="任务状态过滤">
            <option value="all" ${questState.status === "all" ? "selected" : ""}>全部状态</option>
            <option value="ready" ${questState.status === "ready" ? "selected" : ""}>当前可开启 (${stats.ready})</option>
            <option value="blocked" ${questState.status === "blocked" ? "selected" : ""}>前置未解 (${stats.blocked})</option>
            <option value="done" ${questState.status === "done" ? "selected" : ""}>已完成 (${stats.done})</option>
          </select>
          <span class="section-sub mono" style="margin:0">显示 ${list.length} 项</span>
        </div>
      </section>
      <section class="quest-grid">${cardsHtml || '<div class="card" style="grid-column:1/-1">没有符合条件的系列任务。</div>'}</section>`;
      const onSearch = utils.debounce((v) => {
        questState.search = v;
        renderQuests(mountEl);
        const next = mountEl.querySelector("#questSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(v.length, v.length);
        }
      }, 180);
      mountEl.querySelector("#questSearch")?.addEventListener("input", (e) => onSearch(e.target.value));
      mountEl.querySelector("#questStatus")?.addEventListener("change", (e) => {
        questState.status = e.target.value;
        renderQuests(mountEl);
      });
      mountEl.onclick = (event) => {
        const arc = event.target.closest("[data-arc]");
        if (arc) {
          questState.arc = arc.dataset.arc;
          return renderQuests(mountEl);
        }
        const comp = event.target.closest("[data-complete]");
        if (comp) {
          quests.complete(comp.dataset.complete, { withPrerequisites: true });
          return onStateChanged();
        }
        const uncomp = event.target.closest("[data-uncomplete]");
        if (uncomp) {
          quests.uncomplete(uncomp.dataset.uncomplete);
          return onStateChanged();
        }
      };
    }
    function renderBuilds(mountEl) {
      const builds = news.getPopularBuilds();
      mountEl.innerHTML = `
      <section class="card"><div class="section-head" style="margin-bottom:0"><div><div class="section-kicker">POPULAR WARFRAME BUILDS</div><h1 class="section-title">热门战甲配卡流派详情</h1></div><span class="badge">${builds.length} 套社区精选</span></div></section>
      <section class="build-grid">
        ${builds.map((b) => {
        const match = findFrame(b.frame);
        return `<article class="card card-hover build-card">
            <div class="build-head">
              <img class="build-avatar" src="${esc(assets.resolveItemIcon(match || {}))}" alt="${esc(b.frame)}" data-fb-build="${esc(b.frame)}" />
              <div style="min-width:0;flex:1">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2 class="section-title" style="margin:0;font-size:17px">${esc(b.frame)}</h2><span class="badge">${esc(b.role)}</span></div>
                <p class="section-sub" style="margin:4px 0 0">${esc(b.playstyle)}</p>
              </div>
            </div>
            <div><div class="section-kicker" style="margin-bottom:6px">核心 MOD 配置</div><div class="tag-row">${b.mods.map((m) => `<span class="tag-chip">${esc(m)}</span>`).join("")}</div></div>
            <div><div class="section-kicker" style="margin-bottom:6px">推荐赋能</div><div class="tag-row">${b.arcanes.map((a) => `<span class="tag-chip is-green">${esc(a)}</span>`).join("")}</div></div>
            ${match ? `<div style="margin-top:auto"><button type="button" class="btn-pill" data-build-item="${esc(match.id)}">查看战甲获取与精通状态</button></div>` : ""}
          </article>`;
      }).join("")}
      </section>`;
      mountEl.querySelectorAll("img[data-fb-build]").forEach((img) => assets.attachFallback(img, findFrame(img.dataset.fbBuild) || img.dataset.fbBuild));
      mountEl.onclick = (e) => {
        const btn = e.target.closest("[data-build-item]");
        if (btn)
          onOpenItem(btn.dataset.buildItem);
      };
    }
    function renderRoadmap(mountEl) {
      const brief = news.getVersionBrief();
      const roadmap = news.getBeginnerRoadmap();
      const tips = news.getQuickTips(tipCategory);
      mountEl.innerHTML = `
      <section class="card">
        <div class="section-head"><div><div class="section-kicker">BEGINNER TO ENDGAME</div><h1 class="section-title">萌新开图 5 阶段成长路线</h1></div><span class="badge">${esc(brief.version)} · ${esc(brief.updatedAt)}</span></div>
        <p class="section-sub" style="margin:0 0 12px">${esc(brief.summary)}</p>
        <div class="roadmap-list">${roadmap.map((r) => `<article class="roadmap-step"><div class="section-kicker">${esc(r.stage)}</div><strong style="font-size:15px">${esc(r.goal)}</strong><ul>${r.tasks.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></article>`).join("")}</div>
      </section>
      <section class="card">
        <div class="section-head">
          <div><div class="section-kicker">COMMUNITY QUICK TIPS</div><h2 class="section-title">紫卡、遗物与交易玩家贴士</h2></div>
          <div class="tag-row">${["all", "紫卡", "遗物", "交易"].map((c) => `<button type="button" class="chip-btn ${tipCategory === c ? "is-active" : ""}" data-tip-cat="${esc(c)}">${c === "all" ? "全部" : esc(c)}</button>`).join("")}</div>
        </div>
        <div class="waterfall-grid">${tips.map((t) => `<article class="tip-card"><div style="display:flex;justify-content:space-between;gap:6px;align-items:center"><strong style="font-size:14px">${esc(t.title)}</strong><span class="badge badge-amber">${esc(t.category)}</span></div><p class="section-sub" style="margin:0;font-size:12.5px">${esc(t.detail)}</p></article>`).join("")}</div>
      </section>`;
      mountEl.onclick = (e) => {
        const btn = e.target.closest("[data-tip-cat]");
        if (btn) {
          tipCategory = btn.dataset.tipCat;
          renderRoadmap(mountEl);
        }
      };
    }
    function renderShowcase3d(mountEl) {
      const models = assets.get3dCatalog();
      mountEl.innerHTML = `
      <section class="card"><div class="section-head" style="margin-bottom:0"><div><div class="section-kicker">SCULTA-3D GALLERY · ${models.length} MODELS</div><h1 class="section-title">奥罗金暖阳 3D 模型与蓝图展柜</h1></div><span class="badge badge-blue">水密流形 · GLB / SVG</span></div></section>
      <section class="gallery3d-grid">
        ${models.map((m) => {
        const showBp = blueprintModes.has(m.id);
        const glbHref = utils.safeUrl(m.glbUrl);
        return `<article class="card card-hover build-card">
            <div class="model-stage"><img src="${esc(showBp ? m.blueprintUrl : m.previewUrl)}" alt="${esc(m.nameZh)}" /></div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><strong style="font-size:15.5px">${esc(m.nameZh)}</strong><span class="badge badge-amber">${esc(m.category)}</span></div>
            <div class="section-sub" style="margin:-4px 0 0;font-size:12px">${esc(m.nameEn)}</div>
            <p class="section-sub" style="margin:0;font-size:12.5px">${esc(m.desc)}</p>
            <div class="tag-row mono"><span class="tag-chip is-muted">顶点 ${m.stats?.vertices || 0}</span><span class="tag-chip is-muted">三角面 ${m.stats?.triangles || 0}</span><span class="tag-chip is-green">${m.stats?.watertight ? "水密 ✓" : "模型"}</span></div>
            <div style="display:flex;gap:8px;margin-top:auto">
              <button type="button" class="btn-pill" style="flex:1" data-toggle-bp="${esc(m.id)}">${showBp ? "切回 3D 渲染" : "查看蓝图线稿"}</button>
              ${glbHref ? `<a class="btn-ghost" href="${esc(glbHref)}" download>GLB ↓</a>` : ""}
            </div>
          </article>`;
      }).join("")}
      </section>`;
      mountEl.onclick = (e) => {
        const btn = e.target.closest("[data-toggle-bp]");
        if (!btn)
          return;
        const id = btn.dataset.toggleBp;
        if (blueprintModes.has(id))
          blueprintModes.delete(id);
        else
          blueprintModes.add(id);
        renderShowcase3d(mountEl);
      };
    }
    return {
      render(mountEl, mode = "quests") {
        if (mode === "builds")
          renderBuilds(mountEl);
        else if (mode === "roadmap")
          renderRoadmap(mountEl);
        else if (mode === "showcase3d")
          renderShowcase3d(mountEl);
        else
          renderQuests(mountEl);
      },
      setSearch(q) {
        questState.search = String(q || "");
      }
    };
  }

  // prototypes/05-community-cards/main.js
  var ROUTES = new Set([
    "feed",
    "bounties",
    "arsenal",
    "junk",
    "baro",
    "quests",
    "builds",
    "roadmap",
    "showcase3d"
  ]);
  async function bootstrap() {
    const topEl = document.getElementById("topBarMount");
    const mainEl = document.getElementById("mainColumn");
    const sidebarEl = document.getElementById("assistantSidebar");
    const modalHost = document.getElementById("detailModalHost");
    const toastHost = document.getElementById("toastHost");
    let container;
    try {
      container = await createAppContainer({ basePath: "../../" });
    } catch (error) {
      mainEl.innerHTML = '<div class="card boot-card"><h2>初始化失败</h2><p id="bootErrText"></p></div>';
      const errEl = mainEl.querySelector("#bootErrText");
      if (errEl)
        errEl.textContent = String(error?.message || error);
      return;
    }
    let currentRoute = ROUTES.has(location.hash.slice(1)) ? location.hash.slice(1) : "feed";
    let snapshot = container.initialSnapshot;
    function showToast(message) {
      if (!toastHost)
        return;
      const node = document.createElement("div");
      node.className = "toast-msg";
      node.textContent = String(message || "");
      toastHost.appendChild(node);
      window.setTimeout(() => node.remove(), 2600);
    }
    function navigate(route, { scroll = true } = {}) {
      if (!ROUTES.has(route))
        return;
      currentRoute = route;
      if (location.hash.slice(1) !== route)
        history.replaceState(null, "", `#${route}`);
      topView.setActive(route);
      renderMain();
      if (scroll)
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
    const shared = {
      mastery: container.mastery,
      market: container.market,
      worldState: container.worldState,
      quests: container.quests,
      weekly: container.weekly,
      news: container.news,
      assets: container.assets,
      utils: container.utils,
      getSnapshot: () => snapshot,
      onNavigate: (route) => navigate(route),
      onToast: showToast
    };
    const arsenalView = createArsenalCardsView({
      ...shared,
      modalHost,
      onStateChanged: () => renderAll()
    });
    const marketView = createMarketCardsView(shared);
    const questGuideView = createQuestGuide3dView({
      ...shared,
      onOpenItem: (id) => arsenalView.openDetail(id),
      onStateChanged: () => renderAll()
    });
    const bountyBoard = createBountyBoardComponent({
      bounties: container.bounties,
      assets: container.assets,
      utils: container.utils,
      onNotify: showToast
    });
    const feedView = createCommunityFeedView({
      ...shared,
      onOpenItem: (id) => arsenalView.openDetail(id),
      onSelectJunkTier: (tier) => marketView.setJunkTier(tier)
    });
    const assistantView = createAssistantSidebarView({
      ...shared,
      onStateChanged: () => renderAll()
    });
    const topView = createTopCapsulesView({
      assets: container.assets,
      utils: container.utils,
      onNavigate: (route) => navigate(route),
      onSearch: (query) => {
        if (currentRoute === "junk" || currentRoute === "baro") {
          marketView.setSearch(query, currentRoute);
          return renderMain();
        }
        if (currentRoute === "quests") {
          questGuideView.setSearch(query);
          return renderMain();
        }
        arsenalView.setSearch(query);
        navigate("arsenal");
      },
      onRefresh: async () => {
        snapshot = await container.refreshAll({ force: true });
        topView.setSourceStatus(snapshot);
        renderAll();
        showToast("已刷新星图实况与市场行情");
      }
    });
    function renderMain() {
      if (currentRoute === "feed")
        feedView.render(mainEl);
      else if (currentRoute === "bounties")
        bountyBoard.render(mainEl, { onRefresh: async () => {
          snapshot = await container.refreshAll({ force: true });
        } });
      else if (currentRoute === "arsenal")
        arsenalView.render(mainEl);
      else if (currentRoute === "junk" || currentRoute === "baro")
        marketView.render(mainEl, currentRoute);
      else
        questGuideView.render(mainEl, currentRoute);
    }
    function renderAll() {
      renderMain();
      assistantView.render(sidebarEl);
    }
    topView.render(topEl);
    topView.setActive(currentRoute);
    topView.setSourceStatus(snapshot);
    renderAll();
    window.addEventListener("solrelay:data-updated", (e) => {
      if (e?.detail) {
        snapshot = e.detail;
        topView.setSourceStatus(snapshot);
        renderAll();
      }
    });
    window.addEventListener("hashchange", () => {
      const next = location.hash.slice(1);
      if (ROUTES.has(next) && next !== currentRoute)
        navigate(next);
    });
    const timer = window.setInterval(() => {
      assistantView.tick(sidebarEl);
      if (currentRoute === "bounties")
        bountyBoard.tick(mainEl);
    }, 1000);
    window.addEventListener("beforeunload", () => window.clearInterval(timer));
  }
  bootstrap();
})();
