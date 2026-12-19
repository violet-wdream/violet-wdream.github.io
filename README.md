# Wdream Blog

[wdream.site](https://wdream.site) is an Astro 7 blog with full-text search, Giscus comments, and a Live2D and Spine gallery.

## Quick start

Use Node.js 22.23.4 or later. [Sync with `master`](docs/PROJECT_NOTES.md#branches-and-releases) before making changes. Name branches by purpose, e.g. `feat/anime-search` or `fix/gallery-controls`.

```sh
npm ci
npm run dev
```

Run `npm run check` for type checks, `npm run build` to generate `dist/`, and `npm run preview` to serve it locally.

- Set `BANGUMI_USERNAME` in `.env.local` to sync the [anime archive](docs/PROJECT_NOTES.md#anime-archive) on startup.
- Open `/icon-pipeline` in development to [generate model icons](docs/PROJECT_NOTES.md#icon-pipeline) or [check R2 usage](docs/PROJECT_NOTES.md#r2-usage).

[Project notes](docs/PROJECT_NOTES.md) · [Engineering guidelines](AGENTS.md) · [TODO](TODO.md)
