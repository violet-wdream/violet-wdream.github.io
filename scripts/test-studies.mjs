import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { newStudy } from './new-study.mjs';
import { newTopic } from './new-topic.mjs';
import { parseStudyHeader, readStudyHeader, splitStudy } from './study-header.mjs';
import { studyEntries, topicEntries } from './study-source.mjs';

function fixture(t) {
  const root = realpathSync('node_modules');
  const dir = mkdtempSync(join(root, '.study-test-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(dir)), root);
    rmSync(dir, { recursive: true, force: true });
  });
  const games = join(dir, 'live2d-spine');
  mkdirSync(games);
  return games;
}

const header = [
  '# 新作（New Game / Alias）',
  '',
  '- 模型类型',
  '  - [x] Spine',
  '  - [X] Dragon Bones',
  '  - [ ] Live2D',
  '',
  '- 游戏引擎',
  '  - [x] Godot',
  '  - [ ] Unreal Engine',
  '',
  '- 标记',
  '  - [ ] 关服',
  '  - [x] TODO',
  '',
  '- 平台',
  '  - [x] Windows & PC',
  '  - [ ] iOS',
  '',
].join('\n');
const body = '## 关服\n\n- [x] private\n- [x] Unity\n\n~~~txt\n2026.1.1 Sample\n~~~\n\n2026.2.3 补图\n';

test('a game filename defines its URL, only the nested header tasks define facets', t => {
  const dir = fixture(t);
  writeFileSync(join(dir, 'my-game.md'), header + '---\n\n' + body);
  const [game] = studyEntries(dir);
  assert.equal(game.id, 'my-game');
  assert.equal(game.data.source, undefined);
  assert.equal(game.data.title, '新作');
  assert.deepEqual(game.data.aliases, ['New Game', 'Alias']);
  assert.deepEqual(game.data.models, ['Spine', 'Dragon Bones']);
  assert.equal(game.data.engine, 'Godot');
  assert.equal(game.data.status, 'TODO');
  assert.deepEqual(game.data.attributes, [{ name: '平台', values: ['Windows & PC'] }]);
  assert.equal(game.data.private, false);
  assert.equal(game.body, body);
  assert.deepEqual(game.data.updates, [{ date: '2026-02-03', note: '补图' }]);
});

test('read only the header even with a split UTF-8 character, CRLF and split separator', async () => {
  const raw = '\uFEFF' + header.replaceAll('\n', '\r\n') + '---\r\n\r\n' + body;
  async function* chunks() {
    const bytes = Buffer.from(raw);
    const end = bytes.indexOf('---');
    yield bytes.subarray(0, 6);
    yield bytes.subarray(6, end + 2);
    yield bytes.subarray(end + 2, end + 5);
    assert.fail('The body must not be read');
  }
  const result = await readStudyHeader(chunks());
  assert.equal(parseStudyHeader(result).data.title, '新作');
  assert.equal(splitStudy(raw).body, body);
  await assert.rejects(readStudyHeader([Buffer.from(header)]), /分隔线/);
});

test('invalid choices include the filename and conflicting values', () => {
  const check = input => parseStudyHeader(input, 'demo.md');
  assert.throws(() => check(header.replace('[ ] Unreal', '[x] Unreal')), /demo\.md.*游戏引擎.*Godot.*Unreal/);
  assert.throws(() => check(header.replace('[ ] 关服', '[x] 关服')), /demo\.md.*标记.*关服.*TODO/);
  assert.throws(() => check(header.replace('TODO', '其他')), /未知标记/);
  assert.throws(() => check(header.replace('Dragon Bones', 'Spine')), /重复选项/);
  assert.throws(() => check(header.replace('[ ] Live2D', 'Live2D')), /模型类型/);
  assert.equal(check('# 游戏').data.status, '未标注');
  assert.equal(check('# 游戏 #private').data.private, true);
});

test('new articles collect checked and unchecked options, without inheriting selections or private data', async t => {
  const dir = fixture(t);
  mkdirSync(join(dir, 'private'));
  writeFileSync(join(dir, 'game.md'), header + '---\n' + body);
  writeFileSync(join(dir, 'second.md'), header.replace('Godot', 'godot') + '---\n');
  writeFileSync(join(dir, 'private', 'local.md'), header.replace('Godot', 'LocalOnly') + '---\n');
  writeFileSync(join(dir, 'hidden.md'), header.replace('Godot', 'TaggedOnly') + '\n- [x] private\n---\n');
  const file = await newStudy(dir, '另一款（Other Game）', { slug: 'another-game' });
  const text = readFileSync(file, 'utf8');
  assert.equal((text.match(/godot/ig) ?? []).length, 1);
  for (const value of ['Dragon Bones', 'Unreal Engine', 'Windows & PC', 'iOS']) {
    assert.ok(text.includes('  - [ ] ' + value));
  }
  assert.doesNotMatch(text, /\[[xX]\]|LocalOnly|TaggedOnly|补图/);
  const { data } = parseStudyHeader(splitStudy(text).header);
  assert.deepEqual(data.models, []);
  assert.deepEqual(data.attributes, []);
  assert.equal(data.engine, undefined);
  assert.equal(data.status, '未标注');
  assert.equal(splitStudy(text).body, '');
  assert.deepEqual(studyEntries(dir).map(entry => entry.data.engine), [undefined, 'Godot', 'Godot']);
  assert.equal(studyEntries(dir, true).length, 5);
  await assert.rejects(newStudy(dir, 'Test', { slug: 'another-game' }), /已存在/);
  assert.equal(readFileSync(file, 'utf8'), text);
  for (const slug of ['updates', '../test', 'a/b', 'NUL']) {
    await assert.rejects(newStudy(dir, 'Test', { slug }), /文件名/);
  }
  const local = await newStudy(dir, '本地笔记', { private: true });
  assert.equal(local, join(dir, 'private', '本地笔记.md'));
  assert.equal(studyEntries(dir).length, 3);
});

test('topic settings, optional pages and slugs are independent of the game library', t => {
  const root = dirname(fixture(t));
  const dir = newTopic(root, 'Unity 开发笔记', 'unity');
  const index = join(dir, '_index.md');
  const original = readFileSync(index, 'utf8');
  assert.equal(topicEntries(root)[0].data.history, true);
  assert.deepEqual(studyEntries(dir), []);
  assert.throws(() => newTopic(root, '重复目录', 'unity'), /已存在/);
  assert.throws(() => newTopic(root, '非法路径', '../other'), /文件名/);
  const intro = original.replace('[ ] 笔记', '[x] 笔记').replace('[x] 更新日志', '[ ] 更新日志')
    .replace('[x] 文章索引', '[ ] 文章索引').replace('[ ] 专题介绍', '[x] 专题介绍') + '专题说明';
  writeFileSync(index, intro);
  const [topic] = topicEntries(root);
  assert.equal(topic.id, 'unity');
  assert.equal(topic.data.title, 'Unity 开发笔记');
  assert.equal(topic.data.description, '专题说明');
  assert.deepEqual(topic.data.tags, ['笔记']);
  assert.equal(topic.data.history, false);
  assert.equal(topic.data.intro, true);
  assert.equal(topic.data.index, false);
  writeFileSync(index, intro.replace('[x] 专题介绍', '[ ] 专题介绍'));
  assert.throws(() => topicEntries(root), /至少勾选/);
  writeFileSync(index, intro.replace(/\d{4}-\d\d-\d\d/, '2026-02-30'));
  assert.throws(() => topicEntries(root), /发布日期/);
  writeFileSync(index, intro.replace('# Unity 开发笔记', '# Unity 开发笔记 #private'));
  assert.deepEqual(topicEntries(root), []);
  assert.equal(topicEntries(root, true, 'unity')[0].data.private, true);
});

test('templates collect only this topic’s options and keep drafts out of public files', async t => {
  const games = fixture(t);
  const dir = newTopic(dirname(games), 'Unity 开发笔记', 'unity');
  const slug = 'azur-lane';
  writeFileSync(join(games, slug + '.md'), header + '---\n');
  const article = await newStudy(dir, '动画系统（Animation）', { slug });
  const original = readFileSync(article, 'utf8');
  assert.doesNotMatch(original, /模型类型|游戏引擎|Windows|关服/);
  const selected = original.replace('[ ] 已完成', '[x] 已完成')
    .replace('---', '- 技术方向\n  - [x] 动画\n  - [ ] 灯光\n\n---');
  writeFileSync(article, selected + body);
  const draft = await newStudy(dir, '草稿', { private: true });
  writeFileSync(draft, '# 草稿\n\n- 技术方向\n  - [x] 草稿选项\n\n---\n');
  writeFileSync(join(dir, 'hidden.md'), '# 隐藏 #private\n\n- 标记\n  - [x] 隐藏选项\n\n---\n');
  const [entry] = studyEntries(dir);
  assert.equal(entry.data.source, undefined);
  assert.equal(entry.body, body);
  assert.deepEqual(entry.data.updates, [{ date: '2026-02-03', note: '补图' }]);
  assert.deepEqual(studyEntries(dir, false, false)[0].data.updates, []);
  assert.deepEqual(entry.data.attributes, [
    { name: '标记', values: ['已完成'] }, { name: '技术方向', values: ['动画'] },
  ]);
  assert.equal(studyEntries(dir).length, 1);
  assert.equal(studyEntries(dir, true).length, 3);
  const next = readFileSync(await newStudy(dir, '渲染', { slug: 'render' }), 'utf8');
  assert.match(next, /- 技术方向\n  - \[ \] 动画\n  - \[ \] 灯光/);
  assert.doesNotMatch(next, /\[x\]|草稿选项|隐藏选项|补图/);
});
