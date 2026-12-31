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

function showAvatar(place: HTMLElement, src?: string) {
  function missing() {
    place.textContent = '?';
    place.title = '缺少头像';
    place.setAttribute('role', 'img');
    place.setAttribute('aria-label', place.title);
  }
  if (!src) return missing();
  place.removeAttribute('role');
  place.removeAttribute('aria-label');
  place.removeAttribute('title');
  const img = new Image();
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = '';
  img.onerror = () => { if (img.parentElement === place) missing(); };
  img.src = src;
  place.replaceChildren(img);
}

export function mountCapturePicker(onChange: () => void) {
  const picker = document.querySelector<HTMLElement>('#ip-picker')!;
  const fields = picker.querySelectorAll('fieldset');
  const get = <T extends HTMLElement = HTMLElement>(id: string) => picker.querySelector<T>('#ip-' + id)!;
  const group = get<HTMLSelectElement>('group');
  const pendingGroup = get<HTMLOptionElement>('pending');
  const query = get<HTMLInputElement>('model-search');
  const kind = get<HTMLSelectElement>('model-type');
  const only = get<HTMLButtonElement>('picked-only');
  const pick = get<HTMLButtonElement>('pick-visible');
  const clear = get<HTMLButtonElement>('pick-none');
  const list = get('model-list');
  const queue = get('capture-queue');
  const entryTemplate = get<HTMLTemplateElement>('queue-template');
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
    // Keep the costume number visible when the name is ellipsized.
    const name = cell.querySelector('strong')!;
    const suffix = model.name.match(/_\d+$/)?.[0] ?? '';
    name.querySelector('span')!.textContent = model.name.slice(0, model.name.length - suffix.length);
    name.append(suffix);
    const description = [model.name, model.id !== model.name && model.id, engine, model.group].filter(Boolean).join(' · ');
    const entry = entryTemplate.content.firstElementChild!.cloneNode(true) as HTMLButtonElement;
    entry.querySelector('strong')!.textContent = model.name;
    entry.title = '从待拍队列移除 ' + description;
    entry.setAttribute('aria-label', entry.title);
    entry.addEventListener('click', () => {
      const next = entry.nextElementSibling ?? entry.previousElementSibling;
      input.checked = false;
      editSelection();
      if (next instanceof HTMLElement) next.focus({ preventScroll: true });
      else input.focus();
    });
    input.value = model.key;
    return { ...model, cell, input, entry, description };
  });

  // Manual picks can span groups. A group sent to the API must contain the whole batch.
  function batchGroup() {
    if (pendingGroup.selected || (mode === 'custom' && choices.some(row => row.input.checked && !inGroup(row)))) return '';
    return group.value;
  }

  function scope(): CaptureScope {
    const selected = (engine: Kind) => mode === 'custom'
      ? choices.filter(row => row.kind === engine && row.input.checked).map(row => row.index).join(',')
      : '';
    return { mode, group: batchGroup(), l2d: selected('live2d'), spine: selected('spine') };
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
      row.cell.hidden = (onlyPicked ? !row.input.checked : !inGroup(row))
        || (!!kind.value && kind.value !== row.kind) || !row.search.includes(term);
      if (row.cell.hidden) {
        if (row.input.checked) hiddenPicks++;
        continue;
      }
      visible++;
      if (!row.input.checked) unchecked++;
    }
    pick.disabled = !unchecked;
    pick.setAttribute('aria-label', '全选筛选结果（' + visible + '）');
    only.setAttribute('aria-pressed', String(onlyPicked));
    list.setAttribute('aria-label', '显示 ' + visible + ' 个模型' + (hiddenPicks ? ' · 另有 ' + hiddenPicks + ' 个已选' : ''));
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
    let selected = 0, added = 0, missing = 0;
    for (const row of choices) {
      const reason = issues.get(row.key);
      if (mode !== 'custom') row.input.checked = inGroup(row) && (mode === 'all' || !!reason);
      if (!row.input.checked) {
        row.entry.remove();
        continue;
      }
      selected++;
      if (!row.entry.parentElement) {
        showAvatar(row.entry.querySelector('.avatar')!, row.cell.querySelector('img')?.src);
        queue.append(row.entry);
      }
      if (reason === 'added') added++;
      else if (reason) missing++;
    }
    count.textContent = String(selected);
    count.setAttribute('aria-label', '待拍 ' + selected + ' 个模型');
    get('model-count').textContent = '/ ' + choices.length;
    count.parentElement!.title = mode === 'custom' && selected ? '重拍已选模型，不复用原始截图'
      : added || missing ? '新增 ' + added + ' · 缺图 ' + missing
      : issues.size ? '待拍队列为空' : '头像和缩略图均已齐全';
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
    queue.replaceChildren();
    for (const row of choices) {
      const entry = icons.get(row.key);
      const reason = pending.has(row.slot) ? plan.issues?.[row.key] ?? (entry ? 'missing' : 'added') : undefined;
      if (reason) issues.set(row.key, reason);
      const flag = row.cell.querySelector('b')!;
      flag.hidden = !reason;
      flag.textContent = reason === 'added' ? '+' : '!';
      row.cell.title = row.description + (reason ? ' · ' + reasons[reason] : '');
      row.input.setAttribute('aria-label', row.cell.title);
      const avatar = reason === 'both' || reason === 'avatar' || reason === 'added' ? undefined : entry?.avatar;
      showAvatar(row.cell.querySelector('.avatar')!, avatar && '/model-icons/avatars/' + encodeURIComponent(avatar) + '?v=' + stamp);
    }
    pendingGroup.label = pendingGroup.text + ' (' + issues.size + ')';
    pendingGroup.disabled = !issues.size;
    if (!issues.size && pendingGroup.selected) group.value = '';
    if (mode === 'custom' && !choices.some(row => row.input.checked)) mode = 'changed';
    // Keep the original catalog order for submission, even when the visible list is sorted.
    const sorted = [...choices].sort((a, b) => Number(issues.has(b.key)) - Number(issues.has(a.key)));
    list.replaceChildren(...sorted.map(row => row.cell));
    get('picker-body').hidden = false;
    summary.hidden = true;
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
    get groupLabel() { return pendingGroup.selected ? pendingGroup.text : batchGroup() || group.options[0].text; },
    get manual() { return mode === 'custom'; },
    get selectedIds() { return choices.filter(row => row.input.checked).map(row => row.key); },
    setLocked(value: boolean) { for (const field of fields) field.disabled = !ready || value; },
    reset(message: string) {
      ready = false;
      for (const field of fields) field.disabled = true;
      get('picker-body').hidden = true;
      count.textContent = '';
      summary.textContent = message;
      summary.hidden = false;
    },
  };
}
