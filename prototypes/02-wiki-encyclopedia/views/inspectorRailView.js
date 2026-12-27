const CYCLE_ICONS = { cetus: 'cetus-sun', vallis: 'vallis-thermia', cambion: 'deimos-wyrm', duviri: 'duviri-spiral' };
const STATE_LABELS = ['未做', '已造', '精通'];

export function createInspectorRailView({
  el, mastery, quests, weekly, worldState, assets, utils,
  onClear, onSelectItem, onSelectQuest, onToggleWeekly, onSetItemState, onCompleteQuest, onUncompleteQuest,
}) {
  const { escapeHtml, safeUrl, formatCountdown, formatNumber } = utils;
  let modelMode = 'preview';
  let currentSelected = null;

  const headHtml = (title) => `<div class="insp-head"><h2 class="insp-title">${title}</h2><button type="button" class="btn" data-act="clear">返回速览</button></div>`;
  const wikiLinks = (wikiZh, wiki) => {
    const zh = safeUrl(wikiZh);
    const en = safeUrl(wiki);
    if (!zh && !en) return '';
    return `<div class="insp-section-label">百科外链</div><div style="display:flex;gap:6px;flex-wrap:wrap">
      ${zh ? `<a class="btn btn-soft" href="${escapeHtml(zh)}" target="_blank" rel="noopener noreferrer">灰机中文 Wiki ↗</a>` : ''}
      ${en ? `<a class="btn" href="${escapeHtml(en)}" target="_blank" rel="noopener noreferrer">官方英文 Wiki ↗</a>` : ''}
    </div>`;
  };

  function renderDefault() {
    const cycles = worldState.getCycles();
    const nextQ = quests.nextMainQuest();
    const wk = weekly.getSnapshot();
    const cycleRows = Object.values(cycles).map((c) => `
      <div class="rail-cycle-row">
        <span style="display:flex;align-items:center;gap:7px">
          <img class="cycle-icon" src="${escapeHtml(assets.resolveIcon(CYCLE_ICONS[c.key] || 'cetus-sun'))}" alt="">
          <strong>${escapeHtml(c.name.split(' / ')[0])}</strong>
        </span>
        <span style="display:flex;align-items:center;gap:6px">
          <span class="badge badge-amber" data-cycle-label="${escapeHtml(c.key)}">${escapeHtml(c.label)}</span>
          <span class="mono" data-cycle-cd="${escapeHtml(c.key)}">${escapeHtml(formatCountdown(c.remainingSeconds))}</span>
        </span>
      </div>`).join('');

    const nextHtml = nextQ ? `
      <div style="font-weight:700;margin-bottom:4px">${escapeHtml(nextQ.name)}</div>
      <p class="insp-desc" style="margin-bottom:8px">${escapeHtml(nextQ.desc || '')}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="btn btn-soft" data-inspect-quest="${escapeHtml(nextQ.id)}">查看任务档案</button>
        <button type="button" class="btn btn-primary" data-complete-quest="${escapeHtml(nextQ.id)}">标记已完成</button>
      </div>` : '<p class="insp-desc">全部主线剧情已完成，可前往军械库与终局周常冲刺。</p>';

    el.innerHTML = `
      <section class="insp-card"><div class="insp-head"><h2 class="insp-title">四界实时周期</h2><span class="badge badge-neutral">实时</span></div>${cycleRows}</section>
      <section class="insp-card"><div class="insp-head"><h2 class="insp-title">下一主线推荐</h2><span class="badge badge-amber">主线</span></div>${nextHtml}</section>
      <section class="insp-card">
        <div class="insp-head"><h2 class="insp-title">本周必做速勾</h2><span class="badge badge-done mono">${wk.completed}/${wk.total}</span></div>
        <div class="weekly-list">${wk.tasks.map((t) => `<label class="weekly-row${t.done ? ' is-done' : ''}">
          <input type="checkbox" data-weekly-id="${escapeHtml(t.id)}"${t.done ? ' checked' : ''}>
          <span class="weekly-row-title">${escapeHtml(t.title)}</span>
        </label>`).join('')}</div>
      </section>`;
  }

  function renderDepNodes(node, depth = 0) {
    return (node?.children || []).map((child) => {
      const c = child.item;
      if (!c) return '';
      const st = mastery.getState(c.id);
      return `<li><button type="button" class="dep-btn" style="padding-left:${8 + depth * 12}px" data-inspect-item="${escapeHtml(c.id)}">
        <span>${depth > 0 ? '↳ ' : ''}${escapeHtml(c.name)} ×${child.count || 1}</span>
        <span class="badge ${st === 2 ? 'badge-done' : st === 1 ? 'badge-amber' : 'badge-neutral'}">${STATE_LABELS[st]}</span>
      </button></li>${renderDepNodes(child, depth + 1)}`;
    }).join('');
  }

  function renderItem(item) {
    const state = mastery.getState(item.id);
    const tree = mastery.getDependencyTree(item.id);
    const usedFor = mastery.getUsedFor(item.id);
    const relics = Array.isArray(item.relics) ? item.relics.slice(0, 12) : [];

    el.innerHTML = `<section class="insp-card">
      ${headHtml('装备百科档案')}
      <div class="insp-hero">
        <img data-role="hero-img" src="${escapeHtml(assets.resolveItemIcon(item))}" alt="${escapeHtml(item.name)}">
        <strong style="font-size:16px">${escapeHtml(item.name)}</strong>
        <span style="font-size:12px;color:var(--ink-faint)">${escapeHtml(item.en || '')}</span>
        <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:center;margin-top:8px">
          <span class="badge badge-neutral">MR ${item.mr || 0}</span>
          <span class="badge badge-amber">${formatNumber(item.points || 0)} 精通点</span>
          ${item.prime ? '<span class="badge badge-amber">Prime</span>' : ''}
          ${item.vaulted ? '<span class="badge badge-warn">已入库</span>' : ''}
        </div>
      </div>
      <div class="segmented" style="width:100%;display:grid;grid-template-columns:repeat(3,1fr);margin-bottom:10px">
        ${STATE_LABELS.map((lbl, idx) => `<button type="button" class="${state === idx ? 'active' : ''}" data-set-state="${escapeHtml(item.id)}" data-state="${idx}">${lbl}</button>`).join('')}
      </div>
      ${item.desc ? `<div class="insp-section-label">简介</div><p class="insp-desc">${escapeHtml(item.desc)}</p>` : ''}
      <div class="insp-section-label">获取与铸造</div>
      <dl class="insp-kv">
        <dt>分类</dt><dd>${escapeHtml(item.type || item.group)}</dd>
        ${item.src?.length ? `<dt>来源</dt><dd>${escapeHtml(item.src.join(' / '))}</dd>` : ''}
        ${item.bp ? `<dt>蓝图星币</dt><dd class="mono">${formatNumber(item.bp)}</dd>` : ''}
        ${item.build ? `<dt>铸造费</dt><dd class="mono">${formatNumber(item.build)}</dd>` : ''}
        ${item.market ? `<dt>商城白金</dt><dd class="mono">${formatNumber(item.market)}p</dd>` : ''}
      </dl>
      ${item.acq ? `<p class="insp-desc" style="margin-top:8px">${escapeHtml(item.acq)}</p>` : ''}
      ${relics.length ? `<div class="insp-section-label">关联遗物</div><div style="display:flex;flex-wrap:wrap;gap:4px">${relics.map((r) => `<span class="badge ${r[2] ? 'badge-neutral' : 'badge-amber'} mono">${escapeHtml(r[0])} ${escapeHtml(r[1])}</span>`).join('')}</div>` : ''}
      ${tree?.children?.length ? `<div class="insp-section-label">制作前置依赖</div><ul class="dep-list">${renderDepNodes(tree)}</ul>` : ''}
      ${usedFor.length ? `<div class="insp-section-label">用于制作（反查）</div><ul class="dep-list">${usedFor.map((u) => `<li><button type="button" class="dep-btn" data-inspect-item="${escapeHtml(u.item.id)}"><span>${escapeHtml(u.item.name)} ×${u.count}</span><span class="badge ${u.state === 2 ? 'badge-done' : 'badge-neutral'}">${STATE_LABELS[u.state]}</span></button></li>`).join('')}</ul>` : ''}
      ${wikiLinks(item.wikiZh, item.wiki)}
    </section>`;
    assets.attachFallback(el.querySelector('[data-role="hero-img"]'), item);
  }

  function renderQuest(quest) {
    const status = quests.getStatus(quest.id);
    const done = status === 'done';
    const prereqs = (quest.prereqs || []).map((id) => quests.byId.get(id)).filter(Boolean);
    const rewardItems = (quest.rewardIds || []).map((id) => mastery.byId.get(id)).filter(Boolean);

    el.innerHTML = `<section class="insp-card">
      ${headHtml('任务档案')}
      <strong style="font-size:16px;display:block">${escapeHtml(quest.name)}</strong>
      <div style="font-size:12px;color:var(--ink-faint);margin-bottom:8px">${escapeHtml(quest.en || '')}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        <span class="badge ${done ? 'badge-done' : status === 'ready' ? 'badge-amber' : 'badge-neutral'}">${done ? '已完成' : status === 'ready' ? '可接取' : '前置未满'}</span>
        <span class="badge badge-neutral">MR ${quest.mr || 0}</span>
      </div>
      <button type="button" class="btn ${done ? '' : 'btn-primary'}" style="width:100%;margin-bottom:10px"
        data-${done ? 'uncomplete' : 'complete'}-quest="${escapeHtml(quest.id)}">${done ? '撤销完成状态' : '一键勾选完成（含前置）'}</button>
      <p class="insp-desc">${escapeHtml(quest.desc || '')}</p>
      ${quest.start ? `<div class="insp-section-label">触发方式</div><p class="insp-desc">${escapeHtml(quest.start)}</p>` : ''}
      ${prereqs.length ? `<div class="insp-section-label">前置任务</div><ul class="dep-list">${prereqs.map((p) => `<li><button type="button" class="dep-btn" data-inspect-quest="${escapeHtml(p.id)}"><span>${escapeHtml(p.name)}</span><span class="badge ${quests.isDone(p.id) ? 'badge-done' : 'badge-warn'}">${quests.isDone(p.id) ? '已完成' : '未完成'}</span></button></li>`).join('')}</ul>` : ''}
      ${quest.rewards?.length ? `<div class="insp-section-label">任务奖励</div><ul class="dep-list">${quest.rewards.map((r) => `<li class="insp-desc">• ${escapeHtml(r)}</li>`).join('')}</ul>` : ''}
      ${rewardItems.length ? `<div class="insp-section-label">关联图鉴装备</div><ul class="dep-list">${rewardItems.map((it) => `<li><button type="button" class="dep-btn" data-inspect-item="${escapeHtml(it.id)}"><span>${escapeHtml(it.name)}</span><span class="badge badge-amber">查看</span></button></li>`).join('')}</ul>` : ''}
      ${wikiLinks(quest.wikiZh, quest.wiki)}
    </section>`;
  }

  function renderModel3d(model) {
    const imgSrc = modelMode === 'blueprint' ? model.blueprintUrl : model.previewUrl;
    const glbUrl = safeUrl(model.glbUrl);
    const st = model.stats || {};
    el.innerHTML = `<section class="insp-card">
      ${headHtml('3D 器物档案')}
      <div class="segmented" style="width:100%;display:grid;grid-template-columns:1fr 1fr;margin-bottom:8px">
        <button type="button" class="${modelMode === 'preview' ? 'active' : ''}" data-model-mode="preview">渲染图 PNG</button>
        <button type="button" class="${modelMode === 'blueprint' ? 'active' : ''}" data-model-mode="blueprint">三视图 SVG</button>
      </div>
      <div class="model-stage" style="height:210px;margin-bottom:10px"><img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(model.nameZh)}"></div>
      <strong style="font-size:15px;display:block">${escapeHtml(model.nameZh)}</strong>
      <div style="font-size:12px;color:var(--ink-faint);margin-bottom:8px">${escapeHtml(model.nameEn)} · ${escapeHtml(model.category)}</div>
      <p class="insp-desc">${escapeHtml(model.desc || '')}</p>
      <div class="insp-section-label">网格几何参数</div>
      <dl class="insp-kv">
        <dt>顶点 / 面</dt><dd class="mono">${formatNumber(st.vertices)} / ${formatNumber(st.faces)} (${formatNumber(st.triangles)} tris)</dd>
        <dt>子构件 / 闭水</dt><dd>${formatNumber(st.parts)} 组 · ${st.watertight ? 'Watertight' : '开放'}</dd>
      </dl>
      ${glbUrl ? `<div style="margin-top:12px"><a class="btn btn-soft" style="width:100%" href="${escapeHtml(glbUrl)}" download>下载 .GLB 模型文件</a></div>` : ''}
    </section>`;
  }

  function renderMarket(kind, row) {
    const parent = mastery.items.find((i) => (row.rootZh && i.name === row.rootZh) || (row.en && i.en?.toLowerCase() === String(row.en).toLowerCase()));
    el.innerHTML = `<section class="insp-card">
      ${headHtml(kind === 'baro' ? '巴罗商品档案' : 'Prime 部件行情')}
      <div class="insp-hero">
        <img data-role="mkt-img" src="${escapeHtml(assets.resolveMarketIcon(row))}" alt="${escapeHtml(row.zh || row.en || '')}">
        <strong style="font-size:15px">${escapeHtml(row.zh || row.en || row.item)}</strong>
        <span style="font-size:12px;color:var(--ink-faint)">${escapeHtml(row.en || '')}</span>
      </div>
      <dl class="insp-kv">
        <dt>杜卡德</dt><dd class="mono">${formatNumber(row.ducats)}</dd>
        ${kind === 'junk' ? `<dt>48h 均价</dt><dd class="mono">${row.wa ?? '—'}p</dd><dt>中位价</dt><dd class="mono">${row.median ?? '—'}p</dd><dt>成交量</dt><dd class="mono">${formatNumber(row.volume)}</dd><dt>杜卡德/白金</dt><dd class="mono">${row.dpp ?? '—'}</dd>` : `<dt>星币费用</dt><dd class="mono">${formatNumber(row.credits)}</dd><dt>WFM 最低卖价</dt><dd class="mono">${row.market?.lowestSell ?? '不可交易'}</dd><dt>备注</dt><dd>${escapeHtml(row.marketNote || '可交易')}</dd>`}
      </dl>
      ${parent ? `<button type="button" class="btn btn-soft" style="width:100%;margin-top:12px" data-inspect-item="${escapeHtml(parent.id)}">查看关联装备：${escapeHtml(parent.name)}</button>` : ''}
    </section>`;
    assets.attachFallback(el.querySelector('[data-role="mkt-img"]'), row.zh || row.en || 'Market');
  }

  function render(selected) {
    currentSelected = selected || null;
    if (!currentSelected) renderDefault();
    else if (currentSelected.kind === 'item') renderItem(currentSelected.data);
    else if (currentSelected.kind === 'quest') renderQuest(currentSelected.data);
    else if (currentSelected.kind === 'model3d') renderModel3d(currentSelected.data);
    else renderMarket(currentSelected.kind, currentSelected.data);
  }

  function updateCycles() {
    if (currentSelected) return;
    for (const c of Object.values(worldState.getCycles())) {
      const cd = el.querySelector(`[data-cycle-cd="${c.key}"]`);
      const lb = el.querySelector(`[data-cycle-label="${c.key}"]`);
      if (cd) cd.textContent = formatCountdown(c.remainingSeconds);
      if (lb) lb.textContent = c.label;
    }
  }

  el.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-act="clear"]')) return onClear?.();
    const m3d = ev.target.closest('[data-model-mode]')?.dataset.modelMode;
    if (m3d && currentSelected?.kind === 'model3d') { modelMode = m3d; return renderModel3d(currentSelected.data); }
    const itemId = ev.target.closest('[data-inspect-item]')?.dataset.inspectItem;
    if (itemId) return onSelectItem?.(itemId);
    const qId = ev.target.closest('[data-inspect-quest]')?.dataset.inspectQuest;
    if (qId) return onSelectQuest?.(qId);
    const setBtn = ev.target.closest('[data-set-state]');
    if (setBtn) return onSetItemState?.(setBtn.dataset.setState, Number(setBtn.dataset.state));
    const compQ = ev.target.closest('[data-complete-quest]')?.dataset.completeQuest;
    if (compQ) return onCompleteQuest?.(compQ);
    const uncompQ = ev.target.closest('[data-uncomplete-quest]')?.dataset.uncompleteQuest;
    if (uncompQ) return onUncompleteQuest?.(uncompQ);
  });

  el.addEventListener('change', (ev) => {
    const wkId = ev.target.closest('[data-weekly-id]')?.dataset.weeklyId;
    if (wkId) onToggleWeekly?.(wkId);
  });

  return { render, updateCycles };
}
