const SUB_LABELS = { builds: '战甲配卡表', roadmap: '萌新 5 阶段路线', models3d: '3D 器物三视图档案' };

export function createGuidesWikiView({
  el, news, mastery, assets, utils, onSelectItem, onSelectModel3d, onNavigate,
}) {
  const { escapeHtml, formatNumber } = utils;
  let activeTab = 'builds';
  let tipCategory = 'all';
  const modelModes = {};

  function findFrameItem(frameName) {
    const low = String(frameName || '').toLowerCase();
    return mastery.items.find((i) => i.group === 'warframe' && (i.name.toLowerCase() === low || String(i.en || '').toLowerCase() === low)) || null;
  }

  function renderBuilds() {
    const builds = news.getPopularBuilds();
    return `<section class="wiki-card">
      <div class="wiki-card-head"><h2 class="wiki-card-title">热门战甲流派与核心配卡</h2><span class="badge badge-amber">${builds.length} 套精选</span></div>
      <div class="table-wrap"><table class="wiki-table">
        <thead><tr><th>战甲</th><th>定位</th><th>核心 MOD 组合</th><th>推荐赋能</th><th>玩法要点</th></tr></thead>
        <tbody>
          ${builds.map((b) => {
            const item = findFrameItem(b.frame);
            const thumb = item ? assets.resolveItemIcon(item) : assets.resolveIcon('solrelay-mark');
            return `<tr class="${item ? 'clickable' : ''}"${item ? ` data-guide-item="${escapeHtml(item.id)}"` : ''}>
              <td><div class="item-cell">
                <img class="item-thumb" data-guide-img="${escapeHtml(item?.id || b.id)}" src="${escapeHtml(thumb)}" alt="">
                <div><div class="item-name-zh">${escapeHtml(b.frame)}</div><div class="item-name-en">${item ? '点击查看战甲档案' : '配卡参考'}</div></div>
              </div></td>
              <td><span class="badge badge-amber">${escapeHtml(b.role)}</span></td>
              <td><div style="display:flex;gap:4px;flex-wrap:wrap">${b.mods.map((m) => `<span class="badge badge-neutral">${escapeHtml(m)}</span>`).join('')}</div></td>
              <td><div style="display:flex;gap:4px;flex-wrap:wrap">${b.arcanes.map((a) => `<span class="badge badge-done">${escapeHtml(a)}</span>`).join('')}</div></td>
              <td style="font-size:12.5px;color:var(--ink-muted);max-width:260px">${escapeHtml(b.playstyle)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table></div>
    </section>`;
  }

  function renderRoadmap() {
    const stages = news.getBeginnerRoadmap();
    const tips = news.getQuickTips(tipCategory);
    const cats = ['all', '紫卡', '遗物', '交易'];
    return `
      <section class="wiki-card">
        <div class="wiki-card-head"><h2 class="wiki-card-title">萌新 5 阶段开图与养成路线</h2><span class="badge badge-done">主线循序</span></div>
        <div class="table-wrap"><table class="wiki-table">
          <thead><tr><th>阶段</th><th>核心目标</th><th>关键行动清单</th></tr></thead>
          <tbody>
            ${stages.map((s) => `<tr>
              <td><span class="badge badge-amber">${escapeHtml(s.stage)}</span></td>
              <td><strong>${escapeHtml(s.goal)}</strong></td>
              <td><div style="display:flex;gap:5px;flex-wrap:wrap">${s.tasks.map((t) => `<span class="badge badge-neutral">• ${escapeHtml(t)}</span>`).join('')}</div></td>
            </tr>`).join('')}
          </tbody>
        </table></div>
      </section>
      <section class="wiki-card">
        <div class="wiki-card-head">
          <h2 class="wiki-card-title">百科实用贴士</h2>
          <div class="segmented">${cats.map((c) => `<button type="button" class="${tipCategory === c ? 'active' : ''}" data-tip-cat="${c}">${c === 'all' ? '全部' : c}</button>`).join('')}</div>
        </div>
        <div class="wiki-card-body">
          <div class="weekly-list">
            ${tips.map((t) => `<div style="padding:9px 11px;border:1px solid var(--border);border-radius:6px;background:var(--bg-subtle)">
              <span class="badge badge-amber" style="margin-right:6px">${escapeHtml(t.category)}</span>
              <strong style="font-size:13px">${escapeHtml(t.title)}</strong>
              <p class="insp-desc" style="margin-top:4px">${escapeHtml(t.detail)}</p>
            </div>`).join('')}
          </div>
        </div>
      </section>`;
  }

  function renderModels3d() {
    const models = assets.get3dCatalog();
    if (!models.length) return '<div class="wiki-card"><div class="loading-state">暂未读取到 3D 器物档案目录</div></div>';
    return `<div class="models-grid">
      ${models.map((m) => {
        const mode = modelModes[m.id] || 'preview';
        const src = mode === 'blueprint' ? m.blueprintUrl : m.previewUrl;
        const st = m.stats || {};
        return `<article class="wiki-card" style="margin-bottom:0">
          <div class="wiki-card-head">
            <h2 class="wiki-card-title">${escapeHtml(m.nameZh)}</h2>
            <span class="badge badge-amber">${escapeHtml(m.category)}</span>
          </div>
          <div class="wiki-card-body">
            <div class="model-stage" style="margin-bottom:10px;cursor:pointer" data-open-model="${escapeHtml(m.id)}">
              <img src="${escapeHtml(src)}" alt="${escapeHtml(m.nameZh)}">
            </div>
            <div class="segmented" style="width:100%;display:grid;grid-template-columns:1fr 1fr;margin-bottom:10px">
              <button type="button" class="${mode === 'preview' ? 'active' : ''}" data-m3d-id="${escapeHtml(m.id)}" data-m3d-mode="preview">渲染预览 PNG</button>
              <button type="button" class="${mode === 'blueprint' ? 'active' : ''}" data-m3d-id="${escapeHtml(m.id)}" data-m3d-mode="blueprint">工程三视图 SVG</button>
            </div>
            <p class="insp-desc" style="margin-bottom:10px">${escapeHtml(m.desc || '')}</p>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
              <span class="badge badge-neutral mono">${formatNumber(st.triangles)} tris · ${st.parts || 0} 部件</span>
              <button type="button" class="btn btn-soft" data-open-model="${escapeHtml(m.id)}">右侧详览</button>
            </div>
          </div>
        </article>`;
      }).join('')}
    </div>`;
  }

  function render(tab = 'builds') {
    activeTab = tab;
    const title = SUB_LABELS[activeTab] || '百科专题';
    el.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑">
        <button type="button" data-gbc='{"section":"overview"}'>日冕秘典</button><span>/</span>
        <span>配卡、贴士与 3D 档案</span><span>/</span><strong>${escapeHtml(title)}</strong>
      </nav>
      <div class="page-head">
        <div><h1>${escapeHtml(title)}</h1><p class="page-head-sub">结构化战甲配卡、萌新开图阶段路线、实用贴士与奥罗金 3D 工程三视图档案</p></div>
      </div>
      <div class="subtabs">
        ${Object.entries(SUB_LABELS).map(([k, lbl]) => `<button type="button" class="subtab-btn${activeTab === k ? ' active' : ''}" data-gtab="${k}">${lbl}</button>`).join('')}
      </div>
      ${activeTab === 'roadmap' ? renderRoadmap() : activeTab === 'models3d' ? renderModels3d() : renderBuilds()}`;

    el.querySelectorAll('img[data-guide-img]').forEach((img) => {
      const it = mastery.byId.get(img.dataset.guideImg);
      assets.attachFallback(img, it || 'Warframe');
    });
  }

  function handleClick(ev) {
    const bc = ev.target.closest('[data-gbc]')?.dataset.gbc;
    if (bc) { try { onNavigate(JSON.parse(bc)); } catch { /* ignore */ } return; }
    const tab = ev.target.closest('[data-gtab]')?.dataset.gtab;
    if (tab) { onNavigate({ section: 'guides', guidesTab: tab }); return; }
    const tc = ev.target.closest('[data-tip-cat]')?.dataset.tipCat;
    if (tc) { tipCategory = tc; render(activeTab); return; }
    const modeBtn = ev.target.closest('[data-m3d-mode]');
    if (modeBtn) { modelModes[modeBtn.dataset.m3dId] = modeBtn.dataset.m3dMode; render(activeTab); return; }
    const open3d = ev.target.closest('[data-open-model]')?.dataset.openModel;
    if (open3d) {
      const model = assets.get3dCatalog().find((m) => m.id === open3d);
      if (model) onSelectModel3d(model);
      return;
    }
    const itemId = ev.target.closest('[data-guide-item]')?.dataset.guideItem;
    if (itemId) onSelectItem(itemId);
  }

  return { render, handleClick };
}
