import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';

const prefixes = [
  'https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/',
  'https://cdn.jsdelivr.net/gh/violet-wdream/Drawio@main/WEBP/',
  'https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/',
  'https://raw.githubusercontent.com/violet-wdream/Drawio/refs/heads/main/WEBP/',
];

function* imageNodes(node) {
  if (node.tagName === 'img') yield node;
  for (const child of node.childNodes ?? []) yield* imageNodes(child);
}

// Read only rendered pages. Use attribute offsets to preserve inline scripts, code samples and layout.
export function scanDrawio(dist, rewrite = false) {
  const names = new Set();
  const pages = new Map();
  for (const file of fs.readdirSync(dist, { recursive: true })) {
    if (!file.endsWith('.html')) continue;
    const page = path.join(dist, file);
    const html = fs.readFileSync(page, 'utf8');
    if (!html.includes('violet-wdream/Drawio')) continue;
    const edits = [];
    for (const node of imageNodes(parse(html, { sourceCodeLocationInfo: rewrite }))) {
      const src = node.attrs.find(attr => attr.name === 'src')?.value;
      const prefix = prefixes.find(p => src?.startsWith(p));
      if (!prefix) continue;
      const rest = src.slice(prefix.length);
      const [fileName] = rest.split(/[?#]/, 1);
      if (!fileName.endsWith('.webp')) continue;
      const name = decodeURIComponent(fileName);
      // Names are also Git sparse-checkout patterns and multiline Actions output.
      if (!/^[\p{L}\p{N}_-][\p{L}\p{N}\p{M}_. ()-]*\.webp$/u.test(name)) {
        throw new Error('Unexpected Drawio image path in ' + page + ': ' + src);
      }
      names.add(name);
      if (!rewrite) continue;
      const { startOffset, endOffset } = node.sourceCodeLocation.attrs.src;
      const tail = rest.slice(fileName.length).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
      const value = 'src="/images/drawio/' + encodeURIComponent(name) + tail + '"';
      edits.push({ startOffset, endOffset, value });
    }
    if (!edits.length) continue;
    let result = html;
    for (const { startOffset, endOffset, value } of edits.sort((a, b) => b.startOffset - a.startOffset)) {
      result = result.slice(0, startOffset) + value + result.slice(endOffset);
    }
    pages.set(page, result);
  }
  return { names: [...names].sort(), pages };
}

export function checkoutOutputs(names) {
  if (!names.length) return '';
  const paths = names.map(name => '/WEBP/' + name).join('\n');
  const digest = createHash('sha256').update(paths).digest('hex');
  return 'digest=' + digest + '\npaths<<END_PATHS\n' + paths + '\nEND_PATHS\n';
}

export async function bundleDrawio(dist, source) {
  const { names, pages } = scanDrawio(dist, true);
  if (!names.length) return;
  const { imageMetadata } = await import('astro/assets/utils');
  const root = fs.realpathSync(source);
  const out = path.join(dist, 'images/drawio');
  fs.mkdirSync(out, { recursive: true });
  let bytes = 0;
  for (const name of names) {
    const file = path.join(root, 'WEBP', name);
    if (fs.realpathSync(file) !== file || !fs.lstatSync(file).isFile()) {
      throw new Error('Expected a regular file: ' + file);
    }
    const data = fs.readFileSync(file);
    const info = await imageMetadata(data, name);
    if (info.format !== 'webp' || !info.width || !info.height || data.readUInt32LE(4) + 8 !== data.length) {
      throw new Error('Invalid WebP: ' + name);
    }
    fs.writeFileSync(path.join(out, name), data);
    bytes += data.length;
  }
  // Commit HTML edits only after every referenced file passed validation, including cache hits.
  for (const [page, html] of pages) fs.writeFileSync(page, html);
  console.log('Bundled', names.length, 'Drawio images in', pages.size, 'pages,', bytes, 'bytes.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = process.argv[2];
  if (source === '--list') {
    const { names } = scanDrawio('dist');
    if (process.env.GITHUB_OUTPUT) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT, checkoutOutputs(names));
      console.log('Drawio images referenced by public pages:', names.length);
    } else {
      for (const name of names) console.log('/WEBP/' + name);
    }
  } else if (source) {
    await bundleDrawio('dist', source);
  } else {
    throw new Error('Pass --list or the path to a Drawio checkout.');
  }
}
