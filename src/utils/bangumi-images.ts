import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { CollectionItem } from './acg';

export const imageCache = '.bangumi';

export function coverUrl(value: unknown) {
  if (typeof value !== 'string' || !URL.canParse(value)) return '';
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.host !== 'lain.bgm.tv' || url.username || url.password) return '';
  url.hash = '';
  return url.href;
}

export function coverFile(url: string) {
  return createHash('sha256').update(url).digest('hex').slice(0, 24) + '.webp';
}

// Both src and the error fallback must stay local, including for legacy snapshots.
export function localCovers(item: CollectionItem, dir = imageCache) {
  function local(url: string) {
    const source = coverUrl(url);
    if (!source) return '';
    const file = coverFile(source);
    return existsSync(path.join(dir, file)) ? '/images/bangumi/' + file : '';
  }
  const cover = local(item.cover);
  const large = local(item.large);
  return { ...item, cover: cover || large, large: large || cover };
}
