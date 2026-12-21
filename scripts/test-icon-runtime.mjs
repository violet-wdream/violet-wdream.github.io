import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { probePython, resolveCaptureBrowser } from './icon-runtime.mjs';

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'icon runtime '));
  for (const key of ['PYTHON_BIN', 'PYTHONPATH', 'CAPTURE_BROWSER_BIN', 'PATH']) {
    const value = process.env[key];
    t.after(() => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
  delete process.env.PYTHON_BIN;
  delete process.env.CAPTURE_BROWSER_BIN;
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('browser discovery honors process overrides, .env.local, then PATH without running the browser', t => {
  const root = fixture(t);
  const browser = path.join(root, process.platform === 'win32' ? 'chrome.exe' : 'chrome');
  fs.writeFileSync(browser, '', { mode: 0o755 });
  process.env.PATH = root;
  assert.equal(resolveCaptureBrowser(root), browser);
  fs.writeFileSync(path.join(root, '.env.local'), 'CAPTURE_BROWSER_BIN=./missing');
  assert.equal(resolveCaptureBrowser(root), null);
  process.env.CAPTURE_BROWSER_BIN = process.execPath;
  assert.equal(resolveCaptureBrowser(root), process.execPath);
});

test('a missing or invalid Python override is not silently replaced by another interpreter', async t => {
  const root = fixture(t);
  fs.writeFileSync(path.join(root, '.env.local'), 'PYTHON_BIN=./missing');
  assert.equal((await probePython(root)).available, false);
  process.env.PYTHON_BIN = process.execPath;
  const result = await probePython(root);
  assert.equal(result.available, false);
  assert.equal(result.error, 'failed');
});

test('Python package checks report failed imports by pip name and do not write bytecode', async t => {
  const root = fixture(t);
  const python = await probePython(root);
  if (!python.available) return t.skip('Requires a local Python 3 interpreter');
  process.env.PYTHON_BIN = python.command;
  process.env.PYTHONPATH = root;
  fs.writeFileSync(path.join(root, 'numpy.py'), 'raise ImportError()');
  fs.writeFileSync(path.join(root, 'PIL.py'), 'raise ImportError()');
  const result = await probePython(root);
  assert.equal(result.available, true);
  assert.deepEqual(result.missing, ['numpy', 'Pillow']);
  assert.equal(fs.existsSync(path.join(root, '__pycache__')), false);
});
