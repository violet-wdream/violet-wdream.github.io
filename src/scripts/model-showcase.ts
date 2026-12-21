/// <reference types="astro/client" />

import type {
  Live2DModelInfo,
  Live2DRenderSettings,
  ModelListItem,
  RawModelEntry,
} from './live2d-player';
import { L2D_STORAGE_KEYS } from './model-route';
import type { SpineModelInfo } from './spine-player';
import live2dModelsData from '../data/live2d-models.json';
import modelIconsData from '../data/model-icons.json';
import { formatModelResources, MODEL_RESOURCES_TITLE, type ModelResources } from '../utils/model-resources';

export type ModelGroup = 'Azurlane' | 'GirlsFrontline' | 'Arknights' | 'Other';

export type SharedRenderSettings = Pick<
  Live2DRenderSettings,
  'stageSize' | 'resolutionScale' | 'antialias'
>;

export const live2dEntries = live2dModelsData as RawModelEntry[];

const cachedLive2DCatalog: ModelListItem[] = live2dEntries.map((entry, index) => {
  const costumes = Array.isArray(entry.path) ? entry.path : [entry.path];
  const firstPath = costumes[0] || '';
  const cubism: ModelListItem['cubism'] = firstPath.toLowerCase().includes('.model3.json')
    ? 'C3+'
    : 'C2';
  return {
    index,
    id: entry.id,
    name: entry.name,
    group: entry.group ?? 'Other',
    resolution: entry.resolution,
    sizeBytes: entry.sizeBytes,
    costumes,
    cubism,
    rotation: typeof entry.rotation === 'number' ? entry.rotation : 0,
  };
});

export function readStoredIndex(key: string, maxLen?: number): number {
  const raw = Number.parseInt(localStorage.getItem(key) || '0', 10);
  if (!Number.isInteger(raw) || raw < 0) return 0;
  if (typeof maxLen === 'number' && maxLen > 0 && raw >= maxLen) return 0;
  return raw;
}

export function readStoredLive2DIndex(models: readonly { id: string }[] = live2dEntries): number {
  const id = localStorage.getItem(L2D_STORAGE_KEYS.live2dId);
  if (id) return Math.max(0, models.findIndex((model) => model.id === id));
  return readStoredIndex(L2D_STORAGE_KEYS.live2dIndex, models.length);
}

export function readSharedRenderSettings(): SharedRenderSettings | undefined {
  try {
    const raw = localStorage.getItem(L2D_STORAGE_KEYS.renderSettings);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const stageSize =
      parsed.stageSize === 'sm' || parsed.stageSize === 'md' || parsed.stageSize === 'lg'
        ? parsed.stageSize
        : 'md';
    const resolutionScale =
      parsed.resolutionScale === 1 || parsed.resolutionScale === 1.5 || parsed.resolutionScale === 2
        ? parsed.resolutionScale
        : 1.5;
    const antialias = typeof parsed.antialias === 'boolean' ? parsed.antialias : true;
    return { stageSize, resolutionScale, antialias };
  } catch {
    return undefined;
  }
}

export function readLive2DInteractionSettings():
  | Pick<Live2DRenderSettings, 'mouseFollow' | 'showHitAreas'>
  | undefined {
  try {
    const raw = localStorage.getItem(L2D_STORAGE_KEYS.renderSettings);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      mouseFollow: typeof parsed.mouseFollow === 'boolean' ? parsed.mouseFollow : true,
      showHitAreas: typeof parsed.showHitAreas === 'boolean' ? parsed.showHitAreas : false,
    };
  } catch {
    return undefined;
  }
}

export function getLive2DCatalog(): ModelListItem[] {
  return cachedLive2DCatalog;
}

export interface ModelIconMeta {
  kind: 'live2d' | 'spine';
  index: number;
  id: string;
  thumb: string;
  avatar: string;
  focus: { x: number; y: number };
  coverScale: number;
}

const modelIconMap = new Map<string, ModelIconMeta>(
  (modelIconsData as ModelIconMeta[]).map((item) => [`${item.kind}:${item.id}`, item])
);

export function getModelIconMeta(kind: 'live2d' | 'spine', id: string): ModelIconMeta | null {
  return modelIconMap.get(`${kind}:${id}`) ?? null;
}

export function filterModelCatalog(prefix: 'gal' | 'l2d', kind: 'live2d' | 'spine') {
  const select = document.querySelector<HTMLSelectElement>(`#${prefix}-group`);
  if (select) {
    for (const option of Array.from(select.options)) {
      const unavailable = !!option.value && !option.dataset.engines?.split(' ').includes(kind);
      option.hidden = option.disabled = unavailable;
      if (unavailable && option.selected) select.value = '';
    }
  }
  const group = select?.value;
  const query = document.querySelector<HTMLInputElement>(`#${prefix}-search`)?.value.trim().toLowerCase();
  let visible = 0;
  document.querySelectorAll<HTMLElement>(`#${prefix}-list .l2d-item`).forEach((row) => {
    row.hidden = row.dataset.kind !== kind || (!!group && row.dataset.group !== group)
      || (!!query && !row.dataset.search?.includes(query));
    if (!row.hidden) visible++;
  });
  const total = document.getElementById(`${prefix}-total-count`);
  if (total) total.textContent = String(visible).padStart(kind === 'spine' ? 2 : 3, '0');
}

export function buildModelListItem(
  kind: 'live2d' | 'spine',
  index: number,
  model: { name: string; group: ModelGroup; id: string } & ModelResources,
  ver: string,
  variant: 'gallery' | 'widget' = 'widget'
): HTMLButtonElement {
  const { name, group, id } = model;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'l2d-item font-mono';
  item.dataset.kind = kind;
  item.dataset.index = String(index);
  item.dataset.modelId = id;
  item.dataset.group = group;
  item.dataset.search = [name, id, ver, group].join(' ').toLowerCase();
  item.title = `${name} // ${group}`;

  const iconMeta = getModelIconMeta(kind, id);
  const pad = kind === 'live2d' ? 3 : 2;

  if (variant === 'gallery' && iconMeta) {
    const posterWrap = document.createElement('span');
    posterWrap.className = 'l2d-poster-media';
    posterWrap.setAttribute('aria-hidden', 'true');
    const posterImg = document.createElement('img');
    posterImg.className = 'l2d-poster-img';
    posterImg.dataset.src = `/model-icons/thumbs/${iconMeta.thumb}`;
    posterImg.alt = '';
    posterImg.fetchPriority = 'low';
    posterImg.decoding = 'async';
    const fx = `${iconMeta.focus.x}%`;
    const fy = `${iconMeta.focus.y}%`;
    posterImg.style.objectPosition = `${fx} ${fy}`;
    posterImg.style.transformOrigin = `${fx} ${fy}`;
    posterImg.style.setProperty('--poster-scale', String(iconMeta.coverScale || 1));
    posterWrap.appendChild(posterImg);
    item.appendChild(posterWrap);
  }

  const idxSpan = document.createElement('span');
  idxSpan.className = 'l2d-item-idx';
  idxSpan.textContent = String(index + 1).padStart(pad, '0');
  item.appendChild(idxSpan);

  const avatarWrap = document.createElement('span');
  avatarWrap.className = 'l2d-item-avatar-wrap';
  avatarWrap.setAttribute('aria-hidden', 'true');
  if (iconMeta) {
    const avatarImg = document.createElement('img');
    avatarImg.className = 'l2d-item-avatar';
    avatarImg.dataset.src = `/model-icons/avatars/${iconMeta.avatar}`;
    avatarImg.alt = '';
    avatarImg.fetchPriority = 'low';
    avatarImg.decoding = 'async';
    avatarWrap.appendChild(avatarImg);
  }
  item.appendChild(avatarWrap);

  const nameSpan = document.createElement('span');
  nameSpan.className = 'l2d-item-name';
  nameSpan.textContent = name;
  item.appendChild(nameSpan);

  const verSpan = document.createElement('span');
  verSpan.className = 'l2d-item-ver';
  verSpan.textContent = ver;
  item.appendChild(verSpan);

  if (variant === 'gallery') {
    const { resolution, size } = formatModelResources(model);
    const details = document.createElement('span');
    details.className = 'l2d-item-sub';
    details.title = MODEL_RESOURCES_TITLE;
    const separator = document.createElement('span');
    separator.textContent = ' · ';
    details.append(resolution, separator, size);
    item.appendChild(details);
  }

  return item;
}

// Native lazy loading still fetched dozens of icons beyond this small scroll
// panel. Observe the actual images so the hidden view and filtered rows wait.
export function observeModelImages(list: HTMLElement | null) {
  if (!list) return;
  const images = list.querySelectorAll<HTMLImageElement>('img[data-src]');
  function reveal(image: HTMLImageElement) {
    if (!image.dataset.src) return;
    image.src = image.dataset.src;
    delete image.dataset.src;
  }
  if (!('IntersectionObserver' in window)) {
    images.forEach(image => {
      image.loading = 'lazy';
      reveal(image);
    });
    return;
  }
  // On phones the entire gallery list can be below the fold. Use the page
  // viewport as the root and allow one row of lead time in scroll panels
  // where scrollMargin is supported.
  const options = { rootMargin: '48px 0px', scrollMargin: '48px 0px' };
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || !entry.intersectionRect.height) continue;
      observer.unobserve(entry.target);
      reveal(entry.target as HTMLImageElement);
    }
  }, options);
  images.forEach(image => observer.observe(image));
  return observer;
}

export function renderLive2DMotionsList(
  info: Live2DModelInfo,
  listEl: HTMLElement
): { heading: string; count: number } {
  const total = info.motionGroups.reduce((sum, g) => sum + g.items.length, 0);
  const frag = document.createDocumentFragment();

  info.motionGroups.forEach((grp) => {
    const head = document.createElement('div');
    head.className = 'l2d-group-head font-mono';
    head.innerHTML = `<span class="l2d-group-name"></span><span>${String(grp.count).padStart(2, '0')}</span>`;
    const grpNameEl = head.querySelector('.l2d-group-name');
    if (grpNameEl) grpNameEl.textContent = grp.group;
    frag.appendChild(head);

    grp.items.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'l2d-motion-item font-mono';
      btn.dataset.group = item.group;
      btn.dataset.index = String(item.index);
      btn.innerHTML = `<span class="l2d-item-idx">${String(item.index + 1).padStart(2, '0')}</span><span class="l2d-item-name"></span>`;
      const nameEl = btn.querySelector('.l2d-item-name');
      if (nameEl) nameEl.textContent = item.name;
      frag.appendChild(btn);
    });
  });

  if (info.expressions.length > 0) {
    const exprHead = document.createElement('div');
    exprHead.className = 'l2d-group-head font-mono';
    exprHead.innerHTML = `<span>EXPRESSIONS</span><span>${String(info.expressions.length).padStart(2, '0')}</span>`;
    frag.appendChild(exprHead);

    info.expressions.forEach((expr) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'l2d-expr-item font-mono';
      btn.dataset.exprIndex = String(expr.index);
      btn.innerHTML = `<span class="l2d-item-idx">${String(expr.index + 1).padStart(2, '0')}</span><span class="l2d-item-name"></span>`;
      const nameEl = btn.querySelector('.l2d-item-name');
      if (nameEl) nameEl.textContent = expr.name;
      frag.appendChild(btn);
    });
  }

  if (!total && !info.expressions.length) {
    const empty = document.createElement('div');
    empty.className = 'l2d-group-head font-mono';
    empty.textContent = 'NO MOTIONS DEFINED';
    frag.appendChild(empty);
  }

  listEl.textContent = '';
  listEl.appendChild(frag);
  return { heading: 'MOTIONS', count: total };
}

export function renderSpineAnimationsList(
  info: SpineModelInfo,
  listEl: HTMLElement
): { heading: string; count: number } {
  const frag = document.createDocumentFragment();

  const animHead = document.createElement('div');
  animHead.className = 'l2d-group-head font-mono';
  animHead.innerHTML = `<span class="l2d-group-name">ANIMATIONS</span><span>${String(info.animations.length).padStart(2, '0')}</span>`;
  frag.appendChild(animHead);

  info.animations.forEach((anim, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'l2d-motion-item font-mono';
    if (anim.name === info.currentAnimation) btn.classList.add('is-active');
    btn.dataset.spineAnim = anim.name;
    btn.innerHTML = `<span class="l2d-item-idx">${String(idx + 1).padStart(2, '0')}</span><span class="l2d-item-name"></span>`;
    const nameEl = btn.querySelector('.l2d-item-name');
    if (nameEl) nameEl.textContent = anim.name;
    frag.appendChild(btn);
  });

  if (info.skins.length > 1) {
    const skinHead = document.createElement('div');
    skinHead.className = 'l2d-group-head font-mono';
    skinHead.innerHTML = `<span class="l2d-group-name">SKINS</span><span>${String(info.skins.length).padStart(2, '0')}</span>`;
    frag.appendChild(skinHead);

    info.skins.forEach((skinName, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'l2d-spine-skin-item font-mono';
      if (skinName === info.currentSkin) btn.classList.add('is-active');
      btn.dataset.spineSkin = skinName;
      btn.innerHTML = `<span class="l2d-item-idx">${String(idx + 1).padStart(2, '0')}</span><span class="l2d-item-name"></span>`;
      const nameEl = btn.querySelector('.l2d-item-name');
      if (nameEl) nameEl.textContent = skinName;
      frag.appendChild(btn);
    });
  }

  if (!info.animations.length) {
    const empty = document.createElement('div');
    empty.className = 'l2d-group-head font-mono';
    empty.textContent = 'NO ANIMATIONS DEFINED';
    frag.appendChild(empty);
  }

  listEl.textContent = '';
  listEl.appendChild(frag);
  return { heading: 'ANIMATIONS', count: info.animations.length };
}

// Measure each endpoint in its own page layout. The persistent widget is hidden in the gallery.
export function prepareGalleryTransition(entering: boolean, signal: AbortSignal) {
  const widget = document.getElementById('l2d-persist-root');
  const stage = document.getElementById('l2d-stage-wrap');
  if (!widget || !stage) return;

  const source = entering ? stage : document.getElementById('gal-stage-viewport');
  const from = source?.getBoundingClientRect();
  if (entering) widget.hidden = true;
  if (!from?.width || !from.height || stage.hidden ||
      localStorage.getItem(L2D_STORAGE_KEYS.enabled) !== '1' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.addEventListener('astro:after-swap', () => {
    const target = entering ? document.getElementById('gal-stage-viewport') : stage;
    if (!target) return;
    // Read the returning HUD at its configured size before asynchronous player startup.
    const hidden = widget.hidden;
    if (!entering) {
      widget.dataset.stageSize = readSharedRenderSettings()?.stageSize ?? 'md';
      widget.hidden = false;
    }
    const to = target.getBoundingClientRect();
    widget.hidden = hidden;
    if (!to.width || !to.height) return;
    animateFocusCorners(from, to);
  }, { once: true, signal });
}

function animateFocusCorners(from: DOMRect, to: DOMRect) {
  const frame = document.createElement('div');
  frame.className = 'stage-focus';
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, {
    left: `${to.left}px`, top: `${to.top}px`,
    width: `${to.width}px`, height: `${to.height}px`,
  });
  document.body.appendChild(frame);

  // Move the four brackets independently so their strokes never stretch.
  const duration = 260;
  for (const y of ['top', 'bottom'] as const) {
    for (const x of ['left', 'right'] as const) {
      const corner = document.createElement('span');
      corner.className = `is-${y} is-${x}`;
      frame.appendChild(corner);
      corner.animate([
        { transform: `translate(${from[x] - to[x]}px, ${from[y] - to[y]}px)` },
        { transform: 'translate(0, 0)' },
      ], { duration, easing: 'cubic-bezier(0.32, 0, 0.18, 1)' });
    }
  }
  const fade = frame.animate([
    { opacity: 0 }, { opacity: 1, offset: 0.14 },
    { opacity: 1, offset: 0.74 }, { opacity: 0 },
  ], { duration, fill: 'forwards' });
  fade.onfinish = fade.oncancel = () => frame.remove();
}

export async function importWithRetry<T>(loader: () => Promise<T>, delayMs = 350): Promise<T> {
  try {
    return await loader();
  } catch (firstErr) {
    await new Promise((resolve) => window.setTimeout(resolve, delayMs));
    try {
      return await loader();
    } catch {
      throw firstErr;
    }
  }
}
