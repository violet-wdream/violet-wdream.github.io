import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parseStudyHeader, parseTemplate, readStudyHeader, splitStudy, studyTemplate } from './study-header.mjs';
import { studyFiles, studyId, topicId } from './study-source.mjs';
import { gameTopic } from '../src/utils/study-markers.mjs';

export async function newStudy(base, heading, { slug, private: local = false } = {}) {
  if (!heading.trim() || /[\r\n]/.test(heading)) throw new Error('请输入一行文章标题');
  const game = basename(base) === gameTopic;
  const title = heading.trim().replace(/^#\s+/, '');
  const name = title.replace(/[（(][^()（）]+[）)]$/, '').normalize('NFKC').trim();
  const id = studyId(slug || name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''));
  const headers = [];
  const preset = join(base, '_template.md');
  if (existsSync(preset)) {
    const template = await readStudyHeader(createReadStream(preset), preset);
    const parsed = parseTemplate(template, preset, game);
    if (parsed.data.private) throw new Error('模板中不能勾选 private，请创建私有文章');
    headers.push(parsed);
  }
  for (const file of studyFiles(base, true)) {
    if (id === file.id) throw new Error('文章文件已存在 ' + file.path);
    if (!local && file.local) continue;
    const stream = createReadStream(file.path, { highWaterMark: 1024 });
    const parsed = parseStudyHeader(await readStudyHeader(stream, file.path), file.path, game);
    if (local || !parsed.data.private) headers.push(parsed);
  }
  const template = studyTemplate(title, headers, game);
  const directory = local ? join(base, 'private') : base;
  const file = join(directory, id + '.md');
  parseStudyHeader(splitStudy(template, file).header, file, game);
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, template, { flag: 'wx' });
  return file;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { slug: { type: 'string' }, private: { type: 'boolean' }, help: { type: 'boolean' } },
  });
  if (values.help || !positionals.length) {
    console.log('npm run topic:add -- <专题目录名> "文章标题（别名）" [--slug article-name] [--private]');
    if (!values.help) process.exitCode = 1;
    return;
  }
  const base = resolve('src/content/topics', topicId(positionals.shift()));
  if (!existsSync(join(base, '_index.md'))) throw new Error('找不到专题，请先使用 npm run topic:new 创建');
  let heading = positionals.join(' ');
  if (!heading) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try { heading = await rl.question('文章标题（可在括号内填写别名） › '); }
    finally { rl.close(); }
  }
  const file = await newStudy(base, heading, values);
  console.log('已创建 ' + relative(process.cwd(), file));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
