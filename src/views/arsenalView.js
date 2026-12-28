import { createWeaponDepGraphView } from './weaponDepGraphView.js';

const STATUS_OPTS = [
  ['all', '全部状态'],
  ['notMastered', '未精通'],
  ['built', '已造'],
  ['mastered', '已精通'],
  ['needsDependency', '缺依赖'],
];
const SORT_OPTS = [
  ['ingame', '游戏内顺序 (A→Z)'],
  ['name', '按中文拼音'],
  ['mr', '按段位 MR'],
  ['points', '按精通经验'],
  ['state', '按完成态'],
  ['dependencies', '按制作依赖数'],
];
const STATE_LABELS = ['未做', '已造', '已精通'];
const PAGE_SIZE = 60;

export function createArsenalView({ rootEl, mastery, weaponGraph, assets, utils, onMasteryChange, onOpenItem }) {
  const { escapeHtml, formatNumber, debounce } = utils;
  const state = { subtab: 'list', group: 'all', status: 'all', search: '', sort: 'ingame', order: 'asc', limit: PAGE_SIZE };
  const depGraphView = createWeaponDepGraphView({ mastery, weaponGraph, utils, onOpenItem });
  let bound = false;

  const setSubtab = (tab) => {
    if (tab === 'list' || tab === 'tree') state.subtab = tab;
  };

  function renderGroupTabs() {
    const gStats = mastery.getGroupStats();
    const overall = mastery.getStats();
    const tabs = [{ k: 'all', n: '全部装备', m: overall.mastered, t: overall.total }]
      .concat(mastery.groups.map((g) => ({ k: g.k, n: g.n, m: gStats[g.k]?.mastered || 0, t: gStats[g.k]?.total || 0 })));
    return tabs.map((t) => (
      `<button type="button" class="group-tab${state.group === t.k ? ' is-active' : ''}" data-group="${escapeHtml(t.k)}">`
      + `${escapeHtml(t.n)} <small>${t.m}/${t.t}</small></button>`
    )).join('');
  }

  function renderItemCard(item) {
    const st = mastery.getState(item.id);
    const missing = mastery.getMissingDependencies(item.id).length;
    const matNeed = mastery.getUsedFor(item.id)
      .filter((entry) => entry.state < 2)
      .reduce((sum, entry) => sum + (entry.count || 1), 0);
    return `
      <article class="item-card state-${st}">
        <button type="button" class="item-card__body" data-open-item="${escapeHtml(item.id)}">
          <img class="item-card__img" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="${escapeHtml(item.name)}" loading="lazy" data-item-id="${escapeHtml(item.id)}">
          <span class="item-card__info">
            <span class="item-card__name">${escapeHtml(item.name)}</span>
            <span class="item-card__en">${escapeHtml(item.en || '')}</span>
            <span class="item-card__tags">
              <span class="tag-pill">${escapeHtml(item.type || item.group)}</span>
              <span class="tag-pill">MR ${formatNumber(item.mr || 0)}</span>
              <span class="tag-pill">${formatNumber(item.points || 0)} 经验</span>
              ${missing ? `<span class="tag-pill tag-pill--terracotta">缺 ${missing} 依赖</span>` : ''}
              ${matNeed ? `<span class="tag-pill tag-pill--amber" title="用于制作尚未精通的装备，切勿误卖">作材料 ×${matNeed}</span>` : ''}
            </span>
          </span>
        </button>
        <button type="button" class="state-btn state-btn--${st}" data-cycle-id="${escapeHtml(item.id)}" title="点击切换精通状态">${STATE_LABELS[st]}</button>
      </article>`;
  }

  function updateHeaderStats() {
    const statsEl = rootEl.querySelector('#arsenal-header-stats');
    if (!statsEl) return;
    const s = mastery.getStats();
    statsEl.innerHTML = `<span class="tag-pill tag-pill--olive">已精通 ${formatNumber(s.mastered)}</span>`
      + `<span class="tag-pill tag-pill--amber">已造 ${formatNumber(s.built)}</span>`
      + `<span class="tag-pill">${escapeHtml(s.mrLabel)} · 距下段还需 ${formatNumber(s.nextMrRemaining)}</span>`;
  }

  function renderResults() {
    updateHeaderStats();
    if (state.subtab === 'tree') {
      const treeHost = rootEl.querySelector('#arsenal-tree-host');
      if (treeHost) depGraphView.render(treeHost);
      return;
    }
    const box = rootEl.querySelector('#arsenal-results');
    if (!box) return;
    const groupsEl = rootEl.querySelector('#arsenal-groups');
    if (groupsEl) groupsEl.innerHTML = renderGroupTabs();

    const rows = mastery.query(state);
    const visible = rows.slice(0, state.limit);
    const summaryEl = rootEl.querySelector('#arsenal-summary');
    if (summaryEl) summaryEl.textContent = `当前筛选命中 ${formatNumber(rows.length)} 件 · 点击右侧徽章循环切换（未做 → 已造 → 已精通），点击条目查看详情抽屉`;

    if (!rows.length) {
      box.innerHTML = '<div class="empty-note">当前筛选条件下没有匹配的装备，试试清空搜索词或切换状态筛选。</div>';
      return;
    }
    const rem = rows.length - visible.length;
    const pager = rem > 0
      ? `<div class="pager-bar"><button type="button" class="btn btn-amber" data-arsenal-more>加载更多（剩余 ${formatNumber(rem)} 件）</button>`
        + `<button type="button" class="btn" data-arsenal-all>显示全部 ${formatNumber(rows.length)} 件</button></div>`
      : '';
    box.innerHTML = `<div class="arsenal-grid">${visible.map(renderItemCard).join('')}</div>${pager}`;
    box.querySelectorAll('img[data-item-id]').forEach((img) => {
      const item = mastery.byId.get(img.dataset.itemId);
      if (item) assets.attachFallback(img, item);
    });
  }

  const onSearch = debounce((val) => { state.search = val; state.limit = PAGE_SIZE; renderResults(); }, 160);

  function render() {
    const stats = mastery.getStats();
    const isTree = state.subtab === 'tree';
    rootEl.innerHTML = `
      <section data-view="arsenal">
        <div class="section-rule">
          <div>
            <span class="section-kicker">ARSENAL &amp; MASTERY CODEX</span>
            <h2>天诺军械库图鉴 · ${formatNumber(stats.total)} 件装备档案</h2>
          </div>
          <div class="arsenal-head-right">
            <div class="arsenal-subtabs" role="tablist" aria-label="军械库视图切换">
              <button type="button" role="tab" aria-selected="${!isTree}" class="arsenal-subtabs__btn${!isTree ? ' is-active' : ''}" data-arsenal-subtab="list">装备清单</button>
              <button type="button" role="tab" aria-selected="${isTree}" class="arsenal-subtabs__btn${isTree ? ' is-active' : ''}" data-arsenal-subtab="tree">武器依赖图</button>
            </div>
            <div class="pill-group" id="arsenal-header-stats"></div>
          </div>
        </div>
        ${isTree ? '<div id="arsenal-tree-host"></div>' : `
          <div id="arsenal-groups" class="group-tabs"></div>
          <div class="filter-strip">
            <input type="search" class="search-input" id="arsenal-search" value="${escapeHtml(state.search)}" placeholder="搜索中英文装备名、武器类型（如 战甲、步枪、Prime）…">
            <div class="pill-group" id="arsenal-status-pills">
              ${STATUS_OPTS.map(([id, lbl]) => `<button type="button" class="filter-pill${state.status === id ? ' is-active' : ''}" data-status="${id}">${escapeHtml(lbl)}</button>`).join('')}
            </div>
            <select class="select-input" id="arsenal-sort" aria-label="排序字段">
              ${SORT_OPTS.map(([id, lbl]) => `<option value="${id}" ${state.sort === id ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm" id="arsenal-order" data-toggle-order>${state.order === 'asc' ? '升序 ↑' : '降序 ↓'}</button>
          </div>
          <p id="arsenal-summary" style="margin:0 0 12px;font-size:12.5px;color:var(--ink-muted);"></p>
          <div id="arsenal-results"></div>
        `}
      </section>`;
    renderResults();

    if (bound) return;
    bound = true;
    rootEl.addEventListener('input', (e) => { if (e.target.id === 'arsenal-search') onSearch(e.target.value); });
    rootEl.addEventListener('change', (e) => { if (e.target.id === 'arsenal-sort') { state.sort = e.target.value; renderResults(); } });
    rootEl.addEventListener('click', (e) => {
      if (!rootEl.querySelector('[data-view="arsenal"]')) return;
      const subtabBtn = e.target.closest('[data-arsenal-subtab]');
      if (subtabBtn) {
        const nextTab = subtabBtn.dataset.arsenalSubtab;
        if (nextTab !== state.subtab) {
          setSubtab(nextTab);
          render();
        }
        return;
      }
      if (state.subtab === 'tree') return;
      const g = e.target.closest('[data-group]');
      if (g) { state.group = g.dataset.group; state.limit = PAGE_SIZE; renderResults(); return; }
      const st = e.target.closest('[data-status]');
      if (st) {
        state.status = st.dataset.status;
        state.limit = PAGE_SIZE;
        rootEl.querySelectorAll('#arsenal-status-pills [data-status]').forEach((b) => b.classList.toggle('is-active', b.dataset.status === state.status));
        renderResults();
        return;
      }
      if (e.target.closest('[data-toggle-order]')) {
        state.order = state.order === 'asc' ? 'desc' : 'asc';
        const btn = rootEl.querySelector('#arsenal-order');
        if (btn) btn.textContent = state.order === 'asc' ? '升序 ↑' : '降序 ↓';
        renderResults();
        return;
      }
      const cyc = e.target.closest('[data-cycle-id]');
      if (cyc) { mastery.cycleState(cyc.dataset.cycleId); onMasteryChange?.(); renderResults(); return; }
      const open = e.target.closest('[data-open-item]');
      if (open?.dataset.openItem) { onOpenItem?.(open.dataset.openItem); return; }
      if (e.target.closest('[data-arsenal-more]')) { state.limit += PAGE_SIZE; renderResults(); return; }
      if (e.target.closest('[data-arsenal-all]')) { state.limit = mastery.items.length; renderResults(); }
    });
  }

  return { render, setSubtab };
}
