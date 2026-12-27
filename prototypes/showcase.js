import { createAppContainer } from './core/container.js';

const PROTOTYPES = [
  {
    id: '01-editorial-portal',
    code: '方案 A',
    title: '暖阳杂志资讯门户',
    brand: '暖阳中继站 · SolRelay',
    reference: 'IGN / 游民星空 / 篝火营地',
    href: './01-editorial-portal/index.html',
    hero: 'hero-cetus-dawn',
    palette: ['#FAF6F0', '#FFFDF9', '#D97706', '#C2410C', '#292524'],
    ia: '新闻驱动 · 顶部实时快讯条 + 杂志头版 8/4 编辑流 + 5 大顶栏频道',
    audience: '喜欢每日先刷热点、版本速报、行情与活动资讯的综合玩家',
    tags: ['实时快讯 Ticker', '8/4 杂志头版', '详情侧滑抽屉', '3D 器物卡'],
  },
  {
    id: '02-wiki-encyclopedia',
    code: '方案 B',
    title: '晨光百科图鉴',
    brand: '日冕秘典 · Heliodex',
    reference: 'Prydwen / Game8 / 现代灰机 Wiki',
    href: './02-wiki-encyclopedia/index.html',
    hero: 'hero-foundry-amber',
    palette: ['#FFFDF7', '#F4EFE6', '#D97706', '#4D7C0F', '#2D261E'],
    ia: '知识树驱动 · 左固定分类树 + 中高密度检索表 + 右常驻详情检视栏',
    audience: '重度查图鉴、刷段位、对比数据与配装效率的工具党玩家',
    tags: ['跨库 / 统一搜索', '三栏百科结构', '表/卡双视图', '右侧免跳页检视'],
  },
  {
    id: '03-tactical-bento',
    code: '方案 C',
    title: '黄金时刻 Bento 仪表盘',
    brand: '星阳工坊 · SolFrame',
    reference: 'Warframe Hub / Mobalytics / OP.GG',
    href: './03-tactical-bento/index.html',
    hero: 'hero-solaris-bazaar',
    palette: ['#F6EFE6', '#FFFFFF', '#B45309', '#E11D48', '#27201A'],
    ia: '行动优先 · 首屏 12 列 Bento 总控驾驶舱 + 底部悬浮磨砂 Dock',
    audience: '每天上线先看「四界时钟 / 周常 / 段位环 / 巴罗风向」的高效玩家',
    tags: ['12 列 Bento 首屏', '段位环形仪', '底部悬浮 Dock', '即时打卡'],
  },
  {
    id: '04-orokin-sunlit-guild',
    code: '方案 D',
    title: '奥罗金暖阳圣殿',
    brand: '金曦星图 · Aurelia Codex',
    reference: '官方专题站 / Genshin Honey 典藏版',
    href: './04-orokin-sunlit-guild/index.html',
    hero: 'hero-orokin-relay',
    palette: ['#FCF9F2', '#F8F2E6', '#C59B38', '#2B5B84', '#2B2318'],
    ia: '玩家成长旅程分幕 · 按启程/铸造/虚空市集/星象厅/典藏馆五殿组织',
    audience: '偏爱 Warframe 奥罗金典雅美学、重视开图阶段与 3D 藏品仪式感的玩家',
    tags: ['五重暖阳殿堂', '奥罗金鎏金美学', '3D 工程三视图展台', '成长路线轴'],
  },
  {
    id: '05-community-cards',
    code: '方案 E',
    title: '暖橘社区攻略工具箱',
    brand: '曦光天诺 · DawnTenno',
    reference: 'TapTap / 小黑盒 / NGA 现代社区流',
    href: './05-community-cards/index.html',
    hero: 'hero-community-plaza',
    palette: ['#FBF7F2', '#FFF1E0', '#EA580C', '#F59E0B', '#231B16'],
    ia: '高频工具箱 + 社区流混合 · 顶 8 枚彩色快捷胶囊 + 左资讯榜单 / 右随身小助手',
    audience: '习惯移动端/轻量化社区榜单、随手算汇率与打卡的休闲/活跃玩家',
    tags: ['8 大工具胶囊', '今日巴罗/垃圾热榜', '右栏随身助手', '白金杜卡德换算'],
  },
];

const ART_LABELS = [
  ['hero-cetus-dawn', '晨曦希图斯奥罗金高塔 · 方案 A'],
  ['hero-foundry-amber', '琥珀日光天诺铸造台 · 方案 B/C'],
  ['hero-solaris-bazaar', '金沙落日虚空市集 · 市场/奸商'],
  ['hero-orokin-relay', '暖阳白玉奥罗金圣殿 · 方案 D'],
  ['hero-community-plaza', '暖橘晨光天诺广场 · 方案 E'],
];

async function init() {
  const container = await createAppContainer({ basePath: '../' });
  const { worldState, mastery, market, assets, storage, utils } = container;
  const esc = utils.escapeHtml;

  let roster = null;
  try {
    const res = await fetch('../team/roster.json');
    if (res.ok) roster = await res.json();
  } catch {
    roster = null;
  }

  let pickedProto = storage.get('showcase.pickedProto', '01-editorial-portal');
  let pickedBrand = storage.get('showcase.pickedBrand', 'solrelay');

  const renderLiveStrip = () => {
    const cycles = worldState.computeCycles();
    const stats = mastery.getStats();
    const junk = market.getJunkSnapshot();
    const gold = junk?.tiers?.find((t) => t.key === 'gold');
    const items = [
      ['cetus-sun', `希图斯 ${cycles.cetus.label}`, utils.formatCountdown(cycles.cetus.remainingSeconds)],
      ['vallis-thermia', `山谷 ${cycles.vallis.label}`, utils.formatCountdown(cycles.vallis.remainingSeconds)],
      ['deimos-wyrm', `魔胎 ${cycles.cambion.label}`, utils.formatCountdown(cycles.cambion.remainingSeconds)],
      ['duviri-spiral', `双衍 ${cycles.duviri.label}`, utils.formatCountdown(cycles.duviri.remainingSeconds)],
      ['ducat-coin', '金垃圾参考', gold?.refPrice ? `${gold.refPrice} P` : '—'],
      ['solrelay-mark', '当前军械库', `${stats.mrLabel} · ${stats.mastered}/${stats.total}`],
    ];
    document.getElementById('liveStrip').innerHTML = items.map(([ico, label, val]) => `
      <span class="live-chip">
        <img src="${esc(assets.resolveIcon(ico))}" alt="">
        <span>${esc(label)}</span>
        <strong>${esc(val)}</strong>
      </span>
    `).join('');
  };

  const renderProtos = () => {
    document.getElementById('protoGrid').innerHTML = PROTOTYPES.map((p) => `
      <article class="proto-card ${pickedProto === p.id ? 'picked' : ''}">
        <a class="proto-cover" href="${esc(p.href)}">
          <img src="${esc(assets.resolveGenerated(p.hero))}" alt="${esc(p.title)}" loading="lazy">
          <span class="proto-badge">${esc(p.code)} · ${esc(p.brand)}</span>
          <button type="button" class="vote-btn ${pickedProto === p.id ? 'on' : ''}" data-pick-proto="${esc(p.id)}">
            ${pickedProto === p.id ? '★ 已标记心仪' : '☆ 标记心仪'}
          </button>
        </a>
        <div class="proto-body">
          <div class="proto-top">
            <h3>${esc(p.title)}</h3>
            <span class="proto-ref">${esc(p.reference)}</span>
          </div>
          <p class="proto-ia">${esc(p.ia)}</p>
          <div class="palette-row" aria-label="配色预览">
            ${p.palette.map((c) => `<span class="swatch" style="background:${esc(c)}" title="${esc(c)}"></span>`).join('')}
          </div>
          <div class="proto-tags">${p.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
          <div class="proto-foot">
            <span style="font-size:12px;color:var(--muted)">${esc(p.audience)}</span>
            <a class="proto-open" href="${esc(p.href)}">打开体验 →</a>
          </div>
        </div>
      </article>
    `).join('');

    document.getElementById('matrixBody').innerHTML = PROTOTYPES.map((p) => `
      <tr>
        <td><strong>${esc(p.code)}</strong> ${esc(p.title)}</td>
        <td>${esc(p.reference)}</td>
        <td>${p.palette.map((c) => `<span class="swatch" style="display:inline-block;vertical-align:middle;margin-right:4px;background:${esc(c)}"></span>`).join('')}</td>
        <td>${esc(p.ia)}</td>
        <td>${esc(p.audience)}</td>
        <td><a class="proto-open" href="${esc(p.href)}">进入 →</a></td>
      </tr>
    `).join('');
  };

  const renderBrands = () => {
    const candidates = roster?.brandCandidates || [];
    document.getElementById('brandGrid').innerHTML = candidates.map((b) => `
      <button type="button" class="brand-card ${pickedBrand === b.id ? 'picked' : ''}" data-pick-brand="${esc(b.id)}">
        <span class="brand-en">${esc(b.en)}${b.recommended ? ' · 主推' : ''}</span>
        <h3>${esc(b.zh)}</h3>
        <p>${esc(b.tagline)}</p>
      </button>
    `).join('');
  };

  const modelModes = {};
  const renderModelsAndArt = () => {
    const catalog = assets.get3dCatalog();
    document.getElementById('modelsGrid').innerHTML = catalog.map((m) => {
      const mode = modelModes[m.id] || 'render';
      const src = mode === 'blueprint' ? m.blueprintUrl : m.previewUrl;
      return `
        <article class="model-card">
          <div class="model-stage"><img src="${esc(src)}" alt="${esc(m.nameZh)}"></div>
          <div class="model-head">
            <h3>${esc(m.nameZh)}</h3>
            <button type="button" class="mini-btn" data-toggle-model="${esc(m.id)}">
              ${mode === 'blueprint' ? '切换 3D 渲染' : '查看工程蓝图'}
            </button>
          </div>
          <div class="model-meta">${esc(m.nameEn)} · ${m.stats?.vertices || 0} verts / ${m.stats?.faces || 0} faces · watertight</div>
          <p style="margin:0;font-size:13px;color:var(--muted)">${esc(m.desc)}</p>
        </article>
      `;
    }).join('');

    document.getElementById('artStrip').innerHTML = ART_LABELS.map(([key, caption]) => `
      <figure class="art-thumb" style="margin:0">
        <img src="${esc(assets.resolveGenerated(key))}" alt="${esc(caption)}" loading="lazy">
        <figcaption><span>${esc(caption)}</span></figcaption>
      </figure>
    `).join('');
  };

  const renderTeam = () => {
    const members = roster?.members || [];
    document.getElementById('teamGrid').innerHTML = members.map((m) => `
      <article class="team-card">
        <h3>${esc(m.roleZh)}</h3>
        <div class="team-meta">${esc(m.agent)} · ${esc(m.model)} (${esc(m.effort)})</div>
        <p>${esc((m.owns || []).join('；'))}</p>
      </article>
    `).join('');
  };

  document.addEventListener('click', (e) => {
    const pBtn = e.target.closest('[data-pick-proto]');
    if (pBtn) {
      e.preventDefault();
      pickedProto = pBtn.dataset.pickProto;
      storage.set('showcase.pickedProto', pickedProto);
      renderProtos();
      return;
    }
    const bBtn = e.target.closest('[data-pick-brand]');
    if (bBtn) {
      pickedBrand = bBtn.dataset.pickBrand;
      storage.set('showcase.pickedBrand', pickedBrand);
      renderBrands();
      return;
    }
    const mBtn = e.target.closest('[data-toggle-model]');
    if (mBtn) {
      const id = mBtn.dataset.toggleModel;
      modelModes[id] = modelModes[id] === 'blueprint' ? 'render' : 'blueprint';
      renderModelsAndArt();
    }
  });

  renderLiveStrip();
  renderProtos();
  renderBrands();
  renderModelsAndArt();
  renderTeam();
  setInterval(renderLiveStrip, 1000);
}

init();
