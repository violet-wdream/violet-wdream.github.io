# Project guidelines

Keep `AGENTS.md` in English.

## Visual and interaction rules

- **Geometry.** Use square corners (`border-radius: 0`), 45-degree chamfers with `clip-path: polygon(...)`, and crisp 1px borders. Avoid diffuse shadows.
- **Palette.** Keep at least 90% of the interface grayscale. Use one accent color for interactions and status indicators. Use `#22BBFF` in light mode and `#FFEE00` in dark mode, with `#8C8900` for thin lines and text in dark mode.
- **Typography.** Pair Chinese headings with widely spaced uppercase English subtitles such as `ARCHIVE // 02`. Use `tabular-nums` for all numbers, dates, and indices.
- **HUD details.** Keep the 36px dot grid, `SYS.ONLINE`, top-right cursor coordinates, `//` dividers, and low-opacity English watermarks subtle.
- **Interaction feedback.** Use color inversion, left accent bars, and expanding corner brackets for focus. Never use `translateY` to lift elements on hover.

## Engineering and verification

- **Browser and cleanup.** Edge exposes the Chrome DevTools Protocol at `127.0.0.1:9222`. After verification passes, remind the user to commit the changes and remove temporary scripts and screenshots.
- **Verification.** Run `npm run build` to generate the static site and check the project rules. Then inspect browser screenshots in both dark and light modes.
- **Branch names.** Use `<type>/<short-description>` with a purpose-specific prefix such as `feat/`, `fix/`, `docs/`, or `ci/`. Omit tool names from the prefix.
- **Sync and merge.** Before starting work, fetch from `origin` and confirm that the current branch contains the latest `origin/master`. Sync first if it is behind. Use `git merge --no-ff` to merge into the production branch, `master`. Keep `feat/*` branches after merging. See [Branches and releases](docs/PROJECT_NOTES.md#branches-and-releases).
- **Content and assets.** The `jekyll-backup` tag preserves the Jekyll baseline. Leave `src/content/posts/` untouched. Model assets are hosted on R2 at `cdn.wdream.site`. Keep the root `assets/` and `.tmp-model-captures/` directories in `.gitignore`. Never track them or copy them into `public/` or `dist/`.
- **Copy and CSS.** Keep English subtitles neutral and technical. Avoid RPG terms and redundant stat badges. On `.cut-frame`, use only `background-color`. The `background` shorthand overwrites chamfered borders.
- **Routing and scripts.** The site uses `<ClientRouter />` and `prefetch: true`. `Header`, `SearchModal`, and `Live2DWidget` persist across navigations. Prevent duplicate event bindings and disconnect observers on `astro:before-swap`.
- **Search and icon pipeline.** `search.json.ts` indexes full text with `getSearchText()`. Register `/icon-pipeline` and its Vite API only during local development. Exclude the page, links, setup prompts, and scripts from production builds and the route from the sitemap.
- **References.** See [Project notes](docs/PROJECT_NOTES.md) for architecture, known pitfalls, and deployment procedures. See [TODO](TODO.md) for the backlog.

## Windows execution

- **Shell and working directory.** Run commands from the repository root using `C:\Program Files\PowerShell\7\pwsh.exe -NoProfile -NonInteractive`. Never hardcode versioned Codex runtime paths.
- **Permissions and retries.** Prefer sandboxed execution. Request elevation only when necessary. After a timeout or disconnect, check running processes, files, and Git state before retrying to avoid duplicate commits, pushes, or services.
- **Development server.** Before starting a server, check `http://localhost:4321/__api/icon-pipeline/status` or use the actual port from the logs. Reuse the running instance. Avoid duplicate `predev` hooks and concurrent screenshot writes to the same cache.
- **Screenshots.** If a write fails, preserve `captures.json`, temporary files, and raw screenshots. Reuse unchanged raw captures on retry.
- **Type checks.** Check `package.json` and `node_modules/.bin/tsc.cmd` before invoking `tsc`. Report type-check results separately from build results.
