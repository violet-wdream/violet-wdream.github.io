import { getCollection, type CollectionEntry } from 'astro:content';
import { library, sourceVolume } from './studies';

export type PostEntry = CollectionEntry<'posts'>;

export interface PostParams {
  year: string;
  month: string;
  slug: string;
}

export function getPostParams(post: PostEntry): PostParams {
  const date = post.data.date;
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');

  const rawName = (post.filePath ? post.filePath.split(/[\\/]/).pop()! : post.id)
    .replace(/\.md$/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}-/, '')
    .trim()
    .replace(/\s+/g, '-');

  return {
    year,
    month,
    slug: rawName,
  };
}

export function getPostUrl(post: PostEntry): string {
  if (sourceVolume(post)) return library.path;
  const { year, month, slug } = getPostParams(post);
  return `/${year}/${month}/${slug}/`;
}

export function isPrivatePost(post: PostEntry | CollectionEntry<'studies'>): boolean {
  return post.data.private || !!post.filePath?.replaceAll('\\', '/').startsWith('src/content/' + post.collection + '/private/');
}

export async function getStudies() {
  const records = await getCollection('studies', entry => import.meta.env.DEV || !isPrivatePost(entry));
  return records.sort((a, b) => a.data.order - b.data.order);
}

export async function getSortedPosts(): Promise<PostEntry[]> {
  // Apply the same policy to routes, adjacent links, the archive, search and RSS.
  const posts = await getCollection('posts', post => import.meta.env.DEV || !isPrivatePost(post));
  // The two original volumes are retained for incoming bookmarks and comments.
  // Only the public series description belongs in the feed and full-text index.
  return posts.filter(post => sourceVolume(post) !== 2).map(post => {
    if (!sourceVolume(post)) return post;
    return {
      ...post,
      rendered: undefined,
      body: [library.description, 'Live2D Spine资源解包1', 'Live2D Spine资源解包2'].join(' '),
      data: { ...post.data, title: library.title, description: library.description, tags: library.tags },
    };
  }).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export function formatDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPlainText(body = ''): string {
  return body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s*/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*_]{3,}\s*$/gm, ' ')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/若内容对你有所帮助[\s\S]*?[。！？](?:\s*（maybe）\s*[。.]?)?/g, ' ')
    .replace(/[*_~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getCleanExcerpt(body = '', title = '', maxLen = 120): string {
  let text = getPlainText(body);
  const cleanTitle = title.trim();
  if (cleanTitle && text.toLowerCase().startsWith(cleanTitle.toLowerCase())) {
    text = text.slice(cleanTitle.length).replace(/^[\s:：\-—·.,，。]+/, '').trim();
  }
  if (text.length < 12 || /^[\W_]+$/.test(text)) {
    return '';
  }
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen).trim()}…`;
}

export function getExcerpt(body = '', maxLen = 140): string {
  const text = getPlainText(body);
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen).trim()}…`;
}

export function getSearchText(body = ''): string {
  return body
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, ' $1 ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/```[^\n]*/g, ' ')
    .replace(/`/g, ' ')
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, ' ')
    .replace(/[#>*_~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getReadingTime(body = ''): number {
  const cjkCount = (body.match(/[\u4e00-\u9fa5]/g) || []).length;
  const latinWords = body
    .replace(/[\u4e00-\u9fa5]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.ceil(cjkCount / 300 + latinWords / 200);
  return Math.max(1, minutes);
}

export function getTagMap(posts: PostEntry[]): Array<[string, PostEntry[]]> {
  const map = new Map<string, PostEntry[]>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      const list = map.get(tag) || [];
      list.push(post);
      map.set(tag, list);
    }
  }
  return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh-CN'));
}
