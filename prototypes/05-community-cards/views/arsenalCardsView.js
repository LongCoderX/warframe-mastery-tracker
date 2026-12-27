const STATE_LABELS = ['未获取', '已铸造', '已精通'];
const PAGE_SIZE = 48;

export function createArsenalCardsView(deps) {
  const { mastery, assets, utils, modalHost, onStateChanged } = deps;
  const esc = utils.escapeHtml;
  const filter = { group: 'all', status: 'all', search: '', sort: 'name', order: 'asc', limit: PAGE_SIZE };
  let activeModalId = null;

  function renderDetailModal() {
    if (!modalHost) return;
    const item = mastery.byId.get(activeModalId);
    if (!item) { activeModalId = null; modalHost.hidden = true; modalHost.innerHTML = ''; return; }
    const st = mastery.getState(item.id);
    const tree = mastery.getDependencyTree(item.id);
    const usedFor = mastery.getUsedFor(item.id);
    const relics = Array.isArray(item.relics) ? item.relics.slice(0, 10) : [];
    const wikiZh = utils.safeUrl(item.wikiZh);
    const wikiEn = utils.safeUrl(item.wiki);
    const depsHtml = tree?.children?.length
      ? `<div class="tag-row">${tree.children.map((n) => `<button type="button" class="dep-btn ${n.state >= 1 ? 'is-done' : ''}" data-jump-item="${esc(n.item?.id || '')}">${n.state >= 1 ? '✓' : '○'} ${esc(n.item?.name || '未知材料')}${n.count > 1 ? ` ×${n.count}` : ''}</button>`).join('')}</div>`
      : '<div class="section-sub" style="margin:0">无前置武器依赖，可直接铸造。</div>';

    modalHost.hidden = false;
    modalHost.innerHTML = `
      <div class="modal-panel" role="dialog" aria-modal="true" aria-label="${esc(item.name)}">
        <div class="section-head" style="margin-bottom:0">
          <div style="display:flex;align-items:center;gap:12px;min-width:0">
            <img id="modalThumb" class="item-img" style="width:58px;height:58px" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" />
            <div style="min-width:0">
              <h2 class="section-title" style="margin:0">${esc(item.name)}</h2>
              <div class="section-sub" style="margin:2px 0 0">${esc(item.en)} · ${esc(item.type || item.group)} · <span class="mono">MR ${Number(item.mr || 0)}</span> · <span class="mono">${utils.formatNumber(item.points)} pts</span></div>
            </div>
          </div>
          <button type="button" class="btn-ghost" id="closeModalBtn">关闭 ✕</button>
        </div>
        <div class="seg-group">
          ${STATE_LABELS.map((lbl, idx) => `<button type="button" class="seg-btn ${st === idx ? `is-on-${idx}` : ''}" data-modal-state="${idx}">${lbl}</button>`).join('')}
        </div>
        ${item.desc ? `<p class="section-sub" style="margin:0">${esc(item.desc)}</p>` : ''}
        <div class="two-col-grid">
          <div class="info-box"><div class="section-kicker">获取来源</div><div style="font-size:13px;font-weight:700;margin-top:4px">${esc((item.src || []).join(' / ') || (item.prime ? '虚空遗物' : '星图 / 氏族'))}</div></div>
          <div class="info-box"><div class="section-kicker">铸造与商城参考</div><div class="mono" style="font-size:13px;font-weight:700;margin-top:4px">${item.build ? `${utils.formatNumber(item.build)} 星币` : '—'}${item.market ? ` · ${item.market}P` : ''}</div></div>
        </div>
        ${item.acq ? `<div class="info-box"><div class="section-kicker">掉落与获取途径</div><div class="section-sub" style="margin-top:4px">${esc(item.acq)}</div></div>` : ''}
        ${relics.length ? `<div><div class="section-kicker" style="margin-bottom:6px">关联虚空遗物 ${item.vaulted ? '(已入库)' : ''}</div><div class="tag-row">${relics.map((r) => `<span class="tag-chip mono">${esc(r[0])} ${esc(r[1])}</span>`).join('')}</div></div>` : ''}
        <div><div class="section-kicker" style="margin-bottom:6px">铸造前置武器依赖</div>${depsHtml}</div>
        ${usedFor.length ? `<div><div class="section-kicker" style="margin-bottom:6px">作为其他装备材料（建议先精通再消耗）</div><div class="tag-row">${usedFor.map((u) => `<button type="button" class="dep-btn ${u.state === 2 ? 'is-done' : ''}" data-jump-item="${esc(u.item.id)}">${esc(u.item.name)}${u.count > 1 ? ` ×${u.count}` : ''}</button>`).join('')}</div></div>` : ''}
        <div style="display:flex;justify-content:flex-end;gap:8px;border-top:1px dashed var(--border);padding-top:10px">
          ${wikiZh ? `<a class="btn-pill" href="${esc(wikiZh)}" target="_blank" rel="noopener noreferrer">灰机中文维基 ↗</a>` : ''}
          ${wikiEn ? `<a class="btn-ghost" href="${esc(wikiEn)}" target="_blank" rel="noopener noreferrer">官方 Wiki ↗</a>` : ''}
        </div>
      </div>`;
    const thumb = modalHost.querySelector('#modalThumb');
    if (thumb) assets.attachFallback(thumb, item);
  }

  modalHost?.addEventListener('click', (event) => {
    if (event.target === modalHost || event.target.closest('#closeModalBtn')) { activeModalId = null; return renderDetailModal(); }
    const stBtn = event.target.closest('[data-modal-state]');
    if (stBtn && activeModalId) { mastery.setState(activeModalId, Number(stBtn.dataset.modalState)); onStateChanged(); return renderDetailModal(); }
    const jump = event.target.closest('[data-jump-item]');
    if (jump?.dataset.jumpItem) { activeModalId = jump.dataset.jumpItem; renderDetailModal(); }
  });

  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && activeModalId) { activeModalId = null; renderDetailModal(); } });

  function render(mountEl) {
    const stats = mastery.getStats();
    const gStats = mastery.getGroupStats();
    const rows = mastery.query(filter);
    const visible = rows.slice(0, filter.limit);
    const groupChips = [
      `<button type="button" class="chip-btn ${filter.group === 'all' ? 'is-active' : ''}" data-group="all">全部 (${stats.total})</button>`,
      ...mastery.groups.map((g) => {
        const gs = gStats[g.k] || { mastered: 0, total: 0 };
        return `<button type="button" class="chip-btn ${filter.group === g.k ? 'is-active' : ''}" data-group="${esc(g.k)}">${esc(g.n)} <span class="mono">${gs.mastered}/${gs.total}</span></button>`;
      }),
    ].join('');

    const cardsHtml = visible.map((item) => {
      const st = mastery.getState(item.id);
      const missing = mastery.getMissingDependencies(item.id);
      return `
        <article class="card card-hover item-card">
          <div class="item-top" data-open-detail="${esc(item.id)}" style="cursor:pointer">
            <img class="item-img" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" data-fb-id="${esc(item.id)}" loading="lazy" />
            <div class="item-info">
              <div class="item-title">${esc(item.name)}</div>
              <div class="item-en">${esc(item.en)}</div>
              <div class="tag-row" style="margin-top:4px">
                <span class="badge badge-muted mono">MR ${Number(item.mr || 0)}</span>
                <span class="badge badge-amber mono">${utils.formatNumber(item.points)} pts</span>
                ${missing.length ? `<span class="badge badge-rose">缺 ${missing.length} 前置</span>` : ''}
              </div>
            </div>
          </div>
          <div class="item-foot">
            <button type="button" class="state-btn state-${st}" data-cycle-id="${esc(item.id)}">${STATE_LABELS[st]}</button>
            <button type="button" class="btn-ghost" style="padding:5px 11px" data-open-detail="${esc(item.id)}">详情 / 依赖</button>
          </div>
        </article>`;
    }).join('');

    mountEl.innerHTML = `
      <section class="card toolbar">
        <div class="section-head" style="margin-bottom:0">
          <div><div class="section-kicker">ARSENAL & MASTERY · ${stats.total} ITEMS</div><h1 class="section-title">军械库三态精通追踪</h1></div>
          <div class="tag-row">
            <span class="badge mono">${esc(stats.mrLabel)}</span>
            <span class="badge badge-green mono">精通 ${stats.mastered}</span>
            <span class="badge badge-amber mono">已造 ${stats.built}</span>
          </div>
        </div>
        <div class="filter-bar">
          <input type="search" id="arsenalSearch" class="input-box" placeholder="搜索中英文名称、武器类型或子分类…" value="${esc(filter.search)}" />
          <select id="arsenalStatus" class="select-box" aria-label="状态筛选">
            <option value="all" ${filter.status === 'all' ? 'selected' : ''}>全部状态</option>
            <option value="untouched" ${filter.status === 'untouched' ? 'selected' : ''}>未获取</option>
            <option value="built" ${filter.status === 'built' ? 'selected' : ''}>已铸造</option>
            <option value="mastered" ${filter.status === 'mastered' ? 'selected' : ''}>已精通</option>
            <option value="notMastered" ${filter.status === 'notMastered' ? 'selected' : ''}>未精通</option>
            <option value="needsDependency" ${filter.status === 'needsDependency' ? 'selected' : ''}>缺前置武器</option>
            <option value="craftable" ${filter.status === 'craftable' ? 'selected' : ''}>可直接铸造</option>
          </select>
          <select id="arsenalSort" class="select-box" aria-label="排序方式">
            <option value="name" ${filter.sort === 'name' ? 'selected' : ''}>按名称</option>
            <option value="mr" ${filter.sort === 'mr' ? 'selected' : ''}>按段位要求</option>
            <option value="points" ${filter.sort === 'points' ? 'selected' : ''}>按精通经验</option>
            <option value="state" ${filter.sort === 'state' ? 'selected' : ''}>按进度状态</option>
          </select>
        </div>
        <div class="tag-row">${groupChips}</div>
        <div class="section-sub" style="margin:0">匹配 <strong class="mono">${rows.length}</strong> 件装备 · 点击状态胶囊可循环切换（未获取 → 已铸造 → 已精通）</div>
      </section>
      <section class="arsenal-grid">${cardsHtml || '<div class="card" style="grid-column:1/-1">没有符合筛选条件的装备。</div>'}</section>
      ${rows.length > visible.length ? `<div style="text-align:center"><button type="button" class="btn-pill" id="loadMoreArsenal">加载更多（剩余 ${rows.length - visible.length} 件）</button></div>` : ''}`;

    mountEl.querySelectorAll('img[data-fb-id]').forEach((img) => {
      assets.attachFallback(img, mastery.byId.get(img.dataset.fbId) || 'SolRelay');
    });
    const onSearch = utils.debounce((val) => {
      filter.search = val; filter.limit = PAGE_SIZE; render(mountEl);
      const next = mountEl.querySelector('#arsenalSearch');
      if (next) { next.focus(); next.setSelectionRange(val.length, val.length); }
    }, 180);
    mountEl.querySelector('#arsenalSearch')?.addEventListener('input', (e) => onSearch(e.target.value));
    mountEl.querySelector('#arsenalStatus')?.addEventListener('change', (e) => { filter.status = e.target.value; filter.limit = PAGE_SIZE; render(mountEl); });
    mountEl.querySelector('#arsenalSort')?.addEventListener('change', (e) => { filter.sort = e.target.value; render(mountEl); });
    mountEl.onclick = (event) => {
      const grp = event.target.closest('[data-group]');
      if (grp) { filter.group = grp.dataset.group; filter.limit = PAGE_SIZE; return render(mountEl); }
      const cyc = event.target.closest('[data-cycle-id]');
      if (cyc) { mastery.cycleState(cyc.dataset.cycleId); return onStateChanged(); }
      const det = event.target.closest('[data-open-detail]');
      if (det) { activeModalId = det.dataset.openDetail; return renderDetailModal(); }
      if (event.target.closest('#loadMoreArsenal')) { filter.limit += PAGE_SIZE; render(mountEl); }
    };
  }

  return {
    render,
    setSearch(q) { filter.search = String(q || ''); filter.limit = PAGE_SIZE; },
    openDetail(itemId) { activeModalId = itemId; renderDetailModal(); },
  };
}
