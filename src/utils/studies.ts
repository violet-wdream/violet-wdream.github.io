import type { CollectionEntry } from 'astro:content';

export type Study = CollectionEntry<'studies'>;
export type Volume = 1 | 2;

export const library = {
  title: 'Live2D / Spine 资源解包',
  path: '/archive/live2d-spine/',
  description: '按游戏名、别名、模型类型、引擎和标记查找 Live2D 与 Spine 资源解包笔记。',
  tags: ['Live2D', 'Spine', '逆向与安全'],
};

export function sourceVolume(post: CollectionEntry<'posts'>): Volume | undefined {
  const name = post.filePath?.split(/[\\/]/).pop();
  if (name === '2024-01-30- Live2D Spine资源解包1.md') return 1;
  if (name === '2024-01-30- Live2D Spine资源解包2.md') return 2;
}

export const studyUrl = (entry: Study) => library.path + entry.id + '/';
export const volumeUrl = (volume: Volume) => '/2024/01/Live2D-Spine资源解包' + volume + '/';
export const studyNumber = (entry: Study) => String(entry.data.order).padStart(2, '0');

export function updatesFor(entries: Study[]) {
  return entries.flatMap(entry => entry.data.updates.map(update => ({ ...update, entry })))
    .sort((a, b) => b.date.localeCompare(a.date));
}
