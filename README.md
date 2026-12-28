# Wdream Blog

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

[Project notes](docs/PROJECT_NOTES.md) · [Engineering guidelines](AGENTS.md) · [TODO](TODO.md)
