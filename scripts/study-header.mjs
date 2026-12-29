import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmTaskListItemFromMarkdown } from 'mdast-util-gfm-task-list-item';
import { gfmTaskListItem } from 'micromark-extension-gfm-task-list-item';
import { markers } from '../src/utils/study-markers.mjs';

const tasks = { extensions: [gfmTaskListItem()], mdastExtensions: [gfmTaskListItemFromMarkdown()] };
const limit = 64 * 1024;
const separator = /^---[ \t]*\r?$/m;
const defaults = new Map([
  ['模型类型', ['Live2D', 'Spine', 'UnityAnim']],
  ['游戏引擎', ['Unity', 'Cocos', 'LayaAir']],
  ['标记', markers.filter(value => value !== '未标注')],
]);
const key = value => value.normalize('NFKC').toLowerCase();
const isPrivate = value => /^#?private$/i.test(value);

// The generator and the staged-file check stop at the first separator.
// Do not inspect unrelated task lists, headings or code in the article.
export async function readStudyHeader(stream, file = '') {
  const buffer = Buffer.allocUnsafe(limit);
  let length = 0;
  let start = 0;
  for await (const chunk of stream) {
    for (const byte of chunk) {
      if (length === limit) throw new Error(file + ' 分类区超过 64 KiB 或缺少 --- 分隔线');
      buffer[length++] = byte;
      if (byte !== 10) continue;
      if (buffer[start] === 45 && separator.test(buffer.toString('utf8', start, length - 1))) {
        return buffer.toString('utf8', 0, start);
      }
      start = length;
    }
  }
  const raw = buffer.toString('utf8', 0, length);
  if (/(^|[\\/])_template\.md$/i.test(file)) return raw;
  return splitStudy(raw, file).header;
}

export function splitStudy(raw, file = '') {
  const match = separator.exec(raw.slice(0, limit));
  if (!match || Buffer.byteLength(raw.slice(0, match.index + match[0].length)) > limit) {
    throw new Error(file + ' 缺少分类区末尾的 --- 分隔线或分类区超过 64 KiB');
  }
  return {
    header: raw.slice(0, match.index),
    body: raw.slice(match.index + match[0].length).replace(/^\n(?:\r?\n)?/, ''),
  };
}

export function parseStudyHeader(header, file = '', game = true) {
  const fail = message => { throw new Error(file + ' ' + message); };
  const text = header.replace(/^\uFEFF/, '').trim();
  const [h1, ...lists] = fromMarkdown(text, tasks).children;
  if (h1?.type !== 'heading' || h1.depth !== 1) fail('首行需要 # 标题');
  const line = text.slice(h1.position.start.offset, h1.position.end.offset).replace(/^#\s+/, '').trim();
  let local = /\s+#private$/i.test(line);
  const heading = line.replace(/\s+#private$/i, '').trim();
  const names = heading.match(/^(.+?)\s*[（(]([^()（）]+)[）)]$/);
  const title = (names?.[1] ?? heading).trim();
  if (!title || title === '#') fail('标题不能为空');
  const aliases = names ? names[2].split(/[/／]/).map(s => s.trim()).filter(Boolean) : [];
  const groups = new Map();
  const label = node => {
    if (node?.type !== 'paragraph' || node.position.start.line !== node.position.end.line) fail('分类及选项须各占一行');
    return text.slice(node.position.start.offset, node.position.end.offset).trim();
  };

  for (const list of lists) {
    if (list.type !== 'list' || list.ordered) fail('标题下方只填写分类列表，正文请放在 --- 之后');
    for (const group of list.children) {
      const [nameNode, options] = group.children;
      const name = label(nameNode);
      if (group.checked !== null && isPrivate(name) && !options) {
        local ||= group.checked;
        continue;
      }
      if (group.checked !== null || group.children.length !== 2 || options.type !== 'list' || options.ordered) {
        fail('“' + name + '”下需要缩进的 - [ ] 选项');
      }
      if (groups.has(name)) fail('重复分类“' + name + '”');
      const values = new Map();
      const seen = new Set();
      groups.set(name, values);
      for (const item of options.children) {
        if (item.checked === null || item.children.length !== 1) fail('“' + name + '”请使用 - [ ] 或 - [x]');
        let value = label(item.children[0]);
        if (isPrivate(value)) {
          local ||= item.checked;
          continue;
        }
        if (game) {
          value = defaults.get(name)?.find(option => key(option) === key(value)) ?? value;
          if (name === '标记' && !markers.includes(value)) fail('未知标记“' + value + '”，请使用 ' + markers.join('、'));
        }
        if (seen.has(key(value))) fail('“' + name + '”重复选项“' + value + '”');
        seen.add(key(value));
        values.set(value, item.checked);
      }
    }
  }
  const selected = name => [...(groups.get(name) ?? [])].filter(([, checked]) => checked).map(([value]) => value);
  const single = name => {
    const values = selected(name);
    if (values.length > 1) fail('“' + name + '”只能勾选一项，当前为 ' + values.join('、'));
    return values[0];
  };
  const attributes = [...groups.keys()].filter(name => !game || !defaults.has(name))
    .map(name => ({ name, values: selected(name) })).filter(group => group.values.length);
  const data = {
    title, heading, aliases, models: game ? selected('模型类型') : [], engine: game ? single('游戏引擎') : undefined,
    status: (game && single('标记')) || '未标注', attributes, private: local,
  };
  return { data, groups };
}

// Templates contain only the list of options, no article heading or body.
export function parseTemplate(text, file, game) {
  return parseStudyHeader('# Template\n\n' + text, file, game);
}

// Reuse the first spelling in a group so Godot and godot share a filter.
export function registerOptions(groups, name, values) {
  if (!groups.has(name)) groups.set(name, new Map());
  const options = groups.get(name);
  return Array.from(values, value => {
    const id = key(value);
    if (!options.has(id)) options.set(id, value);
    return options.get(id);
  });
}

// Unchecked options are reusable suggestions, never public facets.
export function studyTemplate(heading, headers = [], game = true) {
  const groups = new Map();
  if (game) for (const [name, values] of defaults) registerOptions(groups, name, values);
  for (const header of headers) {
    for (const [name, options] of header.groups) {
      if (options.size && (!game || name !== '标记')) registerOptions(groups, name, options.keys());
    }
  }
  const blocks = ['# ' + heading];
  for (const [name, options] of groups) {
    const choices = [...options.values()].map(value => '  - [ ] ' + value);
    blocks.push(['- ' + name, ...choices].join('\n'));
  }
  return [...blocks, '---', ''].join('\n\n');
}
