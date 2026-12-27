const STATUS_META = {
  done: { label: '已完成', cls: 'is-olive' },
  ready: { label: '可开启', cls: '' },
  blocked: { label: '前置未解', cls: 'is-coral' },
};

export function createQuestBoardView(deps) {
  const { quests, utils, onStateChanged } = deps;
  const esc = utils.escapeHtml;

  const state = {
    arc: 'all',
    status: 'all',
    search: '',
  };

  function renderQuestCard(q) {
    const sm = STATUS_META[q.status] || STATUS_META.blocked;
    const wikiUrl = utils.safeUrl(q.wikiZh || q.wiki);
    const missingNames = (q.missingPrerequisites || [])
      .map((id) => quests.byId.get(id)?.name || id);
    const prereqNames = (q.prereqs || [])
      .map((id) => ({ id, name: quests.byId.get(id)?.name || id, done: quests.isDone(id) }));

    return `
      <article class="quest-card is-${esc(q.status)}">
        <div class="card-head">
          <div style="min-width:0">
            <div class="item-name">${esc(q.name)}</div>
            <div class="item-sub">${esc(q.en)} ${q.mr ? `· MR ${Number(q.mr)}` : ''}</div>
          </div>
          <span class="card-badge ${sm.cls}">${sm.label}</span>
        </div>

        <p style="margin:0;font-size:12.5px;color:var(--ink-secondary)">${esc(q.desc || q.start || '暂无说明')}</p>

        ${prereqNames.length ? `
          <div class="tag-list">
            ${prereqNames.map((p) => `<span class="tag-pill" style="${p.done ? 'background:var(--accent-olive-soft);color:var(--accent-olive)' : 'background:var(--accent-coral-soft);color:var(--accent-coral)'}">${p.done ? '✓' : '○'} ${esc(p.name)}</span>`).join('')}
          </div>` : ''}

        ${Array.isArray(q.rewards) && q.rewards.length ? `
          <div class="item-sub">奖励：${esc(q.rewards.slice(0, 3).join(' · '))}</div>` : ''}

        <div class="filter-row" style="margin-top:auto;padding-top:4px;justify-content:space-between">
          <div>
            ${q.status === 'done'
              ? `<button type="button" class="btn-ghost" data-uncomplete="${esc(q.id)}">撤销完成</button>`
              : `<button type="button" class="btn-primary" data-complete="${esc(q.id)}">${missingNames.length ? `连同 ${missingNames.length} 前置完成` : '标记完成'}</button>`}
          </div>
          ${wikiUrl ? `<a class="btn-ghost" href="${esc(wikiUrl)}" target="_blank" rel="noopener noreferrer">百科 ↗</a>` : ''}
        </div>
      </article>`;
  }

  function render(rootEl) {
    const stats = quests.getStats();
    const pct = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
    const nextMain = quests.nextMainQuest();
    const list = quests.list({ arc: state.arc, status: state.status, search: state.search });

    const arcChips = [
      `<button type="button" class="chip-tab ${state.arc === 'all' ? 'is-active' : ''}" data-arc="all">全部章节 (${stats.total})</button>`,
      ...quests.questArcs.map((a) => `
        <button type="button" class="chip-tab ${state.arc === a.k ? 'is-active' : ''}" data-arc="${esc(a.k)}">${esc(a.n)}</button>`),
    ].join('');

    rootEl.innerHTML = `
      <div class="view-header">
        <div>
          <div class="card-kicker">QUEST CODEX · ${stats.total} QUESTS</div>
          <h1 class="view-title">任务星图与前置链追踪</h1>
        </div>
        <div class="filter-row">
          <span class="pill mono">已完成 ${stats.done} / ${stats.total} (${pct}%)</span>
          <span class="pill mono">可开启 ${stats.ready}</span>
          ${nextMain ? `<button type="button" class="btn-primary" data-complete="${esc(nextMain.id)}">完成下一主线：${esc(nextMain.name)}</button>` : ''}
        </div>
      </div>

      <section class="toolbar-card">
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="filter-row">${arcChips}</div>
        <div class="filter-row">
          <input type="search" id="questSearch" class="input-field input-search" placeholder="搜索系列任务名称或剧情简介…" value="${esc(state.search)}" />
          <select id="questStatus" class="select-field" aria-label="任务状态过滤">
            <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
            <option value="ready" ${state.status === 'ready' ? 'selected' : ''}>当前可开启 (${stats.ready})</option>
            <option value="blocked" ${state.status === 'blocked' ? 'selected' : ''}>前置未解锁 (${stats.blocked})</option>
            <option value="done" ${state.status === 'done' ? 'selected' : ''}>已完成 (${stats.done})</option>
          </select>
          <span class="kpi-next-hint mono">显示 ${list.length} 项</span>
        </div>
      </section>

      <div class="quest-grid">
        ${list.map(renderQuestCard).join('') || '<div class="bento-card col-12">没有符合条件的任务。</div>'}
      </div>
    `;

    const searchEl = rootEl.querySelector('#questSearch');
    const onSearch = utils.debounce((v) => {
      state.search = v;
      render(rootEl);
      const next = rootEl.querySelector('#questSearch');
      if (next) { next.focus(); next.setSelectionRange(v.length, v.length); }
    }, 180);
    searchEl?.addEventListener('input', (e) => onSearch(e.target.value));
    rootEl.querySelector('#questStatus')?.addEventListener('change', (e) => {
      state.status = e.target.value; render(rootEl);
    });

    rootEl.onclick = (event) => {
      const arcBtn = event.target.closest('[data-arc]');
      if (arcBtn) { state.arc = arcBtn.dataset.arc; return render(rootEl); }
      const compBtn = event.target.closest('[data-complete]');
      if (compBtn) { quests.complete(compBtn.dataset.complete, { withPrerequisites: true }); return onStateChanged(); }
      const uncompBtn = event.target.closest('[data-uncomplete]');
      if (uncompBtn) { quests.uncomplete(uncompBtn.dataset.uncomplete); return onStateChanged(); }
    };
  }

  return { render };
}
