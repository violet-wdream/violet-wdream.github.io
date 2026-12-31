import { mountR2Usage } from './r2-usage';

type DifferenceKind = 'localOnly' | 'remoteOnly' | 'changed' | 'unverified';
type Entry = { size: number; md5?: string };
type Inventory = { files: number; bytes: number };
type ModelRef = { kind: 'live2d' | 'spine'; index: number | null; id: string | null };
type Icon = { kind: string; index: number; id?: string; avatar: string };
interface ModelRow extends ModelRef {
  name: string;
  group: string;
  local: Inventory;
  remote: Inventory;
  differences: Array<{ path: string; status: DifferenceKind; local: Entry | null; remote: Entry | null }>;
}
type Report = {
  comparedAt: string;
  durationMs: number;
  listMs: number;
  local: Inventory;
  remote: Inventory;
  rows: ModelRow[];
};

type Difference = ModelRow['differences'][number];

function comparisonSummary(files: Map<string, DifferenceKind>, total: number) {
  if (!total) return { state: 'EMPTY', text: '' };
  if (!files.size) return { state: 'MATCH', text: `${total} 项全部一致` };
  const counts = { localOnly: 0, remoteOnly: 0, changed: 0, unverified: 0 };
  for (const status of files.values()) counts[status]++;
  const different = files.size - counts.unverified;
  const parts = [];
  if (different) {
    const count = different.toLocaleString('zh-CN') + ' 个文件';
    if (counts.remoteOnly === different) parts.push('本地缺少 ' + count);
    else if (counts.localOnly === different) parts.push('R2 缺少 ' + count);
    else parts.push(count + '有差异');
  }
  if (counts.unverified) parts.push(counts.unverified.toLocaleString('zh-CN') + ' 个文件待验证');
  return { state: different ? 'DIFF' : 'UNVERIFIED', text: parts.join('，') };
}

function reason(file: Difference, detailed = false) {
  if (file.status === 'localOnly') return '仅在本地';
  if (file.status === 'remoteOnly') return '仅在 R2';
  if (file.status === 'unverified') return detailed ? '大小相同，R2 未提供 MD5' : '内容未验证';
  if (file.local?.size !== file.remote?.size) return '大小不同';
  return 'MD5 不同';
}

function fileType(path: string) {
  if (/(^|[/.])model3?\.json$/i.test(path)) return 'MODEL CONFIG';
  if (/(^|[/.])physics3?\.json$/i.test(path)) return 'PHYSICS';
  if (/\.(motion3?\.json|mtn)$/i.test(path)) return 'MOTION';
  if (/\.exp3?\.json$/i.test(path)) return 'EXPRESSION';
  if (/\.(moc3?|skel)$/i.test(path)) return 'MODEL DATA';
  if (/\.atlas$/i.test(path)) return 'ATLAS';
  if (/\.(png|webp|jpe?g|gif)$/i.test(path)) return 'IMAGE';
  if (/\.(mp3|wav|ogg)$/i.test(path)) return 'AUDIO';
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
    line.textContent = `${label} · ${count} 个文件`;
    result.append(line);
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ip-diff-toggle';
  button.textContent = [...types].slice(0, 2).join(' / ') + (types.size > 2 ? ` +${types.size - 2}` : '');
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

export function mountResourceCompare(icons: () => Icon[]) {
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
  mountR2Usage(section, signal);
  let report: Report | null = null;

  function selected() {
    return (report?.rows ?? []).filter(row => !group.value || row.group === group.value);
  }

  function render() {
    if (!report) return;
    const all = selected();
    const different = all.filter(row => row.differences.length);
    const same = all.length - different.length;
    const files = new Map(different.flatMap(row => row.differences).map(file => [file.path, file.status]));
    const summary = comparisonSummary(files, all.length);
    const pct = all.length ? Math.round(same * 100 / all.length) : 0;
    const seconds = (ms: number) => (ms / 1000).toFixed(2) + ' s';
    const time = new Date(report.comparedAt).toLocaleTimeString('zh-CN', { hour12: false });
    meta.textContent = `${time} · 本地 ${report.local.files} / R2 ${report.remote.files} 个文件 · ${seconds(report.durationMs)}`;
    meta.title = `R2 列表 ${seconds(report.listMs)} · 本地校验与比对 ${seconds(report.durationMs - report.listMs)}`;
    el('pct').textContent = all.length ? `一致 ${pct}%` : '';
    el('pct').title = all.length ? `${all.length} 项中有 ${same} 项一致` : '';
    el('fill').style.width = pct + '%';
    state.textContent = summary.state;
    state.dataset.state = files.size ? 'ready' : 'done';
    el('summary').textContent = summary.text;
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
      cell.textContent = all.length ? '所选模型的本地文件与 R2 一致。' : '两端均未找到所选模型的文件。';
      rows.appendChild(document.createElement('tr')).append(cell);
    }
    rows.parentElement!.parentElement!.scrollTop = 0;
    results.hidden = false;
    save.disabled = !files.size;
  }

  async function compare() {
    if (check.disabled) return;
    check.disabled = save.disabled = true;
    check.setAttribute('aria-busy', 'true');
    results.hidden = true;
    el('progress').hidden = false;
    report = null;
    el('pct').textContent = '';
    el('fill').style.width = '0%';
    state.textContent = 'CHECKING';
    state.dataset.state = 'running';
    meta.removeAttribute('title');
    meta.textContent = '正在读取 R2 文件列表并校验本地模型…';
    try {
      const response = await fetch('/__api/icon-pipeline/resources/diff', { signal, cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.report) throw new Error(data.error || '未能读取模型文件列表。');
      if (signal.aborted) return;
      report = data.report;
      render();
    } catch (error) {
      if (signal.aborted) return;
      state.textContent = 'ERROR';
      state.dataset.state = 'ready';
      meta.textContent = error instanceof Error ? error.message : '文件比对失败。';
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
    const { comparedAt, durationMs, listMs, local, remote } = report;
    const data = { comparedAt, durationMs, listMs, local, remote, group: group.value, models };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `model-diff-${comparedAt.replace(/[:.]/g, '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  group.addEventListener('change', render, { signal });
  pending.addEventListener('change', render, { signal });
  check.addEventListener('click', compare, { signal });
  save.addEventListener('click', exportDiff, { signal });
  return { destroy() { controller.abort(); } };
}
