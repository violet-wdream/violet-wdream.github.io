import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { studyId, topicId } from './study-source.mjs';
import { parseStudyHeader, splitStudy } from './study-header.mjs';

export function newTopic(root, title, slug) {
  title = title.trim().replace(/^#\s+/, '');
  if (!title || /[\r\n]/.test(title)) throw new Error('请输入一行专题名称');
  const id = topicId(slug ?? studyId(title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')));
  const dir = join(root, id);
  if (existsSync(dir)) throw new Error('专题目录已存在 ' + dir);
  const date = new Date();
  const today = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const index = [
    '# ' + title, '',
    '- 发布日期', '  - [x] ' + today, '',
    '- 标签', '  - [ ] 笔记', '',
    '- 功能', '  - [x] 文章索引', '  - [x] 更新日志', '  - [ ] 专题介绍', '',
    '---', '', '',
  ].join('\n');
  const template = [
    '- 分类', '  - [ ] 基础', '  - [ ] 进阶', '',
    '- 标记', '  - [ ] TODO', '  - [ ] 已完成', '',
  ].join('\n');
  parseStudyHeader(splitStudy(index).header, dir, false);
  mkdirSync(root, { recursive: true });
  mkdirSync(dir);
  writeFileSync(join(dir, '_template.md'), template, { flag: 'wx' });
  writeFileSync(join(dir, '_index.md'), index, { flag: 'wx' });
  return dir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { positionals, values } = parseArgs({
    allowPositionals: true, options: { slug: { type: 'string' }, help: { type: 'boolean' } },
  });
  if (values.help || !positionals.length) {
    console.log('npm run topic:new -- "专题标题" [--slug topic-name]');
    if (!values.help) process.exitCode = 1;
  } else {
    try {
      const dir = newTopic(resolve('src/content/topics'), positionals.join(' '), values.slug);
      console.log('已创建 ' + relative(process.cwd(), dir));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
