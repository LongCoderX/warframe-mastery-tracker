const WORLD_ROWS = [
  ['cetus', 'cetus-sun', '100m 白昼 / 50m 黑夜'],
  ['vallis', 'vallis-thermia', '6m40s 温暖 / 20m 寒冷'],
  ['cambion', 'deimos-wyrm', '100m Fass / 50m Vome'],
  ['duviri', 'duviri-spiral', '每 2 小时心境轮换'],
];

const NEWS_GITHUB_URL = 'https://github.com/LongCoderX/warframe-mastery-tracker/tree/main/news';
const NEWS_RAW_URL = 'https://raw.githubusercontent.com/LongCoderX/warframe-mastery-tracker/main/news/official-zh.json';
const NEWS_SRC_LABEL = { 'official-zh': '官方中文', 'solrelay-zh': '站内中译', 'auto-zh': '自动中译' };

export function createFrontpageView({
  rootEl, worldState, mastery, market, quests, weekly, news, assets, utils, onNavigate, onOpenItem, onOpenArticle,
}) {
  const { escapeHtml, safeUrl, formatCountdown, formatNumber } = utils;
  let active3dId = '';
  let curioMode = 'preview';
  let newsArchiveOpen = false;
  let newsTagFilter = 'all';
  let latestOfficialNews = [];
  let bound = false;

  const findItem = (name) => {
    const key = String(name || '').toLowerCase();
    return mastery.items.find((it) => String(it.name || '').toLowerCase() === key || String(it.en || '').toLowerCase() === key);
  };

  function renderCurioBox() {
    const catalog = assets.get3dCatalog();
    if (!catalog.length) return '<p class="curio-desc">暂无 3D 器物目录。</p>';
    const cur = catalog.find((m) => m.id === active3dId) || catalog[0];
    active3dId = cur.id;
    const isBp = curioMode === 'blueprint';
    return `
      <div class="curio-tabs">${catalog.map((m) => `<button type="button" class="curio-tab${m.id === cur.id ? ' is-active' : ''}" data-curio-id="${escapeHtml(m.id)}">${escapeHtml(m.nameZh.slice(0, 4))}</button>`).join('')}</div>
      <div class="curio-stage"><img src="${escapeHtml(isBp ? cur.blueprintUrl : cur.previewUrl)}" alt="${escapeHtml(cur.nameZh)}" loading="lazy"></div>
      <div class="curio-mode-bar">
        <strong>${escapeHtml(cur.nameZh)}</strong>
        <button type="button" class="btn btn-sm btn-amber" data-curio-toggle>${isBp ? '切换 3D 实景' : '查看工程蓝图'}</button>
      </div>
      <p class="curio-desc">${escapeHtml(cur.desc)}</p>
      <div class="quest-rewards" style="margin-top:8px;">
        <span class="tag-pill">${escapeHtml(cur.category)}</span>
        <span class="tag-pill">${formatNumber(cur.stats?.triangles || 0)} 三角面</span>
        <span class="tag-pill tag-pill--olive">${formatNumber(cur.stats?.parts || 0)} 构件</span>
      </div>`;
  }

  function renderWeeklyMini() {
    const snap = weekly.getSnapshot();
    const rows = snap.tasks.map((t) => `
      <label class="weekly-check${t.done ? ' is-done' : ''}">
        <input type="checkbox" data-weekly-id="${escapeHtml(t.id)}" ${t.done ? 'checked' : ''}>
        <span><strong>${escapeHtml(t.title)}</strong><span>${escapeHtml(t.description)}</span></span>
      </label>`).join('');
    return `<div class="side-panel__head"><h3>本周必做速勾</h3><span class="tag-pill tag-pill--olive">${snap.completed}/${snap.total}</span></div><div class="weekly-mini-list">${rows}</div>`;
  }

  function renderNewsArchive() {
    if (!newsArchiveOpen || !latestOfficialNews.length) return '';
    const tags = ['all', ...Array.from(new Set(latestOfficialNews.map((n) => n.tag).filter(Boolean)))];
    const filtered = newsTagFilter === 'all'
      ? latestOfficialNews
      : latestOfficialNews.filter((n) => n.tag === newsTagFilter);
    const pillsHtml = tags.map((t) => (
      `<button type="button" class="filter-pill${newsTagFilter === t ? ' is-active' : ''}" data-news-tag="${escapeHtml(t)}">${t === 'all' ? `全部 (${latestOfficialNews.length})` : escapeHtml(t)}</button>`
    )).join('');
    const listHtml = filtered.map((item) => {
      const href = safeUrl(item.url);
      const srcLabel = NEWS_SRC_LABEL[item.translationSource] || '中译';
      return `
        <article class="news-archive-row">
          <div class="news-archive-row__meta">
            <span class="tag-pill tag-pill--amber">${escapeHtml(item.tag || '官方公告')}</span>
            <span class="tag-pill">${escapeHtml(srcLabel)}</span>
            <span class="news-archive-row__date">${escapeHtml(item.date || '')}</span>
          </div>
          <div class="news-archive-row__body">
            <div class="news-archive-row__head">
              <button type="button" class="news-archive-row__title" data-open-news="${escapeHtml(item.id)}">${escapeHtml(item.title)}</button>
              <div class="news-archive-row__actions">
                <button type="button" class="btn btn-sm btn-amber" data-open-news="${escapeHtml(item.id)}">站内阅读</button>
                ${href ? `<a class="btn btn-sm" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">原文 ↗</a>` : ''}
              </div>
            </div>
            ${item.summary ? `<p class="news-archive-row__sum">${escapeHtml(item.summary)}</p>` : ''}
            ${item.enTitle && item.enTitle !== item.title ? `<div class="news-archive-row__en">${escapeHtml(item.enTitle)}</div>` : ''}
          </div>
        </article>`;
    }).join('');
    return `
      <section class="paper-card news-archive-panel">
        <div class="news-archive-head">
          <div>
            <span class="section-kicker">OPEN GITHUB ARCHIVE</span>
            <h3>Warframe 官方公告中文归档（${filtered.length}/${latestOfficialNews.length}）</h3>
          </div>
          <div class="pill-group">
            <a class="btn btn-sm" href="${NEWS_GITHUB_URL}" target="_blank" rel="noopener noreferrer">GitHub 目录 ↗</a>
            <a class="btn btn-sm btn-amber" href="${NEWS_RAW_URL}" target="_blank" rel="noopener noreferrer">开放 JSON ↗</a>
            <button type="button" class="btn btn-sm" data-toggle-news-archive>收起</button>
          </div>
        </div>
        <div class="pill-group" style="margin-bottom:12px;">${pillsHtml}</div>
        <div class="news-archive-list">${listHtml}</div>
      </section>`;
  }

  function render(worldSnap) {
    const brief = news.getVersionBrief();
    const officialNews = Array.isArray(worldSnap?.news) && worldSnap.news.length
      ? worldSnap.news
      : (brief.highlights || []);
    latestOfficialNews = officialNews;
    const leadNews = officialNews[0] || {
      title: '前往 Warframe 官方新闻中心查看最新公告',
      url: 'https://www.warframe.com/news',
      date: brief.updatedAt,
      tag: '官方公告',
    };
    const leadNewsHref = safeUrl(leadNews.url) || 'https://www.warframe.com/news';
    const subNews = officialNews.slice(1, 4);
    const leadBuild = news.getPopularBuilds()[1] || news.getPopularBuilds()[0];
    const baro = market.getBaroSnapshot();
    const baroCmp = market.compareBaro(baro, { auto: true });
    const bestBaro = baroCmp.rows.filter((r) => r.conclusion === 'coin' && r.savings != null).sort((a, b) => b.savings - a.savings)[0];
    const nextQuest = quests.nextMainQuest();
    const qStats = quests.getStats();
    const cycles = worldState.computeCycles();
    const buildItem = findItem(leadBuild?.frame);
    const spotlights = assets.getFeaturedItems().map((fi) => ({ fi, matched: findItem(fi.name) })).filter((x) => x.matched).slice(0, 4);

    const hlHtml = subNews.map((item) => {
      const srcTag = item.translationSource === 'solrelay-zh' || item.translationSource === 'auto-zh' ? ' · 站内中译' : '';
      return `
        <button type="button" class="hero-hl" data-open-news="${escapeHtml(item.id)}">
          <div class="hero-hl__meta">
            <span>${escapeHtml(item.tag || '官方公告')}${srcTag}</span>
            <span>${escapeHtml(item.date || '')}</span>
          </div>
          <strong>${escapeHtml(item.title)}</strong>
          <span class="hero-hl__more">${escapeHtml(item.summary || '点击站内阅读全文')}</span>
        </button>`;
    }).join('');

    const cyclesHtml = WORLD_ROWS.map(([key, icon, sub]) => {
      const c = cycles[key];
      const pct = Math.round((c?.progress || 0) * 100);
      return `
        <div class="cycle-row" data-live-cycle="${key}">
          <div class="cycle-row__top">
            <img class="cycle-row__icon" src="${escapeHtml(assets.resolveIcon(icon))}" alt="${escapeHtml(c?.name || key)}">
            <span class="cycle-row__name">${escapeHtml(c?.name || key)} <span class="tag-pill tag-pill--amber" data-cycle-label>${escapeHtml(c?.label || '—')}</span></span>
            <span class="cycle-row__time" data-cycle-time>${escapeHtml(formatCountdown(c?.remainingSeconds))}</span>
          </div>
          <div class="cycle-progress"><span data-cycle-bar style="width:${pct}%"></span></div>
          <div style="font-size:11px;color:var(--ink-muted);margin-top:4px;">${escapeHtml(sub)}</div>
        </div>`;
    }).join('');

    const spotlightHtml = spotlights.map(({ fi, matched }) => `
      <button type="button" class="spotlight-card" data-open-item="${escapeHtml(matched.id)}">
        <img src="${escapeHtml(assets.resolveItemIcon(matched))}" alt="${escapeHtml(matched.name)}" data-fb-name="${escapeHtml(matched.name)}" data-fb-img="${escapeHtml(matched.img || '')}">
        <span><strong>${escapeHtml(matched.name)}</strong><span>${escapeHtml(fi.curationRole || fi.type)}</span></span>
      </button>`).join('');

    const RELAY_ZH = {
      'Larunda Relay (Mercury)': '水星 · 拉伦达中继站',
      'Strata Relay (Earth)': '地球 · 斯特拉塔中继站',
      'Kronia Relay (Saturn)': '土星 · 克罗尼亚中继站',
      'Orcus Relay (Pluto)': '冥王星 · 奥克斯中继站',
      'Vesper Relay (Venus)': '金星 · 维斯珀中继站',
    };
    const baroLoc = RELAY_ZH[baro?.location] || baro?.location || '虚空中继站';
    const actMs = baro?.activation ? Date.parse(baro.activation) - Date.now() : NaN;
    const baroAway = !baro?.active && !(baro?.inventory || []).length;
    const baroHeadline = baroAway
      ? (Number.isFinite(actMs) && actMs > 0 ? `返航倒计时 ${formatCountdown(actMs / 1000)}` : '巴罗筹备返航中')
      : `${baroCmp.summary.coin} 件可交易币买更省`;
    const baroCopy = bestBaro
      ? `首推可交易「${escapeHtml(bestBaro.zh || bestBaro.en)}」：按建议汇率（${formatNumber(baroCmp.rate, 2)} 币/p）折合 ${formatNumber(bestBaro.coinCost, 1)}p，较市价省 ${formatNumber(bestBaro.savings, 1)}p。`
      : baroAway
        ? `虚空商人目前尚未抵达，下期将现身「${escapeHtml(baroLoc)}」。离港期间可先刷虚空裂缝或囤低价金垃圾备好杜卡德。`
        : `共收录 ${formatNumber(baroCmp.summary.tradable)} 件可交易奸商商品，支持自定义汇率直达 WFM 中文站比价。`;

    const starterGuide = news.getBeginnerGuide();
    const pickFrames = (starterGuide?.starterFrames || []).slice(0, 2).map((f) => ({ ...f, item: findItem(f.en) }));
    const pickWeapons = (starterGuide?.starterWeapons || []).slice(0, 3).map((w) => ({ ...w, item: findItem(w.en) }));
    const gearButtonsHtml = [
      ...pickFrames.map((f) => `<button type="button" class="mini-gear-btn" data-open-item="${escapeHtml(f.item?.id || '')}">甲 · ${escapeHtml(f.name)}</button>`),
      ...pickWeapons.map((w) => `<button type="button" class="mini-gear-btn" data-open-item="${escapeHtml(w.item?.id || '')}">武 · ${escapeHtml(w.name)}</button>`),
    ].join('');

    rootEl.innerHTML = `
      <div class="frontpage-grid">
        <div class="frontpage-lead">
          <article class="hero-story">
            <div class="hero-story__media">
              <img class="hero-story__img" src="${escapeHtml(assets.resolveGenerated('hero-cetus-dawn'))}" alt="晨曦希图斯奥罗金高塔">
              <div class="hero-story__scrim"></div>
              <div class="hero-story__content">
                <span class="hero-kicker">${escapeHtml(leadNews.tag || '官方公告')}${leadNews.date ? ` · ${escapeHtml(leadNews.date)}` : ''}</span>
                <h2 class="hero-title"><button type="button" class="hero-title-link" data-open-news="${escapeHtml(leadNews.id || '')}">${escapeHtml(leadNews.title)}</button></h2>
                <p class="hero-summary">
                  <span>${escapeHtml(leadNews.summary || '同步自 Warframe 官方公告频道，点击即可在本站直接阅读中文全文。')}</span>
                  <button type="button" class="hero-action-btn" data-open-news="${escapeHtml(leadNews.id || '')}">阅读全文</button>
                  <button type="button" class="hero-action-btn" data-toggle-news-archive>${newsArchiveOpen ? '收起公告归档 ▴' : `全部官方公告 (${officialNews.length}) ▾`}</button>
                  <a class="hero-all-link" href="${NEWS_GITHUB_URL}" target="_blank" rel="noopener noreferrer">GitHub 开源中译 ↗</a>
                </p>
                <div class="hero-highlights">${hlHtml}</div>
              </div>
            </div>
          </article>
          <div id="frontpage-news-archive">${renderNewsArchive()}</div>

          <section>
            <div class="section-rule">
              <div><span class="section-kicker">EDITORS' PICKS</span><h3>编辑精选专栏</h3></div>
              <span style="font-size:12px;color:var(--ink-muted);">每日严选配卡、虚空商队与星图进度指南</span>
            </div>
            <div class="picks-grid">
              <article class="paper-card pick-card">
                <div class="pick-card__head">
                  <img class="pick-card__thumb" src="${escapeHtml(assets.resolveItemIcon(buildItem || { img: 'WispPrime.png' }))}" alt="${escapeHtml(leadBuild?.frame || 'Wisp Prime')}" data-fb-name="${escapeHtml(leadBuild?.frame || '')}" data-fb-img="${escapeHtml(buildItem?.img || 'WispPrime.png')}">
                  <div><span class="tag-pill tag-pill--amber">热门配卡</span><h4>${escapeHtml(leadBuild?.frame || 'Wisp Prime')} · ${escapeHtml(leadBuild?.role || '')}</h4></div>
                </div>
                <p>${escapeHtml(leadBuild?.playstyle || '')}</p>
                <div class="pick-card__foot"><span>核心 MOD ${(leadBuild?.mods || []).length} 张</span><button type="button" class="btn btn-sm" data-goto="weekly">完整配卡 →</button></div>
              </article>
              <article class="paper-card pick-card">
                <div class="pick-card__head">
                  <img class="pick-card__thumb" src="${escapeHtml(assets.resolveIcon('baro-prism'))}" alt="巴罗奸商">
                  <div><span class="tag-pill tag-pill--terracotta">巴罗速递</span><h4>${escapeHtml(baroHeadline)}</h4></div>
                </div>
                <p>${baroCopy}</p>
                <div class="pick-card__foot"><span>${escapeHtml(baroLoc)}</span><button type="button" class="btn btn-sm" data-goto="market" data-subtab="${baroAway ? 'junk' : 'baro'}">${baroAway ? '看金垃圾 →' : '进入比价 →'}</button></div>
              </article>
              <article class="paper-card pick-card">
                <div class="pick-card__head">
                  <img class="pick-card__thumb" src="${escapeHtml(assets.resolveIcon('solrelay-mark'))}" alt="萌新开图主线优先">
                  <div><span class="tag-pill tag-pill--olive">萌新开图 · 主线优先</span><h4>${nextQuest ? `优先推主线：${escapeHtml(nextQuest.name)}` : '主线已全部达成'}</h4></div>
                </div>
                <p>沿星球接合点直推主线（尽早加满研氏族、提前备航道星舰与虚空锐将）。建议搭配高生存战甲 + 主力输出武器平稳开荒：</p>
                <div class="mini-gear-row">${gearButtonsHtml}</div>
                <div class="pick-card__foot"><span>任务进度 ${qStats.done}/${qStats.total}</span><button type="button" class="btn btn-sm" data-goto="quests">开图攻略 →</button></div>
              </article>
            </div>
          </section>

          <section>
            <div class="section-rule">
              <div><span class="section-kicker">FEATURED ARMORY</span><h3>典藏战甲图鉴速览</h3></div>
              <button type="button" class="btn btn-sm" data-goto="arsenal">浏览全部 ${formatNumber(mastery.items.length)} 件装备 →</button>
            </div>
            <div class="spotlight-grid">${spotlightHtml}</div>
          </section>
        </div>

        <aside class="frontpage-side" aria-label="始源实况边栏">
          <section class="paper-card side-panel">
            <div class="side-panel__head"><h3>四界实时时钟</h3><span class="tag-pill tag-pill--amber">每秒同步</span></div>
            <div class="cycle-list">${cyclesHtml}</div>
          </section>
          <section class="paper-card side-panel" id="frontpage-weekly-box">${renderWeeklyMini()}</section>
          <section class="paper-card side-panel">
            <div class="side-panel__head"><h3>3D 典藏器物速览</h3><span class="tag-pill">Orokin CAD</span></div>
            <div id="frontpage-curio-box">${renderCurioBox()}</div>
          </section>
        </aside>
      </div>`;

    rootEl.querySelectorAll('img[data-fb-img]').forEach((img) => {
      assets.attachFallback(img, { name: img.dataset.fbName, img: img.dataset.fbImg });
    });

    if (bound) return;
    bound = true;
    rootEl.addEventListener('click', (e) => {
      if (!rootEl.querySelector('.frontpage-grid')) return;
      const g = e.target.closest('[data-goto]');
      if (g) { onNavigate?.(g.dataset.goto, { subtab: g.dataset.subtab }); return; }
      const o = e.target.closest('[data-open-item]');
      if (o?.dataset.openItem) { onOpenItem?.(o.dataset.openItem); return; }
      const n = e.target.closest('[data-open-news]');
      if (n?.dataset.openNews) { onOpenArticle?.(n.dataset.openNews); return; }
      const tab = e.target.closest('[data-curio-id]');
      if (tab) { active3dId = tab.dataset.curioId; const b = rootEl.querySelector('#frontpage-curio-box'); if (b) b.innerHTML = renderCurioBox(); return; }
      if (e.target.closest('[data-curio-toggle]')) { curioMode = curioMode === 'preview' ? 'blueprint' : 'preview'; const b = rootEl.querySelector('#frontpage-curio-box'); if (b) b.innerHTML = renderCurioBox(); return; }
      if (e.target.closest('[data-toggle-news-archive]')) {
        newsArchiveOpen = !newsArchiveOpen;
        const box = rootEl.querySelector('#frontpage-news-archive');
        if (box) box.innerHTML = renderNewsArchive();
        const btn = rootEl.querySelector('.hero-action-btn');
        if (btn) btn.textContent = newsArchiveOpen ? '收起公告归档 ▴' : `全部官方公告 (${latestOfficialNews.length}) ▾`;
        return;
      }
      const tagBtn = e.target.closest('[data-news-tag]');
      if (tagBtn) {
        newsTagFilter = tagBtn.dataset.newsTag || 'all';
        const box = rootEl.querySelector('#frontpage-news-archive');
        if (box) box.innerHTML = renderNewsArchive();
      }
    });
    rootEl.addEventListener('change', (e) => {
      if (!rootEl.querySelector('.frontpage-grid')) return;
      const cb = e.target.closest('input[data-weekly-id]');
      if (!cb) return;
      weekly.toggle(cb.dataset.weeklyId);
      const b = rootEl.querySelector('#frontpage-weekly-box');
      if (b) b.innerHTML = renderWeeklyMini();
    });
  }

  function tick(cycles) {
    for (const [key] of WORLD_ROWS) {
      const row = rootEl.querySelector(`[data-live-cycle="${key}"]`);
      const c = cycles[key];
      if (!row || !c) continue;
      const lbl = row.querySelector('[data-cycle-label]');
      const tm = row.querySelector('[data-cycle-time]');
      const bar = row.querySelector('[data-cycle-bar]');
      if (lbl) lbl.textContent = c.label;
      if (tm) tm.textContent = formatCountdown(c.remainingSeconds);
      if (bar) bar.style.width = `${Math.round((c.progress || 0) * 100)}%`;
    }
  }

  return { render, tick };
}
