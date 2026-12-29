// Run after a build when adding posts, then rebuild to use the new dimensions.
// Never contact an image host as part of a normal Astro build.
import fs from 'node:fs';
import path from 'node:path';
import { imageMetadata } from 'astro/assets/utils';
import { fromHtml } from 'hast-util-from-html';
import { visit } from 'unist-util-visit';

const file = 'src/data/post-image-sizes.json';
const sizes = JSON.parse(fs.readFileSync(file, 'utf8'));
const missing = new Set();
let posts = 0;
for (const page of fs.readdirSync('dist', { recursive: true })) {
  const route = page.split(path.sep).join('/');
  if (!/^(?:\d{4}\/\d{2}|archive)\/.+\/index\.html$/.test(route)) continue;
  const tree = fromHtml(fs.readFileSync(path.join('dist', page)));
  visit(tree, 'element', prose => {
    if (!['post-prose', 'study-prose', 'topic-intro'].includes(prose.properties.id)) return;
    posts++;
    visit(prose, { type: 'element', tagName: 'img' }, ({ properties: { src } }) => {
      if (/^https:\/\//i.test(src) && !sizes[src]) missing.add(src);
    });
  });
}
if (!posts) throw new Error('No built posts found. Run npm run build first.');

async function measure(src) {
  const limit = 128 * 1024;
  const response = await fetch(src, {
    headers: { Range: 'bytes=0-' + (limit - 1) },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('HTTP ' + response.status);
  }
  // Some servers ignore Range. Stop reading once we have enough header data.
  const bytes = new Uint8Array(limit);
  let length = 0;
  for await (const chunk of response.body) {
    const part = chunk.subarray(0, limit - length);
    bytes.set(part, length);
    length += part.length;
    if (length === limit) break;
  }
  const { width, height, orientation } = await imageMetadata(bytes.subarray(0, length), src);
  if (!(width > 0 && height > 0)) throw new Error('Unknown size');
  return orientation >= 5 ? [height, width] : [width, height];
}

let added = 0;
const queue = missing.values();
async function worker() {
  for (const src of queue) {
    try {
      sizes[src] = await measure(src);
      added++;
    } catch (error) {
      console.warn(src, error.message);
      process.exitCode = 1;
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
if (added) {
  const rows = Object.keys(sizes).sort().map(url => '  ' + JSON.stringify(url) + ': ' + JSON.stringify(sizes[url]));
  fs.writeFileSync(file, '{\n' + rows.join(',\n') + '\n}\n');
}
console.log('Posts:', posts, 'image sizes added:', added, 'unresolved:', missing.size - added);
