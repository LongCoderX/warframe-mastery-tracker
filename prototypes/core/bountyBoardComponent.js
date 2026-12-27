import { PRESET_WATCH_KEYWORDS } from './bountyWatchService.js';

const PLAIN_OPTIONS = [
  ['all', '全部平原'],
  ['cetus', '夜灵平野 · 希图斯'],
  ['vallis', '奥布山谷 · 福尔图娜'],
  ['deimos', '魔胎之境 · 殁世幽都'],
];

function injectStylesOnce() {
  if (typeof document === 'undefined' || document.getElementById('solrelay-bounty-css')) return;
  const style = document.createElement('style');
  style.id = 'solrelay-bounty-css';
  style.textContent = `
    .sb-wrap{display:flex;flex-direction:column;gap:16px}
    .sb-card{background:var(--surface,var(--card,#fffdf9));border:1px solid var(--border,rgba(180,83,9,.18));border-radius:16px;padding:18px;box-shadow:0 6px 20px rgba(146,86,16,.06)}
    .sb-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
    .sb-title{margin:0;font-size:18px;font-weight:700;color:var(--ink,#271f18)}
    .sb-sub{margin:2px 0 0;font-size:12.5px;color:var(--muted,var(--ink-muted,#6b5b4b))}
    .sb-alert-banner{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:12px;background:linear-gradient(135deg,#fff4db,#fde8c4);border:1px solid #f59e0b;color:#78350f;font-size:13px}
    .sb-alert-banner strong{color:#9a3412}
    .sb-watch-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sb-input,.sb-select{height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--border,#e5d6bf);background:#fff;color:#271f18;font-size:13px}
    .sb-input{flex:1;min-width:190px}
    .sb-btn{height:36px;padding:0 14px;border-radius:10px;border:1px solid transparent;cursor:pointer;font-size:13px;font-weight:600;transition:opacity .15s}
    .sb-btn-primary{background:linear-gradient(135deg,#d97706,#c2410c);color:#fff}
    .sb-btn-ghost{background:#fff8ec;border-color:#e5d2b5;color:#6c4b2a}
    .sb-btn-sm{height:28px;padding:0 10px;font-size:12px;border-radius:8px}
    .sb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
    .sb-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;font-size:12px;border:1px solid #e6d5bc;background:#fbf5ea;color:#5a442d;cursor:pointer}
    .sb-chip.is-hit{background:#dcfce7;border-color:#4ade80;color:#166534;font-weight:600}
    .sb-chip.is-off{opacity:.55;text-decoration:line-through}
    .sb-chip-x{border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px}
    .sb-tabs{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sb-tab{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;border:1px solid #e5d5bc;background:#fffaf1;color:#4a3826;font-size:13px;font-weight:600;cursor:pointer}
    .sb-tab.is-active{background:#d97706;border-color:#d97706;color:#fff}
    .sb-plain-grid{display:flex;flex-direction:column;gap:14px}
    .sb-plain-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px dashed #e7d9c3;margin-bottom:12px}
    .sb-plain-id{display:flex;align-items:center;gap:10px}
    .sb-plain-id img{width:28px;height:28px}
    .sb-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px}
    .sb-job{border:1px solid #eadcc7;border-radius:12px;padding:12px 14px;background:#fffdf9;display:flex;flex-direction:column;gap:8px}
    .sb-job.is-matched{border-color:#ea580c;background:linear-gradient(180deg,#fff9ee,#fff3df);box-shadow:0 0 0 2px rgba(234,88,12,.14)}
    .sb-job-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
    .sb-job-title{font-size:14.5px;font-weight:700;color:#271f18}
    .sb-job-en{font-size:11.5px;color:#7c6a58}
    .sb-badges{display:flex;flex-wrap:wrap;gap:5px}
    .sb-badge{font-size:11px;padding:2px 7px;border-radius:999px;background:#f5ead8;color:#6c4b2a;font-weight:600}
    .sb-badge.sp{background:#fee2e2;color:#991b1b}
    .sb-badge.narmer{background:#fef3c7;color:#92400e}
    .sb-badge.vault{background:#e0f2fe;color:#075985}
    .sb-badge.hit{background:#ea580c;color:#fff}
    .sb-rewards{display:flex;flex-wrap:wrap;gap:5px}
    .sb-rw{font-size:11.5px;padding:3px 8px;border-radius:8px;border:1px solid #ede1ce;background:#faf5ec;color:#4a3c2e;cursor:pointer}
    .sb-rw:hover{border-color:#d97706;background:#fff3d6}
    .sb-rw.is-hit{background:#fef08a;border-color:#ca8a04;color:#713f12;font-weight:700}
  `;
  document.head.appendChild(style);
}

export function createBountyBoardComponent({ bounties, assets, utils, onNotify } = {}) {
  const esc = utils.escapeHtml;
  const state = { plainFilter: 'all', search: '', onlyMatched: false, addPlain: 'all' };

  function expiryCountdown(expiry) {
    const ms = Date.parse(expiry || '') - Date.now();
    return Number.isFinite(ms) && ms > 0 ? utils.formatCountdown(Math.floor(ms / 1000)) : '轮换中';
  }

  function render(mountEl, { onRefresh } = {}) {
    if (!mountEl) return;
    injectStylesOnce();
    const snap = bounties.getSnapshot();
    const evalRes = bounties.evaluate(snap);
    const prefs = bounties.getPrefs();
    const perm = bounties.getNotificationPermission();
    const plains = Array.isArray(snap?.plains) ? snap.plains : [];
    const needle = state.search.trim().toLowerCase();

    const alertBanner = evalRes.totalAlerts
      ? `<div class="sb-alert-banner">
          <strong>🔔 监控命中 ${evalRes.totalAlerts} 项赏金！</strong>
          <span>${evalRes.alerts.slice(0, 4).map((a) => `【${esc(a.plainNameZh.split('·')[0].trim())}】${esc(a.job.titleZh)}（${esc(a.keyword)}）`).join('；')}${evalRes.alerts.length > 4 ? ' …' : ''}</span>
          <button type="button" class="sb-btn sb-btn-sm sb-btn-ghost" data-sb-only-matched="1">${state.onlyMatched ? '显示全部任务' : '仅看命中任务'}</button>
        </div>`
      : '';

    const watchesHtml = evalRes.watches.map((w) => {
      const hitCount = evalRes.alerts.filter((a) => a.watchId === w.id).length;
      const plainLbl = PLAIN_OPTIONS.find(([k]) => k === w.plainId)?.[1]?.split('·')[0]?.trim() || '全部';
      return `<span class="sb-chip ${hitCount ? 'is-hit' : ''} ${w.enabled ? '' : 'is-off'}">
        <span data-sb-toggle-watch="${esc(w.id)}" title="点击暂停/启用">${hitCount ? '🔔' : '○'} ${esc(w.keyword)} (${esc(plainLbl)}${hitCount ? ` · 命中 ${hitCount}` : ''})</span>
        <button type="button" class="sb-chip-x" data-sb-del-watch="${esc(w.id)}" aria-label="删除监控">×</button>
      </span>`;
    }).join('');

    const presetsHtml = PRESET_WATCH_KEYWORDS.map((p) => (
      `<button type="button" class="sb-chip" data-sb-preset-kw="${esc(p.keyword)}" data-sb-preset-plain="${esc(p.plainId)}">+ ${esc(p.label)}</button>`
    )).join('');

    const filteredPlains = plains
      .filter((p) => state.plainFilter === 'all' || p.id === state.plainFilter)
      .map((plain) => {
        const jobs = (plain.jobs || []).filter((job) => {
          if (state.onlyMatched && !evalRes.matchedJobIds.has(job.id)) return false;
          if (!needle) return true;
          return [job.titleZh, job.titleEn, job.tierTag, ...(job.rewards || []).flatMap((r) => [r.zh, r.en])]
            .some((v) => String(v || '').toLowerCase().includes(needle));
        });
        return { ...plain, jobs };
      });

    const plainsHtml = filteredPlains.map((plain) => `
      <section class="sb-card">
        <div class="sb-plain-head">
          <div class="sb-plain-id">
            <img src="${esc(assets.resolveIcon(plain.icon || 'cetus-sun'))}" alt="${esc(plain.nameZh)}" />
            <div>
              <h3 class="sb-title" style="font-size:16px">${esc(plain.nameZh)}</h3>
              <div class="sb-sub">${esc(plain.factionZh)} · 共 ${plain.jobs.length} 个赏金任务</div>
            </div>
          </div>
          <div class="sb-badges">
            <span class="sb-badge">轮换倒计时 <strong class="mono" data-sb-expiry="${esc(plain.expiry || '')}">${esc(expiryCountdown(plain.expiry))}</strong></span>
          </div>
        </div>
        <div class="sb-jobs">
          ${plain.jobs.length ? plain.jobs.map((job) => {
            const matchedKws = evalRes.matchedJobIds.get(job.id) || [];
            const isHit = matchedKws.length > 0;
            const tagCls = job.isSteelPath ? 'sp' : (job.isNarmer ? 'narmer' : (job.isVault ? 'vault' : ''));
            return `<article class="sb-job ${isHit ? 'is-matched' : ''}">
              <div class="sb-job-top">
                <div>
                  <div class="sb-job-title">${esc(job.titleZh)}</div>
                  <div class="sb-job-en">${esc(job.titleEn)} · Lv.${utils.formatNumber(job.minLevel)}-${utils.formatNumber(job.maxLevel)} · 声望 ${utils.formatNumber(job.standing)}</div>
                </div>
                <button type="button" class="sb-btn sb-btn-sm sb-btn-ghost" data-sb-watch-job="${esc(job.titleZh)}" data-sb-watch-plain="${esc(plain.id)}" title="加入监控提醒">🔔 监控</button>
              </div>
              <div class="sb-badges">
                <span class="sb-badge ${tagCls}">${esc(job.tierTag)}</span>
                <span class="sb-badge">${utils.formatNumber(job.stages)} 阶段</span>
                ${matchedKws.map((k) => `<span class="sb-badge hit">命中: ${esc(k)}</span>`).join('')}
              </div>
              <div class="sb-rewards" title="点击任意奖励一键添加监控">
                ${(job.rewards || []).map((rw) => {
                  const rwHit = matchedKws.some((k) => rw.zh.toLowerCase().includes(k.toLowerCase()) || rw.en.toLowerCase().includes(k.toLowerCase()));
                  return `<button type="button" class="sb-rw ${rwHit ? 'is-hit' : ''}" data-sb-watch-job="${esc(rw.zh.replace(/^\d[\d,]*×\s*/, ''))}" data-sb-watch-plain="${esc(plain.id)}">${esc(rw.zh)}</button>`;
                }).join('')}
              </div>
            </article>`;
          }).join('') : '<div class="sb-sub">当前筛选条件下无赏金任务。</div>'}
        </div>
      </section>
    `).join('');

    mountEl.innerHTML = `
      <div class="sb-wrap">
        <section class="sb-card">
          <div class="sb-head">
            <div>
              <h2 class="sb-title">全平原赏金任务监控中心</h2>
              <p class="sb-sub">实时同步夜灵平野、奥布山谷、魔胎之境全部赏金与掉落池；点击任意奖励标签或任务即可添加监控提醒。</p>
            </div>
            <div class="sb-tabs">
              <button type="button" class="sb-btn sb-btn-sm sb-btn-ghost" data-sb-toggle-sound="1">${prefs.soundAlert ? '🔊 提示音：开' : '🔇 提示音：关'}</button>
              <button type="button" class="sb-btn sb-btn-sm sb-btn-ghost" data-sb-req-notif="1">${perm === 'granted' && prefs.desktopNotify ? '🔔 桌面通知：已开' : '🔔 开启桌面通知'}</button>
              ${onRefresh ? '<button type="button" class="sb-btn sb-btn-sm sb-btn-primary" data-sb-refresh="1">刷新赏金</button>' : ''}
            </div>
          </div>
          ${alertBanner}
          <form class="sb-watch-form" id="sbWatchForm" style="margin-top:10px">
            <input type="text" class="sb-input" id="sbWatchInput" placeholder="输入想监控的奖励或任务名（如 阿耶檀识 / 闪烁体 / 家族债券 / Xaku）…" />
            <select class="sb-select" id="sbWatchPlain">
              ${PLAIN_OPTIONS.map(([k, lbl]) => `<option value="${k}" ${state.addPlain === k ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
            </select>
            <button type="submit" class="sb-btn sb-btn-primary">+ 添加监控</button>
          </form>
          <div class="sb-chips">${watchesHtml || '<span class="sb-sub">暂无监控规则，点下方快捷标签或任一赏金奖励即可添加。</span>'}</div>
          <div class="sb-chips" style="margin-top:8px"><span class="sb-sub" style="align-self:center">快捷添加：</span>${presetsHtml}</div>
        </section>

        <section class="sb-card" style="padding:14px 18px">
          <div class="sb-head" style="margin-bottom:0">
            <div class="sb-tabs">
              ${PLAIN_OPTIONS.map(([k, lbl]) => `<button type="button" class="sb-tab ${state.plainFilter === k ? 'is-active' : ''}" data-sb-plain="${k}">${esc(lbl)}</button>`).join('')}
            </div>
            <input type="search" class="sb-input" id="sbFilterSearch" style="max-width:280px" placeholder="检索任务或掉落奖励…" value="${esc(state.search)}" />
          </div>
        </section>

        <div class="sb-plain-grid">${plainsHtml || '<div class="sb-card">暂未获取到平原赏金数据，请点击刷新赏金。</div>'}</div>
      </div>`;

    mountEl.querySelector('#sbWatchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = mountEl.querySelector('#sbWatchInput');
      const plainSel = mountEl.querySelector('#sbWatchPlain');
      state.addPlain = plainSel?.value || 'all';
      const res = bounties.addWatch({ keyword: input?.value || '', plainId: state.addPlain });
      if (res.ok) {
        const trig = bounties.triggerNotifications();
        onNotify?.(`已添加监控「${res.watch.keyword}」${trig.alerts.some((a) => a.watchId === res.watch.id) ? '（当前已命中！）' : ''}`);
        render(mountEl, { onRefresh });
      }
    });

    const onSearch = utils.debounce((val) => {
      state.search = val;
      render(mountEl, { onRefresh });
      const el = mountEl.querySelector('#sbFilterSearch');
      if (el) { el.focus(); el.setSelectionRange(val.length, val.length); }
    }, 180);
    mountEl.querySelector('#sbFilterSearch')?.addEventListener('input', (e) => onSearch(e.target.value));

    mountEl.onclick = async (e) => {
      const pTab = e.target.closest('[data-sb-plain]');
      if (pTab) { state.plainFilter = pTab.dataset.sbPlain; return render(mountEl, { onRefresh }); }
      if (e.target.closest('[data-sb-only-matched]')) { state.onlyMatched = !state.onlyMatched; return render(mountEl, { onRefresh }); }
      const delBtn = e.target.closest('[data-sb-del-watch]');
      if (delBtn) { bounties.removeWatch(delBtn.dataset.sbDelWatch); return render(mountEl, { onRefresh }); }
      const togBtn = e.target.closest('[data-sb-toggle-watch]');
      if (togBtn) { bounties.toggleWatch(togBtn.dataset.sbToggleWatch); return render(mountEl, { onRefresh }); }
      const preset = e.target.closest('[data-sb-preset-kw]');
      if (preset) {
        const res = bounties.addWatch({ keyword: preset.dataset.sbPresetKw, plainId: preset.dataset.sbPresetPlain || 'all' });
        if (res.ok) {
          bounties.triggerNotifications();
          onNotify?.(`已监控「${res.watch.keyword}」`);
          render(mountEl, { onRefresh });
        }
        return;
      }
      const watchJob = e.target.closest('[data-sb-watch-job]');
      if (watchJob) {
        const res = bounties.addWatch({ keyword: watchJob.dataset.sbWatchJob, plainId: watchJob.dataset.sbWatchPlain || 'all' });
        if (res.ok) {
          bounties.triggerNotifications();
          onNotify?.(`已添加监控「${res.watch.keyword}」`);
          render(mountEl, { onRefresh });
        }
        return;
      }
      if (e.target.closest('[data-sb-toggle-sound]')) {
        bounties.setPrefs({ soundAlert: !prefs.soundAlert });
        return render(mountEl, { onRefresh });
      }
      if (e.target.closest('[data-sb-req-notif]')) {
        const permRes = await bounties.requestNotificationPermission();
        onNotify?.(permRes === 'granted' ? '桌面通知已开启' : '浏览器未授予桌面通知权限，将使用站内提醒');
        return render(mountEl, { onRefresh });
      }
      if (e.target.closest('[data-sb-refresh]') && onRefresh) {
        await onRefresh();
        bounties.triggerNotifications();
        render(mountEl, { onRefresh });
      }
    };
  }

  function tick(mountEl) {
    mountEl?.querySelectorAll('[data-sb-expiry]').forEach((el) => {
      el.textContent = expiryCountdown(el.dataset.sbExpiry);
    });
  }

  return { render, tick };
}
