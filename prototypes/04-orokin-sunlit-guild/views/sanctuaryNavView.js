const HALL_ITEMS = [
  {
    id: 'journey',
    title: '启程殿',
    sub: '任务与开图',
    icon: '<path d="M12 3l2.6 5.4L20 9.2l-4 3.9.9 5.5L12 16l-4.9 2.6.9-5.5-4-3.9 5.4-.8z"/>',
  },
  {
    id: 'foundry',
    title: '铸造殿',
    sub: '军械库精通',
    icon: '<path d="M12 2L4 6v6c0 5.1 3.4 9.5 8 10.8 4.6-1.3 8-5.7 8-10.8V6l-8-4z"/><path d="M9 12l2 2 4-4"/>',
  },
  {
    id: 'bazaar',
    title: '虚空市集',
    sub: '垃圾与巴罗',
    icon: '<polygon points="12 2 21 9 12 22 3 9 12 2"/><line x1="3" y1="9" x2="21" y2="9"/>',
  },
  {
    id: 'observatory',
    title: '星象厅',
    sub: '时钟与周常',
    icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="1.5"/>',
  },
  {
    id: 'gallery',
    title: '典藏馆',
    sub: '3D与配卡',
    icon: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  },
];

export function createSanctuaryNavView(deps) {
  const { quests, mastery, market, weekly, assets, utils, onSelectHall } = deps;
  const esc = utils.escapeHtml;

  function badgeFor(id) {
    if (id === 'journey') {
      const qs = quests.getStats();
      return `${qs.done}/${qs.total}`;
    }
    if (id === 'foundry') {
      const ms = mastery.getStats();
      return `${ms.mastered}/${ms.total}`;
    }
    if (id === 'bazaar') {
      const rate = market.suggestedRate(market.getJunkSnapshot());
      return rate ? `${utils.formatNumber(rate, 1)}杜/P` : '行情';
    }
    if (id === 'observatory') {
      const ws = weekly.getSnapshot();
      return `${ws.completed}/${ws.total}`;
    }
    return `${assets.get3dCatalog().length}件3D`;
  }

  function render(navEl, activeHall) {
    navEl.innerHTML = HALL_ITEMS.map((hall) => `
      <button
        type="button"
        class="hall-tab ${activeHall === hall.id ? 'is-active' : ''}"
        data-hall-id="${esc(hall.id)}"
        aria-current="${activeHall === hall.id ? 'page' : 'false'}"
      >
        <svg class="hall-tab-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          ${hall.icon}
        </svg>
        <span class="hall-tab-copy">
          <span class="hall-tab-title">${esc(hall.title)}</span>
          <span class="hall-tab-sub">${esc(hall.sub)}</span>
        </span>
        <span class="hall-badge mono">${esc(badgeFor(hall.id))}</span>
      </button>
    `).join('');

    navEl.onclick = (event) => {
      const btn = event.target.closest('[data-hall-id]');
      if (btn) onSelectHall(btn.dataset.hallId);
    };
  }

  return { render };
}
