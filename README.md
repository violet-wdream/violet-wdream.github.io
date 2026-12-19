# Wdream Blog (`wdream.site`)

基于 **Astro 7 + HUD 工业风设计体系** 的个人博客，集成全量客户端搜索、Giscus 评论、Live2D（`untitled-pixi-live2d-engine` + PixiJS v8）与 Spine 多版本展馆及本地图标批量裁剪流水线。

- 开发环境使用 Node.js 22.23.4 及以上版本。运行 `npm ci` 后使用 `npm run dev` 开发、`npm run build` 构建、`npm run preview` 预览。
- 开发服务包含本地 `/assets` 和 `/__api/icon-pipeline/*`。可在 [MANIFEST 面板](docs/PROJECT_NOTES.md#r2-免费额度)查看 R2 用量。
- [ACG 档案](docs/PROJECT_NOTES.md#acg-档案)按动画、游戏、音乐、书籍和三次元展示 Bangumi 公开收藏。在 `.env.local` 中配置 `BANGUMI_USERNAME` 后，开发服务启动时会自动同步，也可运行 `npm run acg:sync` 手动更新。
- **工程约定**：[AGENTS.md](AGENTS.md)
- **架构与运维记录**：[docs/PROJECT_NOTES.md](docs/PROJECT_NOTES.md)
- **后续待办**：[TODO.md](TODO.md)
