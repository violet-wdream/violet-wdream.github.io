import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { categories } from '../src/utils/acg.ts';
import { coverUrl } from '../src/utils/bangumi-images.ts';
import { syncImages } from './bangumi-images.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const endpoint = 'https://api.bgm.tv';
const pageSize = 50;
const validUsername = value => typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
const text = value => typeof value === 'string' ? value.trim() : '';
const count = value => Number.isSafeInteger(value) && value > 0 ? value : 0;

function readUsername(dir) {
  if (process.env.BANGUMI_USERNAME !== undefined) return process.env.BANGUMI_USERNAME.trim();
  const source = path.join(dir, '.env.local');
  if (!fs.existsSync(source)) return '';
  return parseEnv(fs.readFileSync(source, 'utf8')).BANGUMI_USERNAME?.trim() ?? '';
}

// Only publish the fields displayed by /acg.
function collectionItem(row, category) {
  const { subject, subject_id: id, updated_at: updatedAt, type } = row;
  if (!count(id) || subject?.id !== id || ![1, 2, 3, 4, 5].includes(type)
      || !Number.isFinite(Date.parse(updatedAt)) || !text(subject.name)) {
    throw new Error(category.label + '条目不完整');
  }
  const images = subject.images ?? {};
  const small = coverUrl(images.common) || coverUrl(images.medium) || coverUrl(images.small);
  const large = coverUrl(images.large) || coverUrl(images.medium);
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
  if (!validUsername(username)) {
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

// An empty array is a valid sync. Missing, malformed or cross-account snapshots cannot be published.
function cachedSnapshot(file, username) {
  let snapshot;
  try {
    snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return;
  }
  if (snapshot?.username !== username || !Array.isArray(snapshot.items)) return;
  const ids = new Set();
  for (const item of snapshot.items) {
    if (!count(item?.id) || ids.has(item.id) || !categories.some(c => c.id === item.subjectType)
        || ![1, 2, 3, 4, 5].includes(item.type) || !Number.isFinite(Date.parse(text(item.updatedAt)))
        || !text(item.title) || !text(item.original) || typeof item.comment !== 'string'
        || typeof item.date !== 'string' || item.cover !== coverUrl(item.cover) || item.large !== coverUrl(item.large)
        || ![item.episodes, item.watched, item.rating].every(n => Number.isSafeInteger(n) && n >= 0)
        || item.rating > 10 || item.private) return;
    ids.add(item.id);
  }
  return snapshot;
}

export async function syncBangumi(dir = root, request = fetch, { pages = false, wait = delay } = {}) {
  const username = readUsername(dir);
  const target = path.join(dir, 'src/data/acg.json');
  let snapshot;
  let cached = false;
  for (let attempt = 1; ; attempt++) {
    try {
      snapshot = await fetchCollection(username, request);
      break;
    } catch (error) {
      if (!pages || !validUsername(username)) throw error;
      if (attempt === 3) {
        snapshot = cachedSnapshot(target, username);
        if (!snapshot) throw new Error('没有同账号的有效快照，已停止发布。' + error.message);
        cached = true;
        break;
      }
      console.warn(`[acg] 第 ${attempt} 次同步失败，${attempt} 秒后重试。${error.message}`);
      await wait(attempt * 1000);
    }
  }
  // A restored or unchanged snapshot can still have missing images.
  const imagesChanged = await syncImages(dir, snapshot.items, request);
  const count = snapshot.items.length;
  const changed = !cached && writeSnapshot(target, snapshot);
  return { count, changed, imagesChanged, cached };
}

function writeSnapshot(target, snapshot) {
  const content = JSON.stringify(snapshot, null, 2) + '\n';
  if (fs.existsSync(target) && fs.readFileSync(target, 'utf8').replaceAll('\r\n', '\n') === content) {
    return false;
  }
  const temp = target + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, content);
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return true;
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
  const pages = process.argv.includes('--pages');
  const optional = !pages && process.argv.includes('--optional');
  try {
    if (optional && !readUsername(root)) process.exit(0);
    useWindowsProxy();
    const { count, changed, imagesChanged, cached } = await syncBangumi(root, fetch, { pages });
    if (pages && process.env.GITHUB_OUTPUT) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\nimages_changed=${imagesChanged}\n`);
    }
    if (cached) console.warn(`::warning::[acg] 同步失败，使用上次成功同步的 ${count} 条公开收藏。`);
    else console.log('[acg] 公开收藏 ' + count + ' 条，' + (changed ? '已同步' : '无变化'));
  } catch (error) {
    console.error('[acg] 同步失败。' + error.message);
    if (!optional) process.exitCode = 1;
  }
}
