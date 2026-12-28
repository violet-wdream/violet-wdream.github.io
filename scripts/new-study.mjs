import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parseStudyHeader, readStudyHeader, splitStudy, studyTemplate } from './study-header.mjs';
import { studyFiles, studyId } from './study-source.mjs';

export async function newStudy(base, heading, { slug, private: local = false } = {}) {
  if (!heading.trim() || /[\r\n]/.test(heading)) throw new Error('请输入一行游戏名称');
  const title = heading.trim().replace(/^#\s+/, '');
  const name = title.replace(/[（(][^()（）]+[）)]$/, '').normalize('NFKC').trim();
  const id = studyId(slug || name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''));
  const headers = [];
  for (const file of studyFiles(base, true)) {
    if (id === file.id) throw new Error('游戏文件已存在 ' + file.path);
    if (!local && file.local) continue;
    const stream = createReadStream(file.path, { highWaterMark: 1024 });
    const parsed = parseStudyHeader(await readStudyHeader(stream, file.path), file.path);
    if (local || !parsed.data.private) headers.push(parsed);
  }
  const template = studyTemplate(title, headers);
  const directory = local ? join(base, 'private') : base;
  const file = join(directory, id + '.md');
  parseStudyHeader(splitStudy(template, file).header, file);
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, template, { flag: 'wx' });
  return file;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { slug: { type: 'string' }, private: { type: 'boolean' }, help: { type: 'boolean' } },
  });
  if (values.help) {
    console.log('npm run study:new -- "游戏名（别名）" [--slug game-name] [--private]');
    return;
  }
  let heading = positionals.join(' ');
  if (!heading) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try { heading = await rl.question('游戏名称（可在括号内填写别名） › '); }
    finally { rl.close(); }
  }
  const file = await newStudy(resolve('src/content/studies'), heading, values);
  console.log('已创建 ' + relative(process.cwd(), file));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
