const SVG = {
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6l7-3z"/></svg>',
  compass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/></svg>',
  coins: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/></svg>',
};

const QUEST_CATS = [
  { key: 'main', label: '主线剧情' },
  { key: 'side', label: '支线任务' },
  { key: 'warframe', label: '战甲系列' },
];

export function createTreeSidebarView({ el, mastery, quests, market, bounties, assets, utils, onNavigate }) {
  const { escapeHtml } = utils;
  const expanded = { arsenal: true, quests: true, market: true, guides: true };

  function questCatCounts() {
    const counts = { main: { d: 0, t: 0 }, side: { d: 0, t: 0 }, warframe: { d: 0, t: 0 } };
    for (const q of quests.quests) {
      const bucket = counts[q.cat];
      if (!bucket) continue;
      bucket.t += 1;
      if (quests.isDone(q.id)) bucket.d += 1;
    }
    return counts;
  }

  function renderBranch(key, title, icon, countText, isActive, navPayload, childrenHtml) {
    const open = expanded[key];
    return `
      <div class="tree-section">
        <div class="tree-node-row">
          <button type="button" class="tree-toggle" data-toggle="${key}" aria-expanded="${open}" aria-label="折叠或展开${escapeHtml(title)}">${SVG.chevron}</button>
          <button type="button" class="tree-link${isActive ? ' active' : ''}" data-nav='${escapeHtml(JSON.stringify(navPayload))}'>
            ${icon}
            <span class="tree-label">${escapeHtml(title)}</span>
            ${countText ? `<span class="tree-count">${escapeHtml(countText)}</span>` : ''}
          </button>
        </div>
        ${open ? `<div class="tree-children">${childrenHtml}</div>` : ''}
      </div>`;
  }

  function render(state) {
    const mStats = mastery.getStats();
    const gStats = mastery.getGroupStats();
    const qStats = quests.getStats();
    const qCats = questCatCounts();
    const junkTotal = market.getJunkSnapshot()?.items?.length || 0;
    const baroTotal = market.getBaroSnapshot()?.inventory?.length || 0;
    const bountyAlerts = bounties?.evaluate?.()?.totalAlerts || 0;
    const bountyJobs = bounties?.getSnapshot?.()?.totalJobs || 0;
    const modelsCount = assets.get3dCatalog().length;

    const arsenalChildren = [
      `<button type="button" class="tree-link tree-child-link${state.section === 'arsenal' && state.arsenalGroup === 'all' ? ' active' : ''}"
        data-nav='${escapeHtml(JSON.stringify({ section: 'arsenal', arsenalGroup: 'all' }))}'>
        <span class="tree-label">全部装备</span>
        <span class="tree-count">${mStats.mastered}/${mStats.total}</span>
      </button>`,
      ...mastery.groups.map((g) => {
        const gs = gStats[g.k] || { mastered: 0, total: 0 };
        const on = state.section === 'arsenal' && state.arsenalGroup === g.k;
        return `<button type="button" class="tree-link tree-child-link${on ? ' active' : ''}"
          data-nav='${escapeHtml(JSON.stringify({ section: 'arsenal', arsenalGroup: g.k }))}'>
          <span class="tree-label">${escapeHtml(g.n)}</span>
          <span class="tree-count">${gs.mastered}/${gs.total}</span>
        </button>`;
      }),
    ].join('');

    const questChildren = QUEST_CATS.map((c) => {
      const cc = qCats[c.key];
      const on = state.section === 'quests' && state.questCat === c.key;
      return `<button type="button" class="tree-link tree-child-link${on ? ' active' : ''}"
        data-nav='${escapeHtml(JSON.stringify({ section: 'quests', questCat: c.key }))}'>
        <span class="tree-label">${escapeHtml(c.label)}</span>
        <span class="tree-count">${cc.d}/${cc.t}</span>
      </button>`;
    }).join('');

    const marketChildren = [
      { tab: 'junk', label: '垃圾五档速查表', count: `${junkTotal}` },
      { tab: 'baro', label: '奸商汇率比价', count: `${baroTotal}` },
    ].map((m) => {
      const on = state.section === 'market' && state.marketTab === m.tab;
      return `<button type="button" class="tree-link tree-child-link${on ? ' active' : ''}"
        data-nav='${escapeHtml(JSON.stringify({ section: 'market', marketTab: m.tab }))}'>
        <span class="tree-label">${m.label}</span>
        <span class="tree-count">${m.count}</span>
      </button>`;
    }).join('');

    const guidesChildren = [
      { tab: 'builds', label: '战甲配卡表', count: '4' },
      { tab: 'roadmap', label: '萌新 5 阶段路线', count: '5' },
      { tab: 'models3d', label: '3D 器物三视图档案', count: `${modelsCount}` },
    ].map((g) => {
      const on = state.section === 'guides' && state.guidesTab === g.tab;
      return `<button type="button" class="tree-link tree-child-link${on ? ' active' : ''}"
        data-nav='${escapeHtml(JSON.stringify({ section: 'guides', guidesTab: g.tab }))}'>
        <span class="tree-label">${g.label}</span>
        <span class="tree-count">${g.count}</span>
      </button>`;
    }).join('');

    el.innerHTML = `
      <div class="tree-section">
        <div class="tree-node-row">
          <span class="tree-spacer"></span>
          <button type="button" class="tree-link${state.section === 'overview' ? ' active' : ''}"
            data-nav='{"section":"overview"}'>
            ${SVG.sun}
            <span class="tree-label">始源总览</span>
          </button>
        </div>
        <div class="tree-node-row">
          <span class="tree-spacer"></span>
          <button type="button" class="tree-link${state.section === 'bounties' ? ' active' : ''}"
            data-nav='{"section":"bounties"}'>
            ${SVG.compass}
            <span class="tree-label">全平原赏金监控</span>
            <span class="tree-count">${bountyAlerts ? `🔔 ${bountyAlerts}` : `${bountyJobs}`}</span>
          </button>
        </div>
      </div>
      ${renderBranch('arsenal', '军械库图鉴', SVG.shield, `${mStats.mastered}/${mStats.total}`,
        state.section === 'arsenal' && state.arsenalGroup === 'all',
        { section: 'arsenal', arsenalGroup: 'all' }, arsenalChildren)}
      ${renderBranch('quests', '任务与开图线', SVG.compass, `${qStats.done}/${qStats.total}`,
        state.section === 'quests' && state.questCat === 'all',
        { section: 'quests', questCat: 'all' }, questChildren)}
      ${renderBranch('market', 'Prime 经济与巴罗', SVG.coins, '',
        state.section === 'market',
        { section: 'market', marketTab: state.marketTab || 'junk' }, marketChildren)}
      ${renderBranch('guides', '配卡、贴士与 3D 档案', SVG.book, '',
        state.section === 'guides',
        { section: 'guides', guidesTab: state.guidesTab || 'builds' }, guidesChildren)}
      <div class="tree-footer-note">
        按 <span class="kbd-badge">/</span> 跨库检索全站资料；点击条目即在右侧展开档案卡，无需跳页。本地进度自动保存。
      </div>`;
  }

  let lastState = null;
  el.addEventListener('click', (ev) => {
    const toggleBtn = ev.target.closest('[data-toggle]');
    if (toggleBtn) {
      const k = toggleBtn.dataset.toggle;
      expanded[k] = !expanded[k];
      if (lastState) render(lastState);
      return;
    }
    const navBtn = ev.target.closest('[data-nav]');
    if (navBtn) {
      try { onNavigate(JSON.parse(navBtn.dataset.nav)); } catch { /* ignore */ }
    }
  });

  return {
    render(state) { lastState = state; render(state); },
  };
}
