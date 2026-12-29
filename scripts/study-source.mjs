import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { parseStudyHeader, registerOptions, splitStudy } from './study-header.mjs';
import legacy from '../src/data/study-legacy.json' with { type: 'json' };
import { gameTopic } from '../src/utils/study-markers.mjs';

export const volumeFiles = [1, 2].map(n => '2024-01-30- Live2D Spine资源解包' + n + '.md');

// Positions are frozen for original volume bookmarks. Independent games need
// only their filename. They follow the original entries in filename order.
const sources = new Map();
for (const [i, ids] of legacy.entries()) {
  ids.forEach((id, j) => {
    if (id) sources.set(id, { order: sources.size, source: [i + 1, j + 1] });
  });
}

export function studyId(filename) {
  const id = filename.replace(/\.md$/i, '').normalize('NFKC').trim().replace(/\s+/g, '-').toLowerCase();
  if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(id) || /^(?:updates|guide|private|con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/.test(id)) {
    throw new Error('无效或保留的文件名 ' + filename);
  }
  return id;
}

export function topicId(name) {
  const id = studyId(name);
  if (name !== id) throw new Error('专题目录名应为 ' + id + '，当前为 ' + name);
  return id;
}

// _index.md owns the archive entry, even for a new topic with no articles.
export function topicEntries(root, dev = false, only) {
  const topics = [];
  for (const dir of readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name.startsWith('.') || (only && dir.name !== only)) continue;
    const base = join(root, dir.name);
    const path = join(base, '_index.md');
    if (!existsSync(path)) continue;
    const id = topicId(dir.name);
    const { header, body } = splitStudy(readFileSync(path, 'utf8'), path);
    const { data, groups } = parseStudyHeader(header, path, false);
    if (data.private && !dev) continue;
    const features = groups.get('功能');
    const tags = data.attributes.find(group => group.name === '标签')?.values ?? [];
    const dates = data.attributes.find(group => group.name === '发布日期')?.values ?? [];
    const date = dates[0] ?? statSync(path).mtime.toISOString().slice(0, 10);
    if (dates.length > 1 || !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
      throw new Error(path + ' 发布日期应为单个有效日期 YYYY-MM-DD');
    }
    const index = features?.get('文章索引') ?? true;
    const intro = features?.get('专题介绍') ?? false;
    if (!index && !intro) throw new Error(path + ' 请至少勾选文章索引或专题介绍');
    topics.push({ id, base, path, body, data: {
      title: data.heading, date, tags, private: data.private,
      description: body.trim().split(/\r?\n/)[0].replace(/^#+\s*/, '') || data.heading,
      index, intro, history: features?.get('更新日志') ?? true,
    } });
  }
  return topics.sort((a, b) => a.id.localeCompare(b.id, 'en'));
}

export function studyFiles(base, includePrivate = false) {
  const game = basename(base) === gameTopic;
  const files = [];
  const ids = new Set();
  for (const folder of includePrivate ? ['', 'private'] : ['']) {
    const dir = join(base, folder);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir, { withFileTypes: true })) {
      if (!file.isFile() || !/\.md$/i.test(file.name) || file.name.startsWith('.')) continue;
      if (file.name === '_index.md' || file.name === '_template.md') continue;
      const id = studyId(file.name);
      if (ids.has(id)) throw new Error('专题内文章网址重复 ' + id);
      ids.add(id);
      files.push({ id, path: join(dir, file.name), local: Boolean(folder) });
    }
  }
  const priority = id => game ? sources.get(id)?.order ?? sources.size : 0;
  return files.sort((a, b) => priority(a.id) - priority(b.id) || a.id.localeCompare(b.id, 'en', { numeric: true }));
}

// Dates occur as standalone headings, inline annotations and numbered quotes.
// Use only prose, so filenames, code examples and version strings stay out.
function datedNotes(body) {
  if (!/20\d\d[.-]\d{1,2}[.-]\d{1,2}/.test(body)) return [];
  const lines = fromMarkdown(body).children
    .filter(node => ['heading', 'paragraph', 'blockquote', 'list'].includes(node.type))
    .flatMap(node => body.slice(node.position.start.offset, node.position.end.offset).split('\n'))
    .map(s => s.trim().replace(/^[-*] +(?=20\d\d[.-])/, '')).filter(Boolean);
  const updates = new Map();
  const datePattern = /(20\d\d)[.-](\d{1,2})[.-](\d{1,2})(?!\d|[a-z])/i;
  for (const [i, line] of lines.entries()) {
    const match = datePattern.exec(line);
    if (!match) continue;
    const [raw, year, month, day] = match;
    const date = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
    if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) continue;
    const before = line.slice(0, match.index).replace(/^(?:#+\s*|>\s*(?:\d+\.\s*)?|—)/, '').trim();
    const after = line.slice(match.index + raw.length).trim();
    let note = after;
    if (before.endsWith('（截至')) note = before.slice(0, -3);
    else if (before && after.includes('未完待续')) note = line;
    else if (before.endsWith('。')) note = before;
    else if (before || /^-\d+:\d+/.test(after)) continue;
    if (!note) note = lines.slice(i + 1).find(s => !s.includes('](')) ?? '';
    if (note.endsWith('：')) {
      const item = lines.slice(i + 1, i + 8).find(s => /^\d+\.\s+spine\s+\d+/i.test(s));
      if (item) note = item.replace(/^\d+\.\s+/, '');
    }
    note = note.split('[')[0].trim();
    if (note && !datePattern.test(note.replace(raw, ''))) updates.set(date, { date, note });
  }
  return [...updates.values()];
}

export function studyEntries(base, dev = false, history = true) {
  const game = basename(base) === gameTopic;
  const entries = [];
  const groups = new Map();
  for (const { id, path, local } of studyFiles(base, dev)) {
    const { header, body } = splitStudy(readFileSync(path, 'utf8'), path);
    const { data } = parseStudyHeader(header, path, game);
    if (data.private && !dev) continue;
    data.models = registerOptions(groups, '模型类型', data.models);
    if (data.engine) data.engine = registerOptions(groups, '游戏引擎', [data.engine])[0];
    for (const attr of data.attributes) attr.values = registerOptions(groups, attr.name, attr.values);
    entries.push({
      id, path, body,
      data: {
        ...data, private: local || data.private, order: entries.length + 1,
        source: game ? sources.get(id)?.source : undefined, updates: history ? datedNotes(body) : [],
      },
    });
  }
  return entries;
}
