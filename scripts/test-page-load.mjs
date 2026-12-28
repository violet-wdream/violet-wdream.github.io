// Offline regression tests for the static output. Run after npm run build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { fromHtml } from 'hast-util-from-html';
import ts from 'typescript';
import { visit } from 'unist-util-visit';
import postMedia from './rehype-post-media.mjs';
import liveModels from '../src/data/live2d-models.json' with { type: 'json' };
import spineModels from '../src/data/spine-models.json' with { type: 'json' };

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
    visit(fromHtml(html), 'element', (node, _index, parent) => {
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

test('the archive and search contain exactly the public posts, once each', () => {
  const root = 'src/content/posts';
  const titles = [];
  for (const file of fs.readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.md') || file.split(path.sep)[0] === 'private') continue;
    const { frontmatter } = parseFrontmatter(fs.readFileSync(path.join(root, file), 'utf8'));
    const tags = [frontmatter.tags ?? []].flat();
    if (!tags.some(tag => tag.trim().toLowerCase() === 'private')) titles.push(frontmatter.title);
  }
  const search = JSON.parse(read('search.json'));
  assert.deepEqual(search.map(post => post.title).sort(), titles.sort());
  const urls = [];
  const topics = [];
  const archive = read('archive/index.html');
  visit(fromHtml(archive), 'element', ({ properties: p }) => {
    if (p.className?.includes('item-link')) urls.push(decodeURIComponent(p.href));
    if (p.className?.includes('tag-node')) topics.push(p.dataTag);
  });
  assert.deepEqual(urls, search.map(post => decodeURIComponent(post.url)));
  assert.deepEqual(topics.sort(), [...new Set(search.flatMap(post => post.tags))].sort());
  assert.doesNotMatch(archive, /仅本地|post-network\.[\w-]+\.js/);
  assert.doesNotMatch(read('feed.xml'), /<category>\s*private\s*<\/category>/i);
  assert.doesNotMatch(read('sitemap-0.xml'), /\/tags\/</);
});

test('old tag bookmarks retain the query and encoded tag exactly once', () => {
  const redirect = read('tags/index.html').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  for (const tag of ['', 'C%23', '%E6%96%87%2F%E5%AD%97']) {
    let target;
    runInNewContext(redirect, {
      location: { search: '?ref=test', hash: '#' + tag, replace: url => { target = url; } },
    });
    assert.equal(target, '/archive/?ref=test#tags' + (tag ? '/' + tag : ''));
  }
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
    assert.notEqual(p.id, 'l2d-picker', 'Load the picker with the opt-in module');
    assert.notEqual(p.id, 'gal-start');
    if (tagName === 'script' && p.src) checkModule(new URL(p.src, site));
    if (tagName === 'link' && p.rel?.includes('modulepreload')) checkModule(new URL(p.href, site));
  });
});

test('gallery preloads only the selected model and reuses the selection on a client navigation', () => {
  let boot;
  visit(fromHtml(read('gallery/index.html')), { type: 'element', tagName: 'script' }, node => {
    if (node.properties.id === 'gal-start') boot = node.children[0].value;
  });
  assert.ok(boot, 'missing gallery bootstrap');

  // Execute the generated parser-time script against an in-memory head.
  function visitGallery(query, saved = {}, readyState = 'loading') {
    const dataset = {};
    const links = [];
    const location = new URL('/gallery/' + query, site);
    runInNewContext(boot, {
      URL, URLSearchParams, location,
      localStorage: { getItem: key => saved[key] ?? null },
      document: {
        readyState,
        currentScript: { dataset },
        createElement: () => ({ dataset: {} }),
        head: { append: link => {
          assert.equal(link.crossOrigin, 'anonymous');
          assert.equal(link.rel, 'preload');
          links.push([link.as, decodeURIComponent(new URL(link.href, location).pathname)]);
        } },
      },
    });
    return [dataset.engine, Number(dataset.index), links];
  }

  const live = index => ['live2d', index, [['fetch', [liveModels[index].path].flat()[0]]]];
  const id = liveModels[2].id;
  assert.deepEqual(visitGallery(''), live(0));
  assert.deepEqual(visitGallery('?engine=live2d&model=2#stage', { 'l2d-active-engine': 'spine' }), live(2));
  assert.deepEqual(visitGallery('?model=' + encodeURIComponent(id)), live(2));
  assert.deepEqual(visitGallery('?ref=blog', { 'l2d-model-id': id, 'l2d-model-index': '0' }), live(2));
  assert.deepEqual(visitGallery('?model=unknown', { 'l2d-model-index': '2' }), live(2));
  assert.deepEqual(visitGallery('?model=99999', { 'l2d-model-id': 'missing' }), live(0));
  assert.deepEqual(visitGallery('?model=2', {}, 'complete'), ['live2d', 2, []]);

  for (const [index, model] of spineModels.entries()) {
    const links = [
      ['fetch', model.atlas],
      ['fetch', model.skel || model.json],
      ...(model.atlasPages ?? []).map(page => ['image', path.posix.join(path.posix.dirname(model.atlas), page)]),
    ];
    if (model.background) links.push(['image', model.background]);
    const expected = ['spine', index, links];
    assert.deepEqual(visitGallery('?engine=spine&model=' + index), expected);
    assert.deepEqual(visitGallery('', { 'l2d-active-engine': 'spine', 'l2d-spine-index': String(index) }), expected);
  }
});
