import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import fs from 'node:fs';
import path from 'node:path';
import { iconPipelineDevPlugin } from './scripts/icon-pipeline-vite-plugin.mjs';

const MIME_TYPES = {
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.moc3': 'application/octet-stream',
  '.moc': 'application/octet-stream',
  '.mtn': 'text/plain; charset=utf-8',
  '.skel': 'application/octet-stream',
  '.atlas': 'text/plain; charset=utf-8',
};

function serveLocalAssetsInDev() {
  const assetsRoot = path.resolve(process.cwd(), 'assets');
  return {
    name: 'serve-local-assets-dev',
    configureServer(server) {
      server.middlewares.use('/assets', (req, res, next) => {
        if (!req.url || !fs.existsSync(assetsRoot)) return next();
        const urlPath = decodeURIComponent(req.url.split('?')[0]);
        const targetPath = path.resolve(assetsRoot, '.' + urlPath);
        if (!targetPath.startsWith(assetsRoot + path.sep) && targetPath !== assetsRoot) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        fs.stat(targetPath, (err, stat) => {
          if (err || !stat.isFile()) return next();
          const ext = path.extname(targetPath).toLowerCase();
          res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
          fs.createReadStream(targetPath).pipe(res);
        });
      });
    },
  };
}

export default defineConfig({
  site: 'https://wdream.site',
  prefetch: true,
  integrations: [
    sitemap({
      filter: (page) => !page.endsWith('/icon-pipeline/'),
    }),
  ],
  markdown: {
    remarkPlugins: [remarkMath],
    rehypePlugins: [
      [rehypeKatex, {
        // Preserve existing display-math line breaks and report other KaTeX warnings.
        strict: (code) => code === 'newLineInDisplayMode' ? 'ignore' : 'warn',
      }],
    ],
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
    plugins: [serveLocalAssetsInDev(), iconPipelineDevPlugin()],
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
