import { getCollection, type CollectionEntry } from 'astro:content';
import { gameUrl, originalPost, sourceVolume, studyUrl, topicUrl, type Study, type Topic } from './studies';
import { gameTopic } from './study-markers.mjs';

export type PostEntry = CollectionEntry<'posts'>;

export type ArchiveEntry = PostEntry | Topic;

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

export function getPostUrl(post: ArchiveEntry): string {
  if (post.collection === 'topics') return topicUrl(post.id);
  if (sourceVolume(post)) return gameUrl;
  const { year, month, slug } = getPostParams(post);
  return `/${year}/${month}/${slug}/`;
}

export function isPrivatePost(post: ArchiveEntry | Study): boolean {
  return post.data.private || !!post.filePath?.replaceAll('\\', '/').startsWith('src/content/' + post.collection + '/private/');
}

export async function getStudies(topic?: string) {
  const records = await getCollection('studies', entry =>
    (!topic || topic === entry.data.topic) && (import.meta.env.DEV || !isPrivatePost(entry)));
  return records.sort((a, b) => a.data.topic.localeCompare(b.data.topic) || a.data.order - b.data.order);
}

async function getTopics(): Promise<Topic[]> {
  const topics = await getCollection('topics', entry => import.meta.env.DEV || !isPrivatePost(entry));
  return topics.map(topic => ({
    ...topic,
    data: { ...topic.data, description: getPlainText(topic.data.description) || topic.data.title },
  }));
}

function groupStudies(articles: Study[]) {
  const sections = new Map<string, Study[]>();
  for (const entry of articles) {
    const id = entry.data.topic;
    if (!sections.has(id)) sections.set(id, []);
    sections.get(id)!.push(entry);
  }
  return sections;
}

export async function topicSections() {
  const [topics, articles] = await Promise.all([getTopics(), getStudies()]);
  const sections = groupStudies(articles);
  return topics.map(topic => ({ topic, entries: sections.get(topic.id) ?? [] }));
}

export async function getSortedPosts(): Promise<ArchiveEntry[]> {
  const [posts, topics] = await Promise.all([
    getCollection('posts', post => !sourceVolume(post) && (import.meta.env.DEV || !isPrivatePost(post))),
    getTopics(),
  ]);
  // Each collection has a single landing page in the feed and site search.
  const summaries = topics.map(topic => ({
    ...topic,
    body: topic.data.description + (topic.id === gameTopic ? ' Live2D Spine资源解包1 Live2D Spine资源解包2' : ''),
  }));
  return [...posts, ...summaries].sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export interface ArchiveRow {
  title: string;
  url: string;
  date: Date;
  tags: string[];
  local: boolean;
  topic?: { title: string; url: string };
  index?: boolean;
}

export async function getArchive() {
  const [posts, articles] = await Promise.all([getSortedPosts(), getStudies()]);
  const sections = groupStudies(articles);
  const rows: ArchiveRow[] = [];
  const topics = [];
  for (const post of posts) {
    const { date, tags, title } = post.data;
    const url = getPostUrl(post);
    const local = isPrivatePost(post);
    if (post.collection === 'posts') {
      rows.push({ title, url, date, tags, local });
      continue;
    }
    const topic = { title, url };
    const entries = sections.get(post.id);
    topics.push({
      ...topic, description: post.data.description, local,
      count: entries?.length ?? 0, unit: post.id === gameTopic ? '款游戏' : '篇文章',
    });
    // Keep the game library, introduction-only topics and empty indexes as single entries.
    if (post.id === gameTopic || !post.data.index || !entries?.length) {
      rows.push({
        title: post.id === gameTopic ? '游戏索引' : post.data.index ? '文章索引' : '专题介绍',
        url, date, tags, local, topic, index: true,
      });
      continue;
    }
    for (const entry of entries) {
      const original = originalPost(entry);
      rows.push({
        title: entry.data.title, url: studyUrl(entry), topic, local: isPrivatePost(entry),
        date: original ? new Date(original.date) : date,
        tags: original?.tags ?? entry.data.attributes.find(group => group.name === '标签')?.values ?? tags,
      });
    }
  }
  rows.sort((a, b) => b.date.getTime() - a.date.getTime());
  return { posts: rows, topics, tags: archiveTags(rows) };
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

// Both the home preview and the full index start with the most connected tags.
function archiveTags(posts: ArchiveRow[]) {
  const map = new Map<string, ArchiveRow[]>();
  for (const post of posts) {
    for (const tag of post.tags) {
      const list = map.get(tag) || [];
      list.push(post);
      map.set(tag, list);
    }
  }
  return Array.from(map, ([name, entries]) => ({
    name, entries, count: entries.length,
    shared: entries.filter(post => post.tags.length > 1).length,
  })).sort((a, b) => b.shared - a.shared || b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}
