## 视觉与交互规则

去圆角，改切角：抛弃大圆角和弥散阴影，改用 0px 直角、45° 切角矩形（clip-path: polygon(...)）和 1px 硬边框。

黑白灰打底 + 单一信号色：90% 画面保持冷峻无彩色，把 #22BBFF（舟）或 #FFEE00（终末地）严格留给交互高亮、当前态和关键标识。

中英混排 + 等宽数据流：每个中文标题/导航都配极小的全大写拉宽英文副标（如 ARCHIVE // 02、INFORMATION），日期、篇数、编号全部使用等宽对齐数字（tabular-nums）。

低干扰 HUD 装饰：背景铺极淡的点阵/工程网格线，版面角落点缀微小坐标、状态灯（SYS.ONLINE）、斜杠分隔符（//）与巨幅低透明度英文水印字。

干脆利落的微交互：悬停不用软绵绵的上浮，而是背景反色切换（黑底白字 ↔ 信号色底黑字）、左侧高亮竖条切入、四角聚焦框展开。

edge Server running at: 127.0.0.1:9222

每执行完一轮， 如果结果符合需求， 提醒用户提交git， 清理产生的tmp脚本/文件。

视觉验收结果:
1. 静态构建与规则审计
2. 预览截图检查

## 工程约束与参考

- **分支与资源边界**：`master` 为当前正式发布分支（旧版 Jekyll 基线已备份于 tag `jekyll-backup`），不动 `src/content/posts/`；根目录 `assets/`（Live2D/Spine 大资源）已迁至 Cloudflare R2（`cdn.wdream.site`）并加入 `.gitignore`，严禁重新跟踪或拷入 `public/`、`dist/`。
- **文案与样式禁令**：英文副标保持中性技术风（禁用游戏化角色扮演字眼与冗余统计角标）；`.cut-frame` 元素只用 `background-color`，禁止用 `background` 简写覆盖斜角边框。
- **路由与持久化脚本**：站点已启用 `<ClientRouter />`、`prefetch: true` 及 `Header`/`SearchModal`/`Live2DWidget` 持久化；新增交互脚本须防重复绑定，并在 `astro:before-swap` 清理 observer。
- **检索管线**：`search.json.ts` 使用 `getSearchText()` 输出全量索引（保留代码块/行内代码/表格）。
- 完整架构说明、防坑备忘与后续待办见 [docs/PROJECT_NOTES.md](docs/PROJECT_NOTES.md)。