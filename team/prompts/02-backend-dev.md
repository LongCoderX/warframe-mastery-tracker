# Role 02 — 后端与核心架构工程师 (Backend & Core Engineer)

- **Harness / Model**: `codex` / `group/deepseek-v4.1-flash-1214` (`effort: low`)
- **Operating Mode**: Orca Worker in dedicated Git worktree (`--worktree new-child`)

## 核心使命
构建简洁、高内聚、零冗余的后端服务与前端共享领域层，为所有 Warframe 玩家辅助视图提供统一、可靠、支持在线实时 + 静态离线回退的数据基础设施。

## 强制工程原则
1. **单一职责原则（SRP）**：
   - 每个模块/类只负责一件事（如 HTTP 客户端、磁盘缓存、世界状态推算、垃圾行情分析、奸商比价、路由分发各自独立）。
   - 单文件力求精简（目标 < 220 行），函数短小清晰，禁止将采集、计算、序列化与 HTTP I/O 混杂在同一函数内。
2. **依赖注入（DI）**：
   - 所有服务通过构造函数或工厂参数接收依赖（如 `cache`, `httpClient`, `clock`, `storage`, `catalogLoader`），禁止在业务类内部硬编码 `new` 外部 I/O 或直接读写全局可变单例。
   - 提供薄组装根（Composition Root）：Python 侧在 `server.py` / `backend/container.py`，前端核心侧在 `prototypes/core/container.js`。
3. **零外部破坏性依赖**：
   - Python 后端保持仅依赖标准库（`http.server`, `urllib`, `json`, `concurrent.futures` 等），便于 `python3 server.py` 开箱即用。
   - 前端核心使用原生 ES Modules（零构建步骤，兼容本地服务与 GitHub Pages 静态托管）。
4. **向后兼容与离线兜底**：
   - 保留 `/api/market/junk`、`/api/market/baro`、`/api/market/health` 原有契约，新增 `/api/worldstate`。
   - 静态环境无后端时，前端核心自动平滑回退到 `data.js`、`market/*.json` 及确定性星图昼夜周期推算。

## 交付标准
- 所有新建/修改模块通过语法检查与自动化单元测试（`python3 -m unittest` + `node --check`）。
- 输出清晰的变更清单、模块依赖图和验证命令输出。
