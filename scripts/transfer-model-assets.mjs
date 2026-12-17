import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  classify, hashFile, liveFiles, loadState, localFiles, matches, parseManifest, readAssetConfig, saveDevManifest, saveLocalManifest, saveState,
} from './model-asset-manifest.mjs';
import { modelDirectories } from './model-asset-paths.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = path.join(root, 'assets');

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
      for (const dir of modelDirectories(kind, model)) dirs.add(dir);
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
      dev: { type: 'boolean' },
    },
  });
  if (!['status', 'pull', 'manifest'].includes(action)) throw new Error('Unknown asset command');
  if (options.help) {
    console.log('npm run assets:' + action + ' -- [--id ID] [--group GROUP] [--engine live2d|spine] [--dry-run] [--verbose]');
    console.log('status and pull read R2. --refresh scans live files. pull --update accepts remote changes and --restore recovers missing files.');
    console.log('manifest only rebuilds the local assets/manifest.json.');
    return;
  }
  for (const opt of ['id', 'group', 'engine']) {
    if (options[opt] !== undefined && !options[opt].trim()) throw new Error('Empty --' + opt);
  }
  const dry = options['dry-run'] || process.env.npm_config_dry_run === 'true';
  if (action === 'manifest') {
    if (options.id || options.group || options.engine) throw new Error('Manifest rebuild requires all directories.');
    if (options.refresh || options.update || options.restore) throw new Error('Manifest generation is local only.');
    if (options.dev) {
      try {
        saveDevManifest(local, path.join(root, 'node_modules/.cache/model-manifest-hashes.json'), dry);
      } catch (error) {
        console.warn('[assets] Local manifest update failed, continuing dev startup:', error.message);
      }
      return;
    }
    return saveLocalManifest(local, { hashes: {} }, null, dry);
  }
  if (options.local) throw new Error('--local is only supported by assets:manifest');
  const dirs = directories(options);
  const config = readAssetConfig(root);
  const previousRaw = readManifest(config);
  const previous = previousRaw === null ? null : parseManifest(previousRaw);
  const refresh = options.refresh || !previous;
  const cloud = refresh ? scan(config, previous?.files ?? {}) : previous.files;
  console.log(`[assets] Manifest revision ${previous?.revision ?? 0}, ${refresh ? 'live R2 scan' : 'manifest lookup'} (${config.remote})`);
  const stateFile = path.join(root, 'node_modules', '.cache', 'assets-sync-state.json');
  const state = loadState(stateFile, config.remote);
  const disk = localFiles(local, dirs, state, cloud);
  const buckets = {
    same: [], pull: [], localOnly: [], localChanged: [], remoteChanged: [], deletedLocal: [],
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
    pull: 'Remote only (pull)', localOnly: 'Local only', localChanged: 'Local changed',
    remoteChanged: 'Remote changed (pull --update)', deletedLocal: 'Missing locally (pull --restore)',
    deletedRemote: 'Missing on R2', conflict: 'Different (protected)', unverified: 'Unverified (protected)',
  };
  for (const [type, label] of Object.entries(labels)) report(label, buckets[type], options.verbose);
  console.log('[assets] Matching files:', buckets.same.length);

  if (action === 'pull') {
    const paths = [...buckets.pull];
    if (options.update) paths.push(...buckets.remoteChanged);
    if (options.restore) paths.push(...buckets.deletedLocal);
    console.log(`[assets] pull: ${paths.length} files selected.`);
    if (!dry) {
      if (paths.length) download(config, paths, disk, cloud, state);
      for (const key of paths) remember(state, key, disk[key], cloud[key]);
      saveLocalManifest(local, state, previousRaw);
    }
  }
  if (dry) return console.log('[assets] Dry run. No files copied or state saved.');
  saveState(stateFile, state);
}

try {
  main();
} catch (error) {
  console.error('[assets]', error.message);
  process.exitCode = 1;
}
