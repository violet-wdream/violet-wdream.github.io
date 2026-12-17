import path from 'node:path';

const MIME_TYPES = {
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.moc3': 'application/octet-stream',
  '.moc': 'application/octet-stream',
  '.mtn': 'text/plain; charset=utf-8',
  '.skel': 'application/octet-stream',
  '.atlas': 'text/plain; charset=utf-8',
};

// Accept only model files below the two asset trees, including for transfers from R2.
export function modelAssetType(key) {
  if (!/^(l2d|spine)\//.test(key)) return;
  if (key.split('/').some(p => !p || p.startsWith('.') || /[\\:\x00-\x1f]/.test(p))) return;
  return MIME_TYPES[path.posix.extname(key).toLowerCase()];
}

// Both the CLI and the manifest comparison group all costumes and sibling textures together.
export function modelDirectories(kind, model) {
  const urls = kind === 'live2d' ? [model.path].flat() :
    [model.atlas, model.skel ?? model.json, model.background].filter(Boolean);
  const dirs = new Set();
  for (const url of urls) {
    const key = url.replace(/^\/assets\//, '');
    if (!modelAssetType(key)) throw new Error('Invalid catalog path: ' + url);
    const group = key.match(/^l2d\/GirlsFrontline\/[^/]+\//i);
    const dir = group?.[0] ?? path.posix.dirname(key) + '/';
    if (dir === 'l2d/' || dir === 'spine/') throw new Error('Expected a model directory: ' + url);
    dirs.add(dir);
  }
  return dirs;
}
