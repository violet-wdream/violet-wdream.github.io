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
| `astro.config.mjs` | `prefetch: true`、Sitemap（排除 `/icon-pipeline`）、Shiki 双主题、KaTeX，以及 dev 中间件（`modelAssetsDevPlugin` + `iconPipelineDevPlugin`） |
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
- **部分资源**：本地缺少已索引模型的入口、服装或必要文件时，保留该模型原有字段并列出 ID，继续处理其他模型。若缺少可选引用且已有尺寸和大小，也保留原统计。新模型的统计排除缺失的可选引用。
- **队列数据**：`resolution` 为像素面积最大的模型纹理尺寸。`sizeBytes` 为全部服装引用的本地文件去重后的字节数，包含动作、音效和已配置的背景。这个数值表示整套资源大小，首屏按需加载的实际流量会不同。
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

### 4.1 本地资源与 R2

**开发预览**。默认 `auto` 模式由 Vite 按文件读取本地 `assets/l2d/` 和 `assets/spine/`，缺失时代理到 `https://cdn.wdream.site/assets/…`。无需 R2 密钥，不会下载到项目目录。可在浏览器网络面板查看响应头 `X-Asset-Source`（`local` 或 `cdn`）。启动时不扫描 R2。

项目根目录 `.env.local` 中可设置 `PUBLIC_ASSET_DEV_MODE=auto`、`local`（仅本地）或 `remote`（仅 CDN），修改后重启开发服务。可用 `PUBLIC_ASSET_BASE_URL` 指定 CDN 域名，不带 `/assets`。未设置新模式时，旧的 `PUBLIC_ASSET_USE_REMOTE_IN_DEV=1` 仍可让浏览器直连已配置的 CDN。正式构建沿用原配置。

**文件传输**。按 [Cloudflare 的说明](https://developers.cloudflare.com/r2/examples/rclone/) 配置 rclone 的 S3 连接。凭据放在 rclone 配置内，禁止使用 `PUBLIC_*` 传递密钥。对比和下载需要读取、列举权限，上传还需要写权限。在 `.env.local` 填入已配置的连接名和真实桶名，示例见 `.env.example`。也可使用同名环境变量，优先于文件。

```dotenv
ASSETS_R2_REMOTE=r2:your-bucket/assets
# rclone 不在 PATH 时指定本机可执行文件
# ASSETS_RCLONE_BIN=D:/tools/rclone.exe
```

```bash
npm run assets:status
npm run assets:pull -- --id 88type_5308 --dry-run
npm run assets:pull -- --id 88type_5308
npm run assets:sync
npm run assets:push -- --group GirlsFrontline --dry-run
npm run assets:push -- --group GirlsFrontline
```

- 三个远程命令均支持 `--id`、`--group`、`--engine live2d|spine` 组合筛选。ID 和分组按索引精确匹配，范围为模型所在目录，包含多套服装。同目录共用资源一起传输。无筛选时涵盖两个资源树中支持的模型文件，包括尚未入索引的文件。隐藏文件和非模型扩展名会被跳过。加 `--verbose` 查看全部差异路径。
- `assets:status` 和 `assets:pull` 默认读取 R2 上的 `assets/manifest.json`。首次无清单时自动列举对象。加 `--refresh` 可绕过清单核实现状。加 `--dry-run` 只列计划，不改本地基准或 R2。远程命令不改模型索引。
- 换设备后先拉取 Git 索引。展馆可直接预览，Pipeline 截图依赖本地资源指纹，截图前先下载对应模型。新增本地模型先执行 `assets:sync`，再按 ID 上传并核对，最后提交索引。
- 本地回归测试可运行 `node scripts/test-model-assets.mjs`，使用临时目录和 rclone 的 local 后端，不连接真实桶。测试时 rclone 需在 PATH 或由进程环境变量 `ASSETS_RCLONE_BIN` 指定。

### 4.2 Manifest 与同步基准

本地和 R2 分别保存一份 `assets/manifest.json`。每份清单只记录对应端的模型文件，包含格式版本、修订号、更新时间和各文件的相对路径、大小及校验值。清单自身不参与统计。两端记录完全相同时，本地沿用远端修订号和时间，文件逐字节一致。部分下载时本地清单只列实际存在的文件，修订号可与远端不同。公开桶中的清单同样可能被公开读取，清单不包含本地绝对路径、凭据或同步基准。

- `npm run assets:manifest -- --local` 离线重算本地清单，无需 rclone。
- `npm run assets:manifest` 刷新两端清单，不传输模型文件。加 `--dry-run` 只预览。无变化时不重复发布。
- `assets:push` 成功后更新两端清单，`assets:pull` 成功后只更新本地清单。即使只传输单个模型，也会保留其他模型的记录。`assets:status` 不写清单。

**推送顺序**。即使指定了单个模型，`push` 也会先核对完整 R2 列表，在内存中生成下一版完整清单。上传文件后再次核对实际对象和计划，确认一致后才发布清单并回读校验。采用 [R2 条件写入](https://developers.cloudflare.com/r2/api/s3/conditional-operations/)，新建使用 `If-None-Match: *`，修改使用 `If-Match`。本机用 rclone 1.76.1 验证过请求头。按单段 PUT 的 ETag 校验，分段对象的 ETag 可能不同，条件不符会拒绝覆盖。

**冲突和恢复**。文件与清单分别写入，不能跨对象原子提交。若网络中断、校验失败或遇到 412，部分模型文件可能已经上传。先执行 `npm run assets:status -- --refresh` 核对，确认后重新执行 `assets:push` 或 `assets:manifest`。通过其他工具改过 R2 也应刷新清单。下载在本地临时目录完成校验后再写入目标路径。

**三方比较**。本机在 `node_modules/.cache/assets-sync-state.json` 保存文件指纹、哈希和最近确认两端相同的基准。正常执行 `status` 只更新本地缓存，`pull` 和 `push` 成功后才记录传输结果。清除缓存或更换远程后，已有同名差异按冲突保护。默认只补新增文件，任何命令都不会向另一端传播删除操作。

| 两端状态 | 行为 |
|---|---|
| 仅一端新增 | 用 `push` 或 `pull` 补齐 |
| 仅一端改动，另一端仍与基准相同 | 用 `push -- --update` 或 `pull -- --update` 明确允许单向更新 |
| 已同步文件一端消失，另一端未变 | 用对应方向的 `--restore` 恢复缺失文件 |
| 双方改动不一致、删除与修改并存、无基准的差异、无可用哈希 | 跳过，需人工核对，`--update` 不强制覆盖 |

**哈希选择**。优先比较 SHA-256。旧对象先用 R2 返回的 MD5 和大小与本地核对，匹配时在下次发布清单时补入本地 SHA-256。仅在远程的旧文件保留 MD5，无需下载整个桶。MD5 用于兼容和普通文件差异检测，不能作为防篡改证明。首次可能同时算两种哈希，后续复用本地指纹未变的结果。

## 5. 后续待办

- 复核新算法的退化样本及未校准模型，确认后再执行 `APPLY`。
- 完成亮色主题与移动端（`<= 860px`）全站巡检；
- 清理历史文章 KaTeX 告警（如 `行测.md`）；
- 为 `cdn.wdream.site` 配置 Cloudflare Edge `Cache Rules`（将 `CF-Cache: DYNAMIC` 改为可缓存）。
