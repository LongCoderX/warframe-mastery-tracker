import { createBountyBoardComponent } from '../../core/bountyBoardComponent.js';

const REALMS = [
  { key: 'cetus', icon: 'cetus-sun', subtitle: '地球 · 夜灵平野', coolStates: new Set(['night']) },
  { key: 'vallis', icon: 'vallis-thermia', subtitle: '金星 · 福尔图娜', coolStates: new Set(['cold']) },
  { key: 'cambion', icon: 'deimos-wyrm', subtitle: '火卫二 · 魔胎之境', coolStates: new Set(['vome']) },
  { key: 'duviri', icon: 'duviri-spiral', subtitle: '虚空 · 心境螺旋', coolStates: new Set(['sorrow', 'fear', 'envy']) },
];
const DIAL_CIRC = 2 * Math.PI * 52;

export function createObservatoryHallView(deps) {
  const { worldState, weekly, news, bounties, assets, utils, getSnapshot, onRefresh, onStateChanged } = deps;
  const esc = utils.escapeHtml;
  const brief = news.getVersionBrief();
  const bountyBoard = createBountyBoardComponent({ bounties, assets, utils });
  let lastCycleSig = '';

  function weeklyResetSeconds(snap) {
    const ms = snap?.nextResetAt ? Date.parse(snap.nextResetAt) - Date.now() : NaN;
    return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
  }

  function renderAstrolabes(cycles, ws) {
    lastCycleSig = REALMS.map((r) => cycles[r.key]?.state || '').join('|');
    const dials = REALMS.map(({ key, icon, subtitle, coolStates }) => {
      const c = cycles[key];
      const isCool = coolStates.has(c?.state);
      const offset = DIAL_CIRC * (1 - (c?.progress || 0));
      return `
        <article class="astrolabe-card">
          <div class="toolbar-row" style="justify-content:center;gap:6px">
            <img src="${esc(assets.resolveIcon(icon))}" alt="${esc(c?.name || key)}" width="22" height="22" />
            <strong style="font-family:var(--font-serif);font-size:17px">${esc(c?.name || key)}</strong>
          </div>
          <div class="quest-en">${esc(subtitle)}</div>
          <div class="dial-wrap">
            <svg class="dial-svg" viewBox="0 0 126 126" aria-hidden="true">
              <circle class="dial-track" cx="63" cy="63" r="52" />
              <circle class="dial-arc ${isCool ? 'is-indigo' : ''}" data-obs-arc="${esc(key)}" cx="63" cy="63" r="52" stroke-dasharray="${DIAL_CIRC.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" />
            </svg>
            <div class="dial-core">
              <span class="tag-pill ${isCool ? 'tag-indigo' : 'tag-gold'}">${esc(c?.label || '—')}</span>
              <span class="dial-timer mono" data-obs-timer="${esc(key)}">${esc(utils.formatCountdown(c?.remainingSeconds))}</span>
            </div>
          </div>
          <div class="quest-en mono">进度 ${Math.round((c?.progress || 0) * 100)}%</div>
        </article>`;
    }).join('');

    return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">HALL IV · CELESTIAL OBSERVATORY</div>
            <h2 class="section-title">星象厅 · 四界开放世界星象时钟仪</h2>
            <p class="section-desc">按确定性星历实时演算希图斯、奥布山谷、魔胎之境与双衍王境昼夜冷暖螺旋，每秒同步跳动。</p>
          </div>
          <span class="tag-pill ${ws?.offline ? 'tag-indigo' : 'tag-jade'}">${ws?.offline ? '确定性离线星历' : '实时 API 同步'}</span>
        </div>
        <div class="astrolabe-grid">${dials}</div>
      </section>`;
  }

  function renderWeeklySection(wSnap) {
    const pct = wSnap.total ? Math.round((wSnap.completed / wSnap.total) * 100) : 0;
    const rem = weeklyResetSeconds(wSnap);
    const itemsHtml = wSnap.tasks.map((t) => `
      <button type="button" class="weekly-row ${t.done ? 'is-done' : ''}" data-weekly-toggle="${esc(t.id)}" aria-pressed="${t.done ? 'true' : 'false'}">
        <span class="weekly-box" aria-hidden="true">${t.done ? '✓' : ''}</span>
        <span>
          <strong style="display:block;font-size:14px">${esc(t.title)}</strong>
          <span class="quest-en">${esc(t.description)}</span>
        </span>
      </button>`).join('');

    return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">WEEKLY SANCTUARY RITUALS · ${esc(wSnap.weekKey)}</div>
            <h3 class="section-title">本周必做清单（8 项核心周常）</h3>
            <p class="section-desc">每周一 UTC 0:00 自动归档并重置，随时勾选记录本周高收益奖励进度。</p>
          </div>
          <div class="toolbar-row">
            <span class="tag-pill tag-gold mono">已完成 ${wSnap.completed} / ${wSnap.total} (${pct}%)</span>
            <span class="tag-pill tag-indigo mono">距周一 UTC 0:00 重置：<strong data-weekly-countdown>${rem != null ? esc(utils.formatCountdown(rem)) : '--:--:--'}</strong></span>
          </div>
        </div>
        <div class="gold-track" style="margin-bottom:16px"><div class="gold-fill indigo-fill" style="width:${pct}%"></div></div>
        <div class="weekly-grid">${itemsHtml}</div>
      </section>`;
  }

  function renderDispatchSection(ws) {
    const sortie = ws?.sortie;
    const archon = ws?.archonHunt;
    const fissures = ws?.fissures?.active || [];
    const renderMissions = (list = []) => list.length
      ? `<ul class="milestone-tasks" style="margin-top:8px">${list.map((m) => `<li><strong>${esc(m.mission || m.missionType || '任务')}</strong> · ${esc(m.node || '未知节点')}${m.modifier ? ` (${esc(m.modifier)})` : ''}</li>`).join('')}</ul>`
      : '<p class="quest-desc" style="margin-top:8px">当前为离线静态快照，连接本地 Python 服务后可同步今日具体节点与词条。</p>';

    return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">SOL SYSTEM DISPATCH · SORTIE · ARCHON · FISSURES</div>
            <h3 class="section-title">突击、执刑官猎杀与虚空裂缝摘要</h3>
          </div>
          <span class="tag-pill tag-gold">${esc(brief.version)} · ${esc(brief.updatedAt)}</span>
        </div>
        <div class="dispatch-grid">
          <article class="marble-panel">
            <div class="toolbar-row" style="justify-content:space-between">
              <strong style="font-family:var(--font-serif);font-size:17px">每日突击 · Sortie</strong>
              <span class="tag-pill ${sortie?.active ? 'tag-jade' : ''}">${esc(sortie?.boss || '离线待连')}</span>
            </div>
            ${renderMissions(sortie?.missions)}
          </article>
          <article class="marble-panel">
            <div class="toolbar-row" style="justify-content:space-between">
              <strong style="font-family:var(--font-serif);font-size:17px">执刑官猎杀 · Archon</strong>
              <span class="tag-pill ${archon?.active ? 'tag-terra' : ''}">${esc(archon?.boss || '离线待连')}</span>
            </div>
            ${renderMissions(archon?.missions)}
          </article>
          <article class="marble-panel">
            <div class="toolbar-row" style="justify-content:space-between">
              <strong style="font-family:var(--font-serif);font-size:17px">活跃虚空裂缝</strong>
              <span class="tag-pill tag-indigo mono">${ws?.fissures?.count || 0} 处</span>
            </div>
            ${fissures.length
              ? `<ul class="milestone-tasks" style="margin-top:8px">${fissures.slice(0, 5).map((f) => `<li><strong>${esc(f.mission || '裂缝')}</strong> · ${esc(f.node || '')}${f.hard ? ' [钢铁]' : ''}</li>`).join('')}</ul>`
              : `<p class="quest-desc" style="margin-top:8px">${esc((ws?.notices || [])[0] || '连接本地服务后可实时拉取活跃虚空裂缝列表。')}</p>`}
          </article>
        </div>
      </section>`;
  }

  function render(rootEl) {
    const cycles = worldState.getCycles();
    const ws = getSnapshot()?.worldState || null;
    const wSnap = weekly.getSnapshot();
    rootEl.innerHTML = `${renderAstrolabes(cycles, ws)}<div id="obsBountySlot"></div>${renderWeeklySection(wSnap)}${renderDispatchSection(ws)}`;
    const bountySlot = rootEl.querySelector('#obsBountySlot');
    if (bountySlot) bountyBoard.render(bountySlot, { onRefresh });

    rootEl.onclick = (event) => {
      const btn = event.target.closest('[data-weekly-toggle]');
      if (btn) { weekly.toggle(btn.dataset.weeklyToggle); onStateChanged(); }
    };
  }

  function tick(rootEl) {
    const cycles = worldState.getCycles();
    if (REALMS.map((r) => cycles[r.key]?.state || '').join('|') !== lastCycleSig) return render(rootEl);
    for (const { key } of REALMS) {
      const c = cycles[key];
      const tEl = rootEl.querySelector(`[data-obs-timer="${key}"]`);
      const aEl = rootEl.querySelector(`[data-obs-arc="${key}"]`);
      if (tEl && c) tEl.textContent = utils.formatCountdown(c.remainingSeconds);
      if (aEl && c) aEl.setAttribute('stroke-dashoffset', (DIAL_CIRC * (1 - (c.progress || 0))).toFixed(1));
    }
    const wEl = rootEl.querySelector('[data-weekly-countdown]');
    const rem = weeklyResetSeconds(weekly.getSnapshot());
    if (wEl && rem != null) wEl.textContent = utils.formatCountdown(rem);
    bountyBoard.tick(rootEl.querySelector('#obsBountySlot'));
  }

  return { render, tick };
}
