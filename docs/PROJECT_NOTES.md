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

- **开发启动**：`npm run dev` 先执行 `predev`。首次扫描本地 `assets/`，原地去除 JSON 字符串外的空白并更新两份模型索引。后续按文件大小和时间戳增量检查，只有新增或修改的 JSON 会重新压缩。资源或索引变动时重新统计所有模型。缓存位于 `node_modules/.cache/model-assets.json`。没有本地资源时跳过，同步失败时告警并继续启动。
- **全量同步**：`npm run assets:sync` 忽略缓存，完整校验并压缩 JSON、刷新索引和缓存，列出缺失的可选引用。开发服务运行中添加或更新资源后，可在截图或上传 R2 前手动执行。同步不会上传文件，静态构建不依赖本地模型。
- **队列数据**：`resolution` 为像素面积最大的模型纹理尺寸。`sizeBytes` 为全部服装引用的本地文件去重后的字节数，包含动作、音效和已配置的背景。缺失的可选引用会列出并排除。这个数值表示整套资源大小，首屏按需加载的实际流量会不同。
- **模型索引**：`src/data/live2d-models.json` 和 `spine-models.json` 中的 `id` 在各自引擎内唯一。改显示名只改 `name`，分类用 `group`。展馆、浮窗和流水线从索引读取分组。Live2D 展馆链接支持 `?engine=live2d&model=95type_405` 及旧数字编号。
- **资源关联**：前端按引擎和 `id` 查找图标。截图文件名和校准键仍保留历史编号，新增模型建议追加到索引末尾。按分组截取会合并到已有清单，各步预览筛选只影响展示，不改变发布范围。

- **4 步串行流程**（`STEP 01 CAPTURE` → `02 AUTO CROP & SCORE` → `03 CALIBRATE & INSPECT` → `04 FINALIZE & PUBLISH`）：
  1. **Capture** 在连续帧可见范围稳定后截取 1024×1024 透明原图与元数据。指定编号会合并到已有清单。`--resume` 检查模型配置及文件名、大小、修改时间。旧缓存首次需要重拍，动画姿态可能变化，重拍后请检查已有校准框。
  2. **Auto Crop & Score** 仅写入 `.tmp-model-captures/`。按 PNG 内容、元数据和算法版本复用分析，按图像和裁剪参数复用 WebP。HIGH、MED、LOW 按自动评分统计，OVR 表示其中有人工记录的项目。更改阈值后需重新运行本步。
  3. **Calibrate** 可分别编辑头像框、焦点和 `coverScale`。`APPROVE` 确认单项，`SAVE` 将编辑或重置结果写入 `scripts/model-icon-overrides.json`。LOW 项必须保存有效头像框。错误项须重新截图或修复输入。
  4. **Apply / Cleanup** 仅 `--stage finalize` 发布。先校验预览指纹和模型身份，再按类型及编号合并，保留未参与生成的已有条目。逐文件原子替换，最后写入 `src/data/model-icons.json`，写入异常时回滚。发布期间不可强制停止。`CLEANUP` 会删除整个缓存目录及其中的评测报告。

### 本地回归

- Python 依赖为 NumPy 和 Pillow，可选 SciPy 加速八连通域扩散。`python -B scripts/test_model_icons.py` 在临时目录检查透明度、连通域、缓存、错误输入与发布回滚。
- Step 02 后运行 `python -B scripts/evaluate-model-icons.py --output .tmp-model-captures/baseline.json`。修改算法并使用同一批截图重新生成后，运行 `python -B scripts/evaluate-model-icons.py --baseline .tmp-model-captures/baseline.json`。
- `.tmp-model-captures/evaluation.json` 记录自动框与已保存人工框的 IoU、按人工框边长归一化的中心及尺寸误差、焦点距离（百分点）、缩放差值和改善/退化列表。仅比较有对应标注的样本，人工构图偏好不能代表独立测试集准确率。

## 4. 关键防坑备忘

1. **`.cut-frame` 禁 `background` 简写**：必须使用 `background-color`，否则覆盖斜角 `background-image`。
2. **`<ClientRouter />` 脚本卫兵**：页面内嵌脚本统一监听 `astro:page-load` 并用 `window.__*Bound` / `dataset.bound` 防重复；observer 在 `astro:before-swap` 清理。
3. **Pixi v8 Live2D 纹理翻转（`FLIP_Y`）**：切换 LOD / Mipmap 禁用时**禁止调用 `src.update()`**（会绕过 `uploadTextureForRender` 的 `UNPACK_FLIP_Y_WEBGL` 导致贴图上下颠倒），仅可更新 `src.style.update()` 或开启 Mipmap 时调用 `src.updateMipmaps?.()`。
4. **Dev 依赖缓存 `504`**：长时间运行 `astro dev` 并交替执行 `astro build` 后若出现 `.vite/deps` `504`，重启 `npm run dev` 即可；`POSTER` 视图在亮主题下须注意无封面占位卡文字与角标对比度。
5. **大资源与 Cloudflare R2**：`assets/` 通过 `rclone` 同步至 R2（`cdn.wdream.site`，`endpoint` 不带桶名、Token 需读写权限）；GitHub Pages 使用 `GitHub Actions` 构建源并配置 `PUBLIC_ASSET_BASE_URL=https://cdn.wdream.site`；阿里云 NS 接入 Cloudflare 后 `@`/`www`/`server` 保持灰云 DNS only，仅 R2 自定义域名直连。

## 5. 后续待办

- 复核新算法的退化样本及未校准模型，确认后再执行 `APPLY`。
- 完成亮色主题与移动端（`<= 860px`）全站巡检；
- 清理历史文章 KaTeX 告警（如 `行测.md`）；
- 为 `cdn.wdream.site` 配置 Cloudflare Edge `Cache Rules`（将 `CF-Cache: DYNAMIC` 改为可缓存）。
