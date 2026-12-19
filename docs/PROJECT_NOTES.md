# Wdream Blog（Astro 7 + HUD 设计体系）项目记录

> 精简汇总仓库架构、视觉规则、核心模块、防坑备忘与上线运维信息。

## 1. 项目概览与分支

- **技术栈** 使用 Astro 7 和 Node.js ≥ 22.23.4。Markdown 通过 `@astrojs/markdown-remark` 的 `unified` 处理器加载原有数学插件。静态构建输出至 `dist/`。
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
| `src/pages/icon-pipeline.astro` | Dev 专用模型图标与清单对比页面（`icon-pipeline-ui.ts`、`icon-resource-sync.ts`、`scripts/icon-pipeline-vite-plugin.mjs`） |
| `scripts/capture-model-renders.mjs` | 无头 Edge 渲染截图并提取眼睛/面部/骨骼定位信息输出至 `.tmp-model-captures/` |
| `scripts/generate-model-icons.py` | 头部 Alpha 轮廓裁剪 + 加权核心立绘焦点计算 + `HIGH/MED/LOW` 路由 + `overrides.json` 优先覆盖 |
| `src/data/*-models.json`、`src/data/model-icons.json`、`public/model-icons/` | Live2D/Spine 清单与已发布 `.webp` 头像/立绘缩略图（构建打包） |
| `src/pages/acg/[...category].astro`、`src/components/acg/` | ACG 档案，根据 `src/utils/acg.ts` 的分类定义生成五个静态页面 |

### ACG 档案

- 在根目录 `.env.local` 中设置 `BANGUMI_USERNAME`，填入 Bangumi 个人主页 `/user/` 后的字符串（可用数字 ID）。无需令牌。进程环境变量优先于本地配置。
- `npm run acg:sync` 分页同步公开收藏到 `src/data/acg.json`。原命令 `npm run anime:sync` 仍可使用。首次全量同步前，动画页可读取同一账号的旧快照 `src/data/anime.json`。两份快照和 `.env.local` 都由 Git 忽略。页面展示账号、进度、个人评分和公开短评，封面由浏览器从 Bangumi 加载。
- `npm run dev` 启动前自动同步，失败时沿用当前账号的本地快照。切换账号后重启开发服务。单独运行 `npm run build` 只读本地快照，缺少快照或账号不匹配时显示空状态。
- GitHub Pages 使用仓库的 Actions 变量 `BANGUMI_USERNAME`。部署时重新拉取公开收藏，未配置或在全新环境同步失败时显示空状态。可手动触发 Pages 工作流刷新线上内容。
- `/acg/` 默认展示动画，游戏、音乐、书籍和三次元分别位于 `/acg/game/`、`/acg/music/`、`/acg/book/` 和 `/acg/real/`。原 `/anime` 链接跳转到动画页并保留视图。
- 各分类优先展示进行中的作品，其次展示最近更新的已完成作品。时间轴（`#timeline`）和海报墙（`#collection`）共用搜索、状态筛选和排序，可按收藏更新时间（UTC+8）或作品日期查看。切换分类时保留视图，重置筛选条件。

## 3. 模型图标流水线（`/icon-pipeline`）

- **开发启动**：`npm run dev` 先执行 `predev`。首次扫描本地 `assets/`，原地去除 JSON 字符串外的空白并更新两份模型索引。后续按文件大小和时间戳增量检查，只有新增或修改的 JSON 会重新压缩。资源或索引变动时重新统计所有模型。缓存位于 `node_modules/.cache/model-assets.json`。没有本地资源时跳过，同步失败时告警并继续启动。
- **全量同步**：`npm run assets:sync` 忽略缓存，完整校验并压缩 JSON、刷新索引和缓存，列出缺失的可选引用。开发服务运行中添加或更新资源后，可在截图前手动执行。静态构建不依赖本地模型。
- **部分资源**：本地缺少已索引模型的入口、服装或必要文件时，保留该模型原有字段并列出 ID，继续处理其他模型。若缺少可选引用且已有尺寸和大小，也保留原统计。新模型的统计排除缺失的可选引用。
- **队列数据**：`resolution` 为像素面积最大的模型纹理尺寸。`sizeBytes` 为全部服装引用的本地文件去重后的字节数，包含动作、音效和已配置的背景。这个数值表示整套资源大小，首屏按需加载的实际流量会不同。
- **模型索引**：`src/data/live2d-models.json` 和 `spine-models.json` 中的 `id` 在各自引擎内唯一。改显示名只改 `name`，分类用 `group`。展馆、浮窗和流水线从索引读取分组。Live2D 展馆链接支持 `?engine=live2d&model=95type_405` 及旧数字编号。
- **资源关联** 前端按引擎和 `id` 查找图标。截图文件名和校准键仍保留历史编号，新增模型建议追加到索引末尾。图标处理的三个步骤共用分组和范围，预览筛选只影响展示。资源检查有独立的分组选择。
- **增量处理** 默认选择「仅新增或变更」。缺少头像或缩略图的模型会重新生成。历史图标缺少 `sourceHash` 时会列为「首次核对」，可按分组逐批运行。正式生成后，图标索引会保存模型配置和资源内容的 SHA-256 指纹，涵盖同一模型的不同形态。单独改名或改分组不会触发重拍。清理截图缓存不影响增量判断。修改裁剪算法或评分阈值后，可选「全部模型」或「指定编号」重新处理。
- **图标处理**
  1. **Capture & Crop** 检查预计数量后点击 `RUN`。连续帧可见范围稳定后截取 1024×1024 透明原图并记录元数据，随后自动裁剪和评分。原始截图按模型指纹复用，分析按 PNG 内容、元数据和算法版本复用。旧截图首次可能需要重拍，请复核已有校准框。截图清单合并保留其他批次，校准队列只包含本批。可用预览区的图标切换裁剪结果和原始截图。
  2. **Review** 核对头像框、立绘焦点和 `coverScale`。对勾按钮确认单项。LOW 项需确认有效头像框，处理失败的项目需修复后重跑。未完成时可用 `SAVE DRAFT` 保存进度，完成后点击 `SAVE & CONTINUE` 一次保存并确认。只把当前批次的调整和重置写入 `scripts/model-icon-overrides.json`。
  3. **Generate** 点击 `GENERATE` 前检查本批范围。生成前校验批次、模型身份与资源指纹，再合并本批图标，保留其他模型的正式文件。逐文件原子替换，最后写入 `src/data/model-icons.json`，写入异常时回滚。生成期间不可强制停止。清理按钮会移除所有批次的原始截图、裁剪预览和任务记录，保留评测报告与 R2 备份。

**资源检查** 可随时切换到 `MANIFEST` 面板或直接访问 `/icon-pipeline#resources`。点击 `COMPARE` 只读取本地和 R2 的 `assets/manifest.json`，不更新清单，也不校验实际文件。默认只列出有差异或无法校验的模型。展开文件类型可查看路径、两端大小和字节差值。未收录到索引的目录按路径列出。`EXPORT JSON` 只导出当前分组的差异模型，并附两份清单的修订号、时间、文件大小和校验值。

`npm run dev` 在 `predev` 中先压缩模型 JSON、更新索引，再执行 `assets:manifest -- --dev` 刷新本地清单。启动后修改模型文件，可手动执行 `npm run assets:manifest` 再对比。提交 Git 时保留模型索引、图标、图标索引和相关校准记录，`assets/` 与截图缓存继续由 Git 忽略。

### R2 免费额度

在本机开发服务打开 `/icon-pipeline#resources` 时读取用量。该面板只读，不随分组筛选，也不写入差异导出文件。普通工作区、正式页面和构建过程不会查询额度。

1. 在 [Cloudflare 账户设置](https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/api-token-auth/) 创建限定到目标账户、只授予 **Account Analytics Read** 的令牌。将 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN` 写入 Git 忽略的 `.env.local` 并重启开发服务。不要使用 `PUBLIC_` 前缀。
2. 可设置 `R2_BILLING_DAY` 对齐账单起始日。按 UTC 统计，默认每月 1 日，短月取该月最后一天。账户数据来自 [Cloudflare GraphQL Analytics](https://developers.cloudflare.com/r2/platform/metrics-analytics/)，缓存 1 分钟。
3. 账户凭据缺失或 Analytics 查询失败时，按 `ASSETS_R2_REMOTE` 对应的整个桶运行只读 `rclone size`。列举会消耗 A 类请求，结果缓存 15 分钟。仅统计对象字节，未计其他桶和元数据，因此显示的是距警戒线剩余空间的上界。操作次数未知时显示 `—`。
4. Cloudflare 返回 `authz` 时，检查令牌是否包含 R2 所在账户及该账户的 `Account Analytics Read` 权限。令牌处于 `active` 只代表令牌有效。修正权限后点击 `REFRESH` 即可重试，无需等待桶容量缓存过期。

[Standard 免费额度](https://developers.cloudflare.com/r2/pricing/)为每月 10 GB·月、A 类 1M、B 类 10M。容量条采用各桶最近 24 小时内的最新对象和元数据快照之和，按十进制 GB 换算。95%（9.5 GB）仅标记警戒线，不限制外部上传。另按各桶每日峰值之和除以 30 估算本期累计 GB·月，数据缺日或截断时省略。

A/B 已用量以百万（M）为单位，向下保留两位小数，悬停可查看准确次数。进度和剩余额度按原始次数计算。免费删除操作不计入统计，无法归类的请求在「其他操作」中单独显示次数。账户如混用低频存储或遇到统计延迟，请以实际账单为准。

### 本地回归

- Python 依赖为 NumPy 和 Pillow，可选 SciPy 加速八连通域扩散。`python -B scripts/test_model_icons.py` 在临时目录检查透明度、连通域、缓存、错误输入与发布回滚。
- 第 1 步自动裁剪完成后运行 `python -B scripts/evaluate-model-icons.py --output .tmp-model-captures/baseline.json`。修改算法并使用同一批截图重新生成后，运行 `python -B scripts/evaluate-model-icons.py --baseline .tmp-model-captures/baseline.json`。
- `.tmp-model-captures/evaluation.json` 记录自动框与已保存人工框的 IoU、按人工框边长归一化的中心及尺寸误差、焦点距离（百分点）、缩放差值和改善/退化列表。仅比较有对应标注的样本，人工构图偏好不能代表独立测试集准确率。

## 4. 关键防坑备忘

1. **`.cut-frame` 禁 `background` 简写**：必须使用 `background-color`，否则覆盖斜角 `background-image`。
2. **`<ClientRouter />` 脚本卫兵**：页面内嵌脚本统一监听 `astro:page-load` 并用 `window.__*Bound` / `dataset.bound` 防重复；observer 在 `astro:before-swap` 清理。
3. **Pixi v8 Live2D 纹理翻转（`FLIP_Y`）**：切换 LOD / Mipmap 禁用时**禁止调用 `src.update()`**（会绕过 `uploadTextureForRender` 的 `UNPACK_FLIP_Y_WEBGL` 导致贴图上下颠倒），仅可更新 `src.style.update()` 或开启 Mipmap 时调用 `src.updateMipmaps?.()`。
4. **Dev 依赖缓存 `504`**：长时间运行 `astro dev` 并交替执行 `astro build` 后若出现 `.vite/deps` `504`，重启 `npm run dev` 即可；`POSTER` 视图在亮主题下须注意无封面占位卡文字与角标对比度。
5. **大资源与 Cloudflare R2**：`assets/` 存储在 R2（`cdn.wdream.site`，`endpoint` 不带桶名，项目只需读取和列举权限）；GitHub Pages 使用 `GitHub Actions` 构建源并配置 `PUBLIC_ASSET_BASE_URL=https://cdn.wdream.site`；阿里云 NS 接入 Cloudflare 后 `@`/`www`/`server` 保持灰云 DNS only，仅 R2 自定义域名直连。

### 4.1 本地资源与 R2

**开发预览**。默认 `auto` 模式由 Vite 按文件读取本地 `assets/l2d/` 和 `assets/spine/`，缺失时代理到 `https://cdn.wdream.site/assets/…`。无需 R2 密钥，不会下载到项目目录。可在浏览器网络面板查看响应头 `X-Asset-Source`（`local` 或 `cdn`）。启动时不扫描 R2。

项目根目录 `.env.local` 中可设置 `PUBLIC_ASSET_DEV_MODE=auto`、`local`（仅本地）或 `remote`（仅 CDN），修改后重启开发服务。可用 `PUBLIC_ASSET_BASE_URL` 指定 CDN 域名，不带 `/assets`。未设置新模式时，旧的 `PUBLIC_ASSET_USE_REMOTE_IN_DEV=1` 仍可让浏览器直连已配置的 CDN。正式构建沿用原配置。

**文件传输**。按 [Cloudflare 的说明](https://developers.cloudflare.com/r2/examples/rclone/) 配置 rclone 的 S3 连接。凭据放在 rclone 配置内，禁止使用 `PUBLIC_*` 传递密钥。项目只读取 R2，建议为 rclone 配置只读凭据。在 `.env.local` 填入已配置的连接名和真实桶名，示例见 `.env.example`。也可使用同名环境变量，优先于文件。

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
npm run assets:manifest
```

- `assets:status` 和 `assets:pull` 均支持 `--id`、`--group`、`--engine live2d|spine` 组合筛选。ID 和分组按索引精确匹配，范围为模型所在目录，包含多套服装。同目录共用资源一起传输。无筛选时涵盖两个资源树中支持的模型文件，包括尚未入索引的文件。隐藏文件和非模型扩展名会被跳过。加 `--verbose` 查看全部差异路径。
- `assets:status` 和 `assets:pull` 默认读取 R2 上的 `assets/manifest.json`。首次无清单时自动列举对象。加 `--refresh` 可绕过清单核实现状。加 `--dry-run` 只列计划，不改本地基准或 R2。远程命令不改模型索引。
- 换设备后先拉取 Git 索引。展馆可直接预览，Pipeline 截图依赖本地资源指纹，截图前先下载对应模型。新增本地模型先执行 `assets:sync` 更新索引，再用 `assets:manifest` 生成本地清单。
- 本地回归测试可运行 `node scripts/test-model-assets.mjs`，使用临时目录和 rclone 的 local 后端，不连接真实桶。测试时 rclone 需在 PATH 或由进程环境变量 `ASSETS_RCLONE_BIN` 指定。

### 4.2 Manifest 与同步基准

本地和 R2 各有一份 `assets/manifest.json`。清单按相对路径记录文件大小、SHA-256 和 MD5 校验值。清单自身不参与统计。两份清单可以独立更新，修订号相同也要逐文件对比。

- `npm run assets:manifest` 离线全量校验并重建本地清单，保留 `--local` 兼容写法。加 `--dry-run` 可预览。没有变化时保留原文件。开发启动时通过 `node_modules/.cache/model-manifest-hashes.json` 复用未变文件的校验值，不连接 R2。没有本地资源目录时跳过，清单更新失败时告警并继续启动。
- `assets:pull` 下载到临时目录，校验成功后再写入本地，随后更新完整的本地清单。文件记录完全一致时沿用 R2 清单的修订号和时间。
- R2 清单由外部维护。发现远端清单过期时，运行 `npm run assets:status -- --refresh` 核对实际文件。该命令不会更改清单。
- 资源检查面板只读取两份清单，缺失或格式无效时提示错误。先比较文件大小，再优先比较双方都有的 SHA-256，其次是 MD5。大小相同但没有共同的校验值时，结果为「无法校验」。只存在于一端的文件会标明所在端。仅凭两份清单无法判断哪一端更新。

**下载保护** 本机在 `node_modules/.cache/assets-sync-state.json` 保存文件指纹、校验值和最近一次确认两端相同的版本。正常执行 `status` 可更新本地缓存。清除缓存或更换远程后，同名文件有差异时会跳过下载。下载不会删除本地文件。

| 文件状态 | 下载行为 |
|---|---|
| 仅 R2 有，之前未同步 | 默认下载 |
| 仅 R2 有修改，本地仍与上次同步的版本相同 | 加 `--update` 下载新版 |
| 本地文件已删除，R2 文件未变 | 加 `--restore` 恢复 |
| 仅本地有、两端修改冲突、删除与修改并存、无基准的同名差异或无法校验 | 跳过，保留本地现状 |

## 5. 后续待办

- 复核新算法的退化样本及未校准模型，确认后再执行 `GENERATE`。
- 完成亮色主题与移动端（`<= 860px`）全站巡检；
- 清理历史文章 KaTeX 告警（如 `行测.md`）；
- 为 `cdn.wdream.site` 配置 Cloudflare Edge `Cache Rules`（将 `CF-Cache: DYNAMIC` 改为可缓存）。
