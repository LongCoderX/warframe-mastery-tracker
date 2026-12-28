const STORAGE_KEY = 'weekly.state';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const TASKS = [
  { id: 'archon-hunt', title: '执刑官猎杀', description: '完成本周三阶段执刑官猎杀，获取执刑官源力石（完成《破障者》后解锁）。' },
  { id: 'deep-research', title: '深层科研 / 时光科研', description: '在火卫二解剖圣所或霍瓦尼亚完成本周科研挑战，获取高阶奖励与执刑官源力石。' },
  { id: 'netracells', title: '解剖圣所 · 衰退室 ×5', description: '每周 5 次搜索脉冲（深层科研消耗 2 次），稳定产出执刑官源力石与稀有赋能。' },
  { id: 'teshin-steel-path', title: 'Teshin · 钢铁之路荣誉', description: '在中继站 Teshin 处用钢铁精华兑换本周轮换奖励（Umbra Forma 蓝图 / 赤毒 / 裂罅破解器等）。' },
  { id: 'iron-wake-palladino', title: '地球 · 钢铁守望（Palladino）', description: '在钢铁防线飞地用裂罅碎块向 Palladino 兑换本周未开裂罅 MOD、35,000 赤毒与现金。' },
  { id: 'kahl-garrison', title: '漂泊者营地 · 切片哥（卡尔驻军）', description: '完成卡尔每周「击溃合一众」任务获取存货储备，兑换执刑官 MOD 与武器蓝图。' },
  { id: 'duviri-circuit', title: '双衍王境 · 无尽回廊', description: '推进普通回廊（战甲蓝图）或钢铁之路回廊（灵化之源）每周奖励轨道。' },
  { id: 'nightwave-weekly', title: '午夜电波每周行动', description: '完成午夜电波每周与精英每周行动，积累声望兑换泥炭萃取物、奥罗金催化剂与奥罗金反应堆。' },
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
