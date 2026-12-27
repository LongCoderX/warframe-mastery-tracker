export function createItemModalView(deps) {
  const { mastery, assets, utils, mountEl, onStateChanged } = deps;
  const esc = utils.escapeHtml;
  let activeId = null;

  function close() {
    activeId = null;
    mountEl.hidden = true;
    mountEl.innerHTML = '';
  }

  function renderTreeNodes(children = []) {
    if (!children.length) return '<span style="font-size:12.5px;color:var(--ink-muted)">无前置武器材料，可直接铸造。</span>';
    return `<div class="dep-list">${children.map((node) => {
      const done = node.state >= 1;
      const name = node.item?.name || '未知材料';
      return `<button type="button" class="dep-btn ${done ? 'is-done' : ''}" data-jump-item="${esc(node.item?.id || '')}">
        ${done ? '✓' : '○'} ${esc(name)}${node.count > 1 ? ` ×${node.count}` : ''}
      </button>`;
    }).join('')}</div>`;
  }

  function renderModal() {
    const item = mastery.byId.get(activeId);
    if (!item) return close();
    const st = mastery.getState(item.id);
    const tree = mastery.getDependencyTree(item.id);
    const usedFor = mastery.getUsedFor(item.id);
    const wikiZh = utils.safeUrl(item.wikiZh);
    const wikiEn = utils.safeUrl(item.wiki);
    const relics = Array.isArray(item.relics) ? item.relics.slice(0, 10) : [];

    mountEl.hidden = false;
    mountEl.innerHTML = `
      <div class="modal-panel" role="dialog" aria-modal="true" aria-label="${esc(item.name)}">
        <div class="card-head">
          <div style="display:flex;align-items:center;gap:12px;min-width:0">
            <img class="item-thumb" style="width:60px;height:60px" src="${esc(assets.resolveItemIcon(item))}" alt="${esc(item.name)}" id="modalItemImg" />
            <div style="min-width:0">
              <h2 class="card-title" style="font-size:19px;margin:0">${esc(item.name)}</h2>
              <div class="item-sub">
                <span>${esc(item.en)}</span>
                <span>·</span>
                <span>${esc(item.type || item.group)}</span>
                <span class="mono">MR ${Number(item.mr || 0)}</span>
                <span class="mono">${utils.formatNumber(item.points)} pts</span>
              </div>
            </div>
          </div>
          <button type="button" class="btn-ghost" id="closeModalBtn">关闭 ✕</button>
        </div>

        <div class="state-seg">
          <button type="button" class="seg-btn ${st === 0 ? 'is-on-0' : ''}" data-modal-state="0">未获取</button>
          <button type="button" class="seg-btn ${st === 1 ? 'is-on-1' : ''}" data-modal-state="1">已铸造</button>
          <button type="button" class="seg-btn ${st === 2 ? 'is-on-2' : ''}" data-modal-state="2">已精通</button>
        </div>

        ${item.desc ? `<p style="margin:0;font-size:13px;color:var(--ink-secondary)">${esc(item.desc)}</p>` : ''}

        <div class="baro-kpi-row">
          <div class="kpi-stat"><div class="kpi-stat-label">获取来源</div><div style="font-size:12.5px;font-weight:700;margin-top:2px">${esc((item.src || []).join(' / ') || (item.prime ? '虚空遗物' : '星图 / 氏族'))}</div></div>
          <div class="kpi-stat"><div class="kpi-stat-label">铸造 / 商城参考</div><div class="mono" style="font-size:12.5px;font-weight:700;margin-top:2px">${item.build ? `铸造 ${utils.formatNumber(item.build)} 星币` : '—'}${item.market ? ` · ${item.market} P` : ''}</div></div>
        </div>

        ${item.acq ? `<div class="kpi-stat"><div class="kpi-stat-label">掉落与获取详情</div><div style="font-size:12px;color:var(--ink-secondary);margin-top:4px">${esc(item.acq)}</div></div>` : ''}

        ${relics.length ? `
          <div>
            <div class="kpi-stat-label" style="margin-bottom:6px">关联虚空遗物 ${item.vaulted ? '(已入库)' : ''}</div>
            <div class="tag-list">${relics.map((r) => `<span class="tag-pill mono">${esc(r[0])} ${esc(r[1])}</span>`).join('')}</div>
          </div>` : ''}

        <div>
          <div class="kpi-stat-label" style="margin-bottom:6px">铸造前置武器依赖</div>
          ${renderTreeNodes(tree?.children)}
        </div>

        ${usedFor.length ? `
          <div>
            <div class="kpi-stat-label" style="margin-bottom:6px">作为其他武器铸造材料 (请先精通再消耗)</div>
            <div class="dep-list">${usedFor.map((u) => `
              <button type="button" class="dep-btn ${u.state === 2 ? 'is-done' : ''}" data-jump-item="${esc(u.item.id)}">
                ${esc(u.item.name)}${u.count > 1 ? ` ×${u.count}` : ''}
              </button>`).join('')}
            </div>
          </div>` : ''}

        <div class="filter-row" style="justify-content:flex-end;padding-top:4px;border-top:1px dashed var(--card-border)">
          ${wikiZh ? `<a class="btn-ghost" href="${esc(wikiZh)}" target="_blank" rel="noopener noreferrer">灰机中文维基 ↗</a>` : ''}
          ${wikiEn ? `<a class="btn-ghost" href="${esc(wikiEn)}" target="_blank" rel="noopener noreferrer">官方 Wiki ↗</a>` : ''}
        </div>
      </div>`;

    const imgEl = mountEl.querySelector('#modalItemImg');
    if (imgEl) assets.attachFallback(imgEl, item);
  }

  mountEl.addEventListener('click', (event) => {
    if (event.target === mountEl || event.target.closest('#closeModalBtn')) return close();
    const stBtn = event.target.closest('[data-modal-state]');
    if (stBtn && activeId) {
      mastery.setState(activeId, Number(stBtn.dataset.modalState));
      onStateChanged();
      return renderModal();
    }
    const jump = event.target.closest('[data-jump-item]');
    if (jump && jump.dataset.jumpItem) {
      activeId = jump.dataset.jumpItem;
      renderModal();
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && activeId) close();
  });

  return {
    open(itemId) {
      activeId = itemId;
      renderModal();
    },
    close,
  };
}
