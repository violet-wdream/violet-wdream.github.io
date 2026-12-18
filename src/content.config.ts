import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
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
