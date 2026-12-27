const SNAPSHOT_KEY = 'bounties.snapshot';
const WATCHES_KEY = 'bounties.watches';
const PREFS_KEY = 'bounties.prefs';
const NOTIFIED_KEY = 'bounties.notified';

export const PRESET_WATCH_KEYWORDS = [
  { keyword: '阿耶檀识', label: '阿耶檀识 (Aya)', plainId: 'all' },
  { keyword: '闪烁体', label: '闪烁体', plainId: 'deimos' },
  { keyword: '家族债券', label: '家族债券', plainId: 'vallis' },
  { keyword: '医学债券', label: '医学债券', plainId: 'vallis' },
  { keyword: '希图斯幽魂', label: '希图斯幽魂', plainId: 'cetus' },
  { keyword: '合一众等距体', label: '合一众等距体', plainId: 'all' },
  { keyword: '钢铁之路', label: '钢铁之路赏金', plainId: 'all' },
  { keyword: '隔离库', label: '魔胎隔离库', plainId: 'deimos' },
  { keyword: 'Xaku', label: 'Xaku 部件', plainId: 'deimos' },
  { keyword: 'Revenant', label: 'Revenant 部件', plainId: 'cetus' },
  { keyword: 'Garuda', label: 'Garuda 部件', plainId: 'vallis' },
  { keyword: 'Gara', label: 'Gara 部件', plainId: 'cetus' },
];

const DEFAULT_WATCHES = [
  { id: 'w-aya', keyword: '阿耶檀识', plainId: 'all', enabled: true, createdAt: 1 },
];

export class BountyWatchService {
  constructor({ storage, win = null, clock = () => Date.now() } = {}) {
    this.storage = storage;
    this.win = win || globalThis.window || null;
    this.clock = clock;
  }

  ingestSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.plains)) return false;
    return this.storage?.set?.(SNAPSHOT_KEY, snapshot) ?? false;
  }

  getSnapshot() {
    return this.storage?.get?.(SNAPSHOT_KEY, null) || null;
  }

  getWatches() {
    const saved = this.storage?.get?.(WATCHES_KEY, null);
    if (!Array.isArray(saved)) return DEFAULT_WATCHES.map((w) => ({ ...w }));
    return saved.filter((w) => w && typeof w.keyword === 'string' && w.keyword.trim());
  }

  _saveWatches(list) {
    return this.storage?.set?.(WATCHES_KEY, list.slice(0, 40)) ?? false;
  }

  addWatch({ keyword, plainId = 'all' } = {}) {
    const clean = String(keyword || '').trim().slice(0, 60);
    if (!clean) return { ok: false, reason: '请输入监控关键词（奖励或任务名）' };
    const list = this.getWatches();
    const dup = list.find(
      (w) => w.keyword.toLowerCase() === clean.toLowerCase() && w.plainId === plainId,
    );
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
      plainId: ['all', 'cetus', 'vallis', 'deimos'].includes(plainId) ? plainId : 'all',
      enabled: true,
      createdAt: this.clock(),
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
    if (!hit) return false;
    hit.enabled = !hit.enabled;
    this._saveWatches(list);
    return true;
  }

  getPrefs() {
    const saved = this.storage?.get?.(PREFS_KEY, {}) || {};
    return {
      desktopNotify: Boolean(saved.desktopNotify),
      soundAlert: saved.soundAlert !== false,
    };
  }

  setPrefs(patch = {}) {
    const next = { ...this.getPrefs(), ...patch };
    this.storage?.set?.(PREFS_KEY, next);
    return next;
  }

  async requestNotificationPermission() {
    const Notif = this.win?.Notification;
    if (!Notif) return 'unsupported';
    if (Notif.permission === 'granted') {
      this.setPrefs({ desktopNotify: true });
      return 'granted';
    }
    const perm = await Notif.requestPermission();
    this.setPrefs({ desktopNotify: perm === 'granted' });
    return perm;
  }

  getNotificationPermission() {
    return this.win?.Notification?.permission || 'unsupported';
  }

  _jobMatchesWatch(job, watch) {
    if (!watch?.enabled) return false;
    if (watch.plainId !== 'all' && job.plainId !== watch.plainId) return false;
    const needle = watch.keyword.toLowerCase();
    const fields = [
      job.titleZh, job.titleEn, job.tierTag, job.plainNameZh,
      ...(job.rewards || []).flatMap((r) => [r.zh, r.en]),
    ];
    return fields.some((f) => String(f || '').toLowerCase().includes(needle));
  }

  evaluate(snapshot = this.getSnapshot()) {
    const plains = Array.isArray(snapshot?.plains) ? snapshot.plains : [];
    const watches = this.getWatches();
    const matchedJobIds = new Map();
    const alerts = [];

    for (const plain of plains) {
      for (const job of plain.jobs || []) {
        const hitWatches = watches.filter((w) => this._jobMatchesWatch(job, w));
        if (!hitWatches.length) continue;
        matchedJobIds.set(job.id, hitWatches.map((w) => w.keyword));
        for (const watch of hitWatches) {
          alerts.push({
            key: `${watch.id}::${plain.expiry || 'static'}::${job.id}`,
            watchId: watch.id,
            keyword: watch.keyword,
            plainId: plain.id,
            plainNameZh: plain.nameZh,
            expiry: plain.expiry || '',
            job,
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
    if (!newlyTriggered.length) return { ...evalRes, newlyTriggered: [] };

    newlyTriggered.forEach((a) => seen.add(a.key));
    this.storage?.set?.(NOTIFIED_KEY, [...seen].slice(-120));

    if (prefs.soundAlert) this._playChime();
    if (prefs.desktopNotify && this.win?.Notification?.permission === 'granted') {
      const top = newlyTriggered[0];
      const extra = newlyTriggered.length > 1 ? ` 等 ${newlyTriggered.length} 条命中` : '';
      try {
        new this.win.Notification(`暖阳中继站 · 平原赏金监控命中`, {
          body: `【${top.plainNameZh}】${top.job.titleZh} 命中「${top.keyword}」${extra}`,
        });
      } catch {
        // Ignore restricted notification contexts.
      }
    }
    return { ...evalRes, newlyTriggered };
  }

  _playChime() {
    try {
      const AudioCtx = this.win?.AudioContext || this.win?.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.38);
      });
    } catch {
      // Ignore autoplay restrictions before user gesture.
    }
  }
}
