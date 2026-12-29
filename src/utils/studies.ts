import type { CollectionEntry } from 'astro:content';
import legacyPosts from '../data/post-legacy.json';
import { gameTopic } from './study-markers.mjs';

export type Topic = CollectionEntry<'topics'>;
export type Study = CollectionEntry<'studies'>;
export type Volume = 1 | 2;

export const topicUrl = (id: string) => '/archive/' + id + '/';
export const gameUrl = topicUrl(gameTopic);

// Use the complete topic/article ID. Two topics may use the same filename.
const originals = new Map(Object.entries(legacyPosts));
export const originalPost = (entry: Study) => originals.get(entry.id);

export function sourceVolume(post: CollectionEntry<'posts'>): Volume | undefined {
  const name = post.filePath?.split(/[\\/]/).pop();
  if (name === '2024-01-30- Live2D Spine资源解包1.md') return 1;
  if (name === '2024-01-30- Live2D Spine资源解包2.md') return 2;
}

export const studyUrl = (entry: Study) => '/archive/' + entry.id + '/';
export const volumeUrl = (volume: Volume) => '/2024/01/Live2D-Spine资源解包' + volume + '/';
export const studyNumber = (entry: Study) => String(entry.data.order).padStart(2, '0');

export function updatesFor(entries: Study[]) {
  return entries.flatMap(entry => entry.data.updates.map(update => ({ ...update, entry })))
    .sort((a, b) => b.date.localeCompare(a.date));
}
