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

  // prototypes/showcase.js
  var PROTOTYPES = [
    {
      id: "01-editorial-portal",
      code: "方案 A",
      title: "暖阳杂志资讯门户",
      brand: "暖阳中继站 · SolRelay",
      reference: "IGN / 游民星空 / 篝火营地",
      href: "./01-editorial-portal/index.html",
      hero: "hero-cetus-dawn",
      palette: ["#FAF6F0", "#FFFDF9", "#D97706", "#C2410C", "#292524"],
      ia: "新闻驱动 · 顶部实时快讯条 + 杂志头版 8/4 编辑流 + 5 大顶栏频道",
      audience: "喜欢每日先刷热点、版本速报、行情与活动资讯的综合玩家",
      tags: ["实时快讯 Ticker", "8/4 杂志头版", "详情侧滑抽屉", "3D 器物卡"]
    },
    {
      id: "02-wiki-encyclopedia",
      code: "方案 B",
      title: "晨光百科图鉴",
      brand: "日冕秘典 · Heliodex",
      reference: "Prydwen / Game8 / 现代灰机 Wiki",
      href: "./02-wiki-encyclopedia/index.html",
      hero: "hero-foundry-amber",
      palette: ["#FFFDF7", "#F4EFE6", "#D97706", "#4D7C0F", "#2D261E"],
      ia: "知识树驱动 · 左固定分类树 + 中高密度检索表 + 右常驻详情检视栏",
      audience: "重度查图鉴、刷段位、对比数据与配装效率的工具党玩家",
      tags: ["跨库 / 统一搜索", "三栏百科结构", "表/卡双视图", "右侧免跳页检视"]
    },
    {
      id: "03-tactical-bento",
      code: "方案 C",
      title: "黄金时刻 Bento 仪表盘",
      brand: "星阳工坊 · SolFrame",
      reference: "Warframe Hub / Mobalytics / OP.GG",
      href: "./03-tactical-bento/index.html",
      hero: "hero-solaris-bazaar",
      palette: ["#F6EFE6", "#FFFFFF", "#B45309", "#E11D48", "#27201A"],
      ia: "行动优先 · 首屏 12 列 Bento 总控驾驶舱 + 底部悬浮磨砂 Dock",
      audience: "每天上线先看「四界时钟 / 周常 / 段位环 / 巴罗风向」的高效玩家",
      tags: ["12 列 Bento 首屏", "段位环形仪", "底部悬浮 Dock", "即时打卡"]
    },
    {
      id: "04-orokin-sunlit-guild",
      code: "方案 D",
      title: "奥罗金暖阳圣殿",
      brand: "金曦星图 · Aurelia Codex",
      reference: "官方专题站 / Genshin Honey 典藏版",
      href: "./04-orokin-sunlit-guild/index.html",
      hero: "hero-orokin-relay",
      palette: ["#FCF9F2", "#F8F2E6", "#C59B38", "#2B5B84", "#2B2318"],
      ia: "玩家成长旅程分幕 · 按启程/铸造/虚空市集/星象厅/典藏馆五殿组织",
      audience: "偏爱 Warframe 奥罗金典雅美学、重视开图阶段与 3D 藏品仪式感的玩家",
      tags: ["五重暖阳殿堂", "奥罗金鎏金美学", "3D 工程三视图展台", "成长路线轴"]
    },
    {
      id: "05-community-cards",
      code: "方案 E",
      title: "暖橘社区攻略工具箱",
      brand: "曦光天诺 · DawnTenno",
      reference: "TapTap / 小黑盒 / NGA 现代社区流",
      href: "./05-community-cards/index.html",
      hero: "hero-community-plaza",
      palette: ["#FBF7F2", "#FFF1E0", "#EA580C", "#F59E0B", "#231B16"],
      ia: "高频工具箱 + 社区流混合 · 顶 8 枚彩色快捷胶囊 + 左资讯榜单 / 右随身小助手",
      audience: "习惯移动端/轻量化社区榜单、随手算汇率与打卡的休闲/活跃玩家",
      tags: ["8 大工具胶囊", "今日巴罗/垃圾热榜", "右栏随身助手", "白金杜卡德换算"]
    }
  ];
  var ART_LABELS = [
    ["hero-cetus-dawn", "晨曦希图斯奥罗金高塔 · 方案 A"],
    ["hero-foundry-amber", "琥珀日光天诺铸造台 · 方案 B/C"],
    ["hero-solaris-bazaar", "金沙落日虚空市集 · 市场/奸商"],
    ["hero-orokin-relay", "暖阳白玉奥罗金圣殿 · 方案 D"],
    ["hero-community-plaza", "暖橘晨光天诺广场 · 方案 E"]
  ];
  async function init() {
    const container = await createAppContainer({ basePath: "../" });
    const { repo, worldState, mastery, market, assets, storage, utils } = container;
    const esc = utils.escapeHtml;
    const roster = await repo.loadShowcaseMeta();
    let pickedProto = storage.get("showcase.pickedProto", "01-editorial-portal");
    let pickedBrand = storage.get("showcase.pickedBrand", "solrelay");
    const renderLiveStrip = () => {
      const cycles = worldState.computeCycles();
      const stats = mastery.getStats();
      const junk = market.getJunkSnapshot();
      const gold = junk?.tiers?.find((t) => t.key === "gold");
      const items = [
        ["cetus-sun", `希图斯 ${cycles.cetus.label}`, utils.formatCountdown(cycles.cetus.remainingSeconds)],
        ["vallis-thermia", `山谷 ${cycles.vallis.label}`, utils.formatCountdown(cycles.vallis.remainingSeconds)],
        ["deimos-wyrm", `魔胎 ${cycles.cambion.label}`, utils.formatCountdown(cycles.cambion.remainingSeconds)],
        ["duviri-spiral", `双衍 ${cycles.duviri.label}`, utils.formatCountdown(cycles.duviri.remainingSeconds)],
        ["ducat-coin", "金垃圾参考", gold?.refPrice ? `${gold.refPrice} P` : "—"],
        ["solrelay-mark", "当前军械库", `${stats.mrLabel} · ${stats.mastered}/${stats.total}`]
      ];
      document.getElementById("liveStrip").innerHTML = items.map(([ico, label, val]) => `
      <span class="live-chip">
        <img src="${esc(assets.resolveIcon(ico))}" alt="">
        <span>${esc(label)}</span>
        <strong>${esc(val)}</strong>
      </span>
    `).join("");
    };
    const renderProtos = () => {
      document.getElementById("protoGrid").innerHTML = PROTOTYPES.map((p) => `
      <article class="proto-card ${pickedProto === p.id ? "picked" : ""}">
        <a class="proto-cover" href="${esc(p.href)}">
          <img src="${esc(assets.resolveGenerated(p.hero))}" alt="${esc(p.title)}" loading="lazy">
          <span class="proto-badge">${esc(p.code)} · ${esc(p.brand)}</span>
          <button type="button" class="vote-btn ${pickedProto === p.id ? "on" : ""}" data-pick-proto="${esc(p.id)}">
            ${pickedProto === p.id ? "★ 已标记心仪" : "☆ 标记心仪"}
          </button>
        </a>
        <div class="proto-body">
          <div class="proto-top">
            <h3>${esc(p.title)}</h3>
            <span class="proto-ref">${esc(p.reference)}</span>
          </div>
          <p class="proto-ia">${esc(p.ia)}</p>
          <div class="palette-row" aria-label="配色预览">
            ${p.palette.map((c) => `<span class="swatch" style="background:${esc(c)}" title="${esc(c)}"></span>`).join("")}
          </div>
          <div class="proto-tags">${p.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>
          <div class="proto-foot">
            <span style="font-size:12px;color:var(--muted)">${esc(p.audience)}</span>
            <a class="proto-open" href="${esc(p.href)}">打开体验 →</a>
          </div>
        </div>
      </article>
    `).join("");
      document.getElementById("matrixBody").innerHTML = PROTOTYPES.map((p) => `
      <tr>
        <td><strong>${esc(p.code)}</strong> ${esc(p.title)}</td>
        <td>${esc(p.reference)}</td>
        <td>${p.palette.map((c) => `<span class="swatch" style="display:inline-block;vertical-align:middle;margin-right:4px;background:${esc(c)}"></span>`).join("")}</td>
        <td>${esc(p.ia)}</td>
        <td>${esc(p.audience)}</td>
        <td><a class="proto-open" href="${esc(p.href)}">进入 →</a></td>
      </tr>
    `).join("");
    };
    const renderBrands = () => {
      const candidates = roster?.brandCandidates || [];
      document.getElementById("brandGrid").innerHTML = candidates.map((b) => `
      <button type="button" class="brand-card ${pickedBrand === b.id ? "picked" : ""}" data-pick-brand="${esc(b.id)}">
        <span class="brand-en">${esc(b.en)}${b.recommended ? " · 主推" : ""}</span>
        <h3>${esc(b.zh)}</h3>
        <p>${esc(b.tagline)}</p>
      </button>
    `).join("");
    };
    const modelModes = {};
    const renderModelsAndArt = () => {
      const catalog = assets.get3dCatalog();
      document.getElementById("modelsGrid").innerHTML = catalog.map((m) => {
        const mode = modelModes[m.id] || "render";
        const src = mode === "blueprint" ? m.blueprintUrl : m.previewUrl;
        return `
        <article class="model-card">
          <div class="model-stage"><img src="${esc(src)}" alt="${esc(m.nameZh)}"></div>
          <div class="model-head">
            <h3>${esc(m.nameZh)}</h3>
            <button type="button" class="mini-btn" data-toggle-model="${esc(m.id)}">
              ${mode === "blueprint" ? "切换 3D 渲染" : "查看工程蓝图"}
            </button>
          </div>
          <div class="model-meta">${esc(m.nameEn)} · ${m.stats?.vertices || 0} verts / ${m.stats?.faces || 0} faces · watertight</div>
          <p style="margin:0;font-size:13px;color:var(--muted)">${esc(m.desc)}</p>
        </article>
      `;
      }).join("");
      document.getElementById("artStrip").innerHTML = ART_LABELS.map(([key, caption]) => `
      <figure class="art-thumb" style="margin:0">
        <img src="${esc(assets.resolveGenerated(key))}" alt="${esc(caption)}" loading="lazy">
        <figcaption><span>${esc(caption)}</span></figcaption>
      </figure>
    `).join("");
    };
    const renderTeam = () => {
      const members = roster?.members || [];
      document.getElementById("teamGrid").innerHTML = members.map((m) => `
      <article class="team-card">
        <h3>${esc(m.roleZh)}</h3>
        <div class="team-meta">${esc(m.agent)} · ${esc(m.model)} (${esc(m.effort)})</div>
        <p>${esc((m.owns || []).join("；"))}</p>
      </article>
    `).join("");
    };
    document.addEventListener("click", (e) => {
      const pBtn = e.target.closest("[data-pick-proto]");
      if (pBtn) {
        e.preventDefault();
        pickedProto = pBtn.dataset.pickProto;
        storage.set("showcase.pickedProto", pickedProto);
        renderProtos();
        return;
      }
      const bBtn = e.target.closest("[data-pick-brand]");
      if (bBtn) {
        pickedBrand = bBtn.dataset.pickBrand;
        storage.set("showcase.pickedBrand", pickedBrand);
        renderBrands();
        return;
      }
      const mBtn = e.target.closest("[data-toggle-model]");
      if (mBtn) {
        const id = mBtn.dataset.toggleModel;
        modelModes[id] = modelModes[id] === "blueprint" ? "render" : "blueprint";
        renderModelsAndArt();
      }
    });
    renderLiveStrip();
    renderProtos();
    renderBrands();
    renderModelsAndArt();
    renderTeam();
    setInterval(renderLiveStrip, 1000);
  }
  init();
})();
