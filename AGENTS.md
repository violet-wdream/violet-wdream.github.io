## Visual & Interaction Rules

- **Geometry**: Zero border-radius and no diffused shadows. Use 0px sharp corners, 45° chamfered cuts (`clip-path: polygon(...)`), and 1px hard borders.
- **Palette**: 90%+ monochrome grayscale. Use only one signal color: `#22BBFF` (light) or `#FFEE00` (dark; `#8C8900` for thin lines/text) for interactions and status.
- **Typography**: Pair Chinese headings with tracked uppercase English subtitles (e.g., `ARCHIVE // 02`). Enable `tabular-nums` for all numbers, dates, and indices.
- **HUD Accents**: Keep subtle—36px grid dot pattern, `SYS.ONLINE`, top-right cursor coordinates, `//` dividers, and low-opacity English watermarks.
- **Micro-interactions**: Never use `translateY` hover lift. Use color inversion, left accent bars, and expanding corner focus brackets.

## Engineering & Verification

- **CDP & Cleanup**: Dev Edge CDP is at `127.0.0.1:9222`. After verification passes, remind to commit to git and remove temporary scripts/screenshots.
- **Verification**: 1) Run `npm run build` for static build and rule audit. 2) Visually inspect browser screenshots in both dark and light modes.
- **Branches & Assets**: `master` is production (`jekyll-backup` tag holds the Jekyll baseline). Do not touch `src/content/posts/`. Root `assets/` (migrated to R2 `cdn.wdream.site`) and `.tmp-model-captures/` are gitignored—never re-track or copy them into `public/` or `dist/`.
- **Copy & CSS Bans**: Keep English subtitles neutral/technical (no RPG terms or redundant stat badges). On `.cut-frame`, use `background-color` only (never `background` shorthand, which overrides chamfered borders).
- **Routing & Scripts**: `<ClientRouter />`, `prefetch: true`, and persistent `Header`/`SearchModal`/`Live2DWidget` are enabled. Guard new scripts against duplicate bindings and clean up observers on `astro:before-swap`.
- **Search & Pipeline**: `search.json.ts` indexes full text via `getSearchText()`. `/icon-pipeline` runs only in local dev via Vite plugin and is excluded from `sitemap` during build.
- **References**: Architecture/ops notes in [docs/PROJECT_NOTES.md](docs/PROJECT_NOTES.md); backlog in [TODO.md](TODO.md).
## Windows Execution

- **Shell & CWD**: Always run commands from the repo root using `C:\Program Files\PowerShell\7\pwsh.exe -NoProfile -NonInteractive`. Never hardcode versioned Codex runtime paths.
- **Permissions & State**: Prefer sandboxed execution; request elevation only when required. After any timeout or disconnect, check process/file/Git state before retrying to avoid duplicate commits, pushes, or services.
- **Dev Server**: Check `http://localhost:4321/__api/icon-pipeline/status` (or actual port from logs) before starting; reuse the running instance. Do not trigger duplicate `predev` hooks or concurrent screenshot writes to the same cache.
- **Screenshots**: Never delete `captures.json`, temp files, or raw screenshots on write failure. Reuse unchanged raw captures when retrying.
- **Typecheck**: Check `package.json` and `node_modules/.bin/tsc.cmd` before invoking `tsc`. Report typecheck status separately from build status.
