const STATUS_META = {
  done: { label: '已完成', cls: 'tag-jade' },
  ready: { label: '可开启', cls: 'tag-indigo' },
  blocked: { label: '前置未解', cls: 'tag-terra' },
};

export function createJourneyHallView(deps) {
  const { quests, mastery, weekly, news, assets, utils, onNavigate, onStateChanged } = deps;
  const esc = utils.escapeHtml;
  const roadmap = news.getBeginnerRoadmap();
  const state = { arc: 'all', status: 'all', search: '' };

  function reachedStageCount(qStats, mStats) {
    if (qStats.done >= 22 || mStats.mr >= 14) return 5;
    if (qStats.done >= 15 || mStats.mr >= 10) return 4;
    if (qStats.done >= 8 || mStats.mr >= 6) return 3;
    if (qStats.done >= 3 || mStats.mr >= 3) return 2;
    return 1;
  }

  function renderHero(qStats, mStats, wStats) {
    const heroImg = utils.safeUrl(assets.resolveGenerated('hero-orokin-relay'));
    const qPct = qStats.total ? Math.round((qStats.done / qStats.total) * 100) : 0;
    return `
      <section class="sanctuary-hero">
        <div class="hero-bg" style="background-image:url('${esc(heroImg)}')"></div>
        <div class="hero-veil"></div>
        <div class="hero-body">
          <div>
            <div class="section-kicker">HALL I · SANCTUARY OF AWAKENING</div>
            <h2 class="hero-title">启程殿 · 天诺成长星图</h2>
            <p class="hero-lead">以奥罗金白玉圣殿为起点，循五阶段开图里程碑与 48 项系列任务脉络，稳步从觉醒走向钢铁之路与 Tau 终局。</p>
            <div class="toolbar-row">
              <button type="button" class="btn-gold" data-jump-hall="foundry">前往铸造殿追踪军械库</button>
              <button type="button" class="btn-outline" data-jump-hall="gallery">鉴赏 3D 暖金典藏</button>
            </div>
          </div>
          <div class="hero-kpi-grid">
            <div class="hero-kpi"><div class="hero-kpi-label">天诺段位</div><div class="hero-kpi-val mono">${esc(mStats.mrLabel)}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">系列任务进度</div><div class="hero-kpi-val mono">${qStats.done} / ${qStats.total} (${qPct}%)</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">军械库精通</div><div class="hero-kpi-val mono">${mStats.mastered} / ${mStats.total}</div></div>
            <div class="hero-kpi"><div class="hero-kpi-label">本周必做</div><div class="hero-kpi-val mono">${wStats.completed} / ${wStats.total}</div></div>
          </div>
        </div>
      </section>`;
  }

  function renderMilestones(qStats, mStats) {
    const reached = reachedStageCount(qStats, mStats);
    const pct = Math.round((reached / roadmap.length) * 100);
    return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">TENNO MILESTONES · FIVE STAGES</div>
            <h3 class="section-title">萌新至钢铁之路 · 五阶段里程碑进度轴</h3>
          </div>
          <span class="tag-pill tag-gold mono">当前第 ${reached} / ${roadmap.length} 阶段</span>
        </div>
        <div class="gold-track" style="margin-bottom:16px"><div class="gold-fill" style="width:${pct}%"></div></div>
        <div class="milestone-track">
          ${roadmap.map((step, idx) => `
            <article class="milestone-card ${idx < reached ? 'is-reached' : ''}">
              <div class="toolbar-row" style="justify-content:space-between">
                <span class="milestone-num mono">${esc(step.stage)}</span>
                ${idx < reached ? '<span class="tag-pill tag-jade">已启程</span>' : '<span class="tag-pill">待抵达</span>'}
              </div>
              <h4 class="milestone-goal">${esc(step.goal)}</h4>
              <ul class="milestone-tasks">${step.tasks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
            </article>`).join('')}
        </div>
      </section>`;
  }

  function renderQuestCard(q) {
    const sm = STATUS_META[q.status] || STATUS_META.blocked;
    const wikiUrl = utils.safeUrl(q.wikiZh || q.wiki);
    const missing = q.missingPrerequisites || [];
    const prereqs = (q.prereqs || []).map((id) => ({
      name: quests.byId.get(id)?.name || id,
      done: quests.isDone(id),
    }));
    return `
      <article class="quest-card is-${esc(q.status)}">
        <div class="quest-head">
          <div>
            <div class="quest-name">${esc(q.name)}</div>
            <div class="quest-en">${esc(q.en)}${q.mr ? ` · MR ${Number(q.mr)}` : ''}</div>
          </div>
          <span class="tag-pill ${sm.cls}">${sm.label}</span>
        </div>
        <p class="quest-desc">${esc(q.desc || q.start || '暂无任务简介。')}</p>
        ${prereqs.length ? `<div class="toolbar-row" style="gap:6px">${prereqs.map((p) => `<span class="tag-pill ${p.done ? 'tag-jade' : 'tag-terra'}">${p.done ? '✓' : '○'} ${esc(p.name)}</span>`).join('')}</div>` : ''}
        ${Array.isArray(q.rewards) && q.rewards.length ? `<div class="quest-en">关键奖励：${esc(q.rewards.slice(0, 3).join(' · '))}</div>` : ''}
        <div class="quest-foot">
          ${q.status === 'done'
            ? `<button type="button" class="btn-outline" data-uncomplete="${esc(q.id)}">撤销完成</button>`
            : `<button type="button" class="btn-gold" data-complete="${esc(q.id)}">${missing.length ? `连同 ${missing.length} 前置完成` : '标记完成'}</button>`}
          ${wikiUrl ? `<a class="btn-outline" href="${esc(wikiUrl)}" target="_blank" rel="noopener noreferrer">维基条目 ↗</a>` : ''}
        </div>
      </article>`;
  }

  function render(rootEl) {
    const qStats = quests.getStats();
    const mStats = mastery.getStats();
    const wStats = weekly.getSnapshot();
    const nextMain = quests.nextMainQuest();
    const list = quests.list({ arc: state.arc, status: state.status, search: state.search });
    const pct = qStats.total ? Math.round((qStats.done / qStats.total) * 100) : 0;

    const arcChips = [
      `<button type="button" class="chip-btn ${state.arc === 'all' ? 'is-active' : ''}" data-arc="all">全部章节 (${qStats.total})</button>`,
      ...quests.questArcs.map((a) => `<button type="button" class="chip-btn ${state.arc === a.k ? 'is-active' : ''}" data-arc="${esc(a.k)}">${esc(a.n)}</button>`),
    ].join('');

    rootEl.innerHTML = `
      ${renderHero(qStats, mStats, wStats)}
      ${renderMilestones(qStats, mStats)}
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">CODEX OF QUESTS · ${qStats.total} CHRONICLES</div>
            <h3 class="section-title">系列任务全录与前置指引</h3>
            <p class="section-desc">一键标记完成将自动补全缺失的前置主线，随时掌握下一段剧情篇章。</p>
          </div>
          <div class="toolbar-row">
            <span class="tag-pill tag-gold mono">已完成 ${qStats.done}/${qStats.total} (${pct}%)</span>
            <span class="tag-pill tag-indigo mono">当前可开启 ${qStats.ready}</span>
          </div>
        </div>

        <div class="spotlight-card" style="margin-bottom:18px">
          <div>
            <div class="section-kicker" style="color:var(--void-indigo)">NEXT RECOMMENDED MAIN QUEST · 下一推荐主线</div>
            ${nextMain
              ? `<div class="quest-name" style="font-size:20px;margin-top:2px">${esc(nextMain.name)} <span class="quest-en">(${esc(nextMain.en)})</span></div>
                 <p class="quest-desc" style="margin-top:4px">${esc(nextMain.desc || nextMain.start || '')}</p>`
              : '<div class="quest-name" style="font-size:19px;margin-top:2px">全部主线剧情已通关</div><p class="quest-desc">可继续推进支线与战甲系列任务，或前往铸造殿精进段位。</p>'}
          </div>
          ${nextMain ? `<button type="button" class="btn-indigo" data-complete="${esc(nextMain.id)}">标记《${esc(nextMain.name)}》完成</button>` : ''}
        </div>

        <div class="marble-panel" style="margin-bottom:18px;display:flex;flex-direction:column;gap:12px">
          <div class="toolbar-row">${arcChips}</div>
          <div class="toolbar-row">
            <input type="search" id="journeyQuestSearch" class="field-input field-search" placeholder="搜索任务中文/英文名或剧情关键词…" value="${esc(state.search)}" />
            <select id="journeyQuestStatus" class="field-select" aria-label="按任务状态过滤">
              <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
              <option value="ready" ${state.status === 'ready' ? 'selected' : ''}>当前可开启 (${qStats.ready})</option>
              <option value="blocked" ${state.status === 'blocked' ? 'selected' : ''}>前置未解锁 (${qStats.blocked})</option>
              <option value="done" ${state.status === 'done' ? 'selected' : ''}>已完成 (${qStats.done})</option>
            </select>
            <span class="quest-en mono">共显示 ${list.length} 项</span>
          </div>
        </div>

        <div class="quest-grid">${list.map(renderQuestCard).join('') || '<div class="empty-note">当前筛选条件下无匹配系列任务。</div>'}</div>
      </section>`;

    const searchEl = rootEl.querySelector('#journeyQuestSearch');
    const onSearch = utils.debounce((val) => {
      state.search = val;
      render(rootEl);
      const next = rootEl.querySelector('#journeyQuestSearch');
      if (next) { next.focus(); next.setSelectionRange(val.length, val.length); }
    }, 180);
    searchEl?.addEventListener('input', (e) => onSearch(e.target.value));
    rootEl.querySelector('#journeyQuestStatus')?.addEventListener('change', (e) => {
      state.status = e.target.value;
      render(rootEl);
    });

    rootEl.onclick = (event) => {
      const jump = event.target.closest('[data-jump-hall]');
      if (jump) return onNavigate(jump.dataset.jumpHall);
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
