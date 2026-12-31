// Offline regression tests for the static output. Run after npm run build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';
import { createMarkdownProcessor, parseFrontmatter } from '@astrojs/markdown-remark';
import { fromHtml } from 'hast-util-from-html';
import rehypeRaw from 'rehype-raw';
import ts from 'typescript';
import { visit } from 'unist-util-visit';
import { SITE } from '../src/config.ts';
import { categories as tools } from '../src/data/tools.ts';
import { mix } from '../src/scripts/home/canvas.js';
import { ripple, rippleDuration } from '../src/scripts/home/field.js';
import { segments, stride } from '../src/scripts/home/heat.js';
import { waveProgress } from '../src/scripts/home/startup.js';
import { categories as media, categoryPath } from '../src/utils/acg.ts';
import postMedia from './rehype-post-media.mjs';
import { topicEntries, studyEntries, volumeFiles as originals } from './study-source.mjs';
import { studyMarker } from '../src/utils/study-markers.mjs';
import migrated from '../src/data/post-legacy.json' with { type: 'json' };
import liveModels from '../src/data/live2d-models.json' with { type: 'json' };
import spineModels from '../src/data/spine-models.json' with { type: 'json' };

const dist = path.resolve('dist');
const site = 'https://wdream.site';
const movedPaths = new Set(Object.keys(migrated).map(id => '/archive/' + id + '/'));
const read = file => fs.readFileSync(path.join(dist, file), 'utf8');
const library = '/archive/live2d-spine/';
const volumes = originals.map(file => fs.readFileSync(path.join('src/content/posts', file), 'utf8'));
const topicList = topicEntries('src/content/topics');
const cases = studyEntries('src/content/topics/live2d-spine').map(({ id, data }) => ({ id, ...data }));

function publicEntries(root) {
  const entries = [];
  for (const file of fs.readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.md') || file.split(path.sep)[0] === 'private') continue;
    const { frontmatter } = parseFrontmatter(fs.readFileSync(path.join(root, file), 'utf8'));
    const tags = [frontmatter.tags ?? []].flat();
    if (!tags.some(tag => tag.trim().toLowerCase() === 'private')) entries.push({ file, ...frontmatter });
  }
  return entries;
}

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

test('sensitive images stay inert and keep their descriptions, links and dimensions', async () => {
  const processor = await createMarkdownProcessor({
    syntaxHighlight: false, rehypePlugins: [rehypeRaw, postMedia],
  });
  const { code } = await processor.render([
    '![<NSFW> 第一张](/one.webp "原始标题")',
    '[![第二张 <nsfw>](/two.webp)](/archive)',
    '![第三张](/three.webp "NSFW")',
    '<picture><source srcset="/wide.webp"><img src="/small.webp" alt="<NSFW> 第四张" width="120" height="60" loading="eager" fetchpriority="high"></picture>',
    '![NSFW 是普通文字](/visible.webp "NSFW guide")',
    '`![<NSFW> 示例](/code.webp)`',
  ].join('\n\n'));
  const tree = fromHtml(code, { fragment: true });
  const all = [], covers = [];
  visit(tree, 'element', node => {
    if (node.tagName === 'sensitive-image') covers.push(node);
    if (node.tagName === 'img') all.push(node.properties);
  });
  assert.equal(covers.length, 4);
  for (const cover of covers) {
    const [button, media] = cover.children;
    assert.ok('inert' in media.properties);
    assert.match(media.properties.style, /blur\(/);
    assert.equal(button.tagName, 'button');
    assert.equal(button.properties.ariaExpanded, 'false');
    assert.equal(button.children[0].properties.role, 'img');
    assert.equal(button.children[0].properties.ariaLabel, '敏感内容');
  }
  assert.equal(all[4].src, '/visible.webp');
  assert.equal(all[4].title, 'NSFW guide');
  assert.deepEqual(all.map(p => p.alt), ['第一张', '第二张', '第三张', '第四张', 'NSFW 是普通文字']);
  assert.equal(all[0].fetchPriority, 'high');
  assert.equal(all[1].loading, 'lazy');
  assert.equal(all[0].title, '原始标题');
  assert.equal(all[2].title, undefined);
  assert.deepEqual([all[3].width, all[3].height], [120, 60]);
  assert.equal(covers[1].children[1].children[0].properties.href, '/archive/');
  assert.equal(covers[3].children[1].children[0].tagName, 'picture');
});

test('built routes, search records and post images', () => {
  const search = JSON.parse(read('search.json'));
  const posts = new Set();
  let images = 0;
  for (const file of fs.readdirSync(dist, { recursive: true })) {
    if (!file.endsWith('.html')) continue;
    const html = read(file);
    const base = new URL(file.split(path.sep).join('/'), site);
    const pathname = decodeURIComponent(base.pathname).replace(/index\.html$/, '');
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
        if (base.pathname.startsWith(library) && url.origin === site && url.pathname.endsWith('/')) {
          assert.ok(fs.existsSync(path.join(dist, decodeURIComponent(url.pathname), 'index.html')), file + ' links to ' + href);
        }
        if (url.origin === site && !url.pathname.endsWith('/')) {
          const target = decodeURIComponent(url.pathname);
          assert.ok(!fs.existsSync(path.join(dist, target, 'index.html')), file + ' redirects to ' + href + '/');
        }
      }
      if (id === 'post-prose' || node.tagName === 'study-index' || id === 'topic-intro' ||
          (id === 'study-prose' && movedPaths.has(pathname))) {
        posts.add(pathname);
      }
      if (!['post-prose', 'study-prose', 'topic-intro'].includes(id)) return;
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
  const titles = publicEntries('src/content/posts')
    .filter(post => !originals.includes(post.file))
    .map(post => post.title).concat(topicList.map(topic => topic.data.title));
  const search = JSON.parse(read('search.json')).filter(entry => !entry.topic);
  assert.deepEqual(search.map(post => post.title).sort(), titles.sort());
  const expected = new Map(search.filter(post => !post.url.startsWith('/archive/')).map(post => [post.url, post.tags]));
  const labels = new Map();
  for (const { id, base, data } of topicList) {
    const root = '/archive/' + id + '/';
    const entries = studyEntries(base);
    if (root === library || !data.index || !entries.length) {
      expected.set(root, data.tags);
      labels.set(root, { title: data.title, url: root });
      continue;
    }
    for (const entry of entries) {
      const url = root + entry.id + '/';
      const tags = entry.data.attributes.find(group => group.name === '标签')?.values;
      expected.set(url, migrated[id + '/' + entry.id]?.tags ?? tags ?? data.tags);
      labels.set(url, { title: data.title, url: root });
    }
  }
  const urls = [];
  const dates = [];
  const topics = [];
  const archive = read('archive/index.html');
  visit(fromHtml(archive), 'element', node => {
    const p = node.properties;
    if (p.className?.includes('tag-node')) topics.push(p.dataTag);
    if (!p.className?.includes('year-item')) return;
    const tags = [];
    let url, label;
    visit(node, 'element', child => {
      const attrs = child.properties;
      if (child.tagName === 'time') dates.push(attrs.dateTime);
      if (attrs.className?.includes('item-link')) url = decodeURIComponent(attrs.href);
      if (attrs.className?.includes('study-label')) {
        label = { title: child.children[0].value, url: attrs.href ? decodeURIComponent(attrs.href) : url };
      }
      if (attrs.dataTag) tags.push(attrs.dataTag);
    });
    assert.deepEqual(label, labels.get(url), url);
    assert.deepEqual(tags, expected.get(url), url);
    urls.push(url);
  });
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.deepEqual(urls.sort(), [...expected.keys()].sort());
  assert.deepEqual(topics.sort(), [...new Set([...expected.values()].flat())].sort());
  assert.doesNotMatch(archive, /仅本地|post-network\.[\w-]+\.js/);
  assert.doesNotMatch(read('feed.xml'), /<category>\s*private\s*<\/category>/i);
  assert.doesNotMatch(read('sitemap-0.xml'), /\/tags\/</);
});

test('archive index exposes tag filters and each public topic exactly once', () => {
  const tree = fromHtml(read('archive/index.html'));
  const views = [];
  const modes = [];
  const cards = [];
  const fields = node => node.type === 'text' ? node.value : node.children.map(fields).join('');
  visit(tree, 'element', node => {
    const p = node.properties;
    if (p.dataViewTab) views.push(p.dataViewTab);
    if (p.dataIndexTab) modes.push([p.dataIndexTab, p.ariaControls, fields(node).trim()]);
    if (!p.className?.includes('topic-card')) return;
    assert.equal(node.tagName, 'a');
    const heading = node.children.find(child => child.tagName === 'h2');
    const size = node.children.find(child => child.properties?.className?.includes('topic-size'));
    cards.push([decodeURIComponent(p.href), fields(heading).trim(), fields(size).trim()]);
  });
  assert.deepEqual(views, ['timeline', 'index']);
  assert.deepEqual(modes, [['tags', ['tag-index'], '标签索引'], ['topics', ['topic-index'], '主题索引']]);
  const expected = topicList.map(({ id, base, data }) => {
    const url = '/archive/' + id + '/';
    const count = studyEntries(base, false, false).length;
    return [url, data.title, count + (url === library ? ' 款游戏' : ' 篇文章')];
  });
  assert.deepEqual(cards.sort(), expected.sort());
});

test('model library publishes one index, one page per public case and a separate name lookup', () => {
  const lookup = JSON.parse(read('studies.json')).filter(item => item.url.startsWith(library));
  const sitemap = decodeURI(read('sitemap-0.xml'));
  assert.equal(new Set(cases.map(item => item.order)).size, cases.length);
  assert.deepEqual(lookup.map(item => item.title), cases.map(item => item.title));
  const urls = [];
  assert.ok(!fs.existsSync(path.join(dist, library, 'guide', 'index.html')));
  const tabs = [];
  const markers = [];
  const rowMarkers = [];
  const index = fromHtml(read(library + 'index.html'));
  visit(index, { type: 'element', tagName: 'select' }, select => {
    if (select.properties.name !== 'status') return;
    visit(select, { type: 'element', tagName: 'option' }, option => markers.push(option.children[0].value));
  });
  assert.deepEqual(markers, ['全部标记', 'TODO', '停更', '关服', '未标注']);
  visit(index, 'element', ({ tagName, properties: p }) => {
    if (tagName === 'a' && p.className?.includes('game-row')) urls.push(p.href);
    if (tagName === 'li' && p.dataStatus) rowMarkers.push(p.dataStatus);
    assert.notEqual(tagName, 'study-gallery');
  });
  assert.deepEqual(rowMarkers, cases.map(item => item.status));
  assert.deepEqual(['未完待续', '懒得更', '停更了', '已停服', '可更新', ''].map(studyMarker),
    ['TODO', '停更', '停更', '关服', '未标注', '未标注']);
  visit(index, { type: 'element', tagName: 'nav' }, nav => {
    if (!nav.properties.className?.includes('library-tabs')) return;
    visit(nav, { type: 'element', tagName: 'a' }, node => tabs.push(node.properties.href));
  });
  assert.deepEqual(tabs, [library, library + 'updates/']);
  assert.deepEqual(urls, lookup.map(item => item.url));
  assert.equal(new Set(urls).size, cases.length);
  assert.ok(sitemap.includes(library + '</loc>'));
  for (const [i, item] of lookup.entries()) {
    assert.deepEqual(Object.keys(item).sort(), ['names', 'tags', 'title', 'url']);
    assert.equal(item.names, (cases[i].aliases ?? []).join(' · '));
    const { models, engine, attributes, status, id } = cases[i];
    assert.equal(item.url, library + id + '/');
    assert.deepEqual(item.tags, [...models, engine, ...attributes.flatMap(group => group.values), status].filter(Boolean));
    assert.ok(item.url.startsWith(library) && sitemap.includes(item.url + '</loc>'), item.url);
    const html = read(item.url + 'index.html');
    assert.ok(html.includes('data-status="' + rowMarkers[i] + '"'), item.url);
    assert.ok(html.includes('id="study-prose"') && !html.includes('id="post-prose"'), item.url);
    assert.ok(!html.includes('class="case-lead"') && !html.includes('class="case-comparison"'), item.url);
  }
  const topics = JSON.parse(read('search.json')).filter(item => item.url.startsWith(library));
  assert.equal(topics.length, 1);
  assert.equal(topics[0].url, library);
  assert.ok(topics[0].content.length < 300);
});

test('each topic has independent archive, article, search and history routes', () => {
  const archive = JSON.parse(read('search.json'));
  const lookup = JSON.parse(read('studies.json')).concat(archive.filter(entry => entry.topic));
  const expected = new Set();
  for (const { id, base, data } of topicList) {
    const root = '/archive/' + id + '/';
    assert.equal(archive.filter(entry => entry.url === root).length, 1);
    const index = read(root + 'index.html');
    assert.equal(index.includes('<study-index'), data.index);
    assert.equal(fs.existsSync(path.join(dist, root, 'updates', 'index.html')), data.history);
    const entries = studyEntries(base);
    for (const entry of entries) {
      const url = root + entry.id + '/';
      expected.add(url);
      const item = lookup.find(item => item.url === url);
      assert.equal(item?.title, entry.data.title, url);
      if (root !== library) {
        assert.equal(item.topic, data.title);
        const original = migrated[id + '/' + entry.id];
        assert.deepEqual(item.tags, [...new Set([...(original?.tags ?? []), ...entry.data.attributes.flatMap(group => group.values)])]);
      }
      assert.ok(read(url + 'index.html').includes('id="study-prose"'), url);
    }
    if (data.history) {
      const dates = [];
      visit(fromHtml(read(root + 'updates/index.html')), { type: 'element', tagName: 'time' },
        node => dates.push(node.properties.dateTime));
      assert.deepEqual(dates, entries.flatMap(entry => entry.data.updates.map(item => item.date)).sort().reverse());
    }
  }
  assert.equal(lookup.length, expected.size);
  assert.deepEqual(new Set(lookup.map(entry => entry.url)), expected);
});

function inlineRedirect(html) {
  const scripts = [];
  visit(fromHtml(html), { type: 'element', tagName: 'script' }, node => {
    const { src, type = '' } = node.properties;
    if (src === undefined && ['', 'text/javascript', 'application/javascript'].includes(type.trim().toLowerCase())) {
      scripts.push(node);
    }
  });
  assert.equal(scripts.length, 1, 'expected exactly one inline redirect script');
  const [script] = scripts;
  const code = script.children.map(child => child.value).join('');
  assert.ok(code.trim(), 'empty inline redirect script');
  return { code, destination: script.properties.dataDestination };
}

test('redirect extraction ignores comments, external scripts and data blocks', () => {
  const html = [
    '<!-- <script>ignored()</script> -->',
    '<script src="external.js"></script>',
    '<script type="application/json">{}</script>',
    '<SCRIPT title="a > b" data-destination="/archive/">redirect()</SCRIPT>',
  ].join('');
  assert.deepEqual(inlineRedirect(html), { code: 'redirect()', destination: '/archive/' });
  assert.throws(() => inlineRedirect(html + '<script>other()</script>'), /exactly one inline redirect/);
});

test('migrated posts retain dates, full-text search, bookmarks and comment threads', () => {
  const search = JSON.parse(read('search.json'));
  const sitemap = decodeURIComponent(read('sitemap-0.xml'));
  const urls = new Set();
  for (const [id, original] of Object.entries(migrated)) {
    const destination = '/archive/' + id + '/';
    assert.ok(!urls.has(original.url), original.url);
    urls.add(original.url);
    const alias = read(original.url + 'index.html');
    assert.ok(alias.includes('rel="canonical" href="' + site + destination + '"'), original.url);
    assert.ok(alias.includes('content="noindex"'), original.url);
    const { code, destination: path } = inlineRedirect(alias);
    let target;
    const hash = '#%E7%AC%AC%E4%B8%80%E8%8A%82';
    runInNewContext(code, {
      document: { currentScript: { dataset: { destination: path } } },
      location: { search: '?ref=bookmark', hash, replace: url => { target = url; } },
    });
    assert.equal(target, destination + '?ref=bookmark' + hash);
    assert.ok(!sitemap.includes(original.url + '</loc>'), original.url);
    assert.ok(sitemap.includes(destination + '</loc>'), destination);
    const matches = search.filter(entry => entry.url === destination);
    assert.equal(matches.length, 1, destination);
    const [record] = matches;
    assert.equal(record.date, original.date);
    assert.ok(record.content.length > 0, destination);
    const page = fromHtml(read(destination + 'index.html'));
    const hosts = [];
    visit(page, 'element', ({ properties: p }) => {
      if (p.id === 'giscus-host') hosts.push([p.dataMapping, p.dataTerm]);
    });
    assert.deepEqual(hosts, [['specific', new URL(original.url, site).pathname.slice(1)]], destination);
  }
});

test('study TOCs fold each group even when the article starts at H3', () => {
  const page = fromHtml(read(library + 'path-to-nowhere/index.html'));
  const groups = [];
  const links = [];
  const controls = [];
  const folded = [];
  visit(page, 'element', node => {
    const p = node.properties;
    if (p.id === 'study-prose') {
      visit(node, { type: 'element', tagName: 'h3' }, heading => { groups.push('#' + heading.properties.id); });
    }
    if (p.className?.includes('toc-row')) {
      visit(node, { type: 'element', tagName: 'a' }, link => { links.push(link.properties.href); });
    }
    if (p.id === 'toc-toggle' || p.dataTocFold !== undefined) {
      assert.equal(p.ariaExpanded, p.id === 'toc-toggle' ? 'true' : 'false');
      controls.push(...p.ariaControls);
    }
    if (p.className?.includes('is-folded')) folded.push(p.id);
  });
  assert.ok(groups.length > 1 && folded.length > 0);
  assert.deepEqual(links, groups);
  assert.deepEqual(controls, ['toc-body', ...folded]);
});

test('old volume bookmarks resolve by heading, preserving the original discussion paths', async () => {
  const processor = await createMarkdownProcessor({ syntaxHighlight: false });
  const lookup = JSON.parse(read('studies.json')).filter(item => item.url.startsWith(library));
  const sitemap = decodeURI(read('sitemap-0.xml'));
  for (const [i, file] of originals.entries()) {
    const slug = '/Live2D-Spine资源解包' + (i + 1) + '/';
    const original = '/2024/01' + slug;
    const alternate = (i === 0 ? '/2026/01' : '/2025/10') + slug;
    const bySection = new Map();
    for (const [n, item] of cases.entries()) {
      if (item.source?.[0] !== i + 1) continue;
      assert.ok(!bySection.has(item.source[1]), item.id);
      bySection.set(item.source[1], lookup[n].url);
    }
    const { content } = parseFrontmatter(volumes[i]);
    const { metadata } = await processor.render(content);
    const heads = metadata.headings.filter(h => h.depth === 2);
    for (const [n, heading] of heads.entries()) {
      if (heading.text === 'AS合集') bySection.set(n + 1, original);
      if (heading.text === '后文') bySection.set(n + 1, '/2024/01/Live2D-Spine资源解包2/');
      if (heading.text === 'TODO-LIST') bySection.set(n + 1, library + 'updates/');
    }
    assert.equal(bySection.size, heads.length, file);
    let section = 0;
    const expected = metadata.headings.flatMap(({ depth, slug }) => {
      if (depth === 2) section++;
      return bySection.has(section) ? [[slug, bySection.get(section)]] : [];
    });
    assert.ok(!sitemap.includes(slug));
    for (const url of [original, alternate]) {
      const html = read(url + 'index.html');
      assert.ok(html.includes('id="comments"') && html.includes('content="noindex"'), url);
      assert.ok(!html.includes('id="post-prose"') && !html.includes('id="study-prose"'), url);
      let links;
      visit(fromHtml(html), { type: 'element', tagName: 'study-volume' }, ({ properties: p }) => {
        assert.equal(p.dataOriginal, original);
        links = JSON.parse(p.dataFragments);
      });
      assert.deepEqual(links.map(([id, target]) => [id, target.split('#')[0]]), expected, url);
      const targets = new Map();
      for (const [, target] of links) {
        const [pathname, hash] = target.split('#');
        if (!hash) continue;
        if (!targets.has(pathname)) {
          const ids = new Set();
          visit(fromHtml(read(pathname + 'index.html')), 'element', node => ids.add(node.properties.id));
          targets.set(pathname, ids);
        }
        assert.ok(targets.get(pathname).has(hash), 'missing bookmark in ' + pathname);
      }
    }
  }
});

test('old tag bookmarks retain the query and encoded tag exactly once', () => {
  const { code: redirect } = inlineRedirect(read('tags/index.html'));
  for (const tag of ['', 'C%23', '%E6%96%87%2F%E5%AD%97']) {
    let target;
    runInNewContext(redirect, {
      location: { search: '?ref=test', hash: '#' + tag, replace: url => { target = url; } },
    });
    assert.equal(target, '/archive/?ref=test#tags' + (tag ? '/' + tag : ''));
  }
});

function hrefsIn(root) {
  const hrefs = [];
  visit(root, { type: 'element', tagName: 'a' }, link => { hrefs.push(link.properties.href); });
  return hrefs;
}

test('continuous home keeps the standalone routes and previews only the public archive', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /仅本地/);
  const { hero, archive, acg, support, about } = SITE.home;
  const sections = [];
  const entries = [];
  const shortcuts = [];
  visit(fromHtml(html), 'element', node => {
    if (node.properties.dataHomeSection) sections.push(node);
    if (node.tagName === 'a' && node.properties.dataModel) entries.push([node.properties.dataModel, node.properties.href]);
    if (node.properties.className?.includes('home-intro')) shortcuts.push(...hrefsIn(node));
  });
  const routes = SITE.nav.map(item => item.href);
  assert.deepEqual(sections.map(node => node.properties.dataHomeSection), routes);
  assert.deepEqual(entries, Object.entries(hero.entries).map(([model, id]) => [model, '/' + id + '/']));
  assert.deepEqual(shortcuts, hero.shortcuts.map(item => item.href));
  assert.equal(sections[0].properties.dataWatermark, hero.watermark ?? SITE.title.toUpperCase());
  const links = sections.map(hrefsIn);
  for (const [i, route] of routes.entries()) {
    assert.ok(fs.existsSync(path.join(dist, route, 'index.html')), route);
    if (!i) continue;
    const panel = SITE.home[sections[i].properties.id];
    assert.equal(sections[i].properties.dataWatermark, panel.watermark ?? SITE.nav[i].en);
    const titles = [];
    visit(sections[i], { type: 'element', tagName: 'h2' }, h => { titles.push(h.children[0].value); });
    assert.deepEqual(titles, [panel.title ?? SITE.nav[i].title]);
    assert.ok(links[i].some(href => href.split('?')[0] === route), route);
  }
  assert.ok(links[0].includes('#' + sections[1].properties.id));

  const posts = [];
  const tags = [];
  visit(fromHtml(read('archive/index.html')), 'element', ({ properties: p }) => {
    if (p.className?.includes('item-link')) posts.push(p.href);
    if (p.className?.includes('tag-node')) tags.push('/archive/#tags/' + encodeURIComponent(p.dataTag));
  });
  assert.deepEqual(links[1].filter(url => !/^\/archive\/(?:#|$)/.test(url)), posts.slice(0, archive.postLimit));
  assert.deepEqual(links[1].filter(url => url.startsWith('/archive/#tags/')), tags.slice(0, archive.tagLimit));
  assert.deepEqual(links[2].slice(1), acg.categories.map(key => categoryPath(media.find(item => item.key === key))));
  assert.deepEqual(links[3].slice(1), tools.flatMap(group =>
    group.links.filter(link => link.featured).slice(0, support.limitPerGroup ?? undefined).map(link => link.url)));
  assert.deepEqual(links[4].slice(1), about.socialLinks.map(({ key }) => SITE.social[key]));
});

test('home and ACG covers, including detail templates and fallbacks, use published WebP files', () => {
  for (const route of ['/', ...media.map(categoryPath)]) {
    visit(fromHtml(read(route + 'index.html')), 'element', function check(node, _index, parent) {
      if (node.content) visit(node.content, 'element', check); // HAST stores template contents separately.
      if (node.tagName !== 'img' && node.tagName !== 'source') return;
      const { src, dataFallback, srcSet = '' } = node.properties;
      const cover = parent.properties?.className?.some(name => name === 'home-poster' || name === 'an-cover');
      const candidates = srcSet.split(',').map(entry => entry.trim().split(/\s/)[0]);
      for (const url of [src, dataFallback, ...candidates].filter(Boolean)) {
        assert.doesNotMatch(url, /\/\/(?:[\w.-]+\.)?(?:bgm\.tv|bangumi\.tv|chii\.in)\b/i, route + ' loads ' + url);
        if (!cover && !url.startsWith('/images/bangumi/')) continue;
        assert.match(url, /^\/images\/bangumi\/[a-f0-9]+\.webp$/, route + ' uses ' + url);
        assert.ok(fs.existsSync(path.join(dist, url)), route + ' missing ' + url);
      }
    });
  }
});

test('home startup can paint in the first response chunk without waiting for route styles', () => {
  const html = read('index.html');
  const elements = {};
  visit(fromHtml(html), 'element', node => {
    if (node.properties.id?.startsWith('home-startup')) elements[node.properties.id] = node;
    if (node.tagName === 'style' && node.children[0]?.value.includes('.home-orbit')) elements.styles = node;
    if (node.tagName === 'home-overview') elements.hero = node;
  });
  const panel = elements['home-startup'];
  assert.equal(panel.properties.hidden, true, 'keep navigation usable without JavaScript');
  assert.equal(panel.properties.role, 'progressbar');
  const end = elements['home-startup-script'].position.end.offset;
  assert.ok(elements['home-startup-style'].position.end.offset < panel.position.start.offset);
  assert.ok(panel.position.end.offset < end && end <= elements.styles.position.start.offset);
  assert.ok(elements.styles.position.end.offset < elements.hero.position.start.offset);
  assert.ok(gzipSync(html.slice(0, end)).length < 8192, 'keep the startup frame small');
  assert.doesNotMatch(read('archive/index.html'), /id="home-startup"/);
});

test('startup contours settle onto a moving field without braking or overshooting', () => {
  const join = 640;
  assert.equal(waveProgress(160), 0);
  for (let ms = 161; ms <= join; ms++) {
    assert.ok(waveProgress(ms) > waveProgress(ms - 1));
  }
  // A contour point crossing the viewport must inherit the field's velocity at the join.
  const target = ms => 900 + 0.02 * ms;
  const point = ms => mix(100, target(ms), waveProgress(ms));
  assert.ok(Math.abs(point(join) - target(join)) < 1e-8);
  assert.ok(Math.abs(point(join) - point(join - 1) - 0.02) < 0.0001);
  for (let ms = join; ms <= 800; ms++) assert.equal(waveProgress(ms), 1);
});

test('the startup ripple travels out from the seam, rebounds and dies away', () => {
  function sample(age) {
    const baseX = new Float64Array(2 * stride);
    const baseY = new Float64Array(2 * stride);
    // Two points on the first contour, 0.35 and 1 radius from the highlighted seam.
    baseX[stride + segments / 2] = -0.35;
    baseX[1] = 0.65;
    ripple({ rows: 1, baseX, baseY }, age);
    assert.equal(baseX[0], baseX[segments]);
    assert.equal(baseY[0], baseY[segments]);
    return [baseY[0], baseY[1]];
  }
  assert.deepEqual(sample(0), [0, 0]);
  const [near, far] = sample(0.2);
  assert.ok(near < 0);
  assert.equal(far, 0);
  assert.ok(sample(0.38)[0] > 0, 'a trough follows the first crest');
  const later = sample(0.62)[1];
  assert.ok(near < later && later < 0, 'the distant crest is weaker');
  assert.deepEqual(sample(rippleDuration), [0, 0]);
});

test('home startup follows first paint, skips return visits and releases links if the module fails', async () => {
  let code;
  visit(fromHtml(read('index.html')), { type: 'element', tagName: 'script' }, node => {
    if (node.properties.id === 'home-startup-script') code = node.children[0].value;
  });
  assert.ok(code);
  function open({ hash = '', slow = true, reduced = false, type = 'navigate', readyState = 'loading' } = {}) {
    const timers = new Set();
    const module = Promise.withResolvers();
    const panel = {
      hidden: true, removed: false, classList: Object.assign(new Set(), { contains: Set.prototype.has }),
      style: { setProperty() {} },
      setAttribute(name, value) { this[name] = value; },
      remove() { this.removed = true; },
    };
    const window = new EventTarget();
    const motion = Object.assign(new EventTarget(), { matches: reduced });
    const document = Object.assign(new EventTarget(), { readyState, getElementById: () => panel });
    runInNewContext(code, {
      document, window, location: { hash }, AbortController,
      performance: { now: () => slow ? 500 : 10, getEntriesByType: () => [{ type }] },
      matchMedia: () => motion, customElements: { whenDefined: () => module.promise },
      setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn),
    });
    return {
      panel, timers, module, document, window, motion,
      fire: (name, target = document) => target.dispatchEvent(new Event(name)),
      paint: reveal => document.dispatchEvent(new CustomEvent('home:paint', { detail: reveal })),
      expire() {
        const next = timers.values().next().value;
        if (timers.delete(next)) next();
      },
    };
  }
  for (const options of [{ hash: '#gallery' }, { reduced: true }, { type: 'back_forward' }, { readyState: 'complete' }]) {
    const visit = open(options);
    assert.equal(visit.panel.hidden, true);
    assert.equal(visit.timers.size, 0);
  }
  const cold = open();
  assert.equal(cold.panel.hidden, false);
  cold.fire('home:markup');
  assert.equal(cold.panel['aria-valuenow'], 50);
  cold.module.resolve();
  await cold.module.promise;
  assert.equal(cold.panel['aria-valuenow'], 75);
  let playback;
  cold.paint((panel, signal, close) => { playback = { panel, signal, close }; });
  assert.equal(cold.panel['aria-valuenow'], 100);
  assert.equal(playback.panel, cold.panel);
  assert.equal(playback.signal.aborted, false);
  playback.close();
  assert.equal(playback.signal.aborted, true);
  assert.equal(cold.timers.size, 0);
  assert.equal(cold.panel.removed, true);
  for (const [source, name] of [
    ['window', 'pointerdown'], ['window', 'keydown'], ['window', 'wheel'], ['window', 'scroll'],
    ['window', 'resize'], ['window', 'pagehide'], ['motion', 'change'], ['document', 'visibilitychange'],
    ['document', 'astro:before-preparation'], ['document', 'astro:before-swap'],
  ]) {
    const interrupted = open();
    interrupted.fire('home:markup');
    let aborted = false;
    interrupted.paint((_, signal) => signal.addEventListener('abort', () => { aborted = true; }));
    interrupted.fire(name, interrupted[source]);
    assert.equal(aborted, true, name);
    assert.equal(interrupted.panel.removed, true);
    assert.equal(interrupted.timers.size, 0);
  }
  const stalled = open();
  stalled.fire('home:markup');
  stalled.paint(() => {});
  stalled.expire();
  assert.equal(stalled.panel.removed, true, 'release a stalled transition');
  let unexpected = 0;
  const noReveal = () => { unexpected++; };
  const fast = open({ slow: false });
  fast.fire('home:markup');
  fast.paint(noReveal);
  fast.expire();
  assert.equal(fast.panel.hidden, true);
  assert.equal(fast.timers.size, 0);
  const late = open({ slow: false });
  late.fire('home:markup');
  late.expire();
  assert.equal(late.panel.removed, false);
  assert.ok(late.panel.classList.has('is-compact'));
  late.paint(noReveal);
  late.expire();
  assert.equal(late.panel.removed, true);
  assert.equal(unexpected, 0, 'keep visible links in place for fast or compact loads');
  const partial = open({ slow: false });
  partial.expire();
  assert.equal(partial.panel.classList.has('is-compact'), false);
  partial.fire('pointerdown', partial.window);
  assert.equal(partial.panel.removed, false, 'keep feedback while the HTML has no links');
  partial.fire('home:markup');
  partial.fire('wheel', partial.window);
  assert.equal(partial.panel.removed, true);
  assert.equal(partial.timers.size, 0);
  const failed = open();
  failed.fire('home:markup');
  failed.expire();
  assert.equal(failed.panel.removed, true);
  const leaving = open();
  leaving.fire('astro:before-swap');
  leaving.fire('home:markup');
  assert.equal(leaving.panel.removed, true);
  assert.equal(leaving.timers.size, 0);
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

test('only the standalone gallery announces a model load before the preview enters view', () => {
  for (const [file, stage, hidden] of [
    ['index.html', 'home-stage', true],
    ['gallery/index.html', 'gal-stage-viewport', false],
  ]) {
    if (hidden && !SITE.home.gallery.picks.length) continue;
    const statuses = [];
    visit(fromHtml(read(file)), 'element', node => {
      if (!node.properties.className?.includes(stage)) return;
      assert.notEqual(node.properties.ariaHidden, 'true', file);
      statuses.push(...node.children.filter(child => child.properties?.role === 'status'));
    });
    assert.equal(statuses.length, 1, file);
    assert.equal(!!statuses[0].properties.hidden, hidden, file);
    assert.ok(statuses[0].children.some(child => child.tagName === 'svg' && child.properties.ariaHidden === 'true'), file);
  }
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

  // A preview's deep link must open the same model even with a saved selection.
  const rendered = [];
  visit(fromHtml(read('index.html')), 'element', node => {
    const { dataEngine: engine, dataIndex: index } = node.properties;
    if (!engine || index === undefined) return;
    const url = new URL(hrefsIn(node)[0], site);
    assert.equal(url.pathname, '/gallery/');
    assert.equal(url.searchParams.get('engine'), engine);
    assert.equal(url.searchParams.get('model'), engine === 'live2d' ? liveModels[index].id : String(index));
    assert.deepEqual(visitGallery(url.search, { 'l2d-model-id': id }, 'complete'), [engine, Number(index), []]);
    rendered.push([engine, (engine === 'live2d' ? liveModels : spineModels)[index].id]);
  });
  assert.deepEqual(rendered, SITE.home.gallery.picks.map(({ engine, id }) => [engine, id]));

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
