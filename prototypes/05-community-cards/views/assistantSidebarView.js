const REALMS = [
  { key: 'cetus', label: '希图斯', icon: 'cetus-sun', coolStates: new Set(['night']) },
  { key: 'vallis', label: '福尔图娜', icon: 'vallis-thermia', coolStates: new Set(['cold']) },
  { key: 'cambion', label: '魔胎之境', icon: 'deimos-wyrm', coolStates: new Set(['vome']) },
  { key: 'duviri', label: '双衍王境', icon: 'duviri-spiral', coolStates: new Set(['sorrow', 'fear']) },
];

export function createAssistantSidebarView(deps) {
  const {
    mastery, market, worldState, weekly, assets, utils,
    getSnapshot, onNavigate, onStateChanged, onToast,
  } = deps;
  const esc = utils.escapeHtml;

  const calcState = {
    ducats: 350,
    rate: null,
  };

  function getDefaultRate() {
    const suggested = market.suggestedRate(getSnapshot()?.junk);
    return Number.isFinite(suggested) && suggested > 0 ? suggested : 7.5;
  }

  function currentRate() {
    return Number.isFinite(calcState.rate) && calcState.rate > 0 ? calcState.rate : getDefaultRate();
  }

  function exportMasteryJson() {
    const json = mastery.exportJSON();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dawntenno-mastery-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast('已导出个人段位与军械库进度 JSON');
  }

  function renderClockRows(cycles) {
    return REALMS.map((realm) => {
      const c = cycles[realm.key];
      const isCool = realm.coolStates.has(c?.state);
      return `
        <div class="clock-row" data-cycle-row="${esc(realm.key)}">
          <img class="clock-icon" src="${esc(assets.resolveIcon(realm.icon))}" alt="${esc(realm.label)}" width="22" height="22" />
          <span class="clock-name">${esc(realm.label)}</span>
          <span class="clock-state ${isCool ? 'is-cool' : ''}" data-cycle-state="${esc(realm.key)}">${esc(c?.label || '—')}</span>
          <span class="clock-time mono" data-cycle-time="${esc(realm.key)}">${esc(utils.formatCountdown(c?.remainingSeconds))}</span>
        </div>`;
    }).join('');
  }

  function render(mountEl) {
    const stats = mastery.getStats();
    const masteryPct = stats.total ? Math.round((stats.mastered / stats.total) * 100) : 0;
    const week = weekly.getSnapshot();
    const weekPct = week.total ? Math.round((week.completed / week.total) * 100) : 0;
    const cycles = worldState.getCycles();
    const rate = currentRate();
    const platValue = rate > 0 ? (calcState.ducats / rate) : 0;

    mountEl.innerHTML = `
      <section class="card side-card">
        <div class="side-head">
          <h2 class="side-title">随身段位胶囊</h2>
          <span class="badge mono">${stats.mastered} / ${stats.total}</span>
        </div>
        <div class="mr-hero">
          <div>
            <div class="mr-badge mono">${esc(stats.mrLabel)}</div>
            <div class="section-sub" style="margin-top:2px">已铸造 ${stats.built} · 经验 ${utils.formatNumber(stats.masteryPoints)}</div>
          </div>
          <span class="badge badge-amber mono">${masteryPct}%</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${masteryPct}%"></div></div>
        <div class="section-sub" style="margin-top:6px;font-size:12px">距下一段位还需 <strong class="mono">${utils.formatNumber(stats.nextMrRemaining)}</strong> 经验</div>
        <div class="side-btn-row">
          <button type="button" class="btn-primary" id="exportJsonBtn" style="flex:1">导出进度 JSON</button>
          <button type="button" class="btn-pill" id="goArsenalBtn">去勾选</button>
        </div>
      </section>

      <section class="card side-card">
        <div class="side-head">
          <h2 class="side-title">四界实时时钟</h2>
          <span class="badge badge-green">每秒同步</span>
        </div>
        <div class="clock-list">${renderClockRows(cycles)}</div>
      </section>

      <section class="card side-card">
        <div class="side-head">
          <h2 class="side-title">本周必做打卡</h2>
          <span class="badge ${week.completed === week.total ? 'badge-green' : ''} mono">${week.completed}/${week.total}</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${weekPct}%"></div></div>
        <div class="weekly-list">
          ${week.tasks.map((task) => `
            <button type="button" class="weekly-item ${task.done ? 'is-done' : ''}" data-weekly-toggle="${esc(task.id)}" title="${esc(task.description)}">
              <span class="weekly-box" aria-hidden="true">${task.done ? '✓' : ''}</span>
              <span class="weekly-label">${esc(task.title)}</span>
            </button>`).join('')}
        </div>
      </section>

      <section class="card side-card">
        <div class="side-head">
          <h2 class="side-title">
            <img src="${esc(assets.resolveIcon('ducat-coin'))}" alt="" width="18" height="18" />
            <span>白金 ↔ 杜卡德换算器</span>
          </h2>
          <button type="button" class="chip-btn" id="resetCalcRateBtn">金垃圾汇率</button>
        </div>
        <div class="calc-grid">
          <div class="calc-field">
            <label for="calcDucatsInput">杜卡德 (Ducats)</label>
            <input id="calcDucatsInput" class="input-box mono" type="number" min="0" step="5" value="${esc(calcState.ducats)}" />
          </div>
          <div class="calc-field">
            <label for="calcRateInput">汇率 (杜卡德/白金)</label>
            <input id="calcRateInput" class="input-box mono" type="number" min="0.5" step="0.1" value="${esc(rate.toFixed(2))}" />
          </div>
        </div>
        <div class="preset-row">
          ${[100, 350, 500, 1000].map((v) => `
            <button type="button" class="chip-btn mono" data-ducat-preset="${v}">${v}D</button>`).join('')}
        </div>
        <div class="calc-result">
          <div style="display:flex;align-items:center;gap:7px">
            <img src="${esc(assets.resolveIcon('platinum-gem'))}" alt="白金" width="20" height="20" />
            <span style="font-size:12.5px;font-weight:700;color:var(--ink-sub)">等价白金</span>
          </div>
          <div class="calc-result-val mono" id="calcPlatOut">${utils.formatNumber(platValue, 1)} P</div>
        </div>
        <div class="calc-field" style="margin-top:8px">
          <label for="calcPlatReverse">反向输入白金 (P) → 实时换算杜卡德</label>
          <input id="calcPlatReverse" class="input-box mono" type="number" min="0" step="1" value="${esc(platValue.toFixed(1))}" />
        </div>
      </section>
    `;

    bindEvents(mountEl);
  }

  function bindEvents(mountEl) {
    const ducatEl = mountEl.querySelector('#calcDucatsInput');
    const rateEl = mountEl.querySelector('#calcRateInput');
    const platRevEl = mountEl.querySelector('#calcPlatReverse');
    const platOutEl = mountEl.querySelector('#calcPlatOut');

    function syncFromDucats() {
      const d = Math.max(0, Number(ducatEl.value) || 0);
      const r = Math.max(0.1, Number(rateEl.value) || getDefaultRate());
      calcState.ducats = d;
      calcState.rate = r;
      const p = d / r;
      if (platOutEl) platOutEl.textContent = `${utils.formatNumber(p, 1)} P`;
      if (platRevEl) platRevEl.value = p.toFixed(1);
    }

    ducatEl?.addEventListener('input', syncFromDucats);
    rateEl?.addEventListener('input', syncFromDucats);
    platRevEl?.addEventListener('input', () => {
      const p = Math.max(0, Number(platRevEl.value) || 0);
      const r = Math.max(0.1, Number(rateEl.value) || getDefaultRate());
      calcState.rate = r;
      calcState.ducats = Math.round(p * r);
      if (ducatEl) ducatEl.value = String(calcState.ducats);
      if (platOutEl) platOutEl.textContent = `${utils.formatNumber(p, 1)} P`;
    });

    mountEl.onclick = (event) => {
      if (event.target.closest('#exportJsonBtn')) return exportMasteryJson();
      if (event.target.closest('#goArsenalBtn')) return onNavigate('arsenal');
      if (event.target.closest('#resetCalcRateBtn')) {
        calcState.rate = getDefaultRate();
        if (rateEl) rateEl.value = calcState.rate.toFixed(2);
        return syncFromDucats();
      }
      const preset = event.target.closest('[data-ducat-preset]');
      if (preset && ducatEl) {
        ducatEl.value = preset.dataset.ducatPreset;
        return syncFromDucats();
      }
      const wk = event.target.closest('[data-weekly-toggle]');
      if (wk) {
        weekly.toggle(wk.dataset.weeklyToggle);
        onStateChanged();
      }
    };
  }

  function tick(mountEl) {
    if (!mountEl) return;
    const cycles = worldState.getCycles();
    for (const realm of REALMS) {
      const c = cycles[realm.key];
      const timeEl = mountEl.querySelector(`[data-cycle-time="${realm.key}"]`);
      const stateEl = mountEl.querySelector(`[data-cycle-state="${realm.key}"]`);
      if (timeEl) timeEl.textContent = utils.formatCountdown(c?.remainingSeconds);
      if (stateEl && c?.label) {
        stateEl.textContent = c.label;
        stateEl.classList.toggle('is-cool', realm.coolStates.has(c.state));
      }
    }
  }

  return { render, tick };
}
