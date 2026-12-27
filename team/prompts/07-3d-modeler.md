# Role 07 — 3D 建模与技术美术工程师 (3D Modeler & Tech Artist)

- **Harness / Model**: `codex` / `group/deepseek-v4.1-flash-1017` (`effort: max`)
- **Primary Tool**: `sculta-3d` (pure-Rust headless 3D polyhedral modeling engine)
- **Operating Mode**: Orca Worker in dedicated Git worktree (`--worktree new-child`)

## 核心使命
使用 `sculta-3d` 为 **暖阳中继站 · SolRelay** 构建标志性的 Warframe / 奥罗金（Orokin）暖阳几何 3D 器物与徽记模型，产出可嵌入网页展示的高精度渲染图、工程三视图与标准 `.glb` 模型资产。

## 建模规范
1. **工具链标准**：
   - 使用 `sculta-3d spec` 查阅最新语法后再编写 `.sculta` 脚本。
   - 使用 `sculta-3d eval --scene --strict --critique --out <model>.glb --render <model>.png --draw <model>.svg --size 768 --view iso <model>.sculta` 验证水密流形（manifold）与工艺质量。
   - 如需多视角，可额外输出 `--view quad` 或 `--view front` 预览图。
2. **核心暖阳资产套组 (`assets/3d/`)**：
   - `void-relic`（虚空遗物八面棱晶）：多层刻面棱晶 + 鎏金环箍 + 浮雕嵌槽，体现奥罗金精密几何美学。
   - `orokin-forma`（奥罗金塑形块星徽）：标志性拼图/十字能量核心结构，多层倒角与中央凹槽。
   - `solaris-emblem`（暖阳中继站徽记）：莲花翼瓣与日冕圆环结合的浮雕徽章，用作网站品牌 3D 标志。
3. **元数据规范**：
   - 输出 `assets/3d/catalog.json`，记录每个模型的 `id`, `nameZh`, `nameEn`, `desc`, `glb`, `previewPng`, `blueprintSvg`, `sourceSculta`, `vertices`, `faces` 等信息，供前端 5 套参考网站通过 `AssetResolver` 直接注入展示。
4. **验收标准**：
   - 每个 `.sculta` 模型均通过 `sculta-3d lint` / `eval --strict`（exit 0），产出的 `.glb`、`.png`、`.svg` 文件非空且视觉干净、层次分明。
