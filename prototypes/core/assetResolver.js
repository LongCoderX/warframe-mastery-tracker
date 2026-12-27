import { escapeHtml, safeUrl } from './uiUtils.js';

function baseWithSlash(basePath) {
  return String(basePath || './').replace(/\/?$/, '/');
}

function isRemoteOrData(value) {
  return /^(https?:\/\/|data:image\/)/i.test(String(value || ''));
}

export class AssetResolver {
  constructor({ basePath = '../../', manifest = {}, models3d = {} } = {}) {
    this.basePath = baseWithSlash(basePath);
    this.manifest = manifest || {};
    this.models3d = models3d || {};
    this.manifestIndex = this._index(this.manifest);
    this.modelIndex = this._index(this.models3d);
  }

  _index(source) {
    const index = new Map();
    const visit = (value, fallbackKey = '') => {
      if (Array.isArray(value)) {
        value.forEach((entry, position) => visit(entry, String(position)));
        return;
      }
      if (!value || typeof value !== 'object') return;
      const directPath = value.path || value.file || value.image || value.src || value.render;
      const key = value.id || value.slug || value.key || value.name || fallbackKey;
      if (directPath && key) index.set(String(key), String(directPath));
      for (const [childKey, child] of Object.entries(value)) {
        if (typeof child === 'string') {
          if (childKey !== 'path' && childKey !== 'file' && childKey !== 'image' && childKey !== 'src' && childKey !== 'render') {
            index.set(childKey, child);
          }
        } else {
          visit(child, childKey);
        }
      }
    };
    visit(source);
    return index;
  }

  _lookup(index, keys) {
    for (const key of keys) {
      if (key != null && index.has(String(key))) return index.get(String(key));
    }
    return '';
  }

  _publicPath(value, folder) {
    const safe = safeUrl(value);
    if (!safe) return '';
    if (isRemoteOrData(safe) || /^\.{0,2}\//.test(safe)) return safe;
    if (safe.startsWith('assets/')) return `${this.basePath}${safe}`;
    return `${this.basePath}${folder}/${safe.replace(/^\/+/, '')}`;
  }

  resolveItemIcon(item = {}) {
    const indexed = this._lookup(this.manifestIndex, [
      item.id, item.img, item.slug, item.en, `items/${item.img}`,
    ]);
    const value = item.icon || indexed || item.img || '';
    return this._publicPath(value, 'assets/items');
  }

  resolveMarketIcon(item = {}) {
    if (isRemoteOrData(item.icon)) return safeUrl(item.icon);
    const indexed = this._lookup(this.manifestIndex, [
      item.slug, item.id, item.uniqueName, `market/${item.slug}`,
    ]);
    return this._publicPath(item.icon || indexed || '', 'assets/market');
  }

  resolveGenerated(name, label = 'Warframe') {
    const indexed = this._lookup(this.manifestIndex, [name, `generated/${name}`]);
    const value = indexed || name;
    if (!value) return this.fallbackSvg(label);
    const fileName = String(value).includes('/') || /\.(png|webp|jpg|jpeg|svg)$/i.test(String(value))
      ? String(value)
      : `${value}.png`;
    return this._publicPath(fileName, 'assets/generated') || this.fallbackSvg(label);
  }

  resolve3d(id, label = 'Warframe') {
    const indexed = this._lookup(this.modelIndex, [id, `3d/${id}`]);
    if (!indexed) return this.fallbackSvg(label);
    const fileName = String(indexed).includes('/') || /\.(png|webp|jpg|jpeg|svg)$/i.test(String(indexed))
      ? String(indexed)
      : `${indexed}.png`;
    return this._publicPath(fileName, 'assets/3d') || this.fallbackSvg(label);
  }

  fallbackSvg(label = 'Warframe') {
    const text = escapeHtml(String(label || 'Warframe').slice(0, 18));
    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">',
      '<defs><radialGradient id="s"><stop stop-color="#fff4bf"/><stop offset="1" stop-color="#f59e0b"/></radialGradient></defs>',
      '<rect width="160" height="160" rx="30" fill="#2a1607"/>',
      '<circle cx="80" cy="58" r="30" fill="url(#s)"/>',
      '<path d="M80 13v15M80 88v15M35 58h15M110 58h15M48 26l11 11M101 79l11 11M112 26L101 37M59 79L48 90" stroke="#fbbf24" stroke-width="6" stroke-linecap="round"/>',
      `<text x="80" y="132" text-anchor="middle" fill="#fff7ed" font-family="sans-serif" font-size="18">${text}</text>`,
      '</svg>',
    ].join('');
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  attachFallback(image, label = 'Warframe') {
    if (!image?.addEventListener) return image;
    image.addEventListener('error', () => {
      image.src = this.fallbackSvg(label);
    }, { once: true });
    return image;
  }

  resolve(kind, key, label) {
    if (kind === 'item') return this.resolveItemIcon(key || {});
    if (kind === 'market') return this.resolveMarketIcon(key || {});
    if (kind === 'generated') return this.resolveGenerated(key, label);
    if (kind === '3d') return this.resolve3d(key, label);
    return this.fallbackSvg(label);
  }
}
