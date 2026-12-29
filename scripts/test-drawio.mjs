import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { bundleDrawio, checkoutOutputs, scanDrawio } from './bundle-drawio.mjs';

const cdn = 'https://cdn.jsdelivr.net/gh/violet-wdream/Drawio/WEBP/';
const raw = 'https://raw.githubusercontent.com/violet-wdream/Drawio/main/WEBP/';
const pixel = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');

function fixture(t, html) {
  const base = fs.realpathSync(os.tmpdir());
  const source = fs.mkdtempSync(path.join(base, 'drawio-test-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(source)), base);
    fs.rmSync(source, { recursive: true, force: true });
  });
  const dist = path.join(source, 'dist');
  const page = path.join(dist, 'archive', 'example', 'index.html');
  const images = path.join(source, 'WEBP');
  fs.mkdirSync(path.dirname(page), { recursive: true });
  fs.mkdirSync(images);
  fs.writeFileSync(page, html);
  return { dist, source, images, page };
}

test('checkout paths and cache key depend only on the unique published filenames', t => {
  const { dist, page } = fixture(t, '<img src="' + cdn + 'b.webp"><img src="' + raw + 'a.webp">');
  const list = () => checkoutOutputs(scanDrawio(dist).names);
  const expected = '/WEBP/a.webp\n/WEBP/b.webp';
  const digest = createHash('sha256').update(expected).digest('hex');
  const first = list();
  assert.equal(first, 'digest=' + digest + '\npaths<<END_PATHS\n' + expected + '\nEND_PATHS\n');
  fs.writeFileSync(page, '<p>New text</p><img src="' + cdn + 'a.webp"><img src="' + raw + 'b.webp">');
  fs.writeFileSync(path.join(dist, 'index.html'), '<img src="' + raw + 'a.webp?v=1">');
  assert.equal(list(), first);
  fs.appendFileSync(page, '<img src="' + cdn + 'c.webp">');
  assert.notEqual(list().split('\n')[0], first.split('\n')[0]);
});

test('only real image sources are rewritten, even with extra cached files', async t => {
  const untouched = [
    '<a href="' + raw + 'link.webp">Download</a>',
    '<script>const s = \'<img src="' + cdn + 'example.webp">\'</script>',
    '<code>&lt;img src="' + raw + 'sample.webp"&gt;</code>',
    '<img src="https://example.org/photo.webp">',
    '<img src="' + raw.replace('/main/', '/v1/') + 'pinned.webp">',
    '<img src="' + cdn + 'other.png">',
  ].join('\n');
  const attrs = ' alt="中文 👋" data-src="' + raw + 'keep.webp" width="200" loading="lazy" style="zoom:50%"';
  const html = untouched + '<img' + attrs + " src='" + cdn + "A%20B.webp?v=2&amp;x=3#part'>" +
    '<img src="' + raw + 'A%20B.webp">';
  const { dist, page, source, images } = fixture(t, html);
  fs.writeFileSync(path.join(images, 'A B.webp'), pixel);
  fs.writeFileSync(path.join(images, 'unused.webp'), pixel);
  assert.deepEqual(scanDrawio(dist).names, ['A B.webp']);
  await bundleDrawio(dist, source);
  const dir = path.join(dist, 'images/drawio');
  assert.deepEqual(fs.readdirSync(dir), ['A B.webp']);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'A B.webp')), pixel);
  assert.equal(fs.readFileSync(page, 'utf8'), untouched +
    '<img' + attrs + ' src="/images/drawio/A%20B.webp?v=2&amp;x=3#part"><img src="/images/drawio/A%20B.webp">');
});

test('empty sites skip checkout and do not require a Drawio directory', async t => {
  const { dist } = fixture(t, '<p>No images</p>');
  assert.equal(checkoutOutputs(scanDrawio(dist).names), '');
  await bundleDrawio(dist, 'not-a-checkout');
  assert.equal(fs.existsSync(path.join(dist, 'images/drawio')), false);
});

test('a missing or truncated WebP stops publication before HTML is changed', async t => {
  const html = '<img src="' + cdn + 'a.webp"><img src="' + raw + 'b.webp">';
  const { dist, source, images, page } = fixture(t, html);
  fs.writeFileSync(path.join(images, 'a.webp'), pixel);
  await assert.rejects(bundleDrawio(dist, source), /b\.webp/);
  assert.equal(fs.readFileSync(page, 'utf8'), html);
  fs.writeFileSync(path.join(images, 'b.webp'), pixel.subarray(0, -1));
  await assert.rejects(bundleDrawio(dist, source), /b\.webp/);
  assert.equal(fs.readFileSync(page, 'utf8'), html);
});

test('paths cannot escape WEBP or add checkout patterns or Actions outputs', t => {
  const { dist, page } = fixture(t, '');
  for (const name of ['../a.webp', '..%5Ca.webp', 'a%2fb.webp', '*.webp', 'x%0AEND_PATHS%0Ay.webp']) {
    fs.writeFileSync(page, '<img src="' + raw + name + '">');
    assert.throws(() => scanDrawio(dist), /Unexpected Drawio image path/);
  }
});
