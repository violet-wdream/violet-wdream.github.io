import { mountR2Usage } from './r2-usage';

type DifferenceKind = 'localOnly' | 'remoteOnly' | 'changed' | 'unverified';
type Entry = { size: number; sha256?: string; md5?: string };
type Snapshot = { revision: number; updatedAt: string | null };
type ModelRef = { kind: 'live2d' | 'spine'; index: number | null; id: string | null };
type Icon = { kind: string; index: number; id?: string; avatar: string };
interface ModelRow extends ModelRef {
  name: string;
  group: string;
  local: { files: number; bytes: number };
  remote: { files: number; bytes: number };
  differences: Array<{ path: string; status: DifferenceKind; local: Entry | null; remote: Entry | null }>;
}
type Report = { local: Snapshot; remote: Snapshot; rows: ModelRow[] };

function snapshot(info: Snapshot) {
  const date = info.updatedAt && new Date(info.updatedAt);
  const time = date && Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { hour12: false }) : '';
  return `v${info.revision} ${time}`.trim();
}

type Difference = ModelRow['differences'][number];

function reason(file: Difference, detailed = false) {
  if (file.status === 'localOnly') return '仅在本地';
  if (file.status === 'remoteOnly') return '仅在 R2';
  if (file.status === 'unverified') return detailed ? '无共同校验值' : '无法校验';
  if (file.local?.size !== file.remote?.size) return '大小不同';
  if (!detailed) return '校验值不同';
  return file.local?.sha256 && file.remote?.sha256 ? 'SHA-256 不同' : 'MD5 不同';
}

function fileType(path: string) {
  if (/(^|[/.])model3?\.json$/i.test(path)) return '模型配置';
  if (/(^|[/.])physics3?\.json$/i.test(path)) return '物理配置';
  if (/\.(motion3?\.json|mtn)$/i.test(path)) return '动作';
  if (/\.exp3?\.json$/i.test(path)) return '表情';
  if (/\.(moc3?|skel)$/i.test(path)) return '模型数据';
  if (/\.atlas$/i.test(path)) return '图集';
  if (/\.(png|webp|jpe?g|gif)$/i.test(path)) return '图片';
  if (/\.(mp3|wav|ogg)$/i.test(path)) return '音频';
  return path.slice(path.lastIndexOf('.') + 1).toUpperCase();
}

function detailTable(row: ModelRow) {
  const table = document.createElement('table');
  table.className = 'ip-diff-files';
  table.setAttribute('aria-label', row.name + ' 的差异文件');
  const heading = table.createTHead().insertRow();
  for (const label of ['文件路径', '差异原因', '本地', 'R2', '本地 − R2']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    heading.append(th);
  }
  const body = table.createTBody();
  const bytes = (n: number) => n.toLocaleString('zh-CN') + ' B';
  for (const file of row.differences) {
    const { path, local, remote } = file;
    const line = body.insertRow();
    const key = line.insertCell();
    const filename = document.createElement('strong');
    const split = path.lastIndexOf('/') + 1;
    filename.textContent = path.slice(split);
    key.append(path.slice(0, split), filename);
    line.insertCell().textContent = reason(file, true);
    line.insertCell().textContent = local ? bytes(local.size) : '—';
    line.insertCell().textContent = remote ? bytes(remote.size) : '—';
    const delta = (local?.size ?? 0) - (remote?.size ?? 0);
    line.insertCell().textContent = (delta > 0 ? '+' : delta < 0 ? '−' : '') + bytes(Math.abs(delta));
  }
  return table;
}

function fileDetails(tr: HTMLTableRowElement, row: ModelRow) {
  const result = tr.insertCell();
  const cell = tr.insertCell();
  if (!row.differences.length) {
    result.textContent = '一致';
    cell.textContent = '—';
    return;
  }
  const counts = new Map<string, number>();
  const types = new Set<string>();
  for (const file of row.differences) {
    const label = reason(file);
    counts.set(label, (counts.get(label) ?? 0) + 1);
    types.add(fileType(file.path));
  }
  for (const [label, count] of counts) {
    const line = document.createElement('div');
    line.textContent = `${count} 个文件${label}`;
    result.append(line);
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ip-diff-toggle';
  button.textContent = [...types].slice(0, 2).join('、') + (types.size > 2 ? `等 ${types.size} 类` : '');
  button.setAttribute('aria-label', `${row.name} 的文件明细，${button.textContent}`);
  button.setAttribute('aria-expanded', 'false');
  cell.append(button);

  let panel: HTMLTableRowElement | null = null;
  button.addEventListener('click', () => {
    if (panel) {
      panel.remove();
      panel = null;
    } else {
      panel = document.createElement('tr');
      panel.className = 'ip-diff-panel';
      const detail = panel.insertCell();
      detail.colSpan = 6;
      detail.append(detailTable(row));
      tr.after(panel);
      const viewport = tr.closest<HTMLElement>('.ip-s5-table')!;
      const overflow = panel.getBoundingClientRect().bottom - viewport.getBoundingClientRect().bottom;
      const heading = tr.closest('table')!.tHead!.offsetHeight;
      const room = tr.getBoundingClientRect().top - viewport.getBoundingClientRect().top - heading;
      viewport.scrollTop += Math.max(0, Math.min(overflow, room));
    }
    button.setAttribute('aria-expanded', String(!!panel));
  });
}

export function mountResourceSync(icons: () => Icon[]) {
  const section = document.getElementById('ip-resources');
  if (!section) return;
  const el = <T extends HTMLElement = HTMLElement>(id: string) => section.querySelector<T>('#ip-s5-' + id)!;
  const group = el<HTMLSelectElement>('group');
  const pending = el<HTMLInputElement>('pending');
  const check = el<HTMLButtonElement>('check');
  const save = el<HTMLButtonElement>('export');
  const rows = el('rows');
  const results = el('results');
  const meta = el('meta');
  const state = el('state');
  const controller = new AbortController();
  const { signal } = controller;
  const loadUsage = mountR2Usage(section, signal);
  let report: Report | null = null;

  function selected() {
    return (report?.rows ?? []).filter(row => !group.value || row.group === group.value);
  }

  function render() {
    if (!report) return;
    const all = selected();
    const different = all.filter(row => row.differences.length);
    const same = all.length - different.length;
    const count = new Set(different.flatMap(row => row.differences.map(f => f.path))).size;
    const pct = all.length ? Math.round(same * 100 / all.length) : 0;
    meta.textContent = `本地 ${snapshot(report.local)}  //  R2 ${snapshot(report.remote)}`;
    el('pct').textContent = all.length ? `一致 ${pct}%` : '';
    el('fill').style.width = pct + '%';
    state.textContent = !all.length ? 'EMPTY' : count ? 'DIFF' : 'MATCH';
    state.dataset.state = count ? 'ready' : 'done';
    el('summary').textContent = `一致 ${same} / ${all.length} 项  ·  差异文件 ${count} 个`;
    rows.replaceChildren();
    for (const row of [...all].sort((a, b) => b.differences.length - a.differences.length)) {
      if (pending.checked && !row.differences.length) continue;
      const tr = document.createElement('tr');
      if (row.differences.length) tr.dataset.pending = 'true';
      const name = tr.insertCell();
      const index = row.index === null ? '未收录' : '#' + row.index;
      name.textContent = `[${index}] ${row.name} [${row.kind === 'live2d' ? 'Live2D' : 'Spine'}]`;
      name.title = row.id ?? row.name;
      const icon = row.id ? icons().find(i => i.kind === row.kind && (i.id ? i.id === row.id : i.index === row.index)) : undefined;
      if (icon?.avatar) {
        const img = new Image(28, 28);
        img.alt = '';
        img.loading = 'lazy';
        img.src = '/model-icons/avatars/' + encodeURIComponent(icon.avatar);
        name.prepend(img);
      }
      tr.insertCell().textContent = row.group;
      tr.insertCell().textContent = String(row.local.files);
      tr.insertCell().textContent = String(row.remote.files);
      fileDetails(tr, row);
      rows.append(tr);
    }
    if (!rows.childElementCount) {
      const cell = document.createElement('td');
      cell.colSpan = 6;
      cell.textContent = all.length ? '所选模型在两份清单中的文件一致。' : '两份清单都没有收录所选模型。';
      rows.appendChild(document.createElement('tr')).append(cell);
    }
    rows.parentElement!.parentElement!.scrollTop = 0;
    results.hidden = false;
    save.disabled = !count;
  }

  async function compare() {
    if (check.disabled) return;
    check.disabled = save.disabled = true;
    check.setAttribute('aria-busy', 'true');
    results.hidden = true;
    report = null;
    el('pct').textContent = '';
    el('fill').style.width = '0%';
    state.textContent = 'CHECKING';
    state.dataset.state = 'running';
    meta.textContent = '正在读取本地和 R2 的模型清单…';
    try {
      const response = await fetch('/__api/icon-pipeline/resources/diff', { signal, cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.report) throw new Error(data.error || '未能读取清单。');
      if (signal.aborted) return;
      report = data.report;
      render();
    } catch (error) {
      if (signal.aborted) return;
      state.textContent = 'ERROR';
      state.dataset.state = 'ready';
      meta.textContent = error instanceof Error ? error.message : '清单对比失败。';
    } finally {
      if (!signal.aborted) {
        check.disabled = false;
        check.setAttribute('aria-busy', 'false');
      }
    }
  }

  function exportDiff() {
    if (!report || save.disabled) return;
    const models = selected().filter(row => row.differences.length);
    const data = { local: report.local, remote: report.remote, models };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `model-diff-local-v${report.local.revision}-r2-v${report.remote.revision}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  group.addEventListener('change', render, { signal });
  pending.addEventListener('change', render, { signal });
  check.addEventListener('click', compare, { signal });
  save.addEventListener('click', exportDiff, { signal });
  return { loadUsage, destroy() { controller.abort(); } };
}
