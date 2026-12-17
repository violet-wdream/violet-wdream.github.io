import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { modelAssetsDevPlugin } from './model-assets-dev.mjs';
import { iconPipelineDevPlugin } from './icon-pipeline-vite-plugin.mjs';
import { compareManifests } from './pipeline-resource-report.mjs';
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
  let requests = 0;
  const cdn = await listen(t, (req, res) => {
    requests++;
    assert.equal(req.headers.cookie, undefined);
    assert.equal(req.headers.authorization, undefined);
    if (req.url.includes('absent')) res.statusCode = 404;
    res.end(req.url);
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
  assert.equal(await response.text(), '/assets' + file);
  assert.equal(response.headers.get('x-asset-source'), 'cdn');
  write('assets' + file, 'local');
  assert.equal(await (await fetch(auto + file)).text(), 'local');
  assert.equal((await fetch(auto + '/spine/A/absent.png')).status, 404);
  assert.equal((await fetch(auto + '/l2d/A/%2e%2e%2fsecret.json')).status, 404);
  assert.equal((await fetch(await start('local') + '/spine/A/test.atlas')).status, 404);
  assert.equal((await fetch(await start('remote') + file, { method: 'HEAD' })).headers.get('x-asset-source'), 'cdn');
  assert.equal(requests, 3);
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

test('Step 05 groups costumes and unindexed files and compares the strongest shared checksum', () => {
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

test('Step 05 only reads both manifests even when the actual files differ', async t => {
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
  const { report } = await (await compare()).json();
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].differences[0].status, 'changed');
  assert.equal(report.local.revision, 2);
  assert.equal(report.remote.revision, 3);
  assert.equal(read('assets/manifest.json'), local);
  assert.equal(read('bucket/assets/manifest.json'), remote);
  assert.ok(!fs.existsSync(path.join(root, 'node_modules/.cache/assets-sync-state.json')));
});
