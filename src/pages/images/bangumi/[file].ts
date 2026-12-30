import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { APIRoute } from 'astro';
import { categories } from '../../../utils/acg';
import { getCollectionItems } from '../../../utils/acg-data';
import { imageCache } from '../../../utils/bangumi-images';

// Only emit files referenced by the configured account's public collection.
export function getStaticPaths() {
  const files = new Set<string>();
  for (const category of categories) {
    for (const { cover, large } of getCollectionItems(category) ?? []) {
      if (cover) files.add(path.basename(cover));
      if (large) files.add(path.basename(large));
    }
  }
  return Array.from(files, file => ({ params: { file }, props: { source: path.join(imageCache, file) } }));
}

export const GET: APIRoute<{ source: string }> = async ({ props }) => {
  const image = await readFile(props.source);
  return new Response(image, { headers: { 'Content-Type': 'image/webp' } });
};
