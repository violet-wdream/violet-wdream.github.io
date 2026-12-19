import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fetchCollection, syncBangumi } from './sync-bangumi.mjs';
import { hasProgress, updatedDay, watchingShelf } from '../src/utils/anime.ts';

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

test('reads all pages of public anime without credentials and orders by update time', async () => {
  const offsets = [];
  const snapshot = await fetchCollection('123', async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://api.bgm.tv/v0/users/123/collections');
    assert.equal(url.searchParams.get('subject_type'), '2');
    assert.equal(url.searchParams.get('limit'), '50');
    assert.ok(!new Headers(options.headers).has('Authorization'));
    const offset = Number(url.searchParams.get('offset'));
    offsets.push(offset);
    return offset
      ? page([anime(51, { updated_at: '2026-07-01T08:30:00+08:00' })], 51, 50)
      : page(Array.from({ length: 50 }, (_, i) => anime(i + 1)), 51);
  });
  assert.deepEqual(offsets, [0, 50]);
  assert.equal(snapshot.items.length, 51);
  assert.equal(snapshot.items[0].id, 51);
  assert.equal(updatedDay(snapshot.items[1]), '2026-07-01');
});

test('excludes private and unrelated items and rejects unknown visibility', async () => {
  const { items } = await fetchCollection('reader', async () => page([
    anime(1, { private: true, comment: 'private' }),
    anime(2, { subject_type: 1 }),
    anime(3),
  ]));
  assert.deepEqual(items.map(item => item.id), [3]);
  await assert.rejects(fetchCollection('reader', async () => page([anime(4, { private: undefined })])), /可见性/);
  await assert.rejects(fetchCollection('../invalid', assert.fail), /BANGUMI_USERNAME/);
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

test('an interrupted or inconsistent sync leaves the snapshot intact, a valid empty collection clears it', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'test-bangumi-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'src/data'), { recursive: true });
  const originalEnv = process.env;
  process.env = {};
  t.after(() => { process.env = originalEnv; });
  fs.writeFileSync(path.join(root, '.env'), 'BANGUMI_USERNAME=ignored\n');
  await assert.rejects(syncBangumi(root, assert.fail), /\.env\.local/);
  fs.writeFileSync(path.join(root, '.env.local'), 'BANGUMI_USERNAME=reader\n');
  const file = path.join(root, 'src/data/anime.json');
  const request = async () => page([anime(1)]);
  assert.deepEqual(await syncBangumi(root, request), { count: 1, changed: true });
  const before = fs.readFileSync(file, 'utf8');
  assert.deepEqual(await syncBangumi(root, request), { count: 1, changed: false });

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

test('watching takes priority and a completed show never displays zero progress', () => {
  const done = { type: 2, watched: 0 };
  const wish = { type: 1 };
  const now = { type: 3, watched: 0 };
  assert.equal(watchingShelf([wish, done]).focus, done);
  assert.deepEqual(watchingShelf([done]).others, []);
  assert.deepEqual(watchingShelf([wish]).others, []);
  assert.deepEqual(watchingShelf([done, wish, now]), { focus: now, queue: [now], wanted: [wish], others: [wish] });
  assert.equal(hasProgress(done), false);
  assert.equal(hasProgress(now), true);
  assert.equal(hasProgress({ type: 4, watched: 4 }), true);
  assert.equal(hasProgress({ type: 5, watched: 0 }), false);
});
