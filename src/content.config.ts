import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob, type Loader } from 'astro/loaders';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { imageSizes } from '../scripts/rehype-post-media.mjs';
import { postTags } from '../scripts/post-tags.mjs';
import { studyEntries } from '../scripts/study-source.mjs';
import { markers } from './utils/study-markers.mjs';

function withMediaDigest(markdown: Loader): Loader {
  return {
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
  };
}

const posts = defineCollection({
  loader: withMediaDigest(glob({
    base: './src/content/posts',
    pattern: import.meta.env.DEV ? '**/*.md' : ['**/*.md', '!private/**'],
  })),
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

const studies = defineCollection({
  loader: withMediaDigest({
    name: 'study-markdown',
    async load({ config, store, watcher, generateDigest, parseData, renderMarkdown, logger }) {
      const root = fileURLToPath(config.root);
      const base = join(root, 'src/content/studies');
      const sync = async () => {
        const entries = studyEntries(base, import.meta.env.DEV);
        const stale = new Set(store.keys());
        for (const { id, body, data, path } of entries) {
          stale.delete(id);
          const filePath = relative(root, path).replaceAll('\\', '/');
          const digest = generateDigest({ filePath, body, data });
          if (store.get(id)?.digest === digest) continue;
          store.set({
            id, body, digest, filePath,
            data: await parseData({ id, data, filePath }),
            rendered: await renderMarkdown(body, { fileURL: pathToFileURL(path) }),
          });
        }
        for (const id of stale) store.delete(id);
      };
      await sync();
      // Serialize saves so an old render cannot replace a newer edit.
      if (watcher) {
        watcher.add(base);
        let pending = Promise.resolve();
        watcher.on('all', (event, file) => {
          if (!['add', 'change', 'unlink'].includes(event) || !/\.md$/i.test(file)) return;
          const dir = dirname(resolve(file));
          if (dir !== base && dir !== join(base, 'private')) return;
          pending = pending.then(sync).catch(error => logger.error(String(error)));
        });
      }
    },
  }),
  schema: z.object({
    title: z.string().min(1),
    heading: z.string(),
    aliases: z.array(z.string()).default([]),
    order: z.number().int().positive(),
    source: z.tuple([z.union([z.literal(1), z.literal(2)]), z.number().int().positive()]).optional(),
    models: z.array(z.string().min(1)),
    engine: z.string().min(1).optional(),
    attributes: z.array(z.object({ name: z.string(), values: z.array(z.string()) })),
    status: z.enum(markers).default('未标注'),
    updates: z.array(z.object({ date: z.iso.date(), note: z.string() })).default([]),
    private: z.boolean(),
  }),
});

export const collections = { posts, studies };
