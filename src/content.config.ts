import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';
import { readFileSync } from 'node:fs';
import { imageSizes } from '../scripts/rehype-post-media.mjs';
import { postTags } from '../scripts/post-tags.mjs';

const markdown = glob({
  base: './src/content/posts',
  pattern: import.meta.env.DEV ? '**/*.md' : ['**/*.md', '!private/**'],
});

const posts = defineCollection({
  loader: {
    ...markdown,
    load(context) {
      // The glob loader normally reuses HTML based on Markdown alone. Also
      // invalidate that HTML when the media transform or its dimensions change.
      const media = context.generateDigest({
        imageSizes,
        transform: readFileSync(new URL('../scripts/rehype-post-media.mjs', import.meta.url), 'utf8'),
      });
      return markdown.load({
        ...context,
        generateDigest: data => context.generateDigest({ media, data }),
      });
    },
  },
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    tags: z.union([z.array(z.string()), z.string()]).optional(),
    description: z.string().optional(),
    image: z.string().optional(),
    layout: z.string().optional(),
    share: z.union([z.boolean(), z.string()]).optional(),
  }).transform(({ tags, ...data }) => ({ ...data, ...postTags(tags) })),
});

export const collections = { posts };
