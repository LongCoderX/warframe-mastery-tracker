const STATUS_LABELS = ['未做', '已造', '已精通'];
const STATUS_PILL = ['tag-pill tag-pill--terracotta', 'tag-pill tag-pill--amber', 'tag-pill tag-pill--olive'];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const trunc = (value, maxLen) => {
  const text = String(value ?? '');
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
};

function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      resolve();
    } catch (error) {
      reject(error);
    }
  });
}

export function createWeaponDepGraphView({ mastery, weaponGraph, utils, onOpenItem }) {
  const { escapeHtml, debounce } = utils;
  const state = {
    mode: 'mat',
    dimMastered: true,
    panelOpen: false,
    search: '',
    tx: 16,
    ty: 16,
    k: 0.78,
    inited: false,
    layout: null,
  };

  let hostEl = null;
  let hoveredId = null;
  let nodeEls = new Map();
  let linkEls = [];

  const getCanvas = () => hostEl?.querySelector('#dep-graph-canvas') || null;

  function applyTransform() {
    const root = hostEl?.querySelector('#dep-graph-root');
    if (root) {
      root.setAttribute('transform', `translate(${state.tx.toFixed(1)},${state.ty.toFixed(1)}) scale(${state.k.toFixed(3)})`);
    }
    const pct = hostEl?.querySelector('#dep-zoom-pct');
    if (pct) pct.textContent = `${Math.round(state.k * 100)}%`;
    const cv = getCanvas();
    if (cv) {
      cv.style.backgroundPosition = `${state.tx.toFixed(1)}px ${state.ty.toFixed(1)}px`;
      cv.style.backgroundSize = `${(26 * state.k).toFixed(1)}px ${(26 * state.k).toFixed(1)}px`;
    }
  }

  function zoomAt(mx, my, factor) {
    const nextK = clamp(state.k * factor, 0.2, 2.5);
    const ratio = nextK / state.k;
    state.tx = mx - (mx - state.tx) * ratio;
    state.ty = my - (my - state.ty) * ratio;
    state.k = nextK;
    applyTransform();
  }

  function fitCanvas() {
    const cv = getCanvas();
    const lay = state.layout;
    if (!cv || !lay) return;
    const w = cv.clientWidth || 800;
    const h = cv.clientHeight || 520;
    state.k = clamp(Math.min((w - 36) / lay.width, (h - 36) / lay.height), 0.2, 1.2);
    state.tx = (w - lay.width * state.k) / 2;
    state.ty = (h - lay.height * state.k) / 2;
    applyTransform();
  }

  function initPosition() {
    const cv = getCanvas();
    const lay = state.layout;
    if (!cv || !lay) return;
    const w = cv.clientWidth || 800;
    const h = cv.clientHeight || 520;
    const fitK = Math.min((w - 36) / lay.width, (h - 36) / lay.height);
    state.k = clamp(Math.max(fitK * 1.55, 0.68), 0.25, 1.1);
    const renderedW = lay.width * state.k;
    state.tx = renderedW < w ? (w - renderedW) / 2 : 16;
    state.ty = 16;
    applyTransform();
  }

  function handleZoomAction(action) {
    const cv = getCanvas();
    if (!cv) return;
    const cx = (cv.clientWidth || 800) / 2;
    const cy = (cv.clientHeight || 520) / 2;
    if (action === 'in') zoomAt(cx, cy, 1.25);
    else if (action === 'out') zoomAt(cx, cy, 0.8);
    else if (action === 'fit') fitCanvas();
    else if (action === 'reset') zoomAt(cx, cy, 1 / state.k);
  }

  function applySearchHighlight(focusFirst) {
    const terms = state.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let firstHit = null;
    let hitCount = 0;
    for (const [id, el] of nodeEls) {
      const item = mastery.byId.get(id);
      const hay = item ? `${item.name} ${item.en || ''}`.toLowerCase() : '';
      const matched = terms.length > 0 && terms.every((t) => hay.includes(t));
      el.classList.toggle('is-hl', matched);
      if (matched) {
        hitCount += 1;
        if (!firstHit) firstHit = id;
      }
    }
    const hint = hostEl?.querySelector('#dep-search-count');
    if (hint) {
      hint.textContent = terms.length ? (hitCount ? `命中 ${hitCount} 节点` : '无匹配节点') : '';
    }
    if (!firstHit || !focusFirst) return;
    const cv = getCanvas();
    const pos = state.layout?.pos?.[firstHit];
    if (!cv || !pos) return;
    if (state.k < 0.72) state.k = 0.88;
    state.tx = cv.clientWidth / 2 - (pos.x + state.layout.nodeWidth / 2) * state.k;
    state.ty = cv.clientHeight / 2 - (pos.y + state.layout.nodeHeight / 2) * state.k;
    applyTransform();
  }

  function setHoverNode(id) {
    hoveredId = id;
    const cv = getCanvas();
    if (!cv) return;
    if (!id) {
      cv.classList.remove('has-hover');
      cv.querySelectorAll('.is-rel, .is-hov').forEach((el) => el.classList.remove('is-rel', 'is-hov'));
      return;
    }
    const related = weaponGraph.getRelatedIds(id);
    cv.classList.add('has-hover');
    for (const [nid, el] of nodeEls) {
      el.classList.toggle('is-rel', related.has(nid));
      el.classList.toggle('is-hov', nid === id);
    }
    for (const link of linkEls) {
      link.el.classList.toggle('is-rel', related.has(link.a) && related.has(link.b));
    }
  }

  function bindCanvasInteractions() {
    const cv = getCanvas();
    if (!cv) return;
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      setHoverNode(null);
      drag = {
        x: e.clientX,
        y: e.clientY,
        tx: state.tx,
        ty: state.ty,
        moved: false,
        node: e.target.closest?.('.dep-node') || null,
        pid: e.pointerId,
      };
      try { cv.setPointerCapture(e.pointerId); } catch {}
      cv.classList.add('is-grabbing');
    });

    cv.addEventListener('pointermove', (e) => {
      if (!drag) {
        const node = e.target.closest?.('.dep-node') || null;
        const id = node?.getAttribute('data-open-item') || null;
        if (id !== hoveredId) setHoverNode(id);
        return;
      }
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
      if (drag.moved) {
        state.tx = drag.tx + dx;
        state.ty = drag.ty + dy;
        applyTransform();
      }
    });

    cv.addEventListener('pointerleave', () => setHoverNode(null));

    const endDrag = (e) => {
      if (!drag) return;
      const prev = drag;
      drag = null;
      cv.classList.remove('is-grabbing');
      try { cv.releasePointerCapture(prev.pid); } catch {}
      if (!prev.moved && prev.node && e.type === 'pointerup') {
        const id = prev.node.getAttribute('data-open-item');
        if (id) onOpenItem?.(id);
      }
    };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = cv.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });
  }

  function renderMaterialPanel(mats, totalQty) {
    if (!mats.length) return '';
    const rowsHtml = mats.map((m) => {
      const name = m.item?.name || m.id;
      const en = m.item?.en && m.item.en !== name ? `<small>${escapeHtml(m.item.en)}</small>` : '';
      const usersHtml = m.users.map((u) => (
        `<button type="button" class="dep-mat-user" data-dep-open="${escapeHtml(u.id)}">${escapeHtml(u.item?.name || u.id)}${u.count > 1 ? ` ×${u.count}` : ''}</button>`
      )).join('、');
      return `
        <div class="dep-mat-row">
          <span class="dep-dot s${m.state}"></span>
          <button type="button" class="dep-mat-name" data-dep-open="${escapeHtml(m.id)}">${escapeHtml(name)}${en}</button>
          <span class="${STATUS_PILL[m.state] || 'tag-pill'}">${STATUS_LABELS[m.state] || '未做'}</span>
          <span class="dep-mat-qty" title="总需制作 ${m.qty} 把">×${m.qty}</span>
          <span class="dep-mat-used">用于 ${usersHtml}</span>
        </div>`;
    }).join('');
    return `
      <div class="paper-card dep-mat-panel" id="dep-mat-panel"${state.panelOpen ? '' : ' hidden'}>
        <div class="dep-mat-panel__head">
          <h3>材料武器制作清单 <span class="tag-pill tag-pill--amber">${mats.length} 种 · 共 ${totalQty} 把</span></h3>
          <p>按尚未制作的目标武器沿依赖链累加：每把材料武器可先水满再作材料，不重复计入。节点角标「共需 N」为总需数量，连线 ×N 为单件配方用量。</p>
        </div>
        <div class="dep-mat-list">${rowsHtml}</div>
      </div>`;
  }

  const onSearchInput = debounce((value) => {
    state.search = value;
    applySearchHighlight(true);
  }, 140);

  function render(containerEl) {
    hostEl = containerEl;
    if (!hostEl) return;

    const lay = (state.layout = weaponGraph.layoutGraph(state.mode));
    hoveredId = null;
    const need = weaponGraph.computeCraftNeed();
    const mats = weaponGraph.getMaterialList();
    const totalQty = mats.reduce((sum, entry) => sum + entry.qty, 0);
    const { nodeWidth: nw, nodeHeight: nh } = lay;

    const edgesHtml = lay.edges.map((e) => {
      const pa = lay.pos[e.a];
      const pb = lay.pos[e.b];
      const x1 = pa.x + nw;
      const y1 = pa.y + nh / 2;
      const x2 = pb.x;
      const y2 = pb.y + nh / 2;
      const mx = (x1 + x2) / 2;
      const d = `M${x1.toFixed(1)},${y1.toFixed(1)} C${mx.toFixed(1)},${y1.toFixed(1)} ${mx.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
      const dimCls = mastery.getState(e.prod) === 2 ? ' is-dim' : '';
      const attrs = `data-a="${escapeHtml(e.a)}" data-b="${escapeHtml(e.b)}"`;
      let badge = '';
      if (e.n > 1) {
        const lx = (x1 + x2) / 2;
        const ly = (y1 + y2) / 2;
        badge = `<g class="dep-edge-label${dimCls}" ${attrs} transform="translate(${lx.toFixed(1)},${ly.toFixed(1)})"><rect x="-15" y="-9.5" width="30" height="19" rx="9.5"/><text y="4" text-anchor="middle">×${e.n}</text></g>`;
      }
      return `<path class="dep-edge${e.n > 1 ? ' is-multi' : ''}${dimCls}" ${attrs} d="${d}"/>${badge}`;
    }).join('');

    const nodesHtml = lay.nodes.map((id) => {
      const item = mastery.byId.get(id);
      const st = mastery.getState(id);
      const p = lay.pos[id];
      const qty = need[id] || 0;
      const dimCls = st === 2 ? ' is-dim' : '';
      const needBadge = weaponGraph.isUsedAsMaterial(id) && qty > 0
        ? `<g class="dep-need-pill" transform="translate(${nw - 54},6)"><rect width="48" height="17" rx="8.5"/><text x="24" y="12" text-anchor="middle">共需 ${qty}</text></g>`
        : '';
      return `
        <g class="dep-node s${st}${dimCls}" data-open-item="${escapeHtml(id)}" transform="translate(${p.x},${p.y})">
          <rect class="dep-node__box" width="${nw}" height="${nh}" rx="10"/>
          <rect class="dep-node__accent" x="4" y="8" width="4" height="${nh - 16}" rx="2"/>
          <text class="dep-node__name" x="18" y="23">${escapeHtml(trunc(item?.name || id, 11))}</text>
          <text class="dep-node__en" x="18" y="40">${escapeHtml(trunc(item?.en || '', 26))}</text>
          ${needBadge}
        </g>`;
    }).join('');

    hostEl.innerHTML = `
      <div class="dep-graph-wrap">
        <div class="dep-toolbar">
          <div class="dep-seg" role="group" aria-label="依赖流向">
            <button type="button" class="dep-seg__btn${state.mode === 'mat' ? ' is-active' : ''}" data-dep-mode="mat" title="左侧为材料，右侧为成品">材料 → 成品</button>
            <button type="button" class="dep-seg__btn${state.mode === 'prod' ? ' is-active' : ''}" data-dep-mode="prod" title="左侧为成品，右侧为材料">成品 → 材料</button>
          </div>
          <label class="dep-chk"><input type="checkbox" id="dep-chk-dim"${state.dimMastered ? ' checked' : ''}> 淡化已精通</label>
          <div class="dep-search-box">
            <input type="search" class="search-input dep-search-input" id="dep-search-input" value="${escapeHtml(state.search)}" placeholder="搜索武器定位节点…">
            <span class="dep-search-count" id="dep-search-count"></span>
          </div>
          <div class="dep-toolbar__actions">
            ${mats.length ? `
              <button type="button" class="btn btn-sm ${state.panelOpen ? 'btn-amber' : ''}" data-dep-toggle-panel>${state.panelOpen ? '收起清单' : `制作清单 (${totalQty} 把)`}</button>
              <button type="button" class="btn btn-sm" data-dep-copy>复制清单</button>
            ` : '<span class="tag-pill tag-pill--olive">所需材料武器已全部完成</span>'}
          </div>
        </div>
        ${renderMaterialPanel(mats, totalQty)}
        <div class="dep-canvas-shell">
          <div class="dep-graph-canvas${state.dimMastered ? ' is-dim-done' : ''}" id="dep-graph-canvas">
            <svg width="100%" height="100%" aria-label="武器制作依赖图">
              <g id="dep-graph-root">
                <g class="dep-edges">${edgesHtml}</g>
                <g class="dep-nodes">${nodesHtml}</g>
              </g>
            </svg>
          </div>
          <div class="dep-hud-legend" aria-hidden="true">
            <span><i class="dep-dot s0"></i>未做</span>
            <span><i class="dep-dot s1"></i>已造</span>
            <span><i class="dep-dot s2"></i>已精通</span>
            <span class="dep-hud-sep"></span>
            <span class="dep-hud-note">悬停高亮整条依赖链 · 拖动平移 · 滚轮缩放 · 点击查看详情</span>
          </div>
          <div class="dep-zoom-bar" role="group" aria-label="画布缩放控制">
            <button type="button" data-dep-zoom="out" aria-label="缩小" title="缩小">−</button>
            <span id="dep-zoom-pct">${Math.round(state.k * 100)}%</span>
            <button type="button" data-dep-zoom="in" aria-label="放大" title="放大">＋</button>
            <button type="button" data-dep-zoom="fit" title="适应画布">适应</button>
            <button type="button" data-dep-zoom="reset" title="重置缩放">重置</button>
          </div>
        </div>
      </div>`;

    const cv = getCanvas();
    nodeEls = new Map();
    cv?.querySelectorAll('.dep-node').forEach((el) => nodeEls.set(el.getAttribute('data-open-item'), el));
    linkEls = [];
    cv?.querySelectorAll('.dep-edge, .dep-edge-label').forEach((el) => {
      linkEls.push({ el, a: el.getAttribute('data-a'), b: el.getAttribute('data-b') });
    });

    bindCanvasInteractions();
    applyTransform();
    if (!state.inited) {
      state.inited = true;
      requestAnimationFrame(() => initPosition());
    }
    if (state.search.trim()) applySearchHighlight(false);

    const searchInput = hostEl.querySelector('#dep-search-input');
    searchInput?.addEventListener('input', (e) => onSearchInput(e.target.value));
    searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        state.search = e.target.value;
        applySearchHighlight(true);
      }
    });

    hostEl.querySelector('#dep-chk-dim')?.addEventListener('change', (e) => {
      state.dimMastered = Boolean(e.target.checked);
      getCanvas()?.classList.toggle('is-dim-done', state.dimMastered);
    });

    hostEl.querySelector('.dep-graph-wrap')?.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-dep-mode]');
      if (modeBtn) {
        const nextMode = modeBtn.dataset.depMode;
        if (nextMode !== state.mode) {
          state.mode = nextMode;
          state.inited = false;
          render(hostEl);
        }
        return;
      }
      if (e.target.closest('[data-dep-toggle-panel]')) {
        state.panelOpen = !state.panelOpen;
        const panel = hostEl.querySelector('#dep-mat-panel');
        if (panel) panel.hidden = !state.panelOpen;
        const btn = hostEl.querySelector('[data-dep-toggle-panel]');
        if (btn) {
          btn.classList.toggle('btn-amber', state.panelOpen);
          btn.textContent = state.panelOpen ? '收起清单' : `制作清单 (${totalQty} 把)`;
        }
        return;
      }
      const copyBtn = e.target.closest('[data-dep-copy]');
      if (copyBtn) {
        const text = weaponGraph.formatMaterialChecklist(mats);
        copyToClipboard(text).then(() => {
          copyBtn.textContent = '已复制 ✓';
          setTimeout(() => { copyBtn.textContent = '复制清单'; }, 1800);
        }).catch(() => {
          copyBtn.textContent = '复制失败';
          setTimeout(() => { copyBtn.textContent = '复制清单'; }, 1800);
        });
        return;
      }
      const zoomBtn = e.target.closest('[data-dep-zoom]');
      if (zoomBtn) {
        handleZoomAction(zoomBtn.dataset.depZoom);
        return;
      }
      const openBtn = e.target.closest('[data-dep-open]');
      if (openBtn?.dataset.depOpen) {
        onOpenItem?.(openBtn.dataset.depOpen);
      }
    });
  }

  return { render };
}
