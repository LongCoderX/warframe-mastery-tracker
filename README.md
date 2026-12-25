# Warframe 精通追踪

本地运行的 Warframe 装备精通清单：记录哪些战甲 / 武器 / 守护 / 模块化部件已经做了、已经水满，以及**怎么获取**、**制作依赖**（例如双短柄战镰需要 2 把短柄战镰，觉醒双枪需要螺钉双枪 + 空刃双刀）。

此外还提供 **Prime 垃圾行情** 与 **奸商比价** 两个市场模块。

## 使用

### 方式一：GitHub Pages（已部署，直接打开即可）

GitHub Pages 是纯静态环境，不能运行 `server.py`；项目通过 GitHub Actions 定时任务每 5 分钟生成静态快照 `market/junk.json` / `market/baro.json`，页面在静态环境下会优先读取这些快照，再按需刷新。

> 如果 Actions 无法自动提交快照，请在仓库 `Settings → Actions → General → Workflow permissions` 中选择 **Read and write permissions** 并保存。

### 方式二：启动本地服务（实时代理 + 5 分钟磁盘缓存）

```bash
python3 server.py            # 默认 http://127.0.0.1:8000/
python3 server.py --port 8080 --host 0.0.0.0
```

`server.py` 既提供静态文件，也代理 Warframe Market / 奸商接口，并做 5 分钟磁盘缓存（`.cache/`）。

### 方式三：纯静态 / 双击打开

直接双击打开 `index.html` 即可（数据在 `data.js`，无需联网或构建）。装备精通、系列任务离线可用；行情模块会读取上次保存在 `localStorage` 中的快照（双击模式无法 fetch 本地 JSON，实时更新请用 `server.py` 或 GitHub Pages）。

## 功能

- **824 件装备、11 个分组**：战甲、主武器、副武器、近战武器、守护 / 同伴、守护武器、空战战甲、空战枪械、空战近战、模块化部件、指挥官增幅器。
- **页内子分类**：主/副武器按武器类别；近战按 27 种架式类型（详情列出可用架式 MOD，含武形秘仪限定）；守护/同伴按哨兵、猫、狗、恐鸟、猎犬；模块化按组合枪 / 组合刀 / 滑板。
- **三态进度**：`未做` → `已造` → `精通`，保存在 `localStorage`，支持导出 / 导入 JSON 备份；顶部统计精通点数与折算段位。
- **筛选 / 搜索 / 排序**：分组、状态（未精通 / 已精通 / 缺依赖 / 可制作）、中英文搜索、MR 需求 / 名称 / 依赖数排序；设置「我的段位」后高亮未满足 MR 的装备。
- **详情抽屉**：获取方式（战甲使用灰机 Wiki 中文链接 + 英文摘要备用）、Prime 遗物及入库标记、制作材料与完整依赖树、用于制作反查、架式、增幅器编号对照（如 774）、基础数据。
- **武器依赖树**：87 件有依赖关系的武器画在可拖动/缩放 SVG 画布上；支持材料→成品 / 成品→材料、淡化已精通、悬停高亮前后依赖、搜索定位、材料武器制作清单与总需制作数量角标、一键复制清单。
- **组合器**：组合枪（6 弹膛 × 握把 × 20 弹匣）、组合刀（刀头 + 握柄 + 环扣）、增幅器（棱镜 + 支架 + 曲柄），实时预览伤害/暴击/触发/形态/供能，可保存 / 载入 / 删除方案。
- **系列任务**：48 项主支线 / 战甲任务依赖图与开启条件追踪。
- **Prime 垃圾行情**：605 个可交易 Prime 部件，按杜卡德分为金（100）/ 假金（65）/ 银（45）/ 假银（25）/ 铜（15）五档；显示 Warframe Market 小时均价、中位价、成交量、杜卡德/白金比，以及每一档的**参考垃圾价**（取该档最低一批部件价格的中位数估算，仅作议价参考）。支持档位筛选、搜索、排序。
- **奸商比价**：读取奸商当前库存（杜卡德 + 信用点）和 WFM 在线最低卖价；按可编辑的「1 白金 = X 杜卡德」汇率折算币买成本，自动判断「币买更省 / 白金更省 / 差不多 / 无市场价」，并显示临界汇率。默认可一键使用金垃圾参考汇率。

## 行情缓存说明

- `.cache/` 磁盘缓存默认 **5 分钟 TTL**：WFM `/v1/tools/ducats`、`/v2/orders/item/{slug}/top`、奸商 `/pc/voidTrader`；WFM 物品目录缓存 24 小时。
- 前端每 30 秒检查一次，行情超过 5 分钟自动刷新；页面隐藏时暂停，手动「刷新行情」按钮可强制刷新（`?refresh=1`）。
- 上游请求失败会回退到过期缓存并标记「过期」；前端同时把最近一次数据存到 `localStorage`，离线或接口失败时仍可查看上次结果。
- WFM 请求限速约 3 次/秒；服务启动时会在后台预热垃圾行情和奸商缓存。
- 为什么需要 `server.py`：WFM API 的 CORS 只允许 `https://warframe.market`，本地 `file://` / `localhost` 浏览器页面无法直接 fetch。

## 优化说明

- **列表增量复用**：缓存每行 DOM 与行 HTML；分组/筛选/排序不再重建整张 824 行列表，只移动/复用已有节点。状态切换只更新受影响行、材料标记与统计条。
- **按需计算**：分组统计、搜索索引、依赖树布局（按方向缓存）、总需制作数量、材料清单及前后依赖关系均缓存；依赖树悬停只切换必要 class。
- **资源压缩**：`app.js` 与样式经 minify + zlib + base64 打包，由 `inflate.js` 同步解压；样式内嵌于 `index.html`，减少请求与解析开销。数据构建脚本同样精简。

## 更新数据

```bash
python3 scripts/build_data.py                 # 生成 data.js（缺缓存自动下载）
python3 scripts/build_data.py --offline       # 只用 data/raw 缓存
python3 scripts/build_data.py --refresh-wiki  # 重新抓取全部 Wiki（约 3 分钟）

python3 scripts/build_market_catalog.py       # 重新生成 data/market_catalog.json（WFM Prime 部件 + 中文名）
python3 scripts/build_market_snapshot.py      # 重新生成 market/junk.json 与 market/baro.json
```

数据来源：

- [WFCD/warframe-items](https://github.com/WFCD/warframe-items)：物品、配方、遗物、中文名（`data/raw/zh.json`）
- [wiki.warframe.com](https://wiki.warframe.com)：获取方式摘要（`data/raw/wiki_acq.json`）、近战架式与分类、组合枪/组合刀/增幅器部件数据（`data/raw/modular_build.json`）
- [Warframe Market API v2](https://docs.warframe.market/)：Prime 部件目录 `/v2/items`、单物品最低卖单 `/v2/orders/item/{slug}/top`
- Warframe Market API v1：`/v1/tools/ducats`（小时级全量行情；旧接口，仅做缓存快照）
- [oracle.browse.wf](https://oracle.browse.wf/worldState.min.json)：每分钟镜像 DE worldState，提供奸商库存 / 时间 / 地点（主来源）
- [WarframeStatus API](https://docs.warframestat.us/)：`/pc/voidTrader` 奸商库存与时间地点（备用来源）
- 增幅器棱镜/支架/曲柄编号为社区通用编号（1–7，Mote 不编号），对照表在 `data.js` 的 `ampParts`
- 灰机 Wiki 有 Cloudflare 防护，战甲仅提供链接；Prime 用遗物数据，不抓 Wiki 文本

## 目录

```
index.html                 页面结构 + 内嵌压缩样式
inflate.js                 同步 zlib(base64) 解压
app.js                     压缩后的前端逻辑
style.css                  样式占位说明（实际样式已内嵌）
data.js                    生成数据（window.WF_DATA）
data/market_catalog.json   Prime 部件静态目录（605 项，含杜卡德档位与中文名）
market/junk.json           垃圾行情静态快照（GitHub Pages / Actions 定时更新）
market/baro.json           奸商比价静态快照（GitHub Pages / Actions 定时更新）
server.py                  本地静态服务 + 行情代理 + 5 分钟缓存
.github/workflows/update-market.yml  每 5 分钟更新静态行情快照
scripts/build_data.py      精简的数据构建脚本（仅标准库）
scripts/build_market_catalog.py  生成 Prime 部件目录
scripts/build_market_snapshot.py 生成 market/*.json 静态快照
scripts/modular_wiki.py    压缩打包的 Wiki 组合部件解析模块
data/raw/                  离线缓存（.gitignore 忽略）
.cache/                    行情缓存（.gitignore 忽略）
```

## 已知限制

- Warframe 没有公开账号精通接口，进度需手动标记或导入 JSON。
- 英文 Wiki 摘要偶尔截断/过时，以游戏内为准；MR 折算只统计本表装备，不含星图、内源之力等。
- 依赖树只解析配方中的完整装备材料，Prime 部件与普通资源不参与；材料被消耗不影响已获得精通点数。
- 物品清单以 WFCD `warframe-items` 为准（当前 824 件，含 8 个可精通增幅器棱镜）。
- 垃圾参考价是社区议价参考，不是官方定价；交易前请以 WFM 实时挂单为准。信用点不参与奸商比价计算。
- WFM v1 `/tools/ducats` 是旧接口，可能随时失效；失效时会回退过期缓存或由 v2 订单数据兜底（后续可扩展）。
- 奸商库存数据偶有延迟/暂时为空（尤其刚抵达时），可稍后手动刷新。
