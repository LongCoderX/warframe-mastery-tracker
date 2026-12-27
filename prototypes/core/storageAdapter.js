const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KEY_PATTERN = /^[A-Za-z0-9._:-]{1,80}$/;
const encoder = new TextEncoder();

function byteLength(value) {
  return encoder.encode(typeof value === 'string' ? value : JSON.stringify(value)).length;
}

export function sanitizeImport(value, depth = 0) {
  if (depth > 32) throw new Error('导入数据嵌套过深');
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  if (Array.isArray(value)) return value.map((entry) => sanitizeImport(entry, depth + 1));
  if (typeof value !== 'object') throw new Error('导入数据包含不支持的值');
  const result = {};
  for (const [key, entry] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) continue;
    result[key] = sanitizeImport(entry, depth + 1);
  }
  return result;
}

function memoryStorage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(String(key), String(value)); },
    removeItem(key) { values.delete(String(key)); },
  };
}

export class LocalStorageAdapter {
  constructor(storage, options = {}) {
    this.storage = storage || memoryStorage();
    this.namespace = String(options.namespace || 'solrelay');
    this.maxValueBytes = options.maxValueBytes || 512 * 1024;
    this.maxImportBytes = options.maxImportBytes || 1024 * 1024;
  }

  _physicalKey(key) {
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
      throw new TypeError('存储键必须是 1-80 位安全字符');
    }
    return `${this.namespace}:${key}`;
  }

  get(key, fallback = null) {
    try {
      const raw = this.storage.getItem(this._physicalKey(key));
      if (raw == null) return fallback;
      const parsed = JSON.parse(raw);
      return sanitizeImport(parsed);
    } catch {
      return fallback;
    }
  }

  set(key, value) {
    try {
      const serialized = JSON.stringify(sanitizeImport(value));
      if (byteLength(serialized) > this.maxValueBytes) return false;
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
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (key?.startsWith(prefix)) result.push(key.slice(prefix.length));
    }
    return result;
  }

  exportAll() {
    const result = {};
    for (const key of this.keys()) {
      const value = this.get(key);
      if (value !== null) result[key] = value;
    }
    return result;
  }

  importAll(payload, { replace = false } = {}) {
    try {
      if (typeof payload === 'string' && byteLength(payload) > this.maxImportBytes) {
        throw new Error('导入文件超过体积限制');
      }
      const parsed = typeof payload === 'string' ? JSON.parse(payload) : payload;
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
        throw new Error('导入内容必须是 JSON 对象');
      }
      const safe = sanitizeImport(parsed);
      const entries = Object.entries(safe);
      const prepared = [];
      let total = 0;
      for (const [key, value] of entries) {
        const physical = this._physicalKey(key);
        const serialized = JSON.stringify(value);
        const size = byteLength(serialized);
        if (size > this.maxValueBytes) throw new Error(`键 ${key} 超过单项体积限制`);
        total += size;
        if (total > this.maxImportBytes) throw new Error('导入文件超过体积限制');
        prepared.push([key, physical, serialized]);
      }
      if (replace) this.keys().forEach((key) => this.remove(key));
      const imported = [];
      for (const [key, physical, serialized] of prepared) {
        this.storage.setItem(physical, serialized);
        imported.push(key);
      }
      return { ok: imported.length === prepared.length, imported, error: '' };
    } catch (error) {
      return { ok: false, imported: [], error: error.message || '导入失败' };
    }
  }
}
