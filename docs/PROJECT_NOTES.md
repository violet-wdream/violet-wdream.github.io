# Wdream Blog

[wdream.site](https://wdream.site) runs on Astro 7 and GitHub Pages. See [AGENTS.md](../AGENTS.md) for design and engineering rules and [TODO.md](../TODO.md) for open work.

## Branches and releases

- **Sync with `master` before working on any branch.** Run `git fetch origin`, then `git merge-base --is-ancestor origin/master HEAD`. If the branch is behind, sync it and repeat the check until it exits with code 0.
- `master` is the production branch. Never rebase it or force-push to it.
- Name branches `<type>/<short-description>`, e.g. `feat/anime-search`, `fix/gallery-controls`, `docs/project-guidelines` or `ci/upgrade-actions`. Omit tool prefixes.
- Merge into `master` with `git merge --no-ff`. **Keep `feat/*` branches after merging.**
- Leave published tags unchanged. `jekyll-backup` (`a97d758`) preserves the Jekyll site. `v2.0.0` (`bc0d960`) marks the Astro 5 and R2 launch.

## Development and deployment

Use Node.js 26 LTS for parity with Pages. The project requires Node.js ≥ 22.23.4 with `--use-env-proxy` support and npm ≥ 9.6.5. See [.env.example](../.env.example) for local settings. Restart the dev server after changing `.env.local`.

| Command | Purpose |
| --- | --- |
| `npm run setup` | Install missing dependencies, create a missing `.env.local`, check the environment and enable the private post check. |
| `npm run hooks:install` | Enable the pre-commit guard in an existing checkout. Preserve custom hook configurations. |
| `npm run test:hooks` | Verify header-only reads and test real commits in a temporary repository. |
| `npm run doctor` | Check the local environment without starting Astro, syncing data, writing settings or contacting external services. |
| `npm run dev` | Check the environment first, then refresh model indexes, the asset manifest and optional Bangumi data before starting Astro. Reuse a running server. |
| `npm run test:doctor` | Test startup diagnostics, setup and icon tool discovery. |
| `npm run check` | Run Astro and TypeScript diagnostics. |
| `npm run build` | Generate `dist/` without requiring local models. |
| `npm run preview` | Review the build in both themes and at mobile widths. |

Fix any `[必需]` items before starting Astro. The checks cover the runtime, lockfile, installed packages, Astro command and development asset mode. Missing optional tools and settings appear under `[可选]` and do not stop startup. A local check cannot verify network access or cloud permissions. Use `npm run acg:sync` or `npm run assets:status` to test a configured service.

If you need a clean install, back up `node_modules/.cache/assets-sync-state.json` if present. Run `npm ci` and restore the file to preserve the R2 sync baseline.

The [Pages workflow](../.github/workflows/deploy.yml) deploys on pushes to `master` or manual runs. Set the repository variable `PUBLIC_ASSET_BASE_URL=https://cdn.wdream.site` without an `/assets` suffix. For local static previews, set it in `.env.local` before building.

## Site architecture

- `astro.config.mjs` configures prefetching, KaTeX, Shiki and the sitemap. `src/config.ts` defines navigation, asset URLs and Giscus settings.
- `BaseLayout.astro` uses `<ClientRouter />`. The header, search modal and model widget persist across routes. Guard against duplicate handlers on `astro:page-load` and disconnect observers on `astro:before-swap`.
- `/archive/` and `/archive/#tags` share one chronological list. Tag buttons filter it in place and load the optional SVG only when the index opens. Old `/tags/#Unity` bookmarks redirect to `/archive/#tags/Unity`.
- Use `getSortedPosts()` for routes, adjacent articles, search and RSS. `src/pages/search.json.ts` uses `getSearchText()` to index full posts, including code and tables.
- Use `background-color` on `.cut-frame` to preserve the diagonal border.
- `/gallery` shares Live2D and Spine models with the widget. Keep IDs stable and unique per engine. Change `name` or `group` for display updates. Append models to preserve legacy capture and calibration numbers.
- In PixiJS v8, calling `src.update()` when changing texture quality can flip Live2D textures. Use `src.style.update()` and call `src.updateMipmaps?.()` only when enabling mipmaps.

## Local posts

Put Markdown files under `src/content/posts/private/` to keep them out of Git and production builds. Astro dev shows these files with their usual tags and a local marker. Local posts have comments disabled. Keep backups separately because a fresh clone or worktree will not contain these files. An optional `image-sizes.json` in that directory uses the same format as the public dimensions manifest.

For a post in a regular folder, add `private` to its frontmatter tags, for example `tags: [Unity, private]`. The marker is case-insensitive and omitted from visible tags. It prevents publication. Git ignores files by path only, so a tagged post outside the ignored folder can still be staged.

`npm run setup` or `npm run hooks:install` enables `.githooks/pre-commit`. With existing custom hooks, call `node scripts/check-private-posts.mjs` from your pre-commit hook and propagate its exit code. The check uses the staged version of changed Markdown files and stops at the closing frontmatter fence. It blocks the commit for a private tag, an unreadable or unclosed header, a header over 64 KiB, or any file force-added under the private directory. It skips deletions and leaves the index and working files intact. No build is needed.

If blocked, unstage the file and move local-only material into the ignored folder. For a previously tracked post, stage removal of its old path too. Local hooks can be bypassed. Past commits and externally hosted images remain accessible.

<a name="番剧档案"></a>
<a name="anime-archive"></a>

## ACG archive

Set `BANGUMI_USERNAME` to the username or ID after `/user/` in the Bangumi profile URL. Use `.env.local` for development and a repository variable for Pages. No token is required. The site displays public collection data, including ratings and comments.

Development startup and Pages deployments refresh public collections. Run `npm run acg:sync` for a manual refresh. The old `npm run anime:sync` command remains available. The build reads the ignored `src/data/acg.json` snapshot for the configured account. Until the first full sync, the animation page can use a matching legacy `src/data/anime.json` snapshot. Missing data displays an empty state.

The default `/acg/` page shows animation. Games, music, books and live action have separate pages under `/acg/game/`, `/acg/music/`, `/acg/book/` and `/acg/real/`. The old `/anime` route redirects to `/acg/`. Both redirects and category changes preserve the timeline (`#timeline`) or poster grid (`#collection`) view.

## Model assets

Keep `assets/` and `.tmp-model-captures/` out of Git, `public/` and `dist/`. With `PUBLIC_ASSET_DEV_MODE=auto`, Vite serves local files first and falls back to the CDN. Check `X-Asset-Source` or select `local` or `remote` explicitly.

For downloads, configure a read-only [rclone remote](https://developers.cloudflare.com/r2/examples/rclone/) and set `ASSETS_R2_REMOTE=r2:your-bucket/assets` in `.env.local`. Keep credentials in rclone. Never expose secrets through `PUBLIC_*`.

```sh
npm run assets:status
npm run assets:pull -- --id 88type_5308 --dry-run
npm run assets:pull -- --id 88type_5308
npm run assets:sync
npm run assets:manifest
```

- `status` and `pull` accept `--id`, `--group` and `--engine`. Use `--refresh` to scan R2 directly when its manifest is stale.
- `pull` downloads new files and skips conflicts. Use `--update` for remote-only changes and `--restore` for local deletions. Keep `node_modules/.cache/assets-sync-state.json` to preserve the last sync baseline.
- `assets:sync` compacts local model JSON in place and rebuilds indexes. `assets:manifest` rebuilds the local manifest. The project never writes to R2.

<a name="r2-免费额度"></a>

### R2 usage

The local `/icon-pipeline#resources` panel compares manifest entries only. For account usage, set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` with **Account Analytics Read** in `.env.local`. Set `R2_BILLING_DAY` if the cycle starts after day 1 UTC. If analytics are unavailable, `rclone size` estimates bucket storage and consumes Class A requests.

## Icon pipeline

Open `/icon-pipeline` on the dev server. Download the target models before capturing. Install NumPy and Pillow with `python -m pip install -r requirements.txt` in the Python 3 environment used for cropping. SciPy is optional.

The doctor and pipeline look for Edge, Chrome or Chromium and Python on PATH and in common installation directories. To select a specific executable, set `CAPTURE_BROWSER_BIN` or `PYTHON_BIN` in `.env.local`. Shell settings take priority. The capture CLI also accepts `--edge`. Browser discovery checks the executable without launching a capture.

Astro registers `src/dev/icon-pipeline.astro` and its Vite API only during `astro dev`. Static builds omit the route, gallery link and pipeline scripts.

1. **Capture & Crop** — Check the batch scope. Reuse unchanged raw captures. Never run concurrent captures against the same cache or delete files after a failed write.
2. **Review** — Check the crop, focus and `coverScale`. Confirm low-confidence crops and rerun failures. Save drafts before leaving.
3. **Generate** — Verify the batch and let publishing finish. Commit the model indexes, `src/data/model-icons.json`, `public/model-icons/` and relevant changes to `scripts/model-icon-overrides.json`.

Run `python -B scripts/test_model_icons.py` for crop and rollback tests, `node scripts/test-model-assets.mjs` for local rclone tests and `node scripts/test-bangumi.mjs` for collection sync tests.
