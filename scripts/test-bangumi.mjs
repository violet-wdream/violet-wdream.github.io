import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { fetchCollection, syncBangumi } from './sync-bangumi.mjs';
import { coverFile, imageCache, localCovers } from '../src/utils/bangumi-images.ts';
import {
  categories, categoryItems, categoryPath, collectionShelf, hasProgress, statusNames, totalLabel, updatedDay,
} from '../src/utils/acg.ts';

const [animation, game, music, book, real] = categories;

function anime(id, props = {}) {
  return {
    subject_id: id, subject_type: 2, type: 3, private: false,
    updated_at: '2026-06-30T16:01:00Z', ep_status: 4,
    subject: { id, name: '作品 ' + id, eps: 12 },
    ...props,
  };
}

function page(data, total = data.length, offset = 0) {
  return Response.json({ total, offset, data });
}

test('reads all media and pages without credentials and orders by update time', async () => {
  const offsets = [];
  const snapshot = await fetchCollection('123', async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://api.bgm.tv/v0/users/123/collections');
    assert.equal(url.searchParams.has('subject_type'), false);
    assert.equal(url.searchParams.get('limit'), '50');
    assert.ok(!new Headers(options.headers).has('Authorization'));
    const offset = Number(url.searchParams.get('offset'));
    offsets.push(offset);
    return offset
      ? page([anime(51, { subject_type: 4, updated_at: '2026-07-01T08:30:00+08:00' })], 51, 50)
      : page(Array.from({ length: 50 }, (_, i) => anime(i + 1)), 51);
  });
  assert.deepEqual(offsets, [0, 50]);
  assert.equal(snapshot.items.length, 51);
  assert.equal(snapshot.items[0].id, 51);
  assert.equal(snapshot.items[0].subjectType, 4);
  assert.equal(updatedDay(snapshot.items[1]), '2026-07-01');
});

test('excludes private and unrelated items and rejects unknown visibility', async () => {
  const { items } = await fetchCollection('reader', async () => page([
    anime(1, { private: true, comment: 'private' }),
    anime(2, { subject_type: 5 }),
    anime(3),
    anime(4, { subject_type: 4, private: true }),
  ]));
  assert.deepEqual(items.map(item => item.id), [3]);
  await assert.rejects(fetchCollection('reader', async () => page([anime(4, { private: undefined })])), /可见性/);
  await assert.rejects(fetchCollection('reader', async () => page([anime(5, { subject_type: 3, private: null })])), /可见性/);
  await assert.rejects(fetchCollection('../invalid', assert.fail), /BANGUMI_USERNAME/);
});

test('indexes five categories by subject type independently of the collection status', async () => {
  const snapshot = await fetchCollection('reader', async () => page(
    [1, 2, 3, 4, 6].map(id => anime(id, { subject_type: id, type: 3 })),
  ));
  assert.deepEqual(categories.map(categoryPath), ['/acg/', '/acg/game/', '/acg/music/', '/acg/book/', '/acg/real/']);
  assert.deepEqual(categories.map(c => categoryItems(c, 'reader', snapshot).map(item => item.id)),
    [[2], [4], [3], [1], [6]]);
  assert.deepEqual(categories.map(c => statusNames(c)[3]), ['在看', '在玩', '在听', '在读', '在看']);
  for (const category of [game, music]) {
    const [item] = categoryItems(category, 'reader', snapshot);
    assert.equal(item.watched + item.episodes, 0);
    assert.equal(hasProgress(item, category), false);
    assert.equal(totalLabel(item, category), '');
  }
  for (const category of [animation, book, real]) {
    const [item] = categoryItems(category, 'reader', snapshot);
    assert.equal(hasProgress(item, category), true);
    assert.equal(totalLabel(item, category), '全 12 ' + category.unit);
  }
});

test('only uses the matching account and never repopulates an empty sync from legacy anime', () => {
  const legacy = { username: 'reader', items: [{ id: 11, type: 2 }] };
  assert.equal(categoryItems(animation, 'reader', undefined, legacy)[0].subjectType, 2);
  assert.equal(categoryItems(game, 'reader', undefined, legacy), undefined);
  assert.equal(categoryItems(animation, 'other', legacy, legacy), undefined);
  assert.equal(categoryItems(animation, '', legacy, legacy), undefined);
  assert.deepEqual(categoryItems(animation, 'reader', { username: 'reader', items: [] }, legacy), []);
});

test('handles missing fields and only accepts Bangumi cover URLs', async () => {
  const item = anime(1, { rate: 20, ep_status: -1 });
  item.subject = { id: 1, name: '原名', images: {
    common: 'https://lain.bgm.tv.example.org/cover.jpg', large: 'https://lain.bgm.tv/cover.jpg',
  } };
  const { items: [show] } = await fetchCollection('reader', async () => page([item]));
  assert.equal(show.title, '原名');
  assert.equal(show.date, '');
  assert.equal(show.episodes + show.watched + show.rating, 0);
  assert.equal(show.cover, 'https://lain.bgm.tv/cover.jpg');
  assert.equal(show.large, show.cover);
});

function syncFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'test-bangumi-'));
  const originalEnv = process.env;
  process.env = { ...originalEnv };
  delete process.env.BANGUMI_USERNAME;
  t.after(() => { process.env = originalEnv; });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'src/data'), { recursive: true });
  return { root, file: path.join(root, 'src/data/acg.json') };
}

test('an interrupted or inconsistent sync leaves the snapshot intact, a valid empty collection clears it', async t => {
  const { root, file } = syncFixture(t);
  fs.writeFileSync(path.join(root, '.env'), 'BANGUMI_USERNAME=ignored\n');
  await assert.rejects(syncBangumi(root, assert.fail), /\.env\.local/);
  fs.writeFileSync(path.join(root, '.env.local'), 'BANGUMI_USERNAME=reader\n');
  const request = async () => page([anime(1)]);
  assert.deepEqual(await syncBangumi(root, request), { count: 1, changed: true, imagesChanged: false, cached: false });
  const before = fs.readFileSync(file, 'utf8');
  assert.deepEqual(await syncBangumi(root, request), { count: 1, changed: false, imagesChanged: false, cached: false });

  for (const failure of [
    () => new Response(null, { status: 429 }),
    () => new Response('{'),
    () => page([anime(1, { subject: null })]),
    () => page([anime(1), anime(1)]),
    () => page([anime(2)], 1, 1),
    () => page([], 1),
    url => url.searchParams.get('offset') === '0' ? page([anime(2)], 2) : page([anime(3)], 3, 1),
  ]) {
    await assert.rejects(syncBangumi(root, failure));
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  }
  await syncBangumi(root, async () => page([]));
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { username: 'reader', items: [] });
  process.env.BANGUMI_USERNAME = 'ci-reader';
  await syncBangumi(root, async () => page([]));
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).username, 'ci-reader');
});

function pagesFixture(t) {
  const { root, file } = syncFixture(t);
  process.env.BANGUMI_USERNAME = 'reader';
  t.mock.method(console, 'warn', () => {});
  const waits = [];
  const sync = request => syncBangumi(root, request, { pages: true, wait: ms => waits.push(ms) });
  return { sync, waits, file, dir: path.join(root, imageCache) };
}

const common = 'https://lain.bgm.tv/common.png';
const large = 'https://lain.bgm.tv/large.png';

function illustrated(id, images, props) {
  const item = anime(id, props);
  item.subject.images = images;
  return item;
}

function coverPng() {
  return sharp({ create: { width: 3, height: 5, channels: 3, background: 'red' } }).png().toBuffer();
}

test('transcodes only trusted public covers to WebP once across sizes, items and syncs', async t => {
  const { sync, dir } = pagesFixture(t);
  const png = await coverPng();
  const downloads = [];
  const request = (url, options) => {
    if (url.hostname === 'api.bgm.tv') return page([
      illustrated(1, { common, large: common + '#fragment' }),
      illustrated(2, { medium: common }),
      illustrated(3, { common: large }, { private: true }),
      illustrated(4, { common: 'http://lain.bgm.tv/a', medium: 'https://user@lain.bgm.tv/b',
        small: 'blob:https://lain.bgm.tv/c', large: 'https://lain.bgm.tv.example.org/d' }),
    ]);
    downloads.push([url.href, options.redirect]);
    return new Response(png);
  };
  assert.deepEqual(await sync(request), { count: 3, changed: true, imagesChanged: true, cached: false });
  assert.deepEqual(fs.readdirSync(dir), [coverFile(common)]);
  const { format, width, height } = await sharp(fs.readFileSync(path.join(dir, coverFile(common)))).metadata();
  assert.deepEqual([format, width, height], ['webp', 3, 5]);
  assert.deepEqual(await sync(request), { count: 3, changed: false, imagesChanged: false, cached: false });
  assert.deepEqual(downloads, [[common, 'error']]);
});

test('repairs missing and truncated WebPs even when using a restored or unchanged snapshot', async t => {
  const { sync, file, dir } = pagesFixture(t);
  const png = await coverPng();
  const collection = () => page([illustrated(1, { common })]);
  const initial = await sync(url => url.href === common ? new Response(null, { status: 503 }) : collection());
  assert.deepEqual(initial, { count: 1, changed: true, imagesChanged: false, cached: false });
  const snapshot = fs.readFileSync(file);
  const restored = await sync(url => {
    if (url.href === common) return new Response(png);
    throw new Error('API offline');
  });
  assert.deepEqual(restored, { count: 1, changed: false, imagesChanged: true, cached: true });
  const image = path.join(dir, coverFile(common));
  const valid = fs.readFileSync(image);
  fs.writeFileSync(image, valid.subarray(0, -1));
  const repaired = await sync(url => url.href === common ? new Response(png) : collection());
  assert.deepEqual(repaired, { count: 1, changed: false, imagesChanged: true, cached: false });
  assert.deepEqual(fs.readFileSync(image), valid);
  assert.deepEqual(fs.readFileSync(file), snapshot);
});

test('falls back to the other local size or no image when a CDN response cannot be decoded', async t => {
  const { sync, file, dir } = pagesFixture(t);
  const png = await coverPng();
  await sync(url => {
    if (url.hostname === 'api.bgm.tv') return page([
      illustrated(1, { common, large }), illustrated(2, { common: large, large: common }), illustrated(3, { large }),
    ]);
    return new Response(url.href === common ? png : '<html>error</html>');
  });
  const { items } = JSON.parse(fs.readFileSync(file));
  const local = '/images/bangumi/' + coverFile(common);
  assert.deepEqual(fs.readdirSync(dir), [coverFile(common)]);
  assert.deepEqual(items.map(item => localCovers(item, dir)).map(item => [item.cover, item.large]),
    [[local, local], [local, local], ['', '']]);
});

test('Pages retries transient errors and refreshes the cache only when public data changes', async t => {
  const { file, sync, waits } = pagesFixture(t);
  let attempts = 0;
  const request = async () => {
    attempts++;
    if (attempts === 1) throw new DOMException('timeout', 'TimeoutError');
    if (attempts === 2) return new Response(null, { status: 503 });
    return page([anime(1), anime(2, { private: true })]);
  };
  assert.deepEqual(await sync(request), { count: 1, changed: true, imagesChanged: false, cached: false });
  assert.deepEqual(waits, [1000, 2000]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).items.map(item => item.id), [1]);
  assert.deepEqual(await sync(request), { count: 1, changed: false, imagesChanged: false, cached: false });
  assert.equal(attempts, 4);
  assert.deepEqual(await sync(() => page([])), { count: 0, changed: true, imagesChanged: false, cached: false });
  assert.deepEqual(await sync(() => { throw new Error('offline'); }),
    { count: 0, changed: false, imagesChanged: false, cached: true });
});

test('Pages keeps a complete snapshot when a later page fails on every attempt', async t => {
  const { file, sync } = pagesFixture(t);
  await sync(() => page([anime(1)]));
  const before = fs.readFileSync(file);
  const offsets = [];
  const result = await sync(url => {
    const offset = Number(url.searchParams.get('offset'));
    offsets.push(offset);
    if (offset) throw new Error('offline');
    return page([anime(2)], 2);
  });
  assert.deepEqual(offsets, [0, 1, 0, 1, 0, 1]);
  assert.deepEqual(result, { count: 1, changed: false, imagesChanged: false, cached: true });
  assert.deepEqual(fs.readFileSync(file), before);
});

test('Pages blocks deployment without a valid snapshot from the configured account', async t => {
  const { file, sync } = pagesFixture(t);
  const offline = () => { throw new Error('offline'); };
  await assert.rejects(sync(offline), /已停止发布/);
  assert.equal(fs.existsSync(file), false);
  await sync(() => page([anime(1)]));
  const [item] = JSON.parse(fs.readFileSync(file)).items;
  for (const raw of [
    '{',
    JSON.stringify({ username: 'reader-other', items: [item] }),
    ...[null, [{}], [item, item], [{ ...item, private: true }], [{ ...item, cover: 'https://example.com/' }]]
      .map(items => JSON.stringify({ username: 'reader', items })),
  ]) {
    fs.writeFileSync(file, raw);
    await assert.rejects(sync(offline), /已停止发布/);
    assert.equal(fs.readFileSync(file, 'utf8'), raw);
  }
});

test('watching takes priority and a completed show never displays zero progress', () => {
  const done = { type: 2, watched: 0 };
  const wish = { type: 1 };
  const now = { type: 3, watched: 0 };
  assert.equal(collectionShelf([wish, done]).focus, done);
  assert.deepEqual(collectionShelf([done]).others, []);
  assert.deepEqual(collectionShelf([wish]).others, []);
  assert.deepEqual(collectionShelf([done, wish, now]), { focus: now, queue: [now], wanted: [wish], others: [wish] });
  assert.equal(hasProgress(done, animation), false);
  assert.equal(hasProgress(now, animation), true);
  assert.equal(hasProgress({ type: 4, watched: 4 }, animation), true);
  assert.equal(hasProgress({ type: 5, watched: 0 }, animation), false);
  assert.equal(hasProgress(now, book), false);
});
