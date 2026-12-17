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
