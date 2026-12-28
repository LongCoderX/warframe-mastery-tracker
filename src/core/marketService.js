const JUNK_KEY = 'market.junk'; const BARO_KEY = 'market.baro'; function finiteNumber(value) {
if (value === null || value === undefined || value === '') return null; const number = Number(value); return Number.isFinite(number) ? number : null;
} function sortValue(row, key) { if (key === 'name') return String(row.zh || row.en || '').toLowerCase();
if (key === 'tier') return String(row.tier || ''); return finiteNumber(row[key]); } export class MarketService { constructor({ storage } = {}) {
this.storage = storage; this._cache = new Map(); this._baroLast = null; } ingestJunk(snapshot) {
if (!snapshot || !Array.isArray(snapshot.items)) return false; this._cache.clear(); return this.storage?.set?.(JUNK_KEY, snapshot) ?? false; }
getJunkSnapshot() { return this.storage?.get?.(JUNK_KEY, null) || null; } ingestBaro(snapshot) {
if (!snapshot || !Array.isArray(snapshot.inventory)) return false; return this.storage?.set?.(BARO_KEY, snapshot) ?? false; } getBaroSnapshot() {
return this.storage?.get?.(BARO_KEY, null) || null; } filterJunk(snapshot, { tier = 'all', search = '', sort = 'dpp', order = 'desc' } = {}) {
if (!snapshot || !Array.isArray(snapshot.items)) { return { ...(snapshot || {}), items: [], visibleCount: 0 }; }
const cacheKey = `${tier}|${search}|${sort}|${order}`;
const hit = this._cache.get(cacheKey); if (hit && hit.snapshot === snapshot) return hit.result;
const needle = String(search || '').trim().toLowerCase(); const rows = snapshot.items.filter((item) => {
if (tier !== 'all' && item.tier !== tier) return false; if (!needle) return true; return [item.zh, item.en, item.rootZh, item.slug]
.some((field) => String(field || '').toLowerCase().includes(needle)); }); const direction = order === 'asc' ? 1 : -1; rows.sort((left, right) => {
const a = sortValue(left, sort); const b = sortValue(right, sort); if (typeof a === 'string' || typeof b === 'string') {
return String(a ?? '').localeCompare(String(b ?? ''), 'zh-CN') * direction; } if (a == null && b == null) return 0; if (a == null) return 1;
if (b == null) return -1; return (a - b) * direction; }); const result = { ...snapshot, items: rows, visibleCount: rows.length };
this._cache.set(cacheKey, { snapshot, result }); return result; } suggestedRate(snapshot = this.getJunkSnapshot()) {
const direct = finiteNumber(snapshot?.suggestedRate); if (direct && direct > 0) return direct;
const gold = snapshot?.tiers?.find?.((tier) => tier.key === 'gold'); const reference = finiteNumber(gold?.refPrice);
return reference && reference > 0 ? Math.round((100 / reference) * 100) / 100 : null; }
compareBaro(baro, { rate = null, junkSnapshot = null, auto = false } = {}) {
const cacheRate = finiteNumber(rate) > 0 ? finiteNumber(rate) : (auto ? 'auto' : null);
const baroKey = `${baro?.fetchedAt || ''}|${baro?.inventory?.length || 0}|${cacheRate}`;
if (this._baroLast?.key === baroKey && (!auto || this._baroLast.junk === junkSnapshot || !junkSnapshot)) return this._baroLast.result;
const resolvedRate = finiteNumber(rate) > 0 ? finiteNumber(rate) : auto ? this.suggestedRate(junkSnapshot || this.getJunkSnapshot()) : null;
const rows = (baro?.inventory || []).map((item) => { const ducats = finiteNumber(item.ducats); const platCost = finiteNumber(item.market?.lowestSell);
const criticalRate = ducats > 0 && platCost > 0 ? ducats / platCost : null;
const coinCost = ducats != null && resolvedRate ? ducats / resolvedRate : null; let conclusion = 'unknown';
if (coinCost != null && platCost != null && criticalRate != null) { if (Math.abs(resolvedRate - criticalRate) <= 0.01) conclusion = 'even';
else conclusion = resolvedRate > criticalRate ? 'coin' : 'plat'; } const savings = coinCost != null && platCost != null ? platCost - coinCost : null;
const slug = String(item.slug || '').trim(); const tradable = Boolean(slug);
const wfmUrl = tradable ? `https://warframe.market/zh-hans/items/${encodeURIComponent(slug)}` : '';
return { ...item, slug, tradable, wfmUrl, coinCost: coinCost == null ? null : Math.round(coinCost * 100) / 100, platCost,
criticalRate: criticalRate == null ? null : Math.round(criticalRate * 100) / 100, savings: savings == null ? null : Math.round(savings * 100) / 100,
conclusion, conclusionLabel: { coin: '币买更省', plat: '白金更省', even: '两者相当', unknown: '不可交易', }[conclusion], }; });
rows.sort((a, b) => Number(b.tradable) - Number(a.tradable) || ((b.savings ?? -9999) - (a.savings ?? -9999)));
const summary = { coin: 0, plat: 0, even: 0, unknown: 0, tradable: 0 }; rows.forEach((row) => { summary[row.conclusion] += 1;
if (row.tradable) summary.tradable += 1; }); const result = { rate: resolvedRate, auto, rows, summary };
this._baroLast = { key: baroKey, junk: junkSnapshot, result }; return result; }
getTopTradableBaro(baro, { rate = null, junkSnapshot = null, limit = 5 } = {}) { const cmp = this.compareBaro(baro, { rate, junkSnapshot,
auto: !(Number(rate) > 0), }); const tradablePriced = cmp.rows.filter((r) => r.tradable && r.platCost != null && r.ducats > 0);
const coinDeals = tradablePriced.filter((r) => (r.savings ?? -1) > 0); const pool = coinDeals.length >= limit ? coinDeals : tradablePriced; return {
...cmp, rows: pool.slice(0, limit), }; } }
