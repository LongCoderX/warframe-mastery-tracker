---
description: SolRelay (暖阳中继站) project rules: Orca team delegation, immediate worker cleanup, verified Warframe 国际服简体中文 terminology, editorial UI hygiene, and open GitHub Chinese news articles.
---

# SolRelay 项目工作规范

## 1. 常驻团队派活与用完即删
- 本仓库已配置 7 人 Orca 常驻团队（见 `ORCHESTRATION.md` 与 `team/roster.json`）。
- 主控协调员只负责架构拆解、派发任务、合并审查与最终验收，**不得直接手写实现代码**（含后续小改动与修 Bug，一律派给对应角色 Worker 在子 worktree 完成）。
- 每个 Worker 完成后一旦合入或废弃，**立即**执行：
  - `orca orchestration worker-release --dispatch <dispatch_id> --json`
  - `orca worktree rm --worktree <selector> --force --delete-branch --json`
  - 如临时分支因 cherry-pick / 废弃未被自动删除，确认所需改动已合入 `main` 后执行 `git branch -D <branch>` 与 `git worktree prune`，确保无残留空转终端与子 worktree。

## 2. Warframe 国际服简体中文术语核验（严禁臆测）
- 新增或修改任何战甲、武器、技能、MOD、赋能、NPC、据点、道具译名时，**必须**先核验本地 `data/raw/zh.json` 与灰机 Wiki（`warframe.huijiwiki.com`）。
- 禁止使用国服/机翻误译：
  - 正确：`衰退室` / `Teshin` / `钢铁守望` / `Palladino` / `裂罅碎块` / `切片哥` / `击溃合一众` / `存货储备` / `Umbra Forma` / `裂罅破解器` / `现金` / `融合储能池` / `剧毒鞭笞` / `混天火绫` / `筋斗游云` / `熔城` / `佩里塔`
  - 禁用：`网细胞` / `泰辛` / `铁醒` / `帕拉蒂诺` / `裂罅碎银` / `奇普` / `击破合一众` / `暗影塑形块` / `裂罅解码器` / `星币` / `融合储能微粒` / `剧毒鞭苔`

## 3. 暖阳中继站版面与公告内容规范
- **不写自述型元文案**：页头、头版与正文禁止出现「对齐灰机 Wiki」「国际服简体中文译名说明」等元描述，数据与译名来源仅在 `<footer>` 统一鸣谢。
- **顶部快讯单行约束**：顶部滚动栏必须保持严格单行，且在 `@media (prefers-reduced-motion: reduce)` 下也不得折成两行。
- **官方公告中译开源与站内阅读**：官方英文公告翻译为国际服简体中文并存档至 `news/articles/<id>.md` 与 `news/official-zh.json` 公开在 GitHub，站内点击直接通过文章阅读器浏览全文。

## 4. 工程与发布约定
- 保持代码精简、严格遵循单一职责（SRP）与依赖注入（DI），同时兼容 `http://127.0.0.1:8000/`、GitHub Pages 与 `file://` 直接打开（修改前端或快照后须重新运行 `python3 scripts/build_site.py`）。
- 验收通过后直接提交并推送至 `origin main`。
