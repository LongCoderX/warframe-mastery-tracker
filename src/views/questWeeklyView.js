import { renderFullWeeklyCard } from './weeklyCards.js';

const QUEST_STATUSES = [['all', '全部'], ['ready', '可进行'], ['done', '已完成'], ['blocked', '未解锁']];
const TIP_CATS = ['all', 'MOD 基石', '阿耶精华', '遗物', '交易'];

export function createQuestWeeklyView({ rootEl, mastery, quests, weekly, news, profile, assets, utils, onOpenItem }) {
  const { escapeHtml, safeUrl, debounce } = utils;
  const qState = { arc: 'all', status: 'all', search: '' };
  const wState = { tipCat: 'all', wkCat: 'all', onlyPending: false };
  const openDetailIds = new Set();
  let showStarterRef = false;
  let bound = false;

  const syncOpenDetails = () => {
    rootEl.querySelectorAll('details[data-wk-detail]').forEach((el) => {
      const id = el.dataset.wkDetail;
      if (!id) return;
      if (el.open) openDetailIds.add(id);
      else openDetailIds.delete(id);
    });
  };

  const findItem = (enName) => {
    const key = String(enName || '').toLowerCase();
    return (mastery?.items || []).find((i) => String(i.en || '').toLowerCase() === key || String(i.name || '').toLowerCase() === key) || null;
  };

  function renderStarterGuidePanel() {
    const g = news.getBeginnerGuide();
    if (!g) return '';
    const earlyHtml = (g.mustUnlockEarly || []).map((e) => `
      <div class="starter-item-row">
        <div class="starter-item-head"><strong>${escapeHtml(e.title)}</strong><span class="tag-pill tag-pill--amber">${escapeHtml(e.when)}</span></div>
        <div class="starter-item-desc">${escapeHtml(e.detail)}</div>
      </div>`).join('');
    const framesHtml = (g.starterFrames || []).map((f) => {
      const it = findItem(f.en);
      return `<button type="button" class="starter-item-row" ${it ? `data-open-item="${escapeHtml(it.id)}"` : ''}>
        <div class="starter-item-head"><strong>${escapeHtml(f.name)} <small style="font-weight:400;color:var(--ink-muted)">MR ${f.mr}</small></strong><span class="tag-pill tag-pill--olive">${escapeHtml(f.role)}</span></div>
        <div class="starter-item-desc"><strong>获取：</strong>${escapeHtml(f.source)}<br>${escapeHtml(f.reason)}</div>
      </button>`;
    }).join('');
    const weaponsHtml = (g.starterWeapons || []).map((w) => {
      const it = findItem(w.en);
      return `<button type="button" class="starter-item-row" ${it ? `data-open-item="${escapeHtml(it.id)}"` : ''}>
        <div class="starter-item-head"><strong>${escapeHtml(w.name)} <small style="font-weight:400;color:var(--ink-muted)">${escapeHtml(w.en)} · MR ${w.mr}</small></strong><span class="tag-pill tag-pill--terracotta">${escapeHtml(w.slot)}</span></div>
        <div class="starter-item-desc"><strong>获取：</strong>${escapeHtml(w.source)}<br>${escapeHtml(w.reason)}</div>
      </button>`;
    }).join('');

    return `
      <section class="paper-card starter-guide-card">
        <div class="section-rule" style="margin-bottom:8px;padding-bottom:8px">
          <div>
            <span class="section-kicker">NEW TENNO STAR CHART GUIDE</span>
            <h3 style="margin:2px 0 0">萌新开图总纲：主线优先 + 必开前置 + 高生存战甲与主输出武器</h3>
          </div>
          <span class="tag-pill tag-pill--olive">点击装备可看获取与依赖</span>
        </div>
        <p style="margin:0;font-size:13px;color:var(--ink-soft)">${escapeHtml(g.principle)}</p>
        <div class="starter-guide-grid">
          <div class="starter-col"><h4>必须提前开的前置节点与系统</h4>${earlyHtml}</div>
          <div class="starter-col"><h4>高生存开图战甲推荐</h4>${framesHtml}</div>
          <div class="starter-col"><h4>主输出开图武器推荐</h4>${weaponsHtml}</div>
        </div>
      </section>`;
  }

  function renderQuestCard(q) {
    const isDone = q.status === 'done';
    const badge = isDone ? '<span class="tag-pill tag-pill--olive">已完成</span>'
      : q.status === 'ready' ? '<span class="tag-pill tag-pill--amber">可进行</span>'
      : '<span class="tag-pill">未解锁</span>';
    const prereqs = (q.prereqs || []).map((pid) => {
      const done = quests.isDone(pid);
      return `<span class="tag-pill ${done ? 'tag-pill--olive' : 'tag-pill--terracotta'}">${done ? '✓' : '○'} ${escapeHtml(quests.byId.get(pid)?.name || pid)}</span>`;
    }).join('');
    const rewards = (q.rewards || []).slice(0, 3).map((r) => `<span class="tag-pill">${escapeHtml(r)}</span>`).join('');
    const wikiHref = safeUrl(q.wikiZh || q.wiki);
    const btnText = isDone ? '取消完成' : (q.missingPrerequisites.length ? '连同前置完成' : '标记完成');
    return `
      <article class="paper-card quest-card is-${q.status}">
        <div class="quest-card__top">
          <div><h4>${escapeHtml(q.name)}</h4><div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(q.en || '')}${q.mr ? ` · 需 MR ${q.mr}` : ''}</div></div>
          ${badge}
        </div>
        <p style="margin:0;font-size:13px;color:var(--ink-soft);flex:1;">${escapeHtml(q.desc || '')}</p>
        ${prereqs ? `<div class="quest-prereqs"><span style="font-size:11.5px;color:var(--ink-muted);">前置：</span>${prereqs}</div>` : ''}
        ${rewards ? `<div class="quest-rewards">${rewards}</div>` : ''}
        <div class="pick-card__foot">
          ${wikiHref ? `<a href="${escapeHtml(wikiHref)}" target="_blank" rel="noopener noreferrer">攻略 Wiki ↗</a>` : '<span>资料库任务</span>'}
          <button type="button" class="btn btn-sm ${isDone ? '' : 'btn-amber'}" data-quest-toggle="${escapeHtml(q.id)}" data-quest-done="${isDone ? '1' : '0'}">${btnText}</button>
        </div>
      </article>`;
  }

  function renderQuestList() {
    const listEl = rootEl.querySelector('#quest-list');
    if (!listEl) return;
    const stats = quests.getStats();
    const statsEl = rootEl.querySelector('#quest-stats-slot');
    if (statsEl) {
      statsEl.innerHTML = `<span class="tag-pill tag-pill--olive">已完成 ${stats.done}/${stats.total}</span>`
        + `<span class="tag-pill tag-pill--amber">可进行 ${stats.ready}</span><span class="tag-pill">未解锁 ${stats.blocked}</span>`;
    }
    const next = quests.nextMainQuest();
    const isVeteran = Boolean(profile?.isVeteran?.());
    const hideGuides = isVeteran || !next;
    const nextEl = rootEl.querySelector('#quest-next-slot');
    if (nextEl) {
      if (hideGuides) {
        nextEl.innerHTML = `
          <div class="quest-veteran-strip">
            <span>当前为老仓鼠模式（或主线已推进至最新），已自动隐藏开图引导。</span>
            <button type="button" class="btn btn-sm" data-toggle-starter-ref>${showStarterRef ? '隐藏开图参考' : '显示开图参考'}</button>
          </div>`;
      } else {
        const wikiHref = safeUrl(next?.wikiZh || next?.wiki);
        nextEl.innerHTML = `
          <div class="next-quest-box">
            <div>
              <span class="tag-pill tag-pill--terracotta">下一推荐主线</span>
              <h3 style="margin:6px 0 4px;font-family:var(--font-serif);font-size:19px;">${escapeHtml(next.name)} <small style="font-weight:400;color:var(--ink-muted);">${escapeHtml(next.en || '')}</small></h3>
              <p style="margin:0;font-size:13px;color:var(--ink-soft);">${escapeHtml(next.desc || '')}</p>
            </div>
            <div class="pill-group">
              <button type="button" class="btn btn-primary" data-quest-toggle="${escapeHtml(next.id)}" data-quest-done="0">完成此主线</button>
              <button type="button" class="btn" data-complete-all-main>主线已全部做完</button>
              ${wikiHref ? `<a class="btn" href="${escapeHtml(wikiHref)}" target="_blank" rel="noopener noreferrer">中文 Wiki ↗</a>` : ''}
            </div>
          </div>`;
      }
    }
    const starterEl = rootEl.querySelector('#quest-starter-slot');
    if (starterEl) {
      starterEl.innerHTML = (!hideGuides || showStarterRef) ? renderStarterGuidePanel() : '';
    }
    const rows = quests.list(qState);
    listEl.innerHTML = rows.length
      ? `<div class="quest-grid">${rows.map(renderQuestCard).join('')}</div>`
      : '<div class="empty-note">当前筛选条件下没有匹配的任务。</div>';
  }

  const onQuestSearch = debounce((v) => { qState.search = v; renderQuestList(); }, 160);

  function renderQuests() {
    const arcs = [{ k: 'all', n: '全部章节' }, ...quests.questArcs];
    rootEl.innerHTML = `
      <section data-view="quests">
        <div class="section-rule">
          <div><span class="section-kicker">QUEST CODEX &amp; STAR CHART ROADMAP</span><h2>任务线与开图进度 · ${quests.quests.length} 项系列任务</h2></div>
          <div class="pill-group" id="quest-stats-slot"></div>
        </div>
        <div id="quest-next-slot"></div>
        <div id="quest-starter-slot"></div>
        <div class="filter-strip">
          <input type="search" class="search-input" id="quest-search" value="${escapeHtml(qState.search)}" placeholder="搜索任务名或剧情关键词…">
          <div class="pill-group">${QUEST_STATUSES.map(([id, l]) => `<button type="button" class="filter-pill${qState.status === id ? ' is-active' : ''}" data-quest-status="${id}">${escapeHtml(l)}</button>`).join('')}</div>
        </div>
        <div class="pill-group" style="margin-bottom:14px;">${arcs.map((a) => `<button type="button" class="filter-pill${qState.arc === a.k ? ' is-active' : ''}" data-quest-arc="${escapeHtml(a.k)}">${escapeHtml(a.n)}</button>`).join('')}</div>
        <div id="quest-list"></div>
      </section>`;
    renderQuestList();
    bindEvents();
  }

  function renderWeekly() {
    const snap = weekly.getSnapshot();
    const pct = snap.total ? Math.round((snap.completed / snap.total) * 100) : 0;
    const categories = Array.isArray(snap.categories) ? snap.categories : [];
    const filterPillsHtml = [
      `<button type="button" class="filter-pill${wState.wkCat === 'all' ? ' is-active' : ''}" data-wk-cat="all">全部 (${snap.total})</button>`,
      ...categories.map((cat) => {
        const count = snap.tasks.filter((t) => t.category === cat.id).length;
        return `<button type="button" class="filter-pill${wState.wkCat === cat.id ? ' is-active' : ''}" data-wk-cat="${escapeHtml(cat.id)}">${escapeHtml(cat.label)} (${count})</button>`;
      }),
    ].join('');

    const visibleTasks = snap.tasks.filter((t) => (
      (wState.wkCat === 'all' || t.category === wState.wkCat)
      && (!wState.onlyPending || !t.done)
    ));
    const tasksHtml = visibleTasks.length
      ? visibleTasks.map((t) => renderFullWeeklyCard(t, {
          escapeHtml,
          isDetailOpen: openDetailIds.has(t.id),
        })).join('')
      : '<div class="empty-note">当前筛选条件下所有周常项目均已完成。</div>';

    const buildsHtml = news.getPopularBuilds().map((b) => {
      const imgFile = `${b.frame.replace(/\s+/g, '')}.png`;
      return `
        <article class="paper-card build-card">
          <div class="pick-card__head">
            <img class="pick-card__thumb" src="${escapeHtml(assets.resolveItemIcon({ img: imgFile }))}" alt="${escapeHtml(b.frame)}" data-wk-fb="${escapeHtml(b.frame)}" data-wk-img="${escapeHtml(imgFile)}">
            <div><span class="tag-pill tag-pill--amber">${escapeHtml(b.role)}</span><h4 style="margin:3px 0 0;font-family:var(--font-serif);font-size:16px;">${escapeHtml(b.frame)}</h4></div>
          </div>
          <p style="margin:0;font-size:12.5px;color:var(--ink-soft);">${escapeHtml(b.playstyle)}</p>
          <div class="quest-rewards">${(b.mods || []).map((m) => `<span class="tag-pill">${escapeHtml(m)}</span>`).join('')}</div>
          <div class="quest-rewards">${(b.arcanes || []).map((a) => `<span class="tag-pill tag-pill--olive">${escapeHtml(a)}</span>`).join('')}</div>
        </article>`;
    }).join('');
    const tipsHtml = news.getQuickTips(wState.tipCat).map((t) => (
      `<article class="paper-card tip-card"><span class="tag-pill tag-pill--terracotta">${escapeHtml(t.category)}</span><h4>${escapeHtml(t.title)}</h4><p>${escapeHtml(t.detail)}</p></article>`
    )).join('');

    rootEl.innerHTML = `
      <section data-view="weekly">
        <div class="section-rule">
          <div>
            <span class="section-kicker">WEEKLY RITUALS &amp; POPULAR BUILDS</span>
            <h2>${escapeHtml(snap.edition || '本周必做速查')} · 做什么与获得什么</h2>
          </div>
          <span class="tag-pill tag-pill--amber">周期 ${escapeHtml(snap.weekKey)} · 每周一 UTC 0:00 重置</span>
        </div>

        <section class="paper-card wk-board">
          <div class="wk-board__head">
            <div class="wk-board__title">
              <h3>本周必做清单（${snap.completed}/${snap.total} · ${pct}%）</h3>
              <span class="wk-board__sub">逐项列出地点、消耗与可获得奖励；多阶段副本支持展开词条明细</span>
            </div>
            <div class="wk-board__actions">
              <button type="button" class="filter-pill${wState.onlyPending ? ' is-active' : ''}" data-wk-pending>${wState.onlyPending ? '✓ 仅看未完成' : '仅看未完成'}</button>
              <button type="button" class="btn btn-sm" data-wk-archive>归档本周</button>
            </div>
          </div>
          <div class="cycle-progress wk-board__progress"><span style="width:${pct}%"></span></div>
          <div class="wk-filter-row">${filterPillsHtml}</div>
          <div class="wk-grid">${tasksHtml}</div>
        </section>

        <section class="wk-builds-section">
          <div class="section-rule" style="margin-bottom:12px;">
            <div><span class="section-kicker">POPULAR BUILDS</span><h3>热门战甲流派配卡</h3></div>
            <span style="font-size:12px;color:var(--ink-muted);">覆盖生存、辅助、清图与单体爆发</span>
          </div>
          <div class="builds-grid builds-grid--wide">${buildsHtml}</div>
        </section>

        <div class="section-rule">
          <h3>紫卡、遗物与交易速查贴士</h3>
          <div class="pill-group">${TIP_CATS.map((c) => `<button type="button" class="filter-pill${wState.tipCat === c ? ' is-active' : ''}" data-tip-cat="${escapeHtml(c)}">${c === 'all' ? '全部贴士' : escapeHtml(c)}</button>`).join('')}</div>
        </div>
        <div class="tips-grid">${tipsHtml}</div>
      </section>`;
    rootEl.querySelectorAll('img[data-wk-img]').forEach((img) => assets.attachFallback(img, { name: img.dataset.wkFb, img: img.dataset.wkImg }));
    bindEvents();
  }

  function bindEvents() {
    if (bound) return;
    bound = true;
    rootEl.addEventListener('input', (e) => { if (e.target.id === 'quest-search') onQuestSearch(e.target.value); });
    rootEl.addEventListener('change', (e) => {
      const cb = e.target.closest('input[data-wk-toggle]');
      if (cb) {
        syncOpenDetails();
        weekly.toggle(cb.dataset.wkToggle);
        renderWeekly();
      }
    });
    rootEl.addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-open-item]');
      if (openBtn?.dataset.openItem) { onOpenItem?.(openBtn.dataset.openItem); return; }
      const arc = e.target.closest('[data-quest-arc]');
      if (arc) { qState.arc = arc.dataset.questArc; renderQuests(); return; }
      const st = e.target.closest('[data-quest-status]');
      if (st) { qState.status = st.dataset.questStatus; renderQuests(); return; }
      if (e.target.closest('[data-toggle-starter-ref]')) {
        showStarterRef = !showStarterRef;
        renderQuestList();
        return;
      }
      if (e.target.closest('[data-complete-all-main]')) {
        quests.completeAllMainQuests();
        showStarterRef = false;
        renderQuestList();
        return;
      }
      const qBtn = e.target.closest('[data-quest-toggle]');
      if (qBtn) {
        if (qBtn.dataset.questDone === '1') quests.uncomplete(qBtn.dataset.questToggle);
        else quests.complete(qBtn.dataset.questToggle, { withPrerequisites: true });
        renderQuestList();
        return;
      }
      const wkCatBtn = e.target.closest('[data-wk-cat]');
      if (wkCatBtn) {
        syncOpenDetails();
        wState.wkCat = wkCatBtn.dataset.wkCat || 'all';
        renderWeekly();
        return;
      }
      if (e.target.closest('[data-wk-pending]')) {
        syncOpenDetails();
        wState.onlyPending = !wState.onlyPending;
        renderWeekly();
        return;
      }
      if (e.target.closest('[data-wk-archive]')) {
        syncOpenDetails();
        weekly.archiveCurrent();
        renderWeekly();
        return;
      }
      const tip = e.target.closest('[data-tip-cat]');
      if (tip) { syncOpenDetails(); wState.tipCat = tip.dataset.tipCat; renderWeekly(); }
    });
  }

  return { renderQuests, renderWeekly };
}
