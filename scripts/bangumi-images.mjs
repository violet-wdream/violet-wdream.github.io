import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { coverFile, coverUrl, imageCache } from '../src/utils/bangumi-images.ts';

const maxBytes = 12 * 1024 * 1024;

async function download(url, request) {
  const response = await request(new URL(url), {
    headers: { 'User-Agent': 'Wdream-ACG/1.0 (https://wdream.site)', Accept: 'image/*' },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('HTTP ' + response.status);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('图片过大');
    chunks.push(chunk);
  }
  const image = sharp(Buffer.concat(chunks), { limitInputPixels: 32_000_000 });
  const { format } = await image.metadata();
  if (!['jpeg', 'png', 'webp', 'gif', 'heif'].includes(format)) throw new Error('不支持的图片格式');
  return image.autoOrient().resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
}

async function isCached(file) {
  let bytes;
  try {
    bytes = await fs.readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
  if (bytes.length >= 12 && bytes.readUInt32LE(4) + 8 === bytes.length) {
    const info = await sharp(bytes).metadata().catch(() => null);
    if (info?.format === 'webp' && info.width && info.height) return true;
  }
  // A damaged file must not be served if the replacement download fails.
  await fs.rm(file, { force: true });
  return false;
}

export async function syncImages(root, items, request) {
  const dir = path.join(root, imageCache);
  const sources = new Set(items.flatMap(item => [coverUrl(item.cover), coverUrl(item.large)]).filter(Boolean));
  if (!sources.size) return false;
  await fs.mkdir(dir, { recursive: true });
  let added = 0, missing = 0;
  const queue = sources.values();
  async function worker() {
    for (const url of queue) {
      const file = path.join(dir, coverFile(url));
      if (await isCached(file)) continue;
      let webp;
      try {
        webp = await download(url, request);
      } catch (error) {
        console.warn('[acg] 封面下载或转码失败', url, error.message);
        missing++;
        continue;
      }
      const temp = file + '.' + process.pid + '.tmp';
      try {
        await fs.writeFile(temp, webp);
        await fs.rename(temp, file);
        added++;
      } finally {
        await fs.rm(temp, { force: true });
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log(`[acg] WebP 封面 ${sources.size} 张，复用 ${sources.size - added - missing}，新增 ${added}，缺失 ${missing}`);
  return added > 0;
}
