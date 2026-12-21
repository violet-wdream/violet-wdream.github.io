import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv, promisify } from 'node:util';

const run = promisify(execFile);
const windows = process.platform === 'win32';

function setting(root, key) {
  if (process.env[key]) return process.env[key];
  const file = path.join(root, '.env.local');
  return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8'))[key] : undefined;
}

// Explicit overrides take precedence even when invalid. Otherwise search PATH
// and conventional install locations without starting a shell or GUI.
function* executables(root, override, names, defaults) {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const paths = [];
  for (const name of override ? [override] : names) {
    if (path.basename(name) !== name) paths.push(path.resolve(root, name));
    else {
      const file = windows && !name.toLowerCase().endsWith('.exe') ? name + '.exe' : name;
      for (const dir of dirs) paths.push(path.resolve(root, dir, file));
    }
  }
  if (!override) paths.push(...defaults);
  for (const file of new Set(paths)) {
    if (windows && /\\WindowsApps\\python3?\.exe$/i.test(file)) continue;
    try {
      if (!fs.statSync(file).isFile()) continue;
      fs.accessSync(file, fs.constants.X_OK);
      yield file;
    } catch { /* Missing or inaccessible installation. */ }
  }
}

export function resolveCaptureBrowser(root = process.cwd()) {
  const defaults = [];
  if (windows) {
    for (const dir of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]) {
      if (!dir) continue;
      defaults.push(path.join(dir, 'Microsoft/Edge/Application/msedge.exe'));
      defaults.push(path.join(dir, 'Google/Chrome/Application/chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    for (const name of ['Microsoft Edge', 'Google Chrome', 'Chromium']) {
      defaults.push(`/Applications/${name}.app/Contents/MacOS/${name}`);
    }
  }
  const names = ['msedge', 'microsoft-edge', 'google-chrome', 'chrome', 'chromium', 'chromium-browser'];
  return executables(root, setting(root, 'CAPTURE_BROWSER_BIN'), names, defaults).next().value ?? null;
}

// Windows Conda installs load NumPy/Pillow DLLs from Library/bin.
function pythonEnv(command) {
  if (!windows) return process.env;
  const dir = path.dirname(command);
  const prefix = ['', 'Library/mingw-w64/bin', 'Library/usr/bin', 'Library/bin', 'Scripts', 'DLLs']
    .map(relative => path.join(dir, relative)).filter(file => fs.existsSync(file));
  const env = { ...process.env };
  delete env.Path;
  env.PATH = [...prefix, process.env.PATH].join(path.delimiter);
  return env;
}

const imports = `
import json, sys
if sys.version_info.major != 3:
    sys.exit(1)
missing = []
try:
    import numpy
except Exception:
    missing.append("numpy")
try:
    from PIL.Image import Resampling
except Exception:
    missing.append("Pillow")
print(json.dumps(missing))
`;

export async function probePython(root = process.cwd()) {
  const names = windows ? ['python', 'python3'] : ['python3', 'python'];
  const defaults = windows ? [] : ['/opt/homebrew/bin/python3', '/usr/local/bin/python3', '/usr/bin/python3'];
  const preferred = setting(root, 'PYTHON_BIN');
  if (windows && !preferred && process.env.LOCALAPPDATA) {
    // The per-user Windows installer can leave Python off PATH.
    const dir = path.join(process.env.LOCALAPPDATA, 'Programs/Python');
    if (fs.existsSync(dir)) {
      for (const file of fs.globSync('Python3*/python.exe', { cwd: dir })) defaults.push(path.join(dir, file));
    }
  }
  const deadline = Date.now() + 3000;
  let first, error;
  for (const command of executables(root, preferred, names, defaults)) {
    const env = pythonEnv(command);
    const timeout = deadline - Date.now();
    if (timeout <= 0) break;
    try {
      const { stdout } = await run(command, ['-B', '-c', imports], {
        env, windowsHide: true, timeout, killSignal: 'SIGKILL',
      });
      const missing = JSON.parse(stdout.trim().split('\n').at(-1));
      if (!Array.isArray(missing) || missing.some(name => !['numpy', 'Pillow'].includes(name))) {
        throw new Error('Unexpected Python probe output');
      }
      const runtime = { command, env, available: true, missing };
      if (!missing.length) return runtime;
      first ??= runtime;
    } catch (err) {
      error = err.killed ? 'timeout' : 'failed';
    }
  }
  return first ?? { command: null, env: process.env, available: false, missing: [], error };
}
