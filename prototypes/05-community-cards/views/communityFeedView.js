export function createCommunityFeedView(deps) {
  const {
    mastery, market, quests, news, assets, utils,
    getSnapshot, onNavigate, onOpenItem, onSelectJunkTier,
  } = deps;
  const esc = utils.escapeHtml;

  const findMasteryItem = (name) => {
    const key = String(name || '').toLowerCase();
    return mastery.items.find((i) => i.name?.toLowerCase() === key || i.en?.toLowerCase() === key) || null;
  };
  const rankCls = (i) => (i === 0 ? 'is-top1' : i === 1 ? 'is-top2' : i === 2 ? 'is-top3' : '');

  function render(mountEl) {
    const snap = getSnapshot() || {};
    const junk = snap.junk || market.getJunkSnapshot();
    const baro = snap.baro || market.getBaroSnapshot();
    const mStats = mastery.getStats();
    const qStats = quests.getStats();
    const guideData = news.getAll();
    const featured = assets.getFeaturedItems().slice(0, 5);
    const models3d = assets.get3dCatalog();

    const topBaro = market.getTopTradableBaro(baro, { junkSnapshot: junk, limit: 5 }).rows;
    const goldJunk = market.filterJunk(junk, { tier: 'gold', sort: 'wa', order: 'asc' }).items.slice(0, 5);
    const heroUrl = esc(assets.resolveGenerated('hero-community-plaza'));

    const featuredHtml = featured.map((f) => {
      const match = findMasteryItem(f.name);
      return `<button type="button" class="featured-mini" data-featured-item="${esc(match?.id || '')}">
        <img src="${esc(assets.resolveItemIcon(f))}" alt="${esc(f.name)}" data-fb-featured="${esc(f.name)}" />
        <div style="min-width:0"><div class="featured-mini-name">${esc(f.name)}</div><div class="featured-mini-role">${esc(f.type || '人气战甲')}</div></div>
      </button>`;
    }).join('');

    const baroRowsHtml = topBaro.length
      ? topBaro.map((row, idx) => {
        const saveText = row.savings != null
          ? (row.savings >= 0 ? `币买省 ${utils.formatNumber(row.savings, 1)}P` : `白金省 ${utils.formatNumber(Math.abs(row.savings), 1)}P`)
          : row.conclusionLabel;
        const wfmHref = utils.safeUrl(row.wfmUrl);
        return `<div class="rank-row" style="cursor:pointer" data-jump-route="baro">
          <span class="rank-num ${rankCls(idx)}">${idx + 1}</span>
          <img class="rank-thumb" src="${esc(assets.resolveMarketIcon(row))}" alt="${esc(row.zh || row.en)}" data-fb-label="${esc(row.zh || row.en)}" />
          <div class="rank-body">
            <div class="rank-title">${esc(row.zh || row.en)} <span class="badge badge-green" style="font-size:10.5px;padding:1px 6px;vertical-align:middle">可交易</span></div>
            <div class="rank-meta mono"><span>${esc(row.en || '')}</span><span>·</span><span>${utils.formatNumber(row.ducats)}D</span><span>·</span><span>市场 ${utils.formatNumber(row.platCost)}P</span></div>
          </div>
          <div class="rank-right" style="display:flex;align-items:center;gap:6px">
            <span class="badge ${row.conclusion === 'coin' ? 'badge-green' : 'badge-amber'}">${esc(saveText)}</span>
            ${wfmHref ? `<a class="btn-ghost" style="padding:3px 8px;font-size:11.5px;text-decoration:none" href="${esc(wfmHref)}" target="_blank" rel="noopener noreferrer" data-stop-jump="1">WFM ↗</a>` : ''}
          </div>
        </div>`;
      }).join('')
      : '<div class="section-sub">暂无可交易巴罗库存数据，点击右上角刷新同步。</div>';

    const junkRowsHtml = goldJunk.length
      ? goldJunk.map((row, idx) => `<button type="button" class="rank-row" data-jump-gold="1">
          <span class="rank-num ${rankCls(idx)}">${idx + 1}</span>
          <img class="rank-thumb" src="${esc(assets.resolveMarketIcon(row))}" alt="${esc(row.zh || row.en)}" data-fb-label="${esc(row.zh || row.en)}" />
          <div class="rank-body"><div class="rank-title">${esc(row.zh || row.en)}</div><div class="rank-meta mono"><span>均价 ${utils.formatNumber(row.wa, 1)}P</span><span>·</span><span>中位 ${utils.formatNumber(row.median, 1)}P</span></div></div>
          <div class="rank-right"><span class="badge mono">${utils.formatNumber(row.dpp, 2)} D/P</span></div>
        </button>`).join('')
      : '<div class="section-sub">暂无垃圾行情快照。</div>';

    const buildsHtml = guideData.builds.map((b) => {
      const match = findMasteryItem(b.frame);
      return `<article class="card card-hover build-card">
        <div class="build-head">
          <img class="build-avatar" src="${esc(assets.resolveItemIcon(match || {}))}" alt="${esc(b.frame)}" data-fb-frame="${esc(b.frame)}" />
          <div style="min-width:0;flex:1">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px"><strong style="font-size:15px">${esc(b.frame)}</strong><span class="badge">${esc(b.role)}</span></div>
            <div class="section-sub" style="margin-top:3px;font-size:12.5px">${esc(b.playstyle)}</div>
          </div>
        </div>
        <div class="tag-row">${b.mods.slice(0, 4).map((m) => `<span class="tag-chip">${esc(m)}</span>`).join('')}</div>
        <div style="display:flex;gap:8px;margin-top:auto">
          ${match ? `<button type="button" class="btn-pill" data-open-item="${esc(match.id)}">查看装备详情</button>` : ''}
          <button type="button" class="btn-ghost" data-jump-route="builds">完整配卡 →</button>
        </div>
      </article>`;
    }).join('');

    const tipsHtml = [
      ...guideData.version.highlights.map((h) => `<button type="button" class="tip-card" data-jump-route="roadmap">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%"><strong style="font-size:13.5px">${esc(h.title)}</strong><span class="badge">${esc(h.tag)}</span></div>
        <span class="section-sub" style="margin:0;font-size:12.5px">${esc(h.detail)}</span>
      </button>`),
      ...guideData.tips.slice(0, 3).map((t) => `<button type="button" class="tip-card" data-jump-route="roadmap">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%"><strong style="font-size:13.5px">${esc(t.title)}</strong><span class="badge badge-amber">${esc(t.category)}</span></div>
        <span class="section-sub" style="margin:0;font-size:12.5px">${esc(t.detail)}</span>
      </button>`),
    ].join('');

    const galleryHtml = models3d.map((m) => `<button type="button" class="featured-mini" data-jump-route="showcase3d" style="padding:10px">
      <img src="${esc(m.previewUrl)}" alt="${esc(m.nameZh)}" style="width:46px;height:46px;object-fit:contain" />
      <div style="min-width:0"><div class="featured-mini-name">${esc(m.nameZh)}</div><div class="featured-mini-role mono">${m.stats?.triangles || 0} 三角面 · 3D 展柜</div></div>
    </button>`).join('');

    mountEl.innerHTML = `
      <section class="hero-banner">
        <img class="hero-bg" src="${heroUrl}" alt="暖橘晨光中继站社区广场" />
        <div class="hero-scrim" aria-hidden="true"></div>
        <div class="hero-content">
          <div class="hero-pill-row">
            <span class="hero-tag">DAWNTENNO · 社区广场</span>
            <span class="hero-tag mono">${mStats.total} 装备 · ${junk?.items?.length || 605} 行情 · ${qStats.total} 任务</span>
            <span class="hero-tag">${esc(guideData.version.version)}</span>
          </div>
          <h1 class="hero-title">早安，天诺战士！今天从哪条星图攻略开始？</h1>
          <p class="hero-desc">轻快暖橘社区流 + 随身工具箱：一眼看懂巴罗比价与金垃圾低价榜，点开卡片即刻直达军械库、配卡流派与 3D 展柜。</p>
          <div class="hero-cta-row">
            <button type="button" class="btn-primary" data-jump-route="baro">直达巴罗比价</button>
            <button type="button" class="btn-pill" data-jump-route="arsenal">勾选军械库精通</button>
            <button type="button" class="btn-ghost" data-jump-route="roadmap" style="background:rgba(255,255,255,0.92)">萌新 5 阶段路线</button>
          </div>
        </div>
      </section>
      ${featured.length ? `<section class="featured-strip" aria-label="人气装备精选">${featuredHtml}</section>` : ''}
      <section class="two-col-grid">
        <div class="card">
          <div class="section-head"><div><div class="section-kicker">BARO HOT DEALS · 国际服中文 / 可交易</div><h2 class="section-title">今日巴罗可交易最值 Top 5</h2></div><button type="button" class="btn-pill" data-jump-route="baro">全部比价</button></div>
          <div class="rank-list">${baroRowsHtml}</div>
        </div>
        <div class="card">
          <div class="section-head"><div><div class="section-kicker">GOLD JUNK LOWEST</div><h2 class="section-title">今日金垃圾最低价榜 Top 5</h2></div><button type="button" class="btn-pill" data-jump-gold="1">605 件行情</button></div>
          <div class="rank-list">${junkRowsHtml}</div>
        </div>
      </section>
      <section class="card">
        <div class="section-head"><div><div class="section-kicker">META BUILDS FEED</div><h2 class="section-title">热门战甲配卡速递</h2></div><button type="button" class="btn-pill" data-jump-route="builds">全部流派 →</button></div>
        <div class="build-grid">${buildsHtml}</div>
      </section>
      <section class="card">
        <div class="section-head"><div><div class="section-kicker">BRIEF · TIPS · 3D VAULT</div><h2 class="section-title">版本速报、玩家贴士与 3D 展柜精选</h2></div><button type="button" class="btn-pill" data-jump-route="showcase3d">进 3D 展柜</button></div>
        <div class="waterfall-grid">${tipsHtml}</div>
        ${models3d.length ? `<div class="featured-strip" style="margin-top:12px">${galleryHtml}</div>` : ''}
      </section>`;

    mountEl.querySelectorAll('img[data-fb-featured]').forEach((img) => {
      assets.attachFallback(img, featured.find((i) => i.name === img.dataset.fbFeatured) || img.dataset.fbFeatured);
    });
    mountEl.querySelectorAll('img[data-fb-frame]').forEach((img) => {
      assets.attachFallback(img, findMasteryItem(img.dataset.fbFrame) || img.dataset.fbFrame);
    });
    mountEl.querySelectorAll('img[data-fb-label]').forEach((img) => assets.attachFallback(img, img.dataset.fbLabel));

    mountEl.onclick = (event) => {
      if (event.target.closest('[data-stop-jump]')) return;
      const feat = event.target.closest('[data-featured-item]');
      if (feat) return feat.dataset.featuredItem ? onOpenItem(feat.dataset.featuredItem) : onNavigate('arsenal');
      const openBtn = event.target.closest('[data-open-item]');
      if (openBtn) return onOpenItem(openBtn.dataset.openItem);
      if (event.target.closest('[data-jump-gold]')) { onSelectJunkTier('gold'); return onNavigate('junk'); }
      const routeBtn = event.target.closest('[data-jump-route]');
      if (routeBtn) onNavigate(routeBtn.dataset.jumpRoute);
    };
  }

  return { render };
}
