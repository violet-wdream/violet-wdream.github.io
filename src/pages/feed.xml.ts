import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../config';
import { getExcerpt, getPostUrl, getSortedPosts } from '../utils/posts';

export async function GET(context: APIContext) {
  const posts = await getSortedPosts();
  return rss({
    title: SITE.title,
    description: SITE.description,
    site: context.site || SITE.url,
    items: posts.slice(0, 15).map((post) => ({
      title: post.data.title,
      pubDate: post.data.date,
      description: post.data.description || getExcerpt(post.body, 220),
      link: getPostUrl(post),
      categories: post.data.tags,
    })),
    customData: '<language>zh-cn</language>',
  });
}
