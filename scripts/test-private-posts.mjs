import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readHeader } from './check-private-posts.mjs';

test('only the frontmatter is consumed, including a split closing fence', async () => {
  const head = '\uFEFF\r\n---\r\ntags: [笔记, private]\r\n---';
  async function* input() {
    yield Buffer.from(head.slice(0, -2));
    yield Buffer.from('--\r\n正文');
    assert.fail('The next body chunk must never be requested');
  }
  assert.equal(await readHeader(input()), head);
  assert.equal(await readHeader([Buffer.from('# Example\n---\ntags: private\n---')]), '');
  await assert.rejects(readHeader([Buffer.from('---\ntags: private\n')]), /closing fence/);
  await assert.rejects(readHeader([Buffer.from('---\n' + 'x'.repeat(65536))]), /too long/);
});

test('real commits use the index and reject private tags and forced private files without a build', t => {
  const root = fs.realpathSync('node_modules');
  const dir = fs.mkdtempSync(path.join(root, '.post-hook-test-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(dir)), root);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(dir, 'empty.config') };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) delete env[key];
  function run(bin, args, status = 0) {
    const result = spawnSync(bin, args, { cwd: dir, env, encoding: 'utf8', windowsHide: true, timeout: 15000 });
    if (result.error) throw result.error;
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  }
  const git = (...args) => run('git', args);
  const commit = (status = 0) => run('git', ['commit', '-qm', 'test'], status);
  function write(file, content) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
  for (const file of ['.githooks/pre-commit', '.gitignore', 'scripts/check-private-posts.mjs', 'scripts/post-tags.mjs',
    'scripts/install-hooks.mjs', 'scripts/study-header.mjs', 'src/utils/study-markers.mjs']) {
    write(file, fs.readFileSync(file));
  }
  fs.chmodSync(path.join(dir, '.githooks/pre-commit'), 0o755);
  git('init', '-q');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  run(process.execPath, ['scripts/install-hooks.mjs']);
  assert.equal(git('config', '--get', 'core.hooksPath').trim(), '.githooks');

  const file = 'src/content/posts/测试 文章.md';
  const local = 'src/content/posts/private/notes.md';
  const visible = '---\ntags: Unity\n---\nExample\ntags: private\n' + 'x'.repeat(256 * 1024);
  const hidden = '---\ntags:\n  - Unity\n  - " PrIvAtE "\n---\n';
  write(file, visible);
  git('add', '--', file);
  write(file, hidden);
  commit();

  git('add', '--', file);
  const staged = git('rev-parse', ':' + file);
  write(file, visible);
  write(local, visible);
  git('add', '-f', '--', local);
  const errors = commit(1);
  assert.match(errors, /暂存版本含 private 标签/);
  assert.match(errors, /私有目录/);
  assert.equal(git('rev-parse', ':' + file), staged);
  assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), visible);

  write(file, '---\ntags: private\n---');
  git('add', '--', file);
  git('rm', '--cached', '--', local);
  assert.match(commit(1), /暂存版本含 private 标签/);
  fs.unlinkSync(path.join(dir, file));
  git('add', '-u');
  commit();

  const game = 'src/content/topics/live2d-spine/sample.md';
  const draft = 'src/content/topics/live2d-spine/private/draft.md';
  const gameText = '# 示例\n\n- 模型类型\n  - [x] Spine\n\n---\n\n- [x] private\n';
  write(game, gameText.replace('Spine', 'private'));
  git('add', '--', game);
  write(game, gameText);
  write(draft, gameText);
  git('check-ignore', '--', draft);
  git('add', '-f', '--', draft);
  const rejected = commit(1);
  assert.ok(rejected.includes(game) && rejected.includes(draft));
  assert.match(rejected, /暂存版本含 private 标签/);
  git('rm', '--cached', '--', draft);
  git('add', '--', game);
  commit();

  const topic = 'src/content/topics/unity/';
  const choices = '- 标记\n  - [x] 已完成\n';
  write(topic + '_index.md', '# Unity\n\n---\n');
  write(topic + '_template.md', choices.replace('[x]', '[ ]'));
  write(topic + 'animation.md', '# 动画系统\n\n' + choices + '\n---\n\n- [x] private\n');
  git('add', '--', topic);
  commit();
  write(topic + 'private/local.md', '# 草稿\n\n---\n');
  git('check-ignore', '--', topic + 'private/local.md');
  write(topic + 'animation.md', '# 动画系统\n\n- [x] private\n\n---\n');
  git('add', '--', topic);
  git('add', '-f', '--', topic + 'private/local.md');
  const failed = commit(1);
  assert.match(failed, /暂存版本含 private 标签.*animation\.md/);
  assert.match(failed, /私有目录.*private\/local\.md/);
});
