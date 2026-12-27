# 安全审计报告 — 暖阳中继站 · SolRelay

- **审计角色**: Role 06 — 安全检测工程师（Security Auditor）
- **审计模式**: 只读静态审计 + 本地纯函数/边界行为验证（未修改任何源码）
- **审计基线**: 分支 `LongCoderX/sec-audit`（基于提交 `042e252`）
- **审计日期**: 2026-12-27
- **审计范围**: `server.py`、`backend/`、`prototypes/core/`、`prototypes/01-*` ~ `05-*`、`prototypes/index.html`、`prototypes/showcase.js`、`assets/`（附带检查 `data.js`、`market/*.json` 外链合规性）

---

## 1. 执行摘要

整体工程安全意识良好：前端 5 套原型普遍使用 `escapeHtml` / `safeUrl` 封装，15 处 `target="_blank"` 外链全部携带 `rel="noopener noreferrer"`，SVG 资产无脚本/事件属性，后端默认仅监听 `127.0.0.1` 且通过 `is_forbidden_path` 拦截了点文件（`.git`、`.cache`、`.env`），`storageAdapter.js` 与 `masteryService.js` 均已拦截 `__proto__`、`constructor`、`prototype` 原型污染键。

但审计仍发现若干需要架构师裁决并修复的实质性问题，集中在：**静态文件暴露与目录列表、CORS `*` 叠加无限制 `?refresh=1` 放大、局部 DOM 注入/未转义字段、`safeUrl()` 防御边界缺口、JSON 导入原子性与体积校验、以及上游 HTTP 客户端资源/路径安全**。

### 1.1 风险等级统计

| 等级 | 数量 | 编号 |
| :--- | :---: | :--- |
| **CRITICAL** | 0 | — |
| **HIGH** | 2 | SEC-01, SEC-02 |
| **MEDIUM** | 7 | SEC-03, SEC-04, SEC-05, SEC-06, SEC-07, SEC-08, SEC-09 |
| **LOW** | 6 | SEC-10, SEC-11, SEC-12, SEC-13, SEC-14, SEC-15 |
| **INFO** | 4 | SEC-16, SEC-17, SEC-18, SEC-19 |

---

## 2. 审计维度总览矩阵

| 审计维度 | 结论 | 关键发现 |
| :--- | :--- | :--- |
| XSS 与 DOM 注入 | **需加固 (MEDIUM)** | 1 处异常文本直插 `innerHTML`；多处行情/缓存数值未转义；`safeUrl()` 存在实体编码与零宽字符边界缺口 |
| 后端静态文件与路径控制 | **存在风险 (HIGH)** | 点文件已拦截，但 `backend/`、`team/`、`scripts/`、`server.py`、`docs/` 等非隐藏目录与目录列表可直接访问 |
| 后端代理、缓存与响应头 | **存在风险 (HIGH)** | `CORS: *` + 无冷却 `?refresh=1` 可触发 8 线程 WFM 扇出；错误返回 `str(exc)`；缺少 CSP/`X-Frame-Options`；上游解压无上限；`quote(slug)` 未禁 `/` |
| 客户端存储与 JSON 导入 | **需加固 (MEDIUM)** | 防原型污染生效，但 `importAll(replace:true)` 存在非原子数据丢失；`importJSON` 无体积上限且存在弱类型强转 |
| 外链与供应链安全 | **通过 (INFO)** | 15/15 外链含 `rel="noopener noreferrer"`；无第三方 JS CDN；Google Fonts 均走 HTTPS；SVG 资产与快照数据无异常特征 |

---

## 3. 详细发现与修复建议

### HIGH

#### SEC-01 [HIGH] 静态文件服务暴露内部源码/工程目录，且未禁用目录列表
- **位置**:
  - `backend/http_handler.py:15-18`（`is_forbidden_path`）
  - `backend/http_handler.py:26`（`super().__init__(*args, directory=str(container.config.root_dir), **kwargs)`）
  - `backend/http_handler.py:73`、`backend/http_handler.py:77`（`super().do_GET()` / `super().do_HEAD()`）
- **问题描述**:
  `is_forbidden_path()` 仅屏蔽路径段以 `.` 开头的隐藏文件/目录（`.git`、`.cache`、`.env`），未对静态服务启用目录/后缀白名单，也未重写 `SimpleHTTPRequestHandler.list_directory()`。因此服务端会直接提供仓库源码与内部文件下载，并在无 `index.html` 的目录返回 HTML 文件列表。
- **验证证据**:
  对 `is_forbidden_path()` 执行本地纯函数检测结果：
  ```text
  /.git/config                            => forbidden=True
  /%2egit/config                          => forbidden=True
  /.cache/wfm_items_v2.json               => forbidden=True
  /.env                                   => forbidden=True
  /team/roster.json                       => forbidden=False
  /team/dispatch.sh                       => forbidden=False
  /team/prompts/06-security-auditor.md    => forbidden=False
  /backend/config.py                      => forbidden=False
  /backend/http_handler.py                => forbidden=False
  /server.py                              => forbidden=False
  /scripts/build_data.py                  => forbidden=False
  /tests/test_backend.py                  => forbidden=False
  /data/market_catalog.json               => forbidden=False
  /docs/ARCHITECTURE.md                   => forbidden=False
  /ORCHESTRATION.md                       => forbidden=False
  /backend/                               => forbidden=False (返回目录列表)
  ```
- **兼容性提示**: 见 **SEC-19**，`prototypes/showcase.js:86` 当前直接 `fetch('../team/roster.json')`，直接屏蔽 `/team/` 前需先迁移公开团队展示数据。
- **修复建议**:
  改为**顶层白名单 + 禁用目录列表**策略（仅允许对外公开的静态入口与资产）：
  ```python
  PUBLIC_ROOT_FILES = frozenset({
      "/index.html", "/app.js", "/data.js", "/inflate.js",
      "/favicon.ico", "/favicon.svg", "/favicon-32.png", "/apple-touch-icon.png",
  })
  PUBLIC_PREFIXES = ("/prototypes/", "/assets/", "/market/")

  def is_forbidden_path(request_path: str) -> bool:
      decoded = urllib.parse.unquote(request_path or "").replace("\\", "/")
      if "\x00" in decoded:
          return True
      normalized = posixpath.normpath("/" + decoded.lstrip("/"))
      parts = [p for p in normalized.split("/") if p]
      if any(p.startswith(".") for p in parts):
          return True
      if normalized == "/" or normalized in PUBLIC_ROOT_FILES:
          return False
      return not normalized.startswith(PUBLIC_PREFIXES)
  ```
  同时在 `Handler` 中覆盖 `list_directory()` 返回 `404` JSON，并禁止访问 `/assets/3d/*.sculta` 等非前端必需源文件（如不打算公开）。

---

#### SEC-02 [HIGH] API 全局放行 `Access-Control-Allow-Origin: *` 且 `?refresh=1` 无冷却/限流
- **位置**:
  - `backend/http_handler.py:45`（`self.send_header("Access-Control-Allow-Origin", "*")`）
  - `backend/http_handler.py:62-66`、`backend/http_handler.py:80-82`、`backend/http_handler.py:84-97`
  - `backend/baro_service.py:127-137`（`_fetch_prices` 开启 `ThreadPoolExecutor(max_workers=8)`）
- **问题描述**:
  1. `/api/market/*` 与 `/api/worldstate` 对所有来源返回 `Access-Control-Allow-Origin: *`。当本地服务运行在 `127.0.0.1:8000` 时，用户浏览器打开的任意恶意第三方网页均可跨域读取响应内容。
  2. `?refresh=1`（或 `true` / `yes`）无任何冷却时间（cooldown）或频率限制，且为简单 `GET` 请求。恶意页面或重复请求可绕过 5 分钟 TTL 缓存，持续触发 `/api/market/baro?refresh=1`，每次扇出最多 8 个线程请求 `api.warframe.market`，造成缓存击穿、本机线程/带宽消耗及用户出口 IP 被上游限流封禁。
- **修复建议**:
  1. 移除通配符 `Access-Control-Allow-Origin: *`（本前端与后端同源部署，无需跨域头；若确需本地多端口调试，改为精确白名单校验 `Origin` 并配合 `Vary: Origin`）。
  2. 为 `force=True` 刷新增加全局/按接口最小冷却间隔（例如 30–60 秒），或要求刷新使用 `POST` + 自定义非简单请求头（如 `X-Requested-With` / 同源校验）防止跨站简单请求触发缓存击穿：
  ```python
  MIN_REFRESH_INTERVAL = 30.0  # 秒
  # 在服务层或 Handler 层记录 last_force_refresh[route]，未满冷却时间则忽略 force=True 返回现有缓存
  ```

---

### MEDIUM

#### SEC-03 [MEDIUM] 百科原型初始化失败时未转义异常消息直接写入 `innerHTML`
- **位置**: `prototypes/02-wiki-encyclopedia/main.js:25`
- **问题描述**:
  ```js
  mainEl.innerHTML = `<div class="wiki-card"><div class="loading-state">数据核心初始化失败：${String(err?.message || err)}</div></div>`;
  ```
  相比其余原型（`03-tactical-bento/main.js:27`、`04-orokin-sunlit-guild/main.js:28`、`05-community-cards/main.js:26` 均使用 `textContent`，`01-editorial-portal/main.js:27` 做了正则过滤），此处将 `err?.message` 原样拼入 `innerHTML`。若初始化异常消息受外部数据或 URL/缓存影响包含 HTML 标记，将触发 DOM XSS。
- **修复建议**:
  改为 DOM 创建 + `textContent`（与其他 3 个原型保持一致）：
  ```js
  mainEl.innerHTML = '<div class="wiki-card"><div class="loading-state" id="bootErrMsg"></div></div>';
  const msgEl = mainEl.querySelector('#bootErrMsg');
  if (msgEl) msgEl.textContent = `数据核心初始化失败：${String(err?.message || err)}`;
  ```

---

#### SEC-04 [MEDIUM] 多处行情/市场视图未对来自 API、`market/*.json` 与 `localStorage` 的字段执行转义
- **位置**:
  - `prototypes/02-wiki-encyclopedia/views/marketWikiView.js:26-28`（`t.ducats`、`t.refPrice`、`t.lowPrice`）
  - `prototypes/02-wiki-encyclopedia/views/marketWikiView.js:40-41,43,69`（`item.wa`、`item.median`、`item.dpp`、`snap.suggestedRate`）
  - `prototypes/02-wiki-encyclopedia/views/marketWikiView.js:103-105,115,120`（`r.coinCost`、`r.platCost`、`r.criticalRate`、`cmp.rate`、`suggested`）
  - `prototypes/02-wiki-encyclopedia/views/inspectorRailView.js:172`（`row.wa`、`row.median`、`row.dpp`、`row.market?.lowestSell`）
  - `prototypes/04-orokin-sunlit-guild/views/bazaarHallView.js:60,63`（`t.ducats`、`t.total`）
  - `prototypes/05-community-cards/views/marketCardsView.js:27,108,111,113`（`t.ducats`、`r.criticalRate`、`r.coinCost`、`r.platCost`、`r.savings`）
  - `prototypes/03-tactical-bento/views/marketTerminalView.js:35,38`（`t.ducats`、`t.total`）
- **问题描述**:
  上述字段源自外部 API 或持久化在 `localStorage`（`solrelay:market.junk`、`solrelay:market.baro`）的 JSON 快照。虽然正常情况下它们是数字，但前端未经过 `escapeHtml()` 或 `formatNumber()`（`MarketService.filterJunk` 也保留了原对象非数字字段），若本地缓存被污染或上游返回异常字符串，将直接作为 HTML 注入 DOM。
- **修复建议**:
  1. 在渲染层统一使用 `utils.formatNumber(...)`（非有限数值自动输出 `'—'`）或 `escapeHtml(...)`。
  2. 在 `MarketService.ingestJunk()` / `ingestBaro()` 入库时对数值字段做白名单规范化（`Number.isFinite` 校验）。

---

#### SEC-05 [MEDIUM] `safeUrl()` 存在 HTML 实体编码、零宽字符与属性逃逸隐患，且放行 `http://` 与内嵌凭据 URL
- **位置**: `prototypes/core/uiUtils.js:13-25`
- **问题描述**:
  ```js
  export function safeUrl(value) {
    const raw = String(value ?? '').trim();
    if (!raw || /[\u0000-\u001f\u007f\\]/.test(raw) || raw.startsWith('//')) return '';
    if (/^https?:\/\//i.test(raw)) {
      try {
        const parsed = new URL(raw);
        return ['http:', 'https:'].includes(parsed.protocol) ? raw : '';
      } catch { return ''; }
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return '';
    return raw;
  }
  ```
  - **已拦截用例（正常）**: `javascript:`、`JAVASCRIPT:`、`java\tscript:`、`java\nscript:`、`\u0001javascript:`、`//evil.com`、`///evil.com`、`/\evil.com`、`data:text/html,...`、`data:image/svg+xml,...`、`vbscript:`。
  - **实测未拦截用例**:
    ```text
    "javascript&#58;alert(1)"      => "javascript&#58;alert(1)"
    "java&#x09;script:alert(1)"    => "java&#x09;script:alert(1)"
    "x\" onerror=\"alert(1)"       => "x\" onerror=\"alert(1)"
    "\u200bjavascript:alert(1)"    => "\u200bjavascript:alert(1)"
    "http://example.com/path"      => "http://example.com/path"
    "https://user:pass@evil.com/"  => "https://user:pass@evil.com/"
    ```
  - **风险说明**: 当前所有 5 套原型在把 `safeUrl()` 返回值拼入 `href`/`src` 时均外包了 `escapeHtml()`/`esc()`（可中和 `&` 与 `"`），因此**当前调用点不可直接触发 XSS**；但 `safeUrl()` 作为共享安全原语本身不返回规范化 `parsed.href`、不拦截 `&`/`"`/`'`/`<`/`>` 及零宽空白、且允许未加密 `http://` 与 `username:password@` URL，若未来调用方直接写 `href="${safeUrl(u)}"` 将构成绕过。
- **修复建议**:
  1. 剔除/拒绝 Unicode 不可见控制字符（`\u200B-\u200F\u202A-\u202E\uFEFF`）与 HTML 敏感字符（`["'<>]` 及未编码 `&` 形成的实体前缀）。
  2. 外链默认仅允许 `https:`（必要时通过显式选项开启 `http:`），拒绝含 `parsed.username || parsed.password` 的 URL，并返回 `parsed.href`。
  3. 相对路径拒绝含 `:`（含 `&#58;`）、`\` 或 `//` 的值。

---

#### SEC-06 [MEDIUM] 后端 502 错误响应泄露原始异常信息，且缺失纵深安全响应头
- **位置**:
  - `backend/http_handler.py:28-31`（`end_headers`）
  - `backend/http_handler.py:68`、`backend/http_handler.py:99`（`self._json_response(502, {"error": str(exc)})`）
- **问题描述**:
  1. 发生异常时，后端将 `str(exc)` 原样返回给客户端，可能泄露上游完整 URL、本机缓存目录绝对路径、操作系统错误详情或内部实现信息。
  2. `end_headers()` 仅设置了 `X-Content-Type-Options: nosniff` 与 `Referrer-Policy: no-referrer`，缺失 `X-Frame-Options`、`Content-Security-Policy`、`Permissions-Policy`。
- **修复建议**:
  1. 完整异常仅写入服务端日志；对客户端返回稳定、脱敏的错误码与中文提示（如 `{"error": "upstream unavailable", "code": "UPSTREAM_ERROR"}`）。
  2. 补充基础安全响应头（注意需放行项目所需的 Google Fonts 与 WFCD 图床，以及当前原型使用的内联 `style`）：
  ```python
  self.send_header("X-Frame-Options", "DENY")
  self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  self.send_header(
      "Content-Security-Policy",
      "default-src 'self'; "
      "script-src 'self'; "
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
      "font-src 'self' https://fonts.gstatic.com; "
      "img-src 'self' data: https://raw.githubusercontent.com https://cdn.warframestat.us https://cdn.jsdelivr.net; "
      "connect-src 'self'; "
      "object-src 'none'; "
      "base-uri 'self'; "
      "frame-ancestors 'none'",
  )
  ```

---

#### SEC-07 [MEDIUM] 上游 HTTP 客户端缺少响应体与 gzip 解压体积上限，且未限制重定向
- **位置**: `backend/http_client.py:34-40`
- **问题描述**:
  ```python
  with urllib.request.urlopen(request, timeout=timeout) as response:
      raw = response.read()
      if (response.headers.get("Content-Encoding") or "").lower() == "gzip":
          raw = gzip.decompress(raw)
      return json.loads(raw.decode("utf-8"))
  ```
  - 无最大读取字节数限制，若上游被劫持或异常返回超大响应体或高压缩比 gzip 炸弹，可导致进程 OOM。
  - 默认 `urllib.request.urlopen` 接受任意 URL scheme 并自动跟随重定向（无目标协议/私有地址校验）。虽然当前 URL 均来自 `AppConfig` 常量，但存在纵深防御缺口。
- **修复建议**:
  1. 增加 `max_bytes`（例如 16 MB，允许 `zh.json` 等大文件按上限配置）与 `gzip.GzipFile` 分块受限解压，超出立即抛出异常。
  2. 显式校验请求 URL 仅允许 `https://`（可通过配置项控制），并在自定义 `HTTPRedirectHandler` 中校验重定向目标同样满足 `https://` 且不在回环/内网地址段。

---

#### SEC-08 [MEDIUM] `BaroService._get_top()` 构造上游 URL 时 `urllib.parse.quote(slug)` 未设置 `safe=""`
- **位置**: `backend/baro_service.py:82-88`
- **问题描述**:
  ```python
  url = self._config.wm_base + "/v2/orders/item/" + urllib.parse.quote(slug) + "/top"
  ```
  Python `urllib.parse.quote()` 默认 `safe="/"`，若上游 WFM `/v2/items` 返回含 `/` 或 `..` 的恶意/异常 `slug`，可在 `api.warframe.market` 域名内发生路径穿越/拼接操纵，并且 `"wfm_top_" + slug` 会直接传入磁盘缓存键。
- **修复建议**:
  1. 对 `slug` 严格白名单校验（仅允许 `^[a-z0-9_]+$` 或同类 WFM slug 字符集），非法条目直接跳过。
  2. 使用 `urllib.parse.quote(slug, safe="")`。

---

#### SEC-09 [MEDIUM] 客户端 JSON 导入缺乏体积预检、`replace: true` 非原子数据丢失及弱类型强转
- **位置**:
  - `prototypes/core/storageAdapter.js:98-124`（`importAll`）
  - `prototypes/core/masteryService.js:169-189`（`importJSON`）
  - `prototypes/02-wiki-encyclopedia/views/topSearchView.js:156`
  - `prototypes/03-tactical-bento/views/arsenalDeckView.js:137`
  - `prototypes/04-orokin-sunlit-guild/views/galleryHallView.js:177`
- **问题描述**:
  1. **体积预检顺序错误 / 缺失**: `storageAdapter.importAll()` 先执行 `JSON.parse(payload)`（L100）再检查 `byteLength(JSON.stringify(parsed)) > this.maxImportBytes`（L104）；`masteryService.importJSON()` 完全无体积上限；3 处文件上传入口（`topSearchView.js:156`、`arsenalDeckView.js:137`、`galleryHallView.js:177`）均直接 `await file.text()`，未先检查 `file.size`，导入超大 JSON 文件可导致标签页卡死/崩溃。
  2. **`replace: true` 非原子破坏原数据（已实测复现）**: `storageAdapter.js:115` 在逐键验证 `maxValueBytes` 前即删除所有现有键。实测传入 `{ small: "ok", tooBig: "x".repeat(150) }`（`maxValueBytes: 100`）：
     ```text
     result: { ok: false, imported: ['small'], error: '' } existing preserved?: null
     ```
     原有数据 `existing` 在导入失败的情况下被永久清空。
  3. **弱类型强转**: `masteryService.importJSON()` 使用 `Number(rawState)`，导致布尔值、数组与带空白字符串被当作合法状态导入（已实测复现）：
     ```text
     true  => { ok: true, imported: 1, skipped: 0, error: '' } state: 1
     [2]   => { ok: true, imported: 1, skipped: 0, error: '' } state: 2
     " 2 " => { ok: true, imported: 1, skipped: 0, error: '' } state: 2
     ```
     （注：原型污染键 `__proto__` / `constructor` / `prototype` 实测**已被有效拦截**，`({}).polluted === undefined`。）
- **修复建议**:
  1. 3 处上传入口先校验 `file.size <= 1024 * 1024`（1 MB）再调用 `file.text()`。
  2. `storageAdapter.importAll()` 在 `JSON.parse` 前校验原始字符串字节长度；并先校验每一项 `byteLength(serialized) <= this.maxValueBytes` 全部通过后，再执行 `replace` 删除旧键并写入新键。
  3. `masteryService.importJSON()` 增加输入字节上限检查，并将状态校验收紧为 `typeof rawState === 'number' && VALID_STATES.has(rawState)`（或 `Number.isInteger(rawState)`）。

---

### LOW

#### SEC-10 [LOW] 磁盘缓存键未限长、无文件数量上限，且 `zh.json.part` 写入未复用缓存锁
- **位置**: `backend/cache.py:27-29,43-52`、`backend/catalog.py:60-73`
- **问题描述**:
  1. `DiskCacheStore.path_for()` 对 key 做了字符清洗（`[^A-Za-z0-9_.-]+` 替换为 `_`），但未限制长度（超长 key 会触发 `ENAMETOOLONG`），且不同 key（如 `a/b` 与 `a_b`）可能发生碰撞。
  2. `.cache/` 无最大文件数量/总磁盘空间上限或过期清理机制，动态 slug 增多可能持续增长。
  3. `CatalogRepository._download_zh()` 写 `zh.json.part` 时仅持有 `CatalogRepository._lock`，未与 `DiskCacheStore` 共享锁（目前文件名不重叠，属并发卫生改进点）。
- **修复建议**:
  对超长或需防碰撞的 key 附加 `hashlib.sha256(key.encode()).hexdigest()[:16]` 后缀并截断前缀；限制缓存目录文件数量上限并定期清理过期文件。

---

#### SEC-11 [LOW] `CatalogRepository.wfm_item_icon()` 未校验上游 `icon` 相对路径
- **位置**: `backend/catalog.py:130-132`
- **问题描述**: `return self._config.wm_asset_base + icon if icon else ""` 直接拼接上游字符串，未校验 `icon` 是否包含 `..`、`//`、`\`、空白或协议头。
- **修复建议**: 校验 `icon` 仅匹配安全相对路径（如 `^[A-Za-z0-9_./-]+$` 且不含 `..`、不以 `/` 开头），否则返回 `""`。

---

#### SEC-12 [LOW] `AssetResolver` 路径拼接未防 `..` 且 `isRemoteOrData` 与 `safeUrl` 语义不一致
- **位置**: `prototypes/core/assetResolver.js:11-13,39-58,93-96`
- **问题描述**:
  1. `_wfcdUrl()`（L46）仅替换前导 `/` 并 `encodeURIComponent` 后还原 `%2F`，未拦截 `..` 路径段或校验 `this.wfcdBases`（来自 `manifest.json`）协议是否仅为 `https://`。
  2. `resolveGenerated()`（L93）未校验 `name` 是否含 `..` 或 `//`。
  3. `isRemoteOrData()`（L11）允许 `data:image/`（含 `data:image/svg+xml`），但随后 `resolveItemIcon()`（L56）调用的 `safeUrl()` 会拦截所有 `data:` URL，语义存在矛盾。
- **修复建议**: 对 `imgName` / `name` 剔除或拒绝含 `..` / `\` 的输入；在构造函数对 `wfcdBases` 使用 `safeUrl`（仅 `https:`）过滤；统一约定 `data:` 图片仅允许位图白名单（`png`/`webp`/`jpeg`）或全部禁用。

---

#### SEC-13 [LOW] 后端多处对上游数据执行裸 `int(...)` 转换
- **位置**: `backend/baro_service.py:119-120`、`backend/baro_helpers.py:76-77`、`backend/market_service.py:85`
- **问题描述**: `int(entry.get("ducats") or 0)`、`int(entry.get("PrimePrice") or 0)` 等在遇到非数字字符串时抛出 `ValueError`，导致整个接口返回 `502` 并叠加 SEC-06 泄露异常文本。
- **修复建议**: 封装统一 `_to_int(value, default=0)` 辅助函数捕获 `(TypeError, ValueError)`。

---

#### SEC-14 [LOW] `is_forbidden_path` 对 `/../../etc/passwd` 返回 `False` 且 `Server` 响应头暴露版本
- **位置**: `backend/http_handler.py:15-18,28-31`
- **问题描述**:
  经本地验证：
  - `is_forbidden_path("/../../etc/passwd")` 与 `is_forbidden_path("/%2e%2e/%2e%2e/etc/passwd")` 均返回 `False`；
  - 所幸 Python 标准库 `SimpleHTTPRequestHandler.translate_path()` 会独立剔除 `..` 段，实测上述路径均被映射回 `<root_dir>/etc/passwd`，**不会越界读取系统文件**。但 `is_forbidden_path` 本身未显式拒绝原始含 `..` 段的请求，也未校验 `Path.resolve().is_relative_to(root_dir)`（防范未来目录内出现符号链接越界）。
  - 同时未覆写 `server_version` / `sys_version`，默认响应头暴露 `SimpleHTTP/0.6 Python/3.x.x`。
- **修复建议**: 在 `is_forbidden_path()` 中显式拒绝 `..` 段（`".." in decoded.split("/")`），并在 `translate_path()` 后增加 `Path(result).resolve().is_relative_to(root_dir)` 校验；设置 `server_version = "SolRelay"` 与 `sys_version = ""`。

---

#### SEC-15 [LOW] 错误文本转义方式不统一，且 `importAll()` 无键名白名单
- **位置**: `prototypes/01-editorial-portal/main.js:27`、`prototypes/core/storageAdapter.js:98-124`
- **问题描述**:
  1. `01-editorial-portal/main.js:27` 使用 `String(msg).replace(/[<>&"']/g, '')` 手工删除特殊字符，而非复用 `utils.escapeHtml()` 或 `textContent`。
  2. `storageAdapter.importAll()` 允许向 `solrelay:` 命名空间写入任意满足 `KEY_PATTERN` 的键名，未对业务键做白名单限制，可能写入无关或畸形数据供后续业务模块消费。
- **修复建议**: 统一使用 `textContent`；为 `importAll()` 支持可选 `allowedKeys` 白名单与按需 schema 校验。

---

### INFO

#### SEC-16 [INFO] 外链、SVG、第三方依赖与快照数据基线审计通过项
- **`target="_blank"` 审查**: 全站 5 套原型共检出 **15 处** `target="_blank"` 外链（覆盖 `detailDrawerView.js`、`questWeeklyView.js`、`inspectorRailView.js`、`itemModalView.js`、`questBoardView.js`、`foundryHallView.js`、`journeyHallView.js`、`arsenalCardsView.js`、`questGuide3dView.js`），**15/15 均完整携带 `rel="noopener noreferrer"`**，且均经过 `safeUrl()` + `escapeHtml()` 处理。
- **`window.open` / `eval` / `document.write` / 内联 `on*=`**: 零命中（Query 2 命中的 `.onclick = (event) => ...` 均为 JS 函数属性赋值事件委托，非 HTML 属性字符串拼接）。
- **外部脚本与字体**: 6 个 HTML 页面（`01`–`05` 与 `prototypes/index.html`）均仅引入 Google Fonts CSS（`https://fonts.googleapis.com` / `https://fonts.gstatic.com` + `crossorigin`），无任何第三方可执行 JavaScript CDN。
- **SVG 资产安全**: 全量扫描 `assets/**/*.svg`（图标 + 3D 工程三视图蓝图），未发现 `<script>`、`foreignObject`、`on*=`、`javascript:` 或外链 `href`。
- **数据快照来源**: `data.js` 仅含 `https://warframe.huijiwiki.com`、`https://wiki.warframe.com`；`market/baro.json` 与 `market/junk.json` 仅含 `https://warframe.market`；未检出 `javascript:`、`data:text/html`、`<script`、`onerror=` 等可疑特征。且 `AssetResolver` 已按 `assets/manifest.json` 实测结果屏蔽 `warframe.market/static/assets/`（Cloudflare 403）。
- **Git 仓库敏感文件**: `git ls-files` 未发现 `.env`、私钥、凭证或 `.cache` 被误追踪。

#### SEC-17 [INFO] `server.py` 启动参数边界
- **位置**: `server.py:14-15,25`
- **说明**: 默认绑定 `127.0.0.1:8000` 符合本地工具安全基线；但未校验 `--port` 合法范围（1–65535）。若使用者显式指定 `--host 0.0.0.0`，SEC-01 与 SEC-02 的暴露面将扩大至整个局域网。建议在 `--host` 非回环地址时输出显式安全警告，并在完成 SEC-01/SEC-02 修复后再考虑局域网监听。

#### SEC-18 [INFO] 内联 CSS `background-image:url(...)` 写法加固建议
- **位置**: `prototypes/03-tactical-bento/views/bentoDashboardView.js:38`、`prototypes/04-orokin-sunlit-guild/views/bazaarHallView.js:28`、`prototypes/04-orokin-sunlit-guild/views/journeyHallView.js:26`
- **说明**: 当前 `heroBg` / `heroImg` 均为硬编码本地图片名经 `assets.resolveGenerated()` 与 `escapeHtml()` 输出，无现实注入风险；建议后续统一通过 CSS 自定义属性或 `element.style.backgroundImage` 设置，避免未来误接入动态 URL 时产生 CSS 上下文逃逸风险。

#### SEC-19 [INFO] `showcase.js` 对 `../team/roster.json` 的静态依赖
- **位置**: `prototypes/showcase.js:86`
- **说明**: 评选大厅页面通过 `fetch('../team/roster.json')` 渲染团队卡片与品牌候选。在架构师按 **SEC-01** 收紧静态目录白名单并屏蔽 `/team/` 之前，需先将公开的团队展示信息与品牌候选拆分到 `assets/showcase-meta.json`（或 `data/roster-public.json`），避免内部脚本 `team/dispatch.sh` 与提示词暴露的同时导致评选大厅功能降级。

---

## 4. 修复优先级路线图（供架构师裁决）

1. **P0（合入主线前必做）**:
   - **SEC-19 + SEC-01**: 迁移公开 `roster` 元数据 → 为 `backend/http_handler.py` 启用静态文件白名单并禁用目录列表。
   - **SEC-02**: 移除 `Access-Control-Allow-Origin: *`，并为 `?refresh=1` 增加冷却时间。
   - **SEC-06**: 隐藏 `502` 响应中的 `str(exc)` 并补齐 CSP / `X-Frame-Options` / `Permissions-Policy`。
2. **P1（本轮加固）**:
   - **SEC-03 + SEC-04**: 修复 `02-wiki-encyclopedia/main.js:25` 及行情视图未转义插值。
   - **SEC-05**: 加固 `prototypes/core/uiUtils.js` 的 `safeUrl()`。
   - **SEC-09**: 修复 `storageAdapter.importAll()` 非原子清空、补齐文件大小预检及 `masteryService.importJSON()` 严格类型校验。
   - **SEC-07 + SEC-08**: 上游 HTTP 客户端体积/gzip/重定向限制与 `baro_service.py` `quote(slug, safe="")`。
3. **P2（后续演进）**:
   - **SEC-10 ~ SEC-15**: 缓存键限长与防碰撞、`wfm_item_icon` 与 `AssetResolver` 路径规范化、`_to_int` 安全转换、`Server` 头脱敏、统一 `textContent` 与导入键白名单。

---

*报告结束。本次审计严格保持只读，仅新增本文件 `docs/SECURITY_AUDIT.md`。*
