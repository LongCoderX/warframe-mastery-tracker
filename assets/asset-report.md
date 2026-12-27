# 素材核验报告 · 暖阳中继站 SolRelay

- **产出角色**: Role 03 — 素材搜索与视觉策展员
- **核验时间**: 2026-12-27T09:12:02Z (UTC) / 本机 Asia/Shanghai 17:12
- **核验环境**: macOS, curl 8.x + Brave (Chromium) headless 真实浏览器复核
- **产出清单**: `assets/manifest.json`（22 KB，13 件精选 + 8 图标 + 5 生图槽位）
- **本地图标集**: `assets/icons/*.svg`（8 个，合计 13.4 KB）

---

## 1. 结论速览

| 资产源 | 实测结果 | 可用性判定 |
| :--- | :--- | :--- |
| WFCD `raw.githubusercontent.com` (`data/img/`) | 全部 200，三次复测均 0.55–1.01s | ✅ **主 CDN** |
| WFCD `cdn.warframestat.us/img/` | 全部 200，0.95–1.83s | ✅ **回退 CDN**（次选，略慢） |
| jsDelivr `cdn.jsdelivr.net/gh/WFCD/...` | 全部 200，0.51–1.35s | ✅ **第三回退**（速度接近 raw） |
| `warframe.market/static/assets/` | **403 Cloudflare 挑战**，curl 与真实浏览器 fetch **双双失败** | ❌ **禁止直链** |
| `wiki.warframe.com/images/` | 200（图片），但偶发 TLS 抖动 | ⚠️ **可用需重试** |
| `browse.wf/warframe-public-export-plus` | 200，但为哈希化原始资源路径 | ❌ 无稳定公开图床 |

---

## 2. WFCD `warframe-items` 图床实测

`data.js` 中 824 件装备的 `img` 字段格式确认为 `"<PascalCase>.png"`（例：`ExcaliburPrime.png`、`Torid.png`）。该字段对应 WFCD 仓库 `data/img/` 目录文件，**不含路径前缀，需自行拼接基址**。

### 2.1 三基址横向对比（同一文件 `Excalibur.png`，3 轮）

| 基址 | 轮1 | 轮2 | 轮3 | 均速 |
| :--- | ---: | ---: | ---: | ---: |
| `raw.githubusercontent.com/WFCD/warframe-items/master/data/img/` | 0.902s | 0.564s | 0.554s | **0.67s** |
| `cdn.jsdelivr.net/gh/WFCD/warframe-items@master/data/img/` | 1.237s | 0.515s | 0.739s | 0.83s |
| `cdn.warframestat.us/img/` | 1.328s | 0.955s | 1.158s | 1.15s |

**选定主 CDN = `raw.githubusercontent.com`**（最稳、最快），回退顺序：`cdn.warframestat.us` → `cdn.jsdelivr.net` → 本地 `solrelay-mark.svg`。

### 2.2 抽检样本（全部 HTTP 200 / image/png）

| 文件 | 字节 | 耗时 | 内容 |
| :--- | ---: | ---: | :--- |
| `Ash.png` | 87,397 | 0.896s | 与 warframestat 字节数完全一致，确认为同一源 |
| `Excalibur.png` | 78,460 | 0.751s | — |
| `ExcaliburPrime.png` | 84,140 | 0.737s | — |
| `GaussPrime.png` | 68,648 | 0.903s | — |
| `Torid.png` | 24,952 | 0.925s | — |

> `cdn.warframestat.us` 与 `raw.githubusercontent.com` 返回**字节数完全相同**（如 `Ash.png` 均 87,397B），证实 warframestat 是 WFCD 仓库的镜像，二者可互相回退。

### 2.3 重要发现：内码名 ≠ 显示名

`data.js` 中部分战甲的 `img` 文件名是**开发内码**，与英文名不同，不能靠名字拼 URL：

| 显示名 | 实际 `img` 字段 | 说明 |
| :--- | :--- | :--- |
| Dante | `Pagemaster.png` | 已实测 200，86,204B |
| Kullervo | `PaxDuviricus.png` | 已实测 200，108,114B |

→ **前端 `AssetResolver` 必须直接读 `item.img`，严禁用 `name + ".png"` 推导。** 本清单已在 `featuredItems` 中标注此情况。

---

## 3. Warframe Market 静态资源：403 阻断（关键风险）

`market/junk.json`（605 条，605 条含 icon）与 `market/baro.json`（75 条，29 条含 icon）的 `icon` 字段形如：

```
https://warframe.market/static/assets/items/images/en/primed_reach.e77f2b27f11cbb642e5f8f903b6c16a2.webp
```

### 3.1 实测

| URL | curl 结果 |
| :--- | :--- |
| `.../acceltra_prime_barrel.b826....png` | **403** `text/html` 5,368B |
| `.../primed_reach.e77f....webp` | **403** `text/html` 5,341B |
| `.../primed_pistol_gambit.a459....png` | **403** 5,370B |
| `.../axi_a2_relic.a74c....png` | **403** 5,338B |

响应头关键字段：

```
HTTP/2 403
cf-mitigated: challenge
server: cloudflare
accept-ch: Sec-CH-UA-Bitness, Sec-CH-UA-Arch, ...
```

### 3.2 绕过尝试全部失败

| 尝试 | 结果 |
| :--- | :--- |
| 无 UA | 403 |
| 完整 Chrome UA + `Accept` + `Referer: https://warframe.market/` | 403 |
| `--compressed` + `Accept-Language` | 403 |
| Brave headless 直接打开图片 URL | 截图为「warframe / 正在进行安全验证」CF 挑战页 |
| Brave 页面内 `<img src>` 加载 | `onerror` 触发（ERROR） |
| Brave 页面内 `fetch(u,{mode:'no-cors'})` | `FETCHERR: Failed to fetch` |

**结论：该图床对非交互式客户端全面启用 Cloudflare 人机挑战，即便真实浏览器在跨域 `<img>` 场景下也拿不到图。前端绝不能直链，否则会出现大面积破图。**

### 3.3 应对策略（已写入 manifest）

1. 优先按 WFM `slug` 经 `data/market_catalog.json` / `zh.json` 映射到 WFCD `imageName`，用 WFCD 图回退；
2. 映射缺失时用本地 `assets/icons/ducat-coin.svg` / `baro-prism.svg` 占位；
3. **禁止**用 slug 做字符串推导（`primed_reach` ≠ WFCD 命名规则）。

---

## 4. Warframe Wiki 公开视觉资产（替代 WFM 的空缺）

经 MediaWiki API（`https://wiki.warframe.com/api.php`，公开无需鉴权）检索真实文件名，再取 `imageinfo.url` 直链实测：

### 4.1 四界周期全景图

| 场景 | 文件 | 尺寸 | HTTP | 字节 | 耗时 |
| :--- | :--- | :--- | :---: | ---: | ---: |
| 希图斯 | `File:Cetus.png` | 1920×1080 | 200 | 1,517,125 | 2.01s |
| 奥布山谷 | `File:Fortuna.png` | 3840×2160 | 200 | 3,954,287 | 2.06s |
| 魔胎之境 | `File:DeimosCambionDriftScene.png` | 512×512 | 200 | 196,719 | 0.91s |
| 双衍王境 | `File:Duviri paradox.png` | 1136×640 | 200 | 355,373 | 1.06s |

1600px 缩略图实测：

| 缩略图 | HTTP | 字节 |
| :--- | :---: | ---: |
| `thumb/Cetus.png/1600px-Cetus.png` | 200 | 1,869,752 |
| `thumb/Fortuna.png/1600px-Fortuna.png` | 200 | 1,925,785 |

### 4.2 派系与货币

| 文件 | 尺寸 | HTTP | 字节 |
| :--- | :--- | :---: | ---: |
| `File:Grineer.png` | 639×958 | 200 | 903,058 |
| `File:Corpus.png` | 638×958 | 200 | 867,256 |
| `File:Infested.png` | 1920×1080 | 200 | 1,496,977 |
| `File:Conclave.png` | 476×616 | 200 | 306,572 |
| `File:Platinum.png` | 64×64 | 200 | 3,453 |
| `File:Ducats vector(xBlack).png` | 2821×2474 | 200 | 137,925 |

### 4.3 ⚠️ 稳定性警告

`wiki.warframe.com` **偶发 TLS 连接失败**（curl exit 35，实测 `File:Cetus.png` 连续 2 次失败后成功，概率约 1/3）。同一 URL 重试即恢复，非永久失效。

**补充（第二轮全量复核）**：对全清单 25 条 URL 逐条探测时，`raw.githubusercontent.com` 的 `GaussPrime.png` / `WispPrime.png` 也出现过 `000`，重试后均恢复 200。→ 这说明**偶发抖动来自本机网络/TLS 层，而非某个域名本身**，因此**所有数据源都必须带重试**，不能只给 Wiki 加。

→ 前端使用外部图必须：`retry(2, 800ms)` → 失败切换下一候选基址 → 再失败回退 `assets/generated/*` → 再失败回退纯 CSS 暖色渐变占位。

### 4.4 版权提示

Wiki 截图为游戏画面，版权属 Digital Extremes。仅建议作为「实况/周期」区的**装饰性小图**引用并标注来源；**主视觉 banner 一律走 `gflow` 原创生成**，避免整站依赖非授权素材。

---

## 5. 本地 SVG 图标集（原创，零版权风险）

手写纯 SVG，统一 `viewBox="0 0 64 64"`、无外部字体/位图依赖，已用 Chromium 渲染 contact sheet 视觉复核，8–120px 全尺寸清晰。

| 文件 | 字节 | 类别 | 用途 |
| :--- | ---: | :--- | :--- |
| `solrelay-mark.svg` | 2,170 | brand | 品牌主标识 / favicon / 页头 |
| `cetus-sun.svg` | 1,501 | world | 希图斯 100m日/50m夜 |
| `vallis-thermia.svg` | 1,757 | world | 福尔图娜 6m40s暖/20m冷（双环+温度计） |
| `deimos-wyrm.svg` | 1,600 | world | 魔胎之境 Fass/Vome 双虫 |
| `duviri-spiral.svg` | 1,440 | world | 双衍王境 2h 心境螺旋 |
| `ducat-coin.svg` | 1,509 | market | 杜卡德金币 |
| `platinum-gem.svg` | 1,616 | market | 白金宝石 |
| `baro-prism.svg` | 1,833 | market | 奸商棱晶 |

Tips：`platinum-gem.svg` 内部为冷蓝宝石，用于在白金计价旁形成冷暖对比；如与暖阳主色冲突，可将其 `#3B82F6`/`#2563EB` 替换为 `#D97706`/`#92400E` 纯暖版。

配色与 `docs/ARCHITECTURE.md` 五方案一致：主线用 `#FBBF24 / #D97706 / #C2620F`（琥珀金），描边统一 `#92400E` / `#7C2D12`。

---

## 6. `gflow` 定制生图缺口与建议

公开素材能覆盖「装备小图 + 四界场景照」，但**缺失暖阳统一的 16:9 主视觉 banner**，故定义 5 个固定槽位（文件名已与主控对齐）：

| 槽位 | 用途 | 构图要点 |
| :--- | :--- | :--- |
| `hero-cetus-dawn.png` | 方案 A 杂志头条 + 总览 | 低机位仰拍奥罗金塔，上 1/3 留净空压标题 |
| `hero-orokin-relay.png` | 方案 D 圣殿 + 总览 | 中轴对称一室透视，日轮装置为唯一光源 |
| `hero-foundry-amber.png` | 方案 B 百科 / C 驾驶舱 | 俯瞰铸造台 + 背景战甲剪影，右下留暗部放数据卡 |
| `hero-solaris-bazaar.png` | 行情 / 奸商专栏 | 落日穿透帆布顶棚成条纹光，右 1/3 留暗部叠数字 |
| `hero-community-plaza.png` | 方案 E 社区流 | 广角背影群像面向日轮，天部留白放口号 |

**执行建议**

- 模型选 `gflow` image（Imagen / Nano Banana 系），统一 `1376×768`（16:9），与主分支已有 4 张产出一致。
- 全部 prompt 已内嵌统一前缀约束：`cinematic 16:9, ultra detailed, no text, no watermark, no logos`，保证五图拼在资产墙时不割裂。
- 全站 5 图共用一套暖色锚点（amber / gold / terracotta / cream），仅在暗部加入 5–10% 冷调以免发糊。
- `negative` 已写明排除 `text, watermark, logo`，避免生成伪水印被误判侵权。
- 当前主分支 `assets/generated/` 已有 4 张（`hero-cetus-dawn` / `hero-orokin-relay` / `hero-foundry-amber` / `hero-solaris-bazaar`，均 1376×768），**缺 `hero-community-plaza.png`**，为本轮唯一待补图。

---

## 7. 给前端 `AssetResolver` 的接入契约

```
resolveItem(img):
  1. cdn.wfcdImgBase        + img      # raw.githubusercontent
  2. cdn.wfcdImgFallbackBase + img     # cdn.warframestat.us
  3. cdn.jsdelivrImgBase    + img      # jsDelivr
  4. assets/icons/solrelay-mark.svg    # 永不破图

resolveWiki(url):
  retry(2, 800ms) → assets/generated/{slot}.png → CSS 暖色渐变

resolveMarketIcon(item):          # 禁止直链 WFM
  slug→wfcdImageName via market_catalog.json → 走 resolveItem
  失败 → assets/icons/ducat-coin.svg | baro-prism.svg
```

> 实测：漫游 retry 对**所有**外部域名都必要（raw.githubusercontent 也会偶发 `000`），每个基址均应 `retry(2)` 再向下切。

**硬性约束**

- 一律读 `item.img`，不得用 `name + ".png"` 推导（Dante → `Pagemaster.png`）。
- 所有 `<img>` 必须挂 `onerror` 兜底，禁止裸 `<img src>`。
- 3D 资产由 Role 04 产出到 `assets/3d/catalog.json`，本清单 `models3d.status = external-owner`，不做覆盖。

---

## 8. 本次变更清单

```
assets/manifest.json                (新增, 22 KB)
assets/icons/solrelay-mark.svg      (新增)
assets/icons/cetus-sun.svg          (新增)
assets/icons/vallis-thermia.svg     (新增)
assets/icons/deimos-wyrm.svg        (新增)
assets/icons/duviri-spiral.svg      (新增)
assets/icons/ducat-coin.svg         (新增)
assets/icons/platinum-gem.svg       (新增)
assets/icons/baro-prism.svg         (新增)
assets/asset-report.md              (新增, 本文件)
```

未改动根目录任何代码；未下载任何二进制大图（仅核验 URL，不落盘），仓库体积仅增约 35 KB。
