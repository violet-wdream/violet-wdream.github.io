import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';
import { readFileSync } from 'node:fs';
import imageSizes from './data/post-image-sizes.json';

const markdown = glob({ pattern: '**/*.md', base: './src/content/posts' });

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
    tags: z
      .union([z.array(z.string()), z.string()])
      .optional()
      .default([])
      .transform((val) => (Array.isArray(val) ? val : [val])),
    description: z.string().optional(),
    image: z.string().optional(),
    layout: z.string().optional(),
    share: z.union([z.boolean(), z.string()]).optional(),
  }),
});

export const collections = { posts };
