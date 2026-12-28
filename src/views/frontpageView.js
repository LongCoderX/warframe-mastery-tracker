import { renderMiniWeeklyPanel } from './weeklyCards.js';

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
  rootEl, worldState, mastery, weekly, news, profile, assets, utils, onNavigate, onOpenItem, onOpenArticle, onOpenGuide,
}) {
  const { escapeHtml, safeUrl, formatCountdown, formatNumber } = utils;
  let newsArchiveOpen = false;
  let newsTagFilter = 'all';
  let weeklyCat = 'all';
  let showAllGuides = false;
  let latestOfficialNews = [];
  let bound = false;

  const findItem = (name) => {
    const key = String(name || '').toLowerCase();
    return mastery.items.find((it) => String(it.name || '').toLowerCase() === key || String(it.en || '').toLowerCase() === key);
  };

  function attachFallbacks(scope) {
    scope?.querySelectorAll('img[data-fb-img]').forEach((img) => {
      assets.attachFallback(img, { name: img.dataset.fbName, img: img.dataset.fbImg });
    });
  }

  function renderWeeklyMini() {
    return renderMiniWeeklyPanel(weekly.getSnapshot(), { activeCat: weeklyCat, escapeHtml });
  }

  function renderEditorialGuides() {
    const allGuides = news.getEditorialGuides() || [];
    const activeAudience = profile?.isVeteran?.() ? 'veteran' : 'newbie';
    const visibleGuides = showAllGuides
      ? [
          ...allGuides.filter((g) => g.audience === activeAudience),
          ...allGuides.filter((g) => g.audience !== activeAudience),
        ]
      : allGuides.filter((g) => g.audience === activeAudience);

    const cardsHtml = visibleGuides.map((g, idx) => {
      const matched = g.thumbItem ? findItem(g.thumbItem) : null;
      const thumbSrc = matched
        ? assets.resolveItemIcon(matched)
        : assets.resolveIcon(g.thumbIcon || 'solrelay-mark');
      const fbAttrs = matched
        ? ` data-fb-name="${escapeHtml(matched.name)}" data-fb-img="${escapeHtml(matched.img || '')}"`
        : '';
      const tagClass = idx % 2 === 0 ? 'tag-pill--terracotta' : 'tag-pill--amber';
      const chipsHtml = (g.highlights || []).length
        ? `<div class="guide-card__highlights">${g.highlights.map((h) => `<span class="guide-chip">${escapeHtml(h)}</span>`).join('')}</div>`
        : '';

      return `
        <article class="paper-card pick-card guide-card" data-open-guide="${escapeHtml(g.id)}" tabindex="0" role="button" aria-label="阅读攻略：${escapeHtml(g.title)}">
          <div class="pick-card__head">
            <img class="pick-card__thumb" src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(g.title)}"${fbAttrs}>
            <div class="guide-card__title-wrap">
              <div class="guide-card__tags">
                <span class="tag-pill ${tagClass}">${escapeHtml(g.tag || '打法攻略')}</span>
                ${g.audienceLabel ? `<span class="tag-pill tag-pill--olive">${escapeHtml(g.audienceLabel)}</span>` : ''}
              </div>
              <h4>${escapeHtml(g.title)}</h4>
            </div>
          </div>
          <p>${escapeHtml(g.summary || '')}</p>
          ${chipsHtml}
          <div class="pick-card__foot">
            <span class="guide-card__meta">${escapeHtml(g.readTime || '约 3 分钟')}</span>
            <button type="button" class="btn btn-sm btn-amber" data-open-guide="${escapeHtml(g.id)}">阅读攻略 →</button>
          </div>
        </article>`;
    }).join('');

    return `
      <div class="section-rule">
        <div>
          <span class="section-kicker">EDITORS' PICKS</span>
          <h3>编辑精选专栏</h3>
          <p class="section-sub">深度打法、毕业配卡公式与高效农场攻略 · 点击卡片站内阅读全文</p>
        </div>
        <button type="button" class="btn btn-sm" data-toggle-all-guides>${showAllGuides ? '仅看当前阶段 (3) ▴' : `全部打法攻略 (${allGuides.length}) ▾`}</button>
      </div>
      <div class="picks-grid">${cardsHtml}</div>`;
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
    const subNews = officialNews.slice(1, 4);
    const cycles = worldState.computeCycles();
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

          <section id="frontpage-guides-section">${renderEditorialGuides()}</section>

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
        </aside>
      </div>`;

    attachFallbacks(rootEl);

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
      const guideEl = e.target.closest('[data-open-guide]');
      if (guideEl?.dataset.openGuide) { onOpenGuide?.(guideEl.dataset.openGuide); return; }
      if (e.target.closest('[data-toggle-all-guides]')) {
        showAllGuides = !showAllGuides;
        const box = rootEl.querySelector('#frontpage-guides-section');
        if (box) {
          box.innerHTML = renderEditorialGuides();
          attachFallbacks(box);
        }
        return;
      }
      if (e.target.closest('[data-toggle-news-archive]')) {
        newsArchiveOpen = !newsArchiveOpen;
        const box = rootEl.querySelector('#frontpage-news-archive');
        if (box) box.innerHTML = renderNewsArchive();
        const btn = rootEl.querySelector('[data-toggle-news-archive]');
        if (btn) btn.textContent = newsArchiveOpen ? '收起公告归档 ▴' : `全部官方公告 (${latestOfficialNews.length}) ▾`;
        return;
      }
      const tagBtn = e.target.closest('[data-news-tag]');
      if (tagBtn) {
        newsTagFilter = tagBtn.dataset.newsTag || 'all';
        const box = rootEl.querySelector('#frontpage-news-archive');
        if (box) box.innerHTML = renderNewsArchive();
        return;
      }
      const wkCatBtn = e.target.closest('[data-front-wk-cat]');
      if (wkCatBtn) {
        weeklyCat = wkCatBtn.dataset.frontWkCat || 'all';
        const box = rootEl.querySelector('#frontpage-weekly-box');
        if (box) {
          box.innerHTML = renderWeeklyMini();
          const list = box.querySelector('.weekly-mini-list');
          if (list) list.scrollTop = 0;
        }
        return;
      }
      if (e.target.closest('[data-weekly-scroll-top]')) {
        const list = rootEl.querySelector('#frontpage-weekly-box .weekly-mini-list');
        if (list) {
          const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
          list.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
        }
      }
    });
    rootEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('.guide-card[data-open-guide]');
      if (!card || e.target.closest('button')) return;
      e.preventDefault();
      onOpenGuide?.(card.dataset.openGuide);
    });
    rootEl.addEventListener('change', (e) => {
      if (!rootEl.querySelector('.frontpage-grid')) return;
      const cb = e.target.closest('input[data-weekly-id]');
      if (!cb) return;
      const b = rootEl.querySelector('#frontpage-weekly-box');
      const prevTop = b?.querySelector('.weekly-mini-list')?.scrollTop || 0;
      weekly.toggle(cb.dataset.weeklyId);
      if (b) {
        b.innerHTML = renderWeeklyMini();
        const list = b.querySelector('.weekly-mini-list');
        if (list) list.scrollTop = prevTop;
      }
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
