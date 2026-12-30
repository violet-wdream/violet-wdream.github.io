import fs from 'node:fs';
import path from 'node:path';

// Indices select rows for the renderer. Only the engine and stable ID identify a model.
export function modelKey(kind, id) {
  return `${kind}:${id}`;
}

export function hasImage(dir, filename) {
  return !!filename && fs.statSync(path.join(dir, filename), { throwIfNoEntry: false })?.isFile() === true;
}

export function restoreCaptures(catalog, previous) {
  // Early Live2D captures used the original model name as the ID.
  const cached = new Map(previous.map(row => [modelKey(row.kind, row.id ?? row.name), row]));
  const results = new Map();
  for (const [kind, models] of Object.entries(catalog)) {
    for (const [index, model] of models.entries()) {
      const key = modelKey(kind, model.id);
      const row = cached.get(key);
      if (row) results.set(key, { ...row, index, id: model.id, name: model.name });
    }
  }
  return results;
}

export function planBatch(root, input, catalog, published) {
  // Keep the existing mode name so saved review scopes remain valid.
  const { mode = 'changed', group = '' } = input;
  if (!['all', 'changed', 'custom'].includes(mode)) throw new Error('请选择有效的处理范围。');
  const scope = { mode, group, l2d: '', spine: '' };
  const counts = { added: 0, missing: 0 };
  const selected = [];
  const issues = {};
  let available = 0;
  const icons = mode === 'changed' ? new Map(published.map(item => [modelKey(item.kind, item.id), item])) : null;
  const avatars = path.join(root, 'public/model-icons/avatars');
  const thumbs = path.join(root, 'public/model-icons/thumbs');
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
      if (icons) {
        const key = modelKey(kind, model.id);
        const icon = icons.get(key);
        const avatar = hasImage(avatars, icon?.avatar);
        const thumb = hasImage(thumbs, icon?.thumb);
        if (avatar && thumb) continue;
        issues[key] = !icon ? 'added' : avatar ? 'thumb' : thumb ? 'avatar' : 'both';
        if (icon) counts.missing++;
        else counts.added++;
      }
      selected.push(kind + ':' + index);
    }
  }
  if (!available) throw new Error(mode === 'custom' ? '请先勾选要重拍的模型。' : '当前分组没有模型。');
  return { scope, selected, counts, available, issues };
}
