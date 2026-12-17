import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { modelAssetsDevPlugin } from './model-assets-dev.mjs';
import { classify, parseManifest, liveFiles, digest } from './model-asset-manifest.mjs';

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
  for (const name of ['sync-model-assets.mjs', 'transfer-model-assets.mjs', 'model-asset-paths.mjs', 'model-asset-manifest.mjs']) {
    write('scripts/' + name, fs.readFileSync(path.join(scripts, name)));
  }
  const read = key => fs.readFileSync(path.join(root, key), 'utf8');
  const extraEnv = {};
  const run = (script, ...args) => {
    const result = spawnSync(process.execPath, ['scripts/' + script + '-model-assets.mjs', ...args], {
      cwd: root, encoding: 'utf8', windowsHide: true,
      env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP,
        ASSETS_RCLONE_BIN: process.env.ASSETS_RCLONE_BIN || 'rclone',
        RCLONE_CONFIG: path.join(root, 'rclone.conf'), RCLONE_CONFIG_FIXTURE_TYPE: 'local',
        ...extraEnv,
      },
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    return result.stdout + result.stderr;
  };
  return { root, write, read, run, extraEnv };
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
  run('transfer', 'manifest', '--local');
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

test('three-way comparison handles deletions, unknown digests and concurrent changes', () => {
  const row = text => ({ size: text.length, sha256: digest('sha256', text), md5: digest('md5', text) });
  const base = row('old');
  const a = row('aaa');
  const b = row('bbb');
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

test('rclone local backend: scoped pushes, manifest revisions, conflicts and verified pulls', t => {
  if (!process.env.ASSETS_RCLONE_BIN && spawnSync('rclone', ['version'], { windowsHide: true }).error?.code === 'ENOENT') {
    return t.skip('Set ASSETS_RCLONE_BIN to run the rclone integration test.');
  }
  const { root, write, read, run, extraEnv } = fixture(t);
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
  assert.match(status, /Local only \(push\): 1/);
  assert.match(status, /Different \(protected\): 1/);
  assert.match(status, /Matching files: 1/);
  run('transfer', 'pull', '--id', 'A', '--dry-run');
  assert.ok(!fs.existsSync(path.join(root, dir, 'destroy/白 色.png')));
  run('transfer', 'push', '--group', 'GirlsFrontline', '--dry-run');
  assert.ok(!fs.existsSync(path.join(root, 'bucket', dir, 'normal/new.moc3')));
  assert.ok(!fs.existsSync(path.join(root, 'bucket/assets/manifest.json')));
  run('transfer', 'pull', '--id', 'A');
  // Simulate a client returning success without actually storing the upload.
  const before = read('node_modules/.cache/assets-sync-state.json');
  extraEnv.RCLONE_DRY_RUN = 'true';
  assert.throws(() => run('transfer', 'push', '--id', 'A'), /Manifest not published/);
  delete extraEnv.RCLONE_DRY_RUN;
  assert.ok(!fs.existsSync(path.join(root, 'bucket/assets/manifest.json')));
  assert.equal(read('node_modules/.cache/assets-sync-state.json'), before);
  run('transfer', 'push', '--group', 'GirlsFrontline');
  assert.equal(read('bucket/' + dir + 'normal/new.moc3'), 'new');
  assert.equal(read(dir + 'destroy/白 色.png'), 'image');
  assert.equal(read(entry), 'local');
  assert.equal(read('bucket/' + entry), 'cloud');
  assert.ok(!fs.existsSync(path.join(root, dir, '.hidden.json')));
  assert.ok(!fs.existsSync(path.join(root, 'assets/l2d/GirlsFrontline/AB')));
  assert.match(run('transfer', 'pull', '--id', 'A'), /pull: 0 files/);
  assert.throws(() => run('transfer', 'push', '--id', 'unknown'), /No matching model/);
  const manifest = () => parseManifest(read('bucket/assets/manifest.json'));
  const key = 'l2d/GirlsFrontline/A/normal/new.moc3';
  const file = 'assets/' + key;
  assert.equal(manifest().revision, 1);
  const localManifest = () => parseManifest(read('assets/manifest.json'));
  assert.equal(localManifest().files['l2d/GirlsFrontline/A/normal/model_moc/model.model3.json'].sha256, digest('sha256', 'local'));
  assert.equal(localManifest().files['l2d/GirlsFrontline/AB/model.json'], undefined);
  assert.ok(localManifest().files['spine/B/B.atlas']);
  assert.equal(manifest().files[key].sha256, digest('sha256', 'new'));
  assert.equal(manifest().files['spine/B/B.atlas'].md5, digest('md5', 'atlas'));
  assert.equal(manifest().files['l2d/GirlsFrontline/A/normal/model_moc/model.model3.json'].sha256, undefined);
  write(file, 'edited');
  assert.match(run('transfer', 'status', '--id', 'A'), /Local changed \(push --update\): 1/);
  run('transfer', 'push', '--id', 'A');
  assert.equal(manifest().revision, 1);
  assert.equal(read('bucket/' + file), 'new');
  run('transfer', 'push', '--id', 'A', '--update');
  assert.equal(read('bucket/' + file), 'edited');
  assert.equal(manifest().revision, 2);
  assert.equal(manifest().files[key].sha256, digest('sha256', 'edited'));
  write('bucket/' + file, 'remote');
  assert.match(run('transfer', 'status', '--refresh'), /Remote changed \(pull --update\): 1/);
  run('transfer', 'manifest');
  assert.equal(manifest().files[key].sha256, undefined);
  run('transfer', 'pull', '--id', 'A', '--update');
  assert.equal(read(file), 'remote');
  write(file, 'local changed');
  write('bucket/' + file, 'cloud changed');
  run('transfer', 'push', '--id', 'A', '--update');
  assert.equal(read('bucket/' + file), 'cloud changed');
  assert.equal(read(file), 'local changed');
  // A stale manifest must not cause an unverified download to replace a local file.
  write('bucket/assets/spine/B/B.atlas', 'changed since manifest');
  fs.renameSync(path.join(root, 'assets/spine/B/B.atlas'), path.join(root, 'backup.atlas'));
  assert.throws(() => run('transfer', 'pull', '--engine', 'spine', '--restore'), /Download verification failed/);
  assert.ok(!fs.existsSync(path.join(root, 'assets/spine/B/B.atlas')));
  write(entry, 'cloud');
  write(file, 'cloud changed');
  run('transfer', 'pull', '--refresh', '--restore');
  write('assets/spine/B/B.atlas', 'changed since manifest');
  run('transfer', 'manifest');
  assert.equal(read('assets/manifest.json'), read('bucket/assets/manifest.json'));
});
