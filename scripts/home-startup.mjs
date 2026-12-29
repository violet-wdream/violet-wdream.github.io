import { readFile, writeFile } from 'node:fs/promises';
import { parse } from 'parse5';

// Astro puts the whole route's inline CSS before <body>. Stream the small
// startup frame first, keeping that CSS ahead of all the content it styles.
export async function prioritizeHomeStartup({ dir }) {
  const file = new URL('index.html', dir);
  const html = await readFile(file, 'utf8');
  const root = parse(html, { sourceCodeLocationInfo: true }).childNodes.find(node => node.tagName === 'html');
  const head = root.childNodes.find(node => node.tagName === 'head');
  const body = root.childNodes.find(node => node.tagName === 'body');
  const byId = id => node => node.attrs?.some(attr => attr.name === 'id' && attr.value === id);
  const critical = head.childNodes.findIndex(byId('home-startup-style'));
  const boot = body.childNodes.find(byId('home-startup-script'));
  if (critical < 0 || !boot) return;

  const styles = head.childNodes.slice(critical + 1).filter(node => node.tagName === 'style');
  if (!styles.length) return;
  const offset = boot.sourceCodeLocation.endOffset;
  let start = 0, before = '', css = '';
  for (const { sourceCodeLocation: { startOffset, endOffset } } of styles) {
    before += html.slice(start, startOffset);
    css += html.slice(startOffset, endOffset);
    start = endOffset;
  }
  await writeFile(file, before + html.slice(start, offset) + css + html.slice(offset));
}
