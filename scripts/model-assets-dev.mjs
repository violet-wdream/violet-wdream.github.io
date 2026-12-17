import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { modelAssetType } from './model-asset-paths.mjs';

const DEFAULT_CDN = 'https://cdn.wdream.site';

async function localFile(root, file) {
  try {
    const real = await fs.promises.realpath(file);
    if (!real.startsWith(root + path.sep)) throw new Error('File outside assets/');
    const stat = await fs.promises.stat(real);
    return stat.isFile() ? { real, size: stat.size } : null;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

function fail(res, code, message) {
  if (res.headersSent) return res.destroy();
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(message);
}

export function modelAssetsDevPlugin() {
  return {
    name: 'model-assets-dev',
    configureServer(server) {
      const env = server.config.env;
      if (!env.DEV) return;
      const mode = env.PUBLIC_ASSET_DEV_MODE || (env.PUBLIC_ASSET_USE_REMOTE_IN_DEV === '1' ? 'remote' : 'auto');
      if (!['local', 'auto', 'remote'].includes(mode)) throw new Error('Invalid PUBLIC_ASSET_DEV_MODE');
      const base = (env.PUBLIC_ASSET_BASE_URL || DEFAULT_CDN).replace(/\/+$/, '');
      const root = path.resolve(server.config.root, 'assets');
      server.config.logger.info(`[assets] Dev mode: ${mode}`);

      server.middlewares.use('/assets', async (req, res, next) => {
        if (!req.url || !['GET', 'HEAD'].includes(req.method)) return next();
        let urlPath;
        try {
          urlPath = decodeURIComponent(req.url.split('?')[0]);
        } catch {
          return fail(res, 400, 'Invalid asset URL');
        }
        if (!/^\/(l2d|spine)\//.test(urlPath)) return next();
        const key = urlPath.slice(1);
        const mime = modelAssetType(key);
        if (!mime) return fail(res, 404, 'Invalid model asset path or type');
        const parts = key.split('/');
        const head = req.method === 'HEAD';
        const headers = { 'Content-Type': mime, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' };
        let source = 'local';
        try {
          if (mode !== 'remote') {
            const file = await localFile(root, path.join(root, ...parts));
            if (file) {
              res.writeHead(200, { ...headers, 'Content-Length': file.size, 'X-Asset-Source': 'local' });
              if (head) return res.end();
              return await pipeline(fs.createReadStream(file.real), res);
            }
            if (mode === 'local') return fail(res, 404, 'Missing local asset: ' + urlPath);
          }

          // Use a fixed origin. Never forward browser cookies, credentials or arbitrary query parameters.
          source = 'cdn';
          const url = base + '/assets/' + parts.map(encodeURIComponent).join('/');
          const controller = new AbortController();
          res.once('close', () => controller.abort());
          const remote = await fetch(url, {
            method: req.method,
            redirect: 'error',
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
          });
          if (!remote.ok || remote.headers.get('content-type')?.includes('text/html')) {
            await remote.body?.cancel();
            const message = `CDN returned ${remote.status} for ${urlPath}`;
            server.config.logger.warn('[assets] ' + message);
            return fail(res, remote.status === 404 ? 404 : 502, message);
          }
          res.writeHead(200, { ...headers, 'X-Asset-Source': 'cdn', 'Content-Security-Policy': "default-src 'none'; sandbox" });
          if (head || !remote.body) return res.end();
          await pipeline(remote.body, res);
        } catch (error) {
          if (res.destroyed) return;
          server.config.logger.warn(`[assets] ${source} ${urlPath}: ${error.message}`);
          fail(res, source === 'cdn' ? 502 : 500, 'Cannot load ' + urlPath);
        }
      });
    },
  };
}
