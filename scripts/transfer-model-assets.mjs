import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs, parseEnv } from 'node:util';
import {
  classify, digest, hashFile, liveFiles, loadState, localFiles, manifestText, matches, parseManifest, saveLocalManifest, saveState,
} from './model-asset-manifest.mjs';
import { modelAssetType } from './model-asset-paths.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = path.join(root, 'assets');

function readConfig() {
  const envFile = path.join(root, '.env.local');
  const env = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {};
  const remote = (process.env.ASSETS_R2_REMOTE || env.ASSETS_R2_REMOTE || '').replace(/\/+$/, '');
  if (!/^[\w][\w.-]+:[\w][\w.-]*\/assets$/.test(remote)) {
    throw new Error('Set ASSETS_R2_REMOTE=remote:bucket/assets in .env.local (see .env.example).');
  }
  const bin = process.env.ASSETS_RCLONE_BIN || env.ASSETS_RCLONE_BIN || 'rclone';
  return { remote, bin };
}

function rclone(bin, args, input, optional = false) {
  const result = spawnSync(bin, args, {
    cwd: root, input, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    stdio: [input ? 'pipe' : 'ignore', 'pipe', optional ? 'pipe' : 'inherit'],
  });
  if (result.error?.code === 'ENOENT') throw new Error('Install rclone or set ASSETS_RCLONE_BIN in .env.local.');
  if (result.error) throw result.error;
  // rclone codes 3 and 4 are the only "not found" results. Never treat auth errors as empty.
  if (optional && [3, 4].includes(result.status)) return null;
  if (optional && result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) throw new Error(`rclone ${args[0]} failed (exit ${result.status}).`);
  return result.stdout;
}

function directories({ id, group, engine }) {
  const engines = { live2d: 'l2d', spine: 'spine' };
  if (engine && !Object.hasOwn(engines, engine)) throw new Error('Use --engine live2d or --engine spine.');
  const kinds = engine ? [engine] : Object.keys(engines);
  if (!id && !group) return kinds.map(kind => engines[kind] + '/');

  const dirs = new Set();
  let matched = 0;
  for (const kind of kinds) {
    const file = path.join(root, 'src/data', kind + '-models.json');
    for (const model of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      if ((id && model.id !== id) || (group && model.group !== group)) continue;
      matched++;
      const urls = kind === 'live2d' ? [model.path].flat() :
        [model.atlas, model.skel ?? model.json, model.background].filter(Boolean);
      for (const url of urls) {
        const key = url.replace(/^\/assets\//, '');
        if (!modelAssetType(key)) throw new Error('Invalid catalog path: ' + url);
        // Include both forms and sibling motion/texture directories of nested GFL exports.
        const gfl = key.match(/^l2d\/GirlsFrontline\/[^/]+\//i);
        const dir = gfl?.[0] ?? path.posix.dirname(key) + '/';
        if (dir === engines[kind] + '/') throw new Error('Expected a model directory: ' + url);
        dirs.add(dir);
      }
    }
  }
  if (!dirs.size) throw new Error('No matching model. Check --id, --group and --engine.');
  if (id && matched > 1) throw new Error('Ambiguous model ID. Specify --engine.');
  return [...dirs];
}

function readManifest({ bin, remote }) {
  const key = remote + '/manifest.json';
  const raw = rclone(bin, ['cat', key, '--retries', '1'], null, true);
  if (raw !== '') return raw;
  // On S3 a missing key can look like an empty virtual directory (exit code 0).
  const stat = rclone(bin, ['lsjson', key, '--stat', '--no-mimetype', '--no-modtime'], null, true);
  if (stat === null || JSON.parse(stat).IsDir) return null;
  throw new Error('Empty or concurrently created manifest.json. Check the object and retry.');
}

function scan({ bin, remote }, previous) {
  const args = ['lsjson', remote, '--recursive', '--files-only', '--no-modtime', '--no-mimetype', '--hash-type', 'md5'];
  return liveFiles(JSON.parse(rclone(bin, args)), previous);
}

function condition(md5) {
  return ['--header-upload', md5 ? `If-Match: "${md5}"` : 'If-None-Match: *', '--retries', '1'];
}

// One small, single-part PUT. R2's ETag for our manifest is the MD5 of the exact JSON bytes.
function publish(config, previous, raw) {
  if (readManifest(config) !== previous) throw new Error('Concurrent manifest update. Retry push.');
  const { bin, remote } = config;
  rclone(bin, ['rcat', remote + '/manifest.json', '--no-check-dest', '--size', String(Buffer.byteLength(raw)),
    '--s3-upload-cutoff', '200Mi', ...condition(previous === null ? null : digest('md5', previous))], raw);
  if (readManifest(config) !== raw) throw new Error('Manifest read-back mismatch. Check assets:status -- --refresh.');
}

function upload(config, files, cloud) {
  const { bin, remote } = config;
  const added = files.filter(key => !cloud[key]);
  if (added.length) {
    rclone(bin, ['copy', local, remote, '--ignore-existing', '--files-from-raw', '-', ...condition(null)],
      added.join('\n') + '\n');
  }
  for (const key of files) {
    if (!cloud[key]) continue;
    if (!cloud[key].md5) throw new Error('Cannot conditionally update: ' + key);
    rclone(bin, ['copyto', path.join(local, key), remote + '/' + key, '--no-check-dest', ...condition(cloud[key].md5)]);
  }
}

// Download into a private staging directory and check every hash before touching local models.
function download({ bin, remote }, files, disk, cloud, state) {
  const staging = path.join(root, 'node_modules', '.cache');
  fs.mkdirSync(staging, { recursive: true });
  const temp = fs.mkdtempSync(path.join(staging, 'assets-pull-'));
  try {
    rclone(bin, ['copy', remote, temp, '--files-from-raw', '-'], files.join('\n') + '\n');
    for (const key of files) {
      const downloaded = hashFile(path.join(temp, key), null, true);
      if (!matches(downloaded, cloud[key])) throw new Error('Download verification failed: ' + key);
    }
    for (const key of files) {
      const dest = path.join(local, key);
      const source = path.join(temp, key);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (disk[key]) {
        if (hashFile(dest, null, false).sha256 !== disk[key].sha256) throw new Error('Local change: ' + key);
        fs.renameSync(source, dest);
      } else {
        fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
      }
      state.hashes[key] = disk[key] = hashFile(dest, null, true);
      if (!matches(disk[key], cloud[key])) throw new Error('Local verification failed: ' + key);
    }
  } finally {
    if (path.dirname(temp) === staging && path.basename(temp).startsWith('assets-pull-')) {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }
}

function remember(state, key, localFile, remote) {
  state.base[key] = { size: localFile.size, sha256: localFile.sha256, md5: remote.md5 };
}

function preparePush(cloud, disk, paths, same, previous) {
  const next = { ...cloud };
  for (const key of same) {
    // Upgrade legacy objects without downloading them if the listed MD5 matches local content.
    next[key] = { ...cloud[key], sha256: disk[key].sha256 };
  }
  for (const key of paths) {
    const { size, md5, sha256 } = disk[key];
    next[key] = { size, md5, sha256 };
  }
  if (!paths.length && previous && isDeepStrictEqual(previous.files, next)) return null;
  return manifestText(next, (previous?.revision ?? 0) + 1);
}

function report(label, paths, verbose) {
  console.log(`[assets] ${label}: ${paths.length}`);
  for (const key of verbose ? paths : paths.slice(0, 8)) console.log('  ' + key);
  if (!verbose && paths.length > 8) console.log('  … use --verbose for all paths');
}

function main() {
  const action = process.argv[2];
  const { values: options } = parseArgs({
    args: process.argv.slice(3),
    options: {
      id: { type: 'string' }, group: { type: 'string' }, engine: { type: 'string' },
      'dry-run': { type: 'boolean' }, verbose: { type: 'boolean' }, help: { type: 'boolean' },
      refresh: { type: 'boolean' }, update: { type: 'boolean' }, restore: { type: 'boolean' }, local: { type: 'boolean' },
    },
  });
  if (!['status', 'pull', 'push', 'manifest'].includes(action)) throw new Error('Unknown asset command');
  if (options.help) {
    console.log('npm run assets:' + action + ' -- [--id ID] [--group GROUP] [--engine live2d|spine] [--dry-run] [--verbose]');
    console.log('--refresh scans R2. --update accepts one-sided changes. --restore restores missing baseline files.');
    console.log('manifest refreshes both inventories. manifest --local works offline. push publishes after verification.');
    return;
  }
  for (const opt of ['id', 'group', 'engine']) {
    if (options[opt] !== undefined && !options[opt].trim()) throw new Error('Empty --' + opt);
  }
  const rebuilding = action === 'manifest';
  const pushing = action === 'push';
  const writing = pushing || rebuilding;
  const dry = options['dry-run'] || process.env.npm_config_dry_run === 'true';
  if (rebuilding && (options.id || options.group || options.engine)) throw new Error('Manifest rebuild requires all directories.');
  if (options.local) {
    if (!rebuilding) throw new Error('--local is only supported by assets:manifest');
    return saveLocalManifest(local, { hashes: {} }, null, dry);
  }
  const dirs = directories(options);
  const config = readConfig();
  const previousRaw = readManifest(config);
  const previous = previousRaw === null ? null : parseManifest(previousRaw);
  // Writers always reconcile a full inventory, even on scoped pushes or after an interrupted upload.
  const refresh = writing || options.refresh || !previous;
  const cloud = refresh ? scan(config, previous?.files ?? {}) : previous.files;
  console.log(`[assets] Manifest revision ${previous?.revision ?? 0}, ${refresh ? 'live R2 scan' : 'manifest lookup'} (${config.remote})`);
  const stateFile = path.join(root, 'node_modules', '.cache', 'assets-sync-state.json');
  const state = loadState(stateFile, config.remote);
  const disk = localFiles(local, dirs, state, cloud, writing);
  const buckets = {
    same: [], pull: [], push: [], localChanged: [], remoteChanged: [], deletedLocal: [],
    deletedRemote: [], conflict: [], unverified: [], gone: [],
  };
  const keys = new Set([...Object.keys(disk), ...Object.keys(cloud), ...Object.keys(state.base)]);
  for (const key of [...keys].sort()) {
    if (!dirs.some(dir => key.startsWith(dir))) continue;
    const outcome = classify(disk[key], cloud[key], state.base[key]);
    buckets[outcome].push(key);
    if (outcome === 'same') remember(state, key, disk[key], cloud[key]);
    if (outcome === 'gone' && refresh) {
      delete state.base[key];
      delete state.hashes[key];
    }
  }
  const labels = {
    pull: 'Remote only (pull)', push: 'Local only (push)', localChanged: 'Local changed (push --update)',
    remoteChanged: 'Remote changed (pull --update)', deletedLocal: 'Missing locally (pull --restore)',
    deletedRemote: 'Missing on R2 (push --restore)', conflict: 'Different (protected)', unverified: 'Unverified (protected)',
  };
  for (const [type, label] of Object.entries(labels)) report(label, buckets[type], options.verbose);
  console.log('[assets] Matching files:', buckets.same.length);

  const paths = rebuilding || action === 'status' ? [] : [...buckets[action]];
  if (pushing || action === 'pull') {
    if (options.update) paths.push(...buckets[pushing ? 'localChanged' : 'remoteChanged']);
    if (options.restore) paths.push(...buckets[pushing ? 'deletedRemote' : 'deletedLocal']);
    console.log(`[assets] ${action}: ${paths.length} files selected.`);
  }
  const planned = writing ? preparePush(cloud, disk, paths, buckets.same, previous) : null;
  if (writing) console.log('[assets] Manifest:', planned ? `prepared revision ${(previous?.revision ?? 0) + 1}` : 'unchanged');
  if (dry) {
    if (rebuilding) saveLocalManifest(local, state, planned ?? previousRaw, true);
    return console.log('[assets] Dry run. No files copied or state saved.');
  }

  if (paths.length && pushing) {
    upload(config, paths, cloud);
    const expected = JSON.parse(planned).files;
    const after = scan(config, expected);
    if (!isDeepStrictEqual(after, expected)) {
      throw new Error('R2 differs from the upload plan. Manifest not published. Inspect assets:status -- --refresh and retry push.');
    }
  } else if (paths.length) {
    download(config, paths, disk, cloud, state);
  }
  if (planned) {
    publish(config, previousRaw, planned);
    console.log('[assets] Published and verified manifest.json');
  }
  for (const key of paths) remember(state, key, disk[key], pushing ? disk[key] : cloud[key]);
  if (action !== 'status') saveLocalManifest(local, state, planned ?? previousRaw);
  saveState(stateFile, state);
}

try {
  main();
} catch (error) {
  console.error('[assets]', error.message);
  process.exitCode = 1;
}
