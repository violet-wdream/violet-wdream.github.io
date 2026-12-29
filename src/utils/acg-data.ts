import { categoryItems, type Category, type Snapshot } from './acg';

export const username = import.meta.env.BANGUMI_USERNAME?.trim();
// A clean checkout can build before the first successful sync.
const snapshots = import.meta.glob<Snapshot>(['../data/acg.json', '../data/anime.json'], { eager: true, import: 'default' });

export function getCollectionItems(category: Category) {
  return categoryItems(category, username, snapshots['../data/acg.json'], snapshots['../data/anime.json']);
}
