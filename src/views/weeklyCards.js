const MINI_CAT_LABELS = {
  all: '全部',
  shop: '商店',
  activity: '副本',
  limited: '限时',
};

export function renderMiniWeeklyPanel(snap, { activeCat = 'all', escapeHtml }) {
  const categories = Array.isArray(snap.categories) ? snap.categories : [];
  const filterTabs = [{ id: 'all', label: MINI_CAT_LABELS.all }, ...categories.map((c) => ({
    id: c.id,
    label: MINI_CAT_LABELS[c.id] || c.label,
  }))];
  const visibleTasks = activeCat === 'all'
    ? snap.tasks
    : snap.tasks.filter((t) => t.category === activeCat);

  const tabsHtml = filterTabs.map((tab) => {
    const count = tab.id === 'all'
      ? snap.tasks.length
      : snap.tasks.filter((t) => t.category === tab.id).length;
    return `<button type="button" class="filter-pill wk-mini-tab${activeCat === tab.id ? ' is-active' : ''}" data-front-wk-cat="${escapeHtml(tab.id)}">${escapeHtml(tab.label)} ${count}</button>`;
  }).join('');

  const rowsHtml = visibleTasks.map((t) => {
    const rewards = Array.isArray(t.rewards) ? t.rewards : [];
    const shown = rewards.slice(0, 4);
    const extra = rewards.length - shown.length;
    const rewardChips = shown.map((r) => `<span class="wk-reward-chip">${escapeHtml(r)}</span>`).join('')
      + (extra > 0 ? `<span class="wk-reward-chip wk-reward-chip--more">+${extra}</span>` : '');
    return `
      <label class="weekly-check wk-mini-card${t.done ? ' is-done' : ''}">
        <input type="checkbox" data-weekly-id="${escapeHtml(t.id)}" ${t.done ? 'checked' : ''}>
        <div class="wk-mini-card__body">
          <div class="wk-mini-card__head">
            <strong>${escapeHtml(t.title)}</strong>
            ${t.where ? `<span class="wk-where-tag">${escapeHtml(t.where)}</span>` : ''}
          </div>
          <div class="wk-kv wk-kv--mini">
            <span class="wk-label wk-label--do">做</span>
            <span class="wk-kv__text">${escapeHtml(t.todo)}</span>
          </div>
          <div class="wk-kv wk-kv--mini">
            <span class="wk-label wk-label--get">得</span>
            <div class="wk-rewards">${rewardChips}</div>
          </div>
        </div>
      </label>`;
  }).join('');

  const visibleCount = visibleTasks.length;

  return `
    <div class="side-panel__head">
      <div class="wk-mini-title">
        <h3>本周必做速勾</h3>
        <span class="tag-pill tag-pill--olive">${snap.completed}/${snap.total}</span>
      </div>
      <button type="button" class="btn btn-sm" data-goto="weekly">完整详情 →</button>
    </div>
    <div class="wk-filter-row wk-filter-row--mini">${tabsHtml}</div>
    <div class="weekly-mini-scroll-wrap">
      <div class="weekly-mini-list">${rowsHtml || '<div class="empty-note">当前分类暂无条目。</div>'}</div>
    </div>
    <div class="weekly-mini-foot">
      <span>滚轮上下翻阅 · 当前显示 ${visibleCount}/${snap.total} 项</span>
      <button type="button" class="weekly-mini-top-btn" data-weekly-scroll-top>回到顶部 ↑</button>
    </div>`;
}

export function renderFullWeeklyCard(task, { escapeHtml, isDetailOpen = false }) {
  const rewards = Array.isArray(task.rewards) ? task.rewards : [];
  const details = Array.isArray(task.details) ? task.details : [];
  const rewardsHtml = rewards.map((r, idx) => (
    `<span class="wk-reward-chip${idx === 0 ? ' wk-reward-chip--accent' : ''}">${escapeHtml(r)}</span>`
  )).join('');

  const detailsHtml = details.length
    ? `
      <details class="wk-details" data-wk-detail="${escapeHtml(task.id)}"${isDetailOpen ? ' open' : ''}>
        <summary>展开本周词条与详细奖励明细（${details.length} 组）</summary>
        <div class="wk-details__body">
          ${details.map((group) => `
            <div class="wk-detail-group">
              <h5>${escapeHtml(group.label)}</h5>
              <ul>${(group.items || []).map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
            </div>`).join('')}
        </div>
      </details>`
    : '';

  return `
    <article class="paper-card wk-card${task.done ? ' is-done' : ''}">
      <label class="wk-card__head">
        <input type="checkbox" data-wk-toggle="${escapeHtml(task.id)}" ${task.done ? 'checked' : ''}>
        <span class="wk-card__title">${escapeHtml(task.title)}</span>
        ${task.where ? `<span class="wk-where-tag">${escapeHtml(task.where)}</span>` : ''}
      </label>
      <div class="wk-kv">
        <span class="wk-label wk-label--do">要做</span>
        <div class="wk-kv__body">
          <div class="wk-kv__text">${escapeHtml(task.todo)}</div>
          ${task.note ? `<div class="wk-note">${escapeHtml(task.note)}</div>` : ''}
        </div>
      </div>
      <div class="wk-kv">
        <span class="wk-label wk-label--get">获得</span>
        <div class="wk-rewards">${rewardsHtml}</div>
      </div>
      ${detailsHtml}
    </article>`;
}
