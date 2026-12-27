export function createGalleryHallView(deps) {
  const { assets, news, mastery, quests, utils, onStateChanged } = deps;
  const esc = utils.escapeHtml;
  const catalog = assets.get3dCatalog();
  const builds = news.getPopularBuilds();

  let selectedId = catalog[0]?.id || 'void-relic';
  let viewMode = 'render';
  let tipCategory = 'all';
  let vaultNotice = '';

  function findFrame(name) {
    return mastery.items.find((it) => it.name === name || it.en === name) || null;
  }

  function render3dExhibit() {
    const active = catalog.find((m) => m.id === selectedId) || catalog[0];
    if (!active) {
      return '<section class="orokin-card"><p class="empty-note">暂未加载到 3D 器物典藏目录。</p></section>';
    }
    const st = active.stats || {};
    const isBp = viewMode === 'blueprint';
    const mediaUrl = utils.safeUrl(isBp ? active.blueprintUrl : active.previewUrl) || assets.resolveIcon('solrelay-mark');
    const glbUrl = utils.safeUrl(active.glbUrl);
    const partBadges = Object.entries(st.partStats || {}).slice(0, 8).map(([name, info]) => `
      <span class="tag-pill mono">${esc(name)} · ${utils.formatNumber(info.faces)}面</span>`).join('');

    return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">HALL V · SCULTA 3D OROKIN TREASURY</div>
            <h2 class="section-title">典藏馆 · 暖金 3D 器物大展台</h2>
            <p class="section-desc">收录 3 件 Sculta 精密建模的奥罗金暖金圣物，支持实景渲染与工程三视图蓝图切换及原模 GLB 下载。</p>
          </div>
          <div class="toolbar-row">
            ${catalog.map((m) => `<button type="button" class="chip-btn ${m.id === active.id ? 'is-active' : ''}" data-exhibit-id="${esc(m.id)}">${esc(m.nameZh)}</button>`).join('')}
          </div>
        </div>

        <div class="exhibit-layout">
          <div class="exhibit-stage ${isBp ? 'is-blueprint' : ''}">
            <img class="exhibit-img" id="galleryExhibitImg" src="${esc(mediaUrl)}" alt="${esc(active.nameZh)}" />
            <div class="toolbar-row" style="position:absolute;top:14px;left:14px;right:14px;justify-content:space-between">
              <span class="tag-pill ${isBp ? 'tag-indigo' : 'tag-gold'}">${isBp ? '工程三视图蓝图 · SVG' : '暖金实景渲染 · PNG'}</span>
              <div class="toolbar-row" style="gap:6px">
                <button type="button" class="${!isBp ? 'btn-gold' : 'btn-outline'}" data-exhibit-mode="render">渲染图</button>
                <button type="button" class="${isBp ? 'btn-indigo' : 'btn-outline'}" data-exhibit-mode="blueprint">工程三视图蓝图</button>
              </div>
            </div>
          </div>

          <div class="marble-panel" style="display:flex;flex-direction:column;justify-content:space-between">
            <div>
              <div class="toolbar-row" style="justify-content:space-between">
                <span class="section-kicker">${esc(active.category || 'Orokin Artifact')}</span>
                <span class="tag-pill ${st.watertight ? 'tag-jade' : 'tag-terra'}">${st.watertight && !st.nonManifoldEdges ? '水密流形 · 零破面 ✓' : '非水密'}</span>
              </div>
              <h3 class="section-title" style="font-size:23px;margin-top:4px">${esc(active.nameZh)}</h3>
              <div class="quest-en" style="margin-bottom:10px">${esc(active.nameEn)}</div>
              <p class="quest-desc">${esc(active.desc)}</p>

              <div class="plaque-grid">
                <div class="plaque-cell"><div class="plaque-label">顶点数量 (Vertices)</div><div class="plaque-val mono">${utils.formatNumber(st.vertices)}</div></div>
                <div class="plaque-cell"><div class="plaque-label">多边形面数 (Faces)</div><div class="plaque-val mono">${utils.formatNumber(st.faces)}</div></div>
                <div class="plaque-cell"><div class="plaque-label">三角面 / 部件数</div><div class="plaque-val mono">${utils.formatNumber(st.triangles)} / ${utils.formatNumber(st.parts)} 件</div></div>
                <div class="plaque-cell"><div class="plaque-label">水密工艺检验</div><div class="plaque-val mono" style="color:var(--void-indigo)">${st.watertight ? 'PASS · 0 边界边' : '待检验'}</div></div>
              </div>

              ${partBadges ? `<div><div class="plaque-label" style="margin-bottom:6px">结构分件铭牌</div><div class="toolbar-row" style="gap:6px">${partBadges}</div></div>` : ''}
            </div>

            <div class="toolbar-row" style="margin-top:16px;padding-top:12px;border-top:1px dashed var(--gold-line);justify-content:space-between">
              <span class="quest-en mono">格式：glTF Binary (.glb)</span>
              ${glbUrl ? `<a class="btn-gold" href="${esc(glbUrl)}" download="${esc(active.id)}.glb">下载 3D 模型 (.glb) ↓</a>` : ''}
            </div>
          </div>
        </div>
      </section>`;
  }

  function renderBuildsSection() {
    const cards = builds.map((b) => {
      const match = findFrame(b.frame);
      return `
        <article class="build-card">
          <div class="toolbar-row" style="align-items:center;gap:12px">
            <img class="item-thumb" style="width:56px;height:56px" src="${esc(assets.resolveItemIcon(match || {}))}" alt="${esc(b.frame)}" data-build-img="${esc(b.frame)}" />
            <div style="flex:1;min-width:0">
              <div class="toolbar-row" style="justify-content:space-between">
                <h4 class="quest-name" style="margin:0;font-size:18px">${esc(b.frame)}</h4>
                <span class="tag-pill tag-gold">${esc(b.role)}</span>
              </div>
              <p class="quest-desc" style="margin-top:4px">${esc(b.playstyle)}</p>
            </div>
          </div>
          <div>
            <div class="plaque-label" style="margin-bottom:5px">核心 MOD 配置</div>
            <div class="toolbar-row" style="gap:6px">${b.mods.map((m) => `<span class="tag-pill">${esc(m)}</span>`).join('')}</div>
          </div>
          <div>
            <div class="plaque-label" style="margin-bottom:5px">推荐赋能</div>
            <div class="toolbar-row" style="gap:6px">${b.arcanes.map((a) => `<span class="tag-pill tag-indigo">${esc(a)}</span>`).join('')}</div>
          </div>
        </article>`;
    }).join('');

    return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">WARFRAME LOADOUT CODEX · 4 ARCHETYPES</div>
            <h3 class="section-title">热门战甲流派配卡典籍</h3>
          </div>
          <span class="tag-pill tag-gold mono">4 套主流终局流派</span>
        </div>
        <div class="builds-grid">${cards}</div>
      </section>`;
  }

  function renderTipsAndVault() {
    const tips = news.getQuickTips(tipCategory);
    const mStats = mastery.getStats();
    const qStats = quests.getStats();
    const cats = ['all', '紫卡', '遗物', '交易'];

    return `
      <section class="orokin-card">
        <div class="section-head">
          <div>
            <div class="section-kicker">RIVEN &amp; RELIC COMPENDIUM</div>
            <h3 class="section-title">紫卡与遗物速查秘典</h3>
          </div>
          <div class="toolbar-row">
            ${cats.map((c) => `<button type="button" class="chip-btn ${tipCategory === c ? 'is-active' : ''}" data-tip-cat="${esc(c)}">${c === 'all' ? '全部秘典' : esc(c)}</button>`).join('')}
          </div>
        </div>
        <div class="tips-grid">
          ${tips.map((t) => `
            <article class="marble-panel">
              <div class="toolbar-row" style="justify-content:space-between;margin-bottom:6px">
                <strong style="font-size:14px">${esc(t.title)}</strong>
                <span class="tag-pill tag-indigo">${esc(t.category)}</span>
              </div>
              <p class="quest-desc">${esc(t.detail)}</p>
            </article>`).join('')}
        </div>
      </section>

      <section class="orokin-card">
        <div class="vault-panel">
          <div>
            <div class="section-kicker">ARCHIVE BACKUP · PROGRESS EXPORT &amp; IMPORT</div>
            <h3 class="section-title" style="font-size:21px">圣殿进度备份与迁移工具</h3>
            <p class="section-desc">当前已记录 <strong class="mono">${mStats.mastered}</strong> 件精通 / <strong class="mono">${mStats.built}</strong> 件已造，及 <strong class="mono">${qStats.done}</strong> 项系列任务进度。</p>
            ${vaultNotice ? `<p style="margin:6px 0 0;font-size:12.5px;color:var(--void-indigo);font-weight:600">${esc(vaultNotice)}</p>` : ''}
          </div>
          <div class="toolbar-row">
            <button type="button" class="btn-gold" id="exportVaultBtn">导出精通备份 (.json)</button>
            <label class="btn-outline" style="cursor:pointer">导入备份 JSON<input type="file" id="importVaultInput" accept=".json,application/json" hidden /></label>
          </div>
        </div>
      </section>`;
  }

  function render(rootEl) {
    rootEl.innerHTML = `${render3dExhibit()}${renderBuildsSection()}${renderTipsAndVault()}`;
    const exhibitImg = rootEl.querySelector('#galleryExhibitImg');
    if (exhibitImg) assets.attachFallback(exhibitImg, 'Aurelia 3D');
    rootEl.querySelectorAll('img[data-build-img]').forEach((img) => {
      assets.attachFallback(img, findFrame(img.dataset.buildImg) || img.dataset.buildImg);
    });

    rootEl.querySelector('#importVaultInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const res = mastery.importJSON(await file.text());
      vaultNotice = res.ok ? `导入成功：已同步 ${res.imported} 件装备进度（忽略 ${res.skipped} 项无效记录）。` : `导入失败：${res.error}`;
      onStateChanged();
    });

    rootEl.onclick = (event) => {
      const exBtn = event.target.closest('[data-exhibit-id]');
      if (exBtn) { selectedId = exBtn.dataset.exhibitId; return render(rootEl); }
      const modeBtn = event.target.closest('[data-exhibit-mode]');
      if (modeBtn) { viewMode = modeBtn.dataset.exhibitMode; return render(rootEl); }
      const catBtn = event.target.closest('[data-tip-cat]');
      if (catBtn) { tipCategory = catBtn.dataset.tipCat; return render(rootEl); }
      if (event.target.closest('#exportVaultBtn')) {
        const blob = new Blob([mastery.exportJSON()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'aurelia-codex-mastery.json';
        a.click();
        URL.revokeObjectURL(a.href);
        vaultNotice = '已导出精通备份文件 aurelia-codex-mastery.json。';
        render(rootEl);
      }
    };
  }

  return { render };
}
