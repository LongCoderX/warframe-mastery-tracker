const PAGE_STEP = 72;

export function createArsenalDeckView(deps) {
  const { mastery, assets, utils, onOpenItem, onStateChanged } = deps;
  const esc = utils.escapeHtml;

  const state = {
    group: 'all',
    status: 'all',
    search: '',
    sort: 'name',
    order: 'asc',
    limit: PAGE_STEP,
    notice: '',
  };

  function renderCard(item) {
    const st = mastery.getState(item.id);
    const missing = mastery.getMissingDependencies(item.id);
    const imgUrl = assets.resolveItemIcon(item);
    return `
      <article class="item-card state-${st}" data-item-card="${esc(item.id)}">
        <div class="item-top" data-open-item="${esc(item.id)}">
          <img class="item-thumb" src="${esc(imgUrl)}" alt="${esc(item.name)}" loading="lazy" data-item-img="${esc(item.id)}" />
          <div class="item-meta">
            <div class="item-name" title="${esc(item.name)}">${esc(item.name)}</div>
            <div class="item-sub">
              <span class="mono">MR ${Number(item.mr || 0)}</span>
              <span>·</span>
              <span class="mono">${utils.formatNumber(item.points)} pts</span>
              ${item.prime ? '<span class="tag-pill">Prime</span>' : ''}
              ${item.vaulted ? '<span class="tag-pill" style="color:var(--accent-coral);background:var(--accent-coral-soft)">入库</span>' : ''}
            </div>
            ${missing.length ? `<div class="item-sub" style="color:var(--accent-coral);margin-top:2px">缺前置材料 ${missing.length} 项</div>` : ''}
          </div>
        </div>
        <div class="state-seg" role="group" aria-label="${esc(item.name)} 进度状态">
          <button type="button" class="seg-btn ${st === 0 ? 'is-on-0' : ''}" data-set-state="0" data-item-id="${esc(item.id)}">未做</button>
          <button type="button" class="seg-btn ${st === 1 ? 'is-on-1' : ''}" data-set-state="1" data-item-id="${esc(item.id)}">已造</button>
          <button type="button" class="seg-btn ${st === 2 ? 'is-on-2' : ''}" data-set-state="2" data-item-id="${esc(item.id)}">精通</button>
        </div>
      </article>`;
  }

  function render(rootEl) {
    const stats = mastery.getStats();
    const groupStats = mastery.getGroupStats();
    const rows = mastery.query({
      group: state.group,
      status: state.status,
      search: state.search,
      sort: state.sort,
      order: state.order,
    });
    const visible = rows.slice(0, state.limit);
    const groupChips = [
      `<button type="button" class="chip-tab ${state.group === 'all' ? 'is-active' : ''}" data-group="all">全部 (${stats.total})</button>`,
      ...mastery.groups.map((g) => {
        const gs = groupStats[g.k] || { mastered: 0, total: 0 };
        return `<button type="button" class="chip-tab ${state.group === g.k ? 'is-active' : ''}" data-group="${esc(g.k)}">${esc(g.n)} <span class="mono">${gs.mastered}/${gs.total}</span></button>`;
      }),
    ].join('');

    rootEl.innerHTML = `
      <div class="view-header">
        <div>
          <div class="card-kicker">ARSENAL DECK · ${stats.total} ITEMS</div>
          <h1 class="view-title">军械库三态精通追踪</h1>
        </div>
        <div class="filter-row">
          <span class="pill mono">${esc(stats.mrLabel)} · 精通 ${stats.mastered}/${stats.total} · 已造 ${stats.built}</span>
          <button type="button" class="btn-ghost" id="exportMasteryBtn">导出进度</button>
          <label class="btn-ghost" style="cursor:pointer">导入 JSON<input type="file" id="importMasteryInput" accept=".json,application/json" hidden /></label>
        </div>
      </div>

      ${state.notice ? `<div class="toolbar-card" style="padding:10px 14px;color:var(--accent-copper-dark);font-size:13px">${esc(state.notice)}</div>` : ''}

      <section class="toolbar-card">
        <div class="filter-row">${groupChips}</div>
        <div class="filter-row">
          <input type="search" id="arsenalSearch" class="input-field input-search" placeholder="搜索中文/英文名、武器子类或持有者…" value="${esc(state.search)}" />
          <select id="arsenalStatus" class="select-field" aria-label="按状态筛选">
            <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
            <option value="untouched" ${state.status === 'untouched' ? 'selected' : ''}>未做</option>
            <option value="built" ${state.status === 'built' ? 'selected' : ''}>已造未精通</option>
            <option value="mastered" ${state.status === 'mastered' ? 'selected' : ''}>已精通</option>
            <option value="notMastered" ${state.status === 'notMastered' ? 'selected' : ''}>未精通</option>
            <option value="craftable" ${state.status === 'craftable' ? 'selected' : ''}>无前置可直造</option>
            <option value="needsDependency" ${state.status === 'needsDependency' ? 'selected' : ''}>缺少前置材料</option>
          </select>
          <select id="arsenalSort" class="select-field" aria-label="排序方式">
            <option value="name" ${state.sort === 'name' ? 'selected' : ''}>按名称</option>
            <option value="mr" ${state.sort === 'mr' ? 'selected' : ''}>按段位需求</option>
            <option value="points" ${state.sort === 'points' ? 'selected' : ''}>按精通点数</option>
            <option value="state" ${state.sort === 'state' ? 'selected' : ''}>按完成状态</option>
            <option value="dependencies" ${state.sort === 'dependencies' ? 'selected' : ''}>按前置数量</option>
          </select>
          <button type="button" class="btn-ghost" id="arsenalOrderBtn">${state.order === 'asc' ? '升序 ↑' : '降序 ↓'}</button>
          <span class="kpi-next-hint mono">匹配 ${rows.length} 件</span>
        </div>
      </section>

      <div class="arsenal-grid">${visible.map(renderCard).join('') || '<div class="bento-card col-12">没有匹配的装备，请调整筛选条件。</div>'}</div>

      ${rows.length > visible.length ? `
        <div class="load-more-bar">
          <button type="button" class="btn-primary" id="arsenalMoreBtn">加载更多 (已显示 ${visible.length} / ${rows.length})</button>
          <button type="button" class="btn-ghost" id="arsenalAllBtn">全部展开</button>
        </div>` : ''}
    `;

    rootEl.querySelectorAll('img[data-item-img]').forEach((img) => {
      const item = mastery.byId.get(img.dataset.itemImg);
      assets.attachFallback(img, item || img.alt);
    });

    const searchInput = rootEl.querySelector('#arsenalSearch');
    const onSearch = utils.debounce((val) => {
      state.search = val;
      state.limit = PAGE_STEP;
      render(rootEl);
      const nextInput = rootEl.querySelector('#arsenalSearch');
      if (nextInput) { nextInput.focus(); nextInput.setSelectionRange(val.length, val.length); }
    }, 180);
    searchInput?.addEventListener('input', (e) => onSearch(e.target.value));

    rootEl.querySelector('#arsenalStatus')?.addEventListener('change', (e) => {
      state.status = e.target.value; state.limit = PAGE_STEP; render(rootEl);
    });
    rootEl.querySelector('#arsenalSort')?.addEventListener('change', (e) => {
      state.sort = e.target.value; render(rootEl);
    });
    rootEl.querySelector('#importMasteryInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const res = mastery.importJSON(await file.text());
      state.notice = res.ok ? `已导入 ${res.imported} 件装备进度（忽略 ${res.skipped} 项）。` : `导入失败：${res.error}`;
      onStateChanged();
    });

    rootEl.onclick = (event) => {
      const gBtn = event.target.closest('[data-group]');
      if (gBtn) { state.group = gBtn.dataset.group; state.limit = PAGE_STEP; return render(rootEl); }
      const stBtn = event.target.closest('[data-set-state]');
      if (stBtn) { mastery.setState(stBtn.dataset.itemId, Number(stBtn.dataset.setState)); return onStateChanged(); }
      const openEl = event.target.closest('[data-open-item]');
      if (openEl) return onOpenItem(openEl.dataset.openItem);
      if (event.target.closest('#arsenalOrderBtn')) { state.order = state.order === 'asc' ? 'desc' : 'asc'; return render(rootEl); }
      if (event.target.closest('#arsenalMoreBtn')) { state.limit += PAGE_STEP; return render(rootEl); }
      if (event.target.closest('#arsenalAllBtn')) { state.limit = rows.length; return render(rootEl); }
      if (event.target.closest('#exportMasteryBtn')) {
        const blob = new Blob([mastery.exportJSON()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'solframe-mastery.json';
        a.click();
        URL.revokeObjectURL(a.href);
      }
    };
  }

  return { render };
}
