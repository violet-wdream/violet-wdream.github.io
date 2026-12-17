import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { hashFile } from './model-asset-manifest.mjs';
import { modelAssetType, modelDirectories } from './model-asset-paths.mjs';

// Only content and render settings belong in the published fingerprint.
// File timestamps are local cache keys, never part of the portable digest.
export function createFingerprinter(root) {
  let hashes = {};
  try {
    hashes = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/.cache/model-manifest-hashes.json'), 'utf8'));
  } catch { /* A CLI capture also works before the first dev startup. */ }
  return (kind, model) => {
    const { name, group, resolution, sizeBytes, ...settings } = model;
    const hash = createHash('sha256').update(JSON.stringify([kind, settings]));
    const keys = new Set();
    for (const dir of modelDirectories(kind, model)) {
      const folder = path.join(root, 'assets', dir);
      for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const key = dir + path.relative(folder, path.join(entry.parentPath, entry.name)).split(path.sep).join('/');
        if (modelAssetType(key)) keys.add(key);
      }
    }
    for (const key of [...keys].sort()) {
      const file = hashFile(path.join(root, 'assets', key), hashes[key], false);
      hash.update(JSON.stringify([key, file.sha256]));
    }
    return hash.digest('hex');
  };
}

export function planBatch(root, input, catalog, published) {
  const { mode = 'changed', group = '' } = input;
  if (!['all', 'changed', 'custom'].includes(mode)) throw new Error('请选择有效的处理范围。');
  const scope = { mode, group, l2d: '', spine: '' };
  const counts = { added: 0, changed: 0, initial: 0 };
  const selected = [];
  let available = 0;
  const fingerprint = mode === 'changed' ? createFingerprinter(root) : null;
  for (const [kind, models] of Object.entries(catalog)) {
    const field = kind === 'live2d' ? 'l2d' : 'spine';
    const list = mode === 'custom' ? String(input[field] || '').trim() : '';
    if (list && !/^\d+(?:\s*,\s*\d+)*$/.test(list)) throw new Error('请用英文逗号分隔模型编号。');
    const indices = new Set(list ? list.split(',').map(Number) : []);
    for (const n of indices) {
      if (!models[n] || (group && models[n].group !== group)) throw new Error(`${kind} #${n} 不在当前分组内。`);
    }
    scope[field] = [...indices].join(',');
    for (const [index, model] of models.entries()) {
      if (group && model.group !== group) continue;
      if (mode === 'custom' && !indices.has(index)) continue;
      available++;
      if (fingerprint) {
        const icon = published.find(item => item.kind === kind && item.index === index && item.id === model.id);
        const exists = ['avatar', 'thumb'].every(key => icon?.[key] &&
          fs.existsSync(path.join(root, 'public/model-icons', key + 's', icon[key])));
        if (!exists) counts.added++;
        else if (!icon.sourceHash) counts.initial++;
        else {
          try {
            if (icon.sourceHash === fingerprint(kind, model)) continue;
          } catch (err) {
            if (err.code !== 'ENOENT') throw err;
          }
          counts.changed++;
        }
      }
      selected.push(kind + ':' + index);
    }
  }
  if (!available) throw new Error(mode === 'custom' ? '请填写当前分组的模型编号。' : '当前分组没有模型。');
  return { scope, selected, counts, available };
}
