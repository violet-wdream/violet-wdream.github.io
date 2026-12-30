import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

export function readAssetConfig(root) {
  const envFile = path.join(root, '.env.local');
  const env = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {};
  const remote = (process.env.ASSETS_R2_REMOTE || env.ASSETS_R2_REMOTE || '').replace(/\/+$/, '');
  if (!/^[\w][\w.-]+:[\w][\w.-]*\/assets$/.test(remote)) {
    throw new Error('请在 .env.local 中配置 ASSETS_R2_REMOTE=r2:桶名/assets。');
  }
  const bin = process.env.ASSETS_RCLONE_BIN || env.ASSETS_RCLONE_BIN || 'rclone';
  return { remote, bin };
}
