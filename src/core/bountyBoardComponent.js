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
    .sb-wrap{display:flex;flex-direction:column;gap:18px}
    .sb-card{background:var(--bg-card,#FFFDF9);border:1px solid var(--border-sand,#E8DCCB);border-radius:var(--radius-md,8px);padding:18px 20px;box-shadow:var(--shadow-paper,0 2px 10px rgba(41,37,36,.05))}
    .sb-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
    .sb-title{margin:0;font-family:var(--font-serif,Georgia,serif);font-size:19px;font-weight:700;color:var(--ink,#292524)}
    .sb-sub{margin:2px 0 0;font-size:12.5px;color:var(--ink-muted,#6B5E52)}
    .sb-watch-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sb-input,.sb-select{height:36px;padding:0 12px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-strong,#D2C0A8);background:#fff;color:var(--ink,#292524);font-size:13px}
    .sb-input{flex:1;min-width:200px}
    .sb-btn{height:36px;padding:0 14px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-strong,#D2C0A8);background:var(--bg-card,#FFFDF9);color:var(--ink-soft,#443C36);cursor:pointer;font-size:13px;font-weight:600;transition:background .15s,border-color .15s}
    .sb-btn:hover{background:var(--bg-hover,#EFE4D4)}
    .sb-btn-primary{background:var(--terracotta,#C2410C);border-color:var(--terracotta,#C2410C);color:#FFFDF9}
    .sb-btn-primary:hover{background:#9A3412;border-color:#9A3412}
    .sb-btn-sm{height:28px;padding:0 10px;font-size:12px}
    .sb-btn-active{background:var(--amber-soft,#FEF3C7);border-color:var(--amber,#D97706);color:var(--amber-text,#B45309)}
    .sb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;align-items:center}
    .sb-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:999px;font-size:12px;border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-tint,#F3EBE0);color:var(--ink-soft,#443C36);cursor:pointer}
    .sb-chip:hover{border-color:var(--amber,#D97706)}
    .sb-chip.is-hit{background:var(--terracotta-soft,#FFEDD5);border-color:var(--terracotta,#C2410C);color:var(--terracotta,#C2410C);font-weight:600}
    .sb-chip.is-off{opacity:.5;text-decoration:line-through}
    .sb-chip-x{border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px}
    .sb-tabs{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sb-tab{display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-card,#FFFDF9);color:var(--ink-soft,#443C36);font-size:13px;font-weight:600;cursor:pointer}
    .sb-tab.is-active{background:var(--ink,#292524);border-color:var(--ink,#292524);color:#FFFDF9}
    .sb-plain-grid{display:flex;flex-direction:column;gap:16px}
    .sb-plain-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--border-sand,#E8DCCB);margin-bottom:14px}
    .sb-plain-id{display:flex;align-items:center;gap:10px}
    .sb-plain-id img{width:28px;height:28px}
    .sb-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px}
    .sb-job{border:1px solid var(--border-sand,#E8DCCB);border-radius:var(--radius-md,8px);padding:13px 14px;background:var(--bg-card,#FFFDF9);display:flex;flex-direction:column;gap:8px}
    .sb-job.is-matched{border-color:var(--terracotta,#C2410C);background:#FFF9F2}
    .sb-job-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
    .sb-job-title{font-size:14.5px;font-weight:700;color:var(--ink,#292524)}
    .sb-job-en{font-size:11.5px;color:var(--ink-muted,#6B5E52)}
    .sb-badges{display:flex;flex-wrap:wrap;gap:5px}
    .sb-badge{font-size:11px;padding:2px 7px;border-radius:2px;background:var(--bg-tint,#F3EBE0);color:var(--ink-soft,#443C36);font-weight:600}
    .sb-badge.sp{background:#FEE2E2;color:#991B1B}
    .sb-badge.narmer{background:var(--amber-soft,#FEF3C7);color:var(--amber-text,#B45309)}
    .sb-badge.vault{background:#E0F2FE;color:#075985}
    .sb-badge.hit{background:var(--terracotta,#C2410C);color:#FFFDF9}
    .sb-rewards{display:flex;flex-wrap:wrap;gap:5px}
    .sb-rw{font-size:11.5px;padding:3px 8px;border-radius:4px;border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-paper,#FAF6F0);color:var(--ink-soft,#443C36);cursor:pointer}
    .sb-rw:hover{border-color:var(--amber,#D97706);background:var(--amber-soft,#FEF3C7)}
    .sb-rw.is-hit{background:var(--terracotta-soft,#FFEDD5);border-color:var(--terracotta,#C2410C);color:var(--terracotta,#C2410C);font-weight:700}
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

    const watchesHtml = evalRes.watches.length
      ? `<div class="sb-chips">
          <span class="sb-sub" style="margin:0">我的监控：</span>
          ${evalRes.watches.map((w) => {
            const hitCount = evalRes.alerts.filter((a) => a.watchId === w.id).length;
            const plainLbl = PLAIN_OPTIONS.find(([k]) => k === w.plainId)?.[1]?.split('·')[0]?.trim() || '全部';
            return `<span class="sb-chip ${hitCount ? 'is-hit' : ''} ${w.enabled ? '' : 'is-off'}">
              <span data-sb-toggle-watch="${esc(w.id)}" title="点击暂停或恢复监控">${esc(w.keyword)} · ${esc(plainLbl)}${hitCount ? ` (${hitCount})` : ''}</span>
              <button type="button" class="sb-chip-x" data-sb-del-watch="${esc(w.id)}" aria-label="删除监控">×</button>
            </span>`;
          }).join('')}
        </div>`
      : '';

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
              <h3 class="sb-title" style="font-size:16.5px">${esc(plain.nameZh)}</h3>
              <div class="sb-sub">${esc(plain.factionZh)} · 当前 ${plain.jobs.length} 项赏金</div>
            </div>
          </div>
          <div class="sb-badges">
            <span class="sb-badge">本轮剩余 <strong class="mono" data-sb-expiry="${esc(plain.expiry || '')}">${esc(expiryCountdown(plain.expiry))}</strong></span>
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
                <button type="button" class="sb-btn sb-btn-sm" data-sb-watch-job="${esc(job.titleZh)}" data-sb-watch-plain="${esc(plain.id)}" title="加入监控提醒">监控</button>
              </div>
              <div class="sb-badges">
                <span class="sb-badge ${tagCls}">${esc(job.tierTag)}</span>
                <span class="sb-badge">${utils.formatNumber(job.stages)} 阶段</span>
                ${matchedKws.map((k) => `<span class="sb-badge hit">命中 · ${esc(k)}</span>`).join('')}
              </div>
              <div class="sb-rewards" title="点击任意奖励一键添加监控">
                ${(job.rewards || []).map((rw) => {
                  const rwHit = matchedKws.some((k) => rw.zh.toLowerCase().includes(k.toLowerCase()) || rw.en.toLowerCase().includes(k.toLowerCase()));
                  return `<button type="button" class="sb-rw ${rwHit ? 'is-hit' : ''}" data-sb-watch-job="${esc(rw.zh.replace(/^\d[\d,]*×\s*/, ''))}" data-sb-watch-plain="${esc(plain.id)}">${esc(rw.zh)}</button>`;
                }).join('')}
              </div>
            </article>`;
          }).join('') : '<div class="sb-sub">当前筛选条件下暂无赏金任务。</div>'}
        </div>
      </section>
    `).join('');

    mountEl.innerHTML = `
      <div class="sb-wrap">
        <section class="sb-card">
          <div class="sb-head">
            <div>
              <h2 class="sb-title">全平原赏金任务监控</h2>
              <p class="sb-sub">同步夜灵平野、奥布山谷、魔胎之境全部赏金与掉落池；点击任意奖励或输入关键词即可添加监控。</p>
            </div>
            <div class="sb-tabs">
              ${evalRes.totalAlerts ? `<button type="button" class="sb-btn sb-btn-sm ${state.onlyMatched ? 'sb-btn-active' : ''}" data-sb-only-matched="1">${state.onlyMatched ? '显示全部' : `仅看命中 (${evalRes.totalAlerts})`}</button>` : ''}
              <button type="button" class="sb-btn sb-btn-sm" data-sb-toggle-sound="1">${prefs.soundAlert ? '提示音：开' : '提示音：关'}</button>
              <button type="button" class="sb-btn sb-btn-sm" data-sb-req-notif="1">${perm === 'granted' && prefs.desktopNotify ? '桌面通知：已开' : '开启桌面通知'}</button>
              ${onRefresh ? '<button type="button" class="sb-btn sb-btn-sm sb-btn-primary" data-sb-refresh="1">刷新赏金</button>' : ''}
            </div>
          </div>
          <form class="sb-watch-form" id="sbWatchForm">
            <input type="text" class="sb-input" id="sbWatchInput" placeholder="输入想监控的奖励或任务名（如 阿耶精华 / 闪烁体 / 家族债券 / Xaku）…" />
            <select class="sb-select" id="sbWatchPlain">
              ${PLAIN_OPTIONS.map(([k, lbl]) => `<option value="${k}" ${state.addPlain === k ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
            </select>
            <button type="submit" class="sb-btn sb-btn-primary">添加监控</button>
          </form>
          ${watchesHtml}
          <div class="sb-chips"><span class="sb-sub" style="margin:0">常用监控：</span>${presetsHtml}</div>
        </section>

        <section class="sb-card" style="padding:12px 18px">
          <div class="sb-head" style="margin-bottom:0">
            <div class="sb-tabs">
              ${PLAIN_OPTIONS.map(([k, lbl]) => `<button type="button" class="sb-tab ${state.plainFilter === k ? 'is-active' : ''}" data-sb-plain="${k}">${esc(lbl)}</button>`).join('')}
            </div>
            <input type="search" class="sb-input" id="sbFilterSearch" style="max-width:260px" placeholder="检索任务或掉落奖励…" value="${esc(state.search)}" />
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
        onNotify?.(`已添加监控「${res.watch.keyword}」${trig.alerts.some((a) => a.watchId === res.watch.id) ? '（当前已命中）' : ''}`);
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
      if (delBtn) {
        bounties.removeWatch(delBtn.dataset.sbDelWatch);
        if (!bounties.evaluate().totalAlerts) state.onlyMatched = false;
        return render(mountEl, { onRefresh });
      }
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
        onNotify?.(permRes === 'granted' ? '桌面通知已开启' : '浏览器未授予桌面通知权限，将使用站内高亮');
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
