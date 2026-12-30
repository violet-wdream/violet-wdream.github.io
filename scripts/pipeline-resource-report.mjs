import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readAssetConfig } from './r2-config.mjs';
import { modelAssetType, modelDirectories } from './model-asset-paths.mjs';

const execute = promisify(execFile);

async function listRemote(root) {
  const { bin, remote } = readAssetConfig(root);
  try {
    // Keep the trailing slash so rclone can list the prefix without probing "assets" as an object.
    const { stdout } = await execute(bin, [
      'lsjson', remote + '/', '--recursive', '--fast-list', '--files-only', '--no-modtime', '--no-mimetype',
      '--hash-type', 'md5', '--s3-no-check-bucket', '--ask-password=false', '--retries', '1',
    ], { cwd: root, windowsHide: true, timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
    const files = {};
    const list = JSON.parse(stdout);
    if (!Array.isArray(list)) throw new Error('Invalid listing');
    for (const { Path: key, Size: size, Hashes } of list) {
      if (!modelAssetType(key)) continue;
      if (files[key] || !Number.isSafeInteger(size) || size < 0) throw new Error('Invalid file entry');
      const md5 = Hashes?.md5;
      files[key] = /^[a-f0-9]{32}$/i.test(md5) ? { size, md5: md5.toLowerCase() } : { size };
    }
    return files;
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('找不到 rclone，请安装或在 .env.local 中设置 ASSETS_RCLONE_BIN。');
    if (error.killed) throw new Error('读取 R2 文件列表超时，请检查网络后重试。');
    throw new Error('无法读取 R2 文件列表，请检查 ASSETS_R2_REMOTE、网络和只读权限。');
  }
}

function stamp(stat) {
  return [stat.size, stat.mtimeNs, stat.ctimeNs, stat.ino].join(':');
}

async function localFile(file, remote, cache) {
  const stat = await fs.stat(file, { bigint: true });
  const size = Number(stat.size);
  if (!remote?.md5 || size !== remote.size) return { size };
  const before = stamp(stat);
  const cached = cache.get(file);
  if (before === cached?.stamp) return { size, md5: cached.md5 };

  const hash = createHash('md5');
  for await (const chunk of createReadStream(file, { highWaterMark: 256 * 1024 })) hash.update(chunk);
  if (before !== stamp(await fs.stat(file, { bigint: true }))) throw new Error('File changed during comparison');
  const md5 = hash.digest('hex');
  cache.set(file, { stamp: before, md5 });
  return { size, md5 };
}

async function listLocal(root, remote, cache) {
  const assets = path.join(root, 'assets');
  const paths = new Map();
  for (const dir of ['l2d', 'spine']) {
    const folder = path.join(assets, dir);
    const entries = await fs.readdir(folder, { recursive: true, withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT' && error.path === folder) return [];
      throw error;
    });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const file = path.join(entry.parentPath, entry.name);
      const key = path.relative(assets, file).split(path.sep).join('/');
      if (modelAssetType(key)) paths.set(file, key);
    }
  }
  for (const file of cache.keys()) if (!paths.has(file)) cache.delete(file);
  const files = {};
  // Limit simultaneous reads when the first comparison needs to check large textures.
  const pending = paths.entries();
  async function worker() {
    for (const [file, key] of pending) files[key] = await localFile(file, remote[key], cache);
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return files;
}

function difference(local, remote) {
  if (!local) return 'remoteOnly';
  if (!remote) return 'localOnly';
  if (local.size !== remote.size) return 'changed';
  if (!local.md5 || !remote.md5) return 'unverified';
  return local.md5 === remote.md5 ? null : 'changed';
}

function inventory() {
  return { files: 0, bytes: 0 };
}

// A file can belong to multiple costumes. Count it only once in the overall totals.
export function compareFiles(local, remote, catalogs) {
  const totals = { local: inventory(), remote: inventory() };
  const rows = [];
  const owners = new Map();
  const unknown = new Map();
  function addRow(info) {
    const row = { ...info, local: inventory(), remote: inventory(), differences: [] };
    rows.push(row);
    return row;
  }
  for (const [kind, models] of Object.entries(catalogs)) {
    for (const [index, model] of models.entries()) {
      const { id, name, group } = model;
      const row = addRow({ kind, index, id, name, group });
      for (const dir of modelDirectories(kind, model)) {
        if (!owners.has(dir)) owners.set(dir, []);
        owners.get(dir).push(row);
      }
    }
  }
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  for (const key of [...keys].sort()) {
    const a = local[key];
    const b = remote[key];
    if (a) { totals.local.files++; totals.local.bytes += a.size; }
    if (b) { totals.remote.files++; totals.remote.bytes += b.size; }
    const status = difference(a, b);
    const matched = new Set();
    for (let pos = key.indexOf('/'); pos >= 0; pos = key.indexOf('/', pos + 1)) {
      for (const row of owners.get(key.slice(0, pos + 1)) ?? []) matched.add(row);
    }
    // Models newly added on R2 may not have a local catalog entry yet.
    if (!matched.size) {
      const [tree, folder, sub] = key.split('/');
      const grouped = tree === 'l2d' && /^(GirlsFrontline|Azurlane|Arknights)$/i.test(folder) && sub;
      const prefix = grouped ? [tree, folder, sub].join('/') : [tree, folder].join('/');
      if (!unknown.has(prefix)) {
        unknown.set(prefix, addRow({
          kind: tree === 'l2d' ? 'live2d' : 'spine', index: null, id: null,
          name: prefix, group: grouped ? folder : 'Other',
        }));
      }
      matched.add(unknown.get(prefix));
    }
    for (const row of matched) {
      if (a) { row.local.files++; row.local.bytes += a.size; }
      if (b) { row.remote.files++; row.remote.bytes += b.size; }
      if (status) row.differences.push({ path: key, status, local: a ?? null, remote: b ?? null });
    }
  }
  return {
    ...totals,
    rows: rows.filter(row => row.id ? row.local.files || row.remote.files : row.differences.length),
  };
}

export async function readResourceReport(root, cache = new Map()) {
  const start = performance.now();
  const remote = await listRemote(root);
  const listMs = Math.round(performance.now() - start);
  const local = await listLocal(root, remote, cache).catch(() => {
    throw new Error('无法读取本地模型文件，或比对期间文件发生变化，请检查 assets 目录后重试。');
  });
  try {
    const catalog = async kind => JSON.parse(await fs.readFile(path.join(root, 'src/data', kind + '-models.json'), 'utf8'));
    const report = compareFiles(local, remote, { live2d: await catalog('live2d'), spine: await catalog('spine') });
    return { ...report, comparedAt: new Date().toISOString(), listMs, durationMs: Math.round(performance.now() - start) };
  } catch {
    throw new Error('无法按模型归类文件，请检查 Live2D 和 Spine 索引中的模型路径。');
  }
}
