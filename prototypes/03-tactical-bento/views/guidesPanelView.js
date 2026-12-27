export function createGuidesPanelView(deps) {
  const { news, mastery, assets, utils } = deps;
  const esc = utils.escapeHtml;
  const data = news.getAll();
  let tipCategory = 'all';

  function findFrame(frameName) {
    return mastery.items.find((i) => i.name === frameName || i.en === frameName) || null;
  }

  function render(rootEl) {
    const tips = news.getQuickTips(tipCategory);
    const categories = ['all', '紫卡', '遗物', '交易'];

    const highlightsHtml = data.version.highlights.map((h) => `
      <div class="kpi-stat" style="padding:12px 14px">
        <div class="card-head">
          <strong style="font-size:13.5px">${esc(h.title)}</strong>
          <span class="tag-pill">${esc(h.tag)}</span>
        </div>
        <p style="margin:6px 0 0;font-size:12.5px;color:var(--ink-secondary)">${esc(h.detail)}</p>
      </div>`).join('');

    const buildsHtml = data.builds.map((b) => {
      const match = findFrame(b.frame);
      const img = assets.resolveItemIcon(match || {});
      return `
        <article class="build-card col-6">
          <div class="build-spot-head">
            <img class="build-thumb" style="width:54px;height:54px" src="${esc(img)}" alt="${esc(b.frame)}" data-guide-img="${esc(b.frame)}" />
            <div style="min-width:0;flex:1">
              <div class="card-head">
                <h3 class="card-title" style="margin:0">${esc(b.frame)}</h3>
                <span class="card-badge">${esc(b.role)}</span>
              </div>
              <p style="margin:4px 0 0;font-size:12.5px;color:var(--ink-secondary)">${esc(b.playstyle)}</p>
            </div>
          </div>
          <div>
            <div class="kpi-stat-label" style="margin-bottom:5px">核心 MOD 配置</div>
            <div class="tag-list">${b.mods.map((m) => `<span class="tag-pill">${esc(m)}</span>`).join('')}</div>
          </div>
          <div>
            <div class="kpi-stat-label" style="margin-bottom:5px">推荐赋能</div>
            <div class="tag-list">${b.arcanes.map((a) => `<span class="tag-pill" style="background:var(--accent-olive-soft);color:var(--accent-olive)">${esc(a)}</span>`).join('')}</div>
          </div>
        </article>`;
    }).join('');

    const roadmapHtml = data.roadmap.map((r) => `
      <article class="roadmap-step">
        <div class="card-kicker">${esc(r.stage)}</div>
        <strong style="font-size:13.5px">${esc(r.goal)}</strong>
        <ul>${r.tasks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </article>`).join('');

    const tipsHtml = tips.map((t) => `
      <article class="kpi-stat" style="padding:12px 14px">
        <div class="card-head">
          <strong style="font-size:13.5px">${esc(t.title)}</strong>
          <span class="tag-pill">${esc(t.category)}</span>
        </div>
        <p style="margin:6px 0 0;font-size:12.5px;color:var(--ink-secondary)">${esc(t.detail)}</p>
      </article>`).join('');

    rootEl.innerHTML = `
      <div class="view-header">
        <div>
          <div class="card-kicker">SOLFRAME TACTICAL GUIDES</div>
          <h1 class="view-title">攻略与热门战甲流派</h1>
        </div>
        <span class="pill mono">${esc(data.version.version)} · 更新 ${esc(data.version.updatedAt)}</span>
      </div>

      <div class="guides-grid">
        <section class="bento-card col-12">
          <div class="card-head">
            <div>
              <div class="card-kicker">VERSION BRIEF</div>
              <h2 class="card-title">${esc(data.version.edition)} · ${esc(data.version.version)}</h2>
            </div>
            <span class="card-badge">版本焦点</span>
          </div>
          <p style="margin:0;font-size:13.5px;color:var(--ink-secondary)">${esc(data.version.summary)}</p>
          <div class="bento-grid" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px">${highlightsHtml}</div>
        </section>

        ${buildsHtml}

        <section class="bento-card col-12">
          <div class="card-head">
            <div>
              <div class="card-kicker">PROGRESSION ROADMAP</div>
              <h2 class="card-title">萌新到终局 5 阶段开图路线</h2>
            </div>
            <span class="card-badge is-olive">5 阶段里程碑</span>
          </div>
          <div class="roadmap-list">${roadmapHtml}</div>
        </section>

        <section class="bento-card col-12">
          <div class="card-head">
            <div>
              <div class="card-kicker">RIVEN · RELIC · TRADE TIPS</div>
              <h2 class="card-title">紫卡、遗物与交易速查贴士</h2>
            </div>
            <div class="filter-row">
              ${categories.map((c) => `<button type="button" class="chip-tab ${tipCategory === c ? 'is-active' : ''}" data-tip-cat="${esc(c)}">${c === 'all' ? '全部' : esc(c)}</button>`).join('')}
            </div>
          </div>
          <div class="bento-grid" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px">${tipsHtml}</div>
        </section>
      </div>
    `;

    rootEl.querySelectorAll('img[data-guide-img]').forEach((img) => {
      const match = findFrame(img.dataset.guideImg);
      assets.attachFallback(img, match || img.dataset.guideImg);
    });

    rootEl.onclick = (event) => {
      const catBtn = event.target.closest('[data-tip-cat]');
      if (catBtn) { tipCategory = catBtn.dataset.tipCat; render(rootEl); }
    };
  }

  return { render };
}
