import { modelCatalog } from './model-catalog';

type Kind = keyof typeof modelCatalog;
type Issue = 'added' | 'avatar' | 'thumb' | 'both' | 'missing';
type Icon = { kind: Kind; id?: string; avatar: string };
export type CaptureScope = { mode: 'changed' | 'custom' | 'all'; group: string; l2d: string; spine: string };
export type CapturePlan = { selected: string[]; issues?: Record<string, Issue>; available: number };

const reasons = { added: '新增', avatar: '缺头像', thumb: '缺缩略图', both: '缺头像和缩略图', missing: '缺图' };

// The renderer still needs indices. Keep the two engines separate even for equal IDs.
const catalog = (['live2d', 'spine'] as const).flatMap(kind =>
  modelCatalog[kind].map(({ id, name, group }, index) => ({
    kind, index, id, name, group, key: kind + ':' + id, slot: kind + ':' + index,
    search: [name, id, group, kind].join(' ').toLowerCase(),
  }))
);

function showAvatar(place: HTMLElement, filename: string | undefined, stamp: number) {
  function missing() {
    place.textContent = '?';
    place.title = '缺少头像';
    place.setAttribute('role', 'img');
    place.setAttribute('aria-label', place.title);
  }
  if (!filename) return missing();
  place.removeAttribute('role');
  place.removeAttribute('aria-label');
  place.removeAttribute('title');
  const img = new Image();
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = '';
  img.onerror = () => { if (img.parentElement === place) missing(); };
  img.src = '/model-icons/avatars/' + encodeURIComponent(filename) + '?v=' + stamp;
  place.replaceChildren(img);
}

export function mountCapturePicker(onChange: () => void) {
  const picker = document.querySelector<HTMLFieldSetElement>('#ip-picker')!;
  const get = <T extends HTMLElement = HTMLElement>(id: string) => picker.querySelector<T>('#ip-' + id)!;
  const group = get<HTMLSelectElement>('group');
  const pendingGroup = get<HTMLOptionElement>('pending');
  const query = get<HTMLInputElement>('model-search');
  const kind = get<HTMLSelectElement>('model-type');
  const only = get<HTMLButtonElement>('picked-only');
  const pick = get<HTMLButtonElement>('pick-visible');
  const clear = get<HTMLButtonElement>('pick-none');
  const list = get('model-list');
  const template = get<HTMLTemplateElement>('model-template');
  const summary = get('plan');
  const count = get('batch-count');
  const issues = new Map<string, Issue>();
  // 'all' is only needed to reopen batches saved by the previous picker.
  let mode: CaptureScope['mode'] = 'changed';
  let onlyPicked = false;
  let ready = false;
  const inGroup = (row: typeof catalog[number]) => pendingGroup.selected
    ? issues.has(row.key) : !group.value || group.value === row.group;
  const choices = catalog.map(model => {
    const cell = template.content.firstElementChild!.cloneNode(true) as HTMLLabelElement;
    const input = cell.querySelector('input')!;
    const engine = model.kind === 'live2d' ? 'Live2D' : 'Spine';
    cell.querySelector('strong')!.textContent = model.name;
    const id = cell.querySelector('small')!;
    id.hidden = model.id === model.name;
    id.textContent = model.id;
    cell.querySelector('.meta span')!.textContent = engine + ' · ' + model.group;
    input.value = model.key;
    return { ...model, cell, input };
  });

  function scope(): CaptureScope {
    const selected = (engine: Kind) => mode === 'custom'
      ? choices.filter(row => row.kind === engine && row.input.checked).map(row => row.index).join(',')
      : '';
    return { mode, group: pendingGroup.selected ? '' : group.value, l2d: selected('live2d'), spine: selected('spine') };
  }

  function restore(previous: CaptureScope) {
    group.value = previous.group;
    mode = previous.mode;
    if (mode !== 'custom') return;
    for (const row of choices) {
      const indices = row.kind === 'live2d' ? previous.l2d : previous.spine;
      row.input.checked = inGroup(row) && !!indices?.split(',').includes(String(row.index));
    }
  }

  // Filters only affect visibility. The run button always uses the entire checked set.
  function filter() {
    const term = query.value.trim().toLowerCase();
    let visible = 0;
    let unchecked = 0;
    let hiddenPicks = 0;
    for (const row of choices) {
      row.cell.hidden = !inGroup(row) || (onlyPicked && !row.input.checked)
        || (!!kind.value && kind.value !== row.kind) || !row.search.includes(term);
      if (row.cell.hidden) {
        if (row.input.checked) hiddenPicks++;
        continue;
      }
      visible++;
      if (!row.input.checked) unchecked++;
    }
    pick.disabled = !unchecked;
    only.setAttribute('aria-pressed', String(onlyPicked));
    get('model-count').textContent = '显示 ' + visible + ' 个模型' + (hiddenPicks ? ' · 另有 ' + hiddenPicks + ' 个已选' : '');
    get('model-empty').hidden = !!visible;
    list.hidden = !visible;
  }

  function resetFilters() {
    query.value = '';
    kind.value = '';
    onlyPicked = false;
    list.scrollTop = 0;
  }

  function update() {
    let total = 0, selected = 0, added = 0, missing = 0;
    for (const row of choices) {
      if (!inGroup(row)) {
        row.input.checked = false;
        continue;
      }
      const reason = issues.get(row.key);
      if (mode !== 'custom') row.input.checked = mode === 'all' || !!reason;
      total++;
      if (row.input.checked) selected++;
      if (reason === 'added') added++;
      else if (reason) missing++;
    }
    count.textContent = '本次处理 ' + selected + ' / ' + total;
    summary.textContent = mode === 'custom' && selected ? '重拍已选模型，不复用原始截图。'
      : added || missing ? '新增 ' + added + ' · 缺图 ' + missing
      : '头像和缩略图均已齐全。';
    only.textContent = '只看已选 ' + selected;
    only.disabled = !selected;
    clear.disabled = !selected;
    if (!selected) onlyPicked = false;
    filter();
  }

  function load(plan: CapturePlan, published: Icon[]) {
    if (plan.available !== choices.length) throw new Error('模型目录已更新，请刷新页面。');
    const icons = new Map(published.map(icon => [icon.kind + ':' + icon.id, icon]));
    const pending = new Set(plan.selected);
    const stamp = Date.now();
    issues.clear();
    for (const row of choices) {
      const entry = icons.get(row.key);
      const reason = pending.has(row.slot) ? plan.issues?.[row.key] ?? (entry ? 'missing' : 'added') : undefined;
      if (reason) issues.set(row.key, reason);
      row.cell.querySelector('b')!.textContent = reason ? reasons[reason] : '';
      const avatar = reason === 'both' || reason === 'avatar' || reason === 'added' ? undefined : entry?.avatar;
      showAvatar(row.cell.querySelector('.avatar')!, avatar, stamp);
    }
    pendingGroup.textContent = '新增与缺图（' + issues.size + '）';
    pendingGroup.disabled = !issues.size;
    if (!issues.size && pendingGroup.selected) group.value = '';
    if (mode === 'custom' && !choices.some(row => row.input.checked)) mode = 'changed';
    // Keep the original catalog order for submission, even when the visible list is sorted.
    const sorted = [...choices].sort((a, b) => Number(issues.has(b.key)) - Number(issues.has(a.key)));
    list.replaceChildren(...sorted.map(row => row.cell));
    get('picker-body').hidden = false;
    ready = true;
    update();
  }

  function editSelection() {
    mode = 'custom';
    update();
    onChange();
  }
  list.addEventListener('change', editSelection);
  pick.addEventListener('click', () => {
    for (const row of choices) if (!row.cell.hidden) row.input.checked = true;
    editSelection();
  });
  clear.addEventListener('click', () => {
    for (const row of choices) row.input.checked = false;
    editSelection();
  });
  group.addEventListener('change', () => {
    if (pendingGroup.selected || mode === 'all') mode = 'changed';
    resetFilters();
    update();
    onChange();
  });
  query.addEventListener('input', () => { list.scrollTop = 0; filter(); });
  kind.addEventListener('change', () => { list.scrollTop = 0; filter(); });
  only.addEventListener('click', () => {
    const show = !onlyPicked;
    resetFilters();
    onlyPicked = show;
    filter();
  });

  return {
    scope, restore, load,
    get groupLabel() { return group.selectedOptions[0]?.textContent || '全部分组'; },
    get manual() { return mode === 'custom'; },
    get selectedIds() { return choices.filter(row => row.input.checked).map(row => row.key); },
    setLocked(value: boolean) { picker.disabled = !ready || value; },
    reset(message: string) {
      ready = false;
      picker.disabled = true;
      get('picker-body').hidden = true;
      count.textContent = '';
      summary.textContent = message;
    },
  };
}
