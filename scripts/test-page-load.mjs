// Offline regression tests for the static output. Run after npm run build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fromHtml } from 'hast-util-from-html';
import ts from 'typescript';
import { visit } from 'unist-util-visit';
import postMedia from './rehype-post-media.mjs';

const dist = path.resolve('dist');
const site = 'https://wdream.site';
const read = file => fs.readFileSync(path.join(dist, file), 'utf8');

test('Markdown preserves fragments, downloads, manual sizes and low-priority images', () => {
  const tree = fromHtml([
    '<a href="/tags?via=blog#C%23"></a><a href="/archive/"></a>',
    '<a href="#intro"></a><a href="/feed.xml"></a><a href="https://example.com/gallery"></a>',
    '<img src="lead.png" width="150" height="80" style="zoom: 75%">',
    '<img src="next.png"><img src="other.png" loading="lazy">',
  ].join(''), { fragment: true });
  postMedia()(tree);
  const [a, b, c, d, e, lead, next, other] = tree.children.map(n => n.properties);
  assert.deepEqual([a.href, b.href, c.href, d.href, e.href], [
    '/tags/?via=blog#C%23', '/archive/', '#intro', '/feed.xml', 'https://example.com/gallery',
  ]);
  assert.deepEqual([lead.width, lead.height, lead.style], [150, 80, 'zoom: 75%']);
  assert.equal(lead.fetchPriority, 'high');
  assert.deepEqual([next.loading, other.loading], ['lazy', 'lazy']);
});

test('built routes, search records and post images', () => {
  const search = JSON.parse(read('search.json'));
  const posts = new Set();
  let images = 0;
  for (const file of fs.readdirSync(dist, { recursive: true })) {
    if (!file.endsWith('.html')) continue;
    const html = read(file);
    const base = new URL(file.split(path.sep).join('/'), site);
    assert.doesNotMatch(html, /fonts\.googleapis\.com|\/icon-pipeline\b/, file);
    visit(fromHtml(html), 'element', (node, index, parent) => {
      const { href, id } = node.properties;
      if (node.properties.className?.includes('code-block-wrapper')) {
        assert.equal(node.children.filter(child => child.tagName === 'pre').length, 1, file);
      }
      if (node.tagName === 'pre' && node.properties.className?.includes('astro-code')) {
        assert.ok(parent.properties.className?.includes('code-block-wrapper'), file);
      }
      if (node.tagName === 'a' && href) {
        const url = new URL(href, base);
        if (url.origin === site && !url.pathname.endsWith('/')) {
          const target = decodeURIComponent(url.pathname);
          assert.ok(!fs.existsSync(path.join(dist, target, 'index.html')), file + ' redirects to ' + href + '/');
        }
      }
      if (id !== 'post-prose') return;
      posts.add(decodeURIComponent(base.pathname).replace(/index\.html$/, ''));
      let high = 0;
      visit(node, { type: 'element', tagName: 'img' }, ({ properties: p }) => {
        images++;
        assert.ok(p.width > 0 && p.height > 0, 'Run npm run images:sync and rebuild: ' + p.src);
        assert.equal(p.decoding, 'async', p.src);
        assert.ok(['lazy', 'eager'].includes(p.loading), p.src);
        if (p.fetchPriority === 'high') {
          assert.equal(p.loading, 'eager', p.src);
          high++;
        }
      });
      assert.ok(high <= 1, file);
    });
  }
  assert.ok(posts.size && images);
  assert.deepEqual(new Set(search.map(item => decodeURIComponent(item.url))), posts);
  assert.ok(search.every(item => item.content && item.url.endsWith('/')));
  assert.equal(fs.existsSync(path.join(dist, 'assets')), false);
  assert.doesNotMatch(read('sitemap-0.xml'), /\/icon-pipeline\b/);
});

test('no static model dependency on the homepage, including shared chunks', () => {
  const checked = new Set();
  function checkModule(url) {
    if (checked.has(url.href)) return;
    checked.add(url.href);
    assert.doesNotMatch(url.pathname, /\/(?:vendor\/|_astro\/(?:pixi|live2d-player|spine-player|spine-models|live2d-widget)\.)/);
    const code = read(url.pathname);
    assert.doesNotMatch(code, /\/assets\/(?:l2d|spine)\/|\/icon-pipeline\b/);
    const parsed = ts.createSourceFile(url.pathname, code, ts.ScriptTarget.Latest);
    for (const statement of parsed.statements) {
      if ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && statement.moduleSpecifier) {
        checkModule(new URL(statement.moduleSpecifier.text, url));
      }
    }
  }
  visit(fromHtml(read('index.html')), 'element', ({ tagName, properties: p }) => {
    if (tagName === 'script' && p.src) checkModule(new URL(p.src, site));
    if (tagName === 'link' && p.rel?.includes('modulepreload')) checkModule(new URL(p.href, site));
  });
});
