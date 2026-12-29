import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { postTags } from './post-tags.mjs';

// Git has no prefix-only blob command. Stop the pipe at the closing fence.
// Limit incomplete headers too, so a missing fence cannot buffer a whole post.
export async function readHeader(stream) {
  const header = Buffer.allocUnsafe(64 * 1024);
  let length = 0;
  let lineStart = 0;
  let opened = false;
  for await (const chunk of stream) {
    // A single pipe chunk can contain the header and the entire body.
    // Copy and decode only through the delimiter, even across chunk boundaries.
    for (const byte of chunk) {
      if (length === header.length) throw new Error('Header too long');
      header[length++] = byte;
      if (opened && length - lineStart === 3 && /^(---|\+\+\+)$/.test(header.toString('utf8', lineStart, length))) {
        return header.toString('utf8', 0, length);
      }
      if (byte !== 10) continue;
      if (!opened) {
        const first = header.toString('utf8', lineStart, length).trim();
        if (first && !/^(---|\+\+\+)/.test(first)) return '';
        opened = Boolean(first);
      }
      lineStart = length;
    }
  }
  if (opened) throw new Error('Missing closing fence');
  return length ? '' : null;
}

async function stagedHeader(file, read = readHeader) {
  // :path uses the caller's index, including partial commits and git commit -a.
  const child = spawn('git', ['cat-file', 'blob', ':' + file], {
    stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
  });
  const closed = once(child, 'close');
  try {
    const header = await read(child.stdout, file);
    if (header === null && (await closed)[0] !== 0) throw new Error('Cannot read staged blob');
    return header;
  } finally {
    child.kill();
    await closed;
  }
}

async function checkStagedPosts() {
  // With rename detection off, a move checks its destination and skips the deletion.
  const paths = execFileSync('git', [
    'diff', '--cached', '--no-renames', '--diff-filter=ACMT', '--name-only', '-z',
    '--', ':(icase)src/content/posts/', ':(icase)src/content/studies/', ':(icase)src/content/topics/',
  ], { encoding: 'utf8', windowsHide: true }).split('\0');

  let blocked = false;
  for (const file of paths) {
    if (/^src\/content\/(?:posts|studies|topics\/[^/]+)\/private\//i.test(file)) {
      console.error('[private] 私有目录中的文件不能提交', file);
    } else if (/\.md$/i.test(file)) {
      try {
        if (/^src\/content\/(?:studies|topics)\//i.test(file)) {
          const { readStudyHeader, parseStudyHeader, parseTemplate } = await import('./study-header.mjs');
          const { gameTopic } = await import('../src/utils/study-markers.mjs');
          const header = await stagedHeader(file, readStudyHeader);
          const parse = /\/_template\.md$/i.test(file) ? parseTemplate : parseStudyHeader;
          const game = file.startsWith('src/content/studies/') || file.startsWith('src/content/topics/' + gameTopic + '/');
          if (!parse(header, file, game && !file.endsWith('/_index.md')).data.private) continue;
        } else {
          const header = await stagedHeader(file);
          if (!header) continue;
          const { parseFrontmatter } = await import('@astrojs/markdown-remark');
          if (!postTags(parseFrontmatter(header).frontmatter.tags).private) continue;
        }
        console.error('[private] 暂存版本含 private 标签', file);
      } catch {
        console.error('[private] 无法检查暂存版本。请检查文章头部格式和本地依赖。', file);
      }
    } else {
      continue;
    }
    blocked = true;
  }
  if (blocked) {
    console.error('已阻止本次提交。请取消暂存上述文件，私有文章可移入对应集合的 private/ 目录。');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await checkStagedPosts();
