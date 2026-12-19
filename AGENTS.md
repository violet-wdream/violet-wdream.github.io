## 视觉与交互规则

- **0px 直角与 45° 切角**：禁用圆角与弥散阴影，采用 0px 直角、45° 切角（`clip-path: polygon(...)`）和 1px 硬边框。
- **黑白灰 + 单一信号色**：90%+ 冷峻无彩色，仅保留 `#22BBFF`（亮）或 `#FFEE00`（暗，细线/文本 `#8C8900`）作为交互与状态信号色。
- **中英混排 + `tabular-nums`**：中文标题配全大写拉宽英文副标（如 `ARCHIVE // 02`）；数字、日期、序号均开启 `tabular-nums`。
- **低干扰 HUD 装饰**：36px 工程网格点阵底纹、`SYS.ONLINE`、右上角指针坐标、`//` 分隔符与低透明度英文水印。
- **反色微交互**：禁用 `translateY` 上浮，使用反色切换、左侧高亮竖条与四角聚焦框展开。

## 工程约束与验收

- **Dev Edge CDP**：`127.0.0.1:9222`。每轮验证符合需求后，提醒提交 git 并清理临时脚本/截图。
- **验收两步**：1) `npm run build` 静态构建与规则审计；2) 浏览器预览截图检查（暗/亮双主题）。
- **分支命名**：直接使用 `<type>/<short-description>`，按用途选择 `feat/`、`fix/`、`docs/`、`ci/` 等前缀，不加工具名前缀。
- **分支同步与合并**：操作前确认当前分支已包含 `master` 的最新提交，落后时先同步。用 `git merge --no-ff` 合回发布分支 `master`，合并后保留 `feat/*` 分支。详见[分支规则](docs/PROJECT_NOTES.md#branches-and-releases)。
- **资源边界**：Jekyll 基线备份于 tag `jekyll-backup`。不动 `src/content/posts/`。根目录 `assets/`（已迁至 R2 `cdn.wdream.site`）与 `.tmp-model-captures/` 已加入 `.gitignore`，严禁重新跟踪或拷入 `public/`、`dist/`。
- **文案与样式禁令**：英文副标保持中性技术风（禁用 RPG 字眼与冗余统计角标）；`.cut-frame` 仅使用 `background-color`（禁用 `background` 简写覆盖斜角边框）。
- **路由与持久化脚本**：启用 `<ClientRouter />`、`prefetch: true` 及 `Header`/`SearchModal`/`Live2DWidget` 持久化；新增脚本须防重复绑定并在 `astro:before-swap` 清理 observer。
- **检索与流水线**：`search.json.ts` 使用 `getSearchText()` 全量索引；`/icon-pipeline` 仅在本地 dev 模式下通过 Vite 插件调用脚本，构建期由 `sitemap` 排除。
- **详细记录与待办**：架构、防坑备忘与部署运维见 [docs/PROJECT_NOTES.md](docs/PROJECT_NOTES.md)，待办见 [TODO.md](TODO.md)。

## Windows 执行规则

- **命令环境** 在仓库根目录使用 `C:\Program Files\PowerShell\7\pwsh.exe -NoProfile -NonInteractive` 执行命令。不要硬编码带版本号的 Codex 运行时路径。
- **权限与重试** 优先在沙箱内执行，仅在需要时提权。超时或断连后先核对进程、文件和 Git 状态，避免重复提交、推送或启动服务。
- **开发服务** 启动前检查 `http://localhost:4321/__api/icon-pipeline/status` 或日志中的实际端口。复用现有服务，避免重复触发 `predev` 或并发写入同一截图缓存。
- **截图** 写入失败时保留 `captures.json`、临时文件和原始截图。重试时复用未变化的原图。
- **类型检查** 调用 `tsc` 前检查 `package.json` 和 `node_modules/.bin/tsc.cmd`。分别报告类型检查和构建结果。
