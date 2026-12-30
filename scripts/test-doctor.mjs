import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runtimeErrors } from './doctor.mjs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

// The fixture can resolve the real Vite installation but has its own lock, modules and settings.
function fixture(t) {
  const dir = fs.mkdtempSync(path.resolve('node_modules/.doctor-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  function write(file, text) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  }
  for (const name of ['doctor', 'icon-runtime']) {
    const file = 'scripts/' + name + '.mjs';
    write(file, fs.readFileSync(file));
  }
  write('package.json', JSON.stringify({ engines: pkg.engines, dependencies: { astro: '1' }, devDependencies: { typescript: '1' } }));
  write('package-lock.json', JSON.stringify({ packages: { 'node_modules/astro': { version: '1' } } }));
  const install = () => {
    write('node_modules/astro/package.json', '{"version":"1"}');
    write('node_modules/.bin/' + (process.platform === 'win32' ? 'astro.cmd' : 'astro'), '');
  };
  function run(env = {}, ...args) {
    const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/doctor.mjs', ...args], {
      cwd: dir, encoding: 'utf8', timeout: 15000, windowsHide: true,
      env: {
        SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP,
        PYTHON_BIN: './missing', CAPTURE_BROWSER_BIN: './missing', ASSETS_RCLONE_BIN: './missing',
        ...env,
      },
    });
    return { status, output: stdout + stderr };
  }
  return { dir, write, install, run };
}

test('predev checks prerequisites before running any sync commands', () => {
  assert.match(pkg.scripts.predev, /^node scripts\/doctor\.mjs && node scripts\/sync-model-assets\.mjs/);
  assert.match(pkg.scripts.predev, /acg:sync.*--optional/);
  assert.doesNotMatch(pkg.scripts.predev, /assets:(manifest|pull|status)|rclone/);
  assert.equal(pkg.scripts['assets:pull'], undefined);
  assert.equal(pkg.scripts['assets:manifest'], undefined);
  assert.deepEqual(runtimeErrors(pkg.engines, '22.23.4', '9.6.5', true), []);
  assert.equal(runtimeErrors(pkg.engines, '22.23.3', '9.6.4', true).length, 2);
  assert.match(runtimeErrors(pkg.engines, '24.0.0', '11.0.0', false)[0], /--use-env-proxy/);
});

test('new clone and incomplete install explain the fix without installing packages', t => {
  const { dir, write, run } = fixture(t);
  const fresh = run();
  assert.equal(fresh.status, 1);
  assert.match(fresh.output, /node_modules.*npm run setup.*npm ci/);
  assert.match(fresh.output, /BANGUMI_USERNAME/);
  assert.equal(fs.existsSync(path.join(dir, 'node_modules')), false);
  write('node_modules/.cache/existing.json', '{}');
  const partial = run();
  assert.equal(partial.status, 1);
  assert.match(partial.output, /astro.*npm ci/);
  assert.doesNotMatch(partial.output, /R2|rclone/);
});

test('optional features give actionable advice and do not write config or block dev', t => {
  const { dir, install, run } = fixture(t);
  install();
  const { status, output } = run();
  assert.equal(status, 0, output);
  for (const key of ['.env.local', 'PUBLIC_ASSET_BASE_URL', 'CDN', 'typescript', 'BANGUMI_USERNAME', 'acg:sync',
    'CAPTURE_BROWSER_BIN', 'PYTHON_BIN', 'pip install -r requirements.txt']) {
    assert.ok(output.includes(key), output);
  }
  assert.equal(fs.existsSync(path.join(dir, '.env.local')), false);
});

test('bad Vite mode blocks startup, a shell override works, private settings stay private', t => {
  const { install, write, run } = fixture(t);
  install();
  write('.env.local', [
    'PUBLIC_ASSET_DEV_MODE=broken', 'PUBLIC_ASSET_BASE_URL=https://secret-value.example/assets',
    'ASSETS_R2_REMOTE=secret-value', 'BANGUMI_USERNAME=https://secret-value.example',
    'CLOUDFLARE_API_TOKEN=secret-value', 'CLOUDFLARE_ACCOUNT_ID=secret-value', 'R2_BILLING_DAY=42',
  ].join('\n'));
  const broken = run();
  assert.equal(broken.status, 1);
  assert.match(broken.output, /PUBLIC_ASSET_DEV_MODE.*auto/);
  assert.doesNotMatch(broken.output, /secret-value/);
  const { status, output } = run({ PUBLIC_ASSET_DEV_MODE: 'local', BANGUMI_USERNAME: 'valid_user' });
  assert.equal(status, 0, output);
  assert.match(output, /PUBLIC_ASSET_DEV_MODE=auto/);
  assert.doesNotMatch(output, /R2|rclone|CLOUDFLARE/);
  assert.doesNotMatch(output, /secret-value|BANGUMI_USERNAME/);
});

test('setup installs only on a fresh clone and preserves existing configuration and local caches', t => {
  const { dir, write, run } = fixture(t);
  const file = path.join(dir, '.env.local');
  write('.env.example', 'BANGUMI_USERNAME=');
  // Stand in for npm without hitting a registry or replacing real dependencies.
  write('npm.cjs', [
    "const fs = require('node:fs');",
    "require('node:assert/strict').deepEqual(process.argv.slice(2), ['ci', '--include=dev']);",
    "fs.mkdirSync('node_modules/astro', {recursive:true});",
    "fs.mkdirSync('node_modules/.bin');",
    "fs.writeFileSync('node_modules/astro/package.json', JSON.stringify({version:'1'}));",
    "fs.writeFileSync('node_modules/.bin/' + (process.platform === 'win32' ? 'astro.cmd' : 'astro'), '');",
  ].join('\n'));
  const setup = run({ npm_execpath: path.join(dir, 'npm.cjs') }, '--setup');
  assert.equal(setup.status, 0, setup.output);
  assert.equal(fs.readFileSync(file, 'utf8'), 'BANGUMI_USERNAME=');
  write('node_modules/.cache/existing.json', 'keep');
  write('.env.local', 'BANGUMI_USERNAME=existing');
  assert.equal(run({}, '--setup').status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), 'BANGUMI_USERNAME=existing');
  assert.equal(fs.readFileSync(path.join(dir, 'node_modules/.cache/existing.json'), 'utf8'), 'keep');
});
