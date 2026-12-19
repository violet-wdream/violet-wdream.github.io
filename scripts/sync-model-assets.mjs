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

function toAssetUrl(filePath) {
  return '/' + path.relative(root, filePath).replaceAll('\\', '/');
}

function inferGroup(assetUrl) {
  if (/\/Azurlane\//i.test(assetUrl)) return 'Azurlane';
  if (/\/GirlsFrontline\//i.test(assetUrl)) return 'GirlsFrontline';
  if (/\/Arknights\//i.test(assetUrl)) return 'Arknights';
  return 'Other';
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
  const atlasPages = [];
  let incomplete = false;
  let width = 0;
  let height = 0;

  function add(base, ref, required = false) {
    const file = path.resolve(base, ref);
    if (!file.startsWith(assets + path.sep)) throw new Error('Outside assets: ' + file);
    if (!required && !fs.existsSync(file)) {
      incomplete = true;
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
      const filename = page.split(/\r?\n/, 1)[0].trim();
      texture(path.dirname(atlas), filename);
      atlasPages.push(filename);
    }
  }
  if (!width || !height) throw new Error('Missing textures: ' + (model.id ?? model.name));
  const sizeBytes = [...files].reduce((sum, file) => sum + fs.statSync(file).size, 0);
  return { incomplete, resolution: `${width}x${height}`, sizeBytes, atlasPages };
}

function isLive2DModelJson(filePath, urlPath) {
  const lower = urlPath.toLowerCase();
  if (/(\.cdi3|\.vtube|\.physics\d*|\.pose\d*|\.motion\d*|\.exp\d*|\.userdata\d*|\.display\d*)\.json$/i.test(lower)) {
    return false;
  }
  if (/(\.model3?\.json|\/model\.json)$/i.test(lower)) return true;
  // Support Cubism 2 custom names (e.g. /assets/l2d/Violet/14.json) at top level of a model dir
  if (/(?:motions|expressions)\//i.test(lower)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const refs = parsed?.FileReferences ?? parsed;
    return Boolean((refs?.Moc || refs?.model) && Array.isArray(refs?.Textures ?? refs?.textures));
  } catch {
    return false;
  }
}

function parseLive2DCandidateKey(urlPath) {
  // Expected: /assets/l2d/<subpath...>
  const sub = urlPath.replace(/^\/assets\/l2d\//i, '');
  const parts = sub.split('/');
  if (parts.length < 2) return null; // Ignore root-level files like /assets/l2d/example.model3.json

  if (parts[0].toLowerCase() === 'girlsfrontline' && parts.length >= 3) {
    const charName = parts[1];
    const formMatch = sub.match(/\/(normal|destroy)\//i);
    if (formMatch) {
      return {
        groupKey: `gfl:${charName.toLowerCase()}`,
        id: charName,
        group: 'GirlsFrontline',
        variantOrder: formMatch[1].toLowerCase() === 'normal' ? 0 : 1,
      };
    }
  }

  const group = inferGroup(urlPath);
  // Skip generic "model_moc" subfolder names when deriving the model id
  let dirIdx = parts.length - 2;
  if (parts[dirIdx].toLowerCase() === 'model_moc' && dirIdx > 1) dirIdx--;
  const id = parts[dirIdx];
  const groupDir = '/assets/l2d/' + parts.slice(0, dirIdx + 1).join('/');
  return {
    groupKey: `${group.toLowerCase()}:${groupDir.toLowerCase()}`,
    id,
    group,
    variantOrder: 0,
  };
}

function discoverLive2D(models, l2dFiles) {
  const existingIds = new Set(models.map((m) => String(m.id ?? m.name).toLowerCase()));
  const coveredDirs = new Set();

  for (const m of models) {
    for (const p of [m.path].flat()) {
      const lowerDir = path.posix.dirname(p).toLowerCase();
      coveredDirs.add(lowerDir);
      // Treat the character root dir as covered for GirlsFrontline multi-form / nested model_moc layouts
      const gflMatch = p.match(/^(\/assets\/l2d\/GirlsFrontline\/[^/]+)\//i);
      if (gflMatch) coveredDirs.add(gflMatch[1].toLowerCase());
    }
  }

  const pendingGroups = new Map();
  for (const filePath of l2dFiles) {
    if (!filePath.toLowerCase().endsWith('.json')) continue;
    const urlPath = toAssetUrl(filePath);
    const urlDir = path.posix.dirname(urlPath).toLowerCase();
    if (coveredDirs.has(urlDir)) continue;
    const gflMatch = urlPath.match(/^(\/assets\/l2d\/GirlsFrontline\/[^/]+)\//i);
    if (gflMatch && coveredDirs.has(gflMatch[1].toLowerCase())) continue;
    if (!isLive2DModelJson(filePath, urlPath)) continue;

    const info = parseLive2DCandidateKey(urlPath);
    if (!info) continue;

    // Validate model file + textures exist before registering
    try {
      measureModel({ id: info.id, path: urlPath });
    } catch (err) {
      console.warn(`[assets] Skipping incomplete Live2D candidate ${urlPath}: ${err.message}`);
      continue;
    }

    if (!pendingGroups.has(info.groupKey)) {
      pendingGroups.set(info.groupKey, { id: info.id, group: info.group, variants: [] });
    }
    pendingGroups.get(info.groupKey).variants.push({ order: info.variantOrder, url: urlPath });
  }

  const added = [];
  const sorted = [...pendingGroups.values()].sort((a, b) => a.id.localeCompare(b.id));
  for (const item of sorted) {
    item.variants.sort((a, b) => a.order - b.order || a.url.localeCompare(b.url));
    const urls = item.variants.map((v) => v.url);
    let finalId = item.id;
    let suffix = 2;
    while (existingIds.has(finalId.toLowerCase())) {
      finalId = `${item.id}_${suffix++}`;
    }
    existingIds.add(finalId.toLowerCase());
    const entry = {
      id: finalId,
      name: finalId,
      group: item.group,
      path: urls.length === 1 ? urls[0] : urls,
    };
    models.push(entry);
    added.push(finalId);
  }
  return added;
}

function detectSpineVersion(skeletonPath, isJson) {
  try {
    if (isJson) {
      const parsed = JSON.parse(fs.readFileSync(skeletonPath, 'utf8'));
      const ver = String(parsed?.skeleton?.spine || '').trim();
      return /^\d+\.\d+/.test(ver) ? ver : null;
    }
    const fd = fs.openSync(skeletonPath, 'r');
    try {
      const buf = Buffer.alloc(256);
      const bytesRead = fs.readSync(fd, buf, 0, 256, 0);
      const ascii = buf.subarray(0, bytesRead).toString('latin1');
      const m = ascii.match(/([2-4]\.\d+\.\d+)/);
      return m ? m[1] : null;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

function detectSpinePma(atlasPath, version) {
  try {
    const head = fs.readFileSync(atlasPath, 'utf8').slice(0, 512);
    const m = head.match(/\bpma\s*:\s*(true|false)/i);
    if (m) return m[1].toLowerCase() === 'true';
  } catch {}
  return !String(version).startsWith('3.8.75');
}

function discoverSpine(models, spineFiles) {
  const existingIds = new Set(models.map((m) => String(m.id ?? m.name).toLowerCase()));
  const coveredDirs = new Set(
    models.map((m) => path.posix.dirname(m.atlas ?? m.skel ?? m.json).toLowerCase())
  );

  const byDir = new Map();
  for (const filePath of spineFiles) {
    const dir = path.dirname(filePath);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(filePath);
  }

  const added = [];
  for (const [dir, files] of [...byDir.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const dirUrl = toAssetUrl(dir).toLowerCase();
    if (coveredDirs.has(dirUrl)) continue;

    const atlasFiles = files.filter((f) => /\.atlas$/i.test(f));
    if (!atlasFiles.length) continue;

    for (const atlasFile of atlasFiles) {
      const stem = path.basename(atlasFile, path.extname(atlasFile));
      const skelFile =
        files.find((f) => path.basename(f).toLowerCase() === `${stem.toLowerCase()}.skel`) ||
        files.find((f) => /\.skel$/i.test(f));
      const jsonFile =
        files.find((f) => path.basename(f).toLowerCase() === `${stem.toLowerCase()}.json`) ||
        files.find((f) => /\.json$/i.test(f));

      const skeletonFile = skelFile || jsonFile;
      if (!skeletonFile) continue;

      const isJson = !skelFile;
      const version = detectSpineVersion(skeletonFile, isJson);
      if (!version) {
        console.warn(`[assets] Skipping Spine candidate without readable version: ${toAssetUrl(skeletonFile)}`);
        continue;
      }

      const atlasUrl = toAssetUrl(atlasFile);
      const skelUrl = toAssetUrl(skeletonFile);
      const bgFile = files.find((f) => /^background\.png$/i.test(path.basename(f)));

      const baseId = atlasFiles.length === 1 ? path.basename(dir) : stem;
      let finalId = baseId;
      let suffix = 2;
      while (existingIds.has(finalId.toLowerCase())) {
        finalId = `${baseId}_${suffix++}`;
      }

      const candidate = {
        id: finalId,
        name: finalId,
        group: inferGroup(atlasUrl),
        version,
        ...(isJson ? { json: skelUrl } : { skel: skelUrl }),
        atlas: atlasUrl,
        ...(bgFile ? { background: toAssetUrl(bgFile) } : {}),
        pma: detectSpinePma(atlasFile, version),
      };

      try {
        measureModel(candidate);
      } catch (err) {
        console.warn(`[assets] Skipping incomplete Spine candidate ${atlasUrl}: ${err.message}`);
        continue;
      }

      existingIds.add(finalId.toLowerCase());
      models.push(candidate);
      added.push(finalId);
    }
  }
  return added;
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

function prepareIndex(file, kind, discoveredFiles) {
  const original = fs.readFileSync(file, 'utf8');
  const models = JSON.parse(original);
  const added = kind === 'live2d'
    ? discoverLive2D(models, discoveredFiles)
    : discoverSpine(models, discoveredFiles);
  if (added.length) {
    console.log(`[assets] Added ${added.length} new ${kind} model(s): ${added.join(', ')}`);
  }
  const unavailable = [];
  for (const model of models) {
    try {
      const { incomplete, resolution, sizeBytes, atlasPages } = measureModel(model);
      // Don't replace complete catalog values with totals from a partial download.
      if (incomplete && model.sizeBytes != null && model.resolution) continue;
      Object.assign(model, { resolution, sizeBytes });
      if (kind === 'spine') model.atlasPages = atlasPages;
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
      unavailable.push(model.id ?? model.name);
    }
  }
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const output = JSON.stringify(models, null, 2).replaceAll('\n', eol) + (original.endsWith('\n') ? eol : '');
  return { file, original, output, count: models.length, unavailable };
}

function reportUnavailable(ids) {
  if (!ids.length) return;
  const shown = dev ? ids.slice(0, 8) : ids;
  console.warn(`[assets] Kept catalog metadata for ${ids.length} models missing local files: ${shown.join(', ')}${shown.length < ids.length ? ', …' : ''}`);
}

function syncAssets() {
  if (!fs.existsSync(assets)) {
    console.log('[assets] No local assets/ directory, using existing indexes.');
    return;
  }
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start) + ' ms';
  const indexes = [
    { kind: 'live2d', file: path.join(root, 'src', 'data', 'live2d-models.json') },
    { kind: 'spine', file: path.join(root, 'src', 'data', 'spine-models.json') },
  ];
  const cache = readCache();
  const previous = cache.files ?? {};
  const current = {};
  const l2dRoot = path.join(assets, 'l2d') + path.sep;
  const spineRoot = path.join(assets, 'spine') + path.sep;
  const manifest = path.join(assets, 'manifest.json');
  const l2dFiles = [];
  const spineFiles = [];
  let checked = 0;
  let changed = 0;
  let saved = 0;
  // Track non-JSON files too: textures, sounds and atlas pages affect the indexes.
  for (const item of fs.readdirSync(assets, { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue;
    const file = path.join(item.parentPath, item.name);
    if (file === manifest) continue;
    if (file.startsWith(l2dRoot)) l2dFiles.push(file);
    else if (file.startsWith(spineRoot)) spineFiles.push(file);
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
  for (const { file } of indexes) current[file] = stamp(file);
  const keys = Object.keys(current);
  if (keys.length === Object.keys(previous).length && keys.every(key => current[key] === previous[key])) {
    reportUnavailable(cache.unavailable ?? []);
    console.log(`[assets] Unchanged, skipping sync (${elapsed()}).`);
    return;
  }

  // Validate both catalogs before writing either, including on partial local checkouts.
  const prepared = indexes.map(({ kind, file }) =>
    prepareIndex(file, kind, kind === 'live2d' ? l2dFiles : spineFiles)
  );
  const unavailable = prepared.flatMap(index => index.unavailable);
  reportUnavailable(unavailable);
  for (const { file, original, output, count } of prepared) {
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
  writeAtomic(cacheFile, JSON.stringify({ script: stamp(fileURLToPath(import.meta.url)), files: current, unavailable }));
  console.log(`[assets] JSON checked: ${checked}, compacted: ${changed}, bytes saved: ${saved} (${elapsed()}).`);
}

try {
  syncAssets();
} catch (error) {
  if (!dev) throw error;
  console.warn('[assets] Sync failed, continuing dev startup:', error.message);
}
