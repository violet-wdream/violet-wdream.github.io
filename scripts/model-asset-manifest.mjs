import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import { modelAssetType } from './model-asset-paths.mjs';

const md5Pattern = /^[a-f0-9]{32}$/;
const shaPattern = /^[a-f0-9]{64}$/;
export const digest = (algorithm, data) => createHash(algorithm).update(data).digest('hex');

export function readAssetConfig(root) {
  const envFile = path.join(root, '.env.local');
  const env = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {};
  const remote = (process.env.ASSETS_R2_REMOTE || env.ASSETS_R2_REMOTE || '').replace(/\/+$/, '');
  if (!/^[\w][\w.-]+:[\w][\w.-]*\/assets$/.test(remote)) {
    throw new Error('Set ASSETS_R2_REMOTE=remote:bucket/assets in .env.local (see .env.example).');
  }
  const bin = process.env.ASSETS_RCLONE_BIN || env.ASSETS_RCLONE_BIN || 'rclone';
  return { remote, bin };
}

export function parseManifest(raw) {
  const manifest = JSON.parse(raw);
  const { version, revision, files } = manifest;
  if (version !== 1 || !Number.isSafeInteger(revision) || revision < 1 ||
      !files || typeof files !== 'object' || Array.isArray(files)) {
    throw new Error('Unsupported or malformed manifest');
  }
  for (const [key, row] of Object.entries(files)) {
    if (!modelAssetType(key) || !Number.isSafeInteger(row?.size) || row.size < 0 ||
        (row.md5 != null && !md5Pattern.test(row.md5)) ||
        (row.sha256 != null && !shaPattern.test(row.sha256))) {
      throw new Error('Invalid manifest entry: ' + key);
    }
  }
  return manifest;
}

// rclone can list an MD5 for most existing R2 objects without reading their bodies.
// Retain a previously verified SHA-256 only while the size AND MD5 still agree.
export function liveFiles(list, previous) {
  const files = {};
  for (const item of list) {
    const key = item.Path;
    if (!modelAssetType(key)) continue;
    const md5 = item.Hashes?.md5?.toLowerCase();
    const row = { size: item.Size, md5: md5Pattern.test(md5) ? md5 : null };
    const old = previous[key];
    if (old?.sha256 && row.md5 && old.md5 === row.md5 && old.size === row.size) {
      row.sha256 = old.sha256;
    }
    files[key] = row;
  }
  return files;
}

export function manifestText(files, revision) {
  const sorted = Object.fromEntries(Object.keys(files).sort().map(key => [key, files[key]]));
  const raw = JSON.stringify({ version: 1, revision, updatedAt: new Date().toISOString(), files: sorted });
  parseManifest(raw);
  return raw;
}

export function loadState(file, remote) {
  if (fs.existsSync(file)) {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (state.version === 1 && state.remote === remote && state.hashes && state.base) return state;
  }
  return { version: 1, remote, hashes: {}, base: {} };
}

export function saveState(file, state) {
  writeAtomic(file, JSON.stringify(state));
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.tmp-' + process.pid;
  fs.writeFileSync(temp, data, { flag: 'wx' });
  fs.renameSync(temp, file);
}

// A scoped transfer must still describe the entire local tree, never the remote-only files.
export function saveLocalManifest(root, state, remoteRaw = null, dry = false) {
  const file = path.join(root, 'manifest.json');
  const disk = localFiles(root, ['l2d/', 'spine/'], state, {});
  const files = {};
  for (const [key, { size, md5, sha256 }] of Object.entries(disk)) {
    files[key] = { size, md5, sha256 };
  }
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  let raw;
  if (remoteRaw && isDeepStrictEqual(files, parseManifest(remoteRaw).files)) {
    // Share the verified revision and timestamp only when both inventories match.
    raw = remoteRaw;
  } else {
    const previous = old ? parseManifest(old) : null;
    raw = previous && isDeepStrictEqual(files, previous.files)
      ? old : manifestText(files, (previous?.revision ?? 0) + 1);
  }
  if (old !== raw && !dry) writeAtomic(file, raw);
  console.log(`[assets] Local manifest: ${Object.keys(files).length} files, ${old === raw ? 'unchanged' : dry ? 'preview' : 'saved'}`);
  return disk;
}

// Keep dev fingerprints separate from the last verified R2 download baseline.
export function saveDevManifest(root, cacheFile, dry) {
  if (!fs.existsSync(root)) return;
  const start = performance.now();
  let previous;
  let hashes;
  try {
    previous = fs.readFileSync(cacheFile, 'utf8');
    hashes = JSON.parse(previous);
  } catch {
    // First startup or an invalid cache. Recompute every file.
  }
  const disk = saveLocalManifest(root, { hashes: hashes ?? {} }, null, dry);
  const current = JSON.stringify(disk);
  if (current !== previous && !dry) writeAtomic(cacheFile, current);
  console.log(`[assets] Local manifest checked in ${Math.round(performance.now() - start)} ms.`);
}

function stamp(file) {
  const s = fs.statSync(file, { bigint: true });
  return [s.size, s.mtimeNs, s.ctimeNs, s.ino].join(':');
}

export function hashFile(file, cached, needMD5) {
  const before = stamp(file);
  if (cached?.stamp === before && (!needMD5 || cached.md5)) return cached;
  const data = fs.readFileSync(file);
  if (before !== stamp(file)) throw new Error('File changed while hashing: ' + file);
  const result = { stamp: before, size: data.length, sha256: digest('sha256', data) };
  if (needMD5) result.md5 = digest('md5', data);
  return result;
}

export function localFiles(root, dirs, state, cloud) {
  const files = {};
  if (!fs.existsSync(root)) return files;
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const key = path.relative(root, file).split(path.sep).join('/');
    if (!modelAssetType(key) || !dirs.some(dir => key.startsWith(dir))) continue;
    const remote = cloud[key];
    files[key] = state.hashes[key] = hashFile(file, state.hashes[key], !remote?.sha256);
  }
  return files;
}

export function matches(local, remote) {
  if (!local || !remote || local.size !== remote.size) return false;
  return remote.sha256 ? local.sha256 === remote.sha256 : !!remote.md5 && local.md5 === remote.md5;
}

export function classify(local, remote, base) {
  if (!local && !remote) return 'gone';
  if (remote && !remote.md5 && !remote.sha256) return 'unverified';
  if (!local) {
    if (!base) return 'pull';
    return matches(base, remote) ? 'deletedLocal' : 'conflict';
  }
  if (!remote) {
    if (!base) return 'localOnly';
    return local.sha256 === base.sha256 ? 'deletedRemote' : 'conflict';
  }
  if (matches(local, remote)) return 'same';
  if (!base) return 'conflict';
  const localChanged = local.sha256 !== base.sha256;
  const remoteChanged = !matches(base, remote);
  if (localChanged && !remoteChanged) return 'localChanged';
  if (!localChanged && remoteChanged) return 'remoteChanged';
  return 'conflict';
}
