import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseManifest, readAssetConfig } from './model-asset-manifest.mjs';
import { modelDirectories } from './model-asset-paths.mjs';

const execute = promisify(execFile);

function difference(local, remote) {
  if (!local) return 'remoteOnly';
  if (!remote) return 'localOnly';
  if (local.size !== remote.size) return 'changed';
  for (const hash of ['sha256', 'md5']) {
    if (local[hash] && remote[hash]) return local[hash] === remote[hash] ? null : 'changed';
  }
  return 'unverified';
}

function inventory() {
  return { files: 0, bytes: 0 };
}

function summary({ revision, updatedAt }) {
  return { revision, updatedAt: typeof updatedAt === 'string' ? updatedAt : null };
}

// Compare snapshots only. Catalog paths supply names and group related costumes.
export function compareManifests(local, remote, catalogs) {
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
  const keys = new Set([...Object.keys(local.files), ...Object.keys(remote.files)]);
  for (const key of [...keys].sort()) {
    const a = local.files[key];
    const b = remote.files[key];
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
    local: summary(local), remote: summary(remote),
    rows: rows.filter(row => row.id ? row.local.files || row.remote.files : row.differences.length),
  };
}

export async function readResourceReport(root) {
  let local;
  try {
    local = parseManifest(await fs.readFile(path.join(root, 'assets/manifest.json'), 'utf8'));
  } catch {
    throw new Error('本地清单缺失或格式错误，请运行 npm run assets:manifest 后重试。');
  }
  let config;
  try {
    config = readAssetConfig(root);
  } catch {
    throw new Error('请在 .env.local 中配置 ASSETS_R2_REMOTE。');
  }
  let remote;
  try {
    const { stdout } = await execute(config.bin, ['cat', config.remote + '/manifest.json', '--retries', '1'], {
      cwd: root, windowsHide: true, timeout: 30000, maxBuffer: 64 * 1024 * 1024,
    });
    if (!stdout.trim()) throw new Error('Missing manifest');
    remote = parseManifest(stdout);
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('找不到 rclone，请在 .env.local 中设置 ASSETS_RCLONE_BIN。');
    throw new Error('无法读取 R2 清单，请检查 manifest.json 和读取权限。');
  }
  try {
    const catalog = async kind => JSON.parse(await fs.readFile(path.join(root, 'src/data', kind + '-models.json'), 'utf8'));
    return compareManifests(local, remote, { live2d: await catalog('live2d'), spine: await catalog('spine') });
  } catch {
    throw new Error('无法按模型归类文件，请检查 Live2D 和 Spine 索引中的模型路径。');
  }
}
