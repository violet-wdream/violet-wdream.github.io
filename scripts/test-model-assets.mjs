import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { modelAssetsDevPlugin } from './model-assets-dev.mjs';
import { writeCaptureFile } from './capture-files.mjs';
import { planBatch, restoreCaptures } from './icon-pipeline-scope.mjs';
import { iconPipelineDevPlugin } from './icon-pipeline-vite-plugin.mjs';
import { compareManifests } from './pipeline-resource-report.mjs';
import { createUsageReader, periodStart, summarizeUsage } from './r2-usage.mjs';
import { formatOperationUsage } from '../src/scripts/r2-usage.ts';
import { classify, manifestText, parseManifest, liveFiles, digest } from './model-asset-manifest.mjs';

const scripts = fileURLToPath(new URL('.', import.meta.url));
const scratch = path.resolve(scripts, '../.tmp-model-captures');

function fixture(t) {
  fs.mkdirSync(scratch, { recursive: true });
  const root = fs.mkdtempSync(path.join(scratch, 'test-assets-'));
  t.after(() => {
    if (path.dirname(root) === scratch && path.basename(root).startsWith('test-assets-')) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  const write = (key, data) => {
    const file = path.join(root, key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  };
  for (const name of ['sync-model-assets.mjs', 'transfer-model-assets.mjs', 'model-asset-paths.mjs', 'model-asset-manifest.mjs', 'pipeline-resource-report.mjs']) {
    write('scripts/' + name, fs.readFileSync(path.join(scripts, name)));
  }
  const read = key => fs.readFileSync(path.join(root, key), 'utf8');
  const run = (script, ...args) => {
    const result = spawnSync(process.execPath, ['scripts/' + script + '-model-assets.mjs', ...args], {
      cwd: root, encoding: 'utf8', windowsHide: true,
      env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP,
        ASSETS_RCLONE_BIN: process.env.ASSETS_RCLONE_BIN || 'rclone',
        RCLONE_CONFIG: path.join(root, 'rclone.conf'), RCLONE_CONFIG_FIXTURE_TYPE: 'local',
      },
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    return result.stdout + result.stderr;
  };
  return { root, write, read, run };
}

async function listen(t, handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

test('dev modes serve local and missing assets without forwarding credentials', async t => {
  const { root, write } = fixture(t);
  const seen = [];
  const cdn = await listen(t, (req, res) => {
    seen.push(req.url);
    assert.equal(req.headers.cookie, undefined);
    assert.equal(req.headers.authorization, undefined);
    res.setHeader('Content-Type', 'application/octet-stream');
    if (req.url.includes('absent')) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    res.end('cdn-asset');
  });
  const start = async mode => {
    let handler;
    modelAssetsDevPlugin().configureServer({
      config: { root, env: { DEV: true, PUBLIC_ASSET_DEV_MODE: mode, PUBLIC_ASSET_BASE_URL: cdn }, logger: { info() {}, warn() {} } },
      middlewares: { use(route, fn) { assert.equal(route, '/assets'); handler = fn; } },
    });
    return listen(t, handler);
  };
  const auto = await start();
  const file = '/l2d/A/model.json';
  const response = await fetch(auto + file + '?v=123', { headers: { cookie: 'x', authorization: 'secret' } });
  assert.equal(await response.text(), 'cdn-asset');
  assert.equal(response.headers.get('x-asset-source'), 'cdn');
  assert.deepEqual(seen, ['/assets' + file]);
  write('assets' + file, 'local');
  assert.equal(await (await fetch(auto + file)).text(), 'local');
  assert.equal((await fetch(auto + '/spine/A/absent.png')).status, 404);
  assert.equal((await fetch(auto + '/l2d/A/%2e%2e%2fsecret.json')).status, 404);
  assert.equal((await fetch(await start('local') + '/spine/A/test.atlas')).status, 404);
  assert.equal((await fetch(await start('remote') + file, { method: 'HEAD' })).headers.get('x-asset-source'), 'cdn');
  assert.deepEqual(seen, ['/assets' + file, '/assets/spine/A/absent.png', '/assets' + file]);
});

test('partial checkout preserves missing metadata and still discovers a new model', t => {
  const { write, read, run } = fixture(t);
  const catalog = 'src/data/live2d-models.json';
  const model = { id: 'A', path: ['/assets/l2d/A/model.json', '/assets/l2d/A/destroy/model.json'], resolution: '32x32', sizeBytes: 1234 };
  write(catalog, JSON.stringify([model]));
  write('src/data/spine-models.json', '[]');
  assert.match(run('sync', '--dev'), /No local assets/);
  const header = Buffer.alloc(24);
  header.write('PNG', 1);
  header.write('IHDR', 12);
  header.writeUInt32BE(16, 16);
  header.writeUInt32BE(16, 20);
  for (const dir of ['A', 'B']) {
    write('assets/l2d/' + dir + '/model.json', '{ "model": "a.moc", "textures": ["a.png"] }');
    write('assets/l2d/' + dir + '/a.moc', 'sample');
    write('assets/l2d/' + dir + '/a.png', header);
  }
  assert.match(run('sync'), /missing local files: A/);
  const models = JSON.parse(read(catalog));
  assert.deepEqual(models[0], model);
  assert.equal(models[1].resolution, '16x16');
  assert.match(run('sync', '--dev'), /Unchanged/);
  assert.match(run('sync', '--dev'), /missing local files: A/);
});

test('offline manifest hashes both asset trees, excludes itself and skips unchanged writes', t => {
  const { root, write, read, run } = fixture(t);
  write('assets/l2d/A/test.json', '{}');
  write('assets/spine/B/image.png', 'png');
  run('transfer', 'manifest', '--local', '--dry-run');
  assert.ok(!fs.existsSync(path.join(root, 'assets/manifest.json')));
  run('transfer', 'manifest');
  const raw = read('assets/manifest.json');
  const { files } = parseManifest(raw);
  assert.deepEqual(Object.keys(files), ['l2d/A/test.json', 'spine/B/image.png']);
  assert.deepEqual(files['l2d/A/test.json'], { size: 2, md5: digest('md5', '{}'), sha256: digest('sha256', '{}') });
  assert.match(run('transfer', 'manifest', '--local'), /unchanged/);
  assert.equal(read('assets/manifest.json'), raw);
  write('assets/l2d/A/test.json', '[]');
  run('transfer', 'manifest', '--local');
  assert.equal(parseManifest(read('assets/manifest.json')).revision, 2);
});

test('predev hashes compacted JSON, skips missing assets and keeps unchanged manifests stable', t => {
  const { root, write, read, run } = fixture(t);
  const manifest = 'assets/manifest.json';
  const key = 'l2d/A/extra.json';
  run('transfer', 'manifest', '--dev');
  assert.ok(!fs.existsSync(path.join(root, 'assets')));
  write('src/data/live2d-models.json', '[]');
  write('src/data/spine-models.json', '[]');
  write('assets/' + key, '{ "sample": 1 }');
  run('sync', '--dev');
  run('transfer', 'manifest', '--dev');
  const first = read(manifest);
  assert.equal(parseManifest(first).files[key].sha256, digest('sha256', '{"sample":1}'));
  assert.match(run('sync', '--dev'), /Unchanged/);
  assert.match(run('transfer', 'manifest', '--dev'), /unchanged/);
  assert.equal(read(manifest), first);
  write('assets/' + key, '{ "sample": 2 }');
  run('sync', '--dev');
  run('transfer', 'manifest', '--dev');
  const updated = parseManifest(read(manifest));
  assert.equal(updated.revision, 2);
  assert.equal(updated.files[key].md5, digest('md5', '{"sample":2}'));
  assert.ok(!fs.existsSync(path.join(root, 'node_modules/.cache/assets-sync-state.json')));
});

test('three-way comparison handles deletions, unknown digests and concurrent changes', () => {
  const row = text => ({ size: text.length, sha256: digest('sha256', text), md5: digest('md5', text) });
  const base = row('old');
  const a = row('aaa');
  const b = row('bbb');
  assert.equal(classify(a, undefined), 'localOnly');
  assert.equal(classify(a, base, base), 'localChanged');
  assert.equal(classify(base, b, base), 'remoteChanged');
  assert.equal(classify(a, b, base), 'conflict');
  assert.equal(classify(a, a, base), 'same');
  assert.equal(classify(a, b), 'conflict');
  assert.equal(classify(undefined, base, base), 'deletedLocal');
  assert.equal(classify(base, undefined, base), 'deletedRemote');
  assert.equal(classify(undefined, b, base), 'conflict');
  assert.equal(classify(a, undefined, base), 'conflict');
  assert.equal(classify(a, { size: 3 }), 'unverified');
  const key = 'l2d/A/model.json';
  const item = { Path: key, Size: 3, Hashes: { md5: a.md5 } };
  assert.deepEqual(liveFiles([item], { [key]: a })[key], a);
  assert.equal(liveFiles([item], { [key]: b })[key].sha256, undefined);
  assert.throws(() => parseManifest(JSON.stringify({ version: 1, revision: 1, files: { 'l2d/../bad.json': a } })));
});

test('R2 access is read-only, scoped pulls verify downloads and protect local changes', t => {
  if (!process.env.ASSETS_RCLONE_BIN && spawnSync('rclone', ['version'], { windowsHide: true }).error?.code === 'ENOENT') {
    return t.skip('Set ASSETS_RCLONE_BIN to run the rclone integration test.');
  }
  const { root, write, read, run } = fixture(t);
  write('.env.local', 'ASSETS_R2_REMOTE=fixture:bucket/assets');
  write('rclone.conf', '[fixture]\ntype = local\n');
  const dir = 'assets/l2d/GirlsFrontline/A/';
  const entry = dir + 'normal/model_moc/model.model3.json';
  write('src/data/live2d-models.json', JSON.stringify([{ id: 'A', group: 'GirlsFrontline', path: '/' + entry }]));
  write('src/data/spine-models.json', '[]');
  write('bucket/' + entry, 'cloud');
  write('bucket/' + dir + 'destroy/白 色.png', 'image');
  write('bucket/' + dir + '.hidden.json', 'private');
  write('bucket/' + dir + 'normal/same.json', '{}');
  write('bucket/assets/l2d/GirlsFrontline/AB/model.json', 'unrelated');
  write('bucket/assets/spine/B/B.atlas', 'atlas');
  run('transfer', 'pull', '--engine', 'spine');
  assert.equal(read('assets/spine/B/B.atlas'), 'atlas');
  assert.ok(!fs.existsSync(path.join(root, entry)));
  write(entry, 'local');
  write(dir + 'normal/new.moc3', 'new');
  write(dir + 'normal/same.json', '{}');
  const status = run('transfer', 'status', '--group', 'GirlsFrontline');
  assert.match(status, /Remote only \(pull\): 1/);
  assert.match(status, /Local only: 1/);
  assert.match(status, /Different \(protected\): 1/);
  run('transfer', 'pull', '--id', 'A', '--dry-run');
  assert.ok(!fs.existsSync(path.join(root, dir, 'destroy/白 色.png')));
  run('transfer', 'pull', '--group', 'GirlsFrontline');
  assert.equal(read(dir + 'destroy/白 色.png'), 'image');
  assert.equal(read(entry), 'local');
  assert.equal(read('bucket/' + entry), 'cloud');
  assert.ok(!fs.existsSync(path.join(root, dir, '.hidden.json')));
  assert.ok(!fs.existsSync(path.join(root, 'assets/l2d/GirlsFrontline/AB')));
  assert.match(run('transfer', 'pull', '--id', 'A'), /pull: 0 files/);
  assert.throws(() => run('transfer', 'pull', '--id', 'unknown'), /No matching model/);
  assert.throws(() => run('transfer', 'push'), /Unknown asset command/);
  run('transfer', 'manifest');
  assert.ok(!fs.existsSync(path.join(root, 'bucket/assets/manifest.json')));
  assert.ok(!fs.existsSync(path.join(root, 'bucket', dir, 'normal/new.moc3')));
  const local = parseManifest(read('assets/manifest.json'));
  assert.equal(local.files[entry.slice(7)].sha256, digest('sha256', 'local'));
  assert.equal(local.files['l2d/GirlsFrontline/AB/model.json'], undefined);
  assert.ok(local.files['spine/B/B.atlas']);

  const file = dir + 'normal/same.json';
  write('bucket/' + file, 'remote');
  assert.match(run('transfer', 'status', '--refresh'), /Remote changed \(pull --update\): 1/);
  run('transfer', 'pull', '--id', 'A', '--update');
  assert.equal(read(file), 'remote');
  write(file, 'local changed');
  write('bucket/' + file, 'cloud changed');
  run('transfer', 'pull', '--id', 'A', '--update');
  assert.equal(read('bucket/' + file), 'cloud changed');
  assert.equal(read(file), 'local changed');

  const snapshot = manifestText({ 'spine/B/B.atlas': local.files['spine/B/B.atlas'] }, 3);
  write('bucket/assets/manifest.json', snapshot);
  write('bucket/assets/spine/B/B.atlas', 'changed since manifest');
  fs.renameSync(path.join(root, 'assets/spine/B/B.atlas'), path.join(root, 'backup.atlas'));
  assert.throws(() => run('transfer', 'pull', '--engine', 'spine', '--restore'), /Download verification failed/);
  assert.ok(!fs.existsSync(path.join(root, 'assets/spine/B/B.atlas')));
  // A local deletion and a remote edit constitute a conflict, even with --restore.
  assert.match(run('transfer', 'pull', '--engine', 'spine', '--refresh', '--restore'), /Different \(protected\): 1/);
  assert.ok(!fs.existsSync(path.join(root, 'assets/spine/B/B.atlas')));
  write('bucket/assets/spine/B/B.atlas', 'atlas');
  run('transfer', 'pull', '--engine', 'spine', '--restore');
  assert.equal(read('assets/spine/B/B.atlas'), 'atlas');
  run('transfer', 'manifest');
  assert.equal(read('bucket/assets/manifest.json'), snapshot);
});

test('Manifest panel groups costumes and unindexed files and compares the strongest shared checksum', () => {
  const catalog = { live2d: [{ name: 'A', id: 'A', group: 'GirlsFrontline', path: [
    '/assets/l2d/GirlsFrontline/A/normal/model.json', '/assets/l2d/GirlsFrontline/A/destroy/model.json',
  ] }] };
  const dir = 'l2d/GirlsFrontline/A/';
  const md5 = digest('md5', 'a');
  const value = { md5, sha256: digest('sha256', 'a'), size: 1 };
  const local = {
    [dir + 'normal/model.json']: value, [dir + 'normal/old.png']: value,
    [dir + 'destroy/model.json']: value, [dir + 'opaque.png']: value, [dir + 'tiny.png']: { size: 1 },
  };
  const remote = {
    [dir + 'normal/model.json']: { md5, size: 1 },
    [dir + 'destroy/model.json']: { ...value, sha256: digest('sha256', 'b') },
    [dir + 'opaque.png']: { size: 1 }, [dir + 'tiny.png']: { size: 2 },
    'l2d/GirlsFrontline/AB/model.json': value,
  };
  const report = compareManifests({ files: local, revision: 1 }, { files: remote, revision: 1 }, catalog);
  assert.equal(report.rows.length, 2);
  const [row, unknown] = report.rows;
  assert.equal(row.local.files, 5);
  assert.equal(row.remote.files, 4);
  assert.deepEqual(row.differences.map(f => f.status), ['changed', 'localOnly', 'unverified', 'changed']);
  assert.equal(unknown.id, null);
  assert.equal(unknown.name, 'l2d/GirlsFrontline/AB');
  assert.equal(unknown.differences[0].status, 'remoteOnly');
});

test('R2 Standard metrics use UTC cycles, latest bucket samples and separate daily peaks', () => {
  const now = new Date('2026-03-01T09:30:00Z');
  const start = periodStart(now, 31);
  assert.equal(start.toISOString(), '2026-02-28T00:00:00.000Z');
  assert.equal(periodStart(new Date('2028-03-01'), 30).toISOString().slice(0, 10), '2028-02-29');
  assert.equal(periodStart(new Date('2026-01-01'), 2).toISOString().slice(0, 10), '2025-12-02');
  const sample = (bucketName, datetime, payloadSize) => ({
    dimensions: { bucketName, datetime }, max: { payloadSize, metadataSize: 100 },
  });
  const storage = [
    sample('a', '2026-03-01T09:20:00Z', 7_999_999_900),
    sample('a', '2026-03-01T08:00:00Z', 8_499_999_900),
    sample('b', '2026-03-01T09:15:00Z', 1_499_999_900),
    sample('a', '2026-02-28T08:00:00Z', 4_999_999_900),
  ];
  const op = (actionType, requests) => ({ dimensions: { actionType }, sum: { requests } });
  const operations = [op('ListObjects', 10), op('PutObject', 5), op('GetObject', 100), op('HeadObject', 3),
    op('DeleteObject', 20), op('NewAction', 2)];
  const usage = summarizeUsage({ storage, operations }, start, now);
  assert.deepEqual(usage.limits, { storage: 10_000_000_000, threshold: 9_500_000_000, classA: 1_000_000, classB: 10_000_000 });
  assert.equal(usage.storage, 9_500_000_000);
  assert.equal(usage.storage, usage.limits.threshold);
  assert.equal(usage.monthGB, 0.5);
  assert.equal(usage.classA, 15);
  assert.equal(usage.classB, 103);
  assert.equal(usage.unknown, 2);
  assert.equal(summarizeUsage({ storage: [], operations: [] }, start, now).storage, null);
  assert.equal(summarizeUsage({ storage: storage.slice(3), operations }, start, now).storage, null);
  assert.equal(summarizeUsage({ storage: storage.slice(0, 1), operations }, start, now).monthGB, null);
  const truncated = [...storage.slice(0, 3), ...Array(9997).fill(storage[3])];
  const partial = summarizeUsage({ storage: truncated, operations }, start, now);
  assert.equal(partial.storage, usage.storage);
  assert.equal(partial.monthGB, null);
  assert.throws(() => summarizeUsage({ storage, operations: [op('GetObject', -1)] }, start, now));
});

test('R2 operation counts display completed hundredths of a million without rounding up', () => {
  assert.equal(formatOperationUsage(0), '0.00M');
  assert.equal(formatOperationUsage(9_999), '<0.01M');
  assert.equal(formatOperationUsage(10_000), '0.01M');
  assert.equal(formatOperationUsage(17_041), '0.01M');
  assert.equal(formatOperationUsage(999_999), '0.99M');
  assert.equal(formatOperationUsage(1_000_000), '1.00M');
  assert.equal(formatOperationUsage(10_000_000), '10.00M');
});

test('R2 API is local dev only and never treats missing credentials as zero usage', async t => {
  const { root } = fixture(t);
  const oldEnv = process.env;
  process.env = {};
  t.after(() => { process.env = oldEnv; });
  const start = async DEV => {
    let handler;
    iconPipelineDevPlugin(root).configureServer({
      config: { env: { DEV } },
      middlewares: { use(route, fn) { if (route === '/__api/icon-pipeline') handler = fn; } },
    });
    return await listen(t, (req, res) => handler(req, res, () => { res.statusCode = 404; res.end(); })) + '/resources/usage';
  };
  const local = await start(true);
  const headers = { 'Sec-Fetch-Site': 'same-origin' };
  assert.equal((await fetch(local)).status, 403);
  assert.equal((await fetch(local, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await fetch(await start(false), { headers })).status, 403);
  const result = await fetch(local, { headers });
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal((await result.json()).status, 'unconfigured');
});

test('R2 reader deduplicates, expires at cycle boundaries and redacts private errors', async t => {
  const { root, write } = fixture(t);
  const oldEnv = process.env;
  process.env = {};
  t.after(() => { process.env = oldEnv; });
  const id = 'a'.repeat(32);
  write('.env.local', 'CLOUDFLARE_ACCOUNT_ID=' + id + '\nCLOUDFLARE_API_TOKEN=private-test-token\n');
  let now = new Date('2026-11-30T23:59:50Z');
  const requests = [];
  const read = createUsageReader(root, async (url, options) => {
    requests.push({ url, options });
    return Response.json({ data: { viewer: { accounts: [{ storage: [], operations: [] }] } } });
  }, () => now);
  const [result] = await Promise.all([read(), read()]);
  assert.equal(result.status, 'ok');
  assert.equal(result.classA, 0);
  assert.equal(result.unknown, 0);
  assert.equal(JSON.stringify(result).includes(id), false);
  assert.equal(requests[0].url, 'https://api.cloudflare.com/client/v4/graphql');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer private-test-token');
  assert.equal(requests[0].options.redirect, 'error');
  await read();
  assert.equal(requests.length, 1);
  now = new Date('2026-12-01T00:00:01Z');
  await read();
  assert.equal(requests.length, 2);
  assert.equal(JSON.parse(requests[1].options.body).variables.start, '2026-12-01T00:00:00.000Z');
  for (const [status, response] of [
    ['query', Response.json({ errors: [{ message: 'private-test-token' }] })],
    ['denied', Response.json({ errors: [{ message: 'private-test-token', extensions: { code: 'authz' } }] })],
    ['unauthenticated', Response.json({ errors: [{ extensions: { code: 'authn' } }] })],
    ['unauthenticated', new Response('', { status: 401 })],
    ['limited', new Response('', { status: 429 })],
    ['denied', new Response('', { status: 403 })],
    ['failed', new Response('private-test-token')],
  ]) {
    const error = await createUsageReader(root, async () => response)();
    assert.equal(error.status, status);
    assert.equal(JSON.stringify(error).includes('private-test-token'), false);
  }
});

test('Manifest panel only reads both manifests even when the actual files differ', async t => {
  if (!process.env.ASSETS_RCLONE_BIN && spawnSync('rclone', ['version'], { windowsHide: true }).error?.code === 'ENOENT') {
    return t.skip('Set ASSETS_RCLONE_BIN to run the rclone integration test.');
  }
  const { root, write, read } = fixture(t);
  write('rclone.conf', '[fixture]\ntype = local\n');
  const oldEnv = process.env;
  process.env = {
    PATH: oldEnv.PATH, SystemRoot: oldEnv.SystemRoot, TEMP: oldEnv.TEMP,
    ASSETS_RCLONE_BIN: oldEnv.ASSETS_RCLONE_BIN || 'rclone',
    ASSETS_R2_REMOTE: 'fixture:bucket/assets', RCLONE_CONFIG_FIXTURE_TYPE: 'local',
    RCLONE_CONFIG: path.join(root, 'rclone.conf'),
  };
  t.after(() => { process.env = oldEnv; });
  write('src/data/live2d-models.json', JSON.stringify([{ id: 'A', name: 'A', group: 'Other', path: '/assets/l2d/A/model.json' }]));
  write('src/data/spine-models.json', '[]');
  const local = manifestText({ 'l2d/A/model.json': { size: 1, md5: digest('md5', 'x') } }, 2);
  const remote = manifestText({ 'l2d/A/model.json': { size: 1, md5: digest('md5', 'y') } }, 3);
  write('assets/l2d/unlisted/file.json', 'not in manifest');
  write('bucket/assets/l2d/unlisted/other.json', 'also unlisted');
  let handler;
  iconPipelineDevPlugin(root).configureServer({
    config: { env: { DEV: true } },
    middlewares: { use(route, fn) { if (route === '/__api/icon-pipeline') handler = fn; } },
  });
  const origin = await listen(t, (req, res) => handler(req, res, () => { res.statusCode = 404; res.end(); }));
  const compare = () => fetch(origin + '/resources/diff', { headers: { 'Sec-Fetch-Site': 'same-origin' } });
  assert.equal((await fetch(origin + '/resources/diff')).status, 403);
  assert.equal((await fetch(origin + '/resources/push', { method: 'POST' })).status, 404);
  assert.match((await (await compare()).json()).error, /本地清单/);
  write('assets/manifest.json', local);
  assert.match((await (await compare()).json()).error, /R2 清单/);
  write('bucket/assets/manifest.json', remote);
  // The no-token fallback includes files outside assets/ but never infers account-wide requests.
  write('bucket/other/file.txt', 'abc');
  const usage = async () => (await fetch(origin + '/resources/usage', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json();
  const estimate = await usage();
  assert.equal(estimate.status, 'bucket');
  assert.equal(estimate.storage, Buffer.byteLength(remote) + Buffer.byteLength('also unlisted') + 3);
  assert.equal(estimate.classA, undefined);
  assert.equal(estimate.classB, undefined);
  assert.equal(estimate.unknown, undefined);
  write('bucket/other/file.txt', 'changed during cache window');
  assert.deepEqual(await usage(), estimate);
  const id = 'b'.repeat(32);
  write('.env.local', 'CLOUDFLARE_ACCOUNT_ID=' + id + '\nCLOUDFLARE_API_TOKEN=token-one\n');
  let attempts = 0;
  const reader = createUsageReader(root, async () => {
    attempts++;
    if (attempts <= 2) {
      return Response.json({ errors: [{ message: 'not authorized for that account', extensions: { code: 'authz' } }] });
    }
    return Response.json({ data: { viewer: { accounts: [{ storage: [], operations: [] }] } } });
  });
  const degraded = await reader();
  assert.equal(degraded.status, 'bucket');
  assert.equal(degraded.warning, 'denied');
  assert.equal(degraded.classB, undefined);
  assert.equal(JSON.stringify(degraded).includes(id), false);
  write('bucket/other/file.txt', 'new contents');
  assert.deepEqual(await reader(), degraded);
  assert.equal((await reader()).status, 'ok');
  assert.equal((await reader()).status, 'ok');
  assert.equal(attempts, 3);
  write('.env.local', 'CLOUDFLARE_ACCOUNT_ID=' + id + '\nCLOUDFLARE_API_TOKEN=token-two\n');
  await reader();
  assert.equal(attempts, 4);
  const { report } = await (await compare()).json();
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].differences[0].status, 'changed');
  assert.equal(report.local.revision, 2);
  assert.equal(report.remote.revision, 3);
  assert.equal(read('assets/manifest.json'), local);
  assert.equal(read('bucket/assets/manifest.json'), remote);
  assert.ok(!fs.existsSync(path.join(root, 'node_modules/.cache/assets-sync-state.json')));
});

test('incremental batches only select new engine/ID pairs and missing icons', t => {
  const { root, write } = fixture(t);
  const model = {
    id: 'A', name: 'A', group: 'GirlsFrontline',
    path: ['normal', 'destroy'].map(p => '/assets/l2d/GirlsFrontline/A/' + p + '/model_moc/model.json'),
  };
  const catalog = { live2d: [model], spine: [{ id: 'A', group: 'Other', atlasPages: ['A.png'] }] };
  const icon = { kind: 'live2d', id: 'A', index: 4, avatar: 'A.webp', thumb: 'A.webp' };
  write('public/model-icons/avatars/A.webp', 'avatar');
  const plan = (input = {}) => planBatch(root, input, catalog, [icon]);
  assert.deepEqual(plan().counts, { added: 1, missing: 1 });
  assert.deepEqual(plan().issues, { 'live2d:A': 'thumb', 'spine:A': 'added' });
  write('public/model-icons/thumbs/A.webp', 'thumbnail');
  assert.deepEqual(plan().issues, { 'spine:A': 'added' });
  assert.deepEqual(plan().selected, ['spine:0']);
  icon.sourceHash = 'legacy hash';
  model.name = 'Renamed';
  model.rotation = 90;
  write(model.path[1].slice(1), '[]');
  write('assets/l2d/GirlsFrontline/A/texture-bak.png', 'unused');
  assert.deepEqual(plan().selected, ['spine:0']);
  assert.deepEqual(plan({ group: model.group }).selected, []);
  assert.deepEqual(plan({ group: model.group, mode: 'all' }).selected, ['live2d:0']);
  assert.deepEqual(plan({ mode: 'custom', l2d: '0, 0' }).selected, ['live2d:0']);
  assert.throws(() => plan({ mode: 'custom', l2d: '0', group: 'Other' }), /分组/);
  assert.throws(() => plan({ mode: 'custom', spine: '0e1' }), /编号/);
  assert.throws(() => plan({ mode: 'custom' }), /勾选/);
  icon.avatar = 'missing.webp';
  assert.deepEqual(plan().counts, { added: 1, missing: 1 });
  assert.deepEqual(plan({ group: model.group }).issues, { 'live2d:A': 'avatar' });
  icon.thumb = 'missing.webp';
  assert.deepEqual(plan().issues, { 'live2d:A': 'both', 'spine:A': 'added' });
  model.id = 'C';
  assert.deepEqual(plan().counts, { added: 2, missing: 0 });
});

test('raw captures follow stable IDs across display changes and ignore old resource hashes', () => {
  const catalog = { live2d: [{ id: 'B' }, { id: 'A', name: 'Renamed' }], spine: [{ id: 'A' }] };
  const restored = restoreCaptures(catalog, [
    { kind: 'live2d', index: 0, name: 'A', pngFile: 'live.png', fingerprint: 'legacy' },
    { kind: 'live2d', index: 1, id: 'removed', name: 'B', pngFile: 'old.png' },
    { kind: 'spine', index: 0, id: 'A', pngFile: 'spine.png' },
  ]);
  assert.equal(restored.size, 2);
  assert.equal(restored.get('live2d:A').index, 1);
  assert.equal(restored.get('live2d:A').name, 'Renamed');
  assert.equal(restored.get('live2d:A').pngFile, 'live.png');
  assert.equal(restored.get('spine:A').pngFile, 'spine.png');
});

test('review accepts legacy resource hashes but rejects a stale batch, model or capture manifest', async t => {
  const { root, write } = fixture(t);
  const model = { kind: 'spine', index: 0, id: 'A' };
  const captures = JSON.stringify([model]);
  const batch = {
    fingerprint: 'reviewed', captureHash: createHash('sha256').update(captures).digest('hex'), scope: { mode: 'changed' },
    items: [{ ...model, baseKey: 'spine-00-A', sourceHash: 'old' }],
  };
  write('src/data/spine-models.json', JSON.stringify([{ id: 'A', atlasPages: ['A.webp'] }]));
  write('.tmp-model-captures/captures.json', captures);
  write('.tmp-model-captures/review-queues.json', JSON.stringify(batch));
  let handler;
  iconPipelineDevPlugin(root).configureServer({
    config: { env: { DEV: true } },
    middlewares: { use(route, fn) { if (route === '/__api/icon-pipeline') handler = fn; } },
  });
  const origin = await listen(t, handler);
  const status = async () => (await fetch(origin + '/status')).json();
  const save = fingerprint => fetch(origin + '/overrides', {
    method: 'POST', body: JSON.stringify({ fingerprint, overrides: {} }),
  });
  assert.deepEqual((await status()).queues, batch);
  assert.equal((await save('old')).status, 409);
  assert.equal((await save('reviewed')).status, 200);
  write('src/data/spine-models.json', '[{"id":"B"}]');
  const stale = await status();
  assert.equal(stale.queues, null);
  assert.match(stale.batchError, /spine:A/);
  assert.equal((await save('reviewed')).status, 409);
  write('.tmp-model-captures/captures.json', '[]');
  assert.match((await status()).batchError, /截图清单/);
  assert.equal((await save('reviewed')).status, 409);
});

test('pipeline cleanup preserves unrelated reports and R2 backups', async t => {
  const { root, write, read } = fixture(t);
  const cache = '.tmp-model-captures/';
  const generated = ['raw/model.png', 'review-drafts/avatar.webp', 'captures.json', 'review-queues.json', 'review.html'];
  const protectedFiles = ['r2-backup-sample/keep.json', 'baseline.json'];
  for (const file of [...generated, ...protectedFiles]) write(cache + file, file);
  let handler;
  iconPipelineDevPlugin(root).configureServer({
    config: { env: { DEV: true } },
    middlewares: { use(route, fn) { if (route === '/__api/icon-pipeline') handler = fn; } },
  });
  const origin = await listen(t, handler);
  assert.equal((await fetch(origin + '/cleanup', { method: 'POST' })).status, 200);
  for (const file of generated) assert.ok(!fs.existsSync(path.join(root, cache, file)), file);
  for (const file of protectedFiles) assert.equal(read(cache + file), file);
});

test('the dev server serves icons created after startup and leaves backups private', async t => {
  const { root, write } = fixture(t);
  const routes = new Map();
  iconPipelineDevPlugin(root).configureServer({
    config: { env: { DEV: true } },
    middlewares: { use(route, fn) { routes.set(route, fn); } },
  });
  const mount = route => listen(t, (req, res) => routes.get(route)(req, res, () => {
    res.statusCode = 404;
    res.end();
  }));
  const icons = await mount('/model-icons');
  const previews = await mount('/__api/icon-pipeline/files');
  const url = icons + '/avatars/A.webp?v=1';
  assert.equal((await fetch(url)).status, 404);
  write('public/model-icons/avatars/A.webp', 'new');
  const response = await fetch(url);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  assert.equal(await response.text(), 'new');
  write('public/model-icons/avatars/A.webp', 'updated');
  assert.equal(await (await fetch(url)).text(), 'updated');
  write('.tmp-model-captures/raw/test.png', 'raw');
  write('.tmp-model-captures/r2-backup-sample/test.png', 'other');
  assert.equal(await (await fetch(previews + '/raw/test.png')).text(), 'raw');
  assert.equal((await fetch(previews + '/r2-backup-sample/test.png')).status, 404);
});

test('a failed or stopped capture never starts the crop process', async t => {
  const { root, write } = fixture(t);
  write('assets/l2d/A/model.json', '{}');
  write('src/data/live2d-models.json', JSON.stringify([{ id: 'A', group: 'Other', path: '/assets/l2d/A/model.json' }]));
  let handler;
  iconPipelineDevPlugin(root).configureServer({
    config: { env: { DEV: true } },
    middlewares: { use(route, fn) { if (route === '/__api/icon-pipeline') handler = fn; } },
  });
  const origin = await listen(t, handler);
  const post = async (route, data) => fetch(origin + route, { method: 'POST', body: JSON.stringify(data) });
  const finishedJob = async () => {
    for (let n = 0; n < 100; n++) {
      const { job } = await (await fetch(origin + '/status')).json();
      if (job.finishedAt) return job;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail('capture process did not exit');
  };
  const request = { mode: 'all', group: 'Other' };
  const plan = await (await post('/plan', { mode: 'changed' })).json();
  assert.deepEqual(plan.issues, { 'live2d:A': 'added' });
  for (const expectedIds of [[], ['spine:A'], ['live2d:B']]) {
    const stale = await post('/capture', { ...request, expectedIds });
    assert.equal(stale.status, 409);
    assert.match((await stale.json()).error, /清单已变化/);
  }
  write('scripts/capture-model-renders.mjs', 'console.log(JSON.stringify(process.argv.slice(2))); process.exit(1)');
  assert.equal((await post('/capture', request)).status, 200);
  const failed = await finishedJob();
  assert.equal(failed.status, 'error');
  assert.equal(failed.task, 'capture');
  assert.ok(failed.logs.includes('["--l2d","0","--resume"]'));
  assert.equal((await post('/capture', { mode: 'custom', l2d: '0', expectedIds: ['live2d:A'], resume: true })).status, 200);
  const manual = await finishedJob();
  assert.ok(manual.logs.includes('["--l2d","0"]'));
  write('scripts/capture-model-renders.mjs', 'setTimeout(() => {}, 3000)');
  const manifest = '.tmp-model-captures/captures.json';
  write(manifest, JSON.stringify([{ kind: 'live2d', index: 0, id: 'A' }]));
  assert.equal((await post('/capture', request)).status, 200);
  const status = async () => (await fetch(origin + '/status')).json();
  const read = t.mock.method(fs, 'readFileSync');
  const running = await status();
  assert.equal(running.job.status, 'running');
  assert.deepEqual(running.captures, []);
  assert.equal(running.queues, null);
  assert.ok(!read.mock.calls.some(call => call.arguments[0] === path.join(root, manifest)));
  read.mock.restore();
  assert.equal((await post('/kill', {})).status, 200);
  const stopped = await finishedJob();
  assert.equal(stopped.status, 'killed');
  assert.equal(stopped.task, 'capture');
  assert.equal((await status()).captures.length, 1);
  assert.deepEqual(stopped.batch.scope, { ...request, l2d: '', spine: '' });
});

test('capture checkpoint retries temporary locks and keeps the old file on permanent failure', async t => {
  const { root, write, read } = fixture(t);
  const file = 'captures.json';
  const target = path.join(root, file);
  write(file, 'original');
  const rename = fs.promises.rename;
  const failures = ['EPERM', 'EBUSY', 'EACCES'];
  const move = t.mock.method(fs.promises, 'rename', async (temp, dest) => {
    if (dest !== target) return rename(temp, dest);
    assert.equal(read(file), 'original');
    const code = failures.shift();
    if (code) throw Object.assign(new Error(code), { code });
    return rename(temp, dest);
  });
  await writeCaptureFile(target, 'updated');
  assert.equal(move.mock.callCount(), 4);
  assert.equal(read(file), 'updated');
  move.mock.restore();
  const fail = t.mock.method(fs.promises, 'rename', async () => {
    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
  });
  await assert.rejects(writeCaptureFile(target, 'pending'), { code: 'ENOSPC' });
  assert.equal(fail.mock.callCount(), 1);
  assert.equal(read(file), 'updated');
  assert.equal(fs.readFileSync(fail.mock.calls[0].arguments[0], 'utf8'), 'pending');
});
