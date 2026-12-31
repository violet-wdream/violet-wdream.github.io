# Wdream Blog

[wdream.site](https://wdream.site) runs on Astro 7 and GitHub Pages. See [AGENTS.md](../AGENTS.md) for design and engineering rules and [TODO.md](../TODO.md) for open work.

## Branches and releases

- **Sync with `master` before working on any branch.** Run `git fetch origin`, then `git merge-base --is-ancestor origin/master HEAD`. If the branch is behind, sync it and repeat the check until it exits with code 0.
- `master` is the production branch. Never rebase it or force-push to it.
- Name branches `<type>/<short-description>`, e.g. `feat/anime-search`, `fix/gallery-controls`, `docs/project-guidelines` or `ci/upgrade-actions`. Omit tool prefixes.
- Merge into `master` with `git merge --no-ff`. **Keep `feat/*` branches after merging.**
- Leave published tags unchanged. `jekyll-backup` (`a97d758`) preserves the Jekyll site. `v2.0.0` (`bc0d960`) marks the Astro 5 and R2 launch.
- For site milestones, tag the verified `master` commit with an annotated `vMAJOR.MINOR.PATCH` tag. Use a major version for a redesign or incompatible migration, a minor version for new features and a patch version for a significant fix. Routine posts and asset updates need no release.
- Publish a GitHub Release for that tag with highlights, changes, a screenshot and a comparison to the previous release tag. Pages deploys from `master` independently of releases.

## Development and deployment

Use Node.js 26 LTS for parity with Pages. The project requires Node.js ≥ 22.23.4 with `--use-env-proxy` support and npm ≥ 9.6.5. See [.env.example](../.env.example) for local settings. Restart the dev server after changing `.env.local`.

| Command | Purpose |
| --- | --- |
| `npm run setup` | Install missing dependencies, create a missing `.env.local`, check the environment and enable the private post check. |
| `npm run hooks:install` | Enable the pre-commit guard in an existing checkout. Preserve custom hook configurations. |
| `npm run test:hooks` | Verify header-only reads and test real commits in a temporary repository. |
| `npm run doctor` | Check the local environment without starting Astro, syncing data, writing settings or contacting external services. |
| `npm run dev` | Check the environment first, then refresh local model indexes and optional Bangumi data before starting Astro. Reuse a running server. |
| `npm run test:doctor` | Test startup diagnostics, setup and icon tool discovery. |
| `npm run check` | Run Astro and TypeScript diagnostics. |
| `npm run build` | Generate `dist/` without requiring local models. |
| `npm run preview` | Review the build in both themes and at mobile widths. |

Fix any `[必需]` items before starting Astro. The checks cover the runtime, lockfile, installed packages, Astro command and development asset mode. Missing optional tools and settings appear under `[可选]` and do not stop startup. A local check cannot verify network access or cloud permissions. Use `npm run acg:sync` or `npm run assets:status` to test a configured service.

The [Pages workflow](../.github/workflows/deploy.yml) deploys on pushes to `master` or manual runs. Set the repository variable `PUBLIC_ASSET_BASE_URL=https://cdn.wdream.site` without an `/assets` suffix. For local static previews, set it in `.env.local` before building.

### Article images

Keep the original Raw or jsDelivr URLs in Markdown. After Astro builds the public pages, Pages collects the referenced WebP files from `violet-wdream/Drawio` on `main` and serves them from `/images/drawio/`. The cache key includes the Drawio commit and the sorted list of filenames. Missing or invalid images stop the upload. If only Drawio changes, rerun the Pages workflow to publish the update.

To preview this step locally, run `npm run build` followed by `node scripts/bundle-drawio.mjs ../Drawio` with the path to your Drawio checkout. Run `npm run preview` to view the result. A regular build keeps remote URLs.

## Site architecture

- `astro.config.mjs` configures prefetching, KaTeX, Shiki and the sitemap. `src/config.ts` defines navigation, asset URLs and Giscus settings.
- `BaseLayout.astro` uses `<ClientRouter />`. The header, search modal and model widget persist across routes. Guard against duplicate handlers on `astro:page-load` and disconnect observers on `astro:before-swap`.
- `/archive/` shows the timeline. `/archive/#index` opens the index, with `#tags` for tag filters and `#topics` for direct links to topics. The tag graph loads only on the tag view, which filters the existing article list. Old `/tags/#Unity` bookmarks redirect to `/archive/#tags/Unity`.
- Use `getSortedPosts()` for routes, adjacent articles, search and RSS. `src/pages/search.json.ts` uses `getSearchText()` to index full posts, including code and tables.
- Use `background-color` on `.cut-frame` to preserve the diagonal border.
- `/gallery` shares Live2D and Spine models with the widget. Keep IDs stable and unique per engine. Change `name` or `group` for display updates. Append models to preserve legacy capture and calibration numbers.
- Model panels share `<wd-scroll>` from `src/components/ScrollRail.ts` and `src/styles/scroll-rail.css`. Place the native scroll container first inside the component, give it a unique ID and use its `aria-label` or the wrapper's `data-label` to name the scrollbar. The component tracks filtering and layout changes automatically. The widget loads these styles with its optional panels.
- In PixiJS v8, calling `src.update()` when changing texture quality can flip Live2D textures. Use `src.style.update()` and call `src.updateMipmaps?.()` only when enabling mipmaps.

## Topics

Create a topic and add an article from the repository root.

```sh
npm run topic:new -- "前端笔记" --slug frontend
npm run topic:add -- frontend "动画系统（Animation）" --slug animation
```

The first command creates `src/content/topics/frontend/`. The second creates `animation.md` there. Both commands accept an optional `--slug` and refuse to overwrite existing files. Keep identifiers stable to preserve links. Each topic has its own article names, classification options, filters, adjacent links and updates.

| File | What to edit |
| --- | --- |
| `_index.md` | Set the title, one checked publication date (`YYYY-MM-DD`), archive tags and features. Write an optional introduction after `---`. Its first line provides the description. |
| `_template.md` | Define groups and nested checkboxes for new articles. This file contains only the classification list. |
| `<article>.md` | Give the article a title and optional aliases in parentheses. Check applicable options, keep the `---` separator and write the body freely. |
| `private/<article>.md` | Pass `--private` to `topic:add` for a local draft. Git ignores this folder. The dev site can show these articles. |

In `_index.md`, enable `文章索引` to list articles and `专题介绍` to show the introduction above them. Keep at least one enabled. Uncheck `更新日志` to remove the tab and its route. When enabled, the log collects dated notes from article bodies, such as `2026-02-03 Added screenshots`, newest first.

Add groups or options in the template or an article header. The generator reads only the headers of existing articles in this topic and resets all choices. Public articles never inherit draft options. Only checked values become filters. For example, this template adds a multi-select group.

```md
- 技术方向
  - [ ] 动画
  - [ ] 渲染
```

Astro generates `/archive/frontend/`, `/archive/frontend/animation/` and the optional `/archive/frontend/updates/`. The timeline lists individual articles with links to their topic. The game library, empty topics and introduction-only topics use a single archive entry. RSS uses one entry per topic. Site search loads `/studies.json` on demand for individual titles, aliases, links, topic names and selected options. Build once, run `npm run images:sync` and rebuild to record new image dimensions.

### Migrated articles

Migrated articles live under `src/content/topics/`. To add another article to one of these topics, run `npm run topic:add -- development "动画系统" --slug animation` with the appropriate directory name.

| Directory | Topic |
| --- | --- |
| `computer-science` | 计算机基础 |
| `development` | 开发与安全 |
| `tools` | 工具与随笔 |

Markdown filenames control the order within each topic. The timeline preserves the original articles’ publication dates and tags. Other articles inherit the topic date and use either their selected `标签` or the topic tags. The three migrated topics have their update tabs off by default. The two source volumes and local drafts stay in `src/content/posts/`.

The historical records in `src/data/post-legacy.json` preserve the old URLs, dates, tags and any share flags. Each key is the topic and article ID. Keep that key aligned if you rename a migrated article. New articles need no record. The dated URLs forward query strings and fragments to each new page. Comments use the original Giscus search term. Migrated articles stay in the full-text search index and are omitted from the lightweight lookup to prevent duplicate results.

### Live2D and Spine library

Each game lives in `src/content/topics/live2d-spine/<slug>.md`. The shortcut `npm run study:new` prompts for a name. It also accepts the same arguments as `npm run topic:add -- live2d-spine`, e.g. `npm run study:new -- "游戏名（Alias / Other Name）" --slug game-name`.

```md
# 游戏名（Alias / Other Name）

- 模型类型
  - [x] Spine
  - [ ] Live2D

- 游戏引擎
  - [x] Godot

- 标记
  - [ ] TODO
  - [ ] 停更
  - [ ] 关服

- 平台
  - [x] Android
  - [ ] iOS

---

```

- Model types and custom groups allow multiple selections. Engine and marker allow at most one each. Leave all markers unchecked for `未标注`.
- As in every topic, a root-level `- [x] private` inside the header excludes an article from production and public templates. Only files under `private/` are ignored by Git. The staged-file check below covers both methods.
- The two original volumes retain their discussion URLs and old bookmarks. `src/data/study-legacy.json` maps their original H2 positions to existing filenames. New games follow them in filename order and need no mapping. The original files remain archived, with the existing editorial omissions retained in the migrated pages.
- The [game metadata audit](STUDY_METADATA.md) records name sources, client versions, inferred engines and unresolved fields from the initial review. Edit each game's Markdown header to change the index.

Run `npm run test:studies` and `npm run test:hooks` to check authoring and privacy. Run `npm run test:load` after a build for pages, media and old bookmarks.

## Local posts

Put Markdown files under `src/content/posts/private/` to keep them out of Git and production builds. Astro dev shows these files with their usual tags and a local marker. Local posts have comments disabled. Keep backups separately because a fresh clone or worktree will not contain these files. An optional `image-sizes.json` in that directory uses the same format as the public dimensions manifest.

For a post in a regular folder, add `private` to its frontmatter tags, for example `tags: [Unity, private]`. The marker is case-insensitive and omitted from visible tags. It prevents publication. Git ignores files by path only, so a tagged post outside the ignored folder can still be staged.

`npm run setup` or `npm run hooks:install` enables `.githooks/pre-commit`. With existing custom hooks, call `node scripts/check-private-posts.mjs` from your pre-commit hook and propagate its exit code. The check uses the staged version of changed Markdown files and stops at the closing frontmatter fence. It blocks the commit for a private tag, an unreadable or unclosed header, a header over 64 KiB, or any file force-added under the private directory. It skips deletions and leaves the index and working files intact. No build is needed.

If blocked, unstage the file and move local-only material into the ignored folder. For a previously tracked post, stage removal of its old path too. Local hooks can be bypassed. Past commits and externally hosted images remain accessible.

<a name="番剧档案"></a>
<a name="anime-archive"></a>

## ACG archive

Set `BANGUMI_USERNAME` to the username or ID after `/user/` in the Bangumi profile URL. Use `.env.local` for development and a repository variable for Pages. No token is required. The site displays public collection data, including ratings and comments.

Development startup refreshes public collections. Run `npm run acg:sync` for a manual refresh. The old `npm run anime:sync` command remains available. The build reads the ignored `src/data/acg.json` snapshot for the configured account. Until the first full sync, the animation page can use a matching legacy `src/data/anime.json` snapshot.

The sync downloads missing thumbnails and large covers from `lain.bgm.tv` and converts them to WebP in the ignored `.bangumi/` directory. Files are keyed by source URL. Run the sync once to populate the cache for an existing snapshot. Astro builds offline and publishes only the configured collection’s cached images under `/images/bangumi/`. The homepage, archive and detail dialogs use the other cached size or a placeholder if a cover is missing. They never fetch images from Bangumi.

With `BANGUMI_USERNAME` set, Pages restores that account’s last snapshot and runs `npm run acg:sync -- --pages`. It retries twice and saves changed public collections, including an empty collection. If all attempts fail, Pages warns and uses the last valid snapshot. Without one, deployment stops and the live site stays unchanged.

Pages restores and saves the WebP cache separately from the snapshot. Each sync checks for missing or damaged images even when the collection is unchanged or the API is unavailable.

The default `/acg/` page shows animation. Games, music, books and live action have separate pages under `/acg/game/`, `/acg/music/`, `/acg/book/` and `/acg/real/`. The old `/anime` route redirects to `/acg/`. Both redirects and category changes preserve the timeline (`#timeline`) or poster grid (`#collection`) view.

## Model assets

Keep `assets/` and `.tmp-model-captures/` out of Git, `public/` and `dist/`. With `PUBLIC_ASSET_DEV_MODE=auto`, Vite serves local files first and falls back to the CDN. Check `X-Asset-Source` or select `local` or `remote` explicitly.

Add model files to `assets/l2d/` or `assets/spine/` on the development machine. Run `npm run assets:sync` to compact local model JSON and update the model indexes. Development startup also checks for local changes. Generate the icons locally and manage uploads to R2 separately. The website serves the published icons from `public/model-icons/` and loads model assets from the configured CDN.

### Compare local files with R2

Comparison is optional. Configure a read-only [rclone remote](https://developers.cloudflare.com/r2/examples/rclone/) and set `ASSETS_R2_REMOTE=r2:your-bucket/assets` in `.env.local`. Keep credentials in rclone. Never expose secrets through `PUBLIC_*`.

Click **COMPARE** in `/icon-pipeline#resources` or run `npm run assets:status`. The CLI supports `--id`, `--engine`, `--group` and `--verbose` for filtering or expanding the report. For example, run `npm run assets:status -- --engine live2d --id 88type_5308`.

Each comparison lists the current R2 files and scans the two local model directories. It reports missing paths, size differences and MD5 mismatches. Files of equal size without a remote MD5 are unverified. The dev server reuses local checksums in memory while file metadata is unchanged. Missing local trees count as empty. The comparison never transfers model files or writes manifests. **EXPORT JSON** saves the selected group's differences and unverified items.

<a name="r2-免费额度"></a>

### R2 usage

Click **REFRESH** separately in `/icon-pipeline#resources` to request usage. For account usage, set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` with **Account Analytics Read** in `.env.local`. Set `R2_BILLING_DAY` if the cycle starts after day 1 UTC. If analytics are unavailable, `rclone size` estimates bucket storage and consumes Class A requests.

## Icon pipeline

Open `/icon-pipeline` on the dev server. Place the target models in the local assets directory before capturing. Install NumPy and Pillow with `python -m pip install -r requirements.txt` in the Python 3 environment used for cropping. SciPy is optional.

The doctor and pipeline look for Edge, Chrome or Chromium and Python on PATH and in common installation directories. To select a specific executable, set `CAPTURE_BROWSER_BIN` or `PYTHON_BIN` in `.env.local`. Shell settings take priority. The capture CLI also accepts `--edge`. Browser discovery checks the executable without launching a capture.

Astro registers `src/dev/icon-pipeline.astro` and its Vite API only during `astro dev`. Static builds omit the route, gallery link and pipeline scripts.

1. **Capture & Crop** — New models and models missing a published avatar or thumbnail are checked by default and listed first. A question mark replaces a missing avatar. Choose **New or missing** under **All groups** to reset the queue to those models. Check avatars individually or select all filtered results to recapture models without reusing raw screenshots. Manual picks stay in the queue across group, type and search filters. Click a queued model to remove it. Use **只看已选** to review the full batch. Never run concurrent captures against the same cache or delete files after a failed write.
2. **Review** — Check the crop, focus and `coverScale`. Confirm low-confidence crops and rerun failures. Save drafts before leaving.
3. **Generate** — Verify the batch and let publishing finish. Commit the model indexes, `src/data/model-icons.json`, `public/model-icons/` and relevant changes to `scripts/model-icon-overrides.json`.

Run `python -B scripts/test_model_icons.py` for crop and rollback tests, `node scripts/test-model-assets.mjs` for local rclone tests and `node scripts/test-bangumi.mjs` for collection sync tests.
