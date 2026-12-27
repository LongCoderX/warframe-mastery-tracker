import { createAppContainer } from '../core/container.js';
import { createBountyBoardComponent } from '../core/bountyBoardComponent.js';
import { createTopSearchView } from './views/topSearchView.js';
import { createTreeSidebarView } from './views/treeSidebarView.js';
import { createOverviewWikiView } from './views/overviewWikiView.js';
import { createCatalogTableView } from './views/catalogTableView.js';
import { createQuestWikiView } from './views/questWikiView.js';
import { createMarketWikiView } from './views/marketWikiView.js';
import { createGuidesWikiView } from './views/guidesWikiView.js';
import { createInspectorRailView } from './views/inspectorRailView.js';

const STATE_NAMES = ['未做', '已造', '精通'];

async function bootstrap() {
  const mainEl = document.getElementById('workspaceMain');
  const topEl = document.getElementById('topBar');
  const treeEl = document.getElementById('treeSidebar');
  const inspEl = document.getElementById('inspectorRail');
  const backdropEl = document.getElementById('drawerBackdrop');
  const toastEl = document.getElementById('toastStack');

  let app;
  try {
    app = await createAppContainer({ basePath: '../../' });
  } catch (err) {
    const card = document.createElement('div');
    card.className = 'wiki-card';
    const msg = document.createElement('div');
    msg.className = 'loading-state';
    msg.textContent = `数据核心初始化失败：${String(err?.message || err)}`;
    card.appendChild(msg);
    mainEl.replaceChildren(card);
    return;
  }

  const { mastery, market, quests, weekly, worldState, news, bounties, assets, utils, initialSnapshot } = app;
  const state = {
    section: 'overview',
    arsenalGroup: 'all',
    questCat: 'all',
    marketTab: 'junk',
    guidesTab: 'builds',
    selected: null,
    worldSnapshot: initialSnapshot.worldState,
  };

  function showToast(message, kind = 'info') {
    const node = document.createElement('div');
    node.className = `toast${kind === 'ok' ? ' is-ok' : kind === 'err' ? ' is-err' : ''}`;
    node.textContent = message;
    toastEl.appendChild(node);
    setTimeout(() => node.remove(), 3200);
  }

  function closeDrawers() {
    treeEl.classList.remove('is-open');
    inspEl.classList.remove('is-open');
    backdropEl.hidden = true;
  }

  function openInspectorOnCompact() {
    if (window.innerWidth <= 1240) {
      treeEl.classList.remove('is-open');
      inspEl.classList.add('is-open');
      backdropEl.hidden = false;
    }
  }

  const views = {};

  function renderAll() {
    views.top.render();
    views.tree.render(state);
    if (state.section === 'overview') views.overview.render(state.worldSnapshot);
    else if (state.section === 'bounties') views.bounties.render(mainEl, { onRefresh: () => app.refreshAll({ force: true }) });
    else if (state.section === 'arsenal') views.catalog.render(state.arsenalGroup, state.selected);
    else if (state.section === 'quests') views.quests.render(state.questCat, state.selected);
    else if (state.section === 'market') views.market.render(state.marketTab);
    else if (state.section === 'guides') views.guides.render(state.guidesTab);
    views.inspector.render(state.selected);
  }

  function navigate(patch) {
    Object.assign(state, patch);
    closeDrawers();
    renderAll();
    mainEl.scrollIntoView({ behavior: 'auto', block: 'start' });
  }

  function selectItemById(id) {
    const item = mastery.byId.get(id);
    if (!item) return;
    state.selected = { kind: 'item', data: item };
    renderAll();
    openInspectorOnCompact();
  }

  function selectQuestById(id) {
    const quest = quests.byId.get(id);
    if (!quest) return;
    state.selected = { kind: 'quest', data: quest };
    renderAll();
    openInspectorOnCompact();
  }

  views.top = createTopSearchView({
    el: topEl, mastery, quests, market, assets, utils,
    onToast: showToast,
    onToggleSidebar: () => {
      const opening = !treeEl.classList.contains('is-open');
      closeDrawers();
      if (opening) { treeEl.classList.add('is-open'); backdropEl.hidden = false; }
    },
    onToggleInspector: () => {
      const opening = !inspEl.classList.contains('is-open');
      closeDrawers();
      if (opening) { inspEl.classList.add('is-open'); backdropEl.hidden = false; }
    },
    onImportResult: (res) => {
      if (res.ok) {
        showToast(`导入成功：载入 ${res.imported} 条进度${res.skipped ? `（跳过 ${res.skipped} 项无效记录）` : ''}`, 'ok');
        renderAll();
      } else {
        showToast(`导入失败：${res.error || 'JSON 格式不正确'}`, 'err');
      }
    },
    onSelectHit: (hit) => {
      if (hit.kind === 'item') {
        state.section = 'arsenal'; state.arsenalGroup = hit.data.group || 'all';
        state.selected = { kind: 'item', data: hit.data };
      } else if (hit.kind === 'quest') {
        state.section = 'quests'; state.questCat = hit.data.cat || 'all';
        state.selected = { kind: 'quest', data: hit.data };
      } else if (hit.kind === 'junk' || hit.kind === 'baro') {
        state.section = 'market'; state.marketTab = hit.kind;
        state.selected = { kind: hit.kind, data: hit.data };
      } else if (hit.kind === 'model3d') {
        state.section = 'guides'; state.guidesTab = 'models3d';
        state.selected = { kind: 'model3d', data: hit.data };
      }
      renderAll();
      openInspectorOnCompact();
    },
  });

  views.tree = createTreeSidebarView({
    el: treeEl, mastery, quests, market, bounties, assets, utils, onNavigate: navigate,
  });

  views.bounties = createBountyBoardComponent({
    bounties, assets, utils, onNotify: (msg) => { showToast(msg, 'ok'); views.tree.render(state); },
  });

  views.overview = createOverviewWikiView({
    el: mainEl, mastery, quests, weekly, worldState, news, market, assets, utils,
    onNavigate: navigate,
    onToggleWeekly: (id) => { weekly.toggle(id); renderAll(); },
  });

  views.catalog = createCatalogTableView({
    el: mainEl, mastery, assets, utils, onNavigate: navigate,
    onSelectItem: selectItemById,
    onCycleState: (id) => {
      const next = mastery.cycleState(id);
      const item = mastery.byId.get(id);
      if (item && next >= 0) showToast(`${item.name} → ${STATE_NAMES[next]}`, next === 2 ? 'ok' : 'info');
      renderAll();
    },
  });

  views.quests = createQuestWikiView({
    el: mainEl, quests, utils, onNavigate: navigate,
    onSelectQuest: selectQuestById,
    onToggleQuest: (id) => {
      if (quests.isDone(id)) {
        const res = quests.uncomplete(id);
        showToast(`已撤销 ${res.removed.length} 项任务完成状态`);
      } else {
        const res = quests.complete(id, { withPrerequisites: true });
        showToast(`已标记完成 ${res.completed.length} 项任务（含前置）`, 'ok');
      }
      renderAll();
    },
  });

  views.market = createMarketWikiView({
    el: mainEl, market, assets, utils, onNavigate: navigate,
    onSelectMarket: (entry) => { state.selected = entry; renderAll(); openInspectorOnCompact(); },
  });

  views.guides = createGuidesWikiView({
    el: mainEl, news, mastery, assets, utils, onNavigate: navigate,
    onSelectItem: selectItemById,
    onSelectModel3d: (model) => { state.selected = { kind: 'model3d', data: model }; renderAll(); openInspectorOnCompact(); },
  });

  views.inspector = createInspectorRailView({
    el: inspEl, mastery, quests, weekly, worldState, assets, utils,
    onClear: () => { state.selected = null; renderAll(); },
    onSelectItem: selectItemById,
    onSelectQuest: selectQuestById,
    onToggleWeekly: (id) => { weekly.toggle(id); renderAll(); },
    onSetItemState: (id, st) => { mastery.setState(id, st); renderAll(); },
    onCompleteQuest: (id) => {
      const res = quests.complete(id, { withPrerequisites: true });
      showToast(`已标记完成 ${res.completed.length} 项任务`, 'ok');
      renderAll();
    },
    onUncompleteQuest: (id) => { quests.uncomplete(id); renderAll(); },
  });

  const activeWorkspace = () => ({
    overview: views.overview, arsenal: views.catalog, quests: views.quests, market: views.market, guides: views.guides,
  }[state.section]);

  mainEl.addEventListener('click', (ev) => activeWorkspace()?.handleClick?.(ev));
  mainEl.addEventListener('input', (ev) => activeWorkspace()?.handleInput?.(ev));
  mainEl.addEventListener('change', (ev) => activeWorkspace()?.handleChange?.(ev));
  backdropEl.addEventListener('click', closeDrawers);
  window.addEventListener('solrelay:data-updated', (e) => {
    if (e?.detail?.worldState) state.worldSnapshot = e.detail.worldState;
    renderAll();
  });

  renderAll();
  setInterval(() => {
    views.inspector.updateCycles();
    if (state.section === 'overview') views.overview.updateCycles();
    if (state.section === 'bounties') views.bounties.tick(mainEl);
  }, 1000);
}

bootstrap();
