const CETUS_EPOCH = Date.UTC(2018, 0, 1, 0, 0, 38, 81);
const VALLIS_EPOCH = Date.UTC(2018, 10, 10, 8, 13, 48);
const DUVIRI_MOODS = [
  ['sorrow', '悲伤'],
  ['fear', '恐惧'],
  ['joy', '喜悦'],
  ['anger', '愤怒'],
  ['envy', '嫉妒'],
];

function iso(timestamp) {
  return new Date(timestamp).toISOString().replace('.000Z', 'Z');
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
    progress: Math.max(0, Math.min(1, (now - start) / (duration * 1000))),
  };
}

export class WorldStateService {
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
    const cetus = cycle(
      'cetus', '希图斯 / 夜灵平野', day ? 'day' : 'night', day ? '白昼' : '黑夜',
      cetusStart, cetusEnd, 9000, now,
    );
    const cambion = cycle(
      'cambion', '魔胎之境', day ? 'fass' : 'vome', day ? 'Fass' : 'Vome',
      cetusStart, cetusEnd, 9000, now,
    );

    const vallisIndex = Math.floor((now - VALLIS_EPOCH) / 1600000);
    const vallisStart = VALLIS_EPOCH + vallisIndex * 1600000;
    const warm = now - vallisStart < 400000;
    const vallisEnd = vallisStart + (warm ? 400000 : 1600000);
    const vallis = cycle(
      'vallis', '奥布山谷', warm ? 'warm' : 'cold', warm ? '温暖' : '寒冷',
      vallisStart, vallisEnd, 1600, now,
    );

    const moodIndex = Math.floor(now / 7200000);
    const moodStart = moodIndex * 7200000;
    const [mood, moodLabel] = DUVIRI_MOODS[((moodIndex % 5) + 5) % 5];
    const duviri = cycle(
      'duviri', '双衍王境', mood, moodLabel,
      moodStart, moodStart + 7200000, 7200, now,
    );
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
    const remoteCycles = remote?.cycles && typeof remote.cycles === 'object' ? remote.cycles : {};
    const cycles = {};
    for (const key of Object.keys(computed)) {
      const candidate = remoteCycles[key];
      cycles[key] = candidate && candidate.state && candidate.expiresAt
        ? { ...computed[key], ...candidate }
        : computed[key];
    }
    const hasRemote = Boolean(remote);
    const notices = hasRemote
      ? (Array.isArray(remote.notices) ? [...remote.notices] : ['周期由确定性公式计算，可离线使用。'])
      : ['未连接实时世界状态，当前显示完整离线周期推算。', '突击、执刑官猎杀、裂缝与奸商摘要需连接本地服务。'];
    return {
      generatedAt: iso(now),
      fetchedAt: remote?.fetchedAt || iso(now),
      source: hasRemote ? (remote.source || 'hybrid') : 'offline',
      cycleSource: 'formula',
      offline: Boolean(remote?.offline) || !hasRemote,
      stale: Boolean(remote?.stale),
      cycles,
      sortie: remote?.sortie || null,
      archonHunt: remote?.archonHunt || null,
      fissures: remote?.fissures || { count: 0, active: [], available: false },
      voidTrader: remote?.voidTrader || null,
      news: Array.isArray(remote?.news) ? remote.news : [],
      notices,
    };
  }
}
