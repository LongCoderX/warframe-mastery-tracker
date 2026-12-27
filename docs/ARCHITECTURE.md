# 暖阳中继站 · SolRelay 架构与原型设计蓝图

## 1. 网站重塑定位与新名称方案

旧名称「Warframe 精通追踪」仅覆盖装备清单，无法承载全能玩家伴侣定位。本次重构提出 5 个暖阳系品牌候选（主推 **暖阳中继站 · SolRelay**，用户可在总览大厅评选）：

1. **暖阳中继站 · SolRelay**（主推）— 取意始源星系（Sol System）与天诺集结中继站（Relay），暖金日光氛围，承载实况、铸造、市集、攻略全功能。
2. **日冕秘典 · Heliodex** — 偏重权威百科与数据档案感。
3. **星阳工坊 · SolFrame** — 偏重铸造、组合器与配卡工具台感。
4. **曦光天诺 · DawnTenno** — 偏重轻量社区、萌新引导与每日打卡感。
5. **金曦星图 · Aurelia Codex** — 偏重奥罗金白金典藏与星图探索感。

## 2. Warframe 玩家全需求覆盖矩阵

| 需求域 | 核心功能 | 数据来源 |
| :--- | :--- | :--- |
| **实时星图与周期 (World State)** | 希图斯昼夜、奥布山谷冷暖、魔胎之境 Fass/Vome、双衍王境心境螺旋、奸商倒计时、日常突击/执刑官/仲裁/虚空裂缝速报 | `/api/worldstate`（Oracle worldState + 离线确定性周期引擎） |
| **军械库与精通追踪 (Arsenal & Mastery)** | 824 件装备 11 分组、三态进度（未做/已造/精通）、MR 折算、搜索筛选排序、武器依赖链、模块化组合器入口、详情抽屉 | `data.js` (`window.WF_DATA`) + `localStorage` |
| **市场经济与交易 (Market & Baro)** | 605 件 Prime 垃圾五档行情、参考垃圾价、杜卡德/白金比；奸商实时库存与自定义汇率比价（币买/白金更省） | `/api/market/junk`, `/api/market/baro` + 静态 `market/*.json` 回退 |
| **任务线与开图引导 (Quests & Roadmap)** | 48 项主支线与战甲任务追踪、前置链、接合点与奖励查询 | `data.js` (`quests`, `questArcs`) |
| **每周必做与养成 (Weekly Checklist)** | 执刑官猎杀、深层科研、网细胞、钢铁之路河畔兑换、裂罅碎片、卡尔驻军、杜维里无尽回廊（可勾选+周重置） | `WeeklyService` + `localStorage` |
| **资讯、版本与配卡速览 (News & Builds)** | 版本热修速报、新手/进阶开图路线、热门战甲与武器流派配卡简卡 | `NewsGuideService` |

## 3. SRP + DI 工程架构契约

### 3.1 Python 后端 (`backend/` + 薄入口 `server.py`)
严格仅用 Python 标准库，遵循单一职责与构造函数依赖注入：
- `backend/config.py`: `AppConfig` 不可变配置数据类（路径、TTL、上游 URL、限速间隔）
- `backend/http_client.py`: `HttpJsonClient`（通用重试/gzip）与 `RateLimitedHttpClient`（装饰器模式，WFM 3 req/s 限速）
- `backend/cache.py`: `DiskCacheStore`（原子写入 + TTL + 过期回退，支持注入 `clock` 便于单测）
- `backend/catalog.py`: `CatalogRepository`（读取 `data/market_catalog.json` 与 `zh.json` 映射）
- `backend/market_service.py`: `JunkMarketService`（依赖 `catalog`, `cache`, `wfm_client`）
- `backend/baro_service.py`: `BaroService`（依赖 `catalog`, `cache`, `http_client`, `wfm_client`）
- `backend/worldstate_service.py`: `WorldStateService`（实时抓 `oracle.browse.wf/worldState.min.json` 解析周期/突击/执刑官/裂缝，并内置确定性周期计算作为离线兜底）
- `backend/container.py`: `ServiceContainer` 组装根（Composition Root）
- `backend/http_handler.py`: 薄 HTTP 路由与安全响应头（`/api/market/junk`, `/api/market/baro`, `/api/market/health`, `/api/worldstate`, 静态文件服务）
- `server.py`: 约 50 行薄 CLI 启动器，调用 `ServiceContainer` 启动 `ThreadingHTTPServer`。

### 3.2 前端共享 DI 核心 (`prototypes/core/`)
所有 5 份参考网站共享同一套零构建原生 ES Modules，严格通过依赖注入装配，杜绝逻辑重复：
- `prototypes/core/container.js`: `createAppContainer(overrides)` 工厂组装根
- `prototypes/core/storageAdapter.js`: `LocalStorageAdapter`（安全 JSON 读写、命名空间隔离、防原型污染的导入导出校验）
- `prototypes/core/dataRepository.js`: `DataRepository`（读取 `window.WF_DATA`，自动尝试 `/api/market/*` 与 `/api/worldstate`，静态环境平滑回退 `../../market/*.json` 与离线引擎）
- `prototypes/core/worldStateService.js`: `WorldStateService`（希图斯 100m日/50m夜、福尔图娜 6m40s暖/20m冷、魔胎之境 100m Fass/50m Vome、双衍王境 2h 螺旋实时倒计时 + 远程实况合并）
- `prototypes/core/masteryService.js`: `MasteryService`（824 装备三态管理、MR 折算、依赖反查、筛选排序）
- `prototypes/core/marketService.js`: `MarketService`（垃圾五档统计、奸商自定义汇率比价与临界汇率计算）
- `prototypes/core/questService.js`: `QuestService`（48 项任务完成态、前置解锁判定、下一主线推荐）
- `prototypes/core/weeklyService.js`: `WeeklyService`（Warframe 周一 UTC 0:00 重置的每周必做打卡清单）
- `prototypes/core/newsGuideService.js`: `NewsGuideService`（结构化资讯速报、热门战甲配卡流派与萌新里程碑数据）
- `prototypes/core/assetResolver.js`: `AssetResolver`（读取 `assets/manifest.json`、`assets/3d/catalog.json` 与 `assets/generated/`，提供统一图片解析与安全 SVG 兜底）
- `prototypes/core/uiUtils.js`: `escapeHtml`, `safeUrl`, `formatCountdown`, `formatNumber`, `debounce`

## 4. 五份暖阳风格参考网站矩阵 (`prototypes/`)

每份参考网站位于独立子目录，拥有截然不同的**暖阳视觉风格**与**内容组织架构**：

| 方案目录 | 名称与对标类型 | 暖阳色系与视觉语言 | 内容组织架构 (IA) |
| :--- | :--- | :--- | :--- |
| `prototypes/01-editorial-portal/` | **暖阳杂志资讯门户**（IGN / 游民 / 篝火） | 暖纸白 `#FAF6F0` + 琥珀金 `#D97706` + 赤陶橙 `#C2410C`；杂志衬线头条 + 3 栏编辑流 | **新闻驱动 · 顶部频道导航**：实时快讯条 → 头版大图+实况卡 → 资讯/行情/军械库/任务频道切换 |
| `prototypes/02-wiki-encyclopedia/` | **晨光百科图鉴**（Prydwen / Game8 / 现代 Wiki） | 柔象牙 `#FFFDF7` + 蜜杏金 `#F59E0B` + 暖橄榄 `#4D7C0F`；结构化百科表格 + 清晰层级 | **知识树驱动 · 三栏百科**：左固定树状目录 + 中高密度检索与三态表 + 右详情/大纲抽屉 |
| `prototypes/03-tactical-bento/` | **黄金时刻 Bento 驾驶舱**（Warframe Hub / Mobalytics） | 暖杏沙 `#F6EFE6` + 奶油玻璃卡 + 铜金 `#B45309` + 暖珊瑚 `#E11D48`；现代 Bento 网格 | **行动优先 · 首屏仪表盘**：12列 Bento 总控台（段位环/四界时钟/周常/巴罗风向/3D展示）+ 底部悬浮 Dock 切换深工作区 |
| `prototypes/04-orokin-sunlit-guild/` | **奥罗金暖阳圣殿**（官方专题 / Honey 典藏） | 圣殿白玉 `#FCF9F2` + 鎏金细线 `#C59B38` + 暖米大理石 + 浅虚空蓝 `#2B5B84`；菱形饰框 + 3D 展台 | **成长旅程分幕式**：按天诺五重殿堂组织（启程殿·任务 / 铸造殿·精通 / 虚空市集·行情 / 星象厅·时钟周常 / 典藏馆·3D与配卡） |
| `prototypes/05-community-cards/` | **暖橘社区攻略工具箱**（TapTap / 小黑盒 / NGA 现代流） | 暖雾白 `#FBF7F2` + 日出橙 `#EA580C` + 鹅黄 `#FBBF24`；大圆角轻快胶囊 + 社区卡片流 | **场景工具箱 + 社区流混合**：顶8大高频快捷胶囊 → 左社区资讯/热榜/全功能切换 + 右随身天诺助手（段位/时钟/周常/汇率计算器） |
| `prototypes/index.html` | **五方案评选总览大厅** | 统一暖阳策展画廊 | 展示 5 套方案架构对照、3D 与定制插画资产墙、新网站名称候选对比、一键新窗体验与评选摘要 |
