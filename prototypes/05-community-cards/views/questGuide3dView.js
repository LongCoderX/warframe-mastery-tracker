const QUEST_STATUS = {
  done: { label: '已完成', cls: 'badge-green' },
  ready: { label: '可开启', cls: 'badge-amber' },
  blocked: { label: '前置未解', cls: 'badge-rose' },
};

export function createQuestGuide3dView(deps) {
  const { quests, news, mastery, assets, utils, onStateChanged, onOpenItem } = deps;
  const esc = utils.escapeHtml;
  const questState = { arc: 'all', status: 'all', search: '' };
  let tipCategory = 'all';
  const blueprintModes = new Set();

  const findFrame = (name) => {
    const key = String(name || '').toLowerCase();
    return mastery.items.find((i) => i.name?.toLowerCase() === key || i.en?.toLowerCase() === key) || null;
  };

  function renderQuests(mountEl) {
    const stats = quests.getStats();
    const pct = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
    const nextMain = quests.nextMainQuest();
    const list = quests.list(questState);
    const arcChips = [
      `<button type="button" class="chip-btn ${questState.arc === 'all' ? 'is-active' : ''}" data-arc="all">全部章节 (${stats.total})</button>`,
      ...quests.questArcs.map((a) => `<button type="button" class="chip-btn ${questState.arc === a.k ? 'is-active' : ''}" data-arc="${esc(a.k)}">${esc(a.n)}</button>`),
    ].join('');

    const cardsHtml = list.map((q) => {
      const meta = QUEST_STATUS[q.status] || QUEST_STATUS.blocked;
      const wikiUrl = utils.safeUrl(q.wikiZh || q.wiki);
      const prereqs = (q.prereqs || []).map((id) => ({ name: quests.byId.get(id)?.name || id, done: quests.isDone(id) }));
      return `<article class="card card-hover quest-card is-${esc(q.status)}">
        <div class="section-head" style="margin-bottom:0">
          <div style="min-width:0"><strong style="font-size:15px">${esc(q.name)}</strong><div class="section-sub" style="margin:2px 0 0;font-size:12px">${esc(q.en)}${q.mr ? ` · MR ${Number(q.mr)}` : ''}</div></div>
          <span class="badge ${meta.cls}">${meta.label}</span>
        </div>
        <p class="section-sub" style="margin:0;font-size:12.5px">${esc(q.desc || q.start || '暂无剧情说明')}</p>
        ${prereqs.length ? `<div class="tag-row">${prereqs.map((p) => `<span class="tag-chip ${p.done ? 'is-green' : ''}">${p.done ? '✓' : '○'} ${esc(p.name)}</span>`).join('')}</div>` : ''}
        ${Array.isArray(q.rewards) && q.rewards.length ? `<div class="section-sub" style="margin:0;font-size:12px">奖励：${esc(q.rewards.slice(0, 3).join(' · '))}</div>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:auto;padding-top:4px">
          ${q.status === 'done'
            ? `<button type="button" class="btn-ghost" data-uncomplete="${esc(q.id)}">撤销完成</button>`
            : `<button type="button" class="btn-primary" data-complete="${esc(q.id)}">${q.missingPrerequisites.length ? `连同 ${q.missingPrerequisites.length} 前置完成` : '标记完成'}</button>`}
          ${wikiUrl ? `<a class="btn-ghost" href="${esc(wikiUrl)}" target="_blank" rel="noopener noreferrer">百科 ↗</a>` : ''}
        </div>
      </article>`;
    }).join('');

    mountEl.innerHTML = `
      <section class="card toolbar">
        <div class="section-head" style="margin-bottom:0">
          <div><div class="section-kicker">QUEST TRACKER · ${stats.total} QUESTS</div><h1 class="section-title">系列任务与前置链追踪</h1></div>
          <div class="tag-row">
            <span class="badge badge-green mono">已完成 ${stats.done}/${stats.total} (${pct}%)</span>
            ${nextMain ? `<button type="button" class="btn-primary" data-complete="${esc(nextMain.id)}">推进主线：${esc(nextMain.name)}</button>` : ''}
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="tag-row">${arcChips}</div>
        <div class="filter-bar">
          <input type="search" id="questSearch" class="input-box" placeholder="搜索系列任务名称或简介…" value="${esc(questState.search)}" />
          <select id="questStatus" class="select-box" aria-label="任务状态过滤">
            <option value="all" ${questState.status === 'all' ? 'selected' : ''}>全部状态</option>
            <option value="ready" ${questState.status === 'ready' ? 'selected' : ''}>当前可开启 (${stats.ready})</option>
            <option value="blocked" ${questState.status === 'blocked' ? 'selected' : ''}>前置未解 (${stats.blocked})</option>
            <option value="done" ${questState.status === 'done' ? 'selected' : ''}>已完成 (${stats.done})</option>
          </select>
          <span class="section-sub mono" style="margin:0">显示 ${list.length} 项</span>
        </div>
      </section>
      <section class="quest-grid">${cardsHtml || '<div class="card" style="grid-column:1/-1">没有符合条件的系列任务。</div>'}</section>`;

    const onSearch = utils.debounce((v) => {
      questState.search = v; renderQuests(mountEl);
      const next = mountEl.querySelector('#questSearch');
      if (next) { next.focus(); next.setSelectionRange(v.length, v.length); }
    }, 180);
    mountEl.querySelector('#questSearch')?.addEventListener('input', (e) => onSearch(e.target.value));
    mountEl.querySelector('#questStatus')?.addEventListener('change', (e) => { questState.status = e.target.value; renderQuests(mountEl); });
    mountEl.onclick = (event) => {
      const arc = event.target.closest('[data-arc]');
      if (arc) { questState.arc = arc.dataset.arc; return renderQuests(mountEl); }
      const comp = event.target.closest('[data-complete]');
      if (comp) { quests.complete(comp.dataset.complete, { withPrerequisites: true }); return onStateChanged(); }
      const uncomp = event.target.closest('[data-uncomplete]');
      if (uncomp) { quests.uncomplete(uncomp.dataset.uncomplete); return onStateChanged(); }
    };
  }

  function renderBuilds(mountEl) {
    const builds = news.getPopularBuilds();
    mountEl.innerHTML = `
      <section class="card"><div class="section-head" style="margin-bottom:0"><div><div class="section-kicker">POPULAR WARFRAME BUILDS</div><h1 class="section-title">热门战甲配卡流派详情</h1></div><span class="badge">${builds.length} 套社区精选</span></div></section>
      <section class="build-grid">
        ${builds.map((b) => {
          const match = findFrame(b.frame);
          return `<article class="card card-hover build-card">
            <div class="build-head">
              <img class="build-avatar" src="${esc(assets.resolveItemIcon(match || {}))}" alt="${esc(b.frame)}" data-fb-build="${esc(b.frame)}" />
              <div style="min-width:0;flex:1">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2 class="section-title" style="margin:0;font-size:17px">${esc(b.frame)}</h2><span class="badge">${esc(b.role)}</span></div>
                <p class="section-sub" style="margin:4px 0 0">${esc(b.playstyle)}</p>
              </div>
            </div>
            <div><div class="section-kicker" style="margin-bottom:6px">核心 MOD 配置</div><div class="tag-row">${b.mods.map((m) => `<span class="tag-chip">${esc(m)}</span>`).join('')}</div></div>
            <div><div class="section-kicker" style="margin-bottom:6px">推荐赋能</div><div class="tag-row">${b.arcanes.map((a) => `<span class="tag-chip is-green">${esc(a)}</span>`).join('')}</div></div>
            ${match ? `<div style="margin-top:auto"><button type="button" class="btn-pill" data-build-item="${esc(match.id)}">查看战甲获取与精通状态</button></div>` : ''}
          </article>`;
        }).join('')}
      </section>`;
    mountEl.querySelectorAll('img[data-fb-build]').forEach((img) => assets.attachFallback(img, findFrame(img.dataset.fbBuild) || img.dataset.fbBuild));
    mountEl.onclick = (e) => { const btn = e.target.closest('[data-build-item]'); if (btn) onOpenItem(btn.dataset.buildItem); };
  }

  function renderRoadmap(mountEl) {
    const brief = news.getVersionBrief();
    const roadmap = news.getBeginnerRoadmap();
    const tips = news.getQuickTips(tipCategory);
    mountEl.innerHTML = `
      <section class="card">
        <div class="section-head"><div><div class="section-kicker">BEGINNER TO ENDGAME</div><h1 class="section-title">萌新开图 5 阶段成长路线</h1></div><span class="badge">${esc(brief.version)} · ${esc(brief.updatedAt)}</span></div>
        <p class="section-sub" style="margin:0 0 12px">${esc(brief.summary)}</p>
        <div class="roadmap-list">${roadmap.map((r) => `<article class="roadmap-step"><div class="section-kicker">${esc(r.stage)}</div><strong style="font-size:15px">${esc(r.goal)}</strong><ul>${r.tasks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></article>`).join('')}</div>
      </section>
      <section class="card">
        <div class="section-head">
          <div><div class="section-kicker">COMMUNITY QUICK TIPS</div><h2 class="section-title">紫卡、遗物与交易玩家贴士</h2></div>
          <div class="tag-row">${['all', '紫卡', '遗物', '交易'].map((c) => `<button type="button" class="chip-btn ${tipCategory === c ? 'is-active' : ''}" data-tip-cat="${esc(c)}">${c === 'all' ? '全部' : esc(c)}</button>`).join('')}</div>
        </div>
        <div class="waterfall-grid">${tips.map((t) => `<article class="tip-card"><div style="display:flex;justify-content:space-between;gap:6px;align-items:center"><strong style="font-size:14px">${esc(t.title)}</strong><span class="badge badge-amber">${esc(t.category)}</span></div><p class="section-sub" style="margin:0;font-size:12.5px">${esc(t.detail)}</p></article>`).join('')}</div>
      </section>`;
    mountEl.onclick = (e) => { const btn = e.target.closest('[data-tip-cat]'); if (btn) { tipCategory = btn.dataset.tipCat; renderRoadmap(mountEl); } };
  }

  function renderShowcase3d(mountEl) {
    const models = assets.get3dCatalog();
    mountEl.innerHTML = `
      <section class="card"><div class="section-head" style="margin-bottom:0"><div><div class="section-kicker">SCULTA-3D GALLERY · ${models.length} MODELS</div><h1 class="section-title">奥罗金暖阳 3D 模型与蓝图展柜</h1></div><span class="badge badge-blue">水密流形 · GLB / SVG</span></div></section>
      <section class="gallery3d-grid">
        ${models.map((m) => {
          const showBp = blueprintModes.has(m.id);
          const glbHref = utils.safeUrl(m.glbUrl);
          return `<article class="card card-hover build-card">
            <div class="model-stage"><img src="${esc(showBp ? m.blueprintUrl : m.previewUrl)}" alt="${esc(m.nameZh)}" /></div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><strong style="font-size:15.5px">${esc(m.nameZh)}</strong><span class="badge badge-amber">${esc(m.category)}</span></div>
            <div class="section-sub" style="margin:-4px 0 0;font-size:12px">${esc(m.nameEn)}</div>
            <p class="section-sub" style="margin:0;font-size:12.5px">${esc(m.desc)}</p>
            <div class="tag-row mono"><span class="tag-chip is-muted">顶点 ${m.stats?.vertices || 0}</span><span class="tag-chip is-muted">三角面 ${m.stats?.triangles || 0}</span><span class="tag-chip is-green">${m.stats?.watertight ? '水密 ✓' : '模型'}</span></div>
            <div style="display:flex;gap:8px;margin-top:auto">
              <button type="button" class="btn-pill" style="flex:1" data-toggle-bp="${esc(m.id)}">${showBp ? '切回 3D 渲染' : '查看蓝图线稿'}</button>
              ${glbHref ? `<a class="btn-ghost" href="${esc(glbHref)}" download>GLB ↓</a>` : ''}
            </div>
          </article>`;
        }).join('')}
      </section>`;
    mountEl.onclick = (e) => {
      const btn = e.target.closest('[data-toggle-bp]');
      if (!btn) return;
      const id = btn.dataset.toggleBp;
      if (blueprintModes.has(id)) blueprintModes.delete(id); else blueprintModes.add(id);
      renderShowcase3d(mountEl);
    };
  }

  return {
    render(mountEl, mode = 'quests') {
      if (mode === 'builds') renderBuilds(mountEl);
      else if (mode === 'roadmap') renderRoadmap(mountEl);
      else if (mode === 'showcase3d') renderShowcase3d(mountEl);
      else renderQuests(mountEl);
    },
    setSearch(q) { questState.search = String(q || ''); },
  };
}
