import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { parseEnv, promisify } from 'node:util';
import { readAssetConfig } from './r2-config.mjs';

const execute = promisify(execFile);

// https://developers.cloudflare.com/r2/pricing/ — Standard storage only, decimal GB.
const limits = { storage: 10_000_000_000, threshold: 9_500_000_000, classA: 1_000_000, classB: 10_000_000 };
const dayMs = 86_400_000;
const classA = new Set([
  'ListBuckets', 'PutBucket', 'CreateBucket', 'ListObjects', 'ListObjectsV2', 'PutObject', 'CopyObject',
  'CompleteMultipartUpload', 'CreateMultipartUpload', 'LifecycleStorageTierTransition', 'ListMultipartUploads',
  'UploadPart', 'UploadPartCopy', 'ListParts', 'PutBucketEncryption', 'PutBucketCors', 'PutBucketLifecycleConfiguration',
]);
const classB = new Set([
  'HeadBucket', 'HeadObject', 'GetObject', 'UsageSummary', 'GetBucketEncryption', 'GetBucketLocation',
  'GetBucketCors', 'GetBucketLifecycleConfiguration',
]);
const free = new Set(['DeleteObject', 'DeleteObjects', 'DeleteBucket', 'AbortMultipartUpload']);

// Without a bucketName filter these metrics cover the entire account.
const query = `query R2Usage($account: string!, $start: Time!, $storageStart: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      operations: r2OperationsAdaptiveGroups(limit: 10000, filter: {datetime_geq: $start, datetime_leq: $end}) {
        dimensions { actionType }
        sum { requests }
      }
      storage: r2StorageAdaptiveGroups(limit: 10000, filter: {datetime_geq: $storageStart, datetime_leq: $end}, orderBy: [datetime_DESC]) {
        dimensions { bucketName datetime }
        max { payloadSize metadataSize }
      }
    }
  }
}`;

export function periodStart(now, day) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const start = m => new Date(Date.UTC(year, m, Math.min(day, new Date(Date.UTC(year, m + 1, 0)).getUTCDate())));
  return now < start(month) ? start(month - 1) : start(month);
}

function count(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid metric');
  return n;
}

export function summarizeUsage({ storage, operations }, start, now) {
  if (!Array.isArray(operations) || !Array.isArray(storage) || operations.length >= 10000) throw new Error('Invalid data');
  let classACount = 0;
  let classBCount = 0;
  let unknown = 0;
  for (const { dimensions, sum } of operations) {
    const requests = count(sum.requests);
    const action = dimensions.actionType;
    if (classA.has(action)) classACount += requests;
    else if (classB.has(action)) classBCount += requests;
    else if (!free.has(action)) unknown += requests;
  }

  // Sum one recent sample per bucket, never the whole time series. Storage is
  // billed by daily peak, so report the separate cumulative GB-month estimate.
  const recent = new Map();
  const days = new Map();
  for (const { dimensions, max } of storage) {
    const { bucketName, datetime } = dimensions;
    const time = Date.parse(datetime);
    if (!bucketName || !Number.isFinite(time)) throw new Error('Invalid storage sample');
    const bytes = count(max.payloadSize) + count(max.metadataSize);
    if (time >= now.getTime() - dayMs && time > (recent.get(bucketName)?.time ?? 0)) {
      recent.set(bucketName, { time, bytes });
    }
    if (time < start.getTime()) continue;
    const date = Math.floor(time / dayMs);
    if (!days.has(date)) days.set(date, new Map());
    const buckets = days.get(date);
    buckets.set(bucketName, Math.max(bytes, buckets.get(bucketName) ?? 0));
  }
  const samples = [...recent.values()];
  // Results are newest first. A truncated month can still cover the full last day.
  const complete = storage.length < 10000;
  const recentComplete = complete || Date.parse(storage.at(-1).dimensions.datetime) < now.getTime() - dayMs;
  const current = recentComplete && samples.length ? samples.reduce((n, s) => n + s.bytes, 0) : null;
  const expected = Math.floor((now - start) / dayMs) + 1;
  const byteDays = [...days.values()].reduce((n, buckets) => n + [...buckets.values()].reduce((a, b) => a + b, 0), 0);
  return {
    limits, start: start.toISOString(), asOf: now.toISOString(),
    storage: current, classA: classACount, classB: classBCount, unknown,
    monthGB: complete && days.size === expected ? byteDays / 30 / 1e9 : null,
    sampledAt: current == null ? null : new Date(Math.min(...samples.map(s => s.time))).toISOString(),
  };
}

// The S3 connection can report only the configured bucket's object bytes.
// It cannot supply account totals, metadata charges or operation counts.
async function bucketUsage(root, now) {
  let config;
  try {
    config = readAssetConfig(root);
  } catch {
    return { status: 'unconfigured' };
  }
  const bucket = config.remote.slice(0, -'/assets'.length);
  const { stdout } = await execute(config.bin, [
    'size', bucket, '--json', '--fast-list', '--s3-no-check-bucket', '--ask-password=false', '--retries', '1',
  ], { cwd: root, windowsHide: true, timeout: 30000 });
  const { bytes, sizeless } = JSON.parse(stdout);
  if (sizeless) throw new Error('Incomplete bucket size');
  return { status: 'bucket', limits, storage: count(bytes), asOf: now.toISOString() };
}

async function requestUsage({ account, token, day }, request, now) {
  if (!/^[a-f0-9]{32}$/i.test(account) || !Number.isInteger(day) || day < 1 || day > 31) {
    return { status: 'invalid' };
  }
  const start = periodStart(now, day);
  // At a cycle boundary the latest storage observation may belong to yesterday.
  const storageStart = new Date(Math.min(start.getTime(), now.getTime() - dayMs));
  const response = await request('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: {
      account, start: start.toISOString(), storageStart: storageStart.toISOString(), end: now.toISOString(),
    } }),
  });
  if (response.status === 429) return { status: 'limited' };
  if (response.status === 401) return { status: 'unauthenticated' };
  if (response.status === 403) return { status: 'denied' };
  if (!response.ok) return { status: 'failed' };
  const body = await response.json();
  // Cloudflare may respond HTTP 200 with an authorization error inside GraphQL.
  // Classify it here without exposing the provider's raw errors in the UI.
  if (body?.errors?.length) {
    const codes = body.errors.map(error => error.extensions?.code);
    if (codes.includes('authn')) return { status: 'unauthenticated' };
    if (codes.includes('authz')) return { status: 'denied' };
    return { status: 'query' };
  }
  const accounts = body?.data?.viewer?.accounts;
  if (!Array.isArray(accounts) || accounts.length !== 1) return { status: 'query' };
  return { status: 'ok', ...summarizeUsage(accounts[0], start, now) };
}

// Coalesce concurrent requests. A failed Analytics query must remain retryable
// even while the more expensive S3 listing is cached.
function cacheMetric(ttl, failure) {
  let entry;
  return (scope, now, load) => {
    if (entry?.scope === scope && now - entry.at < ttl && Math.floor(now / dayMs) === Math.floor(entry.at / dayMs)) {
      return entry.pending;
    }
    const pending = load().catch(() => ({ status: failure })).then(data => {
      if (entry?.pending === pending && !['ok', 'bucket'].includes(data.status)) entry = undefined;
      return data;
    });
    entry = { scope, at: now, pending };
    return pending;
  };
}

export function createUsageReader(root, request = fetch, clock = () => new Date()) {
  const analytics = cacheMetric(60_000, 'failed');
  const listing = cacheMetric(900_000, 'bucketFailed');
  const salt = randomBytes(16);
  return async () => {
    const now = clock();
    const file = path.join(root, '.env.local');
    let env;
    try {
      env = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
    } catch {
      return { status: 'invalid' };
    }
    const value = key => (process.env[key] || env[key] || '').trim();
    const account = value('CLOUDFLARE_ACCOUNT_ID');
    const token = value('CLOUDFLARE_API_TOKEN');
    const day = Number(value('R2_BILLING_DAY') || 1);
    const bucket = () => listing(value('ASSETS_R2_REMOTE'), now, () => bucketUsage(root, now));
    if (!account || !token) return bucket();
    const scope = account + ':' + day + ':' + scryptSync(token, salt, 32).toString('hex');
    const result = await analytics(scope, now, () => requestUsage({ account, token, day }, request, now));
    if (result.status === 'ok') return result;
    const fallback = await bucket();
    return fallback.status === 'bucket' ? { ...fallback, warning: result.status } : result;
  };
}
