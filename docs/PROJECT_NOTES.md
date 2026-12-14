# Wdream Blog（Astro 5 + HUD 设计体系）项目关键记录

> 本文档整理当前仓库在 `master` 分支的架构、视觉规范、关键实现机制、线上运维及后续待办，方便后续继续迭代和上线部署。

---

## 1. 项目与分支现状

- **框架与版本**：Astro 5（`astro v5.18.2`）纯静态生成，输出至 `dist/`。
- **分支与标签**：
  - `master`：唯一常驻发布分支（已通过 PR #1 合入原 `astro-migration` 并清理该历史分支）。
  - `jekyll-backup`（`a97d758`）：旧版 Jekyll 站点回滚标签，已同步至远程 `origin`（只读留档）。
  - `v2.0.0`（`bc0d960`）：Astro 5 + HUD 界面 + Cloudflare R2 正式上线里程碑标签。
- **内容与标签体系**：
  - `src/content/posts/` 共迁移并整理 `26` 篇文章。
  - 标签已收敛为 `8` 个统一分组：`Live2D`、`Unity`、`工具折腾`、`番剧`、`考公`、`计算机基础`、`逆向与安全`、`随笔`。
- **构建产物**：当前全量构建生成 `33` 个静态页面/路由端点（含文章详情页、标签页、搜索 JSON、RSS、Sitemap）。

---

## 2. 目录结构与大资源策略

### 2.1 核心文件职责

| 路径 | 职责说明 |
|---|---|
| `astro.config.mjs` | Astro 配置：`prefetch: true`、Sitemap 集成、Shiki 双主题（含 `C`/`assembly`/`nasm` 别名）、`remark-math` + `rehype-katex`，以及仅限开发环境的 `/assets` Vite 中间件 |
| `src/config.ts` | 站点元信息、主导航（中英文双标题）、社交账号（Live2Dhub / GitHub / B站 / QQ）与 `resolveExternalAsset()` 外置资源拼接工具 |
| `src/content.config.ts` | `posts` Content Collection Schema 定义 |
| `src/utils/posts.ts` | 文章排序、URL 拼接、摘要/纯文本提取（`getPlainText` / `getCleanExcerpt` / `getSearchText`）、阅读耗时与标签分组统计 |
| `src/styles/global.css` | 暗/亮双主题色板、HUD 工具类（`.cut`、`.cut-frame`、`.hud-card`、`.en-sub`）、按钮/标签切角规则、Markdown 正文与代码块样式 |
| `src/layouts/BaseLayout.astro` | `<ClientRouter />` 无刷新路由、防白闪 `<head>` 内联底色/主题同步、底层 `.hud-layer`（水印/状态灯/动态坐标）及右侧阅读进度条 |
| `src/components/Header.astro` | 持久化可折叠左侧轨道（默认 `76px` 图标轨，悬停/点击固定展开至 `248px` 浮层抽屉；滑轨选中高亮 `#rail-overlay`、底部社交条 `.rail-share-box` 与固定开关 `#rail-switcher`）、顶部居中搜索按钮、右上角主题图标滑块与 L2D 切角开关 |
| `src/components/SearchModal.astro` | 持久化全文检索弹窗（支持 `Ctrl+K`、上下文窗口截取、`<mark class="search-hit">` 高亮） |
| `src/components/Live2DWidget.astro` | 持久化 Live2D / Spine 双引擎浮层（固定定位脱离文档流，默认加载 Live2D，按需切换 Spine 多版本），含分组搜索、动作/皮肤、双引擎参数面板 |
| `src/scripts/live2d-player.ts` | 基于 `untitled-pixi-live2d-engine` + PixiJS v8 封装的 `Live2DPlayer`（统一兼容 Cubism 2–5、纹理 LOD、拖拽缩放、鼠标跟随、点击命中与 `.motion3.json` 元数据自修补） |
| `src/scripts/spine-player.ts` | 基于多版本官方 `@esotericsoftware/spine-webgl`（`3.8` + `4.1`，支持扩展 `3.6`/`3.7`/`4.0`/`4.2`）封装的按需懒加载 `SpinePlayer` |
| `src/data/live2d-models.json` | Live2D 模型索引清单（项目内缓存，打包进构建产物，避免每次从外置存储拉取 `models.json`） |
| `src/data/spine-models.json` | Spine 模型索引清单（记录 `version`、`.skel`/`.json`、`.atlas` 及可选背景图，不动 `assets/`） |
| `src/components/Toc.astro` | 文章目录吸顶卡片（折叠控制 + `IntersectionObserver` 章节高亮） |
| `src/components/Comments.astro` | 来必力（LiveRe）评论挂载 |
| `src/pages/search.json.ts` | 构建期全量全文索引输出（`26` 篇，未压缩约 `365.6 KB` / gzip 约 `146.6 KB`） |
| `.github/workflows/deploy.yml` | GitHub Actions 自动构建并部署 `./dist` 至 GitHub Pages |

### 2.2 根目录 `assets/` 大资源策略

- 根目录 `assets/` 存放体积较大的 Live2D / Spine 资源，**已加入 `.gitignore` 并从 Git 跟踪移除，严禁重新纳入跟踪或拷贝到 `public/`、`dist/`**；本地硬盘保留完整目录供开发调试与 `rclone` 增量同步。
- **本地开发**：`src/config.ts` 在 `import.meta.env.DEV` 下默认置空 `assetBaseUrl` 优先使用本地资源（除非显式设置 `PUBLIC_ASSET_USE_REMOTE_IN_DEV=1`）；`astro.config.mjs` 的 `serveLocalAssetsInDev()` 在 `astro dev` 期间拦截 `/assets/*` 请求直接流式读取根目录 `assets/`。本地 `assets/` 与 R2 `wdream-assets` 的增量同步统一交由 `rclone` 等专业工具在仓库外维护。
- **线上部署**：已全量迁移至 Cloudflare R2（`cdn.wdream.site`），通过 GitHub Repository Variable `PUBLIC_ASSET_BASE_URL` 在构建时注入，由 `resolveExternalAsset()`、`live2d-player.ts`、`spine-player.ts` 与 `Live2DWidget.astro` 自动拼接资源 URL。

---

## 3. 视觉与交互设计规范（HUD 技术风）

1. **0px 直角 + 45° 切角 + 零弥散阴影**
   - 全局清除 `border-radius` 与外扩 `box-shadow`（保留 1px 硬边框及侧栏激活左竖条）。
   - 按钮（`.btn`）、标签芯片（`.tag-chip`）、筛选条（`.filter-btn`）、搜索触发框、搜索弹窗（`.search-dialog`）、主题滑块及 L2D 开关使用 `clip-path: polygon(...)` 45° 切角与 1px 斜角边框。
   - `.hud-card` 文章卡片保留 `0px` 直角不做 `clip-path` 裁切，确保悬停时外扩的四角聚焦框不被截断。
   - **重要 CSS 约束**：`.cut-frame` 依赖 `background-image` 绘制斜角边框，涉及此类元素切勿使用 `background:` 简写属性覆盖，**必须使用 `background-color:`**。

2. **黑白灰基底 + 单一信号色**
   - 暗色主题（默认）：实心高亮 `#FFEE00`（前景色 `#0A0A0A`），文字/链接/图标/细描边 `--accent-text` / `--accent-line` 使用 `#8C8900`。
   - 亮色主题：信号色 `#22BBFF`（前景色 `#04121A`，文字/链接 `#0077B3`）。
   - 90%+ 画面保持冷峻黑白灰层级，信号色严格用于当前态、核心按钮、状态点、聚焦框与进度指示。

3. **中英混排（中性技术风）+ `tabular-nums`**
   - 禁用游戏角色扮演词汇（如 `OPERATOR`、`TERMINAL`、`DOSSIER`）及冗余总数统计条（如「26 篇文章 · 8 个标签」）。
   - 导航栏采用「中文 + 全大写英文副标（`.en-sub`）+ `01–06` 等宽序号」；页眉标使用 `POSTS // 02`、`TAGS // 03`、`ERROR // 404` 等中性格式。
   - `body` 全局启用 `font-variant-numeric: tabular-nums`。

4. **低干扰 HUD 装饰**
   - 背景为 `36px × 36px` 工程网格叠加交点微点阵（`--grid-dot`）。
   - `BaseLayout.astro` 在 `z-index: 0` 铺设 `.hud-layer`：左上角脉冲状态灯 `SYS.ONLINE // YYYY.MM.DD`、右下角实时指针坐标 `X:0000 // Y:0000`、以及随页面切换的低透明度英文水印，不遮挡或拦截 `.site-shell`（`z-index: 1`）正文交互。

5. **反色微交互**
   - 去除所有按钮与卡片的 `translateY` 上浮。
   - 按钮、筛选芯片、标签、未激活导航栏悬停均采用前景/背景反色切换；`.hud-card` 与导航栏悬停触发左侧 `3px` 信号竖条自顶切入及四角聚焦框展开。

6. **顶部控件与可折叠侧栏布局约定**
   - 左侧导航仿照终末地 `Header_innerContainer__cW_Dv`：默认 `76px` 图标轨（`--rail-w`），桌面端悬停或点击底部 `#rail-switcher`（记忆于 `localStorage.rail-pinned`）展开为 `248px`（`--rail-w-expanded`）覆盖抽屉，不挤动主内容区；选中项由 `.rail-overlay`（左侧 `4px` `--accent` 竖条）平滑纵向滑动跟随，底部整合可展开/弹出社交条 `.rail-share-box` 与展开开关。
   - 搜索按钮顶部居中常驻（`Ctrl+K`），独立于左侧栏悬停热区之外。
   - 右上角 `.top-right-stack` 纵向排列 `84×32` 主题滑块（`16×16` 太阳/月亮线性 SVG，显式设置 `width`/`height` 与 `position: static; fill: none;` 以避免 KaTeX 等全局 `svg` 样式污染）与同宽 `84×32` 切角矩形 L2D 开关。
   - 「关于我」与侧栏社交顺序固定为：`Live2Dhub` → `GitHub` → `B站` → `QQ`（点击复制）。

---

## 4. 关键技术方案与防坑备忘

### 4.1 无闪烁导航（`<ClientRouter />` + 首屏防白闪）

- **路由机制**：`astro.config.mjs` 开启 `prefetch: true`；`BaseLayout.astro` 引入 `<ClientRouter />`，在 `global.css` 禁用 `::view-transition-old/new(root)` 默认淡入淡出动画，点击左侧导航仅原地替换主内容区。
- **首屏防白闪**：`<head>` 最前面内联 `#141414` / `#f4f6f8` 与 `color-scheme`，移除 `body` 默认常驻的 `background-color` 过渡（仅在点击主题滑块时通过 `html.theme-switching` 短时激活 `220ms` 过渡）。
- **主题防回退**：通过 `astro:before-swap` 监听，将 `localStorage.theme` 同步到 `e.newDocument.documentElement`。
- **持久化容器**：
  - `Header.astro`（`transition:persist="site-header"`）
  - `SearchModal.astro`（`transition:persist="search-modal"`）
  - `Live2DWidget.astro`（`#l2d-persist-root` 设置 `transition:persist="l2d-root"`，默认加载 `Live2DPlayer`（`untitled-pixi-live2d-engine` + PixiJS v8，运行时在 `public/vendor/live2d/`），切换 Spine 时才按需懒加载 `spine-player.ts` 及 `public/vendor/spine/<minor>/`）
- **脚本规范（重要）**：
  - 持久化组件内的全局监听使用 `window.__*Init` 卫兵确保只绑定一次，并使用事件委托或 `astro:page-load` 同步状态。
  - **页面级内嵌脚本必须注册到 `astro:page-load`**：Astro 5 的 `<ClientRouter />` 会记录已执行过的 `<script is:inline>`，再次访问之前去过的页面（如 `/` → `/tags` → `/` 或文章 A → 文章 B）时不会重新执行同名内嵌脚本，直接写在顶层的事件绑定会失效。因此首页筛选、`tags` 筛选、`about` QQ 复制、文章代码块复制与 `Toc` 均需采用 `window.__*Bound` 卫兵 + `document.addEventListener('astro:page-load', init)` + 元素级 `dataset.bound` 防重复；动态 `IntersectionObserver`（如 `Toc.astro`）在 `astro:before-swap` 时 `disconnect()`。

### 4.2 全文检索实现（`search.json.ts` + `SearchModal.astro`）

- `getPlainText()` 会剔除代码块、行内代码与表格，仅用于文章摘要与 RSS；全文搜索专用 `getSearchText()` 会保留上述内容，且 `search.json.ts` 不再截断前 2000 字符，确保长文后半段与包名/代码标识均可命中。
- `SearchModal.astro` 匹配后按「标题(+10) > 标签(+5) > 正文(+1)」加权排序，围绕命中词截取上下文片段并高亮展示。

### 4.3 开发与构建防坑

- **Dev CSS 缓存残留**：修改 `astro.config.mjs` 或组件 `<style>` 后若浏览器样式异常，需停止 `npm run dev` 进程、删除 `node_modules/.vite` 后重启并强制刷新（`Ctrl+F5`）。
- **Dev 与 Build 并发锁冲突**：`astro dev` 重启或重建 `.astro/data-store.json` 时同时执行 `npm run build` 可能导致 `posts` 集合短暂读空；执行 `npm run build` 前建议避免与 `astro dev` 配置重载撞车，并检查日志确认 `33 page(s) built`。
- **本地浏览器验收**：`chrome-devtools-mcp` 默认查找 Chrome 的 `DevToolsActivePort`；若仅开启 Edge（如 `127.0.0.1:9222`）导致 MCP 连不上，可使用无头 `msedge.exe --headless --screenshot=...` 直接截取 `127.0.0.1` 页面并用视觉审阅检查。

### 4.4 线上部署、Cloudflare DNS 与 R2 迁移记录

- **Jekyll 备份与分支合并**：在合并前已创建并推送回滚标签 `jekyll-backup`（指向旧版 `a97d758`）；随后通过 PR #1 将 `astro-migration` 合入 `master`（`2098da8`）。
- **GitHub Pages 切换与域名重绑**：
  - 须在 GitHub 仓库 `Settings → Pages → Build and deployment → Source` 将部署源从 `Deploy from a branch` 改为 **`GitHub Actions`**；否则每次推送 `master` 会额外触发内置的 `pages build and deployment`（Jekyll 构建失败）。
  - 改为 GitHub Actions 部署后不会再自动沿用仓库中的 `CNAME` 绑定，需在 `Settings → Pages → Custom domain` 重新填入 `wdream.site` 并开启 `Enforce HTTPS`。
- **阿里云 DNS 接入 Cloudflare（免费版）**：
  - 在阿里云控制台将 `wdream.site` 的 2 条 NS 替换为 Cloudflare 分配的 NS（本次生效为 `lana.ns.cloudflare.com`、`kevin.ns.cloudflare.com`）。
  - 主站 `@` 的 4 条 GitHub Pages `A` 记录（`185.199.108–111.153`）、`www` 的 `CNAME` 记录以及非 HTTP/HTTPS 端口子域名（如用于 SSH/游戏服等端口的 `server`）均保持 **DNS only（灰云）**，避免 GitHub Pages HTTPS 校验失败/重定向循环或非 Web 端口不可用。
- **Cloudflare R2（`wdream-assets`）与 `rclone` 迁移**：
  - `wdream.site` 激活后，在桶 `Settings → Public access → Custom Domains` 直接绑定 `cdn.wdream.site`（无需手写 DNS 记录，Cloudflare 会自动生成解析与证书）。
  - 桶内 **CORS Policy** 允许 `https://wdream.site`、`https://violet-wdream.github.io` 与 `http://localhost:4321` 的 `GET`/`HEAD` 请求（`AllowedHeaders: ["*"]`，`ExposeHeaders: ["ETag", "Content-Length", "Content-Type"]`）。
  - **`rclone` 同步避坑**：`endpoint` 填写 `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`（**不要附加末尾桶名**），并设置 `no_check_bucket=true`；API Token 需勾选 **`Object Read & Write`**（仅读权限会在上传时触发 `PutObject 403 AccessDenied`）。使用 `rclone sync ./assets r2:wdream-assets/assets --transfers=16 --checkers=16 --fast-list --stats=30s --stats-one-line` 完成全量同步（共 `5,460` 个对象、`3.068 GiB`）。
  - 在 GitHub Repository Variables 配置 `PUBLIC_ASSET_BASE_URL=https://cdn.wdream.site` 并重跑 `Deploy Astro Blog to GitHub Pages` 后，线上实测 `wdream.site` 已正确注入 `data-asset-base`，且 R2 资源与 CORS 响应均为 `HTTP 200`。
- **仓库去跟踪瘦身**：已在 `master` 执行 `git rm -r --cached assets/` 并在 `.gitignore` 添加 `/assets/`，使 CI `checkout` 不再拉取 3 GB+ 模型资源，同时保留本地 `./assets` 供开发与后续增量 `rclone sync`。

### 4.5 版本控制、特性分支与 Tag 规范

- **单主干 + 短生命周期特性分支（`feat/*`）**：
  - 写新文章（`post:`）、修样式/小 bug（`fix:`/`style:`）、更新文档或 `TODO.md`（`docs:`）直接在最新 `master` 提交推送；
  - 新页面或跨多轮迭代的功能（如 `feat/anime-timeline`、`feat/game-page`、`feat/ak-carousel`）从最新 `master` 拉出临时分支：
    ```powershell
    git checkout master && git pull --ff-only origin master
    git checkout -b feat/<feature-name>
    # 开发并执行 npm run build / 浏览器验收通过后合回 master
    git checkout master && git pull --ff-only origin master
    git merge --no-ff feat/<feature-name> -m "feat: <summary>"
    git push origin master
    git branch -d feat/<feature-name>
    ```
  - 开发特性分支期间若需同步主干更新，**只能在特性分支执行 `git merge master`**；**严禁在 `master` 执行 `git rebase` 或 `git push --force`**，也不长期保留第二个常驻分支，避免 `TODO.md` 等文件反复冲突及触发忽略规则异常。
- **里程碑标签（Tag）约定**：
  - 已推送标签视为**只读基线**（切勿 `git tag -f` 覆盖既有标签，尤其是 `jekyll-backup`）。
  - 每次大改版或完成阶段性功能并在 `master` 验收上线后，按语义化版本打附注标签并显式推送：
    ```powershell
    git checkout master && git pull --ff-only origin master
    git tag -a v2.1.0 -m "<release notes>"
    git push origin v2.1.0
    ```
  - 已有标签：`jekyll-backup`（旧版 Jekyll 站点，指向 `a97d758`）、`v2.0.0`（Astro 5 + R2 上线基线，指向 `bc0d960`）。

---

## 5. 后续待办（Roadmap）

- [ ] **亮色主题与移动端巡检**：对亮色主题（`#22BBFF`）及移动端（`<= 860px`）各页面补充交互/截图验收，确认搜索栏、双开关与 HUD 布局无溢出。
- [ ] **评论系统评估与兼容**：验证 LiveRe（来必力）在 `<ClientRouter />` 跨文章切换后是否需手动重新触发挂载，或考虑迁移至轻量且无广告追踪的 Giscus。
- [ ] **历史文章 KaTeX 告警清理**：逐步修复部分笔记（如 `行测.md`）中的 `newLineInDisplayMode` 与公式内裸中文 `unicodeTextInMathMode` 告警。
- [x] **外置资源与正式上线**：已完成 `./assets` 全量迁入 Cloudflare R2（`cdn.wdream.site`）、GitHub Actions 变量 `PUBLIC_ASSET_BASE_URL` 配置、`astro-migration -> master` 合并、GitHub Pages `GitHub Actions` 构建源与自定义域名上线校验，以及仓库 `assets/` 去跟踪瘦身。
- [ ] **R2 边缘缓存规则**：实测 `cdn.wdream.site` 响应头当前为 `CF-Cache: DYNAMIC`，可在 Cloudflare `wdream.site → Caching → Cache Rules` 为 `Hostname equals cdn.wdream.site` 开启 `Eligible for cache`，优化资源二次加载速度与读取配额。
