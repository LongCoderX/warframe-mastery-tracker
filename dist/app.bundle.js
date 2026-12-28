(() => {
  // src/core/uiUtils.js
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

  // src/core/storageAdapter.js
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

  // src/core/dataRepository.js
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
    async loadOfficialNews() {
      const isFile = this.win?.location?.protocol === "file:";
      if (!isFile) {
        const data = await this._firstJson("news", [
          [`${this.basePath}news/official-zh.json`, "static"],
          [`${this.basePath}market/news.json`, "static"]
        ]);
        if (data)
          return data;
      }
      const embedded = this._embedded("news");
      if (embedded) {
        this.sources.news = "embedded";
        return embedded;
      }
      return null;
    }
    async loadWeeklyBrief() {
      const isFile = this.win?.location?.protocol === "file:";
      if (!isFile) {
        const data = await this._firstJson("weeklyBrief", [
          [`${this.basePath}market/weekly-brief.json`, "static"]
        ]);
        if (data)
          return data;
      }
      const embedded = this._embedded("weeklyBrief");
      if (embedded) {
        this.sources.weeklyBrief = "embedded";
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
      if (!isFile) {
        manifest = await this.fetchJson(`${this.basePath}assets/manifest.json`, { optional: true });
      }
      manifest = manifest || this._embedded("manifest") || {};
      return { manifest };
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
      const [junk, baro, bounties, worldState, officialNews, weeklyBrief, assets] = await Promise.all([
        this.loadMarketJunk({ refresh: force }),
        this.loadMarketBaro({ refresh: force }),
        this.loadBounties({ refresh: force }),
        this.loadWorldState(),
        this.loadOfficialNews(),
        this.loadWeeklyBrief(),
        this.loadAssetConfigs()
      ]);
      return { data, junk, baro, bounties, worldState, officialNews, weeklyBrief, assets };
    }
  }

  // src/core/worldStateService.js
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
        news: Array.isArray(remote?.news) ? remote.news : [],
        notices
      };
    }
  }

  // src/core/masteryService.js
  var STORAGE_KEY = "masteryProgress";
  var VALID_STATES = new Set([0, 1, 2]);
  var BLOCKED_KEYS2 = new Set(["__proto__", "constructor", "prototype"]);
  function compareEnAscii(left, right) {
    const a = String(left.en || left.name || "").toLowerCase();
    const b = String(right.en || right.name || "").toLowerCase();
    if (a < b)
      return -1;
    if (a > b)
      return 1;
    return 0;
  }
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
      this.groupOrder = new Map(this.groups.map((group, index) => [group.k, index]));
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
    query({ group = "all", status = "all", search = "", sort = "ingame", order = "asc" } = {}) {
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
        if (sort === "ingame") {
          if (group === "all") {
            const leftGroup = this.groupOrder?.get(left.group) ?? 999;
            const rightGroup = this.groupOrder?.get(right.group) ?? 999;
            if (leftGroup !== rightGroup)
              return (leftGroup - rightGroup) * direction;
          }
          return compareEnAscii(left, right) * direction || String(left.name || "").localeCompare(String(right.name || ""), "zh-CN");
        }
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

  // src/core/marketService.js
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

  // src/core/questService.js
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
    completeAllMainQuests() {
      const ordered = [];
      for (const quest of this.quests) {
        if (quest.cat === "main" && !this.completed.has(quest.id)) {
          this._collectPrerequisites(quest.id, ordered, new Set);
        }
      }
      const unique = [];
      const seen = new Set;
      for (const questId of ordered) {
        if (!seen.has(questId) && !this.completed.has(questId)) {
          seen.add(questId);
          unique.push(questId);
          this.completed.add(questId);
        }
      }
      if (unique.length)
        this._save();
      return { ok: true, completed: unique };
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

  // src/core/weeklyService.js
  var STORAGE_KEY3 = "weekly.state";
  var WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  var FALLBACK_CATEGORIES = [
    { id: "shop", label: "每周必换商店" },
    { id: "activity", label: "高难周常与副本" },
    { id: "limited", label: "限时活动与轮换" }
  ];
  var FALLBACK_TASKS = [
    {
      id: "teshin-steel-path",
      category: "shop",
      title: "Teshin · 钢铁之路荣誉",
      where: "中继站 · Teshin",
      todo: "消耗钢铁精华兑换本周轮换奖励",
      rewards: ["每周轮换荣誉奖励"]
    },
    {
      id: "iron-wake-palladino",
      category: "shop",
      title: "地球 · 钢铁守望（Palladino）",
      where: "地球 · 钢铁守望",
      todo: "消耗裂罅碎块兑换本周限购物品",
      rewards: ["未开裂罅 MOD ×2", "35,000 赤毒", "裂罅破解器", "现金"]
    },
    {
      id: "archon-hunt",
      category: "activity",
      title: "执刑官猎杀",
      where: "星图 · 三阶段连战",
      todo: "完成本周三阶段执刑官猎杀任务",
      rewards: ["执刑官源力石"]
    },
    {
      id: "deep-archimedea",
      category: "activity",
      title: "深层科研",
      where: "火卫二 · 解剖圣所（消耗 2 次衰退室脉冲）",
      todo: "连续完成本周三阶段深层科研任务",
      rewards: ["执刑官源力石", "高阶近战赋能", "衰退室奖池"]
    },
    {
      id: "duviri-circuit",
      category: "activity",
      title: "双衍王境 · 无尽回廊",
      where: "双衍王境（普通 / 钢铁之路）",
      todo: "推进本周普通战甲轨道与钢铁灵化轨道",
      rewards: ["战甲蓝图", "灵化之源"]
    },
    {
      id: "nightwave-weekly",
      category: "activity",
      title: "午夜电波 · 本周行动",
      where: "轨道飞行器 · 午夜电波",
      todo: "完成本周主要周常行动累积声望",
      rewards: ["泥炭萃取物", "奥罗金催化剂", "奥罗金反应堆"]
    }
  ];
  function normalizeTask(raw) {
    if (!raw || typeof raw !== "object" || !raw.id)
      return null;
    const details = Array.isArray(raw.details) ? raw.details.filter((g) => g && typeof g === "object" && g.label && Array.isArray(g.items)).map((g) => ({ label: String(g.label), items: g.items.map((x) => String(x)) })) : null;
    return {
      id: String(raw.id),
      category: String(raw.category || "activity"),
      title: String(raw.title || raw.id),
      where: String(raw.where || ""),
      todo: String(raw.todo || raw.description || ""),
      rewards: Array.isArray(raw.rewards) ? raw.rewards.map((r) => String(r)) : [],
      note: raw.note ? String(raw.note) : "",
      details: details && details.length ? details : null
    };
  }
  function normalizeBrief(brief) {
    const validTasks = Array.isArray(brief?.tasks) ? brief.tasks.map(normalizeTask).filter(Boolean) : [];
    const tasks = validTasks.length ? validTasks : FALLBACK_TASKS.map(normalizeTask);
    const validCats = Array.isArray(brief?.categories) ? brief.categories.filter((c) => c && typeof c === "object" && c.id && c.label).map((c) => ({ id: String(c.id), label: String(c.label) })) : [];
    return {
      weekKey: String(brief?.weekKey || ""),
      edition: String(brief?.edition || "国际服每周必做速查"),
      updatedAt: String(brief?.updatedAt || ""),
      categories: validCats.length ? validCats : FALLBACK_CATEGORIES.map((c) => ({ ...c })),
      tasks
    };
  }
  function weekInfo(now) {
    const date = new Date(Number(now));
    const daysSinceMonday = (date.getUTCDay() + 6) % 7;
    const resetMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday);
    const key = new Date(resetMs).toISOString().slice(0, 10);
    return { key, resetAt: new Date(resetMs).toISOString(), nextResetAt: new Date(resetMs + WEEK_MS).toISOString() };
  }

  class WeeklyService {
    constructor({ storage, clock = () => Date.now(), brief = null } = {}) {
      this.storage = storage;
      this.clock = clock;
      this.brief = normalizeBrief(brief);
    }
    setBrief(brief) {
      if (!brief || !Array.isArray(brief.tasks) || !brief.tasks.length)
        return false;
      this.brief = normalizeBrief(brief);
      return true;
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
      const tasks = this.brief.tasks;
      const done = new Set(state.done.filter((id) => tasks.some((task) => task.id === id)));
      return {
        ...info,
        weekKey: info.key,
        briefWeekKey: this.brief.weekKey || info.key,
        edition: this.brief.edition,
        updatedAt: this.brief.updatedAt || info.key,
        categories: this.brief.categories.map((c) => ({ ...c })),
        tasks: tasks.map((task) => ({ ...task, done: done.has(task.id) })),
        completed: done.size,
        total: tasks.length,
        history: state.history
      };
    }
    setDone(id, done = true) {
      const tasks = this.brief.tasks;
      if (!tasks.some((task) => task.id === id))
        return false;
      const { state } = this._currentState();
      const values = new Set(state.done);
      if (done)
        values.add(id);
      else
        values.delete(id);
      state.done = tasks.map((task) => task.id).filter((taskId) => values.has(taskId));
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

  // src/core/newsGuideService.js
  var VERSION_BRIEF = {
    edition: "暖阳中继站 · SolRelay",
    version: "官方公告",
    updatedAt: "2026-12",
    summary: "聚合 Warframe 官方公告、四界实时时钟、全平原赏金监控、军械库精通与虚空市集行情。",
    highlights: [
      { title: "Prime 重生新年活动即将上线", url: "https://www.warframe.com/en/news/prime-resurgence-new-years-event-2027", date: "2026-12-22", tag: "Prime" },
      { title: "在线收听《Warframe：Tau》官方原声带", url: "https://www.warframe.com/news/warframe-tau-official-soundtrack", date: "2026-12-15", tag: "官方影音" },
      { title: "在《Warframe：Tau》中觉醒于一个新的星系", url: "https://www.warframe.com/tau", date: "2026-12-09", tag: "官方公告" }
    ]
  };
  var POPULAR_BUILDS = [
    {
      id: "revenant",
      frame: "Revenant Prime",
      role: "无敌生存 / 高难通用",
      mods: ["催眠护盾", "盲怒", "瞬时坚毅", "持久力 Prime", "川流不息 Prime", "简化"],
      arcanes: ["蜕化·升腾", "赋能·充沛"],
      playstyle: "核心堆技能强度拉高「催眠皮肤」免伤层数，配集团卡「催眠护盾」为全队兜底，仲裁、执刑官与钢铁之路最稳生存位。"
    },
    {
      id: "wisp",
      frame: "Wisp Prime",
      role: "全能辅助 / 移速攻速",
      mods: ["暗影 聚精会神", "盲怒", "持久力 Prime", "川流不息 Prime", "适应", "融合储能池"],
      arcanes: ["蜕化·升腾", "蜕化·效能"],
      playstyle: "三色储能池提供生命上限、回复、射速攻速与控场电击，兼顾团队生存、跑图效率与裂隙速刷。"
    },
    {
      id: "saryn",
      frame: "Saryn Prime",
      role: "大范围清图 / 武器增伤",
      mods: ["延伸", "过度延展", "暗影 聚精会神", "持久力 Prime", "川流不息 Prime", "翻滚防护"],
      arcanes: ["蜕化·升腾", "赋能·充沛"],
      playstyle: "以「毒性孢子」配合「剧毒鞭笞」持续扩散腐蚀伤害，精英圣殿突袭与防御清图标杆。"
    },
    {
      id: "mesa",
      frame: "Mesa Prime",
      role: "自动锁敌爆发",
      mods: ["心志偏狭", "弹指瞬技", "瞬时坚毅", "持久力 Prime", "川流不息 Prime", "适应"],
      arcanes: ["赋能·迅速", "赋能·充沛"],
      playstyle: "2 技能「靶场」+ 3 技能「破碎护盾」提供 95% 弹道减伤，4 技能「和平使者」极速倾泻火力清理全场。"
    }
  ];
  var BEGINNER_GUIDE = {
    principle: "主线剧情 + 星球接合点绝对优先：先把普通星图一路推到塞德娜与虚空，不要在前 20 小时死磕夜灵平野或奥布山谷声望。",
    mustUnlockEarly: [
      {
        title: "① 第一时间加入满研究氏族道场",
        when: "开局 MR 0–2 立刻做",
        detail: "建造氏族钥匙进入道场，直接用现金复制 Wukong、Nezha、伊格尼斯·亡魂、各类武器蓝图与龙钥（开火卫二遗迹腐化 MOD 必备）。"
      },
      {
        title: "② 主线优先推进《第二场梦》→《内战》",
        when: "打通天王星 / 塞德娜接合点",
        detail: "这两条主线是 Warframe 真正的分水岭：解锁指挥官、专精学派、每日突击与裂罅（紫卡）系统，并白送强力近战「破碎的战争之剑」。"
      },
      {
        title: "③ 提前筹备《新纪之战》双硬前置",
        when: "进入冥王星前就顺手准备",
        detail: "开启《新纪之战》必须先完成《澎湃狂潮》（造出「航道星舰」）并完成《惊惧之心》（造出「虚空锐将」殁世机甲，材料可在火卫二殁世幽都刷取或交易部件）。提前准备可避免主线卡关！"
      },
      {
        title: "④ 支线《僵局协议》与主线《新纪之战》白送神器",
        when: "MR 4 起 / 通关新纪之战",
        detail: "《僵局协议》直接送「驱魔之刃」（全星图通杀回旋刃）；《新纪之战》送「太始弓」（无限弹药高暴击，可直接打钢铁之路）。"
      }
    ],
    starterFrames: [
      {
        name: "Wukong",
        en: "Wukong",
        mr: 0,
        role: "首选全能生存甲",
        source: "氏族道场「Tenno 实验室」直接复制蓝图",
        reason: "1 技能「天圣双身」自动帮打、2 技能「筋斗游云」高速飞行无视激光并回血、3 技能「三头六臂」高护甲 + 3 次被动免死，公认萌新开图最强保姆甲。"
      },
      {
        name: "Rhino",
        en: "Rhino",
        mr: 0,
        role: "零门槛护盾坦克",
        source: "金星「Fossa」刺杀 Boss 豺狼掉落部件",
        reason: "2 技能「钢化皮肤」提供独立无敌护盾与完全免控，3 技能「战吼」稳定增伤，不吃稀有 MOD 也能平推整个普通星图。"
      },
      {
        name: "Nezha",
        en: "Nezha",
        mr: 0,
        role: "高机动免控生存",
        source: "氏族道场「Tenno 实验室」直接复制蓝图",
        reason: "3 技能「混天火绫」提供 90% 减伤并免疫异常与击倒，2 技能「乾坤火圈」产血蓝球续航极强，手感轻快。"
      }
    ],
    starterWeapons: [
      {
        name: "海克",
        en: "Hek",
        mr: 4,
        slot: "主武器 · 霰弹枪",
        source: "轨道飞行器商店 25,000 现金买蓝图",
        reason: "前期单发伤害最扎实的霰弹枪，装上基础伤害与多重射击（进阶配钢铁防线「散射正义」），轻松秒杀全部星球接合点魅影。"
      },
      {
        name: "驱魔之刃",
        en: "Xoris",
        mr: 4,
        slot: "近战 · 回旋刃",
        source: "金星支线《僵局协议》通关直接赠送",
        reason: "蓄力投掷后按重击空中引爆，超大范围必触电击异常，一套基础暴击/重击卡即可清穿整个普通星图。"
      },
      {
        name: "伊格尼斯·亡魂",
        en: "Ignis Wraith",
        mr: 9,
        slot: "主武器 · 火焰喷射器",
        source: "氏族道场「化学实验室」直接复制蓝图",
        reason: "大范围穿透火焰扫图，不用精准瞄准、推图开箱效率极高，MR 9 必做的主力清图武器。"
      },
      {
        name: "太始弓",
        en: "Nataruk",
        mr: 0,
        slot: "主武器 · 弓箭（进阶）",
        source: "主线《新纪之战》通关直接赠送（自带催化剂）",
        reason: "完美蓄力具备极高暴击、无限弹药与无限穿透，拿到后可直接胜任仲裁、执刑官与钢铁之路开荒。"
      }
    ]
  };
  var BEGINNER_ROADMAP = [
    { stage: "1 · 启程开图", goal: "地球 → 金星 → 水星 → 火星（主线优先）", tasks: ["完成《觉醒》《沃尔的战利品》，立刻加入满研氏族", "刷金星「豺狼」做 Rhino 或道场直接拿 Wukong", "升到 MR 4 造「海克」，做支线《僵局协议》拿「驱魔之刃」"] },
    { stage: "2 · 接合点平推", goal: "火卫一 / 谷神星 → 木星 → 土星 → 天王星", tasks: ["沿接合点任务直推主线，火卫二刷遗迹攒基础腐化 MOD（盲怒/瞬时坚毅/弹指瞬技/心志偏狭）", "同步开启《第二场梦》与《内战》，解锁指挥官与突击", "升到 MR 9 在道场复制「伊格尼斯·亡魂」提升清图效率"] },
    { stage: "3 · 新纪筹备", goal: "提前完成《澎湃狂潮》与《惊惧之心》", tasks: ["建造「航道星舰」并顺手造出「虚空锐将」殁世机甲", "打通冥王星与塞德娜接合点，完成《牺牲》拿 Excalibur Umbra", "推进《新纪之战》领取主力神器「太始弓」"] },
    { stage: "4 · 扎里曼与仲裁", goal: "清空全部普通星图节点，解锁仲裁与钢铁之路", tasks: ["完成《扎里曼的天使》获取「奏凯」等灵化武器与「蜕化」系列赋能", "打仲裁换取全套「镀层」MOD（如「镀层 分裂膛室」）与「翻滚防护」「适应」", "开启钢铁之路，用 Teshin 每周轮换与无尽回廊获取灵化之源"] },
    { stage: "5 · 终局周常", goal: "稳定收割高价值周常与终局配装", tasks: ["每周清执刑官猎杀、解剖圣所衰退室 ×5、深层科研 / 时光科研", "地球·钢铁守望向 Palladino 换未开裂罅，无尽回廊拿核心灵化武器（如灵化托里德）", "结合虚空市集比价与全平原赏金监控按需补齐收藏"] }
  ];
  var QUICK_TIPS = [
    { category: "MOD 基石", title: "优先升满核心基础卡与镀层卡", detail: "膛线/黄蜂螫刺/压迫点先升到 8 级即可省大量内融核心；进仲裁后第一时间换齐「镀层 分裂膛室」「适应」「翻滚防护」。" },
    { category: "阿耶精华", title: "高效率刷阿耶精华靠平原赏金", detail: "希图斯/奥布山谷/魔胎之境高阶赏金均掉落「阿耶精华」（用于瓦奇娅兑换出库 Prime 遗物），可在「平原赏金」页添加监控。" },
    { category: "遗物", title: "金部件一定四人光辉轮换", detail: "用虚空光体将遗物精炼至「光辉」后，在招募频道组 4 人同遗物车队，稀有金部件掉率从 10% 跃升至约 34.4%。" },
    { category: "交易", title: "国际服优先以 Warframe Market 为准", detail: "买卖 Prime 部件、P 卡与赋能先查 WFM 中文站实时在线最低卖单；巴罗在港时高于临界汇率选杜卡德币买更划算。" }
  ];
  var EDITORIAL_GUIDES = [
    {
      id: "guide-archimedea-tactics",
      audience: "veteran",
      tag: "高难打法",
      audienceLabel: "老仓鼠",
      readTime: "约 4 分钟",
      date: "打法攻略",
      title: "深层科研 & 时光科研：词条拆解与稳过打法",
      summary: "针对性拆解超宏衰减、能量缩减、弹药亏空、如履刀尖与咫尺之限五大个人减益，附镜像防御、传承种收割与刺杀分关打法及 34 分取舍思路。",
      thumbItem: "Revenant Prime",
      thumbIcon: "solrelay-mark",
      translationSource: "editorial-guide",
      highlights: ["个人减益应对", "分关打法", "34 分取舍"],
      contentMd: `## 深层科研 & 时光科研：词条拆解与稳过打法

> 解剖圣所「深层科研」与霍瓦尼亚「时光科研」真正决定翻车率的不是敌人等级，而是**个人减益与随机备选装备的叠加限制**。进本前先逐条拆解减益、把生存与续航兜底，再安排输出手段。

## 个人减益针对性拆解

- **超宏衰减（护盾/超宏防护大幅削弱或受限）**：不要硬扛白字伤害，改用机制无敌或高频率盾闸循环。最稳方案是自带 \`Revenant Prime\`（2 技能「催眠皮肤」按层数完全免疫伤害，配集团卡「催眠护盾」顺手给全队兜底），或用「简短喘息」搭配「翻滚防护」卡无敌帧。
- **能量缩减（能量上限压缩或回蓝受阻）**：避开高耗蓝站桩流派，改用 \`Zenurik\` 专精井、\`赋能·充沛\`、\`平衡\`（配产球同伴或技能）、\`猎人肾上腺素\`（血甲受击回蓝），或直接切自充能/无蓝耗机制战甲（如 Hildryn、Lavos、Protea、Garuda）。
- **弹药亏空（备弹与拾取大幅缩减）**：直接绕开常规弹药池。优先用高倍率近战（如电击扩散体系），或带电池类无限回复武器与灵化武器（充能后使用独立灵化弹匣，如 \`托里德\`、\`奏凯\`、\`毒囊双枪\`）。
- **如履刀尖（触地持续掉血/挂负面）**：全程保持子弹跳、空中滞空滑翔与抓墙重置滞空的节奏，搭配指挥官「魔导·修复」或生命窃取类回复手段兜底，切忌长时间贴地站桩。
- **咫尺之限（技能范围严重缩水）**：放弃依赖大范围控场或清图的技能甲，直接换成不吃范围的**武器增益甲**（如 Rhino 战吼、Mirage 黯然失色、Chroma 怨怒护甲、Saryn 毒伤增幅、Gauss 射速装填）。

## 分关实战打法要点

1. **镜像防御**：防守目标血线压力大且多方向刷怪。核心是提前控场、积极拾取地图符文为目标回血，并优先点杀卓越者与重型单位；队友切忌分散跑远把怪拉散，导致符文刷新偏远且漏捡。
2. **传承种收割**：护送阶段紧跟目标节奏、及时清掉周围干扰怪；进入收割战斗后用高单体爆发武器（如灵化 \`奏凯\`、\`毒囊双枪\`、\`托里德\`）迅速压低传承种血线，留好保命位移应对突进与范围技能。
3. **刺杀关**：Boss 普遍带有动态伤害衰减与多阶段机制，单纯堆单发大数字容易被衰减吞掉。优先准备高射速、多段触发或稳定剥甲手段，全队保持持续机动规避高伤技能，队友倒地时切指挥官虚空模式安全拉人。

## 为什么建议舍弃最后 1 个词条（34 分 vs 37 分）

- 科研奖池中全部核心高价值奖励（执刑官源力石、高阶赋能与关键掉落）在 **34 分**即已拿满；拉满 **37 分**通常只多出一笔少量附带代币，性价比极低。
- 只要随机池里战甲或武器不顺手，**果断放弃 1 个最恶心的限制位**（例如放弃限定战甲位改带 \`Revenant Prime\`，或放弃限定武器位改带毕业灵化武器），保住 34 分核心奖池一把稳过，是最理性的周常打法。`
    },
    {
      id: "guide-incarnon-sp-builds",
      audience: "veteran",
      tag: "终局配装",
      audienceLabel: "老仓鼠",
      readTime: "约 4 分钟",
      date: "打法攻略",
      title: "钢铁之路毕业配卡公式与灵化之源武器梯度",
      summary: "吃透基伤、多重、双暴、元素与派系歧视独立乘区，掌握主武器与近战电击扩散通用配卡骨架，并梳理无尽回廊与扎里曼核心灵化武器定位。",
      thumbItem: "Torid",
      thumbIcon: "solrelay-mark",
      translationSource: "editorial-guide",
      highlights: ["伤害乘区公式", "近战·侵染体系", "灵化武器梯度"],
      contentMd: `## 钢铁之路毕业配卡公式与灵化之源武器梯度

> 钢铁之路敌人血量与护甲大幅抬升，配卡最忌讳把同一乘区堆到严重稀释。理解独立乘区，一套通用骨架就能轻松配通 90% 的终局武器。

## 伤害乘区核心公式

- 最终输出遵循乘法结构：**基础伤害 × 多重射击 × 暴击倍率期望 × 元素伤害 × 派系歧视（或异况增伤）× 射速/攻速**。
- 尽量让 8 个卡槽分别占据独立乘区，而不是同时塞入多张同类基伤卡或多余元素卡。

## 主武器与副武器通用框架

1. **多重与异况打底**：主武器核心必带 \`镀层 分裂膛室\` + \`镀层 步枪才能\`（按目标异常种数补独立基伤；注意直击弹道类吃满加成，纯范围爆炸段通常不吃）；副武器对应换成 \`镀层 弹头扩散\` + 镀层触发卡。
2. **双暴与清甲手段**：暴击几率 + 暴击伤害拉满期望，配合病毒（冰 + 毒）触发放大生命伤害；高暴击步枪可带 \`猎人 战备\` 稳定挂切割流血无视护甲，或用腐蚀/火焰做剥甲直伤。
3. **基伤位交给武器赋能**：主武器装 \`主要·无情\`（清图轻松叠满 360% 基伤并送装填/备弹）或 \`主要·死首\`（精准爆头武器更高爆头倍率），即可省下传统基伤卡槽改插射速、元素或派系歧视卡。

## 近战电击扩散流（侵染体系）

- 围绕赋能 **\`近战·侵染\`**（触发电击异常时有几率将自身元素异常大范围扩散至周围敌人）构建，是目前清图最省心的高波近战模板。
- **核心骨架**：\`异况超量\` + \`急进猛突\` + \`创口溃烂\` + 攻速 + 攻击范围 + 单电击元素（可搭配毒气或爆炸，保持电击权重稳定触发赋能）。
- 实战叠高连击倍率后，配合同伴或副武器铺底异常，一刀即可连锁融化整片怪群。

## 无尽回廊与扎里曼核心灵化武器推荐

- **\`托里德\`（无尽回廊）**：当前泛用度最高的清图王者。击中身体即可充能无需爆头，灵化形态为高双暴连锁光束，通杀钢铁之路、中断与科研。
- **\`奏凯\`（扎里曼）**：自带 2000% 非暴击增伤进化分支，单体爆发秒伤极其恐怖，执刑官、精英重怪与科研刺杀首选。
- **\`毒囊双枪\`（无尽回廊）**：爆头激活被动后巨幅提升射速与毒伤，灵化形态自带自动跳弹连锁，副武器天花板之一。
- **\`拉特昂\`（无尽回廊）**：灵化发射高伤弹跳火球，兼顾进化剥甲能力，窄地形与高波防御清场效率极高。
- **\`伯斯顿\`（无尽回廊）**：超大灵化弹匣与高速连发火球，手感顺滑、续航极佳，适合持久战与中断压制。
- **\`斯特朗\`（无尽回廊）**：霰弹基底叠加超高基础暴击与触发，灵化范围爆炸干脆利落，清图与破盾兼顾。
- **\`陶瓷匕首\`（无尽回廊）**：自带超高初始连击叠层进化，既是强力重击近战，也是各类吃近战卡槽技能甲的顶级白板底材。

## 配卡避坑要点

- 灵化进化务必匹配流派（如 \`奏凯\` 走非暴击高伤路线时不要堆暴击率，以免稀释 2000% 增伤期望）。
- 镀层卡与 \`主要·无情\` 需要击杀暖机，开局先集火脆皮单位或用技能补刀叠起前两层，后续即可一路滚雪球秒怪。`
    },
    {
      id: "guide-endgame-farms",
      audience: "veteran",
      tag: "高效农场",
      audienceLabel: "老仓鼠",
      readTime: "约 4 分钟",
      date: "打法攻略",
      title: "高效资源农场：利润收割者、夜灵三傻与虚空洪流打法",
      summary: "三大终局高收益农场实战拆解：Chroma 利润收割者 3–4 分钟现金速刷、Volt + 绝路 Prime 夜灵三傻破盾节奏，以及扎里曼全能虚空洪流一鱼三吃。",
      thumbItem: "Volt Prime",
      thumbIcon: "solrelay-mark",
      translationSource: "editorial-guide",
      highlights: ["利润收割者现金", "夜灵三傻破盾", "全能虚空洪流"],
      contentMd: `## 高效资源农场：利润收割者、夜灵三傻与虚空洪流打法

> 终局阶段刷资源拼的不是肝度，而是**单小时单位收益**。把利润收割者、夜灵三傻与扎里曼全能虚空洪流三条线跑顺，现金、赋能、专精与钢铁精华都能成倍提速。

## 一、利润收割者（现金速刷天花板）

- **收益翻倍机制**：利润收割者固定掉落 \`125,000\` 现金。在其倒地吐钱点附近放 **Chroma 4 技能「利欲龙骸」**（稳定现金 ×2），配合同伴 MOD **\`丰裕寻回者\`**（概率额外翻倍）、商城现金加成与中继站现金祝福，熟练后 **3–4 分钟一把**，单局轻松进账 \`500,000–1,000,000\` 现金。
- **全元素覆盖配装**：Boss 护盾每次只吃 1 种特定元素。用**主武器 + 副武器 + 近战武器**尽量铺齐全部物理、单元素与复合元素；遇到未覆盖元素立刻切指挥官用增幅器射击，可强制刷新下一轮护盾元素。
- **速刷流程**：召唤重武器配辐射高双暴速拆四腿与本体；护盾塔阶段用高机动快速打掉全部护盾塔，避免拖入增援消耗战。

## 二、夜灵平野三傻（赋能与专精）

- **核心框架**：首选 **\`Volt Prime\`**，3 技能「电磁屏障」既能大幅提高指挥官增幅器暴击伤害，也能叠加电伤与暴伤协助主武器一枪破关节。主武器推荐 **\`绝路 Prime\`** 走辐射（火 + 电）高双暴配卡，狙击镜倍率稳定一枪秒关节。
- **破盾节奏**：专精绑定 **\`Madurai\`**，开「虚空重击」拿高额增伤，配合 **\`177\` 或 \`777\` 增幅器**（搭永恒根除 / 永恒猛攻赋能）瞬间打穿三傻护盾。
- **气球充能要点**：进门第一时间抓 1 个诱饵气球并打小夜灵充能变蓝，确保兆力使破第一个关节前已锁住不瞬移；其余气球在推进途中补齐（兆力使 2 球、巨力使 3 球、水力使 3 球），保证三连捕获吃满光辉碎块与赋能。

## 三、扎里曼全能虚空洪流（赋能 + 钢铁精华 + 破遗物）

- **一鱼三吃逻辑**：当钢铁之路「全能裂缝」刷在扎里曼「虚空洪流」时，单局可同时收割 **扎里曼赋能 + 钢铁精华 + 遗物开箱**，是目前综合价值最高的常驻高难农场之一。
- **实战效率要点**：
  1. 吃维托质球封闭驱魔器优先选高机动甲（Titania、Volt、Gauss、Wukong），明显压缩单轮耗时。
  2. 每封完 3 个驱魔器会刷出 2 只 Thrax 单位（掉落蜕化/永恒系列赋能），打掉肉身后立刻切指挥官用增幅器收掉灵体，避免拖慢刷怪节奏。
  3. 顺手唤醒并击杀地图里的**虚空天使**多拿一份赋能与羽翎；溢出的低价赋能可去解剖圣所分解为沃斯弗，定向兑换高价赋能包变现白金。

## 实战避坑要点

- 利润收割者需要奥布山谷「索拉里斯联盟」声望达到 5 级才能接赏金，未满级前可先用指数之场过渡现金。
- 进三傻或全能洪流队前提前分工（破盾 / 破关节 / 抓气球，或跑球 / 守点 / 清天使），效率能直接翻倍。`
    },
    {
      id: "guide-star-chart-route",
      audience: "newbie",
      tag: "萌新开图",
      audienceLabel: "萌新",
      readTime: "约 3 分钟",
      date: "打法攻略",
      title: "萌新开图总纲：主线优先与必开前置避坑指南",
      summary: "规划从 MR 0 到通关《新纪之战》的最短开图路径：优先推星球接合点与核心主线、立刻加满研氏族、提前备齐航道星舰与虚空锐将防止卡关。",
      thumbItem: "Wukong",
      thumbIcon: "solrelay-mark",
      translationSource: "editorial-guide",
      highlights: ["主线优先", "满研氏族", "新纪双前置"],
      contentMd: `## 萌新开图总纲：主线优先与必开前置避坑指南

> 萌新前 20 小时最容易踩的坑，就是在地球夜灵平野或金星奥布山谷死磕声望与赏金。前期开放世界怪物偏硬、声望上限低，正确做法是**沿着星球接合点一路把主线推到塞德娜与虚空**，等核心系统全部解锁再回头刷平原。

## 开图必做四步走

1. **MR 0–2 立刻加入满研究氏族道场**
   - 在招募频道找一个无门槛满研氏族，造好氏族钥匙进道场后，直接用现金复制 **\`Wukong\`**、**\`Nezha\`**、**\`伊格尼斯·亡魂\`** 蓝图，以及刷火卫二遗迹腐化 MOD 必备的 4 把**龙钥**蓝图。
2. **直推三大分水岭主线：《第二场梦》→《内战》→《牺牲》**
   - 紧盯接合点条件解锁天王星与塞德娜。通关《第二场梦》解锁指挥官与专精学派；通关《内战》解锁每日突击、裂罅（紫卡）系统并白送近战「破碎的战争之剑」；通关《牺牲》直接白嫖 \`Excalibur Umbra\` 与暗影系列 MOD。
3. **提前筹备《新纪之战》双硬前置（严防卡关）**
   - 开启大型主线《新纪之战》必须同时具备两件装备：完成支线 **《澎湃狂潮》建造「航道星舰」**，以及完成火卫二任务 **《惊惧之心》建造「虚空锐将」殁世机甲**。
   - 推到土星、天王星时就顺手推进这两条支线并攒材料（虚空锐将损坏部件也可直接低价交易收齐），能避免主线进度临门一脚被制造时间卡死。
4. **顺手白嫖两把通杀星图的神器**
   - **MR 4 起做金星支线《僵局协议》**：通关白送回旋刃 **「驱魔之刃」**，蓄力重击引爆清图效率极高，能一路打穿普通星图。
   - **通关主线《新纪之战》**：直接白送自带催化剂的 **「太始弓」**，完美蓄力高暴击且无限弹药，拿到就能直接进仲裁和钢铁之路开荒。

## 新手避坑清单

- 开局送的 **50 不可交易白金**全部留着买**战甲槽位与武器槽位**，千万不要用来加速制造或买商店现金包。
- 任何装备在练满 **30 级拿完精通经验**前不要卖；出售前先在本站「军械库 → 武器依赖图」查一下它是不是其他武器的合成材料，省得二次重造。`
    },
    {
      id: "guide-starter-builds",
      audience: "newbie",
      tag: "开荒配装",
      audienceLabel: "萌新",
      readTime: "约 4 分钟",
      date: "打法攻略",
      title: "零氪开荒配卡入门：高生存战甲与主输出武器养成",
      summary: "精选 3 款零门槛生存开图甲与 4 把平民推图主力武器，手把手讲清 MOD 升阶省内融核心铁律、火卫二腐化卡刷取与仲裁镀层卡衔接路线。",
      thumbItem: "Hek",
      thumbIcon: "solrelay-mark",
      translationSource: "editorial-guide",
      highlights: ["三款生存甲", "四把平民神器", "8 级省核铁律"],
      contentMd: `## 零氪开荒配卡入门：高生存战甲与主输出武器养成

> 普通星图和前期高难并不需要昂贵的紫卡或 Prime 装备。选对零门槛高生存战甲 + 扎实输出武器，再把内融核心花在刀刃上，零氪也能一路平推到钢铁之路。

## 一、三款零门槛生存开图甲

- **\`Wukong\`（氏族 Tenno 实验室蓝图）**：全能开荒保姆甲。1 技能「天圣双身」自动帮打，2 技能 **「筋斗游云」** 高速飞行无视激光并瞬回满血（间谍、救援与跑图神技），3 技能「三头六臂」叠加高护甲，自带 3 次被动免死容错极高。
- **\`Rhino\`（金星 Fossa 刺杀豺狼掉落）**：新手最稳坦克。2 技能「钢化皮肤」提供独立无敌护盾与完全免控，3 技能「战吼」稳定增伤，不吃稀缺 MOD 也能硬刚全部星球接合点。
- **\`Nezha\`（氏族 Tenno 实验室蓝图）**：高机动免控生存甲。3 技能 **「混天火绫」** 提供 90% 减伤并免疫异常与击倒，2 技能 **「乾坤火圈」** 击杀大量产出血球蓝球，续航手感一流。

## 二、四把平民推图主力武器

1. **\`海克\`（MR 4，商店现金买蓝图）**：前期单发伤害最硬的霰弹枪。装齐基础伤害、多重射击与元素卡，进阶可装钢铁防线集团卡 **「散射正义」**（+200% 多重射击），轻松秒杀全部接合点魅影。
2. **\`驱魔之刃\`（MR 4，《僵局协议》白送）**：全星图通杀回旋刃。核心手法为**长按近战蓄力投掷，飞到怪堆正中再按重击键空中引爆**，超大范围必定触发电击异常，配一套基础暴击/重击卡即可清穿星图。
3. **\`伊格尼斯·亡魂\`（MR 9，氏族化学实验室蓝图）**：大范围穿透火焰喷射器，不用精准瞄准、推图顺带扫箱子效率极高，MR 9 必造。
4. **\`太始弓\`（通关《新纪之战》白送）**：自带奥罗金催化剂，拉弓停在蓄力条高亮区间松手触发完美蓄力，超高暴击、无限弹药与无限穿透，可直接打进钢铁之路。

## 三、MOD 升阶铁律与进阶路线

- **10 级银/金卡先升到 8 级即可**：例如「膛线」「黄蜂螫刺」「生命力」等 10 级卡，从 8 级拉满到 10 级消耗的内融核心与现金占总成本的 **75%**。前期统一升到 8 级最省资源，战斗力差距微乎其微。
- **火卫二遗迹刷齐 4 张核心腐化卡**：带上道场复制的 4 把龙钥打火卫二普通捕获/歼灭开宝库，重点拿到 **\`盲怒\`**、**\`瞬时坚毅\`**、**\`弹指瞬技\`**、**\`心志偏狭\`**（顺手收 \`过度延展\`），这是几乎所有战甲配卡的真正基石。
- **进仲裁后立刻换齐镀层与生存神卡**：清空普通星图节点开启「仲裁」后，优先用生息精华兑换 **\`镀层 分裂膛室\`**、**\`镀层 弹头扩散\`**、**\`镀层 步枪才能\`** 以及 **\`适应\`**、**\`翻滚防护\`**，立刻具备进军钢铁之路的底气。

## 配卡避坑提醒

- **4–5 张升到 6–8 级的核心卡**（基伤 + 多重 + 双暴 + 复合元素）远强于塞满 8 张 0 级卡；容量不够时先卸掉低收益杂卡，集中给核心卡升级。`
    },
    {
      id: "guide-void-economy",
      audience: "newbie",
      tag: "虚空经济",
      audienceLabel: "萌新",
      readTime: "约 3 分钟",
      date: "打法攻略",
      title: "虚空经济指南：阿耶精华、遗物光辉车队与 WFM 交易",
      summary: "零氪实现槽位与白金自由的必修课：平原高阶赏金刷阿耶精华、4 人同遗物光辉轮换把金部件概率提到 34.4%、用 WFM 查价避坑与巴罗临界汇率比价。",
      thumbItem: "",
      thumbIcon: "baro-prism",
      translationSource: "editorial-guide",
      highlights: ["阿耶精华赏金", "光辉车队 34.4%", "WFM & 奸商比价"],
      contentMd: `## 虚空经济指南：阿耶精华、遗物光辉车队与 WFM 交易

> Warframe 国际服最大的魅力之一在于**白金可通过玩家交易稳定赚取**。掌握阿耶精华、遗物车队、WFM 比价与巴罗汇率四件事，零氪也能轻松实现战甲/武器槽位与外观自由。

## 一、平原高阶赏金高效刷「阿耶精华」

- **\`阿耶精华\`** 可在火星玛鲁市集或商城找 **瓦奇娅** 兑换当期「Prime 重生」的出库 Prime 遗物，是获取绝版 Prime 战甲与高价武器部件的关键货币。
- 最高效的刷法是刷**希图斯、奥布山谷或魔胎之境的高阶赏金**（副选虚空快速捕获）。可在本站「平原赏金」页添加阿耶精华监控，轮换到高掉落赏金池时集中收割。

## 二、4 人同遗物「光辉」轮换（10% → 34.4%）

- 未精炼遗物单开稀有（金）部件概率仅 **2%**；消耗 100 虚空光体精炼为 **「光辉」** 后，单人概率升至 **10%**。
- 开高价金部件绝不要单排盲开！在招募频道组 **4 人同款光辉遗物车队**（如喊「古纪 X1 光辉 3=1」），结算时四人可任选彼此开出的奖励，单局至少出 1 个金部件的概率跃升至 **约 34.4%**。
- 日常攒虚空光体和刷 Prime 垃圾优先打**虚空裂缝的捕获或歼灭**，1–2 分钟一把节奏最快。

## 三、用 Warframe Market（WFM）赚白金、避溢价

- 国际服买卖 Prime 部件、P 卡、集团卡与赋能，一律先查 **Warframe Market（WFM 国际服中文站）** 实时「游戏中在线」最低卖单，避开游戏内交易频道常见的 2–3 倍溢价。
- **稳健赚白金路线**：把多余的火卫二腐化 MOD、满声望集团卡、成套 Prime 蓝图或多余金垃圾按在线均价挂单到 WFM，保持在线刷图等买家私聊即可持续进账白金。

## 四、巴罗奸商临界汇率比价与防误卖

- 虚空商人巴罗每两周到港一次。衡量某件可交易 P 卡或武器该**用杜卡德币自己换**还是**直接用白金在 WFM 收**，核心看**临界汇率（杜卡德币 ÷ 市价白金）**：
  - 商品汇率低于你的垃圾兑换成本时，用杜卡德币自己买更划算；
  - 高于临界汇率时，把 Prime 垃圾换成白金直接收成品更省钱，可直接用本站「虚空市集 → 奸商比价」一键测算。
- 清理仓库或卖武器前，务必查一眼本站「军械库 → 武器依赖图」，避免把合成其他武器所需的**前置材料武器**误卖重做。`
    }
  ];

  class NewsGuideService {
    getVersionBrief() {
      return structuredCloneSafe(VERSION_BRIEF);
    }
    getPopularBuilds() {
      return structuredCloneSafe(POPULAR_BUILDS);
    }
    getBeginnerGuide() {
      return structuredCloneSafe(BEGINNER_GUIDE);
    }
    getBeginnerRoadmap() {
      return structuredCloneSafe(BEGINNER_ROADMAP);
    }
    getQuickTips(category = "all") {
      const tips = category === "all" ? QUICK_TIPS : QUICK_TIPS.filter((tip) => tip.category === category);
      return structuredCloneSafe(tips);
    }
    getEditorialGuides() {
      return structuredCloneSafe(EDITORIAL_GUIDES);
    }
    getAll() {
      return {
        version: this.getVersionBrief(),
        builds: this.getPopularBuilds(),
        beginnerGuide: this.getBeginnerGuide(),
        roadmap: this.getBeginnerRoadmap(),
        tips: this.getQuickTips(),
        guides: this.getEditorialGuides()
      };
    }
  }
  function structuredCloneSafe(value) {
    return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  }

  // src/core/assetResolver.js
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
    constructor({ basePath = "../../", manifest = {}, items = [], win = null } = {}) {
      this.basePath = baseWithSlash(basePath);
      this.manifest = manifest || {};
      this.win = win || globalThis.window || null;
      this.useLocalImgProxy = isLocalHttpServer(this.win);
      this.localItems = new Set(Array.isArray(this.manifest.localCachedItems) ? this.manifest.localCachedItems : []);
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

  // src/core/bountyWatchService.js
  var SNAPSHOT_KEY = "bounties.snapshot";
  var WATCHES_KEY = "bounties.watches";
  var PREFS_KEY = "bounties.prefs";
  var NOTIFIED_KEY = "bounties.notified";
  var PRESET_WATCH_KEYWORDS = [
    { keyword: "阿耶精华", label: "阿耶精华 (Aya)", plainId: "all" },
    { keyword: "闪烁体", label: "闪烁体", plainId: "deimos" },
    { keyword: "家族债券", label: "家族债券", plainId: "vallis" },
    { keyword: "医学债券", label: "医学债券", plainId: "vallis" },
    { keyword: "希图斯幽魂", label: "希图斯幽魂", plainId: "cetus" },
    { keyword: "合一众塑讯块", label: "合一众塑讯块", plainId: "all" },
    { keyword: "钢铁之路", label: "钢铁之路赏金", plainId: "all" },
    { keyword: "隔离库", label: "魔胎隔离库", plainId: "deimos" },
    { keyword: "Xaku", label: "Xaku 部件", plainId: "deimos" },
    { keyword: "Revenant", label: "Revenant 部件", plainId: "cetus" },
    { keyword: "Garuda", label: "Garuda 部件", plainId: "vallis" },
    { keyword: "Gara", label: "Gara 部件", plainId: "cetus" }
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
        return [];
      return saved.filter((w) => w && w.id !== "w-aya" && typeof w.keyword === "string" && w.keyword.trim());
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

  // src/core/playerProfileService.js
  var STORAGE_KEY4 = "playerProfile.mode";
  var VALID_MODES = new Set(["newbie", "veteran"]);

  class PlayerProfileService {
    constructor({ storage } = {}) {
      this.storage = storage;
      const saved = this.storage?.get?.(STORAGE_KEY4, "newbie");
      this.mode = VALID_MODES.has(saved) ? saved : "newbie";
    }
    getMode() {
      return this.mode;
    }
    setMode(mode) {
      if (!VALID_MODES.has(mode))
        return false;
      this.mode = mode;
      this.storage?.set?.(STORAGE_KEY4, this.mode);
      return true;
    }
    isVeteran() {
      return this.mode === "veteran";
    }
    isNewbie() {
      return this.mode === "newbie";
    }
    toggle() {
      const next = this.isVeteran() ? "newbie" : "veteran";
      this.setMode(next);
      return this.mode;
    }
  }

  // src/core/weaponGraphService.js
  var NODE_W = 208;
  var NODE_H = 52;
  var COL_STEP = 268;
  var ROW_STEP = 64;
  var PAD = 32;
  var GAP_X = 56;
  var GAP_Y = 46;
  var SHELF_WIDTH = 1560;

  class WeaponGraphService {
    constructor({ mastery } = {}) {
      this.mastery = mastery;
      this._catalogRef = null;
      this._usedBy = new Map;
      this._topoOrder = [];
      this._layoutCache = new Map;
      this._relCache = new Map;
    }
    _ensureIndex() {
      const items = this.mastery?.items || [];
      if (this._catalogRef === items)
        return;
      this._catalogRef = items;
      this._usedBy = new Map;
      this._layoutCache.clear();
      this._relCache.clear();
      const ids = new Set;
      for (const item of items) {
        for (const [depId, count] of item.deps || []) {
          ids.add(depId);
          ids.add(item.id);
          if (!this._usedBy.has(depId))
            this._usedBy.set(depId, []);
          this._usedBy.get(depId).push([item.id, Number(count) || 1]);
        }
      }
      const memo = new Map;
      const visiting = new Set;
      const depthOf = (id) => {
        if (memo.has(id))
          return memo.get(id);
        if (visiting.has(id))
          return 0;
        visiting.add(id);
        let depth = 0;
        const item = this.mastery?.byId?.get(id);
        for (const [depId] of item?.deps || []) {
          depth = Math.max(depth, depthOf(depId) + 1);
        }
        visiting.delete(id);
        memo.set(id, depth);
        return depth;
      };
      this._topoOrder = Array.from(ids).sort((a, b) => depthOf(b) - depthOf(a));
    }
    isUsedAsMaterial(id) {
      this._ensureIndex();
      return this._usedBy.has(id);
    }
    computeCraftNeed() {
      this._ensureIndex();
      const need = {};
      for (const id of this._topoOrder) {
        let consumed = 0;
        for (const [userId, count] of this._usedBy.get(id) || []) {
          consumed += count * (need[userId] || 0);
        }
        const selfNeed = this.mastery?.getState(id) === 0 ? 1 : 0;
        need[id] = Math.max(selfNeed, consumed);
      }
      return need;
    }
    getMaterialList() {
      this._ensureIndex();
      const need = this.computeCraftNeed();
      const list = [];
      for (const [id, qty] of Object.entries(need)) {
        if (!qty || !this._usedBy.has(id))
          continue;
        const users = (this._usedBy.get(id) || []).map(([userId, count]) => ({
          id: userId,
          count: count * (need[userId] || 0),
          item: this.mastery?.byId?.get(userId) || null
        })).filter((entry) => entry.count > 0);
        if (users.length) {
          list.push({
            id,
            qty,
            state: this.mastery?.getState(id) ?? 0,
            item: this.mastery?.byId?.get(id) || null,
            users
          });
        }
      }
      const nameOf = (entry) => entry.item?.name || entry.id;
      list.sort((a, b) => b.qty - a.qty || nameOf(a).localeCompare(nameOf(b), "zh-CN"));
      return list;
    }
    formatMaterialChecklist(mats = this.getMaterialList()) {
      const lines = ["Warframe 材料武器制作清单（总需制作数量）"];
      for (const entry of mats) {
        const name = entry.item?.name || entry.id;
        const used = entry.users.map((u) => `${u.item?.name || u.id}${u.count > 1 ? ` ×${u.count}` : ""}`).join("、");
        lines.push(`${name} ×${entry.qty}（用于 ${used}）`);
      }
      return lines.join(`
`);
    }
    getRelatedIds(id) {
      this._ensureIndex();
      const cached = this._relCache.get(id);
      if (cached)
        return cached;
      const related = new Set([id]);
      const up = new Set;
      const upStack = [id];
      while (upStack.length) {
        const cur = upStack.pop();
        const item = this.mastery?.byId?.get(cur);
        for (const [depId] of item?.deps || []) {
          if (!up.has(depId)) {
            up.add(depId);
            upStack.push(depId);
          }
        }
      }
      const down = new Set;
      const downStack = [id];
      while (downStack.length) {
        const cur = downStack.pop();
        for (const [userId] of this._usedBy.get(cur) || []) {
          if (!down.has(userId)) {
            down.add(userId);
            downStack.push(userId);
          }
        }
      }
      for (const nodeId of up)
        related.add(nodeId);
      for (const nodeId of down)
        related.add(nodeId);
      this._relCache.set(id, related);
      return related;
    }
    layoutGraph(mode = "mat") {
      this._ensureIndex();
      const dir = mode === "prod" ? "prod" : "mat";
      const cached = this._layoutCache.get(dir);
      if (cached)
        return cached;
      const edges = [];
      for (const item of this.mastery?.items || []) {
        for (const [depId, count] of item.deps || []) {
          const n = Number(count) || 1;
          edges.push(dir === "mat" ? { a: depId, b: item.id, n, prod: item.id } : { a: item.id, b: depId, n, prod: item.id });
        }
      }
      const ids = new Set;
      const undirected = new Map;
      for (const edge of edges) {
        ids.add(edge.a);
        ids.add(edge.b);
        if (!undirected.has(edge.a))
          undirected.set(edge.a, new Set);
        if (!undirected.has(edge.b))
          undirected.set(edge.b, new Set);
        undirected.get(edge.a).add(edge.b);
        undirected.get(edge.b).add(edge.a);
      }
      const preds = new Map;
      const succs = new Map;
      for (const id of ids) {
        preds.set(id, []);
        succs.set(id, []);
      }
      for (const edge of edges) {
        preds.get(edge.b).push(edge.a);
        succs.get(edge.a).push(edge.b);
      }
      const compOf = new Map;
      const comps = [];
      for (const id of ids) {
        if (compOf.has(id))
          continue;
        const idx = comps.length;
        const comp = [];
        const stack = [id];
        compOf.set(id, idx);
        while (stack.length) {
          const cur = stack.pop();
          comp.push(cur);
          for (const nb of undirected.get(cur)) {
            if (!compOf.has(nb)) {
              compOf.set(nb, idx);
              stack.push(nb);
            }
          }
        }
        comps.push(comp);
      }
      const nameOf = (id) => this.mastery?.byId?.get(id)?.name || id;
      const pos = {};
      const compInfo = [];
      for (const comp of comps) {
        const layer = new Map;
        const visiting = new Set;
        const lay = (id) => {
          if (layer.has(id))
            return layer.get(id);
          if (visiting.has(id))
            return 0;
          visiting.add(id);
          let level = 0;
          for (const p of preds.get(id))
            level = Math.max(level, lay(p) + 1);
          visiting.delete(id);
          layer.set(id, level);
          return level;
        };
        let maxL = 0;
        for (const id of comp)
          maxL = Math.max(maxL, lay(id));
        const cols = Array.from({ length: maxL + 1 }, () => []);
        for (const id of comp)
          cols[layer.get(id)].push(id);
        const yPos = new Map;
        const assign = (col) => col.forEach((id, index) => yPos.set(id, index * ROW_STEP));
        for (const col of cols)
          col.sort((a, b) => nameOf(a).localeCompare(nameOf(b), "zh-CN"));
        cols.forEach(assign);
        const reorder = (col, nbFn) => {
          const score = new Map;
          for (const id of col) {
            const nb = nbFn(id);
            score.set(id, nb.length ? nb.reduce((acc, x) => acc + yPos.get(x), 0) / nb.length : yPos.get(id));
          }
          col.sort((a, b) => score.get(a) - score.get(b) || nameOf(a).localeCompare(nameOf(b), "zh-CN"));
          assign(col);
        };
        for (let iter = 0;iter < 2; iter += 1) {
          for (let c = 1;c <= maxL; c += 1)
            reorder(cols[c], (id) => preds.get(id));
          for (let c = maxL - 1;c >= 0; c -= 1)
            reorder(cols[c], (id) => succs.get(id));
        }
        let w = 0;
        let h = 0;
        for (let c = 0;c <= maxL; c += 1) {
          for (const id of cols[c]) {
            pos[id] = { x: c * COL_STEP, y: yPos.get(id) };
            w = Math.max(w, c * COL_STEP + NODE_W);
            h = Math.max(h, yPos.get(id) + NODE_H);
          }
        }
        compInfo.push({ ids: comp, w, h, key: nameOf(comp[0]) });
      }
      compInfo.sort((a, b) => b.h - a.h || b.w - a.w || a.key.localeCompare(b.key, "zh-CN"));
      let cx = PAD;
      let cy = PAD;
      let shelfH = 0;
      let maxX = PAD;
      for (const comp of compInfo) {
        if (cx > PAD && cx + comp.w > PAD + SHELF_WIDTH) {
          cx = PAD;
          cy += shelfH + GAP_Y;
          shelfH = 0;
        }
        for (const id of comp.ids) {
          pos[id].x += cx;
          pos[id].y += cy;
        }
        cx += comp.w + GAP_X;
        shelfH = Math.max(shelfH, comp.h);
        maxX = Math.max(maxX, cx - GAP_X);
      }
      const result = {
        nodes: Array.from(ids),
        edges,
        pos,
        width: maxX + PAD,
        height: cy + shelfH + PAD,
        nodeWidth: NODE_W,
        nodeHeight: NODE_H
      };
      this._layoutCache.set(dir, result);
      return result;
    }
  }

  // src/core/container.js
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
    const assetConfig = embedded?.manifest ? { manifest: embedded.manifest } : await repo.loadAssetConfigs();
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
    const weekly = new WeeklyService({
      storage,
      clock,
      brief: embedded?.weeklyBrief || null
    });
    const news = new NewsGuideService;
    const bounties = new BountyWatchService({ storage, win, clock });
    const profile = new PlayerProfileService({ storage });
    const weaponGraph = new WeaponGraphService({ mastery });
    const assets = new AssetResolver({
      basePath,
      manifest: assetConfig.manifest,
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
    const embeddedNews = Array.isArray(embedded?.news?.items) ? embedded.news.items : [];
    const cachedNewsHasDocs = Array.isArray(cachedWorld?.news) && cachedWorld.news.length > 0 && cachedWorld.news.some((it) => Boolean(it?.contentMd));
    const seededWorld = cachedWorld ? {
      ...cachedWorld,
      news: cachedNewsHasDocs ? cachedWorld.news : embeddedNews.length ? embeddedNews : cachedWorld.news || []
    } : embeddedNews.length ? { news: embeddedNews } : null;
    const initialWorld = await worldState.getSnapshot(seededWorld);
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
      if (refreshed.weeklyBrief) {
        weekly.setBrief(refreshed.weeklyBrief);
      }
      const fallbackNews = Array.isArray(refreshed.officialNews?.items) ? refreshed.officialNews.items : embeddedNews;
      const mergedRemoteWorld = refreshed.worldState ? {
        ...refreshed.worldState,
        news: Array.isArray(refreshed.worldState.news) && refreshed.worldState.news.length ? refreshed.worldState.news : fallbackNews
      } : fallbackNews.length ? { news: fallbackNews } : null;
      if (mergedRemoteWorld)
        storage.set("worldState.last", mergedRemoteWorld);
      const world = await worldState.getSnapshot(mergedRemoteWorld);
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
    const hasWeeklyBrief = Boolean(embedded?.weeklyBrief?.tasks?.length);
    const needsRevalidate = !isFile && (!junk || !baro || !bountySnap || !hasWeeklyBrief || !initialWorld?.news?.length || !isFreshSnapshot(junk, nowMs) || !isFreshSnapshot(baro, nowMs) || !isFreshSnapshot(bountySnap, nowMs));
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
      refreshAll
    };
  }

  // src/core/bountyBoardComponent.js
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
    .sb-wrap{display:flex;flex-direction:column;gap:18px}
    .sb-card{background:var(--bg-card,#FFFDF9);border:1px solid var(--border-sand,#E8DCCB);border-radius:var(--radius-md,8px);padding:18px 20px;box-shadow:var(--shadow-paper,0 2px 10px rgba(41,37,36,.05))}
    .sb-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
    .sb-title{margin:0;font-family:var(--font-serif,Georgia,serif);font-size:19px;font-weight:700;color:var(--ink,#292524)}
    .sb-sub{margin:2px 0 0;font-size:12.5px;color:var(--ink-muted,#6B5E52)}
    .sb-watch-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sb-input,.sb-select{height:36px;padding:0 12px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-strong,#D2C0A8);background:#fff;color:var(--ink,#292524);font-size:13px}
    .sb-input{flex:1;min-width:200px}
    .sb-btn{height:36px;padding:0 14px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-strong,#D2C0A8);background:var(--bg-card,#FFFDF9);color:var(--ink-soft,#443C36);cursor:pointer;font-size:13px;font-weight:600;transition:background .15s,border-color .15s}
    .sb-btn:hover{background:var(--bg-hover,#EFE4D4)}
    .sb-btn-primary{background:var(--terracotta,#C2410C);border-color:var(--terracotta,#C2410C);color:#FFFDF9}
    .sb-btn-primary:hover{background:#9A3412;border-color:#9A3412}
    .sb-btn-sm{height:28px;padding:0 10px;font-size:12px}
    .sb-btn-active{background:var(--amber-soft,#FEF3C7);border-color:var(--amber,#D97706);color:var(--amber-text,#B45309)}
    .sb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;align-items:center}
    .sb-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:999px;font-size:12px;border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-tint,#F3EBE0);color:var(--ink-soft,#443C36);cursor:pointer}
    .sb-chip:hover{border-color:var(--amber,#D97706)}
    .sb-chip.is-hit{background:var(--terracotta-soft,#FFEDD5);border-color:var(--terracotta,#C2410C);color:var(--terracotta,#C2410C);font-weight:600}
    .sb-chip.is-off{opacity:.5;text-decoration:line-through}
    .sb-chip-x{border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px}
    .sb-tabs{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sb-tab{display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-card,#FFFDF9);color:var(--ink-soft,#443C36);font-size:13px;font-weight:600;cursor:pointer}
    .sb-tab.is-active{background:var(--ink,#292524);border-color:var(--ink,#292524);color:#FFFDF9}
    .sb-plain-grid{display:flex;flex-direction:column;gap:16px}
    .sb-plain-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--border-sand,#E8DCCB);margin-bottom:14px}
    .sb-plain-id{display:flex;align-items:center;gap:10px}
    .sb-plain-id img{width:28px;height:28px}
    .sb-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px}
    .sb-job{border:1px solid var(--border-sand,#E8DCCB);border-radius:var(--radius-md,8px);padding:13px 14px;background:var(--bg-card,#FFFDF9);display:flex;flex-direction:column;gap:8px}
    .sb-job.is-matched{border-color:var(--terracotta,#C2410C);background:#FFF9F2}
    .sb-job-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
    .sb-job-title{font-size:14.5px;font-weight:700;color:var(--ink,#292524)}
    .sb-job-en{font-size:11.5px;color:var(--ink-muted,#6B5E52)}
    .sb-badges{display:flex;flex-wrap:wrap;gap:5px}
    .sb-badge{font-size:11px;padding:2px 7px;border-radius:2px;background:var(--bg-tint,#F3EBE0);color:var(--ink-soft,#443C36);font-weight:600}
    .sb-badge.sp{background:#FEE2E2;color:#991B1B}
    .sb-badge.narmer{background:var(--amber-soft,#FEF3C7);color:var(--amber-text,#B45309)}
    .sb-badge.vault{background:#E0F2FE;color:#075985}
    .sb-badge.hit{background:var(--terracotta,#C2410C);color:#FFFDF9}
    .sb-rewards{display:flex;flex-wrap:wrap;gap:5px}
    .sb-rw{font-size:11.5px;padding:3px 8px;border-radius:4px;border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-paper,#FAF6F0);color:var(--ink-soft,#443C36);cursor:pointer}
    .sb-rw:hover{border-color:var(--amber,#D97706);background:var(--amber-soft,#FEF3C7)}
    .sb-rw.is-hit{background:var(--terracotta-soft,#FFEDD5);border-color:var(--terracotta,#C2410C);color:var(--terracotta,#C2410C);font-weight:700}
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
      const watchesHtml = evalRes.watches.length ? `<div class="sb-chips">
          <span class="sb-sub" style="margin:0">我的监控：</span>
          ${evalRes.watches.map((w) => {
        const hitCount = evalRes.alerts.filter((a) => a.watchId === w.id).length;
        const plainLbl = PLAIN_OPTIONS.find(([k]) => k === w.plainId)?.[1]?.split("·")[0]?.trim() || "全部";
        return `<span class="sb-chip ${hitCount ? "is-hit" : ""} ${w.enabled ? "" : "is-off"}">
              <span data-sb-toggle-watch="${esc(w.id)}" title="点击暂停或恢复监控">${esc(w.keyword)} · ${esc(plainLbl)}${hitCount ? ` (${hitCount})` : ""}</span>
              <button type="button" class="sb-chip-x" data-sb-del-watch="${esc(w.id)}" aria-label="删除监控">×</button>
            </span>`;
      }).join("")}
        </div>` : "";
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
              <h3 class="sb-title" style="font-size:16.5px">${esc(plain.nameZh)}</h3>
              <div class="sb-sub">${esc(plain.factionZh)} · 当前 ${plain.jobs.length} 项赏金</div>
            </div>
          </div>
          <div class="sb-badges">
            <span class="sb-badge">本轮剩余 <strong class="mono" data-sb-expiry="${esc(plain.expiry || "")}">${esc(expiryCountdown(plain.expiry))}</strong></span>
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
                <button type="button" class="sb-btn sb-btn-sm" data-sb-watch-job="${esc(job.titleZh)}" data-sb-watch-plain="${esc(plain.id)}" title="加入监控提醒">监控</button>
              </div>
              <div class="sb-badges">
                <span class="sb-badge ${tagCls}">${esc(job.tierTag)}</span>
                <span class="sb-badge">${utils.formatNumber(job.stages)} 阶段</span>
                ${matchedKws.map((k) => `<span class="sb-badge hit">命中 · ${esc(k)}</span>`).join("")}
              </div>
              <div class="sb-rewards" title="点击任意奖励一键添加监控">
                ${(job.rewards || []).map((rw) => {
          const rwHit = matchedKws.some((k) => rw.zh.toLowerCase().includes(k.toLowerCase()) || rw.en.toLowerCase().includes(k.toLowerCase()));
          return `<button type="button" class="sb-rw ${rwHit ? "is-hit" : ""}" data-sb-watch-job="${esc(rw.zh.replace(/^\d[\d,]*×\s*/, ""))}" data-sb-watch-plain="${esc(plain.id)}">${esc(rw.zh)}</button>`;
        }).join("")}
              </div>
            </article>`;
      }).join("") : '<div class="sb-sub">当前筛选条件下暂无赏金任务。</div>'}
        </div>
      </section>
    `).join("");
      mountEl.innerHTML = `
      <div class="sb-wrap">
        <section class="sb-card">
          <div class="sb-head">
            <div>
              <h2 class="sb-title">全平原赏金任务监控</h2>
              <p class="sb-sub">同步夜灵平野、奥布山谷、魔胎之境全部赏金与掉落池；点击任意奖励或输入关键词即可添加监控。</p>
            </div>
            <div class="sb-tabs">
              ${evalRes.totalAlerts ? `<button type="button" class="sb-btn sb-btn-sm ${state.onlyMatched ? "sb-btn-active" : ""}" data-sb-only-matched="1">${state.onlyMatched ? "显示全部" : `仅看命中 (${evalRes.totalAlerts})`}</button>` : ""}
              <button type="button" class="sb-btn sb-btn-sm" data-sb-toggle-sound="1">${prefs.soundAlert ? "提示音：开" : "提示音：关"}</button>
              <button type="button" class="sb-btn sb-btn-sm" data-sb-req-notif="1">${perm === "granted" && prefs.desktopNotify ? "桌面通知：已开" : "开启桌面通知"}</button>
              ${onRefresh ? '<button type="button" class="sb-btn sb-btn-sm sb-btn-primary" data-sb-refresh="1">刷新赏金</button>' : ""}
            </div>
          </div>
          <form class="sb-watch-form" id="sbWatchForm">
            <input type="text" class="sb-input" id="sbWatchInput" placeholder="输入想监控的奖励或任务名（如 阿耶精华 / 闪烁体 / 家族债券 / Xaku）…" />
            <select class="sb-select" id="sbWatchPlain">
              ${PLAIN_OPTIONS.map(([k, lbl]) => `<option value="${k}" ${state.addPlain === k ? "selected" : ""}>${esc(lbl)}</option>`).join("")}
            </select>
            <button type="submit" class="sb-btn sb-btn-primary">添加监控</button>
          </form>
          ${watchesHtml}
          <div class="sb-chips"><span class="sb-sub" style="margin:0">常用监控：</span>${presetsHtml}</div>
        </section>

        <section class="sb-card" style="padding:12px 18px">
          <div class="sb-head" style="margin-bottom:0">
            <div class="sb-tabs">
              ${PLAIN_OPTIONS.map(([k, lbl]) => `<button type="button" class="sb-tab ${state.plainFilter === k ? "is-active" : ""}" data-sb-plain="${k}">${esc(lbl)}</button>`).join("")}
            </div>
            <input type="search" class="sb-input" id="sbFilterSearch" style="max-width:260px" placeholder="检索任务或掉落奖励…" value="${esc(state.search)}" />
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
          onNotify?.(`已添加监控「${res.watch.keyword}」${trig.alerts.some((a) => a.watchId === res.watch.id) ? "（当前已命中）" : ""}`);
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
          if (!bounties.evaluate().totalAlerts)
            state.onlyMatched = false;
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
          onNotify?.(permRes === "granted" ? "桌面通知已开启" : "浏览器未授予桌面通知权限，将使用站内高亮");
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

  // src/views/headerTickerView.js
  var CHANNELS = [
    { id: "frontpage", label: "今日头版" },
    { id: "bounties", label: "平原赏金" },
    { id: "arsenal", label: "军械库图鉴" },
    { id: "market", label: "虚空市集" },
    { id: "quests", label: "任务与开图" },
    { id: "weekly", label: "周常与配卡" }
  ];
  var CYCLE_META = [
    { key: "cetus", short: "希图斯" },
    { key: "vallis", short: "奥布山谷" },
    { key: "cambion", short: "魔胎之境" },
    { key: "duviri", short: "双衍螺旋" }
  ];
  var RELAY_ZH = {
    "Larunda Relay (Mercury)": "水星·拉伦达中继站",
    "Strata Relay (Earth)": "地球·斯特拉塔中继站",
    "Kronia Relay (Saturn)": "土星·克罗尼亚中继站",
    "Orcus Relay (Pluto)": "冥王星·奥克斯中继站",
    "Vesper Relay (Venus)": "金星·维斯珀中继站"
  };
  function localizeRelay(location) {
    return RELAY_ZH[location] || location || "中继站";
  }
  function computeBaroSummary(baro, formatCountdown) {
    if (!baro)
      return { status: "巴罗待同步", countdown: "--:--:--" };
    const now = Date.now();
    const exp = baro.expiry ? Date.parse(baro.expiry) : NaN;
    const act = baro.activation ? Date.parse(baro.activation) : NaN;
    const place = localizeRelay(baro.location);
    if (baro.active && Number.isFinite(exp) && exp > now) {
      return { status: `巴罗在港 · ${place}`, countdown: formatCountdown((exp - now) / 1000) };
    }
    if (Number.isFinite(act) && act > now) {
      return { status: `巴罗返航 · ${place}`, countdown: formatCountdown((act - now) / 1000) };
    }
    return { status: `巴罗商队 · ${place}`, countdown: `${(baro.inventory || []).length} 件` };
  }
  function createHeaderTickerView({
    tickerEl,
    mastheadEl,
    worldState,
    mastery,
    market,
    profile,
    assets,
    utils,
    onNavigate,
    onRefresh,
    onOpenArticle,
    onProfileChange
  }) {
    const { escapeHtml, safeUrl, formatCountdown, formatNumber } = utils;
    let activeChannel = "frontpage";
    let refreshing = false;
    let officialNews = [];
    function renderMrInner() {
      const stats = mastery.getStats();
      const pct = stats.total ? Math.round(stats.mastered / stats.total * 100) : 0;
      return `
      <span class="mr-badge">${escapeHtml(stats.mrLabel)}</span>
      <span class="mr-meta">
        <span class="mr-counts">
          <span>精通 ${formatNumber(stats.mastered)}/${formatNumber(stats.total)}</span>
          <span>${pct}%</span>
        </span>
        <span class="mr-bar"><span class="mr-bar-fill" style="width:${pct}%"></span></span>
      </span>
    `;
    }
    function buildTickerSegment() {
      const cycles = worldState.computeCycles();
      const baro = market.getBaroSnapshot();
      const junk = market.getJunkSnapshot();
      const baroInfo = computeBaroSummary(baro, formatCountdown);
      const goldTier = junk?.tiers?.find?.((t) => t.key === "gold");
      const rate = market.suggestedRate(junk);
      const cycleHtml = CYCLE_META.map(({ key, short }) => {
        const c = cycles[key];
        return `
        <span class="ticker-chip" data-ticker-cycle="${key}">
          <strong>${escapeHtml(short)}</strong>
          <span data-cycle-label>${escapeHtml(c?.label || "—")}</span>
          <span class="ticker-mono" data-cycle-time>${escapeHtml(formatCountdown(c?.remainingSeconds))}</span>
        </span>
      `;
      }).join('<span class="ticker-sep" aria-hidden="true">·</span>');
      const goldLabel = goldTier?.refPrice != null ? `金垃圾参考 ${escapeHtml(formatNumber(goldTier.refPrice, 2))}p${rate ? ` (${escapeHtml(formatNumber(rate, 2))} 币/p)` : ""}` : "金垃圾行情待同步";
      const topNews = officialNews[0];
      const newsChip = topNews?.id ? `<button type="button" class="ticker-chip ticker-link ticker-link-btn" data-open-news="${escapeHtml(topNews.id)}"><strong>官方公告</strong> <span>${escapeHtml(topNews.title)} · 站内阅读</span></button>` : "";
      return `
      <div class="ticker-group">
        ${cycleHtml}
        <span class="ticker-sep" aria-hidden="true">·</span>
        <span class="ticker-chip" data-ticker-baro>
          <strong data-baro-label>${escapeHtml(baroInfo.status)}</strong>
          <span class="ticker-mono" data-baro-time>${escapeHtml(baroInfo.countdown)}</span>
        </span>
        <span class="ticker-sep" aria-hidden="true">·</span>
        <span class="ticker-chip"><strong>${goldLabel}</strong></span>
        ${newsChip ? `<span class="ticker-sep" aria-hidden="true">·</span>${newsChip}` : ""}
        <span class="ticker-sep" aria-hidden="true">·</span>
      </div>
    `;
    }
    function renderTicker() {
      const seg = buildTickerSegment();
      tickerEl.innerHTML = `
      <div class="ticker-inner">
        <span class="ticker-flag"><span class="ticker-dot"></span>始源快讯</span>
        <div class="ticker-viewport" title="鼠标悬停可暂停滚动">
          <div class="ticker-track">
            ${seg}
            ${seg}
          </div>
        </div>
      </div>
    `;
    }
    function renderMasthead() {
      const markUrl = assets.resolveIcon("solrelay-mark");
      const mode = profile?.getMode?.() || "newbie";
      const tabsHtml = CHANNELS.map((ch) => `
      <button type="button" class="channel-tab${ch.id === activeChannel ? " is-active" : ""}"
        data-channel="${ch.id}" aria-current="${ch.id === activeChannel ? "page" : "false"}">
        ${escapeHtml(ch.label)}
      </button>
    `).join("");
      mastheadEl.innerHTML = `
      <div class="masthead-main">
        <button type="button" class="brand-lockup" data-channel="frontpage" aria-label="返回今日头版">
          <img class="brand-mark" src="${escapeHtml(markUrl)}" alt="暖阳中继站徽标" width="42" height="42">
          <span>
            <h1 class="brand-title">暖阳中继站 <span>· SolRelay</span></h1>
            <p class="brand-sub">始源星系每日情报与天诺军械库</p>
          </span>
        </button>
        <nav class="channel-nav" aria-label="频道导航">${tabsHtml}</nav>
        <div class="masthead-right">
          <div class="profile-switch" role="group" aria-label="仓鼠模式切换">
            <button type="button" class="profile-switch__btn${mode === "newbie" ? " is-active" : ""}" data-profile-mode="newbie" aria-pressed="${mode === "newbie" ? "true" : "false"}" title="显示萌新开图主线与配装引导">新仓鼠</button>
            <button type="button" class="profile-switch__btn${mode === "veteran" ? " is-active" : ""}" data-profile-mode="veteran" aria-pressed="${mode === "veteran" ? "true" : "false"}" title="隐藏萌新开图引导，聚焦终局工具">老仓鼠</button>
          </div>
          <button type="button" class="btn btn-sm masthead-sync" data-action="refresh" ${refreshing ? "disabled" : ""} title="手动刷新行情、赏金与世界状态">
            ${refreshing ? "同步中…" : "同步实况"}
          </button>
          <button type="button" class="mr-capsule" data-channel="arsenal" title="点击进入军械库图鉴" id="mr-capsule">
            ${renderMrInner()}
          </button>
        </div>
      </div>
    `;
    }
    tickerEl.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-open-news]");
      if (btn?.dataset.openNews)
        onOpenArticle?.(btn.dataset.openNews);
    });
    mastheadEl.addEventListener("click", (event) => {
      const modeBtn = event.target.closest("[data-profile-mode]");
      if (modeBtn && profile) {
        const nextMode = modeBtn.dataset.profileMode;
        if (nextMode !== profile.getMode() && profile.setMode(nextMode)) {
          mastheadEl.querySelectorAll("[data-profile-mode]").forEach((btn) => {
            const active = btn.dataset.profileMode === nextMode;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", active ? "true" : "false");
          });
          onProfileChange?.(nextMode);
        }
        return;
      }
      const refreshBtn = event.target.closest('[data-action="refresh"]');
      if (refreshBtn) {
        onRefresh?.();
        return;
      }
      const navBtn = event.target.closest("[data-channel]");
      if (navBtn) {
        onNavigate?.(navBtn.dataset.channel);
      }
    });
    function render(snapshot) {
      if (Array.isArray(snapshot?.worldState?.news)) {
        officialNews = snapshot.worldState.news;
      }
      renderTicker();
      renderMasthead();
    }
    function setActiveChannel(channel) {
      activeChannel = channel;
      mastheadEl.querySelectorAll(".channel-tab").forEach((btn) => {
        const isCurrent = btn.dataset.channel === channel;
        btn.classList.toggle("is-active", isCurrent);
        btn.setAttribute("aria-current", isCurrent ? "page" : "false");
      });
    }
    function updateMrCapsule() {
      const el = mastheadEl.querySelector("#mr-capsule");
      if (el)
        el.innerHTML = renderMrInner();
    }
    function setRefreshing(next) {
      refreshing = Boolean(next);
      const btn = mastheadEl.querySelector('[data-action="refresh"]');
      if (btn) {
        btn.disabled = refreshing;
        btn.textContent = refreshing ? "同步中…" : "同步实况";
      }
    }
    function tick(cycles, baro) {
      for (const { key } of CYCLE_META) {
        const c = cycles[key];
        if (!c)
          continue;
        tickerEl.querySelectorAll(`[data-ticker-cycle="${key}"]`).forEach((node) => {
          const lbl = node.querySelector("[data-cycle-label]");
          const tm = node.querySelector("[data-cycle-time]");
          if (lbl)
            lbl.textContent = c.label;
          if (tm)
            tm.textContent = formatCountdown(c.remainingSeconds);
        });
      }
      const info = computeBaroSummary(baro, formatCountdown);
      tickerEl.querySelectorAll("[data-ticker-baro]").forEach((baroNode) => {
        const lbl = baroNode.querySelector("[data-baro-label]");
        const tm = baroNode.querySelector("[data-baro-time]");
        if (lbl)
          lbl.textContent = info.status;
        if (tm)
          tm.textContent = info.countdown;
      });
    }
    return { render, setActiveChannel, updateMrCapsule, setRefreshing, tick };
  }

  // src/views/weeklyCards.js
  var MINI_CAT_LABELS = {
    all: "全部",
    shop: "商店",
    activity: "副本",
    limited: "限时"
  };
  function renderMiniWeeklyPanel(snap, { activeCat = "all", escapeHtml }) {
    const categories = Array.isArray(snap.categories) ? snap.categories : [];
    const filterTabs = [{ id: "all", label: MINI_CAT_LABELS.all }, ...categories.map((c) => ({
      id: c.id,
      label: MINI_CAT_LABELS[c.id] || c.label
    }))];
    const visibleTasks = activeCat === "all" ? snap.tasks : snap.tasks.filter((t) => t.category === activeCat);
    const tabsHtml = filterTabs.map((tab) => {
      const count = tab.id === "all" ? snap.tasks.length : snap.tasks.filter((t) => t.category === tab.id).length;
      return `<button type="button" class="filter-pill wk-mini-tab${activeCat === tab.id ? " is-active" : ""}" data-front-wk-cat="${escapeHtml(tab.id)}">${escapeHtml(tab.label)} ${count}</button>`;
    }).join("");
    const rowsHtml = visibleTasks.map((t) => {
      const rewards = Array.isArray(t.rewards) ? t.rewards : [];
      const shown = rewards.slice(0, 4);
      const extra = rewards.length - shown.length;
      const rewardChips = shown.map((r) => `<span class="wk-reward-chip">${escapeHtml(r)}</span>`).join("") + (extra > 0 ? `<span class="wk-reward-chip wk-reward-chip--more">+${extra}</span>` : "");
      return `
      <label class="weekly-check wk-mini-card${t.done ? " is-done" : ""}">
        <input type="checkbox" data-weekly-id="${escapeHtml(t.id)}" ${t.done ? "checked" : ""}>
        <div class="wk-mini-card__body">
          <div class="wk-mini-card__head">
            <strong>${escapeHtml(t.title)}</strong>
            ${t.where ? `<span class="wk-where-tag">${escapeHtml(t.where)}</span>` : ""}
          </div>
          <div class="wk-kv wk-kv--mini">
            <span class="wk-label wk-label--do">做</span>
            <span class="wk-kv__text">${escapeHtml(t.todo)}</span>
          </div>
          <div class="wk-kv wk-kv--mini">
            <span class="wk-label wk-label--get">得</span>
            <div class="wk-rewards">${rewardChips}</div>
          </div>
        </div>
      </label>`;
    }).join("");
    const visibleCount = visibleTasks.length;
    return `
    <div class="side-panel__head">
      <div class="wk-mini-title">
        <h3>本周必做速勾</h3>
        <span class="tag-pill tag-pill--olive">${snap.completed}/${snap.total}</span>
      </div>
      <button type="button" class="btn btn-sm" data-goto="weekly">完整详情 →</button>
    </div>
    <div class="wk-filter-row wk-filter-row--mini">${tabsHtml}</div>
    <div class="weekly-mini-scroll-wrap">
      <div class="weekly-mini-list">${rowsHtml || '<div class="empty-note">当前分类暂无条目。</div>'}</div>
    </div>
    <div class="weekly-mini-foot">
      <span>滚轮上下翻阅 · 当前显示 ${visibleCount}/${snap.total} 项</span>
      <button type="button" class="weekly-mini-top-btn" data-weekly-scroll-top>回到顶部 ↑</button>
    </div>`;
  }
  function renderFullWeeklyCard(task, { escapeHtml, isDetailOpen = false }) {
    const rewards = Array.isArray(task.rewards) ? task.rewards : [];
    const details = Array.isArray(task.details) ? task.details : [];
    const rewardsHtml = rewards.map((r, idx) => `<span class="wk-reward-chip${idx === 0 ? " wk-reward-chip--accent" : ""}">${escapeHtml(r)}</span>`).join("");
    const detailsHtml = details.length ? `
      <details class="wk-details" data-wk-detail="${escapeHtml(task.id)}"${isDetailOpen ? " open" : ""}>
        <summary>展开本周词条与详细奖励明细（${details.length} 组）</summary>
        <div class="wk-details__body">
          ${details.map((group) => `
            <div class="wk-detail-group">
              <h5>${escapeHtml(group.label)}</h5>
              <ul>${(group.items || []).map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
            </div>`).join("")}
        </div>
      </details>` : "";
    return `
    <article class="paper-card wk-card${task.done ? " is-done" : ""}">
      <label class="wk-card__head">
        <input type="checkbox" data-wk-toggle="${escapeHtml(task.id)}" ${task.done ? "checked" : ""}>
        <span class="wk-card__title">${escapeHtml(task.title)}</span>
        ${task.where ? `<span class="wk-where-tag">${escapeHtml(task.where)}</span>` : ""}
      </label>
      <div class="wk-kv">
        <span class="wk-label wk-label--do">要做</span>
        <div class="wk-kv__body">
          <div class="wk-kv__text">${escapeHtml(task.todo)}</div>
          ${task.note ? `<div class="wk-note">${escapeHtml(task.note)}</div>` : ""}
        </div>
      </div>
      <div class="wk-kv">
        <span class="wk-label wk-label--get">获得</span>
        <div class="wk-rewards">${rewardsHtml}</div>
      </div>
      ${detailsHtml}
    </article>`;
  }

  // src/views/frontpageView.js
  var WORLD_ROWS = [
    ["cetus", "cetus-sun", "100m 白昼 / 50m 黑夜"],
    ["vallis", "vallis-thermia", "6m40s 温暖 / 20m 寒冷"],
    ["cambion", "deimos-wyrm", "100m Fass / 50m Vome"],
    ["duviri", "duviri-spiral", "每 2 小时心境轮换"]
  ];
  var NEWS_GITHUB_URL = "https://github.com/LongCoderX/warframe-mastery-tracker/tree/main/news";
  var NEWS_RAW_URL = "https://raw.githubusercontent.com/LongCoderX/warframe-mastery-tracker/main/news/official-zh.json";
  var NEWS_SRC_LABEL = { "official-zh": "官方中文", "solrelay-zh": "站内中译", "auto-zh": "自动中译" };
  function createFrontpageView({
    rootEl,
    worldState,
    mastery,
    weekly,
    news,
    profile,
    assets,
    utils,
    onNavigate,
    onOpenItem,
    onOpenArticle,
    onOpenGuide
  }) {
    const { escapeHtml, safeUrl, formatCountdown, formatNumber } = utils;
    let newsArchiveOpen = false;
    let newsTagFilter = "all";
    let weeklyCat = "all";
    let showAllGuides = false;
    let latestOfficialNews = [];
    let bound = false;
    const findItem = (name) => {
      const key = String(name || "").toLowerCase();
      return mastery.items.find((it) => String(it.name || "").toLowerCase() === key || String(it.en || "").toLowerCase() === key);
    };
    function attachFallbacks(scope) {
      scope?.querySelectorAll("img[data-fb-img]").forEach((img) => {
        assets.attachFallback(img, { name: img.dataset.fbName, img: img.dataset.fbImg });
      });
    }
    function renderWeeklyMini() {
      return renderMiniWeeklyPanel(weekly.getSnapshot(), { activeCat: weeklyCat, escapeHtml });
    }
    function renderEditorialGuides() {
      const allGuides = news.getEditorialGuides() || [];
      const activeAudience = profile?.isVeteran?.() ? "veteran" : "newbie";
      const visibleGuides = showAllGuides ? [
        ...allGuides.filter((g) => g.audience === activeAudience),
        ...allGuides.filter((g) => g.audience !== activeAudience)
      ] : allGuides.filter((g) => g.audience === activeAudience);
      const cardsHtml = visibleGuides.map((g, idx) => {
        const matched = g.thumbItem ? findItem(g.thumbItem) : null;
        const thumbSrc = matched ? assets.resolveItemIcon(matched) : assets.resolveIcon(g.thumbIcon || "solrelay-mark");
        const fbAttrs = matched ? ` data-fb-name="${escapeHtml(matched.name)}" data-fb-img="${escapeHtml(matched.img || "")}"` : "";
        const tagClass = idx % 2 === 0 ? "tag-pill--terracotta" : "tag-pill--amber";
        const chipsHtml = (g.highlights || []).length ? `<div class="guide-card__highlights">${g.highlights.map((h) => `<span class="guide-chip">${escapeHtml(h)}</span>`).join("")}</div>` : "";
        return `
        <article class="paper-card pick-card guide-card" data-open-guide="${escapeHtml(g.id)}" tabindex="0" role="button" aria-label="阅读攻略：${escapeHtml(g.title)}">
          <div class="pick-card__head">
            <img class="pick-card__thumb" src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(g.title)}"${fbAttrs}>
            <div class="guide-card__title-wrap">
              <div class="guide-card__tags">
                <span class="tag-pill ${tagClass}">${escapeHtml(g.tag || "打法攻略")}</span>
                ${g.audienceLabel ? `<span class="tag-pill tag-pill--olive">${escapeHtml(g.audienceLabel)}</span>` : ""}
              </div>
              <h4>${escapeHtml(g.title)}</h4>
            </div>
          </div>
          <p>${escapeHtml(g.summary || "")}</p>
          ${chipsHtml}
          <div class="pick-card__foot">
            <span class="guide-card__meta">${escapeHtml(g.readTime || "约 3 分钟")}</span>
            <button type="button" class="btn btn-sm btn-amber" data-open-guide="${escapeHtml(g.id)}">阅读攻略 →</button>
          </div>
        </article>`;
      }).join("");
      return `
      <div class="section-rule">
        <div>
          <span class="section-kicker">EDITORS' PICKS</span>
          <h3>编辑精选专栏</h3>
          <p class="section-sub">深度打法、毕业配卡公式与高效农场攻略 · 点击卡片站内阅读全文</p>
        </div>
        <button type="button" class="btn btn-sm" data-toggle-all-guides>${showAllGuides ? "仅看当前阶段 (3) ▴" : `全部打法攻略 (${allGuides.length}) ▾`}</button>
      </div>
      <div class="picks-grid">${cardsHtml}</div>`;
    }
    function renderNewsArchive() {
      if (!newsArchiveOpen || !latestOfficialNews.length)
        return "";
      const tags = ["all", ...Array.from(new Set(latestOfficialNews.map((n) => n.tag).filter(Boolean)))];
      const filtered = newsTagFilter === "all" ? latestOfficialNews : latestOfficialNews.filter((n) => n.tag === newsTagFilter);
      const pillsHtml = tags.map((t) => `<button type="button" class="filter-pill${newsTagFilter === t ? " is-active" : ""}" data-news-tag="${escapeHtml(t)}">${t === "all" ? `全部 (${latestOfficialNews.length})` : escapeHtml(t)}</button>`).join("");
      const listHtml = filtered.map((item) => {
        const href = safeUrl(item.url);
        const srcLabel = NEWS_SRC_LABEL[item.translationSource] || "中译";
        return `
        <article class="news-archive-row">
          <div class="news-archive-row__meta">
            <span class="tag-pill tag-pill--amber">${escapeHtml(item.tag || "官方公告")}</span>
            <span class="tag-pill">${escapeHtml(srcLabel)}</span>
            <span class="news-archive-row__date">${escapeHtml(item.date || "")}</span>
          </div>
          <div class="news-archive-row__body">
            <div class="news-archive-row__head">
              <button type="button" class="news-archive-row__title" data-open-news="${escapeHtml(item.id)}">${escapeHtml(item.title)}</button>
              <div class="news-archive-row__actions">
                <button type="button" class="btn btn-sm btn-amber" data-open-news="${escapeHtml(item.id)}">站内阅读</button>
                ${href ? `<a class="btn btn-sm" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">原文 ↗</a>` : ""}
              </div>
            </div>
            ${item.summary ? `<p class="news-archive-row__sum">${escapeHtml(item.summary)}</p>` : ""}
            ${item.enTitle && item.enTitle !== item.title ? `<div class="news-archive-row__en">${escapeHtml(item.enTitle)}</div>` : ""}
          </div>
        </article>`;
      }).join("");
      return `
      <section class="paper-card news-archive-panel">
        <div class="news-archive-head">
          <div>
            <span class="section-kicker">OPEN GITHUB ARCHIVE</span>
            <h3>Warframe 官方公告中文归档（${filtered.length}/${latestOfficialNews.length}）</h3>
          </div>
          <div class="pill-group">
            <a class="btn btn-sm" href="${NEWS_GITHUB_URL}" target="_blank" rel="noopener noreferrer">GitHub 目录 ↗</a>
            <a class="btn btn-sm btn-amber" href="${NEWS_RAW_URL}" target="_blank" rel="noopener noreferrer">开放 JSON ↗</a>
            <button type="button" class="btn btn-sm" data-toggle-news-archive>收起</button>
          </div>
        </div>
        <div class="pill-group" style="margin-bottom:12px;">${pillsHtml}</div>
        <div class="news-archive-list">${listHtml}</div>
      </section>`;
    }
    function render(worldSnap) {
      const brief = news.getVersionBrief();
      const officialNews = Array.isArray(worldSnap?.news) && worldSnap.news.length ? worldSnap.news : brief.highlights || [];
      latestOfficialNews = officialNews;
      const leadNews = officialNews[0] || {
        title: "前往 Warframe 官方新闻中心查看最新公告",
        url: "https://www.warframe.com/news",
        date: brief.updatedAt,
        tag: "官方公告"
      };
      const subNews = officialNews.slice(1, 4);
      const cycles = worldState.computeCycles();
      const spotlights = assets.getFeaturedItems().map((fi) => ({ fi, matched: findItem(fi.name) })).filter((x) => x.matched).slice(0, 4);
      const hlHtml = subNews.map((item) => {
        const srcTag = item.translationSource === "solrelay-zh" || item.translationSource === "auto-zh" ? " · 站内中译" : "";
        return `
        <button type="button" class="hero-hl" data-open-news="${escapeHtml(item.id)}">
          <div class="hero-hl__meta">
            <span>${escapeHtml(item.tag || "官方公告")}${srcTag}</span>
            <span>${escapeHtml(item.date || "")}</span>
          </div>
          <strong>${escapeHtml(item.title)}</strong>
          <span class="hero-hl__more">${escapeHtml(item.summary || "点击站内阅读全文")}</span>
        </button>`;
      }).join("");
      const cyclesHtml = WORLD_ROWS.map(([key, icon, sub]) => {
        const c = cycles[key];
        const pct = Math.round((c?.progress || 0) * 100);
        return `
        <div class="cycle-row" data-live-cycle="${key}">
          <div class="cycle-row__top">
            <img class="cycle-row__icon" src="${escapeHtml(assets.resolveIcon(icon))}" alt="${escapeHtml(c?.name || key)}">
            <span class="cycle-row__name">${escapeHtml(c?.name || key)} <span class="tag-pill tag-pill--amber" data-cycle-label>${escapeHtml(c?.label || "—")}</span></span>
            <span class="cycle-row__time" data-cycle-time>${escapeHtml(formatCountdown(c?.remainingSeconds))}</span>
          </div>
          <div class="cycle-progress"><span data-cycle-bar style="width:${pct}%"></span></div>
          <div style="font-size:11px;color:var(--ink-muted);margin-top:4px;">${escapeHtml(sub)}</div>
        </div>`;
      }).join("");
      const spotlightHtml = spotlights.map(({ fi, matched }) => `
      <button type="button" class="spotlight-card" data-open-item="${escapeHtml(matched.id)}">
        <img src="${escapeHtml(assets.resolveItemIcon(matched))}" alt="${escapeHtml(matched.name)}" data-fb-name="${escapeHtml(matched.name)}" data-fb-img="${escapeHtml(matched.img || "")}">
        <span><strong>${escapeHtml(matched.name)}</strong><span>${escapeHtml(fi.curationRole || fi.type)}</span></span>
      </button>`).join("");
      rootEl.innerHTML = `
      <div class="frontpage-grid">
        <div class="frontpage-lead">
          <article class="hero-story">
            <div class="hero-story__media">
              <img class="hero-story__img" src="${escapeHtml(assets.resolveGenerated("hero-cetus-dawn"))}" alt="晨曦希图斯奥罗金高塔">
              <div class="hero-story__scrim"></div>
              <div class="hero-story__content">
                <span class="hero-kicker">${escapeHtml(leadNews.tag || "官方公告")}${leadNews.date ? ` · ${escapeHtml(leadNews.date)}` : ""}</span>
                <h2 class="hero-title"><button type="button" class="hero-title-link" data-open-news="${escapeHtml(leadNews.id || "")}">${escapeHtml(leadNews.title)}</button></h2>
                <p class="hero-summary">
                  <span>${escapeHtml(leadNews.summary || "同步自 Warframe 官方公告频道，点击即可在本站直接阅读中文全文。")}</span>
                  <button type="button" class="hero-action-btn" data-open-news="${escapeHtml(leadNews.id || "")}">阅读全文</button>
                  <button type="button" class="hero-action-btn" data-toggle-news-archive>${newsArchiveOpen ? "收起公告归档 ▴" : `全部官方公告 (${officialNews.length}) ▾`}</button>
                  <a class="hero-all-link" href="${NEWS_GITHUB_URL}" target="_blank" rel="noopener noreferrer">GitHub 开源中译 ↗</a>
                </p>
                <div class="hero-highlights">${hlHtml}</div>
              </div>
            </div>
          </article>
          <div id="frontpage-news-archive">${renderNewsArchive()}</div>

          <section id="frontpage-guides-section">${renderEditorialGuides()}</section>

          <section>
            <div class="section-rule">
              <div><span class="section-kicker">FEATURED ARMORY</span><h3>典藏战甲图鉴速览</h3></div>
              <button type="button" class="btn btn-sm" data-goto="arsenal">浏览全部 ${formatNumber(mastery.items.length)} 件装备 →</button>
            </div>
            <div class="spotlight-grid">${spotlightHtml}</div>
          </section>
        </div>

        <aside class="frontpage-side" aria-label="始源实况边栏">
          <section class="paper-card side-panel">
            <div class="side-panel__head"><h3>四界实时时钟</h3><span class="tag-pill tag-pill--amber">每秒同步</span></div>
            <div class="cycle-list">${cyclesHtml}</div>
          </section>
          <section class="paper-card side-panel" id="frontpage-weekly-box">${renderWeeklyMini()}</section>
        </aside>
      </div>`;
      attachFallbacks(rootEl);
      if (bound)
        return;
      bound = true;
      rootEl.addEventListener("click", (e) => {
        if (!rootEl.querySelector(".frontpage-grid"))
          return;
        const g = e.target.closest("[data-goto]");
        if (g) {
          onNavigate?.(g.dataset.goto, { subtab: g.dataset.subtab });
          return;
        }
        const o = e.target.closest("[data-open-item]");
        if (o?.dataset.openItem) {
          onOpenItem?.(o.dataset.openItem);
          return;
        }
        const n = e.target.closest("[data-open-news]");
        if (n?.dataset.openNews) {
          onOpenArticle?.(n.dataset.openNews);
          return;
        }
        const guideEl = e.target.closest("[data-open-guide]");
        if (guideEl?.dataset.openGuide) {
          onOpenGuide?.(guideEl.dataset.openGuide);
          return;
        }
        if (e.target.closest("[data-toggle-all-guides]")) {
          showAllGuides = !showAllGuides;
          const box = rootEl.querySelector("#frontpage-guides-section");
          if (box) {
            box.innerHTML = renderEditorialGuides();
            attachFallbacks(box);
          }
          return;
        }
        if (e.target.closest("[data-toggle-news-archive]")) {
          newsArchiveOpen = !newsArchiveOpen;
          const box = rootEl.querySelector("#frontpage-news-archive");
          if (box)
            box.innerHTML = renderNewsArchive();
          const btn = rootEl.querySelector("[data-toggle-news-archive]");
          if (btn)
            btn.textContent = newsArchiveOpen ? "收起公告归档 ▴" : `全部官方公告 (${latestOfficialNews.length}) ▾`;
          return;
        }
        const tagBtn = e.target.closest("[data-news-tag]");
        if (tagBtn) {
          newsTagFilter = tagBtn.dataset.newsTag || "all";
          const box = rootEl.querySelector("#frontpage-news-archive");
          if (box)
            box.innerHTML = renderNewsArchive();
          return;
        }
        const wkCatBtn = e.target.closest("[data-front-wk-cat]");
        if (wkCatBtn) {
          weeklyCat = wkCatBtn.dataset.frontWkCat || "all";
          const box = rootEl.querySelector("#frontpage-weekly-box");
          if (box) {
            box.innerHTML = renderWeeklyMini();
            const list = box.querySelector(".weekly-mini-list");
            if (list)
              list.scrollTop = 0;
          }
          return;
        }
        if (e.target.closest("[data-weekly-scroll-top]")) {
          const list = rootEl.querySelector("#frontpage-weekly-box .weekly-mini-list");
          if (list) {
            const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
            list.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
          }
        }
      });
      rootEl.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ")
          return;
        const card = e.target.closest(".guide-card[data-open-guide]");
        if (!card || e.target.closest("button"))
          return;
        e.preventDefault();
        onOpenGuide?.(card.dataset.openGuide);
      });
      rootEl.addEventListener("change", (e) => {
        if (!rootEl.querySelector(".frontpage-grid"))
          return;
        const cb = e.target.closest("input[data-weekly-id]");
        if (!cb)
          return;
        const b = rootEl.querySelector("#frontpage-weekly-box");
        const prevTop = b?.querySelector(".weekly-mini-list")?.scrollTop || 0;
        weekly.toggle(cb.dataset.weeklyId);
        if (b) {
          b.innerHTML = renderWeeklyMini();
          const list = b.querySelector(".weekly-mini-list");
          if (list)
            list.scrollTop = prevTop;
        }
      });
    }
    function tick(cycles) {
      for (const [key] of WORLD_ROWS) {
        const row = rootEl.querySelector(`[data-live-cycle="${key}"]`);
        const c = cycles[key];
        if (!row || !c)
          continue;
        const lbl = row.querySelector("[data-cycle-label]");
        const tm = row.querySelector("[data-cycle-time]");
        const bar = row.querySelector("[data-cycle-bar]");
        if (lbl)
          lbl.textContent = c.label;
        if (tm)
          tm.textContent = formatCountdown(c.remainingSeconds);
        if (bar)
          bar.style.width = `${Math.round((c.progress || 0) * 100)}%`;
      }
    }
    return { render, tick };
  }

  // src/views/weaponDepGraphView.js
  var STATUS_LABELS = ["未做", "已造", "已精通"];
  var STATUS_PILL = ["tag-pill tag-pill--terracotta", "tag-pill tag-pill--amber", "tag-pill tag-pill--olive"];
  var clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  var trunc = (value, maxLen) => {
    const text = String(value ?? "");
    return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
  };
  function copyToClipboard(text) {
    if (navigator.clipboard?.writeText)
      return navigator.clipboard.writeText(text);
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;opacity:0;pointer-events:none;";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  }
  function createWeaponDepGraphView({ mastery, weaponGraph, utils, onOpenItem }) {
    const { escapeHtml, debounce } = utils;
    const state = {
      mode: "mat",
      dimMastered: true,
      panelOpen: false,
      search: "",
      tx: 16,
      ty: 16,
      k: 0.78,
      inited: false,
      layout: null
    };
    let hostEl = null;
    let hoveredId = null;
    let nodeEls = new Map;
    let linkEls = [];
    const getCanvas = () => hostEl?.querySelector("#dep-graph-canvas") || null;
    function applyTransform() {
      const root = hostEl?.querySelector("#dep-graph-root");
      if (root) {
        root.setAttribute("transform", `translate(${state.tx.toFixed(1)},${state.ty.toFixed(1)}) scale(${state.k.toFixed(3)})`);
      }
      const pct = hostEl?.querySelector("#dep-zoom-pct");
      if (pct)
        pct.textContent = `${Math.round(state.k * 100)}%`;
      const cv = getCanvas();
      if (cv) {
        cv.style.backgroundPosition = `${state.tx.toFixed(1)}px ${state.ty.toFixed(1)}px`;
        cv.style.backgroundSize = `${(26 * state.k).toFixed(1)}px ${(26 * state.k).toFixed(1)}px`;
      }
    }
    function zoomAt(mx, my, factor) {
      const nextK = clamp(state.k * factor, 0.2, 2.5);
      const ratio = nextK / state.k;
      state.tx = mx - (mx - state.tx) * ratio;
      state.ty = my - (my - state.ty) * ratio;
      state.k = nextK;
      applyTransform();
    }
    function fitCanvas() {
      const cv = getCanvas();
      const lay = state.layout;
      if (!cv || !lay)
        return;
      const w = cv.clientWidth || 800;
      const h = cv.clientHeight || 520;
      state.k = clamp(Math.min((w - 36) / lay.width, (h - 36) / lay.height), 0.2, 1.2);
      state.tx = (w - lay.width * state.k) / 2;
      state.ty = (h - lay.height * state.k) / 2;
      applyTransform();
    }
    function initPosition() {
      const cv = getCanvas();
      const lay = state.layout;
      if (!cv || !lay)
        return;
      const w = cv.clientWidth || 800;
      const h = cv.clientHeight || 520;
      const fitK = Math.min((w - 36) / lay.width, (h - 36) / lay.height);
      state.k = clamp(Math.max(fitK * 1.55, 0.68), 0.25, 1.1);
      const renderedW = lay.width * state.k;
      state.tx = renderedW < w ? (w - renderedW) / 2 : 16;
      state.ty = 16;
      applyTransform();
    }
    function handleZoomAction(action) {
      const cv = getCanvas();
      if (!cv)
        return;
      const cx = (cv.clientWidth || 800) / 2;
      const cy = (cv.clientHeight || 520) / 2;
      if (action === "in")
        zoomAt(cx, cy, 1.25);
      else if (action === "out")
        zoomAt(cx, cy, 0.8);
      else if (action === "fit")
        fitCanvas();
      else if (action === "reset")
        zoomAt(cx, cy, 1 / state.k);
    }
    function applySearchHighlight(focusFirst) {
      const terms = state.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let firstHit = null;
      let hitCount = 0;
      for (const [id, el] of nodeEls) {
        const item = mastery.byId.get(id);
        const hay = item ? `${item.name} ${item.en || ""}`.toLowerCase() : "";
        const matched = terms.length > 0 && terms.every((t) => hay.includes(t));
        el.classList.toggle("is-hl", matched);
        if (matched) {
          hitCount += 1;
          if (!firstHit)
            firstHit = id;
        }
      }
      const hint = hostEl?.querySelector("#dep-search-count");
      if (hint) {
        hint.textContent = terms.length ? hitCount ? `命中 ${hitCount} 节点` : "无匹配节点" : "";
      }
      if (!firstHit || !focusFirst)
        return;
      const cv = getCanvas();
      const pos = state.layout?.pos?.[firstHit];
      if (!cv || !pos)
        return;
      if (state.k < 0.72)
        state.k = 0.88;
      state.tx = cv.clientWidth / 2 - (pos.x + state.layout.nodeWidth / 2) * state.k;
      state.ty = cv.clientHeight / 2 - (pos.y + state.layout.nodeHeight / 2) * state.k;
      applyTransform();
    }
    function setHoverNode(id) {
      hoveredId = id;
      const cv = getCanvas();
      if (!cv)
        return;
      if (!id) {
        cv.classList.remove("has-hover");
        cv.querySelectorAll(".is-rel, .is-hov").forEach((el) => el.classList.remove("is-rel", "is-hov"));
        return;
      }
      const related = weaponGraph.getRelatedIds(id);
      cv.classList.add("has-hover");
      for (const [nid, el] of nodeEls) {
        el.classList.toggle("is-rel", related.has(nid));
        el.classList.toggle("is-hov", nid === id);
      }
      for (const link of linkEls) {
        link.el.classList.toggle("is-rel", related.has(link.a) && related.has(link.b));
      }
    }
    function bindCanvasInteractions() {
      const cv = getCanvas();
      if (!cv)
        return;
      let drag = null;
      cv.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0)
          return;
        setHoverNode(null);
        drag = {
          x: e.clientX,
          y: e.clientY,
          tx: state.tx,
          ty: state.ty,
          moved: false,
          node: e.target.closest?.(".dep-node") || null,
          pid: e.pointerId
        };
        try {
          cv.setPointerCapture(e.pointerId);
        } catch {}
        cv.classList.add("is-grabbing");
      });
      cv.addEventListener("pointermove", (e) => {
        if (!drag) {
          const node = e.target.closest?.(".dep-node") || null;
          const id = node?.getAttribute("data-open-item") || null;
          if (id !== hoveredId)
            setHoverNode(id);
          return;
        }
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 5)
          drag.moved = true;
        if (drag.moved) {
          state.tx = drag.tx + dx;
          state.ty = drag.ty + dy;
          applyTransform();
        }
      });
      cv.addEventListener("pointerleave", () => setHoverNode(null));
      const endDrag = (e) => {
        if (!drag)
          return;
        const prev = drag;
        drag = null;
        cv.classList.remove("is-grabbing");
        try {
          cv.releasePointerCapture(prev.pid);
        } catch {}
        if (!prev.moved && prev.node && e.type === "pointerup") {
          const id = prev.node.getAttribute("data-open-item");
          if (id)
            onOpenItem?.(id);
        }
      };
      cv.addEventListener("pointerup", endDrag);
      cv.addEventListener("pointercancel", endDrag);
      cv.addEventListener("wheel", (e) => {
        e.preventDefault();
        const rect = cv.getBoundingClientRect();
        zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
      }, { passive: false });
    }
    function renderMaterialPanel(mats, totalQty) {
      if (!mats.length)
        return "";
      const rowsHtml = mats.map((m) => {
        const name = m.item?.name || m.id;
        const en = m.item?.en && m.item.en !== name ? `<small>${escapeHtml(m.item.en)}</small>` : "";
        const usersHtml = m.users.map((u) => `<button type="button" class="dep-mat-user" data-dep-open="${escapeHtml(u.id)}">${escapeHtml(u.item?.name || u.id)}${u.count > 1 ? ` ×${u.count}` : ""}</button>`).join("、");
        return `
        <div class="dep-mat-row">
          <span class="dep-dot s${m.state}"></span>
          <button type="button" class="dep-mat-name" data-dep-open="${escapeHtml(m.id)}">${escapeHtml(name)}${en}</button>
          <span class="${STATUS_PILL[m.state] || "tag-pill"}">${STATUS_LABELS[m.state] || "未做"}</span>
          <span class="dep-mat-qty" title="总需制作 ${m.qty} 把">×${m.qty}</span>
          <span class="dep-mat-used">用于 ${usersHtml}</span>
        </div>`;
      }).join("");
      return `
      <div class="paper-card dep-mat-panel" id="dep-mat-panel"${state.panelOpen ? "" : " hidden"}>
        <div class="dep-mat-panel__head">
          <h3>材料武器制作清单 <span class="tag-pill tag-pill--amber">${mats.length} 种 · 共 ${totalQty} 把</span></h3>
          <p>按尚未制作的目标武器沿依赖链累加：每把材料武器可先水满再作材料，不重复计入。节点角标「共需 N」为总需数量，连线 ×N 为单件配方用量。</p>
        </div>
        <div class="dep-mat-list">${rowsHtml}</div>
      </div>`;
    }
    const onSearchInput = debounce((value) => {
      state.search = value;
      applySearchHighlight(true);
    }, 140);
    function render(containerEl) {
      hostEl = containerEl;
      if (!hostEl)
        return;
      const lay = state.layout = weaponGraph.layoutGraph(state.mode);
      hoveredId = null;
      const need = weaponGraph.computeCraftNeed();
      const mats = weaponGraph.getMaterialList();
      const totalQty = mats.reduce((sum, entry) => sum + entry.qty, 0);
      const { nodeWidth: nw, nodeHeight: nh } = lay;
      const edgesHtml = lay.edges.map((e) => {
        const pa = lay.pos[e.a];
        const pb = lay.pos[e.b];
        const x1 = pa.x + nw;
        const y1 = pa.y + nh / 2;
        const x2 = pb.x;
        const y2 = pb.y + nh / 2;
        const mx = (x1 + x2) / 2;
        const d = `M${x1.toFixed(1)},${y1.toFixed(1)} C${mx.toFixed(1)},${y1.toFixed(1)} ${mx.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
        const dimCls = mastery.getState(e.prod) === 2 ? " is-dim" : "";
        const attrs = `data-a="${escapeHtml(e.a)}" data-b="${escapeHtml(e.b)}"`;
        let badge = "";
        if (e.n > 1) {
          const lx = (x1 + x2) / 2;
          const ly = (y1 + y2) / 2;
          badge = `<g class="dep-edge-label${dimCls}" ${attrs} transform="translate(${lx.toFixed(1)},${ly.toFixed(1)})"><rect x="-15" y="-9.5" width="30" height="19" rx="9.5"/><text y="4" text-anchor="middle">×${e.n}</text></g>`;
        }
        return `<path class="dep-edge${e.n > 1 ? " is-multi" : ""}${dimCls}" ${attrs} d="${d}"/>${badge}`;
      }).join("");
      const nodesHtml = lay.nodes.map((id) => {
        const item = mastery.byId.get(id);
        const st = mastery.getState(id);
        const p = lay.pos[id];
        const qty = need[id] || 0;
        const dimCls = st === 2 ? " is-dim" : "";
        const needBadge = weaponGraph.isUsedAsMaterial(id) && qty > 0 ? `<g class="dep-need-pill" transform="translate(${nw - 54},6)"><rect width="48" height="17" rx="8.5"/><text x="24" y="12" text-anchor="middle">共需 ${qty}</text></g>` : "";
        return `
        <g class="dep-node s${st}${dimCls}" data-open-item="${escapeHtml(id)}" transform="translate(${p.x},${p.y})">
          <rect class="dep-node__box" width="${nw}" height="${nh}" rx="10"/>
          <rect class="dep-node__accent" x="4" y="8" width="4" height="${nh - 16}" rx="2"/>
          <text class="dep-node__name" x="18" y="23">${escapeHtml(trunc(item?.name || id, 11))}</text>
          <text class="dep-node__en" x="18" y="40">${escapeHtml(trunc(item?.en || "", 26))}</text>
          ${needBadge}
        </g>`;
      }).join("");
      hostEl.innerHTML = `
      <div class="dep-graph-wrap">
        <div class="dep-toolbar">
          <div class="dep-seg" role="group" aria-label="依赖流向">
            <button type="button" class="dep-seg__btn${state.mode === "mat" ? " is-active" : ""}" data-dep-mode="mat" title="左侧为材料，右侧为成品">材料 → 成品</button>
            <button type="button" class="dep-seg__btn${state.mode === "prod" ? " is-active" : ""}" data-dep-mode="prod" title="左侧为成品，右侧为材料">成品 → 材料</button>
          </div>
          <label class="dep-chk"><input type="checkbox" id="dep-chk-dim"${state.dimMastered ? " checked" : ""}> 淡化已精通</label>
          <div class="dep-search-box">
            <input type="search" class="search-input dep-search-input" id="dep-search-input" value="${escapeHtml(state.search)}" placeholder="搜索武器定位节点…">
            <span class="dep-search-count" id="dep-search-count"></span>
          </div>
          <div class="dep-toolbar__actions">
            ${mats.length ? `
              <button type="button" class="btn btn-sm ${state.panelOpen ? "btn-amber" : ""}" data-dep-toggle-panel>${state.panelOpen ? "收起清单" : `制作清单 (${totalQty} 把)`}</button>
              <button type="button" class="btn btn-sm" data-dep-copy>复制清单</button>
            ` : '<span class="tag-pill tag-pill--olive">所需材料武器已全部完成</span>'}
          </div>
        </div>
        ${renderMaterialPanel(mats, totalQty)}
        <div class="dep-canvas-shell">
          <div class="dep-graph-canvas${state.dimMastered ? " is-dim-done" : ""}" id="dep-graph-canvas">
            <svg width="100%" height="100%" aria-label="武器制作依赖图">
              <g id="dep-graph-root">
                <g class="dep-edges">${edgesHtml}</g>
                <g class="dep-nodes">${nodesHtml}</g>
              </g>
            </svg>
          </div>
          <div class="dep-hud-legend" aria-hidden="true">
            <span><i class="dep-dot s0"></i>未做</span>
            <span><i class="dep-dot s1"></i>已造</span>
            <span><i class="dep-dot s2"></i>已精通</span>
            <span class="dep-hud-sep"></span>
            <span class="dep-hud-note">悬停高亮整条依赖链 · 拖动平移 · 滚轮缩放 · 点击查看详情</span>
          </div>
          <div class="dep-zoom-bar" role="group" aria-label="画布缩放控制">
            <button type="button" data-dep-zoom="out" aria-label="缩小" title="缩小">−</button>
            <span id="dep-zoom-pct">${Math.round(state.k * 100)}%</span>
            <button type="button" data-dep-zoom="in" aria-label="放大" title="放大">＋</button>
            <button type="button" data-dep-zoom="fit" title="适应画布">适应</button>
            <button type="button" data-dep-zoom="reset" title="重置缩放">重置</button>
          </div>
        </div>
      </div>`;
      const cv = getCanvas();
      nodeEls = new Map;
      cv?.querySelectorAll(".dep-node").forEach((el) => nodeEls.set(el.getAttribute("data-open-item"), el));
      linkEls = [];
      cv?.querySelectorAll(".dep-edge, .dep-edge-label").forEach((el) => {
        linkEls.push({ el, a: el.getAttribute("data-a"), b: el.getAttribute("data-b") });
      });
      bindCanvasInteractions();
      applyTransform();
      if (!state.inited) {
        state.inited = true;
        requestAnimationFrame(() => initPosition());
      }
      if (state.search.trim())
        applySearchHighlight(false);
      const searchInput = hostEl.querySelector("#dep-search-input");
      searchInput?.addEventListener("input", (e) => onSearchInput(e.target.value));
      searchInput?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          state.search = e.target.value;
          applySearchHighlight(true);
        }
      });
      hostEl.querySelector("#dep-chk-dim")?.addEventListener("change", (e) => {
        state.dimMastered = Boolean(e.target.checked);
        getCanvas()?.classList.toggle("is-dim-done", state.dimMastered);
      });
      hostEl.querySelector(".dep-graph-wrap")?.addEventListener("click", (e) => {
        const modeBtn = e.target.closest("[data-dep-mode]");
        if (modeBtn) {
          const nextMode = modeBtn.dataset.depMode;
          if (nextMode !== state.mode) {
            state.mode = nextMode;
            state.inited = false;
            render(hostEl);
          }
          return;
        }
        if (e.target.closest("[data-dep-toggle-panel]")) {
          state.panelOpen = !state.panelOpen;
          const panel = hostEl.querySelector("#dep-mat-panel");
          if (panel)
            panel.hidden = !state.panelOpen;
          const btn = hostEl.querySelector("[data-dep-toggle-panel]");
          if (btn) {
            btn.classList.toggle("btn-amber", state.panelOpen);
            btn.textContent = state.panelOpen ? "收起清单" : `制作清单 (${totalQty} 把)`;
          }
          return;
        }
        const copyBtn = e.target.closest("[data-dep-copy]");
        if (copyBtn) {
          const text = weaponGraph.formatMaterialChecklist(mats);
          copyToClipboard(text).then(() => {
            copyBtn.textContent = "已复制 ✓";
            setTimeout(() => {
              copyBtn.textContent = "复制清单";
            }, 1800);
          }).catch(() => {
            copyBtn.textContent = "复制失败";
            setTimeout(() => {
              copyBtn.textContent = "复制清单";
            }, 1800);
          });
          return;
        }
        const zoomBtn = e.target.closest("[data-dep-zoom]");
        if (zoomBtn) {
          handleZoomAction(zoomBtn.dataset.depZoom);
          return;
        }
        const openBtn = e.target.closest("[data-dep-open]");
        if (openBtn?.dataset.depOpen) {
          onOpenItem?.(openBtn.dataset.depOpen);
        }
      });
    }
    return { render };
  }

  // src/views/arsenalView.js
  var STATUS_OPTS = [
    ["all", "全部状态"],
    ["notMastered", "未精通"],
    ["built", "已造"],
    ["mastered", "已精通"],
    ["needsDependency", "缺依赖"]
  ];
  var SORT_OPTS = [
    ["ingame", "游戏内顺序 (A→Z)"],
    ["name", "按中文拼音"],
    ["mr", "按段位 MR"],
    ["points", "按精通经验"],
    ["state", "按完成态"],
    ["dependencies", "按制作依赖数"]
  ];
  var STATE_LABELS = ["未做", "已造", "已精通"];
  var PAGE_SIZE = 60;
  function createArsenalView({ rootEl, mastery, weaponGraph, assets, utils, onMasteryChange, onOpenItem }) {
    const { escapeHtml, formatNumber, debounce } = utils;
    const state = { subtab: "list", group: "all", status: "all", search: "", sort: "ingame", order: "asc", limit: PAGE_SIZE };
    const depGraphView = createWeaponDepGraphView({ mastery, weaponGraph, utils, onOpenItem });
    let bound = false;
    const setSubtab = (tab) => {
      if (tab === "list" || tab === "tree")
        state.subtab = tab;
    };
    function renderGroupTabs() {
      const gStats = mastery.getGroupStats();
      const overall = mastery.getStats();
      const tabs = [{ k: "all", n: "全部装备", m: overall.mastered, t: overall.total }].concat(mastery.groups.map((g) => ({ k: g.k, n: g.n, m: gStats[g.k]?.mastered || 0, t: gStats[g.k]?.total || 0 })));
      return tabs.map((t) => `<button type="button" class="group-tab${state.group === t.k ? " is-active" : ""}" data-group="${escapeHtml(t.k)}">` + `${escapeHtml(t.n)} <small>${t.m}/${t.t}</small></button>`).join("");
    }
    function renderItemCard(item) {
      const st = mastery.getState(item.id);
      const missing = mastery.getMissingDependencies(item.id).length;
      const matNeed = mastery.getUsedFor(item.id).filter((entry) => entry.state < 2).reduce((sum, entry) => sum + (entry.count || 1), 0);
      return `
      <article class="item-card state-${st}">
        <button type="button" class="item-card__body" data-open-item="${escapeHtml(item.id)}">
          <img class="item-card__img" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="${escapeHtml(item.name)}" loading="lazy" data-item-id="${escapeHtml(item.id)}">
          <span class="item-card__info">
            <span class="item-card__name">${escapeHtml(item.name)}</span>
            <span class="item-card__en">${escapeHtml(item.en || "")}</span>
            <span class="item-card__tags">
              <span class="tag-pill">${escapeHtml(item.type || item.group)}</span>
              <span class="tag-pill">MR ${formatNumber(item.mr || 0)}</span>
              <span class="tag-pill">${formatNumber(item.points || 0)} 经验</span>
              ${missing ? `<span class="tag-pill tag-pill--terracotta">缺 ${missing} 依赖</span>` : ""}
              ${matNeed ? `<span class="tag-pill tag-pill--amber" title="用于制作尚未精通的装备，切勿误卖">作材料 ×${matNeed}</span>` : ""}
            </span>
          </span>
        </button>
        <button type="button" class="state-btn state-btn--${st}" data-cycle-id="${escapeHtml(item.id)}" title="点击切换精通状态">${STATE_LABELS[st]}</button>
      </article>`;
    }
    function updateHeaderStats() {
      const statsEl = rootEl.querySelector("#arsenal-header-stats");
      if (!statsEl)
        return;
      const s = mastery.getStats();
      statsEl.innerHTML = `<span class="tag-pill tag-pill--olive">已精通 ${formatNumber(s.mastered)}</span>` + `<span class="tag-pill tag-pill--amber">已造 ${formatNumber(s.built)}</span>` + `<span class="tag-pill">${escapeHtml(s.mrLabel)} · 距下段还需 ${formatNumber(s.nextMrRemaining)}</span>`;
    }
    function renderResults() {
      updateHeaderStats();
      if (state.subtab === "tree") {
        const treeHost = rootEl.querySelector("#arsenal-tree-host");
        if (treeHost)
          depGraphView.render(treeHost);
        return;
      }
      const box = rootEl.querySelector("#arsenal-results");
      if (!box)
        return;
      const groupsEl = rootEl.querySelector("#arsenal-groups");
      if (groupsEl)
        groupsEl.innerHTML = renderGroupTabs();
      const rows = mastery.query(state);
      const visible = rows.slice(0, state.limit);
      const summaryEl = rootEl.querySelector("#arsenal-summary");
      if (summaryEl)
        summaryEl.textContent = `当前筛选命中 ${formatNumber(rows.length)} 件 · 点击右侧徽章循环切换（未做 → 已造 → 已精通），点击条目查看详情抽屉`;
      if (!rows.length) {
        box.innerHTML = '<div class="empty-note">当前筛选条件下没有匹配的装备，试试清空搜索词或切换状态筛选。</div>';
        return;
      }
      const rem = rows.length - visible.length;
      const pager = rem > 0 ? `<div class="pager-bar"><button type="button" class="btn btn-amber" data-arsenal-more>加载更多（剩余 ${formatNumber(rem)} 件）</button>` + `<button type="button" class="btn" data-arsenal-all>显示全部 ${formatNumber(rows.length)} 件</button></div>` : "";
      box.innerHTML = `<div class="arsenal-grid">${visible.map(renderItemCard).join("")}</div>${pager}`;
      box.querySelectorAll("img[data-item-id]").forEach((img) => {
        const item = mastery.byId.get(img.dataset.itemId);
        if (item)
          assets.attachFallback(img, item);
      });
    }
    const onSearch = debounce((val) => {
      state.search = val;
      state.limit = PAGE_SIZE;
      renderResults();
    }, 160);
    function render() {
      const stats = mastery.getStats();
      const isTree = state.subtab === "tree";
      rootEl.innerHTML = `
      <section data-view="arsenal">
        <div class="section-rule">
          <div>
            <span class="section-kicker">ARSENAL &amp; MASTERY CODEX</span>
            <h2>天诺军械库图鉴 · ${formatNumber(stats.total)} 件装备档案</h2>
          </div>
          <div class="arsenal-head-right">
            <div class="arsenal-subtabs" role="tablist" aria-label="军械库视图切换">
              <button type="button" role="tab" aria-selected="${!isTree}" class="arsenal-subtabs__btn${!isTree ? " is-active" : ""}" data-arsenal-subtab="list">装备清单</button>
              <button type="button" role="tab" aria-selected="${isTree}" class="arsenal-subtabs__btn${isTree ? " is-active" : ""}" data-arsenal-subtab="tree">武器依赖图</button>
            </div>
            <div class="pill-group" id="arsenal-header-stats"></div>
          </div>
        </div>
        ${isTree ? '<div id="arsenal-tree-host"></div>' : `
          <div id="arsenal-groups" class="group-tabs"></div>
          <div class="filter-strip">
            <input type="search" class="search-input" id="arsenal-search" value="${escapeHtml(state.search)}" placeholder="搜索中英文装备名、武器类型（如 战甲、步枪、Prime）…">
            <div class="pill-group" id="arsenal-status-pills">
              ${STATUS_OPTS.map(([id, lbl]) => `<button type="button" class="filter-pill${state.status === id ? " is-active" : ""}" data-status="${id}">${escapeHtml(lbl)}</button>`).join("")}
            </div>
            <select class="select-input" id="arsenal-sort" aria-label="排序字段">
              ${SORT_OPTS.map(([id, lbl]) => `<option value="${id}" ${state.sort === id ? "selected" : ""}>${escapeHtml(lbl)}</option>`).join("")}
            </select>
            <button type="button" class="btn btn-sm" id="arsenal-order" data-toggle-order>${state.order === "asc" ? "升序 ↑" : "降序 ↓"}</button>
          </div>
          <p id="arsenal-summary" style="margin:0 0 12px;font-size:12.5px;color:var(--ink-muted);"></p>
          <div id="arsenal-results"></div>
        `}
      </section>`;
      renderResults();
      if (bound)
        return;
      bound = true;
      rootEl.addEventListener("input", (e) => {
        if (e.target.id === "arsenal-search")
          onSearch(e.target.value);
      });
      rootEl.addEventListener("change", (e) => {
        if (e.target.id === "arsenal-sort") {
          state.sort = e.target.value;
          renderResults();
        }
      });
      rootEl.addEventListener("click", (e) => {
        if (!rootEl.querySelector('[data-view="arsenal"]'))
          return;
        const subtabBtn = e.target.closest("[data-arsenal-subtab]");
        if (subtabBtn) {
          const nextTab = subtabBtn.dataset.arsenalSubtab;
          if (nextTab !== state.subtab) {
            setSubtab(nextTab);
            render();
          }
          return;
        }
        if (state.subtab === "tree")
          return;
        const g = e.target.closest("[data-group]");
        if (g) {
          state.group = g.dataset.group;
          state.limit = PAGE_SIZE;
          renderResults();
          return;
        }
        const st = e.target.closest("[data-status]");
        if (st) {
          state.status = st.dataset.status;
          state.limit = PAGE_SIZE;
          rootEl.querySelectorAll("#arsenal-status-pills [data-status]").forEach((b) => b.classList.toggle("is-active", b.dataset.status === state.status));
          renderResults();
          return;
        }
        if (e.target.closest("[data-toggle-order]")) {
          state.order = state.order === "asc" ? "desc" : "asc";
          const btn = rootEl.querySelector("#arsenal-order");
          if (btn)
            btn.textContent = state.order === "asc" ? "升序 ↑" : "降序 ↓";
          renderResults();
          return;
        }
        const cyc = e.target.closest("[data-cycle-id]");
        if (cyc) {
          mastery.cycleState(cyc.dataset.cycleId);
          onMasteryChange?.();
          renderResults();
          return;
        }
        const open = e.target.closest("[data-open-item]");
        if (open?.dataset.openItem) {
          onOpenItem?.(open.dataset.openItem);
          return;
        }
        if (e.target.closest("[data-arsenal-more]")) {
          state.limit += PAGE_SIZE;
          renderResults();
          return;
        }
        if (e.target.closest("[data-arsenal-all]")) {
          state.limit = mastery.items.length;
          renderResults();
        }
      });
    }
    return { render, setSubtab };
  }

  // src/views/marketView.js
  var JUNK_SORTS = [
    ["dpp", "杜卡德/白金比"],
    ["median", "中位价"],
    ["wa", "加权均价"],
    ["volume", "成交量"],
    ["ducats", "杜卡德"],
    ["name", "名称"]
  ];
  var VERDICTS = [
    ["tradable", "仅可交易"],
    ["coin", "币买更省"],
    ["plat", "白金更省"],
    ["even", "两者相当"],
    ["all", "全部"],
    ["unknown", "不可交易"]
  ];
  var RELAY_ZH2 = {
    "Larunda Relay (Mercury)": "水星 · 拉伦达中继站",
    "Strata Relay (Earth)": "地球 · 斯特拉塔中继站",
    "Kronia Relay (Saturn)": "土星 · 克罗尼亚中继站",
    "Orcus Relay (Pluto)": "冥王星 · 奥克斯中继站",
    "Vesper Relay (Venus)": "金星 · 维斯珀中继站"
  };
  var localizeRelay2 = (loc) => RELAY_ZH2[loc] || loc || "虚空中继站";
  var VERDICT_CLASS = { coin: "tag-pill--olive", plat: "tag-pill--terracotta", even: "tag-pill--amber", unknown: "" };
  var PAGE_SIZE2 = 60;
  function createMarketView({ rootEl, market, assets, utils, onRefresh }) {
    const { escapeHtml, formatNumber, debounce, safeUrl } = utils;
    const st = { subtab: "junk", tier: "all", search: "", sort: "dpp", order: "desc", limit: PAGE_SIZE2, baroRate: "", baroFilter: "tradable", baroSearch: "" };
    let bound = false;
    const setSubtab = (tab) => {
      if (tab === "junk" || tab === "baro")
        st.subtab = tab;
    };
    function attachFallbacks(container) {
      container?.querySelectorAll("img[data-mkt-fb]").forEach((img) => assets.attachFallback(img, img.dataset.mktFb));
    }
    function renderJunkTable() {
      const slot = rootEl.querySelector("#junk-table-slot");
      const tiersSlot = rootEl.querySelector("#junk-tiers-slot");
      const snap = market.getJunkSnapshot();
      if (!slot || !snap)
        return;
      if (tiersSlot) {
        tiersSlot.innerHTML = (snap.tiers || []).map((t) => `
        <button type="button" class="tier-card${st.tier === t.key ? " is-active" : ""}" data-tier="${escapeHtml(t.key)}">
          <div class="tier-card__head"><strong>${escapeHtml(t.name)}</strong><span class="tag-pill tag-pill--amber">${formatNumber(t.ducats)} 币</span></div>
          <div class="tier-card__price">${formatNumber(t.refPrice, 2)} p</div>
          <div class="tier-card__meta">低位 ${formatNumber(t.lowPrice, 2)}p · ${formatNumber(t.total)} 件 · 量 ${formatNumber(t.volume)}</div>
        </button>`).join("");
      }
      const filtered = market.filterJunk(snap, { tier: st.tier, search: st.search, sort: st.sort, order: st.order });
      const visible = filtered.items.slice(0, st.limit);
      const rowsHtml = visible.map((it) => `
      <tr>
        <td><div class="cell-item">
          <img src="${escapeHtml(assets.resolveMarketIcon(it))}" alt="${escapeHtml(it.zh || it.en)}" loading="lazy" data-mkt-fb="${escapeHtml(it.zh || it.en || "Prime")}">
          <span><strong>${escapeHtml(it.zh || it.en)}</strong><div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(it.en || "")}</div></span>
        </div></td>
        <td><span class="tag-pill">${formatNumber(it.ducats)} 币</span></td>
        <td class="cell-mono">${formatNumber(it.median, 1)} p</td>
        <td class="cell-mono">${formatNumber(it.wa, 2)} p</td>
        <td class="cell-mono" style="color:var(--terracotta);">${formatNumber(it.dpp, 2)}</td>
        <td class="cell-mono">${formatNumber(it.volume)}</td>
      </tr>`).join("");
      const rem = filtered.items.length - visible.length;
      slot.innerHTML = `
      <div class="table-wrap"><table class="editorial-table">
        <thead><tr><th>部件名称</th><th>杜卡德</th><th>中位价</th><th>加权均价</th><th>币/白金比</th><th>成交量</th></tr></thead>
        <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">无匹配 Prime 部件</td></tr>'}</tbody>
      </table></div>
      ${rem > 0 ? `<div class="pager-bar"><button type="button" class="btn btn-amber" data-junk-more>加载更多（剩余 ${formatNumber(rem)} 条）</button><button type="button" class="btn" data-junk-all>显示全部 ${formatNumber(filtered.items.length)} 条</button></div>` : ""}`;
      attachFallbacks(slot);
    }
    function renderBaroTable() {
      const slot = rootEl.querySelector("#baro-table-slot");
      const pillsSlot = rootEl.querySelector("#baro-pills-slot");
      const baro = market.getBaroSnapshot();
      if (!slot || !baro)
        return;
      const numRate = Number(st.baroRate);
      const cmp = market.compareBaro(baro, { rate: Number.isFinite(numRate) && numRate > 0 ? numRate : null, auto: true });
      const needle = st.baroSearch.trim().toLowerCase();
      const rows = cmp.rows.filter((r) => (st.baroFilter === "all" || (st.baroFilter === "tradable" ? r.tradable : r.conclusion === st.baroFilter)) && (!needle || [r.zh, r.en, r.item].some((f) => String(f || "").toLowerCase().includes(needle))));
      if (pillsSlot) {
        pillsSlot.innerHTML = VERDICTS.map(([id, lbl]) => {
          const n = id === "all" ? cmp.rows.length : id === "tradable" ? cmp.summary.tradable : cmp.summary[id] || 0;
          return `<button type="button" class="filter-pill${st.baroFilter === id ? " is-active" : ""}" data-baro-filter="${id}">${escapeHtml(lbl)} (${n})</button>`;
        }).join("");
      }
      const rowsHtml = rows.map((r) => {
        const wfmHref = safeUrl(r.wfmUrl);
        return `
      <tr>
        <td><div class="cell-item">
          <img src="${escapeHtml(assets.resolveMarketIcon(r))}" alt="${escapeHtml(r.zh || r.en)}" loading="lazy" data-mkt-fb="${escapeHtml(r.zh || r.en || "Baro")}">
          <span><strong>${escapeHtml(r.zh || r.en || r.item)}</strong>${r.tradable ? ' <span class="tag-pill tag-pill--olive">可交易</span>' : ""}<div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(r.en || "")}${r.marketNote ? ` · ${escapeHtml(r.marketNote)}` : ""}</div></span>
        </div></td>
        <td class="cell-mono">${formatNumber(r.ducats)} 币<div style="font-size:11px;color:var(--ink-muted);">${formatNumber(r.credits)} 现金</div></td>
        <td class="cell-mono">${r.coinCost != null ? `${formatNumber(r.coinCost, 1)} p` : "—"}</td>
        <td class="cell-mono">${r.platCost != null ? `${formatNumber(r.platCost, 1)} p` : "—"}</td>
        <td class="cell-mono">${r.criticalRate != null ? formatNumber(r.criticalRate, 2) : "—"}</td>
        <td><span class="tag-pill ${VERDICT_CLASS[r.conclusion] || ""}">${escapeHtml(r.conclusionLabel)}</span>${wfmHref ? ` <a class="btn btn-sm" style="margin-left:6px" href="${escapeHtml(wfmHref)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>` : ""}</td>
      </tr>`;
      }).join("");
      slot.innerHTML = `
      <div class="table-wrap"><table class="editorial-table">
        <thead><tr><th>奸商商品</th><th>杜卡德 / 现金</th><th>币买折算</th><th>WFM 最低卖价</th><th>临界汇率</th><th>比价结论</th></tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">${(baro.inventory || []).length ? "无匹配奸商商品" : `虚空商人当前离港返航中，下期将抵达「${escapeHtml(localizeRelay2(baro.location))}」，届时将自动同步全部可交易商品。`}</td></tr>`}</tbody>
      </table></div>`;
      attachFallbacks(slot);
    }
    function renderSubtabShell() {
      const body = rootEl.querySelector("#market-body");
      if (!body)
        return;
      if (st.subtab === "junk") {
        if (!market.getJunkSnapshot()) {
          body.innerHTML = '<div class="empty-note">暂未加载 Prime 垃圾行情快照。</div>';
          return;
        }
        body.innerHTML = `
        <div class="tier-grid" id="junk-tiers-slot"></div>
        <div class="filter-strip">
          <input type="search" class="search-input" id="junk-search" value="${escapeHtml(st.search)}" placeholder="搜索 Prime 部件中英文名（点击上方档位卡可筛选档位）…">
          <select class="select-input" id="junk-sort" aria-label="排序方式">${JUNK_SORTS.map(([id, l]) => `<option value="${id}" ${st.sort === id ? "selected" : ""}>${escapeHtml(l)}</option>`).join("")}</select>
          <button type="button" class="btn btn-sm" id="junk-order-btn" data-junk-order>${st.order === "desc" ? "降序 ↓" : "升序 ↑"}</button>
          <button type="button" class="btn btn-sm btn-amber" data-tier="all">全部档位</button>
        </div>
        <div id="junk-table-slot"></div>`;
        renderJunkTable();
      } else {
        const baro = market.getBaroSnapshot();
        const suggested = market.suggestedRate();
        if (!st.baroRate && suggested)
          st.baroRate = String(suggested);
        if (!baro) {
          body.innerHTML = '<div class="empty-note">暂未加载巴罗奸商库存快照。</div>';
          return;
        }
        body.innerHTML = `
        <div class="rate-bar">
          <img src="${escapeHtml(assets.resolveIcon("baro-prism"))}" alt="巴罗" width="26" height="26">
          <strong>虚空商人巴罗 · ${escapeHtml(localizeRelay2(baro.location))}</strong>
          <label style="display:inline-flex;align-items:center;gap:6px;margin-left:auto;">
            <span>换算汇率（币 / 1白金）</span>
            <input type="number" step="0.1" min="0.1" class="rate-input" id="baro-rate-input" value="${escapeHtml(st.baroRate)}">
          </label>
          <button type="button" class="btn btn-sm btn-amber" data-apply-gold-rate ${suggested ? "" : "disabled"}>一键套用金垃圾汇率${suggested ? ` (${formatNumber(suggested, 2)})` : ""}</button>
        </div>
        <div class="filter-strip">
          <input type="search" class="search-input" id="baro-search" value="${escapeHtml(st.baroSearch)}" placeholder="搜索奸商库存物品名…">
          <div class="pill-group" id="baro-pills-slot"></div>
        </div>
        <div id="baro-table-slot"></div>`;
        renderBaroTable();
      }
    }
    const onJunkSearch = debounce((v) => {
      st.search = v;
      st.limit = PAGE_SIZE2;
      renderJunkTable();
    }, 160);
    const onBaroSearch = debounce((v) => {
      st.baroSearch = v;
      renderBaroTable();
    }, 160);
    function render() {
      const junk = market.getJunkSnapshot();
      const baro = market.getBaroSnapshot();
      const suggested = market.suggestedRate(junk);
      rootEl.innerHTML = `
      <section data-view="market">
        <div class="bazaar-banner">
          <img class="bazaar-banner__img" src="${escapeHtml(assets.resolveGenerated("hero-solaris-bazaar"))}" alt="虚空市集横幅">
          <div class="bazaar-banner__scrim"></div>
          <div class="bazaar-banner__inner">
            <div>
              <span class="hero-kicker">VOID BAZAAR &amp; EXCHANGE</span>
              <h2>虚空市集 · Prime 垃圾五档行情与巴罗比价</h2>
              <p>收录 ${formatNumber(junk?.items?.length || 0)} 件 Prime 垃圾与 ${formatNumber(baro?.inventory?.length || 0)} 件奸商库存${suggested ? ` · 当前金垃圾参考汇率 ${formatNumber(suggested, 2)} 杜卡德/白金` : ""}</p>
            </div>
            <div class="pill-group">
              <button type="button" class="btn ${st.subtab === "junk" ? "btn-primary" : ""}" data-mkt-tab="junk">Prime 垃圾行情</button>
              <button type="button" class="btn ${st.subtab === "baro" ? "btn-primary" : ""}" data-mkt-tab="baro">巴罗奸商比价</button>
              <button type="button" class="btn btn-amber" data-mkt-refresh>刷新数据</button>
            </div>
          </div>
        </div>
        <div id="market-body"></div>
      </section>`;
      renderSubtabShell();
      if (bound)
        return;
      bound = true;
      rootEl.addEventListener("input", (e) => {
        if (!rootEl.querySelector('[data-view="market"]'))
          return;
        if (e.target.id === "junk-search")
          onJunkSearch(e.target.value);
        else if (e.target.id === "baro-search")
          onBaroSearch(e.target.value);
        else if (e.target.id === "baro-rate-input") {
          st.baroRate = e.target.value;
          renderBaroTable();
        }
      });
      rootEl.addEventListener("change", (e) => {
        if (e.target.id === "junk-sort") {
          st.sort = e.target.value;
          renderJunkTable();
        }
      });
      rootEl.addEventListener("click", (e) => {
        if (!rootEl.querySelector('[data-view="market"]'))
          return;
        const tab = e.target.closest("[data-mkt-tab]");
        if (tab) {
          st.subtab = tab.dataset.mktTab;
          render();
          return;
        }
        if (e.target.closest("[data-mkt-refresh]")) {
          onRefresh?.();
          return;
        }
        const tier = e.target.closest("[data-tier]");
        if (tier) {
          st.tier = tier.dataset.tier === "all" ? "all" : st.tier === tier.dataset.tier ? "all" : tier.dataset.tier;
          st.limit = PAGE_SIZE2;
          renderJunkTable();
          return;
        }
        if (e.target.closest("[data-junk-order]")) {
          st.order = st.order === "desc" ? "asc" : "desc";
          const btn = rootEl.querySelector("#junk-order-btn");
          if (btn)
            btn.textContent = st.order === "desc" ? "降序 ↓" : "升序 ↑";
          renderJunkTable();
          return;
        }
        if (e.target.closest("[data-junk-more]")) {
          st.limit += PAGE_SIZE2;
          renderJunkTable();
          return;
        }
        if (e.target.closest("[data-junk-all]")) {
          st.limit = 1000;
          renderJunkTable();
          return;
        }
        if (e.target.closest("[data-apply-gold-rate]")) {
          const r = market.suggestedRate();
          if (r) {
            st.baroRate = String(r);
            const inp = rootEl.querySelector("#baro-rate-input");
            if (inp)
              inp.value = st.baroRate;
            renderBaroTable();
          }
          return;
        }
        const bf = e.target.closest("[data-baro-filter]");
        if (bf) {
          st.baroFilter = bf.dataset.baroFilter;
          renderBaroTable();
        }
      });
    }
    return { render, setSubtab };
  }

  // src/views/questWeeklyView.js
  var QUEST_STATUSES = [["all", "全部"], ["ready", "可进行"], ["done", "已完成"], ["blocked", "未解锁"]];
  var TIP_CATS = ["all", "MOD 基石", "阿耶精华", "遗物", "交易"];
  function createQuestWeeklyView({ rootEl, mastery, quests, weekly, news, profile, assets, utils, onOpenItem }) {
    const { escapeHtml, safeUrl, debounce } = utils;
    const qState = { arc: "all", status: "all", search: "" };
    const wState = { tipCat: "all", wkCat: "all", onlyPending: false };
    const openDetailIds = new Set;
    let showStarterRef = false;
    let bound = false;
    const syncOpenDetails = () => {
      rootEl.querySelectorAll("details[data-wk-detail]").forEach((el) => {
        const id = el.dataset.wkDetail;
        if (!id)
          return;
        if (el.open)
          openDetailIds.add(id);
        else
          openDetailIds.delete(id);
      });
    };
    const findItem = (enName) => {
      const key = String(enName || "").toLowerCase();
      return (mastery?.items || []).find((i) => String(i.en || "").toLowerCase() === key || String(i.name || "").toLowerCase() === key) || null;
    };
    function renderStarterGuidePanel() {
      const g = news.getBeginnerGuide();
      if (!g)
        return "";
      const earlyHtml = (g.mustUnlockEarly || []).map((e) => `
      <div class="starter-item-row">
        <div class="starter-item-head"><strong>${escapeHtml(e.title)}</strong><span class="tag-pill tag-pill--amber">${escapeHtml(e.when)}</span></div>
        <div class="starter-item-desc">${escapeHtml(e.detail)}</div>
      </div>`).join("");
      const framesHtml = (g.starterFrames || []).map((f) => {
        const it = findItem(f.en);
        return `<button type="button" class="starter-item-row" ${it ? `data-open-item="${escapeHtml(it.id)}"` : ""}>
        <div class="starter-item-head"><strong>${escapeHtml(f.name)} <small style="font-weight:400;color:var(--ink-muted)">MR ${f.mr}</small></strong><span class="tag-pill tag-pill--olive">${escapeHtml(f.role)}</span></div>
        <div class="starter-item-desc"><strong>获取：</strong>${escapeHtml(f.source)}<br>${escapeHtml(f.reason)}</div>
      </button>`;
      }).join("");
      const weaponsHtml = (g.starterWeapons || []).map((w) => {
        const it = findItem(w.en);
        return `<button type="button" class="starter-item-row" ${it ? `data-open-item="${escapeHtml(it.id)}"` : ""}>
        <div class="starter-item-head"><strong>${escapeHtml(w.name)} <small style="font-weight:400;color:var(--ink-muted)">${escapeHtml(w.en)} · MR ${w.mr}</small></strong><span class="tag-pill tag-pill--terracotta">${escapeHtml(w.slot)}</span></div>
        <div class="starter-item-desc"><strong>获取：</strong>${escapeHtml(w.source)}<br>${escapeHtml(w.reason)}</div>
      </button>`;
      }).join("");
      return `
      <section class="paper-card starter-guide-card">
        <div class="section-rule" style="margin-bottom:8px;padding-bottom:8px">
          <div>
            <span class="section-kicker">NEW TENNO STAR CHART GUIDE</span>
            <h3 style="margin:2px 0 0">萌新开图总纲：主线优先 + 必开前置 + 高生存战甲与主输出武器</h3>
          </div>
          <span class="tag-pill tag-pill--olive">点击装备可看获取与依赖</span>
        </div>
        <p style="margin:0;font-size:13px;color:var(--ink-soft)">${escapeHtml(g.principle)}</p>
        <div class="starter-guide-grid">
          <div class="starter-col"><h4>必须提前开的前置节点与系统</h4>${earlyHtml}</div>
          <div class="starter-col"><h4>高生存开图战甲推荐</h4>${framesHtml}</div>
          <div class="starter-col"><h4>主输出开图武器推荐</h4>${weaponsHtml}</div>
        </div>
      </section>`;
    }
    function renderQuestCard(q) {
      const isDone = q.status === "done";
      const badge = isDone ? '<span class="tag-pill tag-pill--olive">已完成</span>' : q.status === "ready" ? '<span class="tag-pill tag-pill--amber">可进行</span>' : '<span class="tag-pill">未解锁</span>';
      const prereqs = (q.prereqs || []).map((pid) => {
        const done = quests.isDone(pid);
        return `<span class="tag-pill ${done ? "tag-pill--olive" : "tag-pill--terracotta"}">${done ? "✓" : "○"} ${escapeHtml(quests.byId.get(pid)?.name || pid)}</span>`;
      }).join("");
      const rewards = (q.rewards || []).slice(0, 3).map((r) => `<span class="tag-pill">${escapeHtml(r)}</span>`).join("");
      const wikiHref = safeUrl(q.wikiZh || q.wiki);
      const btnText = isDone ? "取消完成" : q.missingPrerequisites.length ? "连同前置完成" : "标记完成";
      return `
      <article class="paper-card quest-card is-${q.status}">
        <div class="quest-card__top">
          <div><h4>${escapeHtml(q.name)}</h4><div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(q.en || "")}${q.mr ? ` · 需 MR ${q.mr}` : ""}</div></div>
          ${badge}
        </div>
        <p style="margin:0;font-size:13px;color:var(--ink-soft);flex:1;">${escapeHtml(q.desc || "")}</p>
        ${prereqs ? `<div class="quest-prereqs"><span style="font-size:11.5px;color:var(--ink-muted);">前置：</span>${prereqs}</div>` : ""}
        ${rewards ? `<div class="quest-rewards">${rewards}</div>` : ""}
        <div class="pick-card__foot">
          ${wikiHref ? `<a href="${escapeHtml(wikiHref)}" target="_blank" rel="noopener noreferrer">攻略 Wiki ↗</a>` : "<span>资料库任务</span>"}
          <button type="button" class="btn btn-sm ${isDone ? "" : "btn-amber"}" data-quest-toggle="${escapeHtml(q.id)}" data-quest-done="${isDone ? "1" : "0"}">${btnText}</button>
        </div>
      </article>`;
    }
    function renderQuestList() {
      const listEl = rootEl.querySelector("#quest-list");
      if (!listEl)
        return;
      const stats = quests.getStats();
      const statsEl = rootEl.querySelector("#quest-stats-slot");
      if (statsEl) {
        statsEl.innerHTML = `<span class="tag-pill tag-pill--olive">已完成 ${stats.done}/${stats.total}</span>` + `<span class="tag-pill tag-pill--amber">可进行 ${stats.ready}</span><span class="tag-pill">未解锁 ${stats.blocked}</span>`;
      }
      const next = quests.nextMainQuest();
      const isVeteran = Boolean(profile?.isVeteran?.());
      const hideGuides = isVeteran || !next;
      const nextEl = rootEl.querySelector("#quest-next-slot");
      if (nextEl) {
        if (hideGuides) {
          nextEl.innerHTML = `
          <div class="quest-veteran-strip">
            <span>当前为老仓鼠模式（或主线已推进至最新），已自动隐藏开图引导。</span>
            <button type="button" class="btn btn-sm" data-toggle-starter-ref>${showStarterRef ? "隐藏开图参考" : "显示开图参考"}</button>
          </div>`;
        } else {
          const wikiHref = safeUrl(next?.wikiZh || next?.wiki);
          nextEl.innerHTML = `
          <div class="next-quest-box">
            <div>
              <span class="tag-pill tag-pill--terracotta">下一推荐主线</span>
              <h3 style="margin:6px 0 4px;font-family:var(--font-serif);font-size:19px;">${escapeHtml(next.name)} <small style="font-weight:400;color:var(--ink-muted);">${escapeHtml(next.en || "")}</small></h3>
              <p style="margin:0;font-size:13px;color:var(--ink-soft);">${escapeHtml(next.desc || "")}</p>
            </div>
            <div class="pill-group">
              <button type="button" class="btn btn-primary" data-quest-toggle="${escapeHtml(next.id)}" data-quest-done="0">完成此主线</button>
              <button type="button" class="btn" data-complete-all-main>主线已全部做完</button>
              ${wikiHref ? `<a class="btn" href="${escapeHtml(wikiHref)}" target="_blank" rel="noopener noreferrer">中文 Wiki ↗</a>` : ""}
            </div>
          </div>`;
        }
      }
      const starterEl = rootEl.querySelector("#quest-starter-slot");
      if (starterEl) {
        starterEl.innerHTML = !hideGuides || showStarterRef ? renderStarterGuidePanel() : "";
      }
      const rows = quests.list(qState);
      listEl.innerHTML = rows.length ? `<div class="quest-grid">${rows.map(renderQuestCard).join("")}</div>` : '<div class="empty-note">当前筛选条件下没有匹配的任务。</div>';
    }
    const onQuestSearch = debounce((v) => {
      qState.search = v;
      renderQuestList();
    }, 160);
    function renderQuests() {
      const arcs = [{ k: "all", n: "全部章节" }, ...quests.questArcs];
      rootEl.innerHTML = `
      <section data-view="quests">
        <div class="section-rule">
          <div><span class="section-kicker">QUEST CODEX &amp; STAR CHART ROADMAP</span><h2>任务线与开图进度 · ${quests.quests.length} 项系列任务</h2></div>
          <div class="pill-group" id="quest-stats-slot"></div>
        </div>
        <div id="quest-next-slot"></div>
        <div id="quest-starter-slot"></div>
        <div class="filter-strip">
          <input type="search" class="search-input" id="quest-search" value="${escapeHtml(qState.search)}" placeholder="搜索任务名或剧情关键词…">
          <div class="pill-group">${QUEST_STATUSES.map(([id, l]) => `<button type="button" class="filter-pill${qState.status === id ? " is-active" : ""}" data-quest-status="${id}">${escapeHtml(l)}</button>`).join("")}</div>
        </div>
        <div class="pill-group" style="margin-bottom:14px;">${arcs.map((a) => `<button type="button" class="filter-pill${qState.arc === a.k ? " is-active" : ""}" data-quest-arc="${escapeHtml(a.k)}">${escapeHtml(a.n)}</button>`).join("")}</div>
        <div id="quest-list"></div>
      </section>`;
      renderQuestList();
      bindEvents();
    }
    function renderWeekly() {
      const snap = weekly.getSnapshot();
      const pct = snap.total ? Math.round(snap.completed / snap.total * 100) : 0;
      const categories = Array.isArray(snap.categories) ? snap.categories : [];
      const filterPillsHtml = [
        `<button type="button" class="filter-pill${wState.wkCat === "all" ? " is-active" : ""}" data-wk-cat="all">全部 (${snap.total})</button>`,
        ...categories.map((cat) => {
          const count = snap.tasks.filter((t) => t.category === cat.id).length;
          return `<button type="button" class="filter-pill${wState.wkCat === cat.id ? " is-active" : ""}" data-wk-cat="${escapeHtml(cat.id)}">${escapeHtml(cat.label)} (${count})</button>`;
        })
      ].join("");
      const visibleTasks = snap.tasks.filter((t) => (wState.wkCat === "all" || t.category === wState.wkCat) && (!wState.onlyPending || !t.done));
      const tasksHtml = visibleTasks.length ? visibleTasks.map((t) => renderFullWeeklyCard(t, {
        escapeHtml,
        isDetailOpen: openDetailIds.has(t.id)
      })).join("") : '<div class="empty-note">当前筛选条件下所有周常项目均已完成。</div>';
      const buildsHtml = news.getPopularBuilds().map((b) => {
        const imgFile = `${b.frame.replace(/\s+/g, "")}.png`;
        return `
        <article class="paper-card build-card">
          <div class="pick-card__head">
            <img class="pick-card__thumb" src="${escapeHtml(assets.resolveItemIcon({ img: imgFile }))}" alt="${escapeHtml(b.frame)}" data-wk-fb="${escapeHtml(b.frame)}" data-wk-img="${escapeHtml(imgFile)}">
            <div><span class="tag-pill tag-pill--amber">${escapeHtml(b.role)}</span><h4 style="margin:3px 0 0;font-family:var(--font-serif);font-size:16px;">${escapeHtml(b.frame)}</h4></div>
          </div>
          <p style="margin:0;font-size:12.5px;color:var(--ink-soft);">${escapeHtml(b.playstyle)}</p>
          <div class="quest-rewards">${(b.mods || []).map((m) => `<span class="tag-pill">${escapeHtml(m)}</span>`).join("")}</div>
          <div class="quest-rewards">${(b.arcanes || []).map((a) => `<span class="tag-pill tag-pill--olive">${escapeHtml(a)}</span>`).join("")}</div>
        </article>`;
      }).join("");
      const tipsHtml = news.getQuickTips(wState.tipCat).map((t) => `<article class="paper-card tip-card"><span class="tag-pill tag-pill--terracotta">${escapeHtml(t.category)}</span><h4>${escapeHtml(t.title)}</h4><p>${escapeHtml(t.detail)}</p></article>`).join("");
      rootEl.innerHTML = `
      <section data-view="weekly">
        <div class="section-rule">
          <div>
            <span class="section-kicker">WEEKLY RITUALS &amp; POPULAR BUILDS</span>
            <h2>${escapeHtml(snap.edition || "本周必做速查")} · 做什么与获得什么</h2>
          </div>
          <span class="tag-pill tag-pill--amber">周期 ${escapeHtml(snap.weekKey)} · 每周一 UTC 0:00 重置</span>
        </div>

        <section class="paper-card wk-board">
          <div class="wk-board__head">
            <div class="wk-board__title">
              <h3>本周必做清单（${snap.completed}/${snap.total} · ${pct}%）</h3>
              <span class="wk-board__sub">逐项列出地点、消耗与可获得奖励；多阶段副本支持展开词条明细</span>
            </div>
            <div class="wk-board__actions">
              <button type="button" class="filter-pill${wState.onlyPending ? " is-active" : ""}" data-wk-pending>${wState.onlyPending ? "✓ 仅看未完成" : "仅看未完成"}</button>
              <button type="button" class="btn btn-sm" data-wk-archive>归档本周</button>
            </div>
          </div>
          <div class="cycle-progress wk-board__progress"><span style="width:${pct}%"></span></div>
          <div class="wk-filter-row">${filterPillsHtml}</div>
          <div class="wk-grid">${tasksHtml}</div>
        </section>

        <section class="wk-builds-section">
          <div class="section-rule" style="margin-bottom:12px;">
            <div><span class="section-kicker">POPULAR BUILDS</span><h3>热门战甲流派配卡</h3></div>
            <span style="font-size:12px;color:var(--ink-muted);">覆盖生存、辅助、清图与单体爆发</span>
          </div>
          <div class="builds-grid builds-grid--wide">${buildsHtml}</div>
        </section>

        <div class="section-rule">
          <h3>紫卡、遗物与交易速查贴士</h3>
          <div class="pill-group">${TIP_CATS.map((c) => `<button type="button" class="filter-pill${wState.tipCat === c ? " is-active" : ""}" data-tip-cat="${escapeHtml(c)}">${c === "all" ? "全部贴士" : escapeHtml(c)}</button>`).join("")}</div>
        </div>
        <div class="tips-grid">${tipsHtml}</div>
      </section>`;
      rootEl.querySelectorAll("img[data-wk-img]").forEach((img) => assets.attachFallback(img, { name: img.dataset.wkFb, img: img.dataset.wkImg }));
      bindEvents();
    }
    function bindEvents() {
      if (bound)
        return;
      bound = true;
      rootEl.addEventListener("input", (e) => {
        if (e.target.id === "quest-search")
          onQuestSearch(e.target.value);
      });
      rootEl.addEventListener("change", (e) => {
        const cb = e.target.closest("input[data-wk-toggle]");
        if (cb) {
          syncOpenDetails();
          weekly.toggle(cb.dataset.wkToggle);
          renderWeekly();
        }
      });
      rootEl.addEventListener("click", (e) => {
        const openBtn = e.target.closest("[data-open-item]");
        if (openBtn?.dataset.openItem) {
          onOpenItem?.(openBtn.dataset.openItem);
          return;
        }
        const arc = e.target.closest("[data-quest-arc]");
        if (arc) {
          qState.arc = arc.dataset.questArc;
          renderQuests();
          return;
        }
        const st = e.target.closest("[data-quest-status]");
        if (st) {
          qState.status = st.dataset.questStatus;
          renderQuests();
          return;
        }
        if (e.target.closest("[data-toggle-starter-ref]")) {
          showStarterRef = !showStarterRef;
          renderQuestList();
          return;
        }
        if (e.target.closest("[data-complete-all-main]")) {
          quests.completeAllMainQuests();
          showStarterRef = false;
          renderQuestList();
          return;
        }
        const qBtn = e.target.closest("[data-quest-toggle]");
        if (qBtn) {
          if (qBtn.dataset.questDone === "1")
            quests.uncomplete(qBtn.dataset.questToggle);
          else
            quests.complete(qBtn.dataset.questToggle, { withPrerequisites: true });
          renderQuestList();
          return;
        }
        const wkCatBtn = e.target.closest("[data-wk-cat]");
        if (wkCatBtn) {
          syncOpenDetails();
          wState.wkCat = wkCatBtn.dataset.wkCat || "all";
          renderWeekly();
          return;
        }
        if (e.target.closest("[data-wk-pending]")) {
          syncOpenDetails();
          wState.onlyPending = !wState.onlyPending;
          renderWeekly();
          return;
        }
        if (e.target.closest("[data-wk-archive]")) {
          syncOpenDetails();
          weekly.archiveCurrent();
          renderWeekly();
          return;
        }
        const tip = e.target.closest("[data-tip-cat]");
        if (tip) {
          syncOpenDetails();
          wState.tipCat = tip.dataset.tipCat;
          renderWeekly();
        }
      });
    }
    return { renderQuests, renderWeekly };
  }

  // src/views/detailDrawerView.js
  var STATE_OPTIONS = [
    { val: 0, label: "未做" },
    { val: 1, label: "已造" },
    { val: 2, label: "已精通" }
  ];
  var STATE_CLASS = ["tag-pill", "tag-pill tag-pill--amber", "tag-pill tag-pill--olive"];
  function createDetailDrawerView({ rootEl, mastery, assets, utils, onMasteryChange }) {
    const { escapeHtml, safeUrl, formatNumber } = utils;
    let currentId = null;
    function close() {
      currentId = null;
      rootEl.classList.remove("is-open");
      rootEl.setAttribute("aria-hidden", "true");
    }
    function render() {
      const item = currentId ? mastery.byId.get(currentId) : null;
      if (!item)
        return;
      const state = mastery.getState(item.id);
      const depTree = mastery.getDependencyTree(item.id);
      const deps = depTree?.children || [];
      const usedFor = mastery.getUsedFor(item.id);
      const wikiEn = safeUrl(item.wiki);
      const wikiZh = safeUrl(item.wikiZh);
      const stateBtns = STATE_OPTIONS.map((opt) => `
      <button type="button" class="btn btn-sm ${state === opt.val ? "btn-primary" : ""}" data-drawer-state="${opt.val}">
        ${escapeHtml(opt.label)}
      </button>
    `).join("");
      const depsHtml = deps.length ? `<div class="dep-list">${deps.map((d) => `
          <button type="button" class="dep-row" data-drawer-jump="${escapeHtml(d.item?.id || "")}">
            <span><strong>${escapeHtml(d.item?.name || "未知装备")}</strong> × ${formatNumber(d.count || 1)}</span>
            <span class="${STATE_CLASS[d.state] || "tag-pill"}">${STATE_OPTIONS[d.state]?.label || "未做"}</span>
          </button>
        `).join("")}</div>` : '<p style="margin:0;font-size:12.5px;color:var(--ink-muted);">无前置武器依赖，可直接制作。</p>';
      const usedHtml = usedFor.length ? `<div class="dep-list">${usedFor.map((u) => `
          <button type="button" class="dep-row" data-drawer-jump="${escapeHtml(u.item.id)}">
            <span><strong>${escapeHtml(u.item.name)}</strong>（需 × ${formatNumber(u.count)}）</span>
            <span class="${STATE_CLASS[u.state] || "tag-pill"}">${STATE_OPTIONS[u.state]?.label || "未做"}</span>
          </button>
        `).join("")}</div>` : '<p style="margin:0;font-size:12.5px;color:var(--ink-muted);">未作为其他装备的制作材料。</p>';
      const costChips = [
        item.market ? `商城 ${formatNumber(item.market)} 白金` : "",
        item.bp ? `蓝图 ${formatNumber(item.bp)} 现金` : "",
        item.build ? `铸造 ${formatNumber(item.build)} 现金` : "",
        item.tradable ? "可交易" : ""
      ].filter(Boolean).map((c) => `<span class="tag-pill">${escapeHtml(c)}</span>`).join("");
      const sources = (item.src || []).map((s) => `<span class="tag-pill tag-pill--amber">${escapeHtml(s)}</span>`).join("");
      rootEl.innerHTML = `
      <div class="drawer-backdrop" data-drawer-close></div>
      <aside class="drawer-panel" role="dialog" aria-modal="true" aria-label="装备详情档案">
        <div class="drawer-head">
          <img class="drawer-art" id="drawer-art-img" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="${escapeHtml(item.name)}">
          <div style="flex:1;min-width:0;">
            <span class="section-kicker">${escapeHtml(item.type || item.group)}</span>
            <h3 style="margin:0;font-family:var(--font-serif);font-size:20px;line-height:1.25;">${escapeHtml(item.name)}</h3>
            <div style="font-size:12px;color:var(--ink-muted);margin:2px 0 8px;">${escapeHtml(item.en || "")}</div>
            <div class="pill-group">
              <span class="tag-pill">MR ${formatNumber(item.mr || 0)}</span>
              <span class="tag-pill tag-pill--amber">${formatNumber(item.points || 0)} 经验</span>
            </div>
          </div>
          <button type="button" class="btn btn-sm" data-drawer-close aria-label="关闭详情抽屉">✕</button>
        </div>

        <div class="drawer-body">
          <div class="drawer-section">
            <h4>精通状态管理</h4>
            <div class="pill-group">${stateBtns}</div>
          </div>

          ${item.desc ? `
            <div class="drawer-section">
              <h4>军械库档案</h4>
              <p style="margin:0;font-size:13px;color:var(--ink-soft);">${escapeHtml(item.desc)}</p>
            </div>
          ` : ""}

          <div class="drawer-section">
            <h4>获取方式与铸造费用</h4>
            ${sources ? `<div class="quest-rewards" style="margin-bottom:8px;">${sources}</div>` : ""}
            <p style="margin:0 0 8px;font-size:12.5px;color:var(--ink-soft);">${escapeHtml(item.acq || "请参考游戏内资料库或下方 Wiki 链接查看掉落表。")}</p>
            ${costChips ? `<div class="quest-rewards">${costChips}</div>` : ""}
          </div>

          <div class="drawer-section">
            <h4>制作依赖（需先铸造）</h4>
            ${depsHtml}
          </div>

          <div class="drawer-section">
            <h4>用于制作（切勿误卖）</h4>
            ${usedHtml}
          </div>

          <div class="drawer-section">
            <h4>外部百科链接</h4>
            <div class="pill-group">
              ${wikiZh ? `<a class="btn btn-sm btn-amber" href="${escapeHtml(wikiZh)}" target="_blank" rel="noopener noreferrer">灰机中文 Wiki ↗</a>` : ""}
              ${wikiEn ? `<a class="btn btn-sm" href="${escapeHtml(wikiEn)}" target="_blank" rel="noopener noreferrer">Official English Wiki ↗</a>` : ""}
              ${!wikiZh && !wikiEn ? '<span style="font-size:12px;color:var(--ink-muted);">暂无外链</span>' : ""}
            </div>
          </div>
        </div>
      </aside>
    `;
      const img = rootEl.querySelector("#drawer-art-img");
      if (img)
        assets.attachFallback(img, item);
    }
    function open(itemId) {
      if (!mastery.byId.has(itemId))
        return;
      currentId = itemId;
      render();
      rootEl.classList.add("is-open");
      rootEl.setAttribute("aria-hidden", "false");
    }
    rootEl.addEventListener("click", (event) => {
      if (event.target.closest("[data-drawer-close]")) {
        close();
        return;
      }
      const stateBtn = event.target.closest("[data-drawer-state]");
      if (stateBtn && currentId) {
        mastery.setState(currentId, Number(stateBtn.dataset.drawerState));
        onMasteryChange?.();
        render();
        return;
      }
      const jumpBtn = event.target.closest("[data-drawer-jump]");
      if (jumpBtn?.dataset.drawerJump) {
        open(jumpBtn.dataset.drawerJump);
      }
    });
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && currentId)
        close();
    });
    return { open, close };
  }

  // src/views/articleReaderView.js
  var SRC_LABEL = {
    "official-zh": "官方中文原文",
    "solrelay-zh": "站内中文译文",
    "auto-zh": "自动中文译文",
    "editorial-guide": "编辑精选攻略"
  };
  function formatInline(raw, escapeHtml, safeUrl) {
    let text = escapeHtml(raw);
    text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, rawHref) => {
      const clean = safeUrl(rawHref);
      return clean ? `<a href="${escapeHtml(clean)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>` : label;
    });
    return text;
  }
  function renderSafeMarkdown(md, { escapeHtml, safeUrl, skipFirstH2 = false } = {}) {
    const lines = String(md || "").replace(/\r\n/g, `
`).split(`
`);
    const out = [];
    let inUl = false;
    let inOl = false;
    let skippedH2 = false;
    const closeLists = () => {
      if (inUl) {
        out.push("</ul>");
        inUl = false;
      }
      if (inOl) {
        out.push("</ol>");
        inOl = false;
      }
    };
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        closeLists();
        continue;
      }
      if (/^---+$/.test(line)) {
        closeLists();
        out.push("<hr>");
        continue;
      }
      if (line.startsWith("#### ")) {
        closeLists();
        out.push(`<h5>${formatInline(line.slice(5), escapeHtml, safeUrl)}</h5>`);
        continue;
      }
      if (line.startsWith("### ")) {
        closeLists();
        out.push(`<h4>${formatInline(line.slice(4), escapeHtml, safeUrl)}</h4>`);
        continue;
      }
      if (line.startsWith("## ")) {
        closeLists();
        if (skipFirstH2 && !skippedH2) {
          skippedH2 = true;
          continue;
        }
        out.push(`<h3>${formatInline(line.slice(3), escapeHtml, safeUrl)}</h3>`);
        continue;
      }
      if (line.startsWith("> ")) {
        closeLists();
        out.push(`<blockquote>${formatInline(line.slice(2), escapeHtml, safeUrl)}</blockquote>`);
        continue;
      }
      if (/^[-*]\s+/.test(line)) {
        if (inOl) {
          out.push("</ol>");
          inOl = false;
        }
        if (!inUl) {
          out.push("<ul>");
          inUl = true;
        }
        out.push(`<li>${formatInline(line.replace(/^[-*]\s+/, ""), escapeHtml, safeUrl)}</li>`);
        continue;
      }
      if (/^\d+\.\s+/.test(line)) {
        if (inUl) {
          out.push("</ul>");
          inUl = false;
        }
        if (!inOl) {
          out.push("<ol>");
          inOl = true;
        }
        out.push(`<li>${formatInline(line.replace(/^\d+\.\s+/, ""), escapeHtml, safeUrl)}</li>`);
        continue;
      }
      closeLists();
      out.push(`<p>${formatInline(line, escapeHtml, safeUrl)}</p>`);
    }
    closeLists();
    return out.join(`
`);
  }
  function createArticleReaderView({ rootEl, utils }) {
    const { escapeHtml, safeUrl } = utils;
    let currentList = [];
    let currentIndex = -1;
    function close() {
      currentIndex = -1;
      rootEl.classList.remove("is-open");
      rootEl.setAttribute("aria-hidden", "true");
    }
    function renderCurrent() {
      const item = currentList[currentIndex];
      if (!item) {
        close();
        return;
      }
      const officialHref = safeUrl(item.url);
      const githubHref = safeUrl(item.githubArticleUrl);
      const srcLabel = SRC_LABEL[item.translationSource] || "中文译文";
      const bodyHtml = item.contentMd ? renderSafeMarkdown(item.contentMd, { escapeHtml, safeUrl, skipFirstH2: true }) : `<p>${escapeHtml(item.summary || "暂无正文内容，请点击下方按钮查看官方原文。")}</p>`;
      const hasPrev = currentIndex > 0;
      const hasNext = currentIndex < currentList.length - 1;
      const hasExternalLinks = Boolean(githubHref || officialHref);
      const metaStamp = [item.date, item.readTime].filter(Boolean).join(" · ");
      rootEl.innerHTML = `
      <div class="reader-backdrop" data-reader-close></div>
      <article class="reader-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(item.title)}">
        <header class="reader-head">
          <div class="reader-head__main">
            <div class="reader-badges">
              <span class="tag-pill tag-pill--amber">${escapeHtml(item.tag || "官方公告")}</span>
              <span class="tag-pill tag-pill--olive">${escapeHtml(srcLabel)}</span>
              ${item.audienceLabel ? `<span class="tag-pill">${escapeHtml(item.audienceLabel)}</span>` : ""}
              ${metaStamp ? `<span class="reader-date">${escapeHtml(metaStamp)}</span>` : ""}
            </div>
            <h2 class="reader-title">${escapeHtml(item.title)}</h2>
            ${item.enTitle && item.enTitle !== item.title ? `<p class="reader-en">${escapeHtml(item.enTitle)}</p>` : ""}
          </div>
          <button type="button" class="btn btn-sm" data-reader-close aria-label="关闭文章阅读器">✕</button>
        </header>
        <div class="reader-body">
          ${bodyHtml}
        </div>
        <footer class="reader-foot">
          <div class="pill-group">
            <button type="button" class="btn btn-sm" data-reader-step="-1" ${hasPrev ? "" : "disabled"}>← 上一篇</button>
            <button type="button" class="btn btn-sm" data-reader-step="1" ${hasNext ? "" : "disabled"}>下一篇 →</button>
          </div>
          ${hasExternalLinks ? `
            <div class="pill-group">
              ${githubHref ? `<a class="btn btn-sm" href="${escapeHtml(githubHref)}" target="_blank" rel="noopener noreferrer">GitHub 原档 (.md) ↗</a>` : ""}
              ${officialHref ? `<a class="btn btn-sm btn-amber" href="${escapeHtml(officialHref)}" target="_blank" rel="noopener noreferrer">官方原文 ↗</a>` : ""}
            </div>
          ` : `<span class="reader-date">第 ${currentIndex + 1} / ${currentList.length} 篇</span>`}
        </footer>
      </article>
    `;
      rootEl.classList.add("is-open");
      rootEl.setAttribute("aria-hidden", "false");
      const bodyEl = rootEl.querySelector(".reader-body");
      if (bodyEl)
        bodyEl.scrollTop = 0;
    }
    function open(articleId, newsList = []) {
      if (Array.isArray(newsList) && newsList.length) {
        currentList = newsList;
      }
      const idx = currentList.findIndex((it) => it?.id === articleId);
      if (idx < 0)
        return false;
      currentIndex = idx;
      renderCurrent();
      return true;
    }
    rootEl.addEventListener("click", (event) => {
      if (event.target.closest("[data-reader-close]")) {
        close();
        return;
      }
      const stepBtn = event.target.closest("[data-reader-step]");
      if (stepBtn && !stepBtn.disabled) {
        const next = currentIndex + Number(stepBtn.dataset.readerStep || 0);
        if (next >= 0 && next < currentList.length) {
          currentIndex = next;
          renderCurrent();
        }
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && currentIndex >= 0)
        close();
    });
    return { open, close };
  }

  // src/main.js
  var VALID_CHANNELS = new Set(["frontpage", "bounties", "arsenal", "market", "quests", "weekly"]);
  function readHashChannel() {
    const raw = String(window.location.hash || "").replace(/^#/, "").split("?")[0];
    return VALID_CHANNELS.has(raw) ? raw : "frontpage";
  }
  async function bootstrap() {
    const tickerEl = document.getElementById("breaking-ticker");
    const mastheadEl = document.getElementById("masthead");
    const viewRoot = document.getElementById("view-root");
    const drawerEl = document.getElementById("detail-drawer");
    const readerEl = document.getElementById("article-reader");
    let container;
    try {
      container = await createAppContainer({ basePath: "./" });
    } catch (error) {
      const msg = error?.message || "初始化失败";
      const box = document.createElement("div");
      box.className = "empty-note";
      box.textContent = `无法加载暖阳中继站核心数据：${String(msg)}`;
      viewRoot.replaceChildren(box);
      return;
    }
    let activeChannel = readHashChannel();
    let lastSnapshot = container.initialSnapshot;
    const drawerView = createDetailDrawerView({
      rootEl: drawerEl,
      mastery: container.mastery,
      assets: container.assets,
      utils: container.utils,
      onMasteryChange: () => {
        headerView.updateMrCapsule();
        if (activeChannel === "arsenal")
          arsenalView.render();
      }
    });
    const readerView = createArticleReaderView({
      rootEl: readerEl,
      utils: container.utils
    });
    const openArticle = (articleId) => {
      const list = lastSnapshot?.worldState?.news || [];
      readerView.open(articleId, list);
    };
    const openGuide = (guideId) => readerView.open(guideId, container.news.getEditorialGuides());
    const headerView = createHeaderTickerView({
      tickerEl,
      mastheadEl,
      worldState: container.worldState,
      mastery: container.mastery,
      market: container.market,
      profile: container.profile,
      assets: container.assets,
      utils: container.utils,
      onNavigate: (channel, opts) => navigate(channel, opts),
      onRefresh: () => handleRefresh(),
      onOpenArticle: openArticle,
      onProfileChange: () => renderActiveChannel()
    });
    const frontpageView = createFrontpageView({
      rootEl: viewRoot,
      worldState: container.worldState,
      mastery: container.mastery,
      weekly: container.weekly,
      news: container.news,
      profile: container.profile,
      assets: container.assets,
      utils: container.utils,
      onNavigate: (channel, opts) => navigate(channel, opts),
      onOpenItem: (itemId) => drawerView.open(itemId),
      onOpenArticle: openArticle,
      onOpenGuide: openGuide
    });
    const arsenalView = createArsenalView({
      rootEl: viewRoot,
      mastery: container.mastery,
      weaponGraph: container.weaponGraph,
      assets: container.assets,
      utils: container.utils,
      onMasteryChange: () => headerView.updateMrCapsule(),
      onOpenItem: (itemId) => drawerView.open(itemId)
    });
    const marketView = createMarketView({
      rootEl: viewRoot,
      market: container.market,
      assets: container.assets,
      utils: container.utils,
      onRefresh: () => handleRefresh()
    });
    const questWeeklyView = createQuestWeeklyView({
      rootEl: viewRoot,
      mastery: container.mastery,
      quests: container.quests,
      weekly: container.weekly,
      news: container.news,
      profile: container.profile,
      assets: container.assets,
      utils: container.utils,
      onOpenItem: (itemId) => drawerView.open(itemId)
    });
    const bountyBoard = createBountyBoardComponent({
      bounties: container.bounties,
      assets: container.assets,
      utils: container.utils
    });
    function renderActiveChannel() {
      headerView.setActiveChannel(activeChannel);
      if (activeChannel === "frontpage") {
        frontpageView.render(lastSnapshot?.worldState);
      } else if (activeChannel === "bounties") {
        bountyBoard.render(viewRoot, { onRefresh: () => handleRefresh() });
      } else if (activeChannel === "arsenal") {
        arsenalView.render();
      } else if (activeChannel === "market") {
        marketView.render();
      } else if (activeChannel === "quests") {
        questWeeklyView.renderQuests();
      } else if (activeChannel === "weekly") {
        questWeeklyView.renderWeekly();
      }
    }
    function navigate(channel, opts = {}) {
      if (!VALID_CHANNELS.has(channel))
        return;
      drawerView.close();
      activeChannel = channel;
      if (channel === "market" && opts.subtab)
        marketView.setSubtab(opts.subtab);
      if (channel === "arsenal" && opts.subtab)
        arsenalView.setSubtab(opts.subtab);
      if (window.location.hash !== `#${channel}`) {
        history.replaceState(null, "", `#${channel}`);
      }
      renderActiveChannel();
      if (opts.scrollTop !== false)
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
    async function handleRefresh() {
      headerView.setRefreshing(true);
      try {
        lastSnapshot = await container.refreshAll({ force: true });
        headerView.render(lastSnapshot);
        renderActiveChannel();
      } finally {
        headerView.setRefreshing(false);
      }
    }
    window.addEventListener("solrelay:data-updated", (e) => {
      if (e?.detail) {
        lastSnapshot = e.detail;
        headerView.render(lastSnapshot);
        renderActiveChannel();
      }
    });
    window.addEventListener("hashchange", () => {
      const next = readHashChannel();
      if (next !== activeChannel) {
        drawerView.close();
        activeChannel = next;
        renderActiveChannel();
      }
    });
    headerView.render(lastSnapshot);
    renderActiveChannel();
    setInterval(() => {
      const cycles = container.worldState.computeCycles();
      const baro = container.market.getBaroSnapshot();
      headerView.tick(cycles, baro);
      if (activeChannel === "frontpage")
        frontpageView.tick(cycles);
      if (activeChannel === "bounties")
        bountyBoard.tick(viewRoot);
    }, 1000);
  }
  bootstrap();
})();
