const STORAGE_KEY = 'weekly.state';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const FALLBACK_CATEGORIES = [
  { id: 'shop', label: '每周必换商店' },
  { id: 'activity', label: '高难周常与副本' },
  { id: 'limited', label: '限时活动与轮换' },
];

const FALLBACK_TASKS = [
  {
    id: 'teshin-steel-path',
    category: 'shop',
    title: 'Teshin · 钢铁之路荣誉',
    where: '中继站 · Teshin',
    todo: '消耗钢铁精华兑换本周轮换奖励',
    rewards: ['每周轮换荣誉奖励'],
  },
  {
    id: 'iron-wake-palladino',
    category: 'shop',
    title: '地球 · 钢铁守望（Palladino）',
    where: '地球 · 钢铁守望',
    todo: '消耗裂罅碎块兑换本周限购物品',
    rewards: ['未开裂罅 MOD ×2', '35,000 赤毒', '裂罅破解器', '现金'],
  },
  {
    id: 'archon-hunt',
    category: 'activity',
    title: '执刑官猎杀',
    where: '星图 · 三阶段连战',
    todo: '完成本周三阶段执刑官猎杀任务',
    rewards: ['执刑官源力石'],
  },
  {
    id: 'deep-archimedea',
    category: 'activity',
    title: '深层科研',
    where: '火卫二 · 解剖圣所（消耗 2 次衰退室脉冲）',
    todo: '连续完成本周三阶段深层科研任务',
    rewards: ['执刑官源力石', '高阶近战赋能', '衰退室奖池'],
  },
  {
    id: 'duviri-circuit',
    category: 'activity',
    title: '双衍王境 · 无尽回廊',
    where: '双衍王境（普通 / 钢铁之路）',
    todo: '推进本周普通战甲轨道与钢铁灵化轨道',
    rewards: ['战甲蓝图', '灵化之源'],
  },
  {
    id: 'nightwave-weekly',
    category: 'activity',
    title: '午夜电波 · 本周行动',
    where: '轨道飞行器 · 午夜电波',
    todo: '完成本周主要周常行动累积声望',
    rewards: ['泥炭萃取物', '奥罗金催化剂', '奥罗金反应堆'],
  },
];

function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const details = Array.isArray(raw.details)
    ? raw.details
      .filter((g) => g && typeof g === 'object' && g.label && Array.isArray(g.items))
      .map((g) => ({ label: String(g.label), items: g.items.map((x) => String(x)) }))
    : null;
  return {
    id: String(raw.id),
    category: String(raw.category || 'activity'),
    title: String(raw.title || raw.id),
    where: String(raw.where || ''),
    todo: String(raw.todo || raw.description || ''),
    rewards: Array.isArray(raw.rewards) ? raw.rewards.map((r) => String(r)) : [],
    note: raw.note ? String(raw.note) : '',
    details: details && details.length ? details : null,
  };
}

function normalizeBrief(brief) {
  const validTasks = Array.isArray(brief?.tasks)
    ? brief.tasks.map(normalizeTask).filter(Boolean)
    : [];
  const tasks = validTasks.length ? validTasks : FALLBACK_TASKS.map(normalizeTask);
  const validCats = Array.isArray(brief?.categories)
    ? brief.categories
      .filter((c) => c && typeof c === 'object' && c.id && c.label)
      .map((c) => ({ id: String(c.id), label: String(c.label) }))
    : [];
  return {
    weekKey: String(brief?.weekKey || ''),
    edition: String(brief?.edition || '国际服每周必做速查'),
    updatedAt: String(brief?.updatedAt || ''),
    categories: validCats.length ? validCats : FALLBACK_CATEGORIES.map((c) => ({ ...c })),
    tasks,
  };
}

function weekInfo(now) {
  const date = new Date(Number(now));
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  const resetMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday);
  const key = new Date(resetMs).toISOString().slice(0, 10);
  return { key, resetAt: new Date(resetMs).toISOString(), nextResetAt: new Date(resetMs + WEEK_MS).toISOString() };
}

export class WeeklyService {
  constructor({ storage, clock = () => Date.now(), brief = null } = {}) {
    this.storage = storage;
    this.clock = clock;
    this.brief = normalizeBrief(brief);
  }

  setBrief(brief) {
    if (!brief || !Array.isArray(brief.tasks) || !brief.tasks.length) return false;
    this.brief = normalizeBrief(brief);
    return true;
  }

  getWeekKey(now = this.clock()) {
    return weekInfo(now).key;
  }

  _load() {
    const stored = this.storage?.get?.(STORAGE_KEY, {}) || {};
    return {
      weekKey: String(stored.weekKey || ''),
      done: Array.isArray(stored.done) ? stored.done : [],
      history: Array.isArray(stored.history) ? stored.history : [],
    };
  }

  _save(state) {
    return this.storage?.set?.(STORAGE_KEY, state) ?? false;
  }

  _currentState() {
    const info = weekInfo(this.clock());
    const state = this._load();
    if (state.weekKey === info.key) return { state, info };
    if (state.weekKey) {
      state.history = [
        { weekKey: state.weekKey, done: state.done },
        ...state.history.filter((entry) => entry.weekKey !== state.weekKey),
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
      history: state.history,
    };
  }

  setDone(id, done = true) {
    const tasks = this.brief.tasks;
    if (!tasks.some((task) => task.id === id)) return false;
    const { state } = this._currentState();
    const values = new Set(state.done);
    if (done) values.add(id);
    else values.delete(id);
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
