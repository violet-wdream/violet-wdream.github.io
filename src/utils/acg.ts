// Bangumi subject_type identifies the medium. The separate type is the user's collection status.
export const categories = [
  { id: 2, key: 'anim', label: '动画', verb: '看', shelf: '追番台', active: 'WATCHING', release: '首播', unit: '话' },
  { id: 4, key: 'game', label: '游戏', verb: '玩', shelf: '游戏库', active: 'PLAYING', release: '发售', unit: '' },
  { id: 3, key: 'music', label: '音乐', verb: '听', shelf: '唱片架', active: 'LISTENING', release: '发行', unit: '' },
  { id: 1, key: 'book', label: '书籍', verb: '读', shelf: '书架', active: 'READING', release: '出版', unit: '章' },
  { id: 6, key: 'real', label: '三次元', verb: '看', shelf: '追剧台', active: 'WATCHING', release: '首播', unit: '集' },
] as const;

export type Category = typeof categories[number];
export interface CollectionItem {
  id: number;
  subjectType: Category['id'];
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

export interface Snapshot {
  username: string;
  items: CollectionItem[];
}

export function categorySlug(category: Category) {
  return category.key === 'anim' ? undefined : category.key;
}

export function categoryPath(category: Category) {
  const slug = categorySlug(category);
  return slug ? `/acg/${slug}/` : '/acg/';
}

// Only use the old anime-only snapshot until this account has a full sync.
export function categoryItems(category: Category, username: string | undefined, snapshot?: Snapshot, legacy?: Snapshot) {
  if (!username) return;
  if (snapshot?.username === username) {
    return snapshot.items.filter(item => item.subjectType === category.id);
  }
  if (category.key === 'anim' && legacy?.username === username) {
    return legacy.items.map(item => ({ ...item, subjectType: category.id }));
  }
}

export function statusNames({ verb }: Category) {
  return ['全部', '想' + verb, verb + '过', '在' + verb, '搁置', '抛弃'];
}

export function hasProgress(item: CollectionItem, category: Category) {
  if (!category.unit || (category.key === 'book' && !item.watched && !item.episodes)) return false;
  return item.type === 3 || ((item.type === 4 || item.type === 5) && item.watched > 0);
}

export function totalLabel(item: CollectionItem, category: Category) {
  return category.unit && item.episodes ? `全 ${item.episodes} ${category.unit}` : '';
}

// Keep the archive boundaries independent of the build machine's timezone.
export function updatedDay(item: CollectionItem) {
  return new Date(Date.parse(item.updatedAt) + 8 * 3600_000).toISOString().slice(0, 10);
}

export function collectionShelf(items: CollectionItem[]) {
  const queue = items.filter(item => item.type === 3);
  const focus = queue[0] ?? items.find(item => item.type === 2) ?? items[0];
  const rest = items.filter(item => item.type !== 3 && item !== focus);
  const wanted = rest.filter(item => item.type === 1);
  return { focus, queue, wanted, others: wanted.length ? wanted : rest };
}
