import { escapeHtml, safeUrl } from './uiUtils.js';
const DEFAULT_WFCD_PRIMARY = 'https://raw.githubusercontent.com/WFCD/warframe-items/master/data/img/';
const DEFAULT_WFCD_FALLBACK = 'https://cdn.warframestat.us/img/';
const DEFAULT_WFCD_TERTIARY = 'https://cdn.jsdelivr.net/gh/WFCD/warframe-items@master/data/img/'; function baseWithSlash(basePath) {
return String(basePath || './').replace(/\/?$/, '/'); } function isRemoteOrData(value) {
return /^(https?:\/\/|data:image\/)/i.test(String(value || '')); } function isBlockedWfmUrl(url) {
return /^https?:\/\/warframe\.market\/static\/assets\//i.test(String(url || '')); } function isLocalHttpServer(win) { try {
const proto = win?.location?.protocol; const host = win?.location?.hostname;
return (proto === 'http:' || proto === 'https:') && (host === '127.0.0.1' || host === 'localhost'); } catch { return false; } }
export class AssetResolver { constructor({ basePath = '../../', manifest = {}, items = [], win = null } = {}) {
this.basePath = baseWithSlash(basePath); this.manifest = manifest || {}; this.win = win || globalThis.window || null;
this.useLocalImgProxy = isLocalHttpServer(this.win);
this.localItems = new Set(Array.isArray(this.manifest.localCachedItems) ? this.manifest.localCachedItems : []); this.itemImgByName = new Map();
for (const it of Array.isArray(items) ? items : []) { if (!it?.img) continue;
if (it.name) this.itemImgByName.set(String(it.name).toLowerCase(), it.img); if (it.en) this.itemImgByName.set(String(it.en).toLowerCase(), it.img); }
this._iconCache = new Map(); this._itemCache = new Map(); this._genCache = new Map(); const cdn = this.manifest.cdn || {}; this.wfcdBases = [
cdn.wfcdImgBase || DEFAULT_WFCD_PRIMARY, cdn.wfcdImgFallbackBase || DEFAULT_WFCD_FALLBACK, cdn.jsdelivrImgBase || DEFAULT_WFCD_TERTIARY, ]; }
_localPath(relPath) { const safe = safeUrl(relPath); if (!safe) return ''; if (isRemoteOrData(safe)) return safe;
return `${this.basePath}${safe.replace(/^\.?\//, '')}`;
} _wfcdUrl(imgName, baseIndex = 0) { if (!imgName) return ''; const clean = String(imgName).replace(/^\/+/, '');
if (clean.includes('..') || clean.includes('\\')) return ''; const base = this.wfcdBases[baseIndex] || DEFAULT_WFCD_PRIMARY;
return `${base}${encodeURIComponent(clean).replace(/%2F/g, '/')}`;
} _itemUrlCandidates(imgName) { const clean = String(imgName || '').replace(/^\/+/, '');
if (!clean || clean.includes('..') || clean.includes('\\')) return []; const urls = []; if (this.localItems.has(clean)) {
urls.push(this._localPath(`assets/items/${clean}`));
} if (this.useLocalImgProxy) {
urls.push(`/api/img/${encodeURIComponent(clean)}`);
} for (let i = 0; i < this.wfcdBases.length; i += 1) { urls.push(this._wfcdUrl(clean, i)); } return urls; }
resolveItemIcon(item = {}, baseIndex = 0) { if (item?.img) {
const key = `${baseIndex}|${item.img}`;
const hit = this._itemCache.get(key); if (hit) return hit; const chain = this._itemUrlCandidates(item.img);
const result = chain[baseIndex] || chain[0] || this.resolveIcon('solrelay-mark'); this._itemCache.set(key, result); return result; } if (false) {
const chain = this._itemUrlCandidates(item.img); return chain[baseIndex] || chain[0] || this.resolveIcon('solrelay-mark'); }
if (item?.icon && !isBlockedWfmUrl(item.icon)) { return isRemoteOrData(item.icon) ? safeUrl(item.icon) : this._localPath(item.icon); }
return this.resolveIcon('solrelay-mark'); } resolveItemFallbackChain(item = {}) { const urls = item?.img ? this._itemUrlCandidates(item.img) : [];
urls.push(this.resolveIcon('solrelay-mark')); return urls; } resolveMarketIcon(item = {}) {
const cacheKey = String(item.rootZh || item.zh || item.en || ''); const cached = this._iconCache.get(cacheKey); if (cached) return cached;
const candidates = [ item.rootZh, item.zh?.replace(/\s+(总图|蓝图|机体|头部神经光元|系统|枪管|枪机|枪托|刀刃|握柄|弦|弓臂|链路|外壳|圆盘|护手).*$/, ''),
item.en?.replace(/\s+(Blueprint|Chassis|Neuroptics|Systems|Barrel|Receiver|Stock|Blade|Handle|String|Limb|Link|Carapace|Disc|Guard).*$/i, ''), ];
let result = ''; for (const key of candidates) { const hit = key && this.itemImgByName.get(String(key).trim().toLowerCase()); if (hit) {
const urls = this._itemUrlCandidates(hit); if (urls[0]) { result = urls[0]; break; } } }
if (!result) result = this.resolveIcon(item.ducats ? 'ducat-coin' : 'baro-prism'); if (cacheKey) this._iconCache.set(cacheKey, result); return result;
} resolveIcon(name) { const icons = this.manifest.icons || {}; const entry = icons[name];
const rel = typeof entry === 'string' ? entry : (entry?.path || `assets/icons/${name}.svg`);
return this._localPath(rel); } resolveGenerated(name) { const raw = String(name || '').replace(/\.png$/i, '.webp');
const file = /\.(webp|png|jpg|jpeg|svg)$/i.test(raw) ? raw : `${raw}.webp`;
const rel = file.startsWith('assets/') ? file : `assets/generated/${file}`;
return this._localPath(rel); } getFeaturedItems() {
return (Array.isArray(this.manifest.featuredItems) ? this.manifest.featuredItems : []).map((it) => ({ ...it, url: this.resolveItemIcon(it), })); }
fallbackSvg(label = 'SolRelay') { const text = escapeHtml(String(label || 'SolRelay').slice(0, 14)); const svg = [
'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">',
'<defs><radialGradient id="s"><stop stop-color="#fef3c7"/><stop offset="1" stop-color="#d97706"/></radialGradient></defs>',
'<rect width="160" height="160" rx="28" fill="#fdf6eb"/>', '<circle cx="80" cy="64" r="32" fill="url(#s)"/>',
'<path d="M80 20v12M80 96v12M36 64h12M112 64h12" stroke="#b45309" stroke-width="5" stroke-linecap="round"/>',
`<text x="80" y="136" text-anchor="middle" fill="#78350f" font-family="sans-serif" font-size="16" font-weight="600">${text}</text>`,
'</svg>', ].join('');
return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
} attachFallback(imgEl, itemOrLabel = 'SolRelay') { if (!imgEl?.addEventListener) return imgEl;
const chain = typeof itemOrLabel === 'object' && itemOrLabel?.img ? this.resolveItemFallbackChain(itemOrLabel)
: [this.resolveIcon('solrelay-mark'), this.fallbackSvg(String(itemOrLabel || 'SolRelay'))]; let step = 1; imgEl.addEventListener('error', () => {
if (step < chain.length) { imgEl.src = chain[step++]; } else {
imgEl.src = this.fallbackSvg(typeof itemOrLabel === 'object' ? itemOrLabel.name : itemOrLabel); } }); return imgEl; }
attachRootFallback(rootEl, selector, attr) { if (!rootEl?.addEventListener || this._rootFallback) return; this._rootFallback = true;
const steps = new Map(); rootEl.addEventListener('error', (e) => { const img = e.target; if (!img?.matches?.(selector)) return;
const label = img.getAttribute('data-' + attr.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())) || img.dataset[attr]; const key = label || 'SolRelay';
const chain = [this.resolveIcon('solrelay-mark'), this.fallbackSvg(key)]; const next = (steps.get(img) || 1); if (next < chain.length) {
img.src = chain[next]; steps.set(img, next + 1); } else img.src = this.fallbackSvg(key); }, true); } }
