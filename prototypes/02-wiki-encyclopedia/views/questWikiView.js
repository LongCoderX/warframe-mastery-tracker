const CAT_LABELS = { all: '全部任务', main: '主线剧情', side: '支线任务', warframe: '战甲系列' };

export function createQuestWikiView({
  el, quests, utils, onSelectQuest, onToggleQuest, onNavigate,
}) {
  const { escapeHtml } = utils;
  const filter = { search: '', status: 'all' };
  let activeCat = 'all';
  let selectedId = null;

  function renderPrereqBadges(quest) {
    if (!quest.prereqs?.length) return '<span class="badge badge-neutral">无前置</span>';
    return quest.prereqs.map((pid) => {
      const p = quests.byId.get(pid);
      const done = quests.isDone(pid);
      const cls = done ? 'badge-done' : 'badge-warn';
      const label = p ? p.name : pid;
      return `<span class="badge ${cls}">${done ? '✓' : '○'} ${escapeHtml(label)}</span>`;
    }).join(' ');
  }

  function render(cat = 'all', currentSelected = null) {
    activeCat = cat;
    selectedId = currentSelected?.kind === 'quest' ? currentSelected.data?.id : null;
    const stats = quests.getStats();
    const rows = quests.list({ cat: activeCat, status: filter.status, search: filter.search });

    const byArc = new Map();
    for (const q of rows) {
      const k = q.arc || 'other';
      if (!byArc.has(k)) byArc.set(k, []);
      byArc.get(k).push(q);
    }

    const arcBlocks = quests.questArcs
      .filter((arc) => byArc.has(arc.k))
      .map((arc) => {
        const list = byArc.get(arc.k);
        const doneCount = list.filter((q) => q.status === 'done').length;
        return `<section class="wiki-card">
          <div class="wiki-card-head">
            <h2 class="wiki-card-title">${escapeHtml(arc.n)}</h2>
            <span class="badge badge-done mono">${doneCount}/${list.length}</span>
          </div>
          <div class="table-wrap"><table class="wiki-table">
            <thead><tr><th>操作</th><th>任务名称</th><th class="num-col">MR</th><th>前置依赖链</th><th>主要奖励</th></tr></thead>
            <tbody>
              ${list.map((q) => {
                const done = q.status === 'done';
                const sel = q.id === selectedId ? ' is-selected' : '';
                const btnCls = done ? 's-2' : q.status === 'ready' ? 's-1' : '';
                const btnTxt = done ? '已完成' : q.status === 'ready' ? '可完成' : '含前置完成';
                return `<tr class="clickable${sel}" data-row-quest="${escapeHtml(q.id)}">
                  <td><button type="button" class="state-btn ${btnCls}" data-toggle-quest="${escapeHtml(q.id)}" title="${done ? '撤销完成' : '勾选完成并自动补齐前置'}">${btnTxt}</button></td>
                  <td>
                    <div class="item-name-zh">${escapeHtml(q.name)}</div>
                    <div class="item-name-en">${escapeHtml(q.en || '')}</div>
                  </td>
                  <td class="num-col"><span class="badge badge-neutral mono">MR ${q.mr || 0}</span></td>
                  <td><div style="display:flex;gap:4px;flex-wrap:wrap">${renderPrereqBadges(q)}</div></td>
                  <td style="font-size:12px;color:var(--ink-muted)">${escapeHtml((q.rewards || []).slice(0, 2).join(' · ') || '—')}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table></div>
        </section>`;
      }).join('');

    el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑">
        <button type="button" data-qbc='{"section":"overview"}'>日冕秘典</button><span>/</span>
        <button type="button" data-qbc='{"section":"quests","questCat":"all"}'>任务与开图线</button>
        ${activeCat !== 'all' ? `<span>/</span><strong>${escapeHtml(CAT_LABELS[activeCat] || activeCat)}</strong>` : ''}
      </nav>
      <div class="page-head">
        <div>
          <h1>${escapeHtml(CAT_LABELS[activeCat] || '任务与开图线')}</h1>
          <p class="page-head-sub">共 ${stats.total} 项任务 · 已完成 ${stats.done} · 可接取 ${stats.ready} · 前置未满 ${stats.blocked} · 支持一键含前置完成</p>
        </div>
      </div>
      <div class="subtabs">
        ${Object.entries(CAT_LABELS).map(([k, lbl]) => `
          <button type="button" class="subtab-btn${activeCat === k ? ' active' : ''}" data-qcat="${k}">${lbl}</button>`).join('')}
      </div>
      <div class="toolbar">
        <input type="search" data-q-search value="${escapeHtml(filter.search)}" placeholder="搜索任务名称、英文名或简介…">
        <select data-q-status aria-label="按任务状态筛选">
          <option value="all"${filter.status === 'all' ? ' selected' : ''}>全部状态</option>
          <option value="ready"${filter.status === 'ready' ? ' selected' : ''}>当前可接取</option>
          <option value="done"${filter.status === 'done' ? ' selected' : ''}>已完成</option>
          <option value="blocked"${filter.status === 'blocked' ? ' selected' : ''}>前置未满</option>
        </select>
      </div>
      ${arcBlocks || '<div class="wiki-card"><div class="loading-state">当前条件下没有匹配的任务条目</div></div>'}`;
  }

  function handleClick(ev) {
    const bc = ev.target.closest('[data-qbc]')?.dataset.qbc;
    if (bc) { try { onNavigate(JSON.parse(bc)); } catch { /* ignore */ } return; }
    const cat = ev.target.closest('[data-qcat]')?.dataset.qcat;
    if (cat) { onNavigate({ section: 'quests', questCat: cat }); return; }
    const togId = ev.target.closest('[data-toggle-quest]')?.dataset.toggleQuest;
    if (togId) { ev.stopPropagation(); onToggleQuest(togId); return; }
    const rowId = ev.target.closest('[data-row-quest]')?.dataset.rowQuest;
    if (rowId) onSelectQuest(rowId);
  }

  function handleInput(ev) {
    if (ev.target.matches('[data-q-search]')) {
      filter.search = ev.target.value;
      const pos = ev.target.selectionStart;
      render(activeCat, selectedId ? { kind: 'quest', data: quests.byId.get(selectedId) } : null);
      const next = el.querySelector('[data-q-search]');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    }
  }

  function handleChange(ev) {
    if (ev.target.matches('[data-q-status]')) {
      filter.status = ev.target.value;
      render(activeCat, selectedId ? { kind: 'quest', data: quests.byId.get(selectedId) } : null);
    }
  }

  return { render, handleClick, handleInput, handleChange };
}
