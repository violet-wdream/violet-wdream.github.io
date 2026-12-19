import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { categories } from '../src/utils/acg.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const endpoint = 'https://api.bgm.tv';
const pageSize = 50;
const text = value => typeof value === 'string' ? value.trim() : '';
const count = value => Number.isSafeInteger(value) && value > 0 ? value : 0;

function readUsername(dir) {
  if (process.env.BANGUMI_USERNAME !== undefined) return process.env.BANGUMI_USERNAME.trim();
  const source = path.join(dir, '.env.local');
  if (!fs.existsSync(source)) return '';
  return parseEnv(fs.readFileSync(source, 'utf8')).BANGUMI_USERNAME?.trim() ?? '';
}

// The collection response also includes unrelated metadata. Only publish the
// fields displayed by /acg, and only accept images from Bangumi's CDN.
function cover(url) {
  if (!url) return '';
  try {
    const image = new URL(url);
    return image.origin === 'https://lain.bgm.tv' && !image.username && !image.password ? image.href : '';
  } catch {
    return '';
  }
}

function collectionItem(row, category) {
  const { subject, subject_id: id, updated_at: updatedAt, type } = row;
  if (!count(id) || subject?.id !== id || ![1, 2, 3, 4, 5].includes(type)
      || !Number.isFinite(Date.parse(updatedAt)) || !text(subject.name)) {
    throw new Error(category.label + '条目不完整');
  }
  const images = subject.images ?? {};
  const small = cover(images.common) || cover(images.medium) || cover(images.small);
  const large = cover(images.large) || cover(images.medium);
  return {
    id, subjectType: category.id, type, updatedAt,
    title: text(subject.name_cn) || text(subject.name),
    original: text(subject.name),
    date: /^\d{4}-\d{2}-\d{2}$/.test(subject.date) ? subject.date : '',
    cover: small || large, large: large || small,
    episodes: category.unit ? count(subject.eps) : 0,
    watched: category.unit ? count(row.ep_status) : 0,
    rating: count(row.rate) <= 10 ? count(row.rate) : 0,
    comment: text(row.comment),
  };
}

export async function fetchCollection(username, request = fetch) {
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(username)) {
    throw new Error('请检查 .env.local 中的 BANGUMI_USERNAME');
  }
  const items = new Map();
  let total;
  let offset = 0;
  do {
    const url = new URL('/v0/users/' + username + '/collections', endpoint);
    // Omitting subject_type requests all media in a single paginated collection.
    url.search = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
    const response = await request(url, {
      headers: { 'User-Agent': 'Wdream-ACG/1.0 (https://wdream.site)', Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error('Bangumi HTTP ' + response.status);
    const page = await response.json();
    if (!Number.isSafeInteger(page?.total) || page.total < 0 || page.offset !== offset ||
        !Array.isArray(page.data) || offset + page.data.length > page.total ||
        (!page.data.length && offset < page.total) || (total !== undefined && total !== page.total)) {
      throw new Error('收藏分页不完整或同步期间总数变化，请重试');
    }
    total = page.total;
    for (const row of page.data) {
      const category = categories.find(entry => entry.id === row.subject_type);
      if (row.private === true || !category) continue;
      if (row.private !== false) throw new Error('无法确认收藏可见性');
      const entry = collectionItem(row, category);
      if (items.has(entry.id)) throw new Error('同步期间收藏顺序发生变化，请重试');
      items.set(entry.id, entry);
    }
    offset += page.data.length;
  } while (offset < total);
  return { username, items: [...items.values()].sort((a, b) =>
    Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id - b.id) };
}

export async function syncBangumi(dir = root, request = fetch) {
  const username = readUsername(dir);
  const snapshot = await fetchCollection(username, request);
  const target = path.join(dir, 'src/data/acg.json');
  const content = JSON.stringify(snapshot, null, 2) + '\n';
  if (fs.existsSync(target) && fs.readFileSync(target, 'utf8').replaceAll('\r\n', '\n') === content) {
    return { count: snapshot.items.length, changed: false };
  }
  const temp = target + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, content);
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return { count: snapshot.items.length, changed: true };
}

// On Windows, Node fetch does not inherit the system proxy used by the browser.
// Respect explicit environment settings and only follow a local system proxy.
function useWindowsProxy() {
  if (process.platform !== 'win32' || !http.setGlobalProxyFromEnv || process.env.HTTPS_PROXY || process.env.HTTP_PROXY) return;
  try {
    const proxy = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "$p = [System.Net.WebRequest]::GetSystemWebProxy().GetProxy([uri]'https://api.bgm.tv'); if ($p.IsLoopback) { $p.AbsoluteUri }",
    ], { windowsHide: true, encoding: 'utf8', timeout: 3000 }).trim();
    if (proxy) http.setGlobalProxyFromEnv({ ...process.env, HTTPS_PROXY: proxy });
  } catch { /* Direct access still works on machines without PowerShell. */ }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes('--optional') && !readUsername(root)) process.exit(0);
    useWindowsProxy();
    const { count, changed } = await syncBangumi();
    console.log('[acg] 公开收藏 ' + count + ' 条，' + (changed ? '已同步' : '无变化'));
  } catch (error) {
    console.error('[acg] 同步失败，保留本地快照。' + error.message);
    if (!process.argv.includes('--optional')) process.exitCode = 1;
  }
}
