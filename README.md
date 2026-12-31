# [![Wdream Blog](docs/readme/wdream.svg)](https://wdream.site)

<p align="center">
  <a href="https://docs.astro.build/"><img src="https://img.shields.io/github/package-json/dependency-version/violet-wdream/violet-wdream.github.io/astro?style=flat-square&amp;logo=astro&amp;label=Astro&amp;color=BC52EE" alt="Astro dependency version"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/github/package-json/dependency-version/violet-wdream/violet-wdream.github.io/dev/typescript?style=flat-square&amp;logo=typescript&amp;label=TypeScript&amp;color=3178C6" alt="TypeScript dev dependency version"></a>
  <a href="https://github.com/violet-wdream/violet-wdream.github.io/actions/workflows/deploy.yml"><img src="https://github.com/violet-wdream/violet-wdream.github.io/actions/workflows/deploy.yml/badge.svg?branch=master" alt="GitHub Pages deployment status"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-26-5FA04E?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white" alt="Node.js 26"></a>
  <a href="https://pixijs.com/"><img src="https://img.shields.io/github/package-json/dependency-version/violet-wdream/violet-wdream.github.io/pixi.js?style=flat-square&amp;label=PixiJS&amp;color=E72264" alt="PixiJS dependency version"></a>
</p>

<p align="center"><strong>English</strong> · <a href="README.zh-CN.md">简体中文</a></p>

[wdream.site](https://wdream.site) is an Astro 7 blog with full-text search, Giscus comments, and a Live2D and Spine gallery.

## Quick start

Use Node.js 26 LTS, matching `.nvmrc` and GitHub Pages. [Sync with `master`](docs/PROJECT_NOTES.md#branches-and-releases) before making changes. Name branches by purpose, e.g. `feat/anime-search` or `fix/gallery-controls`.

```sh
npm run setup
npm run dev
```

`setup` installs dependencies on a fresh clone, creates a missing `.env.local` from `.env.example` and enables the [private post check](docs/PROJECT_NOTES.md#local-posts). It preserves existing settings and `node_modules/`. If you use `npm ci` instead, run `npm run hooks:install` once in the new checkout.

Every `npm run dev` checks the environment before syncing data. Run `npm run doctor` to see missing tools, affected features and fixes without starting the server. Optional features can stay unconfigured for ordinary blog development.

Run `npm run check` for type checks, `npm run build` to generate `dist/`, and `npm run preview` to serve it locally.

- Set `BANGUMI_USERNAME` in `.env.local` to sync the [ACG archive](docs/PROJECT_NOTES.md#acg-archive) on startup.
- Open `/icon-pipeline` in development to [generate model icons](docs/PROJECT_NOTES.md#icon-pipeline) or [check R2 usage](docs/PROJECT_NOTES.md#r2-usage).

## Add topics and articles

Run these commands from the project root. For an [existing topic](src/content/topics/), run only the second command and replace `frontend` with the topic's directory name.

```sh
npm run topic:new -- "Frontend Notes" --slug frontend
npm run topic:add -- frontend "Animation Basics" --slug animation
```

Edit the generated files in `src/content/topics/frontend/`.

- `animation.md` — Select categories with `- [x]` and write the article below `---`.
- `_index.md` — Set the title, publication date and tags. Enable the article index, the topic introduction or both. The update log is optional.
- `_template.md` — Add `- [ ] New option` under a category for future articles.

Use GitHub Raw or jsDelivr links to `violet-wdream/Drawio` files in `WEBP/`. Pages [bundles the referenced images](docs/PROJECT_NOTES.md#article-images) on each deployment.

**Sensitive images** can use either a `<NSFW>` marker in the description or an `"NSFW"` image title. Both are case-insensitive.

```md
![<NSFW> Scene screenshot](https://example.org/scene.webp)
![Scene screenshot](https://example.org/scene.webp "NSFW")
```

For HTML images, add `title="NSFW"` to the `<img>` tag. The image loads at its normal size behind a frosted overlay. Readers can reveal and hide it in place. The URL remains public and other Markdown viewers may show the original image immediately.

For a local draft, append `--private` to the `topic:add` command. Git ignores the topic's `private/` directory. Drafts appear only in development.

## Edit pages

| What to change | Where to edit |
| --- | --- |
| Site name, tagline, avatar, study topics, social links and navigation | `SITE` in [src/config.ts](src/config.ts) |
| Homepage links, section titles, watermarks, item limits and featured models | `SITE.home` in [src/config.ts](src/config.ts) |
| Tool categories and links | [src/data/tools.ts](src/data/tools.ts). Set `featured: true` to show a tool on the homepage. |
| Gallery model names and groups | `name` and `group` in the [src/data/live2d-models.json](src/data/live2d-models.json) or [src/data/spine-models.json](src/data/spine-models.json) catalog |
| Page layout and text | [src/pages/](src/pages/), including [Home](src/pages/index.astro) and [About](src/pages/about.astro) |
| Light and dark theme colors | [src/styles/global.css](src/styles/global.css) |

## Credits and usage

Wdream reserves all rights to the original site code and articles. This repository grants no new open-source or content license.

The site began as a fork of [leopardpan/leopardpan.github.io](https://github.com/leopardpan/leopardpan.github.io). Upstream code and third-party libraries, [fonts](public/font-licenses.txt), models and images belong to their respective rights holders. Their existing terms still apply.

[Project notes](docs/PROJECT_NOTES.md) · [Engineering guidelines](AGENTS.md) · [TODO](TODO.md)
