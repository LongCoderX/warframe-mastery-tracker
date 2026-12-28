const STORAGE_KEY = 'playerProfile.mode';
const VALID_MODES = new Set(['newbie', 'veteran']);

export class PlayerProfileService {
  constructor({ storage } = {}) {
    this.storage = storage;
    const saved = this.storage?.get?.(STORAGE_KEY, 'newbie');
    this.mode = VALID_MODES.has(saved) ? saved : 'newbie';
  }

  getMode() {
    return this.mode;
  }

  setMode(mode) {
    if (!VALID_MODES.has(mode)) return false;
    this.mode = mode;
    this.storage?.set?.(STORAGE_KEY, this.mode);
    return true;
  }

  isVeteran() {
    return this.mode === 'veteran';
  }

  isNewbie() {
    return this.mode === 'newbie';
  }

  toggle() {
    const next = this.isVeteran() ? 'newbie' : 'veteran';
    this.setMode(next);
    return this.mode;
  }
}
