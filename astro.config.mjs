import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeKatex from 'rehype-katex';
import postMedia from './scripts/rehype-post-media.mjs';
import { prioritizeHomeStartup } from './scripts/home-startup.mjs';
import { iconPipelineDevPlugin } from './scripts/icon-pipeline-vite-plugin.mjs';
import { modelAssetsDevPlugin } from './scripts/model-assets-dev.mjs';
import legacyPosts from './src/data/post-legacy.json' with { type: 'json' };

const oldPostPaths = new Set(Object.values(legacyPosts).map(post => post.url));

export default defineConfig({
  site: 'https://wdream.site',
  prefetch: true,
  integrations: [
    { name: 'home-startup', hooks: { 'astro:build:done': prioritizeHomeStartup } },
    sitemap({
      filter: (page) => !page.endsWith('/anime/') && !page.endsWith('/tags/')
        && !oldPostPaths.has(decodeURIComponent(new URL(page).pathname))
        && !/\/Live2D-Spine资源解包[12]\/$/.test(decodeURI(page)),
    }),
    {
      name: 'local-icon-pipeline',
      hooks: {
        'astro:config:setup'({ command, config, injectRoute, updateConfig }) {
          if (command !== 'dev') return;
          injectRoute({
            pattern: '/icon-pipeline',
            entrypoint: new URL('./src/dev/icon-pipeline.astro', config.root),
          });
          updateConfig({ vite: { plugins: [iconPipelineDevPlugin()] } });
        },
      },
    },
  ],
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [
        // Normalize embedded HTML images alongside Markdown image nodes.
        rehypeRaw,
        [rehypeKatex, {
          // Preserve existing display-math line breaks and report other KaTeX warnings.
          strict: (code) => code === 'newLineInDisplayMode' ? 'ignore' : 'warn',
        }],
        postMedia,
      ],
    }),
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      langAlias: {
        C: 'c',
        assembly: 'asm',
        nasm: 'asm',
      },
      wrap: true,
    },
  },
  vite: {
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  // The router and its hover prefetcher run together on every page.
                  {
                    name: 'navigation',
                    priority: 10,
                    test: /[\\/]astro[\\/]dist[\\/](?:transitions|prefetch)[\\/]|vite[\\/]preload-helper|[\\/]model-route\.ts$/,
                  },
                  // Only the dynamic Live2D player imports Pixi. Bundle its renderer
                  // dependencies without pulling Cubism's SDK into the first import.
                  { name: 'pixi-core', priority: 5, test: /[\\/]pixi\.js[\\/]lib[\\/](?:assets|math|ticker|scene[\\/]container)[\\/]/ },
                  { name: 'pixi', test: /[\\/]pixi\.js[\\/]lib[\\/](?:rendering|scene)[\\/]/ },
                ],
              },
            },
          },
        },
      },
    },
    build: {
      // Astro can inline small, self-contained route scripts and styles. Keep fonts,
      // KaTeX and the shared module graph independently cacheable.
      assetsInlineLimit(file, content) {
        if (file.endsWith('.css')) return content.length <= 20_480 || file.includes('BaseLayout.');
        if (file.endsWith('.js')) return content.length <= 24_576;
        return undefined;
      },
    },
    // 隔离 dev 与 build 的 Vite 预打包缓存，避免并发运行或执行 build 后触发 dev 端 504 Outdated Optimize Dep
    cacheDir: process.argv.includes('build') ? 'node_modules/.vite-build' : 'node_modules/.vite-dev',
    plugins: [modelAssetsDevPlugin()],
    optimizeDeps: {
      include: ['pixi.js', 'untitled-pixi-live2d-engine'],
    },
    server: {
      watch: {
        ignored: [
          /(?:^|[\\/])\.tmp-model-captures(?:[\\/]|$)/,
          /(?:^|[\\/])assets(?:[\\/]|$)/,
          /(?:^|[\\/])public[\\/]model-icons(?:[\\/]|$)/,
        ],
      },
    },
  },
});
