const STORAGE_KEY = 'weekly.state';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const TASKS = [
  { id: 'archon-hunt', title: '执刑官猎杀', description: '完成本周执刑官猎杀并领取执刑官源力石。' },
  { id: 'deep-research', title: '深层科研 / 时光科研', description: '完成深层科研或时光科研的每周奖励。' },
  { id: 'netracells', title: '网细胞 ×5', description: '完成五次网细胞任务并取得每周奖励。' },
  { id: 'steel-path-rivers', title: '钢铁之路河畔每周奖励', description: '领取钢铁之路与河畔的每周奖励。' },
  { id: 'iron-wake-fragment', title: '铁醒裂罅碎片', description: '在铁醒兑换本周裂罅碎片。' },
  { id: 'kahl-garrison', title: '卡尔驻军', description: '完成卡尔驻军的每周破障任务。' },
  { id: 'duviri-circuit', title: '双衍王境无尽回廊', description: '完成本周无尽回廊奖励轨道。' },
  { id: 'nightwave-weekly', title: '午夜电波每周挑战', description: '完成本周午夜电波挑战。' },
];

function weekInfo(now) {
  const date = new Date(Number(now));
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  const resetMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday);
  const key = new Date(resetMs).toISOString().slice(0, 10);
  return { key, resetAt: new Date(resetMs).toISOString(), nextResetAt: new Date(resetMs + WEEK_MS).toISOString() };
}

export class WeeklyService {
  constructor({ storage, clock = () => Date.now() } = {}) {
    this.storage = storage;
    this.clock = clock;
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
    const done = new Set(state.done.filter((id) => TASKS.some((task) => task.id === id)));
    return {
      ...info,
      tasks: TASKS.map((task) => ({ ...task, done: done.has(task.id) })),
      completed: done.size,
      total: TASKS.length,
      history: state.history,
    };
  }

  setDone(id, done = true) {
    if (!TASKS.some((task) => task.id === id)) return false;
    const { state } = this._currentState();
    const values = new Set(state.done);
    if (done) values.add(id);
    else values.delete(id);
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
