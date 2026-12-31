# [![Wdream Blog](docs/readme/wdream.svg)](https://wdream.site)

<p align="center">
  <a href="https://docs.astro.build/"><img src="https://img.shields.io/github/package-json/dependency-version/violet-wdream/violet-wdream.github.io/astro?style=flat-square&amp;logo=astro&amp;label=Astro&amp;color=BC52EE" alt="Astro 依赖版本"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/github/package-json/dependency-version/violet-wdream/violet-wdream.github.io/dev/typescript?style=flat-square&amp;logo=typescript&amp;label=TypeScript&amp;color=3178C6" alt="TypeScript 开发依赖版本"></a>
  <a href="https://github.com/violet-wdream/violet-wdream.github.io/actions/workflows/deploy.yml"><img src="https://github.com/violet-wdream/violet-wdream.github.io/actions/workflows/deploy.yml/badge.svg?branch=master" alt="GitHub Pages 部署状态"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-26-5FA04E?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white" alt="Node.js 26"></a>
  <a href="https://pixijs.com/"><img src="https://img.shields.io/github/package-json/dependency-version/violet-wdream/violet-wdream.github.io/pixi.js?style=flat-square&amp;label=PixiJS&amp;color=E72264" alt="PixiJS 依赖版本"></a>
</p>

<p align="center"><a href="README.md">English</a> · <strong>简体中文</strong></p>

[wdream.site](https://wdream.site) 是一个基于 Astro 7 的个人博客，支持全文搜索、Giscus 评论和 Live2D / Spine 模型展示。

## 快速开始

使用 Node.js 26 LTS，与 `.nvmrc` 和 GitHub Pages 构建环境保持一致。修改前先[同步 `master`](docs/PROJECT_NOTES.md#branches-and-releases)。按用途命名分支，如 `feat/anime-search` 或 `fix/gallery-controls`。

```sh
npm run setup
npm run dev
```

`setup` 会安装依赖，从 `.env.example` 创建 `.env.local`，并启用[私有文章提交检查](docs/PROJECT_NOTES.md#local-posts)。已有的 `node_modules/` 和 `.env.local` 会保留。若使用 `npm ci` 安装依赖，请在新工作区运行一次 `npm run hooks:install`。

`npm run dev` 会先检查环境，再同步数据。单独运行 `npm run doctor` 可查看缺失的工具、受影响的功能和修复建议。日常写作可跳过可选配置。

运行 `npm run check` 检查类型，`npm run build` 生成 `dist/`，`npm run preview` 在本地预览构建结果。

- 在 `.env.local` 中设置 `BANGUMI_USERNAME`，启动时自动同步 [ACG 档案](docs/PROJECT_NOTES.md#acg-archive)。
- 在开发环境打开 `/icon-pipeline`，可[生成模型图标](docs/PROJECT_NOTES.md#icon-pipeline)或[查看 R2 用量](docs/PROJECT_NOTES.md#r2-usage)。

## 新增专题和文章

在项目根目录运行以下命令。给[已有专题](src/content/topics/)写文章时，只需运行第二条，把 `frontend` 换成对应的目录名。

```sh
npm run topic:new -- "前端笔记" --slug frontend
npm run topic:add -- frontend "动画入门" --slug animation
```

在 `src/content/topics/frontend/` 下编辑生成的文件。

- `animation.md` — 用 `- [x]` 勾选分类，在 `---` 下方写正文。
- `_index.md` — 设置标题、发布日期、标签和更新日志。「文章索引」和「专题介绍」至少勾选一项。
- `_template.md` — 在分类下添加 `- [ ] 新选项`，供后续文章使用。

文章插图可使用 `violet-wdream/Drawio` 仓库 `WEBP/` 下的 GitHub Raw 或 jsDelivr 链接。Pages 发布时会[按需同步图片](docs/PROJECT_NOTES.md#article-images)。

**敏感图片**　把 `<NSFW>` 写在图片说明开头或末尾，也可以把图片标题设为 `"NSFW"`。两种写法任选一种，大小写不限。

```md
![<NSFW> 场景截图](https://example.org/scene.webp)
![场景截图](https://example.org/scene.webp "NSFW")
```

带缩放的 HTML 图片可写成 `<img src="scene.webp" alt="场景截图" title="NSFW" style="zoom:50%">`。图片按正常尺寸加载，默认覆盖磨砂层。点击「显示图片」可原地揭开，点击「隐藏图片」可重新遮住。原图地址仍然公开，其他 Markdown 阅读器可能直接显示原图。

写本地草稿时，在 `topic:add` 命令末尾加 `--private`。Git 会忽略专题下的 `private/` 目录，草稿仅在开发环境可见。

## 修改页面

| 修改内容 | 编辑位置 |
| --- | --- |
| 站名、签名、头像、学习内容、社交链接、导航 | [src/config.ts](src/config.ts) 的 `SITE` |
| 首页入口、栏目标题、水印、展示数量、精选模型 | [src/config.ts](src/config.ts) 的 `SITE.home` |
| 工具箱分类和链接 | [src/data/tools.ts](src/data/tools.ts)，设为 `featured: true` 可在首页展示 |
| 展馆模型名称和分组 | [src/data/live2d-models.json](src/data/live2d-models.json) 或 [src/data/spine-models.json](src/data/spine-models.json) 的 `name` 和 `group` |
| 页面布局和文案 | [src/pages/](src/pages/)，如 [首页](src/pages/index.astro)、[关于我](src/pages/about.astro) |
| 明暗主题配色 | [src/styles/global.css](src/styles/global.css) |

## 内容归属与使用

Wdream 保留本站原创代码和文章的所有权利。本仓库未额外授予开源许可或内容使用许可。

本站最初从 [leopardpan/leopardpan.github.io](https://github.com/leopardpan/leopardpan.github.io) 派生。上游代码、第三方库、[字体](public/font-licenses.txt)、模型和图片的权利归各自权利人所有，仍适用各自的原有条款。

[项目说明](docs/PROJECT_NOTES.md) · [开发规范](AGENTS.md) · [待办事项](TODO.md)
