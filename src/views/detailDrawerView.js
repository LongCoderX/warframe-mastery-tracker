const STATE_OPTIONS = [
  { val: 0, label: '未做' },
  { val: 1, label: '已造' },
  { val: 2, label: '已精通' },
];

const STATE_CLASS = ['tag-pill', 'tag-pill tag-pill--amber', 'tag-pill tag-pill--olive'];

export function createDetailDrawerView({ rootEl, mastery, assets, utils, onMasteryChange }) {
  const { escapeHtml, safeUrl, formatNumber } = utils;
  let currentId = null;

  function close() {
    currentId = null;
    rootEl.classList.remove('is-open');
    rootEl.setAttribute('aria-hidden', 'true');
  }

  function render() {
    const item = currentId ? mastery.byId.get(currentId) : null;
    if (!item) return;

    const state = mastery.getState(item.id);
    const depTree = mastery.getDependencyTree(item.id);
    const deps = depTree?.children || [];
    const usedFor = mastery.getUsedFor(item.id);
    const wikiEn = safeUrl(item.wiki);
    const wikiZh = safeUrl(item.wikiZh);

    const stateBtns = STATE_OPTIONS.map((opt) => `
      <button type="button" class="btn btn-sm ${state === opt.val ? 'btn-primary' : ''}" data-drawer-state="${opt.val}">
        ${escapeHtml(opt.label)}
      </button>
    `).join('');

    const depsHtml = deps.length
      ? `<div class="dep-list">${deps.map((d) => `
          <button type="button" class="dep-row" data-drawer-jump="${escapeHtml(d.item?.id || '')}">
            <span><strong>${escapeHtml(d.item?.name || '未知装备')}</strong> × ${formatNumber(d.count || 1)}</span>
            <span class="${STATE_CLASS[d.state] || 'tag-pill'}">${STATE_OPTIONS[d.state]?.label || '未做'}</span>
          </button>
        `).join('')}</div>`
      : '<p style="margin:0;font-size:12.5px;color:var(--ink-muted);">无前置武器依赖，可直接制作。</p>';

    const usedHtml = usedFor.length
      ? `<div class="dep-list">${usedFor.map((u) => `
          <button type="button" class="dep-row" data-drawer-jump="${escapeHtml(u.item.id)}">
            <span><strong>${escapeHtml(u.item.name)}</strong>（需 × ${formatNumber(u.count)}）</span>
            <span class="${STATE_CLASS[u.state] || 'tag-pill'}">${STATE_OPTIONS[u.state]?.label || '未做'}</span>
          </button>
        `).join('')}</div>`
      : '<p style="margin:0;font-size:12.5px;color:var(--ink-muted);">未作为其他装备的制作材料。</p>';

    const costChips = [
      item.market ? `商城 ${formatNumber(item.market)} 白金` : '',
      item.bp ? `蓝图 ${formatNumber(item.bp)} 现金` : '',
      item.build ? `铸造 ${formatNumber(item.build)} 现金` : '',
      item.tradable ? '可交易' : '',
    ].filter(Boolean).map((c) => `<span class="tag-pill">${escapeHtml(c)}</span>`).join('');

    const sources = (item.src || []).map((s) => `<span class="tag-pill tag-pill--amber">${escapeHtml(s)}</span>`).join('');

    rootEl.innerHTML = `
      <div class="drawer-backdrop" data-drawer-close></div>
      <aside class="drawer-panel" role="dialog" aria-modal="true" aria-label="装备详情档案">
        <div class="drawer-head">
          <img class="drawer-art" id="drawer-art-img" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="${escapeHtml(item.name)}">
          <div style="flex:1;min-width:0;">
            <span class="section-kicker">${escapeHtml(item.type || item.group)}</span>
            <h3 style="margin:0;font-family:var(--font-serif);font-size:20px;line-height:1.25;">${escapeHtml(item.name)}</h3>
            <div style="font-size:12px;color:var(--ink-muted);margin:2px 0 8px;">${escapeHtml(item.en || '')}</div>
            <div class="pill-group">
              <span class="tag-pill">MR ${formatNumber(item.mr || 0)}</span>
              <span class="tag-pill tag-pill--amber">${formatNumber(item.points || 0)} 经验</span>
            </div>
          </div>
          <button type="button" class="btn btn-sm" data-drawer-close aria-label="关闭详情抽屉">✕</button>
        </div>

        <div class="drawer-body">
          <div class="drawer-section">
            <h4>精通状态管理</h4>
            <div class="pill-group">${stateBtns}</div>
          </div>

          ${item.desc ? `
            <div class="drawer-section">
              <h4>军械库档案</h4>
              <p style="margin:0;font-size:13px;color:var(--ink-soft);">${escapeHtml(item.desc)}</p>
            </div>
          ` : ''}

          <div class="drawer-section">
            <h4>获取方式与铸造费用</h4>
            ${sources ? `<div class="quest-rewards" style="margin-bottom:8px;">${sources}</div>` : ''}
            <p style="margin:0 0 8px;font-size:12.5px;color:var(--ink-soft);">${escapeHtml(item.acq || '请参考游戏内资料库或下方 Wiki 链接查看掉落表。')}</p>
            ${costChips ? `<div class="quest-rewards">${costChips}</div>` : ''}
          </div>

          <div class="drawer-section">
            <h4>制作依赖（需先铸造）</h4>
            ${depsHtml}
          </div>

          <div class="drawer-section">
            <h4>用于制作（切勿误卖）</h4>
            ${usedHtml}
          </div>

          <div class="drawer-section">
            <h4>外部百科链接</h4>
            <div class="pill-group">
              ${wikiZh ? `<a class="btn btn-sm btn-amber" href="${escapeHtml(wikiZh)}" target="_blank" rel="noopener noreferrer">灰机中文 Wiki ↗</a>` : ''}
              ${wikiEn ? `<a class="btn btn-sm" href="${escapeHtml(wikiEn)}" target="_blank" rel="noopener noreferrer">Official English Wiki ↗</a>` : ''}
              ${!wikiZh && !wikiEn ? '<span style="font-size:12px;color:var(--ink-muted);">暂无外链</span>' : ''}
            </div>
          </div>
        </div>
      </aside>
    `;

    const img = rootEl.querySelector('#drawer-art-img');
    if (img) assets.attachFallback(img, item);
  }

  function open(itemId) {
    if (!mastery.byId.has(itemId)) return;
    currentId = itemId;
    render();
    rootEl.classList.add('is-open');
    rootEl.setAttribute('aria-hidden', 'false');
  }

  rootEl.addEventListener('click', (event) => {
    if (event.target.closest('[data-drawer-close]')) {
      close();
      return;
    }
    const stateBtn = event.target.closest('[data-drawer-state]');
    if (stateBtn && currentId) {
      mastery.setState(currentId, Number(stateBtn.dataset.drawerState));
      onMasteryChange?.();
      render();
      return;
    }
    const jumpBtn = event.target.closest('[data-drawer-jump]');
    if (jumpBtn?.dataset.drawerJump) {
      open(jumpBtn.dataset.drawerJump);
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && currentId) close();
  });

  return { open, close };
}
