const PAGE_SIZE = 72;
const STATE_LABELS = ['未做', '已造', '精通'];

export function createFoundryHallView(deps) {
  const { mastery, assets, utils, drawerHost, onStateChanged } = deps;
  const esc = utils.escapeHtml;
  const state = { group: 'all', status: 'all', search: '', sort: 'name', order: 'asc', limit: PAGE_SIZE };
  let activeDrawerId = null;

  function renderDepTree(node, depth = 0) {
    if (!node || !node.children?.length) {
      return depth === 0 ? '<p class="quest-desc">无前置武器材料，可直接于铸造厂打造。</p>' : '';
    }
    return `<div class="dep-branch">${node.children.map((child) => {
      const done = child.state >= 1;
      const qty = child.count > 1 ? ` ×${child.count}` : '';
      return `<div><button type="button" class="dep-node ${done ? 'is-done' : ''}" data-drawer-jump="${esc(child.item?.id || '')}"><span>${done ? '✓' : '○'}</span><span>${esc(child.item?.name || '未知材料')}${qty}</span><span class="mono" style="opacity:0.75">(${STATE_LABELS[child.state] || '未做'})</span></button>${child.children?.length && !child.cyclic ? `<div style="margin-top:6px">${renderDepTree(child, depth + 1)}</div>` : ''}</div>`;
    }).join('')}</div>`;
  }

  function closeDrawer() {
    activeDrawerId = null;
    if (drawerHost) { drawerHost.hidden = true; drawerHost.innerHTML = ''; }
  }

  function renderDrawer() {
    if (!drawerHost || !activeDrawerId) return closeDrawer();
    const item = mastery.byId.get(activeDrawerId);
    if (!item) return closeDrawer();
    const st = mastery.getState(item.id);
    const tree = mastery.getDependencyTree(item.id);
    const usedFor = mastery.getUsedFor(item.id);
    const wikiZh = utils.safeUrl(item.wikiZh);
    const wikiEn = utils.safeUrl(item.wiki);
    const relics = Array.isArray(item.relics) ? item.relics.slice(0, 12) : [];

    drawerHost.hidden = false;
    drawerHost.innerHTML = `
      <aside class="drawer-panel" role="dialog" aria-modal="true" aria-label="${esc(item.name)} 详情">
        <div class="drawer-top">
          <div class="drawer-item-head">
            <img class="drawer-thumb" id="drawerItemImg" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" />
            <div>
              <div class="section-kicker">${esc(item.type || item.group)}</div>
              <h3 class="section-title" style="font-size:21px">${esc(item.name)}</h3>
              <div class="quest-en">${esc(item.en)} · <span class="mono">MR ${Number(item.mr || 0)}</span> · <span class="mono">${utils.formatNumber(item.points)} pts</span></div>
            </div>
          </div>
          <button type="button" class="btn-outline" id="closeDrawerBtn">关闭</button>
        </div>

        <div class="state-seg" role="group" aria-label="精通状态选择">
          ${STATE_LABELS.map((lbl, idx) => `<button type="button" class="seg-btn ${st === idx ? `is-on-${idx}` : ''}" data-drawer-state="${idx}">${lbl}</button>`).join('')}
        </div>

        ${item.desc ? `<p class="quest-desc">${esc(item.desc)}</p>` : ''}

        <div class="marble-panel" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div><div class="plaque-label">获取来源</div><div style="font-weight:600;font-size:13px">${esc((item.src || []).join(' / ') || (item.prime ? '虚空遗物' : '星图 / 氏族'))}</div></div>
          <div><div class="plaque-label">铸造 / 商城参考</div><div class="mono" style="font-weight:600;font-size:13px">${item.build ? `${utils.formatNumber(item.build)} 星币` : '—'}${item.market ? ` · ${item.market}P` : ''}</div></div>
          ${item.acq ? `<div style="grid-column:1/-1"><div class="plaque-label">获取与掉落途径</div><div style="font-size:12.5px;color:var(--ink-bronze)">${esc(item.acq)}</div></div>` : ''}
        </div>

        ${relics.length ? `<div><div class="plaque-label" style="margin-bottom:6px">关联虚空遗物 ${item.vaulted ? '(已入库)' : ''}</div><div class="toolbar-row" style="gap:6px">${relics.map((r) => `<span class="tag-pill mono">${esc(r[0])} ${esc(r[1])}</span>`).join('')}</div></div>` : ''}

        <div>
          <div class="section-kicker" style="margin-bottom:6px">CRAFTING DEPENDENCIES · 制作依赖树</div>
          ${renderDepTree(tree)}
        </div>

        <div>
          <div class="section-kicker" style="margin-bottom:6px">USED FOR CRAFTING · 用于制作反查</div>
          ${usedFor.length
            ? `<p class="quest-en" style="margin:0 0 8px">该装备是以下武器的前置材料，建议先升满精通再消耗：</p>
               <div class="toolbar-row" style="gap:6px">${usedFor.map((u) => `<button type="button" class="dep-node ${u.state === 2 ? 'is-done' : ''}" data-drawer-jump="${esc(u.item.id)}">${esc(u.item.name)}${u.count > 1 ? ` ×${u.count}` : ''} (${STATE_LABELS[u.state] || '未做'})</button>`).join('')}</div>`
            : '<p class="quest-desc">暂无其他装备需要消耗此武器作为制作材料。</p>'}
        </div>

        <div class="toolbar-row" style="margin-top:auto;padding-top:12px;border-top:1px dashed var(--gold-line);justify-content:flex-end">
          ${wikiZh ? `<a class="btn-outline" href="${esc(wikiZh)}" target="_blank" rel="noopener noreferrer">灰机中文维基 ↗</a>` : ''}
          ${wikiEn ? `<a class="btn-outline" href="${esc(wikiEn)}" target="_blank" rel="noopener noreferrer">Warframe Wiki ↗</a>` : ''}
        </div>
      </aside>`;

    const img = drawerHost.querySelector('#drawerItemImg');
    if (img) assets.attachFallback(img, item);
  }

  drawerHost?.addEventListener('click', (event) => {
    if (event.target === drawerHost || event.target.closest('#closeDrawerBtn')) return closeDrawer();
    const stBtn = event.target.closest('[data-drawer-state]');
    if (stBtn && activeDrawerId) {
      mastery.setState(activeDrawerId, Number(stBtn.dataset.drawerState));
      onStateChanged();
      return renderDrawer();
    }
    const jump = event.target.closest('[data-drawer-jump]');
    if (jump && jump.dataset.drawerJump) {
      activeDrawerId = jump.dataset.drawerJump;
      renderDrawer();
    }
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && activeDrawerId) closeDrawer(); });

  function renderCard(item) {
    const st = mastery.getState(item.id);
    const missing = mastery.getMissingDependencies(item.id);
    return `
      <article class="item-card state-${st}">
        <div class="item-main-hit" data-open-drawer="${esc(item.id)}">
          <img class="item-thumb" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" loading="lazy" data-foundry-img="${esc(item.id)}" />
          <div class="item-info">
            <div class="item-title" title="${esc(item.name)}">${esc(item.name)}</div>
            <div class="item-meta">
              <span class="mono">MR ${Number(item.mr || 0)}</span>
              <span class="mono">${utils.formatNumber(item.points)}pts</span>
              ${item.prime ? '<span class="tag-pill tag-gold">Prime</span>' : ''}
              ${item.vaulted ? '<span class="tag-pill tag-terra">入库</span>' : ''}
            </div>
            ${missing.length ? `<div class="item-meta" style="color:var(--terracotta)">缺前置材料 ${missing.length} 项</div>` : ''}
          </div>
        </div>
        <button type="button" class="state-cycle-btn is-s${st}" data-cycle-id="${esc(item.id)}" title="点击循环切换 未做 / 已造 / 精通">${STATE_LABELS[st]}</button>
      </article>`;
  }

  function render(rootEl) {
    const stats = mastery.getStats();
    const gStats = mastery.getGroupStats();
    const rows = mastery.query({ group: state.group, status: state.status, search: state.search, sort: state.sort, order: state.order });
    const visible = rows.slice(0, state.limit);
    const pct = stats.total ? ((stats.mastered / stats.total) * 100).toFixed(1) : '0.0';

    const chips = [
      `<button type="button" class="chip-btn ${state.group === 'all' ? 'is-active' : ''}" data-group="all">全部军械 (${stats.total})</button>`,
      ...mastery.groups.map((g) => {
        const gs = gStats[g.k] || { mastered: 0, total: 0 };
        return `<button type="button" class="chip-btn ${state.group === g.k ? 'is-active' : ''}" data-group="${esc(g.k)}">${esc(g.n)} <span class="mono">${gs.mastered}/${gs.total}</span></button>`;
      }),
    ].join('');

    rootEl.innerHTML = `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">HALL II · OROKIN FOUNDRY ARCHIVE</div>
            <h2 class="section-title">铸造殿 · 军械库精通与依赖档案</h2>
            <p class="section-desc">点击右侧徽章循环切换「未做 / 已造 / 精通」；点击装备展开侧滑典藏抽屉查看制作依赖树与反查。</p>
          </div>
          <div class="toolbar-row">
            <span class="tag-pill tag-gold mono">${esc(stats.mrLabel)} · 精通 ${stats.mastered}/${stats.total} (${pct}%)</span>
            <span class="tag-pill tag-indigo mono">距下段位 ${utils.formatNumber(stats.nextMrRemaining)} pts</span>
          </div>
        </div>
        <div class="gold-track" style="margin-bottom:16px"><div class="gold-fill" style="width:${pct}%"></div></div>
        <div class="marble-panel" style="display:flex;flex-direction:column;gap:12px;margin-bottom:18px">
          <div class="toolbar-row">${chips}</div>
          <div class="toolbar-row">
            <input type="search" id="foundrySearch" class="field-input field-search" placeholder="搜索 824 件装备的中英文名、分类或持有者…" value="${esc(state.search)}" />
            <select id="foundryStatus" class="field-select" aria-label="按精通状态筛选">
              <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
              <option value="untouched" ${state.status === 'untouched' ? 'selected' : ''}>未做</option>
              <option value="built" ${state.status === 'built' ? 'selected' : ''}>已造未精通</option>
              <option value="mastered" ${state.status === 'mastered' ? 'selected' : ''}>已精通</option>
              <option value="notMastered" ${state.status === 'notMastered' ? 'selected' : ''}>未精通</option>
              <option value="craftable" ${state.status === 'craftable' ? 'selected' : ''}>无前置可直造</option>
              <option value="needsDependency" ${state.status === 'needsDependency' ? 'selected' : ''}>缺少前置材料</option>
            </select>
            <select id="foundrySort" class="field-select" aria-label="排序字段">
              <option value="name" ${state.sort === 'name' ? 'selected' : ''}>按名称</option>
              <option value="mr" ${state.sort === 'mr' ? 'selected' : ''}>按段位需求</option>
              <option value="points" ${state.sort === 'points' ? 'selected' : ''}>按精通点数</option>
              <option value="state" ${state.sort === 'state' ? 'selected' : ''}>按完成状态</option>
              <option value="dependencies" ${state.sort === 'dependencies' ? 'selected' : ''}>按前置数量</option>
            </select>
            <button type="button" class="btn-outline" id="foundryOrderBtn">${state.order === 'asc' ? '升序 ↑' : '降序 ↓'}</button>
            <span class="quest-en mono">匹配 ${rows.length} 件</span>
          </div>
        </div>
        <div class="foundry-grid">${visible.map(renderCard).join('') || '<div class="empty-note">未找到符合条件的军械装备。</div>'}</div>
        ${rows.length > visible.length ? `<div class="load-more-row"><button type="button" class="btn-gold" id="foundryMoreBtn">继续展开 (${visible.length} / ${rows.length})</button><button type="button" class="btn-outline" id="foundryAllBtn">显示全部</button></div>` : ''}
      </section>`;

    rootEl.querySelectorAll('img[data-foundry-img]').forEach((img) => {
      assets.attachFallback(img, mastery.byId.get(img.dataset.foundryImg) || img.alt);
    });
    const searchEl = rootEl.querySelector('#foundrySearch');
    const onSearch = utils.debounce((val) => {
      state.search = val; state.limit = PAGE_SIZE; render(rootEl);
      const next = rootEl.querySelector('#foundrySearch');
      if (next) { next.focus(); next.setSelectionRange(val.length, val.length); }
    }, 180);
    searchEl?.addEventListener('input', (e) => onSearch(e.target.value));
    rootEl.querySelector('#foundryStatus')?.addEventListener('change', (e) => { state.status = e.target.value; state.limit = PAGE_SIZE; render(rootEl); });
    rootEl.querySelector('#foundrySort')?.addEventListener('change', (e) => { state.sort = e.target.value; render(rootEl); });

    rootEl.onclick = (event) => {
      const gBtn = event.target.closest('[data-group]');
      if (gBtn) { state.group = gBtn.dataset.group; state.limit = PAGE_SIZE; return render(rootEl); }
      const cyc = event.target.closest('[data-cycle-id]');
      if (cyc) { mastery.cycleState(cyc.dataset.cycleId); return onStateChanged(); }
      const openHit = event.target.closest('[data-open-drawer]');
      if (openHit) { activeDrawerId = openHit.dataset.openDrawer; return renderDrawer(); }
      if (event.target.closest('#foundryOrderBtn')) { state.order = state.order === 'asc' ? 'desc' : 'asc'; return render(rootEl); }
      if (event.target.closest('#foundryMoreBtn')) { state.limit += PAGE_SIZE; return render(rootEl); }
      if (event.target.closest('#foundryAllBtn')) { state.limit = rows.length; return render(rootEl); }
    };
  }

  return { render };
}
