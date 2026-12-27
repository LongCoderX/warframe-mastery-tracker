# 独立验收与 SRP/DI 架构审查报告

- **审查角色**: Role 05 — 测试与审核验证工程师（QA & Architecture Reviewer）
- **审查日期**: 2026-12-27
- **审查对象**: `server.py`、`backend/`、`prototypes/core/`、`prototypes/`（5 套原型 + 评选总览大厅）、`assets/`、`data.js`、`market/`、`scripts/`、`tests/`
- **审查方式**: 只读静态审查 + 单元测试 + 临时本地服务 curl 实测 + Playwright/Chromium 双模式（实时 API / 纯静态降级）运行时验证 + 截图目检
- **最终结论**: **`PASS_WITH_CAVEATS`**（无 `P0_BLOCKER`；存在 1 项 `P1_EDGE` 回归与 10 项 `P2_NIT` 建议项，核心交付与 5 套原型全部达标）

---

## 1. 分级统计

| 级别 | 数量 | 说明 |
| :--- | :---: | :--- |
| `P0_BLOCKER` | **0** | 无阻断项 |
| `P1_EDGE` | **1** | `scripts/build_market_snapshot.py` 引用了重构后已不存在的 `server.get_junk_data` / `server.get_baro_data`，导致 GitHub Actions 静态快照工作流必然失败 |
| `P2_NIT` | **10** | 边界/安全加固/文档漂移/性能与测试覆盖建议，均不影响 5 套原型与本地服务主流程 |

---

## 2. 验收结论速览

| 验收项 | 结果 | 关键证据 |
| :--- | :---: | :--- |
| Python 单元测试 | **PASS** | `Ran 6 tests in 0.002s — OK` |
| 后端起服 + API 实测 | **PASS** | `/api/market/health`、`/api/worldstate`、`/api/market/junk`、`/api/market/baro` 均 `200`，载荷符合契约 |
| 隐藏/敏感路径 404 | **PASS** | `/.git/HEAD`、`/.git/config`、`/.cache/`、`/.cache/wfm_items_v2.json`、`/.env`、`/%2egit/HEAD` 等全部 `404`（含 `--path-as-is` 穿越探测） |
| 静态页面与资源 200 | **PASS** | 总览大厅 + 5 套原型 `index.html`、`manifest.json`、`3d/catalog.json`、`data.js`、`market/*.json` 全部 `200` |
| `node --check` 全部 JS | **PASS** | 52 个 `.js` 文件脚本模式 0 失败；49 个 prototypes ESM 模块模式 0 失败 |
| 相对路径/死链/资产完整性 | **PASS** | 109 处静态引用（HTML/src/href、ES import、CSS url）0 缺失；manifest 本地路径与 3D catalog 9 个文件 0 缺失；dataset 访问器 0 不匹配 |
| 真实数据覆盖（824/48/605） | **PASS** | `data.js` 824 装备 / 11 分组 / 48 任务 / 7 任务章节；后端与静态行情均为 605 件 Prime 垃圾、5 档全定价 |
| 5 套原型 + 总览大厅运行时 | **PASS** | Playwright 双模式 6 页面共 **198 项检查全部通过**（198/198）；0 个 `pageerror`、0 个非预期 `console.error` |
| 暖阳视觉风格（无冷黑背景） | **PASS** | 5 套 CSS 冷黑背景色 **0** 个；全部为暖纸/象牙/沙/白玉基底 |
| 5 套风格与 IA 显著差异 | **PASS** | 顶部快讯杂志流 / 三栏百科 / Bento 仪表盘+Dock / 五重圣殿 / 社区胶囊+随身助手，截图目检确认 |
| SRP + DI 架构纪律 | **PASS（含建议）** | 无视图层直接 `fetch`/`localStorage`/`/api/`/`WF_DATA`/硬编码 WFM 403 资源；仅 `showcase.js` 一处直接 `fetch` 与若干服务内部集合直读（见 P2） |
| 静态无后端优雅降级 | **PASS** | 纯静态服务器模式下 `/api/*` 404 自动回退 `market/*.json` 与离线四界时钟，全部功能可用 |

---

## 3. 实测命令与原始结果

### 3.1 单元测试

```text
$ python3 -m unittest discover -s tests -v
test_expired_cache_falls_back_when_upstream_fails ... ok
test_fresh_read_and_atomic_write ... ok
test_hidden_sensitive_paths_are_blocked ... ok
test_preserves_legacy_response_contract ... ok
test_offline_cycles_are_deterministic ... ok
test_remote_summary_is_merged_with_cycle_formulas ... ok
----------------------------------------------------------------------
Ran 6 tests in 0.002s
OK
```

### 3.2 临时服务（`python3 server.py --port 18765 --no-warm`）接口实测

```text
/api/market/health  -> 200 | application/json; charset=utf-8 | 41 B | 0.0009s
/api/worldstate     -> 200 | application/json; charset=utf-8 | 5756 B | 1.5038s
/api/market/junk    -> 200 | application/json; charset=utf-8 | 257506 B | 1.1653s
/api/market/baro    -> 200 | application/json; charset=utf-8 | 26248 B | 14.4841s（冷启动首次）
/api/market/nope    -> 404 | {"error":"unknown market endpoint"}
```

响应头（API）：

```text
HTTP/1.0 200 OK
Content-Type: application/json; charset=utf-8
Cache-Control: no-store
Access-Control-Allow-Origin: *
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

载荷数据校验：

- `/api/worldstate`：`source=oracle`、`offline=false`、四界周期 `cetus=day / vallis=cold / cambion=fass / duviri=joy`，`sortie` 3 个任务，`archonHunt.boss=Amar`，`fissures.count=26`，`voidTrader.active=true`。
- `/api/market/junk`：`items=605`，五档 `gold(159, refPrice 12.51) / gold-(35, 10.53) / silver(194, 4.77) / silver-(20, 2.16) / bronze(197, 4.19)`，`suggestedRate=7.99`，605 件全部有行情价。
- `/api/market/baro`：`inventory=75`，`active=true`，`source=oracle.browse.wf`，75 件全部有中文名，29 件匹配到 WFM 最低卖价。
- 缓存命中后 `/api/market/baro` 降至 `0.038s`（冷路径耗时见 P2-11）。

### 3.3 隐藏路径与静态页面实测

```text
/.git/HEAD                                -> 404
/.git/config                              -> 404
/.cache/                                  -> 404
/.cache/wfm_items_v2.json                 -> 404
/.env                                     -> 404
/assets/../.git/config                    -> 404
/%2egit/HEAD                              -> 404
/prototypes/../.git/HEAD       (--path-as-is) -> 404
/assets/../../.git/HEAD        (--path-as-is) -> 404
/%2e%2e/.git/HEAD              (--path-as-is) -> 404
/.%67it/HEAD                   (--path-as-is) -> 404

/                                         -> 200 (34188 B)
/prototypes/index.html                    -> 200 (5045 B)
/prototypes/01..05 .../index.html         -> 全部 200
/assets/manifest.json                     -> 200 (22001 B)
/assets/3d/catalog.json                   -> 200 (4736 B)
/data.js                                  -> 200 (852934 B)
/market/junk.json                         -> 200 (257616 B)
/market/baro.json                         -> 200 (26189 B)
```

> 注：采用 `python3 -m http.server 18766` 模拟纯静态（GitHub Pages）模式时 `/api/*` 均返回 404，前端按设计回退静态 JSON 与离线时钟。

### 3.4 JS 语法与路径引用

```text
$ node --version            # v26.5.0
$ node --check （全部 .js）  # checked=52 fail=0
$ node --input-type=module --check （prototypes/**/*.js） # esm_fail=0
静态引用解析（HTML src/href + ES import + dynamic import + CSS url）
  Checked 109 refs — Problems: 0
  manifest local paths: missing=0
  assets/3d/catalog.json files: checked=9 missing=0
  dataset accessors vs data-* attributes: 5 套原型 unmatched=0
```

### 3.5 真实数据规模

```text
window.WF_DATA keys: generatedAt, groups[11], ampParts, modular, questArcs[7], quests[48], items[824]
group 分布: warframe 124 / primary 199 / secondary 149 / melee 228 / companion 39 /
            sentinelWeapon 24 / archwing 5 / archgun 20 / archmelee 8 / modular 20 / amp 8
deps 依赖关系: 46 件装备带制作依赖
market/junk.json: items=605, tiers=5, suggestedRate=7.5
market/baro.json: inventory=75, active=true, market 匹配=29
data/market_catalog.json: count=605
assets/generated: 5 张定制插画；assets/3d: 3 个模型（png/svg/glb/sculta 齐全）；assets/icons: 8 个 SVG
```

### 3.6 浏览器运行时验收（Playwright Chromium，双模式）

- 模式 A（`server.py` 实时 API）与模式 B（`python3 -m http.server` 纯静态降级），各覆盖 6 个页面：总览大厅 + 5 套原型。
- 结果：**`total=198 pass=198 fail=0`**；0 个 `pageerror`；静态模式下仅出现预期的 3 次 `/api/*` 404 控制台网络日志（属降级路径，非错误）。
- 交互实测通过项（每套原型）：
  - 总览大厅：5 张方案卡、5 行 IA 矩阵、5 个品牌候选、3 个 3D 模型、5 张插画、7 人团队卡、3D 蓝图切换、方案投票写入 localStorage。
  - 方案 A：快讯条、头版 8 项周常勾选、3D 器物卡蓝图切换、军械库 60 项三态写入、Ash 搜索、详情抽屉打开 + Esc 关闭、垃圾 5 档、奸商汇率输入重算、48 任务与完成态持久化、周常 8 项持久化、3D 墙切换。
  - 方案 B：三栏树形导航、目录表 60 行、三态控件持久化、右侧检视栏、奸商滑块重算、3D 蓝图切换（`data-m3d-mode`）、48 任务行。
  - 方案 C：数据源标签随模式切换（实时 API / 静态快照）、首屏 8 项周常持久化、`data-flip-3d` 蓝图切换、Dock 5 路由、军械库三态、市场终端汇率重算、任务板、攻略面板。
  - 方案 D：数据源标签随模式切换、五殿导航、铸造殿三态持久化、市集汇率输入重算、星象厅 8 项周常 + 四界时钟、典藏馆 3 展品与蓝图切换。
  - 方案 E：顶栏 8 枚胶囊路由、右栏 8 项周常 + 汇率换算器、军械库三态、垃圾 5 档、奸商汇率重算、任务、3D 展柜 3 件。
- 离线降级补充：阻断全部外网后，方案 C 军械库图片全部自动回退本地 `../../assets/icons/solrelay-mark.svg`，`pageerror=0`。
- 截图目检：`/tmp/qa_shots/*.png`（6 页）均为暖阳色系，无冷黑底；5 套信息架构明显不同。

---

## 4. SRP 与 DI 架构合规性审查

### 4.1 后端（`backend/*.py`，11 文件 1218 行；`server.py` 37 行）

| 模块 | 行数 | 职责 | 依赖注入方式 | 结论 |
| :--- | ---: | :--- | :--- | :---: |
| `server.py` | 37 | CLI 参数与 `ThreadingHTTPServer` 启动 | 调用 `ServiceContainer` | PASS（薄入口） |
| `backend/config.py` | 46 | `AppConfig` 不可变配置数据类 | 值对象 | PASS |
| `backend/http_client.py` | 98 | `HttpJsonClient` 重试/gzip；`RateLimitedHttpClient` 限速装饰器 | 构造注入 `sleeper` 可测 | PASS |
| `backend/cache.py` | 74 | `DiskCacheStore` 原子写 + TTL + 过期回退 | 注入 `clock`/`logger` | PASS |
| `backend/catalog.py` | 132 | 目录与中文名只读仓库 | 注入 `config`/`http_client` | PASS |
| `backend/market_service.py` | 144 | Prime 垃圾五档统计 | 注入 `catalog/cache/wfm_client/config` | PASS |
| `backend/baro_service.py` | 177 | 奸商库存与 WFM 报价比价 | 注入 4 个依赖 + `clock` | PASS |
| `backend/baro_helpers.py` | 158 | 纯解析/匹配纯函数 | 无状态 | PASS |
| `backend/worldstate_service.py` | 190 | 实况合并 + 确定性周期兜底 | 注入依赖 + `clock` | PASS |
| `backend/container.py` | 92 | 唯一组合根 | 装配全部服务 | PASS |
| `backend/http_handler.py` | 101 | 薄路由 + 安全头 + 隐藏路径拦截 | 依赖 `container` | PASS |
| `backend/__init__.py` | 6 | 包标记 | — | PASS |

- 无巨型耦合文件（最大 190 行）；无跨层硬编码；`create_handler_class(container)` 仅依赖容器协议，单测可 mock。
- 安全头齐全（`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`），API 响应 `Cache-Control: no-store`。

### 4.2 前端共享核心（`prototypes/core/*.js`，11 文件 1247 行）

| 模块 | 行数 | 职责 | 结论 |
| :--- | ---: | :--- | :---: |
| `container.js` | 81 | `createAppContainer(options)` 组合根，统一注入 `win/fetcher/clock/storage` | PASS |
| `storageAdapter.js` | 125 | 命名空间存储、导入体积/深度/原型污染防护 | PASS |
| `dataRepository.js` | 102 | 静态数据读取 + API 优先/静态回退传输 | PASS |
| `worldStateService.js` | 111 | 四界确定性周期 + 离线兜底 | PASS |
| `masteryService.js` | 191 | 824 装备三态、MR 折算、依赖树、导入导出 | PASS |
| `marketService.js` | 104 | 筛选排序、参考汇率、奸商临界汇率比价 | PASS |
| `questService.js` | 110 | 48 任务完成态、前置解锁、拓扑完成/撤销 | PASS |
| `weeklyService.js` | 97 | 周一 UTC 0:00 重置的周常清单 | PASS |
| `newsGuideService.js` | 98 | 版本速报、配卡、路线、贴士 | PASS |
| `assetResolver.js` | 150 | 图标/3D/插画解析，WFM 403 URL 屏蔽，SVG 兜底 | PASS |
| `uiUtils.js` | 78 | 转义、安全 URL、倒计时、去抖等纯函数 | PASS |

核心服务全部通过构造函数/工厂依赖注入，Node 模拟环境下可完整装配并无网络运行；`storage.importAll('{"__proto__":...}')` 后 `({}).polluted === true` 为 `false`，原型污染防护有效。

### 4.3 视图层合规性（5 套原型共 38 个 JS 文件）

| 检查项 | 结果 | 证据 |
| :--- | :---: | :--- |
| 视图直接 `fetch` | 仅 1 处（非视图） | `prototypes/showcase.js:86` `fetch('../team/roster.json')` → P2-4；全部视图 0 处 |
| 视图直接 `localStorage` | 0 处 | `grep -rn localStorage prototypes --include='*.js'` 仅命中 `core/` |
| 视图直接 `/api/` | 0 处 | 仅 `core/dataRepository.js` 发起 API |
| 视图直接 `window.WF_DATA` | 0 处 | 仅 `core/dataRepository.js` 读取 |
| 硬编码 `warframe.market/static/assets` | 0 处（视图/core） | 仅作为后端配置与数据字段出现，见 P2-7 |
| 视图文件规模 | 单文件最大 218 行 | `02-wiki-encyclopedia/views/inspectorRailView.js` |
| 5 套 `main.js` 组合 | 全部 `createAppContainer({ basePath: '../../' })` 注入服务 | 每套单独装配视图，无跨原型耦合 |
| `dataset` 数字连字符 | 0 错误 | `data-flip-3d` 通过 `closest('[data-flip-3d]')` 访问（未误用 `dataset.flip3d`）；`data-m3d-id/mode` ↔ `dataset.m3dId/m3dMode` 正确 |

未发现视图硬编码全局状态（模块内 `st/state` 均为视图片段本地 UI 状态，通过闭包封装）。

### 4.4 5 套原型功能覆盖矩阵

| 能力 | 方案 A 杂志门户 | 方案 B 百科 | 方案 C Bento | 方案 D 圣殿 | 方案 E 社区卡 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| 824 装备三态 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 48 系列任务 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 605 垃圾行情五档 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 奸商自定义汇率比价 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 四界时钟 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 每周必做 8 项打卡 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 3D 模型 + 蓝图 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 定制暖阳插画 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 视觉风格（暖阳、无冷黑） | 暖纸+琥珀+赤陶 | 象牙+琥珀+橄榄 | 暖沙+铜金+珊瑚 Bento | 白玉+鎏金+浅虚空蓝 | 暖雾白+日出橙+鹅黄 |
| 信息架构 | 快讯条+杂志头版+5 频道 | 三栏树形百科 | Bento 首屏+悬浮 Dock | 五重殿堂分幕 | 8 胶囊+社区流+右栏助手 |

---

## 5. 分级发现详情

### P0_BLOCKER

无。

### P1_EDGE

#### P1-1 `scripts/build_market_snapshot.py` 引用了已删除的 `server.get_junk_data` / `server.get_baro_data`，静态快照 CI 工作流必然失败

- **位置**: `scripts/build_market_snapshot.py:36`；关联 `.github/workflows/update-market.yml:32`
- **现状**: 重构后 `server.py` 已是 37 行薄 CLI（仅 `parse_args/main` + `ServiceContainer`），不再导出旧函数；脚本第 36 行 `for kind, fn in (("junk", server.get_junk_data), ("baro", server.get_baro_data)):` 在进入循环前即触发 `AttributeError`。
- **复现**:
  ```text
  $ python3 -c "import server; print(server.get_junk_data)"
  AttributeError: module 'server' has no attribute 'get_junk_data'
  $ python3 -c "import server; print([a for a in dir(server) if not a.startswith('_')])"
  ['ServiceContainer', 'ThreadingHTTPServer', 'annotations', 'argparse', 'main', 'parse_args']
  ```
- **影响**: GitHub Actions 每 5 分钟执行的 `python3 scripts/build_market_snapshot.py` 必然失败，`market/junk.json` 与 `market/baro.json` 无法自动刷新（GitHub Pages 纯静态部署依赖它们）。本地 `server.py` 与 5 套原型不受影响（静态快照仍可读但会逐渐过期）。
- **建议修复（仅建议，未改动源码）**: 改为 `container = ServiceContainer(); fn = container.junk_service.get_data / container.baro_service.get_data`（或 `ServiceContainer().warmup()` 后读取对应 JSON 契约），保持输出文件不变。

### P2_NIT

#### P2-1 `HEAD /api/*` 返回 404（GET 正常）

- **位置**: `backend/http_handler.py:75-77`（`do_HEAD` 仅转交 `super().do_HEAD()` 处理静态文件）
- **复现**: `curl -s -I http://127.0.0.1:18765/api/market/health` → `404`；同路径 `GET` → `200`。
- **建议**: 在 `do_HEAD` 中为 API 路由返回头信息（或 405 明确语义）。

#### P2-2 本地服务直接暴露仓库源码与运维文件（仅点号路径被屏蔽）

- **位置**: `backend/http_handler.py:15-18`（`is_forbidden_path` 仅拦截 `.` 开头路径段）、`:25-26`（以仓库根目录为静态根）
- **复现**:
  ```text
  curl http://127.0.0.1:18765/backend/config.py        -> 200
  curl http://127.0.0.1:18765/server.py                -> 200
  curl http://127.0.0.1:18765/tests/test_backend.py    -> 200
  curl http://127.0.0.1:18765/docs/ARCHITECTURE.md     -> 200
  curl http://127.0.0.1:18765/team/prompts/05-qa-reviewer.md -> 200
  curl --path-as-is http://127.0.0.1:18765/.cache/../backend/config.py -> 200
  ```
- **说明**: `.git`、`.cache`、`.env` 等点号路径已被正确拦截（含 URL 编码与路径穿越变体，均 404）。暴露的是项目自有源码/文档，本地个人服务风险较低，但若用于局域网/公网（`--host 0.0.0.0`）建议加静态目录白名单（如仅允许 `/prototypes`、`/assets`、`/market`、`/data.js`、`/index.html`、`/app.js`、`/inflate.js`、`/style.css` 及 favicon）。

#### P2-3 方案 A 详情抽屉在 hash 切换频道后未关闭，且面板会拦截新页面点击

- **位置**: `prototypes/01-editorial-portal/main.js:112-121`（`navigate()` 未调用 `drawerView.close()`）
- **复现**: 在 `#arsenal` 打开任一装备详情抽屉（`#detail-drawer.is-open`），通过 hash 切到 `#market`（如浏览器前进/后退或手工改 hash），抽屉保持打开；`document.elementFromPoint` 在 `data-mkt-tab="baro"` 中心返回 `DIV.drawer-section`，导致该按钮无法点击，直至手动关闭抽屉或按 Esc。
- **证据**: Playwright 探针输出 `drawer is-open still: 1; element at baro tab center: DIV.drawer-section`。
- **建议**: `navigate()` 时调用 `drawerView.close()`（或监听 `hashchange` 统一关闭）。

#### P2-4 `prototypes/showcase.js` 直接使用全局 `fetch`，绕过注入的 DI 传输层

- **位置**: `prototypes/showcase.js:86` `const res = await fetch('../team/roster.json');`
- **说明**: 5 套原型与全部视图均未出现直接 `fetch`，仅总览大厅读取 `team/roster.json` 时绕过了 `container.repo.fetcher`，使离线/自定义 `fetcher` 覆盖与错误分类无法统一。建议通过 `container.repo.fetchJson(new URL('../team/roster.json', location.href), { optional: true })` 或注入 fetcher 完成。

#### P2-5 视图直接读取服务内部集合（`mastery.byId` / `mastery.items` / `quests.byId`）共 49 处

- **位置示例**: `prototypes/03-tactical-bento/views/arsenalDeckView.js:114`、`prototypes/04-orokin-sunlit-guild/views/galleryHallView.js:13`、`prototypes/03-tactical-bento/views/questBoardView.js:21`、`prototypes/05-community-cards/views/arsenalCardsView.js:12`
- **说明**: 均通过注入的 `mastery`/`quests` 实例访问，未使用全局状态，不破坏 DI；但直接读取内部 Map/数组属于轻微封装泄漏。建议服务暴露 `getItem(id)` / `findByFrame(name)` / `getQuest(id)` 等访问器以收口。

#### P2-6 实时世界状态原始枚举词条直接展示（`SORTIE_BOSS_KRIL` / `SolNode*` / `SORTIE_MODIFIER_*`）

- **位置**: 后端 `backend/worldstate_service.py:129`（`sortie.boss` 未做名称映射，仅第 138 行映射了执刑官 Boss）；前端 `prototypes/03-tactical-bento/views/bentoDashboardView.js:84`、`prototypes/04-orokin-sunlit-guild/views/observatoryHallView.js:96,112`
- **实测**: `/api/worldstate` 返回 `sortie.boss = "SORTIE_BOSS_KRIL"`、`mission.modifier = "SORTIE_MODIFIER_EXIMUS"`、`mission.node = "SolNode11"`；方案 C 首屏显示「突击: SORTIE_BOSS_KRIL」，方案 D 星象厅显示原始节点与词条 token。
- **说明**: 数据正确、无报错，属可读性/本地化缺口。建议后端补充 Boss / 节点 / 词条中文映射或前端展示层兜底格式化。

#### P2-7 后端与静态快照的 `icon` 字段仍携带 403 的 WFM static assets URL

- **位置**: `backend/catalog.py:130-132`（拼接 `wm_asset_base`）、`backend/baro_service.py:122`、`backend/config.py:43`
- **实测**: `market/junk.json` 605/605 条、`market/baro.json` 29/75 条 `icon` 为 `https://warframe.market/static/assets/...`；`GET /api/market/baro` 同样带出。
- **现状安全性**: 前端所有视图统一调用 `assets.resolveMarketIcon()`（`prototypes/core/assetResolver.js:72-84`），不读取 `item.icon`；`resolveItemIcon()`（`:53-59`）与 `isBlockedWfmUrl()`（`:15-17`）显式拦截 WFM 直链。Playwright 实测所有页面均未请求任何 WFM 403 资源。
- **建议**: 既然 `assets/manifest.json` 已标注 `wfmAssetUsable: false`，可在后端/快照产出阶段不再写入不可用 URL（改为 WFCD 推导或留空），避免后续消费方误用。

#### P2-8 5 套原型无法通过 `file://` 直接双击打开（ES Modules CORS 限制）

- **实测**: `file:///.../prototypes/01-editorial-portal/index.html` → `main.js` 请求 `net::ERR_FAILED`，页面停留在「正在同步…」加载态。
- **说明**: 原生 ES Modules 在 `file://` 下受浏览器同源策略限制，属技术约束；根目录旧版 `index.html`（经典脚本）可双击运行且实测 0 报错。建议在 README/交付说明中明确：5 套原型需通过 `python3 server.py` 或任意 HTTP 静态服务器访问。

#### P2-9 后端单元测试覆盖面偏窄

- **位置**: `tests/test_backend.py`（6 个测试：缓存 2、垃圾行情 1、世界状态 2、隐藏路径 1）
- **缺口**: 未覆盖 `BaroService` / `baro_helpers` 解析与匹配、`http_handler` 路由集成（各 API 200/404、静态降级）、`CatalogRepository` 中文名解析与失败兜底、`RateLimitedHttpClient` 限速间隔。
- **建议**: 补充含 `BaroService` mock 契约测试和 `http_handler` 端到端测试；本次按只读约束未新增测试文件。

#### P2-10 文档色板与实现存在轻微漂移

- **位置**: `docs/ARCHITECTURE.md:60` 写方案 B 蜜杏金 `#F59E0B`，实际 `prototypes/02-wiki-encyclopedia/styles.css:13` 为 `--accent: #D97706`（showcase 调色板亦为 `#D97706`）。
- **位置**: `docs/ARCHITECTURE.md:62` 写方案 D 鎏金 `#C59B38`，实际 `prototypes/04-orokin-sunlit-guild/styles.css:5-6` 为 `--gold-main: #B88A2E` / `--gold-bright: #D4AF37`（另有 `#C79B3B`）。方案 A/C/E 文档色值与 CSS 完全一致。

#### P2-11 冷启动 `/api/market/baro` 首次响应约 14.5s

- **实测**: 冷缓存下 `GET /api/market/baro` 耗时 `14.484s`（75 件库存中 29 件需逐条拉取 WFM `top` 报价，受 0.35s 限速与并发 8 约束）；命中缓存后 `0.038s`。`server.py` 默认启动后台预热可掩盖，但 `--no-warm` 或预热未完成时前端「刷新」会明显等待（Playwright 实测方案 C 强制刷新耗时约 17.8s，无报错）。建议对前端刷新增加加载提示/超时，或仅对当前可见/关注条目按需取价。

---

## 6. 审查亮点（确认达标项）

- 后端严格标准库、零第三方依赖；`ServiceContainer` 为唯一组合根；`DiskCacheStore` 使用 `.part` + `os.replace` 原子写入且单测验证无残留临时文件。
- 5 套原型共享 `prototypes/core/`（11 模块）且装配方式一致；三态进度、任务完成、周常打卡均通过 `LocalStorageAdapter` 以 `solrelay:` 命名空间隔离并实时持久化（Playwright 逐项验证写入成功）。
- 静态降级链路真实可用：纯静态模式 3 次 `/api/*` 404 后自动回退 `market/junk.json`（605 件）与 `market/baro.json`（75 件），四界时钟由确定性公式离线计算，页面 0 异常。
- 3D 资产完整：`assets/3d/catalog.json` 3 个模型均提供 `previewPng/blueprintSvg/glb/sourceSculta`，5 套原型均实现 PNG ↔ 工程三视图切换（含方案 C 的 `data-flip-3d` 正确用法）。
- 定制插画 5 张与图标 8 个全部本地存在并被引用，断网时图片回退到本地 `solrelay-mark.svg`，无破图异常。
- 隐藏路径防护覆盖点号段、URL 编码（`%2e`）、斜杠编码、路径穿越与大小写/编码绕过（`/.%67it/HEAD` → 404）。

---

## 7. 建议处理顺序

1. **合并前修复 P1-1**：更新 `scripts/build_market_snapshot.py` 改用 `ServiceContainer`（保证 GitHub Actions 静态快照不中断）。
2. 视部署范围处理 P2-2（静态目录白名单），特别是使用 `--host 0.0.0.0` 时。
3. 低成本体验修复：P2-3（抽屉随导航关闭）、P2-6（突击/节点/词条本地化）、P2-1（HEAD 语义）。
4. 架构收口与卫生：P2-4（showcase 走注入 fetcher）、P2-5（服务访问器）、P2-7（停止产出 403 URL）、P2-10（同步文档色板）。
5. 测试与文档：P2-9（补 BaroService/HTTP 路由测试）、P2-8（说明原型需 HTTP 访问）。

---

## 8. 最终判定

| 维度 | 判定 |
| :--- | :---: |
| 后端 SRP/DI | **PASS** |
| 前端共享核心 SRP/DI | **PASS** |
| 视图层 DI 纪律与数据边界 | **PASS**（P2 建议） |
| 后端接口与安全隐藏路径 | **PASS**（P2 建议） |
| 5 套原型功能完整性 | **PASS** |
| 暖阳视觉与架构差异 | **PASS** |
| 静态降级 | **PASS** |
| CI 快照自动化 | **FAIL**（P1-1） |
| **总体** | **`PASS_WITH_CAVEATS`** |

> 说明：`PASS_WITH_CAVEATS` 表示全部核心验收项（单元测试、API、5 套原型、数据/资产完整性、暖阳视觉与 SRP/DI 主契约）均已实测通过，无任何 P0 阻断；但存在 1 项可复现的 P1 自动化脚本回归（`scripts/build_market_snapshot.py`）需在依赖 GitHub Actions 刷新静态快照前修复，另有 10 项 P2 加固/体验建议。
