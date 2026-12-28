const STORAGE_KEY = 'masteryProgress';
const VALID_STATES = new Set([0, 1, 2]);
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function compareEnAscii(left, right) {
  const a = String(left.en || left.name || '').toLowerCase();
  const b = String(right.en || right.name || '').toLowerCase();
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function compareValues(left, right, key) {
  if (key === 'name') return String(left.name || '').localeCompare(String(right.name || ''), 'zh-CN');
  return Number(left[key] || 0) - Number(right[key] || 0);
}

export class MasteryService {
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
    if (this.states) this._prune();
  }

  _load() {
    const stored = this.storage?.get?.(STORAGE_KEY, {}) || {};
    const source = stored.states && typeof stored.states === 'object' ? stored.states : stored;
    const states = {};
    for (const [id, value] of Object.entries(source)) {
      if (this.byId.has(id) && VALID_STATES.has(Number(value))) states[id] = Number(value);
    }
    return states;
  }

  _prune() {
    for (const id of Object.keys(this.states)) {
      if (!this.byId.has(id)) delete this.states[id];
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
    if (!this.byId.has(id) || !VALID_STATES.has(value)) return false;
    if (value === 0) delete this.states[id];
    else this.states[id] = value;
    this._save();
    return true;
  }

  cycleState(id) {
    if (!this.byId.has(id)) return -1;
    const next = (this.getState(id) + 1) % 3;
    this.setState(id, next);
    return next;
  }

  getStats() {
    const stats = { total: this.items.length, untouched: 0, built: 0, mastered: 0, masteryPoints: 0 };
    for (const item of this.items) {
      const state = this.getState(item.id);
      if (state === 0) stats.untouched += 1;
      if (state >= 1) stats.built += 1;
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
      stats.mrLabel = lr > 0 ? `LR ${lr}` : 'MR 30';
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
      const key = item.group || 'other';
      stats[key] ||= { key, name: key, total: 0, built: 0, mastered: 0, points: 0 };
      const state = this.getState(item.id);
      stats[key].total += 1;
      if (state >= 1) stats[key].built += 1;
      if (state === 2) {
        stats[key].mastered += 1;
        stats[key].points += Number(item.points || 0);
      }
    }
    return stats;
  }

  getMissingDependencies(id) {
    const item = this.byId.get(id);
    if (!item) return [];
    return (item.deps || [])
      .filter(([dependencyId]) => this.getState(dependencyId) < 1)
      .map(([dependencyId, count]) => ({ id: dependencyId, count, item: this.byId.get(dependencyId) || null }));
  }

  query({ group = 'all', status = 'all', search = '', sort = 'ingame', order = 'asc' } = {}) {
    const needle = String(search || '').trim().toLowerCase();
    const rows = this.items.filter((item) => {
      const state = this.getState(item.id);
      if (group !== 'all' && item.group !== group) return false;
      if (status === 'untouched' && state !== 0) return false;
      if (status === 'built' && state !== 1) return false;
      if (status === 'mastered' && state !== 2) return false;
      if (status === 'notMastered' && state === 2) return false;
      if (status === 'needsDependency' && !this.getMissingDependencies(item.id).length) return false;
      if (status === 'craftable' && this.getMissingDependencies(item.id).length) return false;
      if (!needle) return true;
      return [item.name, item.en, item.type, item.sub, item.owner]
        .some((field) => String(field || '').toLowerCase().includes(needle));
    });
    const direction = order === 'desc' ? -1 : 1;
    return rows.sort((left, right) => {
      if (sort === 'ingame') {
        if (group === 'all') {
          const leftGroup = this.groupOrder?.get(left.group) ?? 999;
          const rightGroup = this.groupOrder?.get(right.group) ?? 999;
          if (leftGroup !== rightGroup) return (leftGroup - rightGroup) * direction;
        }
        return compareEnAscii(left, right) * direction
          || String(left.name || '').localeCompare(String(right.name || ''), 'zh-CN');
      }
      let result;
      if (sort === 'state') result = this.getState(left.id) - this.getState(right.id);
      else if (sort === 'dependencies') result = (left.deps?.length || 0) - (right.deps?.length || 0);
      else result = compareValues(left, right, sort);
      return result * direction || String(left.name).localeCompare(String(right.name), 'zh-CN');
    });
  }

  getDependencyTree(id, ancestors = new Set()) {
    const item = this.byId.get(id);
    if (!item) return null;
    if (ancestors.has(id)) return { item, count: 1, state: this.getState(id), children: [], cyclic: true };
    const nextAncestors = new Set(ancestors).add(id);
    const children = (item.deps || []).map(([dependencyId, count]) => ({
      ...this.getDependencyTree(dependencyId, nextAncestors),
      count,
      state: this.getState(dependencyId),
    }));
    return { item, count: 1, state: this.getState(id), children };
  }

  getUsedFor(id) {
    return this.items
      .filter((item) => (item.deps || []).some(([dependencyId]) => dependencyId === id))
      .map((item) => ({
        item,
        count: item.deps.find(([dependencyId]) => dependencyId === id)?.[1] || 1,
        state: this.getState(item.id),
      }));
  }

  exportJSON() {
    return JSON.stringify({ version: 1, states: this.states }, null, 2);
  }

  importJSON(input) {
    try {
      if (typeof input === 'string' && input.length > 1024 * 1024) {
        throw new Error('导入文件超过 1MB 限制');
      }
      const parsed = typeof input === 'string' ? JSON.parse(input) : input;
      const source = parsed?.states && typeof parsed.states === 'object' ? parsed.states : parsed;
      if (!source || Array.isArray(source) || typeof source !== 'object') throw new Error('进度格式无效');
      const next = {};
      let skipped = 0;
      for (const [id, rawState] of Object.entries(source)) {
        const validInt = typeof rawState === 'number' && Number.isInteger(rawState) && VALID_STATES.has(rawState);
        if (BLOCKED_KEYS.has(id) || !this.byId.has(id) || !validInt) {
          skipped += 1;
          continue;
        }
        if (rawState > 0) next[id] = rawState;
      }
      this.states = next;
      this._save();
      return { ok: true, imported: Object.keys(next).length, skipped, error: '' };
    } catch (error) {
      return { ok: false, imported: 0, skipped: 0, error: error.message || '导入失败' };
    }
  }
}
