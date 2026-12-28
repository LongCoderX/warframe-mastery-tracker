const NODE_W = 208;
const NODE_H = 52;
const COL_STEP = 268;
const ROW_STEP = 64;
const PAD = 32;
const GAP_X = 56;
const GAP_Y = 46;
const SHELF_WIDTH = 1560;

export class WeaponGraphService {
  constructor({ mastery } = {}) {
    this.mastery = mastery;
    this._catalogRef = null;
    this._usedBy = new Map();
    this._topoOrder = [];
    this._layoutCache = new Map();
    this._relCache = new Map();
  }

  _ensureIndex() {
    const items = this.mastery?.items || [];
    if (this._catalogRef === items) return;
    this._catalogRef = items;
    this._usedBy = new Map();
    this._layoutCache.clear();
    this._relCache.clear();

    const ids = new Set();
    for (const item of items) {
      for (const [depId, count] of item.deps || []) {
        ids.add(depId);
        ids.add(item.id);
        if (!this._usedBy.has(depId)) this._usedBy.set(depId, []);
        this._usedBy.get(depId).push([item.id, Number(count) || 1]);
      }
    }

    const memo = new Map();
    const visiting = new Set();
    const depthOf = (id) => {
      if (memo.has(id)) return memo.get(id);
      if (visiting.has(id)) return 0;
      visiting.add(id);
      let depth = 0;
      const item = this.mastery?.byId?.get(id);
      for (const [depId] of item?.deps || []) {
        depth = Math.max(depth, depthOf(depId) + 1);
      }
      visiting.delete(id);
      memo.set(id, depth);
      return depth;
    };

    this._topoOrder = Array.from(ids).sort((a, b) => depthOf(b) - depthOf(a));
  }

  isUsedAsMaterial(id) {
    this._ensureIndex();
    return this._usedBy.has(id);
  }

  computeCraftNeed() {
    this._ensureIndex();
    const need = {};
    for (const id of this._topoOrder) {
      let consumed = 0;
      for (const [userId, count] of this._usedBy.get(id) || []) {
        consumed += count * (need[userId] || 0);
      }
      const selfNeed = this.mastery?.getState(id) === 0 ? 1 : 0;
      need[id] = Math.max(selfNeed, consumed);
    }
    return need;
  }

  getMaterialList() {
    this._ensureIndex();
    const need = this.computeCraftNeed();
    const list = [];
    for (const [id, qty] of Object.entries(need)) {
      if (!qty || !this._usedBy.has(id)) continue;
      const users = (this._usedBy.get(id) || [])
        .map(([userId, count]) => ({
          id: userId,
          count: count * (need[userId] || 0),
          item: this.mastery?.byId?.get(userId) || null,
        }))
        .filter((entry) => entry.count > 0);
      if (users.length) {
        list.push({
          id,
          qty,
          state: this.mastery?.getState(id) ?? 0,
          item: this.mastery?.byId?.get(id) || null,
          users,
        });
      }
    }
    const nameOf = (entry) => entry.item?.name || entry.id;
    list.sort((a, b) => b.qty - a.qty || nameOf(a).localeCompare(nameOf(b), 'zh-CN'));
    return list;
  }

  formatMaterialChecklist(mats = this.getMaterialList()) {
    const lines = ['Warframe 材料武器制作清单（总需制作数量）'];
    for (const entry of mats) {
      const name = entry.item?.name || entry.id;
      const used = entry.users
        .map((u) => `${u.item?.name || u.id}${u.count > 1 ? ` ×${u.count}` : ''}`)
        .join('、');
      lines.push(`${name} ×${entry.qty}（用于 ${used}）`);
    }
    return lines.join('\n');
  }

  getRelatedIds(id) {
    this._ensureIndex();
    const cached = this._relCache.get(id);
    if (cached) return cached;

    const related = new Set([id]);
    const up = new Set();
    const upStack = [id];
    while (upStack.length) {
      const cur = upStack.pop();
      const item = this.mastery?.byId?.get(cur);
      for (const [depId] of item?.deps || []) {
        if (!up.has(depId)) {
          up.add(depId);
          upStack.push(depId);
        }
      }
    }

    const down = new Set();
    const downStack = [id];
    while (downStack.length) {
      const cur = downStack.pop();
      for (const [userId] of this._usedBy.get(cur) || []) {
        if (!down.has(userId)) {
          down.add(userId);
          downStack.push(userId);
        }
      }
    }

    for (const nodeId of up) related.add(nodeId);
    for (const nodeId of down) related.add(nodeId);
    this._relCache.set(id, related);
    return related;
  }

  layoutGraph(mode = 'mat') {
    this._ensureIndex();
    const dir = mode === 'prod' ? 'prod' : 'mat';
    const cached = this._layoutCache.get(dir);
    if (cached) return cached;

    const edges = [];
    for (const item of this.mastery?.items || []) {
      for (const [depId, count] of item.deps || []) {
        const n = Number(count) || 1;
        edges.push(
          dir === 'mat'
            ? { a: depId, b: item.id, n, prod: item.id }
            : { a: item.id, b: depId, n, prod: item.id },
        );
      }
    }

    const ids = new Set();
    const undirected = new Map();
    for (const edge of edges) {
      ids.add(edge.a);
      ids.add(edge.b);
      if (!undirected.has(edge.a)) undirected.set(edge.a, new Set());
      if (!undirected.has(edge.b)) undirected.set(edge.b, new Set());
      undirected.get(edge.a).add(edge.b);
      undirected.get(edge.b).add(edge.a);
    }

    const preds = new Map();
    const succs = new Map();
    for (const id of ids) {
      preds.set(id, []);
      succs.set(id, []);
    }
    for (const edge of edges) {
      preds.get(edge.b).push(edge.a);
      succs.get(edge.a).push(edge.b);
    }

    const compOf = new Map();
    const comps = [];
    for (const id of ids) {
      if (compOf.has(id)) continue;
      const idx = comps.length;
      const comp = [];
      const stack = [id];
      compOf.set(id, idx);
      while (stack.length) {
        const cur = stack.pop();
        comp.push(cur);
        for (const nb of undirected.get(cur)) {
          if (!compOf.has(nb)) {
            compOf.set(nb, idx);
            stack.push(nb);
          }
        }
      }
      comps.push(comp);
    }

    const nameOf = (id) => this.mastery?.byId?.get(id)?.name || id;
    const pos = {};
    const compInfo = [];

    for (const comp of comps) {
      const layer = new Map();
      const visiting = new Set();
      const lay = (id) => {
        if (layer.has(id)) return layer.get(id);
        if (visiting.has(id)) return 0;
        visiting.add(id);
        let level = 0;
        for (const p of preds.get(id)) level = Math.max(level, lay(p) + 1);
        visiting.delete(id);
        layer.set(id, level);
        return level;
      };

      let maxL = 0;
      for (const id of comp) maxL = Math.max(maxL, lay(id));
      const cols = Array.from({ length: maxL + 1 }, () => []);
      for (const id of comp) cols[layer.get(id)].push(id);

      const yPos = new Map();
      const assign = (col) => col.forEach((id, index) => yPos.set(id, index * ROW_STEP));
      for (const col of cols) col.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'zh-CN'));
      cols.forEach(assign);

      const reorder = (col, nbFn) => {
        const score = new Map();
        for (const id of col) {
          const nb = nbFn(id);
          score.set(
            id,
            nb.length ? nb.reduce((acc, x) => acc + yPos.get(x), 0) / nb.length : yPos.get(id),
          );
        }
        col.sort((a, b) => score.get(a) - score.get(b) || nameOf(a).localeCompare(nameOf(b), 'zh-CN'));
        assign(col);
      };

      for (let iter = 0; iter < 2; iter += 1) {
        for (let c = 1; c <= maxL; c += 1) reorder(cols[c], (id) => preds.get(id));
        for (let c = maxL - 1; c >= 0; c -= 1) reorder(cols[c], (id) => succs.get(id));
      }

      let w = 0;
      let h = 0;
      for (let c = 0; c <= maxL; c += 1) {
        for (const id of cols[c]) {
          pos[id] = { x: c * COL_STEP, y: yPos.get(id) };
          w = Math.max(w, c * COL_STEP + NODE_W);
          h = Math.max(h, yPos.get(id) + NODE_H);
        }
      }
      compInfo.push({ ids: comp, w, h, key: nameOf(comp[0]) });
    }

    compInfo.sort((a, b) => b.h - a.h || b.w - a.w || a.key.localeCompare(b.key, 'zh-CN'));
    let cx = PAD;
    let cy = PAD;
    let shelfH = 0;
    let maxX = PAD;

    for (const comp of compInfo) {
      if (cx > PAD && cx + comp.w > PAD + SHELF_WIDTH) {
        cx = PAD;
        cy += shelfH + GAP_Y;
        shelfH = 0;
      }
      for (const id of comp.ids) {
        pos[id].x += cx;
        pos[id].y += cy;
      }
      cx += comp.w + GAP_X;
      shelfH = Math.max(shelfH, comp.h);
      maxX = Math.max(maxX, cx - GAP_X);
    }

    const result = {
      nodes: Array.from(ids),
      edges,
      pos,
      width: maxX + PAD,
      height: cy + shelfH + PAD,
      nodeWidth: NODE_W,
      nodeHeight: NODE_H,
    };
    this._layoutCache.set(dir, result);
    return result;
  }
}
