import { formatDate, getCleanExcerpt, getPostUrl, getSearchText, getSortedPosts } from '../utils/posts';

export interface SearchRecord {
  title: string;
  url: string;
  date: string;
  tags: string[];
  excerpt: string;
  content: string;
}

export async function GET() {
  const posts = await getSortedPosts();
  const payload: SearchRecord[] = posts.map((post) => ({
    title: post.data.title,
    url: getPostUrl(post),
    date: formatDate(post.data.date),
    tags: post.data.tags,
    excerpt: post.data.description || getCleanExcerpt(post.body, post.data.title, 140),
    content: getSearchText(post.body),
  }));

  return new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}
