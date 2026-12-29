import { formatDate, getCleanExcerpt, getPostUrl, getSearchText, getSortedPosts, topicSections } from '../utils/posts';
import { originalPost, studyUrl } from '../utils/studies';

export interface SearchRecord {
  title: string;
  url: string;
  date: string;
  tags: string[];
  excerpt: string;
  content: string;
  topic?: string;
}

export async function GET() {
  const [posts, topics] = await Promise.all([getSortedPosts(), topicSections()]);
  const payload: SearchRecord[] = posts.map((post) => ({
    title: post.data.title,
    url: getPostUrl(post),
    date: formatDate(post.data.date),
    tags: post.data.tags,
    excerpt: post.data.description || getCleanExcerpt(post.body, post.data.title, 140),
    content: getSearchText(post.body),
  }));

  // Retain the existing posts' full text without indexing the game library bodies.
  for (const { topic, entries } of topics) {
    for (const entry of entries) {
      const original = originalPost(entry);
      if (!original) continue;
      const { title, attributes } = entry.data;
      payload.push({
        title, url: studyUrl(entry), date: original.date, topic: topic.data.title,
        tags: [...new Set([...original.tags, ...attributes.flatMap(group => group.values)])],
        excerpt: getCleanExcerpt(entry.body, title, 140),
        content: getSearchText(entry.body),
      });
    }
  }

  return new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}
