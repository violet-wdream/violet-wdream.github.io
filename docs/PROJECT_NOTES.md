# Wdream Blog（Astro 5 + HUD 设计体系）项目记录

> 精简汇总仓库架构、视觉规则、核心模块、防坑备忘与上线运维信息。

## 1. 项目概览与分支

- **技术栈**：Astro 5（`astro v5.18.2`）纯静态生成，输出 `35` 个静态路由/端点至 `dist/`。
- **内容**：`src/content/posts/` 共 `26` 篇博文，收敛为 `8` 个标签组。
- **分支与标签**：
  - `master`：唯一常驻发布分支；特性开发使用短周期 `feat/*` 分支（`merge --no-ff` 合回 `master` 后删除）。
  - `jekyll-backup`（`a97d758`）：旧版 Jekyll 只读回滚标签；`v2.0.0`（`bc0d960`）：Astro 5 + Cloudflare R2 上线基线。
  - **禁令**：严禁对 `master` 执行 `rebase` 或 `force push`，不得修改已推送的只读标签。

## 2. 核心目录与模块

| 路径 | 职责说明 |
|---|---|
| `astro.config.mjs` | `prefetch: true`、Sitemap（排除 `/icon-pipeline`）、Shiki 双主题、KaTeX，以及 dev 中间件（`serveLocalAssetsInDev` + `iconPipelineDevPlugin`） |
| `src/config.ts` | 站点信息、主导航、`resolveExternalAsset()`、`SITE.comments`（Giscus 配置） |
| `src/styles/global.css` | 暗/亮 HUD 色板、0px/切角工具类（`.cut` / `.cut-frame` / `.btn` / `.hud-card`）、Markdown 排版样式 |
| `src/layouts/BaseLayout.astro` | `<ClientRouter />`、防白闪内联脚本、底层 `.hud-layer`（`SYS.ONLINE`、水印、动态指针坐标）与阅读进度条 |
| `src/components/Header.astro` | 持久化可折叠左栏（`76px ↔ 248px`、`#rail-overlay`）、居中搜索触发、主题滑块与 L2D 开关 |
| `src/components/SearchModal.astro` | 持久化全文检索弹窗（`Ctrl+K`、权重排序与上下文高亮），数据源为 `src/pages/search.json.ts`（`getSearchText()` 全量索引） |
| `src/components/Live2DWidget.astro` | 持久化 Live2D / Spine 浮窗（固定定位，按需懒加载 Spine） |
| `src/pages/gallery.astro` | 独立模型展馆 `/gallery`：`LIST` / `POSTER` 双视图（含亮色遮罩标签适配）、HitArea 框叠加、`ECO/BALANCED/HIGH` 预设 |
| `src/scripts/live2d-player.ts` | `Live2DPlayer`（`untitled-pixi-live2d-engine` + PixiJS v8，Cubism 2–5、预设、纹理 LOD、HitArea、拖拽/缩放） |
| `src/scripts/spine-player.ts` | `SpinePlayer`（`@esotericsoftware/spine-webgl` `3.8`/`4.1` 按需加载） |
| `src/scripts/model-showcase.ts` | 目录构建、海报焦点（`focus` / `coverScale`）、持久化 view/index 辅助 |
| `src/components/Comments.astro` | Giscus 评论接入与明暗主题同步 |
| `src/pages/icon-pipeline.astro` | Dev 专用 4 步模型图标流水线页面（`icon-pipeline-ui.ts` + `scripts/icon-pipeline-vite-plugin.mjs`） |
| `scripts/capture-model-renders.mjs` | 无头 Edge 渲染截图并提取眼睛/面部/骨骼定位信息输出至 `.tmp-model-captures/` |
| `scripts/generate-model-icons.py` | 头部 Alpha 轮廓裁剪 + 加权核心立绘焦点计算 + `HIGH/MED/LOW` 路由 + `overrides.json` 优先覆盖 |
| `src/data/*.json` & `public/model-icons/` | Live2D/Spine 清单与已发布 `.webp` 头像/立绘缩略图（构建打包） |

## 3. 模型图标流水线（`/icon-pipeline`）

- **4 步串行流程**（`STEP 01 CAPTURE` → `02 AUTO CROP & SCORE` → `03 CALIBRATE & INSPECT` → `04 FINALIZE & PUBLISH`）：
  1. **Capture**：截取 1024×1024 透明原图与眼部/面部骨骼元数据至 `.tmp-model-captures/`（已忽略不入库）。
  2. **Auto Crop & Score**：结合轮廓与朝向裁剪头像，计算 `Alpha` 视觉重心并按置信度分类：`High` 自动生成、`Medium` 自动生成+待抽查、`Low` 仅入人工队列。
  3. **Calibrate**：浏览器工作台支持拖动/缩放蓝色头像框、独立调节立绘焦点与 `coverScale`、`APPROVE` 单项确认，`SAVE` 落盘 `scripts/model-icon-overrides.json` 后可立即在 Step 04 预演（带 `PENDING` 徽标与实时裁剪头像）。
  4. **Apply / Cleanup**：执行 `finalize` 生成正式 `public/model-icons/{avatars,thumbs}/*.webp` 并更新 `src/data/model-icons.json`；结束后可点 `CLEANUP` 清理临时目录。

## 4. 关键防坑备忘

1. **`.cut-frame` 禁 `background` 简写**：必须使用 `background-color`，否则覆盖斜角 `background-image`。
2. **`<ClientRouter />` 脚本卫兵**：页面内嵌脚本统一监听 `astro:page-load` 并用 `window.__*Bound` / `dataset.bound` 防重复；observer 在 `astro:before-swap` 清理。
3. **Pixi v8 Live2D 纹理翻转（`FLIP_Y`）**：切换 LOD / Mipmap 禁用时**禁止调用 `src.update()`**（会绕过 `uploadTextureForRender` 的 `UNPACK_FLIP_Y_WEBGL` 导致贴图上下颠倒），仅可更新 `src.style.update()` 或开启 Mipmap 时调用 `src.updateMipmaps?.()`。
4. **Dev 依赖缓存 `504`**：长时间运行 `astro dev` 并交替执行 `astro build` 后若出现 `.vite/deps` `504`，重启 `npm run dev` 即可；`POSTER` 视图在亮主题下须注意无封面占位卡文字与角标对比度。
5. **大资源与 Cloudflare R2**：`assets/` 通过 `rclone` 同步至 R2（`cdn.wdream.site`，`endpoint` 不带桶名、Token 需读写权限）；GitHub Pages 使用 `GitHub Actions` 构建源并配置 `PUBLIC_ASSET_BASE_URL=https://cdn.wdream.site`；阿里云 NS 接入 Cloudflare 后 `@`/`www`/`server` 保持灰云 DNS only，仅 R2 自定义域名直连。

## 5. 后续待办

- 跑通全部 147 个模型图标 `APPLY` 生成与人工队列复核；
- 完成亮色主题与移动端（`<= 860px`）全站巡检；
- 清理历史文章 KaTeX 告警（如 `行测.md`）；
- 为 `cdn.wdream.site` 配置 Cloudflare Edge `Cache Rules`（将 `CF-Cache: DYNAMIC` 改为可缓存）。
