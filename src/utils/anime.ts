export interface Anime {
  id: number;
  type: number;
  updatedAt: string;
  title: string;
  original: string;
  date: string;
  cover: string;
  large: string;
  episodes: number;
  watched: number;
  rating: number;
  comment: string;
}

export const statusNames = ['全部', '想看', '看过', '在看', '搁置', '抛弃'];

export function hasProgress(item: Anime) {
  return item.type === 3 || ((item.type === 4 || item.type === 5) && item.watched > 0);
}

// Keep the archive boundaries independent of the build machine's timezone.
export function updatedDay(item: Anime) {
  return new Date(Date.parse(item.updatedAt) + 8 * 3600_000).toISOString().slice(0, 10);
}

export function watchingShelf(items: Anime[]) {
  const queue = items.filter(item => item.type === 3);
  const focus = queue[0] ?? items.find(item => item.type === 2) ?? items[0];
  const rest = items.filter(item => item.type !== 3 && item !== focus);
  const wanted = rest.filter(item => item.type === 1);
  return { focus, queue, wanted, others: wanted.length ? wanted : rest };
}
