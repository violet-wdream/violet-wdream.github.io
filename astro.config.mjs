import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { iconPipelineDevPlugin } from './scripts/icon-pipeline-vite-plugin.mjs';
import { modelAssetsDevPlugin } from './scripts/model-assets-dev.mjs';

export default defineConfig({
  site: 'https://wdream.site',
  prefetch: true,
  integrations: [
    sitemap({
      filter: (page) => !page.endsWith('/anime/'),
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
        [rehypeKatex, {
          // Preserve existing display-math line breaks and report other KaTeX warnings.
          strict: (code) => code === 'newLineInDisplayMode' ? 'ignore' : 'warn',
        }],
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
