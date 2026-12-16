import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const assets = path.join(root, 'assets');
const cacheFile = path.join(root, 'node_modules', '.cache', 'model-assets.json');
const dev = process.argv.includes('--dev');
const missing = new Set();

function writeAtomic(file, data) {
  const temp = file + '.tmp-' + process.pid;
  fs.writeFileSync(temp, data, { flag: 'wx' });
  fs.renameSync(temp, file);
}

// Strip only JSON whitespace. Preserve the original spelling of numbers, escapes and strings.
function compactJson(file) {
  const data = fs.readFileSync(file);
  JSON.parse(data.toString('utf8'));
  let inString = false;
  let end = 0;
  for (let i = 0; i < data.length; i++) {
    const byte = data[i];
    if (!inString && (byte === 32 || byte === 9 || byte === 10 || byte === 13)) continue;
    data[end++] = byte;
    if (byte === 34) inString = !inString;
    else if (inString && byte === 92) data[end++] = data[++i];
  }
  if (end !== data.length) {
    const output = data.subarray(0, end);
    JSON.parse(output.toString('utf8'));
    writeAtomic(file, output);
  }
  return data.length - end;
}

function pngSize(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(24);
    if (fs.readSync(fd, header) !== 24 || header.toString('ascii', 1, 4) !== 'PNG' ||
        header.toString('ascii', 12, 16) !== 'IHDR') throw new Error('Expected PNG texture: ' + file);
    return [header.readUInt32BE(16), header.readUInt32BE(20)];
  } finally {
    fs.closeSync(fd);
  }
}

function measureModel(model) {
  const files = new Set();
  let width = 0;
  let height = 0;

  function add(base, ref, required = false) {
    const file = path.resolve(base, ref);
    if (!file.startsWith(assets + path.sep)) throw new Error('Outside assets: ' + file);
    if (!required && !fs.existsSync(file)) {
      missing.add(path.relative(root, file));
      return;
    }
    files.add(file);
    return file;
  }
  const entry = (url) => add(root, '.' + url, true);
  function texture(base, ref) {
    const [w, h] = pngSize(add(base, ref, true));
    if (w * h > width * height) [width, height] = [w, h];
  }

  if (model.path) {
    for (const url of [model.path].flat()) {
      const file = entry(url);
      const base = path.dirname(file);
      const settings = JSON.parse(fs.readFileSync(file, 'utf8'));
      const refs = settings.FileReferences ?? settings;
      add(base, refs.Moc ?? refs.model, true);
      for (const ref of refs.Textures ?? refs.textures) texture(base, ref);
      for (const ref of [refs.Physics ?? refs.physics, refs.Pose ?? refs.pose, refs.DisplayInfo, refs.UserData]) {
        if (ref) add(base, ref);
      }
      const motions = Object.values(refs.Motions ?? refs.motions ?? {}).flat();
      for (const action of [...motions, ...(refs.Expressions ?? refs.expressions ?? [])]) {
        add(base, action.File ?? action.file);
        const sound = action.Sound ?? action.sound;
        if (sound) add(base, sound);
      }
    }
  } else {
    entry(model.skel ?? model.json);
    if (model.background) entry(model.background);
    const atlas = entry(model.atlas);
    // Each Spine atlas page starts with its texture filename after a blank line.
    for (const page of fs.readFileSync(atlas, 'utf8').trim().split(/\r?\n\s*\r?\n/)) {
      texture(path.dirname(atlas), page.split(/\r?\n/, 1)[0].trim());
    }
  }
  if (!width || !height) throw new Error('Missing textures: ' + model.id);
  const sizeBytes = [...files].reduce((sum, file) => sum + fs.statSync(file).size, 0);
  return { resolution: `${width}x${height}`, sizeBytes };
}

function stamp(file) {
  const { size, mtimeMs, ctimeMs } = fs.statSync(file);
  return `${size}:${mtimeMs}:${ctimeMs}`;
}

function readCache() {
  if (!dev) return {};
  try {
    const cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    return cache?.script === stamp(fileURLToPath(import.meta.url)) ? cache : {};
  } catch {
    return {}; // Missing or invalid cache: perform a full sync.
  }
}

function prepareIndex(file) {
  const original = fs.readFileSync(file, 'utf8');
  const models = JSON.parse(original);
  for (const model of models) Object.assign(model, measureModel(model));
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const output = JSON.stringify(models, null, 2).replaceAll('\n', eol) + (original.endsWith('\n') ? eol : '');
  return { file, original, output, count: models.length };
}

function syncAssets() {
  if (dev && !fs.existsSync(assets)) {
    console.log('[assets] No local assets/ directory, using existing indexes.');
    return;
  }
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start) + ' ms';
  const indexes = ['live2d', 'spine'].map(kind => path.join(root, 'src', 'data', kind + '-models.json'));
  const previous = readCache();
  const current = { script: stamp(fileURLToPath(import.meta.url)) };
  let checked = 0;
  let changed = 0;
  let saved = 0;
  // Track non-JSON files too: textures, sounds and atlas pages affect the indexes.
  for (const item of fs.readdirSync(assets, { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue;
    const file = path.join(item.parentPath, item.name);
    current[file] = stamp(file);
    if (previous[file] === current[file] || !/\.json$/i.test(item.name)) continue;
    const delta = compactJson(file);
    checked++;
    if (delta) {
      current[file] = stamp(file);
      changed++;
      saved += delta;
    }
  }
  for (const file of indexes) current[file] = stamp(file);
  const keys = Object.keys(current);
  if (keys.length === Object.keys(previous).length && keys.every(key => current[key] === previous[key])) {
    console.log(`[assets] Unchanged, skipping sync (${elapsed()}).`);
    return;
  }

  // Validate both catalogs before writing either, including on partial local checkouts.
  for (const { file, original, output, count } of indexes.map(prepareIndex)) {
    if (original !== output) {
      writeAtomic(file, output);
      current[file] = stamp(file);
    }
    console.log(`[assets] ${path.basename(file)}: ${count} models`);
  }
  if (missing.size) {
    console.warn('[assets] Excluded missing references:', missing.size,
      dev ? '(run npm run assets:sync for details)' : [...missing].join('\n'));
  }
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  writeAtomic(cacheFile, JSON.stringify(current));
  console.log(`[assets] JSON checked: ${checked}, compacted: ${changed}, bytes saved: ${saved} (${elapsed()}).`);
}

try {
  syncAssets();
} catch (error) {
  if (!dev) throw error;
  console.warn('[assets] Sync failed, continuing dev startup:', error.message);
}
