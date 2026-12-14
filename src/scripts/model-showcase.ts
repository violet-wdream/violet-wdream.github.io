import type {
  Live2DModelInfo,
  Live2DRenderSettings,
  ModelListItem,
} from './live2d-player';
import type { SpineModelInfo } from './spine-player';

export const L2D_STORAGE_KEYS = {
  enabled: 'l2d-enabled',
  engine: 'l2d-active-engine',
  live2dIndex: 'l2d-model-index',
  spineIndex: 'l2d-spine-index',
  renderSettings: 'l2d-render-settings',
} as const;

export type SharedRenderSettings = Pick<
  Live2DRenderSettings,
  'stageSize' | 'resolutionScale' | 'antialias'
>;

let cachedLive2DCatalog: Promise<ModelListItem[]> | null = null;
let cachedCatalogBase = '';

export function isGalleryRoute(pathname = window.location.pathname): boolean {
  return /^\/gallery(?:\/index\.html)?\/?$/.test(pathname);
}

export function readStoredIndex(key: string, maxLen?: number): number {
  const raw = Number.parseInt(localStorage.getItem(key) || '0', 10);
  if (!Number.isInteger(raw) || raw < 0) return 0;
  if (typeof maxLen === 'number' && maxLen > 0 && raw >= maxLen) return 0;
  return raw;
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

export async function fetchLive2DCatalog(assetBaseUrl: string): Promise<ModelListItem[]> {
  const base = (assetBaseUrl || '').replace(/\/$/, '');
  if (cachedLive2DCatalog && cachedCatalogBase === base) {
    return cachedLive2DCatalog;
  }
  cachedCatalogBase = base;
  cachedLive2DCatalog = (async () => {
    const res = await fetch(`${base}/assets/l2d/models.json`);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${base}/assets/l2d/models.json)`);
    }
    const entries = (await res.json()) as Array<{ name: string; path: string | string[] }>;
    return entries.map((entry, index) => {
      const firstPath = Array.isArray(entry.path) ? entry.path[0] || '' : entry.path || '';
      const cubism: ModelListItem['cubism'] = firstPath.endsWith('.model3.json') ? 'C3+' : 'C2';
      return { index, name: entry.name, cubism };
    });
  })().catch((err) => {
    cachedLive2DCatalog = null;
    throw err;
  });
  return cachedLive2DCatalog;
}

export function buildModelListItem(
  kind: 'live2d' | 'spine',
  index: number,
  name: string,
  ver: string,
  searchText: string
): HTMLButtonElement {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'l2d-item font-mono';
  item.dataset.kind = kind;
  item.dataset.index = String(index);
  item.dataset.search = searchText.toLowerCase();

  const pad = kind === 'live2d' ? 3 : 2;
  item.innerHTML = `<span class="l2d-item-idx">${String(index + 1).padStart(pad, '0')}</span><span class="l2d-item-name"></span><span class="l2d-item-ver"></span>`;
  const nameSpan = item.querySelector('.l2d-item-name');
  const verSpan = item.querySelector('.l2d-item-ver');
  if (nameSpan) nameSpan.textContent = name;
  if (verSpan) verSpan.textContent = ver;
  return item;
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

export function playGalleryPortalTransition(options: {
  rect?: DOMRect | null;
  label: string;
  direction: 'expand' | 'collapse';
  onNavigate: () => void;
}): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    options.onNavigate();
    return;
  }

  document.getElementById('l2d-portal-fx')?.remove();

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const miniRect = options.rect || {
    left: Math.max(20, vw - 360),
    top: Math.max(20, vh - 434),
    width: Math.min(340, vw - 40),
    height: Math.min(420, vh - 40),
  };

  const portal = document.createElement('div');
  portal.id = 'l2d-portal-fx';
  portal.className = 'l2d-portal-fx';
  portal.setAttribute('aria-hidden', 'true');
  portal.innerHTML =
    '<span class="l2d-portal-corner is-tl"></span>' +
    '<span class="l2d-portal-corner is-tr"></span>' +
    '<span class="l2d-portal-corner is-bl"></span>' +
    '<span class="l2d-portal-corner is-br"></span>' +
    '<div class="l2d-portal-hud font-mono">' +
    `<span class="l2d-portal-tag">${options.direction === 'expand' ? 'EXPAND // GALLERY' : 'RETURN // HUD STAGE'}</span>` +
    '<span class="l2d-portal-sub"></span>' +
    '</div>';

  const subEl = portal.querySelector('.l2d-portal-sub');
  if (subEl) subEl.textContent = options.label;

  const fromBox =
    options.direction === 'expand'
      ? {
          left: `${miniRect.left}px`,
          top: `${miniRect.top}px`,
          width: `${miniRect.width}px`,
          height: `${miniRect.height}px`,
          opacity: '0.88',
        }
      : {
          left: '0px',
          top: '0px',
          width: `${vw}px`,
          height: `${vh}px`,
          opacity: '0.96',
        };

  const toBox =
    options.direction === 'expand'
      ? {
          left: '0px',
          top: '0px',
          width: `${vw}px`,
          height: `${vh}px`,
          opacity: '1',
        }
      : {
          left: `${miniRect.left}px`,
          top: `${miniRect.top}px`,
          width: `${miniRect.width}px`,
          height: `${miniRect.height}px`,
          opacity: '0.88',
        };

  Object.assign(portal.style, fromBox);
  document.documentElement.appendChild(portal);

  let cleaned = false;
  let swapped = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.removeEventListener('astro:page-load', handleLoaded);
    window.clearTimeout(fallbackTimer);
    portal.style.pointerEvents = 'none';
    const fade = portal.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 180,
      easing: 'ease-out',
      fill: 'forwards',
    });
    fade.onfinish = () => portal.remove();
    window.setTimeout(() => portal.remove(), 220);
  };

  const handleLoaded = () => {
    if (!swapped) return;
    window.setTimeout(cleanup, 40);
  };

  document.addEventListener('astro:page-load', handleLoaded);
  const fallbackTimer = window.setTimeout(cleanup, 1100);

  if (options.direction === 'expand') {
    portal.animate([fromBox, toBox], {
      duration: 280,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    });
    window.setTimeout(() => {
      swapped = true;
      options.onNavigate();
    }, 200);
  } else {
    swapped = true;
    options.onNavigate();
    portal.animate([fromBox, toBox], {
      duration: 260,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    });
  }
}
