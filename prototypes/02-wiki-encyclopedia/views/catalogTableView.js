const STATE_LABELS = ['未做', '已造', '精通'];
const PAGE_SIZE = 60;

export function createCatalogTableView({
  el, mastery, assets, utils, onSelectItem, onCycleState, onNavigate,
}) {
  const { escapeHtml, formatNumber } = utils;
  const filter = { search: '', status: 'all', sort: 'name', order: 'asc', mode: 'table', page: 1 };
  let activeGroup = 'all';
  let selectedId = null;

  function groupLabel(key) {
    if (key === 'all') return '全部装备';
    return mastery.groups.find((g) => g.k === key)?.n || key;
  }

  function renderRows(rows) {
    if (!rows.length) return '<tr><td colspan="6" class="loading-state">当前筛选条件下无匹配装备</td></tr>';
    return rows.map((item) => {
      const st = mastery.getState(item.id);
      const missing = mastery.getMissingDependencies(item.id);
      const sel = item.id === selectedId ? ' is-selected' : '';
      const srcs = (item.src || []).slice(0, 2).map((s) => `<span class="badge badge-neutral">${escapeHtml(s)}</span>`).join(' ');
      const depTag = missing.length ? `<span class="badge badge-warn">缺 ${missing.length} 前置</span>` : '';
      return `<tr class="clickable${sel}" data-row-item="${escapeHtml(item.id)}">
        <td><button type="button" class="state-btn s-${st}" data-cycle-item="${escapeHtml(item.id)}" title="单击切换 未做/已造/精通">${STATE_LABELS[st]}</button></td>
        <td><div class="item-cell">
          <img class="item-thumb" data-item-id="${escapeHtml(item.id)}" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="" loading="lazy">
          <div>
            <div class="item-name-zh">${escapeHtml(item.name)} ${item.vaulted ? '<span class="badge badge-warn">入库</span>' : ''}</div>
            <div class="item-name-en">${escapeHtml(item.en || '')}</div>
          </div>
        </div></td>
        <td><span class="badge badge-neutral">${escapeHtml(item.type || item.group)}</span></td>
        <td class="num-col"><span class="badge badge-amber mono">MR ${item.mr || 0}</span></td>
        <td class="num-col">${formatNumber(item.points || 0)}</td>
        <td><div style="display:flex;gap:4px;flex-wrap:wrap">${srcs} ${depTag}</div></td>
      </tr>`;
    }).join('');
  }

  function renderCards(rows) {
    if (!rows.length) return '<div class="loading-state">当前筛选条件下无匹配装备</div>';
    return `<div class="catalog-cards">${rows.map((item) => {
      const st = mastery.getState(item.id);
      const missing = mastery.getMissingDependencies(item.id);
      const sel = item.id === selectedId ? ' is-selected' : '';
      return `<article class="equip-card${sel}" data-row-item="${escapeHtml(item.id)}">
        <div class="equip-card-top">
          <img class="equip-card-img" data-item-id="${escapeHtml(item.id)}" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="" loading="lazy">
          <div style="min-width:0;flex:1">
            <div class="item-name-zh" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.name)}</div>
            <div class="item-name-en" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.en || '')}</div>
          </div>
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <span class="badge badge-amber mono">MR ${item.mr || 0}</span>
          <span class="badge badge-neutral">${escapeHtml(item.type || item.group)}</span>
          ${(item.src || []).slice(0, 1).map((s) => `<span class="badge badge-neutral">${escapeHtml(s)}</span>`).join('')}
          ${missing.length ? `<span class="badge badge-warn">缺 ${missing.length} 前置</span>` : ''}
        </div>
        <div class="equip-card-foot">
          <span class="mono" style="font-size:11.5px;color:var(--ink-faint)">${formatNumber(item.points || 0)} pts</span>
          <button type="button" class="state-btn s-${st}" data-cycle-item="${escapeHtml(item.id)}">${STATE_LABELS[st]}</button>
        </div>
      </article>`;
    }).join('')}</div>`;
  }

  function render(group = 'all', currentSelected = null) {
    if (group !== activeGroup) { activeGroup = group; filter.page = 1; }
    selectedId = currentSelected?.kind === 'item' ? currentSelected.data?.id : null;

    const allRows = mastery.query({
      group: activeGroup, status: filter.status, search: filter.search,
      sort: filter.sort, order: filter.order,
    });
    const totalPages = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
    filter.page = Math.min(filter.page, totalPages);
    const start = (filter.page - 1) * PAGE_SIZE;
    const pageRows = allRows.slice(start, start + PAGE_SIZE);

    const gStats = activeGroup === 'all' ? mastery.getStats() : (mastery.getGroupStats()[activeGroup] || { total: 0, built: 0, mastered: 0 });
    const title = groupLabel(activeGroup);

    el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑">
        <button type="button" data-bc='{"section":"overview"}'>日冕秘典</button><span>/</span>
        <button type="button" data-bc='{"section":"arsenal","arsenalGroup":"all"}'>军械库图鉴</button>
        ${activeGroup !== 'all' ? `<span>/</span><strong>${escapeHtml(title)}</strong>` : ''}
      </nav>
      <div class="page-head">
        <div>
          <h1>${escapeHtml(title)}</h1>
          <p class="page-head-sub">共 ${gStats.total} 件 · 已精通 ${gStats.mastered} · 已造 ${gStats.built} · 当前匹配 ${allRows.length} 件</p>
        </div>
        <div class="segmented" role="group" aria-label="切换视图">
          <button type="button" class="${filter.mode === 'table' ? 'active' : ''}" data-cat-mode="table">紧凑表格</button>
          <button type="button" class="${filter.mode === 'card' ? 'active' : ''}" data-cat-mode="card">图鉴卡片</button>
        </div>
      </div>

      <div class="toolbar">
        <input type="search" data-cat-search value="${escapeHtml(filter.search)}" placeholder="在「${escapeHtml(title)}」内筛选中英文名 / 类型…">
        <select data-cat-status aria-label="按精通状态筛选">
          <option value="all"${filter.status === 'all' ? ' selected' : ''}>全部状态</option>
          <option value="untouched"${filter.status === 'untouched' ? ' selected' : ''}>未做</option>
          <option value="built"${filter.status === 'built' ? ' selected' : ''}>已造未精通</option>
          <option value="mastered"${filter.status === 'mastered' ? ' selected' : ''}>已精通</option>
          <option value="notMastered"${filter.status === 'notMastered' ? ' selected' : ''}>未精通</option>
          <option value="needsDependency"${filter.status === 'needsDependency' ? ' selected' : ''}>有前置缺口</option>
          <option value="craftable"${filter.status === 'craftable' ? ' selected' : ''}>前置已齐可造</option>
        </select>
        <select data-cat-sort aria-label="排序字段">
          <option value="name"${filter.sort === 'name' ? ' selected' : ''}>按名称</option>
          <option value="mr"${filter.sort === 'mr' ? ' selected' : ''}>按段位 MR</option>
          <option value="points"${filter.sort === 'points' ? ' selected' : ''}>按精通点</option>
          <option value="state"${filter.sort === 'state' ? ' selected' : ''}>按完成态</option>
          <option value="dependencies"${filter.sort === 'dependencies' ? ' selected' : ''}>按前置数</option>
        </select>
        <button type="button" class="btn" data-cat-order>${filter.order === 'asc' ? '升序 ↑' : '降序 ↓'}</button>
      </div>

      <section class="wiki-card">
        ${filter.mode === 'table' ? `
          <div class="table-wrap"><table class="wiki-table">
            <thead><tr><th>状态</th><th>装备</th><th>类型</th><th class="num-col">MR</th><th class="num-col">精通点</th><th>来源与依赖</th></tr></thead>
            <tbody>${renderRows(pageRows)}</tbody>
          </table></div>` : `<div class="wiki-card-body">${renderCards(pageRows)}</div>`}
        <div class="pager-bar">
          <span>显示第 ${allRows.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, allRows.length)} / ${allRows.length} 条</span>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn" data-cat-page="${filter.page - 1}"${filter.page <= 1 ? ' disabled' : ''}>上一页</button>
            <span class="mono" style="line-height:32px">${filter.page}/${totalPages}</span>
            <button type="button" class="btn" data-cat-page="${filter.page + 1}"${filter.page >= totalPages ? ' disabled' : ''}>下一页</button>
          </div>
        </div>
      </section>`;

    el.querySelectorAll('img[data-item-id]').forEach((img) => {
      const it = mastery.byId.get(img.dataset.itemId);
      if (it) assets.attachFallback(img, it);
    });
  }

  function handleClick(ev) {
    const bc = ev.target.closest('[data-bc]')?.dataset.bc;
    if (bc) { try { onNavigate(JSON.parse(bc)); } catch { /* ignore */ } return; }
    const cycleId = ev.target.closest('[data-cycle-item]')?.dataset.cycleItem;
    if (cycleId) { ev.stopPropagation(); onCycleState(cycleId); return; }
    const mode = ev.target.closest('[data-cat-mode]')?.dataset.catMode;
    if (mode) { filter.mode = mode; render(activeGroup, selectedId ? { kind: 'item', data: mastery.byId.get(selectedId) } : null); return; }
    if (ev.target.closest('[data-cat-order]')) { filter.order = filter.order === 'asc' ? 'desc' : 'asc'; render(activeGroup, selectedId ? { kind: 'item', data: mastery.byId.get(selectedId) } : null); return; }
    const pageBtn = ev.target.closest('[data-cat-page]');
    if (pageBtn && !pageBtn.disabled) { filter.page = Math.max(1, Number(pageBtn.dataset.catPage)); render(activeGroup, selectedId ? { kind: 'item', data: mastery.byId.get(selectedId) } : null); return; }
    const rowId = ev.target.closest('[data-row-item]')?.dataset.rowItem;
    if (rowId) onSelectItem(rowId);
  }

  function handleInput(ev) {
    if (ev.target.matches('[data-cat-search]')) {
      filter.search = ev.target.value;
      filter.page = 1;
      const pos = ev.target.selectionStart;
      render(activeGroup, selectedId ? { kind: 'item', data: mastery.byId.get(selectedId) } : null);
      const next = el.querySelector('[data-cat-search]');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    }
  }

  function handleChange(ev) {
    if (ev.target.matches('[data-cat-status]')) { filter.status = ev.target.value; filter.page = 1; render(activeGroup, selectedId ? { kind: 'item', data: mastery.byId.get(selectedId) } : null); }
    if (ev.target.matches('[data-cat-sort]')) { filter.sort = ev.target.value; filter.page = 1; render(activeGroup, selectedId ? { kind: 'item', data: mastery.byId.get(selectedId) } : null); }
  }

  return { render, handleClick, handleInput, handleChange };
}
