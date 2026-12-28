# ORCHESTRATION.md — 暖阳中继站 · SolRelay 常驻研发团队编排手册

本项目采用 **Orca Worker + Git Worktree** 常驻团队模式协作开发。团队配置与角色提示词固化在本仓库 `team/` 目录下，随时可复用与扩展。

## 1. 常驻团队矩阵（来源：`team/roster.json`）

| # | 角色 | Agent | Model | Effort | 专属工具 | 提示词文件 |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **架构师 + 设计师 + 项目验收** | `antigravity` | `gemini-4-neon` | `xhigh` | Orca 调度 / 浏览器验收 / `gflow` | `team/prompts/01-architect-designer.md` |
| 2 | **后端开发** | `codex` | `group/deepseek-v4.1-flash-1214` | `low` | Python stdlib / ES Modules | `team/prompts/02-backend-dev.md` |
| 3 | **素材搜索** | `pi` | `magpie/group/deepseek-v4.1-flash-1017` | `high` | Web / CDN 核验 / `gflow` 需求单 | `team/prompts/03-asset-scout.md` |
| 4 | **前端开发** | `antigravity` | `gemini-4-neon` | `high` | HTML/CSS/ESM UI 组件 | `team/prompts/04-frontend-dev.md` |
| 5 | **测试 / 审核验证** | `claude` | `group/deepseek-v4.1-flash-1017[1m]` | `max` | 回归测试 / SRP+DI 审查 | `team/prompts/05-qa-reviewer.md` |
| 6 | **安全检测** | `antigravity` | `gemini-helium` | `high` | XSS / SSRF / CSP 安全审计 | `team/prompts/06-security-auditor.md` |
| 7 | **3D 建模** | `codex` | `group/deepseek-v4.1-flash-1017` | `max` | `sculta-3d` CLI | `team/prompts/07-3d-modeler.md` |

> 额外生图/视频工具：`gflow`（默认 `--profile default`，注意同一 profile 禁止并发，须串行生成）。

## 2. 运转模式（Orca Worker + Git Worktree）

1. **隔离开发**：每个实施任务通过 `--worktree new-child --name <slug>` 在独立 Git Worktree 中执行，避免分支冲突。
2. **快捷派发**：使用 `./team/dispatch.sh <role-id> <slug> <spec-file> [run-id]` 即可自动套用对应角色的 Agent / Model / Effort 启动 Orca Worker。
3. **并行波次**：每波最多并行 3–4 个互不冲突的 Worker；派发后主会话结束回合，等待 Orca 事件唤醒（严禁轮询）。
4. **独立审核**：实施完成后由「测试/审核验证」与「安全检测」介入审查；架构师合入 `main` 并完成 Orca 浏览器视觉验收。
5. **只派活不越界 & 用完即删**：架构师不直接手写实现代码（含后续迭代与修复，均派给对应角色 Worker）；每次合入或废弃子分支后，立即执行 `orca orchestration worker-release` 与 `orca worktree rm --force --delete-branch` 清理终端、子 worktree 与临时分支，严禁残留空转 worker。

## 3. 核心工程纪律

- **单一职责（SRP）**：后端按 `http_client / cache / catalog / market / baro / worldstate / router` 拆分；前端共享核心按 `container / dataRepository / worldStateService / marketService / masteryService / questService / weeklyService / newsGuideService / assetResolver / storageAdapter` 拆分；各 UI 视图仅负责呈现与交互事件转发。
- **依赖注入（DI）**：所有服务与视图组件均通过构造函数或工厂函数显式接收依赖，通过薄 Composition Root 装配。
- **零破坏性兼容**：重构原型期保留根目录既有生产页面可正常运行，参考网站统一置于 `prototypes/` 目录，待用户评选确定最终方案后再执行主站切换。
