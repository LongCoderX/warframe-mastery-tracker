const STORAGE_KEY = 'quests.completed';

export class QuestService {
  constructor({ storage, quests = [], questArcs = [] } = {}) {
    this.storage = storage;
    this.quests = Array.isArray(quests) ? quests : [];
    this.questArcs = Array.isArray(questArcs) ? questArcs : [];
    this.byId = new Map(this.quests.map((quest) => [quest.id, quest]));
    const saved = this.storage?.get?.(STORAGE_KEY, []);
    this.completed = new Set(
      (Array.isArray(saved) ? saved : []).filter((id) => this.byId.has(id)),
    );
  }

  setCatalog(quests = [], questArcs = []) {
    this.quests = Array.isArray(quests) ? quests : [];
    this.questArcs = Array.isArray(questArcs) ? questArcs : [];
    this.byId = new Map(this.quests.map((quest) => [quest.id, quest]));
    this.completed = new Set([...this.completed].filter((id) => this.byId.has(id)));
    this._save();
  }

  _save() {
    return this.storage?.set?.(STORAGE_KEY, [...this.completed]) ?? false;
  }

  isDone(id) {
    return this.completed.has(id);
  }

  getStatus(id) {
    const quest = this.byId.get(id);
    if (!quest) return 'blocked';
    if (this.isDone(id)) return 'done';
    const missing = (quest.prereqs || []).filter((prereq) => !this.isDone(prereq));
    return missing.length ? 'blocked' : 'ready';
  }

  getMissingPrerequisites(id) {
    const quest = this.byId.get(id);
    return (quest?.prereqs || []).filter((prereq) => !this.isDone(prereq));
  }

  list({ arc = 'all', cat = 'all', status = 'all', search = '' } = {}) {
    const needle = String(search || '').trim().toLowerCase();
    return this.quests
      .filter((quest) => {
        if (arc !== 'all' && quest.arc !== arc) return false;
        if (cat !== 'all' && quest.cat !== cat) return false;
        if (status !== 'all' && this.getStatus(quest.id) !== status) return false;
        if (!needle) return true;
        return [quest.name, quest.en, quest.desc]
          .some((field) => String(field || '').toLowerCase().includes(needle));
      })
      .map((quest) => ({
        ...quest,
        status: this.getStatus(quest.id),
        missingPrerequisites: this.getMissingPrerequisites(quest.id),
      }));
  }

  _collectPrerequisites(id, ordered, visiting) {
    const quest = this.byId.get(id);
    if (!quest || this.completed.has(id) || visiting.has(id)) return;
    visiting.add(id);
    for (const prereq of quest.prereqs || []) {
      this._collectPrerequisites(prereq, ordered, visiting);
    }
    visiting.delete(id);
    ordered.push(id);
  }

  complete(id, { withPrerequisites = true } = {}) {
    if (!this.byId.has(id)) return { ok: false, completed: [] };
    if (this.completed.has(id)) return { ok: true, completed: [] };
    const ordered = [];
    if (withPrerequisites) this._collectPrerequisites(id, ordered, new Set());
    else if (this.getStatus(id) === 'ready') ordered.push(id);
    if (!ordered.length) return { ok: false, completed: [] };
    ordered.forEach((questId) => this.completed.add(questId));
    this._save();
    return { ok: true, completed: ordered };
  }

  uncomplete(id) {
    if (!this.completed.has(id)) return { ok: true, removed: [] };
    const removed = [];
    const remove = (questId) => {
      if (!this.completed.has(questId)) return;
      removed.push(questId);
      this.completed.delete(questId);
      for (const quest of this.quests) {
        if ((quest.prereqs || []).includes(questId)) remove(quest.id);
      }
    };
    remove(id);
    this._save();
    return { ok: true, removed };
  }

  completeAllMainQuests() {
    const ordered = [];
    for (const quest of this.quests) {
      if (quest.cat === 'main' && !this.completed.has(quest.id)) {
        this._collectPrerequisites(quest.id, ordered, new Set());
      }
    }
    const unique = [];
    const seen = new Set();
    for (const questId of ordered) {
      if (!seen.has(questId) && !this.completed.has(questId)) {
        seen.add(questId);
        unique.push(questId);
        this.completed.add(questId);
      }
    }
    if (unique.length) this._save();
    return { ok: true, completed: unique };
  }

  nextMainQuest() {
    return this.quests.find((quest) => quest.cat === 'main' && this.getStatus(quest.id) === 'ready') || null;
  }

  getStats() {
    const stats = { total: this.quests.length, done: 0, ready: 0, blocked: 0 };
    this.quests.forEach((quest) => { stats[this.getStatus(quest.id)] += 1; });
    return stats;
  }
}
