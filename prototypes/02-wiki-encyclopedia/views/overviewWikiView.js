const CYCLE_META = {
  cetus: { icon: 'cetus-sun', rule: '100m 白昼 / 50m 黑夜' },
  vallis: { icon: 'vallis-thermia', rule: '6m40s 温暖 / 20m 寒冷' },
  cambion: { icon: 'deimos-wyrm', rule: '100m Fass / 50m Vome' },
  duviri: { icon: 'duviri-spiral', rule: '2h 心境螺旋轮换' },
};

export function createOverviewWikiView({
  el, mastery, quests, weekly, worldState, news, market, assets, utils,
  onNavigate, onToggleWeekly,
}) {
  const { escapeHtml, formatCountdown, formatNumber } = utils;

  function render(worldSnapshot) {
    const mStats = mastery.getStats();
    const qStats = quests.getStats();
    const wk = weekly.getSnapshot();
    const brief = news.getVersionBrief();
    const cycles = worldState.getCycles();
    const junkTotal = market.getJunkSnapshot()?.items?.length || 0;
    const heroUrl = assets.resolveGenerated('hero-foundry-amber');
    const mPct = mStats.total ? Math.round((mStats.mastered / mStats.total) * 100) : 0;

    const cycleRows = Object.values(cycles).map((c) => {
      const meta = CYCLE_META[c.key] || { icon: 'cetus-sun', rule: '实时轮换' };
      const pct = Math.round((c.progress || 0) * 100);
      return `<tr>
        <td><span style="display:flex;align-items:center;gap:8px">
          <img class="cycle-icon" src="${escapeHtml(assets.resolveIcon(meta.icon))}" alt="">
          <strong>${escapeHtml(c.name)}</strong>
        </span></td>
        <td><span class="badge badge-amber" data-ov-lbl="${escapeHtml(c.key)}">${escapeHtml(c.label)}</span></td>
        <td style="color:var(--ink-muted)">${escapeHtml(meta.rule)}</td>
        <td><span class="progress-mini"><i data-ov-bar="${escapeHtml(c.key)}" style="width:${pct}%"></i></span></td>
        <td class="num-col" data-ov-cd="${escapeHtml(c.key)}">${escapeHtml(formatCountdown(c.remainingSeconds))}</td>
      </tr>`;
    }).join('');

    const notices = worldSnapshot?.notices || [];
    const noticeHtml = notices.length
      ? `<div style="padding:8px 14px;background:var(--bg-subtle);border-top:1px solid var(--border);font-size:12px;color:var(--ink-muted)">${notices.map((n) => escapeHtml(n)).join(' · ')}</div>`
      : '';

    el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑"><span>日冕秘典</span><span>/</span><strong>始源总览</strong></nav>
      <section class="hero-banner">
        <img class="hero-banner-img" data-role="hero-banner-img" src="${escapeHtml(heroUrl)}" alt="天诺铸造台暖阳横幅">
        <div class="hero-banner-scrim"></div>
        <div class="hero-banner-content">
          <div class="hero-eyebrow">${escapeHtml(brief.version)} · 晨光结构化百科</div>
          <h1>日冕秘典 · 始源星系全量档案</h1>
          <p>收录 ${mStats.total} 件军械库装备、${qStats.total} 条任务线、${junkTotal} 项 Prime 行情与 3D 器物三视图档案。按 / 即刻跨库检索。</p>
        </div>
      </section>

      <section class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">折算段位</div>
          <div class="kpi-val">${escapeHtml(mStats.mrLabel)}</div>
          <div class="kpi-sub">${formatNumber(mStats.masteryPoints)} 精通点 · 距下段 ${formatNumber(mStats.nextMrRemaining)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">军械库精通</div>
          <div class="kpi-val">${mStats.mastered} <span style="font-size:13px;color:var(--ink-faint)">/ ${mStats.total}</span></div>
          <div class="kpi-sub">完成度 ${mPct}% · 已造 ${mStats.built} 件</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">系列任务线</div>
          <div class="kpi-val">${qStats.done} <span style="font-size:13px;color:var(--ink-faint)">/ ${qStats.total}</span></div>
          <div class="kpi-sub">可接取 ${qStats.ready} 项 · 前置未满 ${qStats.blocked} 项</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">本周必做打卡</div>
          <div class="kpi-val">${wk.completed} <span style="font-size:13px;color:var(--ink-faint)">/ ${wk.total}</span></div>
          <div class="kpi-sub">周期键 ${escapeHtml(wk.weekKey)} (周一 UTC 重置)</div>
        </div>
      </section>

      <section class="wiki-card">
        <div class="wiki-card-head">
          <h2 class="wiki-card-title">四界实时周期表</h2>
          <span class="badge badge-neutral">${worldSnapshot?.offline ? '确定性公式离线推算' : '在线实况同步'}</span>
        </div>
        <div class="table-wrap">
          <table class="wiki-table">
            <thead><tr><th>区域</th><th>当前状态</th><th>轮换周期</th><th>阶段进度</th><th class="num-col">剩余时间</th></tr></thead>
            <tbody>${cycleRows}</tbody>
          </table>
        </div>
        ${noticeHtml}
      </section>

      <div class="two-col-grid">
        <section class="wiki-card">
          <div class="wiki-card-head">
            <h2 class="wiki-card-title">${escapeHtml(brief.edition)}</h2>
            <span class="badge badge-amber">${escapeHtml(brief.version)}</span>
          </div>
          <div class="wiki-card-body">
            <p class="insp-desc" style="margin-bottom:10px">${escapeHtml(brief.summary)}</p>
            <div class="weekly-list">
              ${brief.highlights.map((h) => `
                <div style="padding:8px 10px;border:1px solid var(--border);border-radius:6px;background:var(--bg-subtle)">
                  <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
                    <span class="badge badge-amber">${escapeHtml(h.tag)}</span>
                    <strong style="font-size:13px">${escapeHtml(h.title)}</strong>
                  </div>
                  <div style="font-size:12px;color:var(--ink-muted)">${escapeHtml(h.detail)}</div>
                </div>`).join('')}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
              <button type="button" class="btn btn-soft" data-jump='{"section":"arsenal","arsenalGroup":"all"}'>进入军械库图鉴</button>
              <button type="button" class="btn" data-jump='{"section":"market","marketTab":"baro"}'>查看巴罗比价</button>
              <button type="button" class="btn" data-jump='{"section":"guides","guidesTab":"models3d"}'>浏览 3D 档案</button>
            </div>
          </div>
        </section>

        <section class="wiki-card">
          <div class="wiki-card-head">
            <h2 class="wiki-card-title">本周必做清单</h2>
            <span class="badge badge-done mono">${wk.completed}/${wk.total}</span>
          </div>
          <div class="wiki-card-body">
            <div class="weekly-list">
              ${wk.tasks.map((t) => `
                <label class="weekly-row${t.done ? ' is-done' : ''}">
                  <input type="checkbox" data-ov-weekly="${escapeHtml(t.id)}"${t.done ? ' checked' : ''}>
                  <span>
                    <span class="weekly-row-title">${escapeHtml(t.title)}</span>
                    <span class="weekly-row-desc" style="display:block">${escapeHtml(t.description)}</span>
                  </span>
                </label>`).join('')}
            </div>
          </div>
        </section>
      </div>`;

    assets.attachFallback(el.querySelector('[data-role="hero-banner-img"]'), 'SolRelay');
  }

  function updateCycles() {
    const cycles = worldState.getCycles();
    for (const c of Object.values(cycles)) {
      const cd = el.querySelector(`[data-ov-cd="${c.key}"]`);
      const lbl = el.querySelector(`[data-ov-lbl="${c.key}"]`);
      const bar = el.querySelector(`[data-ov-bar="${c.key}"]`);
      if (cd) cd.textContent = formatCountdown(c.remainingSeconds);
      if (lbl) lbl.textContent = c.label;
      if (bar) bar.style.width = `${Math.round((c.progress || 0) * 100)}%`;
    }
  }

  function handleClick(ev) {
    const jump = ev.target.closest('[data-jump]')?.dataset.jump;
    if (jump) {
      try { onNavigate(JSON.parse(jump)); } catch { /* ignore */ }
    }
  }

  function handleChange(ev) {
    const wkId = ev.target.closest('[data-ov-weekly]')?.dataset.ovWeekly;
    if (wkId) onToggleWeekly?.(wkId);
  }

  return { render, updateCycles, handleClick, handleChange };
}
