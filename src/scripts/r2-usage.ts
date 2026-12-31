const messages = {
  unconfigured: '请在 .env.local 配置 CLOUDFLARE_ACCOUNT_ID 和 CLOUDFLARE_API_TOKEN，令牌只需 Account Analytics Read 权限。',
  bucketFailed: '未配置账户统计，且无法读取当前桶大小。请检查只读 rclone 连接或配置 Cloudflare Analytics。',
  invalid: '请检查账户 ID 和 R2_BILLING_DAY（1 至 31）。',
  limited: 'Cloudflare 已限流，请稍后刷新。',
  unauthenticated: 'Cloudflare 令牌无效或已过期。',
  denied: '此令牌无权读取该账户的用量。请为目标账户授权 Account Analytics Read。',
  query: 'Cloudflare 未返回完整的 R2 指标。',
  failed: 'R2 用量暂不可用，请稍后刷新。',
};

type Metric = 'storage' | 'classA' | 'classB';
type Usage = {
  limits: Record<Metric | 'threshold', number>;
  asOf: string;
  storage: number | null;
} & ({
  status: 'ok';
  start: string;
  sampledAt: string | null;
  classA: number;
  classB: number;
  monthGB: number | null;
  unknown: number;
} | { status: 'bucket'; warning?: keyof typeof messages });

function size(bytes: number) {
  if (bytes === 0) return '0 GB';
  if (bytes < 1e6) return bytes.toLocaleString('zh-CN') + ' B';
  if (bytes < 1e9) return (bytes / 1e6).toFixed(2) + ' MB';
  return (bytes / 1e9).toFixed(2) + ' GB';
}

export function formatOperationUsage(count: number) {
  if (count > 0 && count < 10_000) return '<0.01M';
  // Truncate so 999,999 requests still display below the 1M limit.
  return (Math.floor(count / 10_000) / 100).toFixed(2) + 'M';
}

export function mountR2Usage(section: HTMLElement, signal: AbortSignal) {
  const refresh = section.querySelector<HTMLButtonElement>('#ip-quota-refresh')!;
  const status = section.querySelector<HTMLElement>('#ip-quota-status')!;
  const period = section.querySelector<HTMLElement>('#ip-quota-period')!;
  const time = section.querySelector<HTMLElement>('#ip-quota-time')!;
  const snapshot = section.querySelector<HTMLElement>('#ip-quota-snapshot')!;
  const other = section.querySelector<HTMLElement>('[data-metric="unknown"] [data-used]')!;
  const utc = (iso: string) => iso.slice(0, 16).replace('T', ' ');

  function render(data?: Usage) {
    period.hidden = !data;
    snapshot.textContent = '';
    other.textContent = data?.status === 'ok' ? data.unknown.toLocaleString('zh-CN') : '—';
    time.textContent = !data ? '' : data.status === 'bucket'
      ? `仅当前桶 · ${utc(data.asOf)} UTC`
      : `${data.start.slice(0, 10)} 至 ${utc(data.asOf)} UTC`;
    for (const key of ['storage', 'classA', 'classB'] as const) {
      const item = section.querySelector<HTMLElement>(`[data-metric="${key}"]`)!;
      const track = item.querySelector<HTMLElement>('[role=progressbar]')!;
      const fill = track.querySelector<HTMLElement>('.ip-progress-fill')!;
      const storage = key === 'storage';
      const value = key === 'storage' ? data?.storage : data?.status === 'ok' ? data[key] : null;
      const format = storage ? size : (n: number) => n.toLocaleString('zh-CN');
      const used = item.querySelector<HTMLElement>('[data-used]')!;
      const percent = item.querySelector<HTMLElement>('[data-percent]')!;
      const remaining = item.querySelector<HTMLElement>('[data-remaining]')!;
      const exact = item.querySelector<HTMLElement>('[data-exact]')!;
      if (!data || value == null) {
        item.removeAttribute('data-reached');
        track.removeAttribute('aria-valuenow');
        track.setAttribute('aria-valuetext', '暂无数据');
        fill.style.width = '0%';
        used.textContent = percent.textContent = '—';
        exact.textContent = '';
        remaining.textContent = storage ? '95% 警戒线 · 9.5 GB' : '暂无用量数据';
        continue;
      }
      const limit = data.limits[key];
      const threshold = storage ? data.limits.threshold : limit;
      const pct = value * 100 / limit;
      const width = Math.min(pct, 100);
      used.textContent = storage ? size(value) : formatOperationUsage(value);
      exact.textContent = '已用 ' + value.toLocaleString('zh-CN') + (storage ? ' B' : ' 次');
      percent.textContent = pct > 0 && pct < 0.01 ? '<0.01%' : pct.toFixed(2) + '%';
      fill.style.width = width + '%';
      track.setAttribute('aria-valuenow', String(width));
      track.setAttribute('aria-valuetext', format(value) + '，' + percent.textContent);
      item.toggleAttribute('data-reached', value >= threshold);
      const label = storage ? ' 95% 警戒线' : '本期额度';
      const amount = format(Math.abs(value - threshold)) + (storage ? '' : ' 次');
      if (value >= threshold) {
        remaining.textContent = value === threshold ? `已达${label}` : `超出${label} ${amount}`;
      } else {
        const available = data.status === 'bucket' ? '最多还有' : '还有';
        remaining.textContent = storage ? `距 95% 警戒线${available} ${amount}` : `本期剩余 ${amount}`;
      }
    }
  }

  async function loadUsage() {
    if (refresh.disabled || signal.aborted) return;
    refresh.disabled = true;
    refresh.setAttribute('aria-busy', 'true');
    status.textContent = '正在读取用量…';
    try {
      const response = await fetch('/__api/icon-pipeline/resources/usage', { signal, cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data: Usage | { status: keyof typeof messages } = await response.json();
      if (signal.aborted) return;
      if (data.status === 'bucket') {
        render(data);
        status.textContent = data.warning ? messages[data.warning] : '查看账户用量，请在 .env.local 配置 Cloudflare Analytics。';
        snapshot.textContent = '当前桶容量缓存 15 分钟。';
        return;
      }
      if (data.status !== 'ok') {
        render();
        status.textContent = messages[data.status] ?? messages.failed;
        return;
      }
      render(data);
      const sampled = data.sampledAt && utc(data.sampledAt);
      const sameDay = sampled?.slice(0, 10) === data.asOf.slice(0, 10);
      const notes = [sampled ? `快照 ${sameDay ? sampled.slice(11) : sampled} UTC` : '暂无完整快照'];
      if (data.monthGB != null) notes.push(`本期估算 ${data.monthGB.toFixed(3)} / 10 GB·月`);
      notes.push('按日峰值估算，缓存 1 分钟。', '以 Cloudflare 账单为准。');
      snapshot.textContent = notes.join('\n');
      status.textContent = '';
    } catch {
      if (signal.aborted) return;
      render();
      status.textContent = messages.failed;
    } finally {
      if (!signal.aborted) {
        refresh.disabled = false;
        refresh.setAttribute('aria-busy', 'false');
      }
    }
  }

  refresh.addEventListener('click', loadUsage, { signal });
}
