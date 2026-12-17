import { mountResourceSync } from './icon-resource-sync';
import { modelCatalog } from './model-catalog';

interface CatalogItem {
  kind: 'live2d' | 'spine';
  index: number;
  id?: string;
  group?: string;
  resolution?: string;
  sizeBytes?: number;
}

// Old captures and review queues predate IDs. Use their catalog position as a fallback.
function withCatalogInfo<T extends CatalogItem>(item: T) {
  const models = modelCatalog[item.kind];
  const model = item.id ? models.find((entry) => entry.id === item.id) : models[item.index];
  if (!model) return item;
  const { id, name, group, resolution, sizeBytes } = model;
  return { ...item, id, name, group, resolution, sizeBytes };
}

export interface PipelineOverride {
  avatarBox?: [number, number, number, number];
  focus?: { x: number; y: number };
  coverScale?: number;
}

export interface PipelineQueueItem extends CatalogItem {
  baseKey: string;
  name: string;
  pngFile?: string;
  rawBBox?: [number, number, number, number];
  thumb?: string;
  avatar?: string;
  focus?: { x: number; y: number };
  coverScale?: number;
  avatarBox?: [number, number, number, number];
  renderedBox?: [number, number, number, number];
  cropDefaults?: Pick<PipelineOverride, 'focus' | 'coverScale'>;
  method?: string;
  confidence?: 'high' | 'medium' | 'low';
  confidenceScore?: number;
  route?: 'auto' | 'spot-check' | 'manual-queue' | 'override';
  headPose?: Record<string, number | string | null>;
  focusMeta?: Record<string, number | string | number[]>;
  error?: string;
}

interface CaptureSummaryItem extends CatalogItem {
  name: string;
  cubism?: string | null;
  pngFile?: string | null;
  error?: string | null;
  stats: {
    eyes: number;
    faces: number;
    hitAreas: number;
    headBones: number;
    torsoBones: number;
  };
}

interface PublishedIconItem extends CatalogItem {
  name?: string;
  thumb: string;
  avatar: string;
  focus: { x: number; y: number };
  coverScale: number;
}

interface StatusResponse {
  devApiOnline: boolean;
  assetsExists: boolean;
  expectedTotal: number;
  capturesReady: boolean;
  captures: CaptureSummaryItem[];
  rawCount: number;
  publishedCount: number;
  publishedItems: PublishedIconItem[];
  overridesCount: number;
  overrides: Record<string, PipelineOverride>;
  queues: {
    fingerprint: string;
    thresholds?: { high: number; medium: number };
    summary?: {
      total: number;
      published: number;
      high: number;
      mediumSpotCheck: number;
      lowManualQueue: number;
      override: number;
    };
    items?: PipelineQueueItem[];
  } | null;
  finalizedCompleted: boolean;
  job: {
    id: number;
    task: 'capture' | 'generate' | 'finalize' | null;
    status: 'idle' | 'running' | 'done' | 'error' | 'killed';
    exitCode: number | null;
    progress: { completed: number; total: number; percent: number; label: string };
    logs: string[];
  };
}

let activeCleanup: (() => void) | null = null;
let activeRoot: HTMLElement | null = null;

function escapeHtml(text: string): string {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function setProgressBar(
  barFill: HTMLElement | null,
  pctEl: HTMLElement | null,
  metaEl: HTMLElement | null,
  percent: number,
  metaText: string
) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  if (barFill) barFill.style.width = `${p}%`;
  if (pctEl) pctEl.textContent = `${p}%`;
  if (metaEl) metaEl.textContent = metaText;
}

export function mountIconPipelinePage() {
  const root = document.getElementById('icon-pipeline-root');
  // The initial script and astro:page-load can both run for the same page.
  if (!root || root === activeRoot) return;
  unmountIconPipelinePage();
  activeRoot = root;
  const resources = mountResourceSync(() => publishedItems);

  const $ = <T extends Element>(id: string) => document.querySelector<T>(`#${id}`);

  // Header & Banner
  const apiBadge = $<HTMLElement>('ip-api-badge');
  const assetsBadge = $<HTMLElement>('ip-assets-badge');
  const rawCountEl = $<HTMLElement>('ip-raw-count');
  const pubCountEl = $<HTMLElement>('ip-pub-count');
  const ovrHeaderEl = $<HTMLElement>('ip-ovr-header-count');
  const offlineBanner = $<HTMLElement>('ip-offline-banner');
  const toastEl = $<HTMLElement>('ip-toast');

  // Step containers & badges
  const stepEls = {
    1: $<HTMLElement>('ip-step-1'),
    2: $<HTMLElement>('ip-step-2'),
    3: $<HTMLElement>('ip-step-3'),
    4: $<HTMLElement>('ip-step-4'),
  };
  const stateEls = {
    1: $<HTMLElement>('ip-s1-state'),
    2: $<HTMLElement>('ip-s2-state'),
    3: $<HTMLElement>('ip-s3-state'),
    4: $<HTMLElement>('ip-s4-state'),
  };
  const lockBanners = {
    2: $<HTMLElement>('ip-s2-lock'),
    3: $<HTMLElement>('ip-s3-lock'),
    4: $<HTMLElement>('ip-s4-lock'),
  };

  // Step 1 controls & preview
  const s1Fill = $<HTMLElement>('ip-s1-fill');
  const s1Pct = $<HTMLElement>('ip-s1-pct');
  const s1Meta = $<HTMLElement>('ip-s1-meta');
  const capModeEl = $<HTMLSelectElement>('ip-capture-mode');
  const capCustomWrap = $<HTMLElement>('ip-capture-custom');
  const capL2dEl = $<HTMLInputElement>('ip-capture-l2d');
  const capSpineEl = $<HTMLInputElement>('ip-capture-spine');
  const capResumeEl = $<HTMLInputElement>('ip-capture-resume');
  const capRunBtn = $<HTMLButtonElement>('ip-run-capture');
  const capKillBtn = $<HTMLButtonElement>('ip-kill-s1');
  const s1LogEl = $<HTMLElement>('ip-s1-log');
  const s1PreviewFilterBar = $<HTMLElement>('ip-s1-filter');
  const s1PreviewGrid = $<HTMLElement>('ip-s1-preview-grid');
  const s1PreviewStat = $<HTMLElement>('ip-s1-preview-stat');

  // Step 2 controls & preview
  const s2Fill = $<HTMLElement>('ip-s2-fill');
  const s2Pct = $<HTMLElement>('ip-s2-pct');
  const s2Meta = $<HTMLElement>('ip-s2-meta');
  const highThreshEl = $<HTMLInputElement>('ip-high-thresh');
  const medThreshEl = $<HTMLInputElement>('ip-med-thresh');
  const genRunBtn = $<HTMLButtonElement>('ip-run-generate');
  const genKillBtn = $<HTMLButtonElement>('ip-kill-s2');
  const s2LogEl = $<HTMLElement>('ip-s2-log');
  const sumTotalEl = $<HTMLElement>('ip-sum-total');
  const sumHighEl = $<HTMLElement>('ip-sum-high');
  const sumMedEl = $<HTMLElement>('ip-sum-med');
  const sumLowEl = $<HTMLElement>('ip-sum-low');
  const sumOvrEl = $<HTMLElement>('ip-sum-ovr');
  const s2PreviewFilterBar = $<HTMLElement>('ip-s2-filter');
  const s2PreviewGrid = $<HTMLElement>('ip-s2-preview-grid');

  // Step 3 calibration workbench & confirmation
  const s3Fill = $<HTMLElement>('ip-s3-fill');
  const s3Pct = $<HTMLElement>('ip-s3-pct');
  const s3Meta = $<HTMLElement>('ip-s3-meta');
  const s3ConfirmBtn = $<HTMLButtonElement>('ip-s3-confirm-btn');
  const filterBar = $<HTMLElement>('ip-filter-bar');
  const searchInput = $<HTMLInputElement>('ip-search');
  const s1Group = $<HTMLSelectElement>('ip-s1-group');
  const s2Group = $<HTMLSelectElement>('ip-s2-group');
  const queueGroup = $<HTMLSelectElement>('ip-group');
  const s4Group = $<HTMLSelectElement>('ip-s4-group');
  const queueStatEl = $<HTMLElement>('ip-queue-stat');
  const queueListEl = $<HTMLElement>('ip-queue-list');
  const gridViewEl = $<HTMLElement>('ip-grid-view');
  const workbenchEl = $<HTMLElement>('ip-workbench-wrap');
  const toggleViewBtn = $<HTMLButtonElement>('ip-toggle-view');
  const toggleViewLabel = $<HTMLElement>('ip-toggle-view-label');
  const toggleViewIcon = $<SVGElement>('ip-toggle-view-icon');

  const stageEl = $<HTMLElement>('ip-stage');
  const stageEmptyEl = $<HTMLElement>('ip-stage-empty');
  const stageImg = $<HTMLImageElement>('ip-stage-img');
  const rawGuideEl = $<HTMLElement>('ip-raw-guide');
  const cropBoxEl = $<HTMLElement>('ip-crop-box');
  const reticleEl = $<HTMLElement>('ip-reticle');
  const activeTitleEl = $<HTMLElement>('ip-active-title');
  const activeBadgeEl = $<HTMLElement>('ip-active-badge');
  const activeKeyEl = $<HTMLElement>('ip-active-key');

  const avLg = $<HTMLCanvasElement>('ip-av-lg');
  const avSm = $<HTMLCanvasElement>('ip-av-sm');
  const posterMini = $<HTMLCanvasElement>('ip-poster-mini');
  const posterBg = $<HTMLImageElement>('ip-poster-bg');
  const posterName = $<HTMLElement>('ip-poster-name');
  const posterSub = $<HTMLElement>('ip-poster-sub');
  const telemetryEl = $<HTMLElement>('ip-telemetry');

  const inX0 = $<HTMLInputElement>('ip-in-x0');
  const inY0 = $<HTMLInputElement>('ip-in-y0');
  const inSize = $<HTMLInputElement>('ip-in-size');
  const inFx = $<HTMLInputElement>('ip-in-fx');
  const inFy = $<HTMLInputElement>('ip-in-fy');
  const inScale = $<HTMLInputElement>('ip-in-scale');
  const inScaleRange = $<HTMLInputElement>('ip-in-scale-range');
  const scaleReadout = $<HTMLElement>('ip-scale-readout');

  const approveBtn = $<HTMLButtonElement>('ip-approve-btn');
  const resetItemBtn = $<HTMLButtonElement>('ip-reset-item-btn');
  const saveOvrBtn = $<HTMLButtonElement>('ip-save-ovr-btn');
  const s3DiffBox = $<HTMLElement>('ip-s3-diff');

  // Step 4 finalize & final preview
  const s4Fill = $<HTMLElement>('ip-s4-fill');
  const s4Pct = $<HTMLElement>('ip-s4-pct');
  const s4Meta = $<HTMLElement>('ip-s4-meta');
  const s4FinalizeBtn = $<HTMLButtonElement>('ip-finalize-btn');
  const cleanupBtn = $<HTMLButtonElement>('ip-cleanup-btn');
  const s4LogEl = $<HTMLElement>('ip-s4-log');
  const s4SearchEl = $<HTMLInputElement>('ip-s4-search');
  const s4PreviewGrid = $<HTMLElement>('ip-s4-preview-grid');
  const s4PreviewStat = $<HTMLElement>('ip-s4-preview-stat');

  // State
  let captures: CaptureSummaryItem[] = [];
  let items: PipelineQueueItem[] = [];
  let publishedItems: PublishedIconItem[] = [];
  let serverOverrides: Record<string, PipelineOverride> = {};
  let draftOverrides: Record<string, PipelineOverride> = {};
  let step3Confirmed = false;
  let s1Filter: 'all' | 'live2d' | 'spine' | 'error' = 'all';
  let s2Filter: 'all' | 'auto' | 'spot-check' | 'manual-queue' | 'override' = 'all';
  let s4Search = '';
  let activeFilter = 'all';
  let searchTerm = '';
  let selectedKey = '';
  let activeLayer: 'both' | 'crop' | 'focus' = 'both';
  let cacheBust = Date.now();
  let lastJobStatus = 'idle';
  let lastJobId = 0;
  let lastPublishedSig = '';
  let lastOverridesSig = '';
  let lastStatus: StatusResponse | null = null;
  let pollTimer: number | null = null;
  let destroyed = false;
  const rawImageCache = new Map<string, HTMLImageElement>();
  const queueThumbs = new Map<string, HTMLImageElement>();
  const resetKeys = new Set<string>();
  const dirtyKeysList = () => [...resetKeys, ...Object.keys(draftOverrides)];

  function ensureRawImage(url: string, onLoad: () => void): HTMLImageElement | undefined {
    if (!url) return undefined;
    let img = rawImageCache.get(url);
    if (!img) {
      img = new Image();
      rawImageCache.set(url, img);
      img.src = url;
    }
    if (!img.complete) {
      img.addEventListener('load', onLoad, { once: true });
    }
    return img;
  }

  function paintBoxToCanvas(
    canvas: HTMLCanvasElement | null,
    url: string,
    box: [number, number, number, number],
    dim: number
  ) {
    if (!canvas) return;
    const [x0, y0, x1] = box;
    const side = Math.max(1, x1 - x0);
    const draw = (img?: HTMLImageElement) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, dim, dim);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, x0, y0, side, side, 0, 0, dim, dim);
      }
    };
    const img = ensureRawImage(url, () => draw(rawImageCache.get(url)));
    draw(img);
  }

  function showToast(msg: string, isErr = false) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.toggle('is-err', isErr);
    window.clearTimeout((showToast as any)._t);
    (showToast as any)._t = window.setTimeout(() => {
      if (toastEl) toastEl.textContent = '';
    }, 3200);
  }

  function itemRawUrl(item: { pngFile?: string | null }) {
    return item.pngFile
      ? `/__api/icon-pipeline/files/raw/${encodeURIComponent(item.pngFile)}?v=${cacheBust}`
      : '';
  }

  function itemPreviewThumbUrl(item: PipelineQueueItem) {
    return item.thumb ? `/__api/icon-pipeline/files/review-drafts/thumbs/${encodeURIComponent(item.thumb)}?v=${cacheBust}` : '';
  }

  function itemPreviewAvatarUrl(item: PipelineQueueItem, auto = false) {
    const folder = auto && String(item.renderedBox) !== String(item.avatarBox) ? 'auto' : 'avatars';
    return item.avatar ? `/__api/icon-pipeline/files/review-drafts/${folder}/${encodeURIComponent(item.avatar)}?v=${cacheBust}` : '';
  }

  // Reuse the same decoded image across searches and filter changes.
  function queueThumb(item: PipelineQueueItem) {
    const cached = queueThumbs.get(item.baseKey);
    if (cached) return cached;
    const published = lastStatus?.publishedItems.find((icon) =>
      icon.kind === item.kind && (icon.id && item.id ? icon.id === item.id : icon.index === item.index)
    );
    const sources = [
      itemPreviewAvatarUrl(item),
      published && `/model-icons/avatars/${encodeURIComponent(published.avatar)}?v=${cacheBust}`,
      itemPreviewThumbUrl(item),
    ].filter(Boolean);
    const image = new Image(40, 40);
    image.className = 'ip-q-thumb';
    image.decoding = 'async';
    image.alt = '';
    const loadNext = () => {
      const src = sources.shift();
      if (src) {
        image.src = src;
      } else {
        image.onerror = null;
        image.removeAttribute('src');
        image.alt = '—';
        queueThumbs.delete(item.baseKey);
      }
    };
    image.onerror = loadNext;
    queueThumbs.set(item.baseKey, image);
    loadNext();
    return image;
  }

  function getMergedOverrides(): Record<string, PipelineOverride> {
    const merged = { ...serverOverrides, ...draftOverrides };
    for (const key of resetKeys) delete merged[key];
    return merged;
  }

  function getState(item: PipelineQueueItem) {
    const ov = resetKeys.has(item.baseKey) ? undefined : draftOverrides[item.baseKey] ?? serverOverrides[item.baseKey];
    const defaults = ov?.avatarBox ? item.cropDefaults : undefined;
    return {
      avatarBox: (ov?.avatarBox ? [...ov.avatarBox] : [...(item.avatarBox || [0, 0, 128, 128])]) as [
        number,
        number,
        number,
        number,
      ],
      focus: { ...(ov?.focus ?? defaults?.focus ?? item.focus ?? { x: 50, y: 25 }) },
      coverScale: ov?.coverScale ?? defaults?.coverScale ?? item.coverScale ?? 1,
      isOverridden: Boolean(ov),
      isDirty: resetKeys.has(item.baseKey) || Boolean(draftOverrides[item.baseKey]),
    };
  }

  function badgeInfo(item: PipelineQueueItem, st: ReturnType<typeof getState>): [string, string] {
    if (item.error) return ['ERR', 'b-low'];
    if (st.isDirty) return ['EDITED*', 'b-override'];
    if (st.isOverridden) return ['OVR', 'b-override'];
    const score = Number(item.confidenceScore || 0).toFixed(2);
    if (item.route === 'manual-queue') return [`LOW ${score}`, 'b-low'];
    if (item.route === 'spot-check') return [`MED ${score}`, 'b-medium'];
    return [`HIGH ${score}`, 'b-high'];
  }

  // ------- Step 1 Preview Renderer -------
  function renderStep1Preview() {
    if (!s1PreviewGrid || !s1PreviewStat) return;
    const filtered = captures.filter((c) => {
      if (s1Group?.value && c.group !== s1Group.value) return false;
      if (s1Filter === 'error') return Boolean(c.error);
      if (s1Filter === 'all') return true;
      return c.kind === s1Filter;
    });
    const okCount = captures.filter((c) => !c.error && c.pngFile).length;
    const errCount = captures.filter((c) => Boolean(c.error)).length;
    s1PreviewStat.textContent = captures.length
      ? `已截取 ${okCount} 个模型（${errCount} 异常）· 展示 ${filtered.length} 项`
      : '暂无截图结果，点击 START 开始截取';

    s1PreviewGrid.innerHTML = '';
    const slice = filtered.slice(0, 60);
    for (const c of slice) {
      const card = document.createElement('div');
      card.className = 'ip-mini-card' + (c.error ? ' is-err' : '');
      const imgHtml = c.pngFile
        ? `<img src="${itemRawUrl(c)}" loading="lazy" alt="${escapeHtml(c.name)}" />`
        : `<div class="ip-mini-err">ERR</div>`;
      const statLine =
        c.kind === 'live2d'
          ? `EYE:${c.stats.eyes} FACE:${c.stats.faces} HIT:${c.stats.hitAreas}`
          : `HEAD.BONE:${c.stats.headBones} TORSO:${c.stats.torsoBones}`;
      card.innerHTML = `
        <div class="ip-mini-thumb">${imgHtml}</div>
        <div class="ip-mini-info font-mono">
          <div class="ip-mini-title">[${c.kind.toUpperCase()} #${c.index}] ${escapeHtml(c.name)}</div>
          <div class="ip-mini-sub">${c.error ? escapeHtml(c.error) : statLine}</div>
        </div>
      `;
      s1PreviewGrid.appendChild(card);
    }
    if (filtered.length > slice.length) {
      const more = document.createElement('div');
      more.className = 'ip-mini-more font-mono';
      more.textContent = `还有 ${filtered.length - slice.length} 项已截取，可切换筛选或进入第 3 步查看全部`;
      s1PreviewGrid.appendChild(more);
    }
  }

  // ------- Step 2 Preview Renderer -------
  function renderStep2Preview() {
    if (!s2PreviewGrid) return;
    const filtered = items.filter((m) => !m.error && (!s2Group?.value || m.group === s2Group.value)
      && (s2Filter === 'all' || m.route === s2Filter ||
      (s2Filter === 'override' && serverOverrides[m.baseKey])));
    s2PreviewGrid.innerHTML = '';
    if (!items.length) {
      s2PreviewGrid.innerHTML = '<div class="ip-empty-note font-mono">完成第 1 步并点击 START 后，可在此预览裁剪结果</div>';
      return;
    }
    for (const m of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'ip-s2-card';
      const [bTxt, bCls] = badgeInfo(m, { ...getState(m), isOverridden: false, isDirty: false });
      const fx = m.focus?.x ?? 50;
      const fy = m.focus?.y ?? 25;
      const scale = m.coverScale ?? 1;
      card.innerHTML = `
        <div class="ip-s2-head font-mono">
          <span>[${m.kind.toUpperCase()} #${m.index}] ${escapeHtml(m.name)}</span>
          <span class="ip-badge ${bCls}">${bTxt}</span>
        </div>
        <div class="ip-s2-imgs">
          <div class="ip-poster-tile">
            <img class="ip-tile-bg" src="${itemPreviewThumbUrl(m)}" loading="lazy"
                 style="object-position:${fx}% ${fy}%;transform-origin:${fx}% ${fy}%;transform:scale(${scale})" alt="poster" />
            <div class="ip-tile-shade"></div>
            <div class="ip-tile-meta font-mono">
              <div class="ip-tile-text">
                <div class="ip-tile-title">${escapeHtml(m.name)}</div>
                <div class="ip-tile-sub">${fx}%,${fy}% · ${scale}x</div>
              </div>
            </div>
          </div>
          <img class="ip-s2-av-box" src="${itemPreviewAvatarUrl(m, true)}" loading="lazy" alt="avatar" title="128px 裁剪头像" />
        </div>
        <div class="ip-s2-sub font-mono">${escapeHtml(m.method || '-')} · CONF ${m.confidenceScore ?? '-'}</div>
      `;
      card.addEventListener('click', () => {
        if (stepEls[3]?.classList.contains('is-locked')) return;
        if (!getFilteredItems().includes(m)) {
          if (queueGroup) queueGroup.value = s2Group?.value || '';
          if (searchInput) searchInput.value = '';
          searchTerm = '';
          setQueueFilter('all');
        }
        setViewMode(false);
        selectItem(m.baseKey);
        stepEls[3]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      s2PreviewGrid.appendChild(card);
    }
  }

  // ------- Step 3 Workbench Renderer -------
  function setViewMode(gridOn: boolean) {
    workbenchEl?.classList.toggle('is-grid', gridOn);
    toggleViewBtn?.classList.toggle('is-grid-active', gridOn);
    if (toggleViewLabel) {
      toggleViewLabel.textContent = gridOn ? 'VIEW: STAGE' : 'VIEW: GRID';
    }
    if (toggleViewIcon) {
      toggleViewIcon.innerHTML = gridOn
        ? '<rect x="2" y="2" width="12" height="12" stroke="currentColor" stroke-width="1.4" /><circle cx="8" cy="8" r="2.5" stroke="currentColor" stroke-width="1.3" />'
        : '<rect x="2" y="2" width="5" height="5" stroke="currentColor" stroke-width="1.4" /><rect x="9" y="2" width="5" height="5" stroke="currentColor" stroke-width="1.4" /><rect x="2" y="9" width="5" height="5" stroke="currentColor" stroke-width="1.4" /><rect x="9" y="9" width="5" height="5" stroke="currentColor" stroke-width="1.4" />';
    }
  }

  function renderStep3Diff() {
    if (!s3DiffBox) return;
    const dirtyKeys = dirtyKeysList();
    const mergedCount = Object.keys(getMergedOverrides()).length;
    const hasDirty = dirtyKeys.length > 0;
    s3DiffBox.classList.toggle('has-dirty', hasDirty);
    saveOvrBtn?.classList.toggle('has-dirty', hasDirty);
    if (!hasDirty) {
      s3DiffBox.textContent = `当前已生效校准记录 ${mergedCount} 条，暂无未保存改动`;
      return;
    }
    s3DiffBox.textContent = `有 ${dirtyKeys.length} 项修改尚未保存: ${dirtyKeys.join(', ')}`;
  }

  function inQueueGroup(item: PipelineQueueItem) {
    return !queueGroup?.value || item.group === queueGroup.value;
  }

  function getFilteredItems() {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      if (!inQueueGroup(item)) return false;
      const st = getState(item);
      const effRoute = st.isOverridden ? 'override' : item.route;
      const okFilter =
        activeFilter === 'all' || effRoute === activeFilter || item.kind === activeFilter;
      if (!okFilter) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.baseKey.toLowerCase().includes(q);
    });
  }

  function drawAvatarCanvases(item: PipelineQueueItem, box: [number, number, number, number]) {
    const url = itemRawUrl(item);
    const targets: Array<[HTMLCanvasElement | null, number]> = [
      [avLg, 128],
      [avSm, 48],
      [posterMini, 48],
    ];
    for (const [canvas, dim] of targets) {
      paintBoxToCanvas(canvas, url, box, dim);
    }
  }

  function renderQueue(syncSelection = false) {
    if (!queueListEl || !queueStatEl) return;
    const filtered = getFilteredItems();
    const noMatches = items.length > 0 && filtered.length === 0;
    workbenchEl?.classList.toggle('is-empty', noMatches);
    if (noMatches) selectedKey = '';
    else if (filtered.length && (!selectedKey || (syncSelection && !filtered.some((m) => m.baseKey === selectedKey)))) {
      selectItem(filtered[0].baseKey);
    }
    queueStatEl.textContent = `${filtered.length} / ${items.length}`;

    const merged = getMergedOverrides();
    const groupItems = items.filter(inQueueGroup);
    const counts = {
      all: groupItems.length,
      low: groupItems.filter((x) => !merged[x.baseKey] && x.route === 'manual-queue').length,
      med: groupItems.filter((x) => !merged[x.baseKey] && x.route === 'spot-check').length,
      high: groupItems.filter((x) => !merged[x.baseKey] && x.route === 'auto').length,
      ovr: groupItems.filter((x) => Boolean(merged[x.baseKey])).length,
    };
    const updateChip = (f: string, label: string) => {
      const btn = filterBar?.querySelector<HTMLButtonElement>(`button[data-f="${f}"]`);
      if (btn) btn.textContent = label;
    };
    updateChip('all', `ALL (${counts.all})`);
    updateChip('manual-queue', `LOW (${counts.low})`);
    updateChip('spot-check', `MED (${counts.med})`);
    updateChip('auto', `HIGH (${counts.high})`);
    updateChip('override', `OVR (${counts.ovr})`);

    queueListEl.innerHTML = '';
    for (const item of filtered) {
      const st = getState(item);
      const [bTxt, bCls] = badgeInfo(item, st);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ip-q-item' + (item.baseKey === selectedKey ? ' selected' : '');
      btn.dataset.key = item.baseKey;
      const engine = item.kind === 'live2d' ? 'Live2D' : 'Spine';
      const resolution = item.resolution?.replace('x', '×') ?? '—';
      const size = item.sizeBytes == null ? '—' : `${(item.sizeBytes / 1048576).toFixed(2)} MiB`;
      btn.innerHTML = `
        <span class="ip-q-name">[#${item.index}] ${escapeHtml(item.name)} [${engine}]</span>
        <span class="ip-q-sub font-mono" title="最大纹理分辨率 · 全部服装引用的本地资源总大小（去重）">${escapeHtml(resolution)} · ${size}</span>
        <span class="ip-badge ${bCls}">${bTxt}</span>
      `;
      btn.prepend(queueThumb(item));
      btn.addEventListener('click', () => selectItem(item.baseKey));
      queueListEl.appendChild(btn);
    }

    if (workbenchEl?.classList.contains('is-grid')) {
      renderGrid(filtered);
    }
    renderStep3Diff();
  }

  function renderGrid(filtered: PipelineQueueItem[]) {
    if (!gridViewEl) return;
    gridViewEl.innerHTML = '';
    for (const item of filtered) {
      if (item.error) continue;
      const st = getState(item);
      const [bTxt, bCls] = badgeInfo(item, st);
      const tUrl = itemPreviewThumbUrl(item);
      const aUrl = itemPreviewAvatarUrl(item);
      const card = document.createElement('div');
      card.className = 'ip-grid-card';
      card.innerHTML = `
        <div class="ip-grid-head">
          <strong>[${item.kind.toUpperCase()} #${item.index}] ${escapeHtml(item.name)}</strong>
          <span class="ip-badge ${bCls}">${bTxt}</span>
        </div>
        <div class="ip-grid-imgs">
          <img src="${tUrl}" loading="lazy" alt="thumb" />
          <div class="ip-g-cover"><img src="${tUrl}" loading="lazy" style="object-position:${st.focus.x}% ${st.focus.y}%;transform-origin:${st.focus.x}% ${st.focus.y}%;transform:scale(${st.coverScale})" alt="cover" /></div>
          <img src="${aUrl}" loading="lazy" alt="avatar" />
        </div>
        <div class="ip-grid-sub">${escapeHtml(item.method || '')} · crop [${st.avatarBox.join(',')}]</div>
      `;
      card.addEventListener('click', () => {
        setViewMode(false);
        selectItem(item.baseKey);
      });
      gridViewEl.appendChild(card);
    }
  }

  function syncActiveUI() {
    const item = items.find((x) => x.baseKey === selectedKey);
    if (!item || item.error) {
      if (activeTitleEl) activeTitleEl.textContent = item ? `${item.name} (ERROR)` : '暂未加载模型队列';
      if (stageEmptyEl) stageEmptyEl.hidden = false;
      if (stageImg) stageImg.hidden = true;
      if (rawGuideEl) rawGuideEl.hidden = true;
      if (cropBoxEl) cropBoxEl.hidden = true;
      if (reticleEl) reticleEl.hidden = true;
      if (posterBg) posterBg.hidden = true;
      return;
    }
    if (stageEmptyEl) stageEmptyEl.hidden = true;
    if (stageImg) stageImg.hidden = false;
    if (rawGuideEl) rawGuideEl.hidden = false;
    if (cropBoxEl) cropBoxEl.hidden = false;
    if (reticleEl) reticleEl.hidden = false;
    if (posterBg) posterBg.hidden = false;

    const st = getState(item);
    const [x0, y0, x1] = st.avatarBox;
    const side = Math.max(48, x1 - x0);
    const [bTxt, bCls] = badgeInfo(item, st);

    if (activeTitleEl) activeTitleEl.textContent = `[${item.kind.toUpperCase()} #${item.index}] ${item.name}`;
    if (activeKeyEl) activeKeyEl.textContent = item.baseKey;
    if (activeBadgeEl) {
      activeBadgeEl.textContent = bTxt;
      activeBadgeEl.className = `ip-badge ${bCls}`;
    }

    if (cropBoxEl) {
      cropBoxEl.style.left = `${(x0 / 1024) * 100}%`;
      cropBoxEl.style.top = `${(y0 / 1024) * 100}%`;
      cropBoxEl.style.width = `${(side / 1024) * 100}%`;
      cropBoxEl.style.height = `${(side / 1024) * 100}%`;
      cropBoxEl.classList.toggle('is-hidden-focus', activeLayer === 'focus');
    }

    const [rx0, ry0, rx1, ry1] = item.rawBBox || [0, 0, 1024, 1024];
    const rw = Math.max(1, rx1 - rx0);
    const rh = Math.max(1, ry1 - ry0);
    if (rawGuideEl) {
      rawGuideEl.style.left = `${(rx0 / 1024) * 100}%`;
      rawGuideEl.style.top = `${(ry0 / 1024) * 100}%`;
      rawGuideEl.style.width = `${(rw / 1024) * 100}%`;
      rawGuideEl.style.height = `${(rh / 1024) * 100}%`;
    }
    if (reticleEl) {
      const fxPx = rx0 + (st.focus.x / 100) * rw;
      const fyPx = ry0 + (st.focus.y / 100) * rh;
      reticleEl.style.left = `${(fxPx / 1024) * 100}%`;
      reticleEl.style.top = `${(fyPx / 1024) * 100}%`;
    }

    if (inX0) inX0.value = String(Math.round(x0));
    if (inY0) inY0.value = String(Math.round(y0));
    if (inSize) inSize.value = String(Math.round(side));
    if (inFx) inFx.value = String(st.focus.x);
    if (inFy) inFy.value = String(st.focus.y);
    if (inScale) inScale.value = String(st.coverScale);
    if (inScaleRange) inScaleRange.value = String(st.coverScale);
    if (scaleReadout) scaleReadout.textContent = Number(st.coverScale).toFixed(2);

    if (posterBg) {
      posterBg.src = itemPreviewThumbUrl(item);
      posterBg.style.objectPosition = `${st.focus.x}% ${st.focus.y}%`;
      posterBg.style.transformOrigin = `${st.focus.x}% ${st.focus.y}%`;
      posterBg.style.transform = `scale(${st.coverScale})`;
    }
    if (posterName) posterName.textContent = item.name;
    if (posterSub) posterSub.textContent = `focus (${st.focus.x}%, ${st.focus.y}%) · scale ${st.coverScale}x`;

    const pose = item.headPose || {};
    const fmeta = item.focusMeta || {};
    if (telemetryEl) {
      const routeTag = st.isOverridden ? 'OVR' : item.route === 'auto' ? 'HIGH' : item.route === 'spot-check' ? 'MED' : 'LOW';
      telemetryEl.innerHTML = `
        <div>TIER: <b>${routeTag}</b> · METHOD: <b>${escapeHtml(item.method || '-')}</b> · CONF: <b>${item.confidenceScore ?? '-'}</b></div>
        <div>POSE: YAW=${pose.effectiveYaw ?? '-'} · TILT=${pose.tiltDeg ?? '-'}° · COHESION=${pose.contourCohesion ?? '-'}</div>
        <div>CORE: ${escapeHtml(String(fmeta.mode ?? '-'))} · SUBJ=${fmeta.subjectRatio ?? '-'} · PROP=${fmeta.accessoryRatio ?? '-'}</div>
      `;
    }

    drawAvatarCanvases(item, st.avatarBox);
  }

  // ------- Step 4 Final Output Preview Renderer -------
  function renderStep4Preview() {
    if (!s4PreviewGrid || !s4PreviewStat) return;
    const q = s4Search.trim().toLowerCase();
    const isFinalized = Boolean(lastStatus?.finalizedCompleted);

    interface Step4PreviewEntry extends CatalogItem {
      baseKey: string;
      displayTitle: string;
      thumbName: string;
      thumbUrl: string;
      avatarUrl: string;
      focus: { x: number; y: number };
      coverScale: number;
      avatarBox: [number, number, number, number] | null;
      rawUrl: string;
      hasPending: boolean;
    }

    let entries: Step4PreviewEntry[] = [];
    if (items.length > 0) {
      entries = items
        .filter((m) => !m.error && (m.route !== 'manual-queue' || Boolean(serverOverrides[m.baseKey]?.avatarBox)))
        .map((m) => {
          const p = publishedItems.find((x) => x.kind === m.kind && (m.id ? x.id === m.id : x.index === m.index));
          const ov = serverOverrides[m.baseKey];
          const defaults = ov?.avatarBox ? m.cropDefaults : undefined;
          const focus = ov?.focus ?? defaults?.focus ?? m.focus ?? p?.focus ?? { x: 50, y: 50 };
          const coverScale = ov?.coverScale ?? defaults?.coverScale ?? m.coverScale ?? p?.coverScale ?? 1;
          const box = ov?.avatarBox ?? m.avatarBox;
          const pendingAvatar = !isFinalized && String(box) !== String(m.renderedBox);
          const hasPending = !isFinalized || !p;
          return {
            kind: m.kind,
            index: m.index,
            id: m.id,
            group: m.group,
            baseKey: m.baseKey,
            displayTitle: m.name,
            thumbName: p?.thumb || m.thumb || '',
            thumbUrl: p && isFinalized ? `/model-icons/thumbs/${encodeURIComponent(p.thumb)}?v=${cacheBust}` : itemPreviewThumbUrl(m),
            avatarUrl: p && isFinalized ? `/model-icons/avatars/${encodeURIComponent(p.avatar)}?v=${cacheBust}` : itemPreviewAvatarUrl(m),
            focus,
            coverScale,
            avatarBox: pendingAvatar && box ? box : null,
            rawUrl: itemRawUrl(m),
            hasPending,
          };
        });
    }
    const included = new Set(entries.map((e) => `${e.kind}:${e.id ?? e.index}`));
    for (const p of publishedItems) {
      if (included.has(`${p.kind}:${p.id ?? p.index}`)) continue;
      entries.push({
        kind: p.kind,
        index: p.index,
        group: p.group,
        baseKey: `${p.kind}-${p.index}`,
        displayTitle: p.name ?? `[${p.kind.toUpperCase()} #${p.index}]`,
        thumbName: p.thumb,
        thumbUrl: `/model-icons/thumbs/${encodeURIComponent(p.thumb)}?v=${cacheBust}`,
        avatarUrl: `/model-icons/avatars/${encodeURIComponent(p.avatar)}?v=${cacheBust}`,
        focus: p.focus,
        coverScale: p.coverScale,
        avatarBox: null,
        rawUrl: '',
        hasPending: false,
      });
    }

    const filtered = entries.filter((e) => {
      if (s4Group?.value && e.group !== s4Group.value) return false;
      if (!q) return true;
      return (
        e.displayTitle.toLowerCase().includes(q) ||
        e.baseKey.toLowerCase().includes(q) ||
        e.thumbName.toLowerCase().includes(q) ||
        e.kind.toLowerCase().includes(q) ||
        String(e.index).includes(q)
      );
    });

    const pendingCount = entries.filter((e) => e.hasPending).length;
    if (pendingCount > 0 || (items.length > 0 && !isFinalized)) {
      s4PreviewStat.textContent = `待 APPLY 生效（预计输出 ${entries.length} 项，含 ${pendingCount} 项待应用 · 展示 ${filtered.length} 项）`;
    } else {
      s4PreviewStat.textContent = `已发布正式图标 ${entries.length} 项（当前展示 ${filtered.length} 项）`;
    }

    s4PreviewGrid.innerHTML = '';
    const slice = filtered.slice(0, 60);
    for (const e of slice) {
      const card = document.createElement('div');
      card.className = 'ip-s4-card';
      const avMarkup = e.avatarBox
        ? '<canvas class="ip-tile-av" width="56" height="56"></canvas>'
        : `<img class="ip-tile-av" src="${e.avatarUrl}" loading="lazy" alt="" />`;
      const pendingTag = e.hasPending ? '<span class="ip-tile-pending font-mono">PENDING</span>' : '';
      card.innerHTML = `
        <div class="ip-poster-tile">
          <img class="ip-tile-bg" src="${e.thumbUrl}" loading="lazy"
               style="object-position:${e.focus.x}% ${e.focus.y}%;transform-origin:${e.focus.x}% ${e.focus.y}%;transform:scale(${e.coverScale})" alt="" />
          <div class="ip-tile-shade"></div>
          ${pendingTag}
          <div class="ip-tile-meta font-mono">
            ${avMarkup}
            <div class="ip-tile-text">
              <div class="ip-tile-title">${escapeHtml(e.displayTitle)}</div>
              <div class="ip-tile-sub">${e.focus.x}%,${e.focus.y}% · ${e.coverScale}x</div>
            </div>
          </div>
        </div>
      `;
      if (e.avatarBox && e.rawUrl) {
        const avCanvas = card.querySelector<HTMLCanvasElement>('canvas.ip-tile-av');
        paintBoxToCanvas(avCanvas, e.rawUrl, e.avatarBox, 56);
      }
      s4PreviewGrid.appendChild(card);
    }
    if (filtered.length > slice.length) {
      const more = document.createElement('div');
      more.className = 'ip-mini-more font-mono';
      more.textContent = `当前仅预览前 ${slice.length} 项，可通过右上角搜索筛选其余 ${filtered.length} 项`;
      s4PreviewGrid.appendChild(more);
    }
  }

  function saveDraftOverride(
    item: PipelineQueueItem,
    nextBox: [number, number, number, number],
    nextFocus: { x: number; y: number },
    nextScale: number
  ) {
    resetKeys.delete(item.baseKey);
    draftOverrides[item.baseKey] = {
      avatarBox: nextBox.map((v) => Math.round(v)) as [number, number, number, number],
      focus: {
        x: Number(Math.max(0, Math.min(100, nextFocus.x)).toFixed(1)),
        y: Number(Math.max(0, Math.min(100, nextFocus.y)).toFixed(1)),
      },
      coverScale: Number(Math.max(1, Math.min(2.5, nextScale)).toFixed(2)),
    };
    step3Confirmed = false;
    syncActiveUI();
    renderStep3Diff();
    if (lastStatus) updateStepProgressAndLocks(lastStatus);

    const row = queueListEl?.querySelector<HTMLElement>(`[data-key="${CSS.escape(item.baseKey)}"]`);
    if (row) {
      const st = getState(item);
      const [bTxt, bCls] = badgeInfo(item, st);
      const bEl = row.querySelector<HTMLElement>('.ip-badge');
      if (bEl) {
        bEl.textContent = bTxt;
        bEl.className = `ip-badge ${bCls}`;
      }
    }
  }

  function selectItem(baseKey: string) {
    selectedKey = baseKey;
    const item = items.find((x) => x.baseKey === baseKey);
    if (!item) return;
    queueListEl?.querySelectorAll('.ip-q-item').forEach((n) => {
      n.classList.toggle('selected', (n as HTMLElement).dataset.key === baseKey);
    });
    const rUrl = itemRawUrl(item);
    if (rUrl && stageImg) {
      let cached = rawImageCache.get(rUrl);
      if (!cached) {
        cached = new Image();
        cached.onload = () => syncActiveUI();
        cached.src = rUrl;
        rawImageCache.set(rUrl, cached);
      }
      stageImg.src = rUrl;
    }
    syncActiveUI();
  }

  // ------- Sequential Gating & Per-Step Progress Calculator -------
  function updateStepProgressAndLocks(data: StatusResponse) {
    const job = data.job;
    const isRunning = job?.status === 'running';
    const isCapRunning = isRunning && job.task === 'capture';
    const isGenRunning = isRunning && job.task === 'generate';
    const isFinRunning = isRunning && job.task === 'finalize';

    // Step 1 State
    const step1Done = Boolean(data.capturesReady && data.captures.length > 0 && !isCapRunning);
    if (isCapRunning) {
      const p = job.progress;
      setProgressBar(s1Fill, s1Pct, s1Meta, p.percent, `正在截取 ${p.completed}/${p.total} (${p.label})`);
      if (stateEls[1]) {
        stateEls[1].textContent = 'RUNNING';
        stateEls[1].dataset.state = 'running';
      }
    } else if (step1Done) {
      setProgressBar(s1Fill, s1Pct, s1Meta, 100, `已完成截取（${data.rawCount} 张原图 · ${data.captures.length} 条记录）`);
      if (stateEls[1]) {
        stateEls[1].textContent = 'DONE';
        stateEls[1].dataset.state = 'done';
      }
    } else {
      setProgressBar(s1Fill, s1Pct, s1Meta, 0, `等待开始（共 ${data.expectedTotal} 个模型）`);
      if (stateEls[1]) {
        stateEls[1].textContent = 'READY';
        stateEls[1].dataset.state = 'ready';
      }
    }
    if (capRunBtn) capRunBtn.disabled = isRunning || !data.assetsExists;
    if (capKillBtn) capKillBtn.disabled = !isCapRunning;

    // Step 2 Gating & Progress (requires Step 1 Done)
    const step2Unlocked = step1Done;
    const thresholds = data.queues?.thresholds;
    const matching = thresholds && thresholds.high === Number(highThreshEl?.value) && thresholds.medium === Number(medThreshEl?.value);
    const step2Done = Boolean(step2Unlocked && matching && data.queues?.items?.length && !isGenRunning);
    stepEls[2]?.classList.toggle('is-locked', !step2Unlocked);
    if (lockBanners[2]) lockBanners[2].hidden = step2Unlocked;
    if (genRunBtn) genRunBtn.disabled = !step2Unlocked || isRunning;
    if (genKillBtn) genKillBtn.disabled = !isGenRunning;

    if (!step2Unlocked) {
      setProgressBar(s2Fill, s2Pct, s2Meta, 0, '等待第 1 步截取完成');
      if (stateEls[2]) {
        stateEls[2].textContent = 'LOCKED';
        stateEls[2].dataset.state = 'locked';
      }
    } else if (isGenRunning) {
      const p = job.progress;
      setProgressBar(s2Fill, s2Pct, s2Meta, p.percent, `正在识别与裁剪 ${p.completed}/${p.total} (${p.label})`);
      if (stateEls[2]) {
        stateEls[2].textContent = 'RUNNING';
        stateEls[2].dataset.state = 'running';
      }
    } else if (step2Done) {
      const sum = data.queues?.summary;
      setProgressBar(
        s2Fill,
        s2Pct,
        s2Meta,
        100,
        `已完成（共 ${sum?.total ?? 0} 项 · HIGH ${sum?.high ?? 0} · MED ${sum?.mediumSpotCheck ?? 0} · LOW ${sum?.lowManualQueue ?? 0}）`
      );
      if (stateEls[2]) {
        stateEls[2].textContent = 'DONE';
        stateEls[2].dataset.state = 'done';
      }
    } else {
      setProgressBar(s2Fill, s2Pct, s2Meta, 0, '已就绪：点击 START 开始自动裁剪与分级');
      if (stateEls[2]) {
        stateEls[2].textContent = 'READY';
        stateEls[2].dataset.state = 'ready';
      }
    }

    // Step 3 Gating & Progress (requires Step 2 Done)
    const step3Unlocked = step2Done;
    const merged = getMergedOverrides();
    const allItems = data.queues?.items || [];
    const lowItems = allItems.filter((m) => m.route === 'manual-queue');
    const errors = allItems.filter((m) => m.error).length;
    const uncalibratedLow = lowItems.filter((m) => m.error || !merged[m.baseKey]?.avatarBox).length;
    const dirtyCount = dirtyKeysList().length;
    const canConfirmStep3 = step3Unlocked && uncalibratedLow === 0 && dirtyCount === 0;
    const step3Done = Boolean(canConfirmStep3 && (step3Confirmed || data.finalizedCompleted));

    stepEls[3]?.classList.toggle('is-locked', !step3Unlocked);
    if (stepEls[3]) stepEls[3].inert = !step3Unlocked || isRunning;
    if (lockBanners[3]) lockBanners[3].hidden = step3Unlocked;
    if (saveOvrBtn) saveOvrBtn.disabled = !step3Unlocked || isRunning;
    if (s3ConfirmBtn) s3ConfirmBtn.disabled = !canConfirmStep3 || isRunning;

    if (!step3Unlocked) {
      setProgressBar(s3Fill, s3Pct, s3Meta, 0, '等待第 2 步识别完成');
      if (stateEls[3]) {
        stateEls[3].textContent = 'LOCKED';
        stateEls[3].dataset.state = 'locked';
      }
    } else {
      let s3PctVal = 0;
      let s3Text = '';
      if (lowItems.length > 0) {
        const resolved = lowItems.length - uncalibratedLow;
        s3PctVal = Math.round((resolved / lowItems.length) * 90);
        if (uncalibratedLow === 0 && dirtyCount === 0) s3PctVal = step3Done ? 100 : 95;
        s3Text =
          uncalibratedLow > 0
            ? `还有 ${uncalibratedLow} / ${lowItems.length} 项 LOW 模型待校准`
            : dirtyCount > 0
              ? `全部 LOW 项已调整，请点击 SAVE 保存（${dirtyCount} 项未保存）`
              : step3Done
                ? '校准已保存并确认，第 4 步已解锁'
                : 'LOW 项已全部保存；抽查 MED 项无误后请点击 CONFIRM';
      } else {
        s3PctVal = dirtyCount > 0 ? 75 : step3Done ? 100 : 85;
        s3Text =
          dirtyCount > 0
            ? `有 ${dirtyCount} 项修改尚未保存，请点击 SAVE`
            : step3Done
              ? '抽查与校准已确认，第 4 步已解锁'
              : '暂无 LOW 项待调；抽查 MED 结果无误后可点击 CONFIRM';
      }
      if (errors) s3Text = `有 ${errors} 项截图或分析失败，请查看第 2 步日志并重新执行`;
      setProgressBar(s3Fill, s3Pct, s3Meta, s3PctVal, s3Text);
      if (stateEls[3]) {
        stateEls[3].textContent = step3Done ? 'DONE' : 'REVIEW';
        stateEls[3].dataset.state = step3Done ? 'done' : 'ready';
      }
    }

    // Step 4 Gating & Progress (requires Step 3 Done)
    const step4Unlocked = step3Done;
    const step4Done = Boolean(step4Unlocked && data.finalizedCompleted && !isFinRunning);
    stepEls[4]?.classList.toggle('is-locked', !step4Unlocked);
    if (lockBanners[4]) lockBanners[4].hidden = step4Unlocked;
    if (s4FinalizeBtn) s4FinalizeBtn.disabled = !step4Unlocked || isRunning;
    if (cleanupBtn) cleanupBtn.disabled = isRunning || !data.capturesReady;

    if (!step4Unlocked) {
      setProgressBar(s4Fill, s4Pct, s4Meta, 0, '等待第 3 步确认完成');
      if (stateEls[4]) {
        stateEls[4].textContent = 'LOCKED';
        stateEls[4].dataset.state = 'locked';
      }
    } else if (isFinRunning) {
      const p = job.progress;
      setProgressBar(s4Fill, s4Pct, s4Meta, p.percent, `正在输出正式图标 ${p.completed}/${p.total}`);
      if (stateEls[4]) {
        stateEls[4].textContent = 'RUNNING';
        stateEls[4].dataset.state = 'running';
      }
    } else if (step4Done) {
      setProgressBar(s4Fill, s4Pct, s4Meta, 100, `正式图标已全部更新（共 ${data.publishedCount} 个）`);
      if (stateEls[4]) {
        stateEls[4].textContent = 'DONE';
        stateEls[4].dataset.state = 'done';
      }
    } else {
      setProgressBar(s4Fill, s4Pct, s4Meta, 0, '已解锁：点击 APPLY 输出最终版本');
      if (stateEls[4]) {
        stateEls[4].textContent = 'READY';
        stateEls[4].dataset.state = 'ready';
      }
    }
  }

  function applyStatus(data: StatusResponse) {
    const queueChanged = data.queues?.fingerprint !== lastStatus?.queues?.fingerprint;
    if (queueChanged) step3Confirmed = false;
    lastStatus = data;

    if (apiBadge) {
      apiBadge.textContent = 'API.ONLINE';
      apiBadge.classList.add('is-online');
    }
    if (offlineBanner) offlineBanner.hidden = true;
    if (assetsBadge) {
      assetsBadge.textContent = data.assetsExists ? 'ASSETS.READY' : 'ASSETS.MISSING';
      assetsBadge.classList.toggle('is-online', data.assetsExists);
    }
    if (rawCountEl) rawCountEl.textContent = String(data.rawCount);
    if (pubCountEl) pubCountEl.textContent = String(data.publishedCount);
    if (ovrHeaderEl) ovrHeaderEl.textContent = String(data.overridesCount);

    serverOverrides = data.overrides || {};
    const nextOverridesSig = JSON.stringify(serverOverrides);
    const overridesChanged = nextOverridesSig !== lastOverridesSig;
    lastOverridesSig = nextOverridesSig;
    const sum = data.queues?.summary;
    if (sumTotalEl) sumTotalEl.textContent = String(sum?.total ?? 0);
    if (sumHighEl) sumHighEl.textContent = String(sum?.high ?? 0);
    if (sumMedEl) sumMedEl.textContent = String(sum?.mediumSpotCheck ?? 0);
    if (sumLowEl) sumLowEl.textContent = String(sum?.lowManualQueue ?? 0);
    if (sumOvrEl) sumOvrEl.textContent = String(data.queues?.items?.filter(m => serverOverrides[m.baseKey]).length ?? 0);

    // Update step logs without stealing user scroll position when scrolled up
    const updateLogBox = (el: HTMLElement | null, text: string) => {
      if (!el || !text || el.textContent === text) return;
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 24;
      el.textContent = text;
      if (atBottom) el.scrollTop = el.scrollHeight;
    };
    const job = data.job;
    const logsText = Array.isArray(job?.logs) && job.logs.length ? job.logs.join('\n') : '';
    if (job?.task === 'capture') {
      updateLogBox(s1LogEl, logsText);
    } else if (job?.task === 'generate') {
      updateLogBox(s2LogEl, logsText);
    } else if (job?.task === 'finalize') {
      updateLogBox(s4LogEl, logsText);
    }

    const isRunning = job?.status === 'running';
    const finishedNow = !isRunning && (lastJobStatus === 'running' || (job.id !== lastJobId && job.id > 0));

    if (finishedNow || captures.length !== data.captures.length || (job?.id !== lastJobId && !isRunning)) {
      cacheBust = Date.now();
      rawImageCache.clear();
      captures = data.captures.map(withCatalogInfo);
      renderStep1Preview();
    } else if (!isRunning && data.captures.length > 0 && captures.length === 0) {
      captures = data.captures.map(withCatalogInfo);
      renderStep1Preview();
    }

    if (queueChanged || finishedNow || (data.queues?.items && items.length === 0) || (job?.id !== lastJobId && !isRunning)) {
      queueThumbs.clear();
      items = data.queues?.items?.map(withCatalogInfo) || [];
      if (!selectedKey || !items.some((x) => x.baseKey === selectedKey)) {
        const firstQueue = items.find((x) => x.route === 'manual-queue') || items[0];
        selectedKey = firstQueue?.baseKey || '';
      }
      renderStep2Preview();
      renderQueue();
      if (selectedKey) selectItem(selectedKey);
    } else if (overridesChanged) {
      renderStep2Preview();
      renderQueue();
      syncActiveUI();
    }

    const nextPublishedSig = JSON.stringify(data.publishedItems || []);
    const publishedChanged = nextPublishedSig !== lastPublishedSig;
    if (finishedNow && job?.task === 'finalize' && job.status === 'done') {
      cacheBust = Date.now();
    }
    if (queueChanged || finishedNow || publishedChanged || overridesChanged) {
      lastPublishedSig = nextPublishedSig;
      publishedItems = data.publishedItems.map(withCatalogInfo);
      renderStep4Preview();
    }

    if (finishedNow) {
      const label = job?.task === 'capture' ? '模型截取' : job?.task === 'finalize' ? '正式图标生成' : '自动裁剪与分组';
      if (job?.status === 'done') {
        if (job.task === 'generate') step3Confirmed = false;
        showToast(`${label}已完成`);
      } else if (job?.status === 'error') {
        showToast(`${label}执行失败，请查看下方日志`, true);
      }
    }

    updateStepProgressAndLocks(data);
    lastJobStatus = job?.status || 'idle';
    lastJobId = job?.id || 0;
  }

  async function refreshStatus() {
    if (destroyed) return;
    try {
      const res = await fetch('/__api/icon-pipeline/status', { cache: 'no-store' });
      if (!res.ok) throw new Error('offline');
      const data = (await res.json()) as StatusResponse;
      if (!destroyed) applyStatus(data);
    } catch {
      if (destroyed) return;
      if (apiBadge) {
        apiBadge.textContent = 'STATIC.MODE';
        apiBadge.classList.remove('is-online');
      }
      if (offlineBanner) offlineBanner.hidden = false;
      if (capRunBtn) capRunBtn.disabled = true;
      if (genRunBtn) genRunBtn.disabled = true;
      if (saveOvrBtn) saveOvrBtn.disabled = true;
      if (s4FinalizeBtn) s4FinalizeBtn.disabled = true;
    }
  }

  // Pointer dragging logic
  type DragOp =
    | { type: 'move'; item: PipelineQueueItem; startPt: { x: number; y: number }; startBox: [number, number, number, number] }
    | { type: 'resize'; corner: string; item: PipelineQueueItem; startBox: [number, number, number, number] }
    | { type: 'focus'; item: PipelineQueueItem };

  let dragOp: DragOp | null = null;

  function clientToModel(e: PointerEvent) {
    if (!stageEl) return { x: 0, y: 0 };
    const r = stageEl.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1024, ((e.clientX - r.left) / r.width) * 1024)),
      y: Math.max(0, Math.min(1024, ((e.clientY - r.top) / r.height) * 1024)),
    };
  }

  const onReticleDown = (e: PointerEvent) => {
    if (activeLayer === 'crop') return;
    const item = items.find((x) => x.baseKey === selectedKey);
    if (!item || item.error) return;
    e.preventDefault();
    e.stopPropagation();
    reticleEl?.setPointerCapture(e.pointerId);
    dragOp = { type: 'focus', item };
  };

  const onStageDown = (e: PointerEvent) => {
    const item = items.find((x) => x.baseKey === selectedKey);
    if (!item || item.error) return;
    const st = getState(item);

    if (activeLayer === 'focus') {
      e.preventDefault();
      const pt = clientToModel(e);
      const [rx0, ry0, rx1, ry1] = item.rawBBox || [0, 0, 1024, 1024];
      const fx = ((pt.x - rx0) / Math.max(1, rx1 - rx0)) * 100;
      const fy = ((pt.y - ry0) / Math.max(1, ry1 - ry0)) * 100;
      saveDraftOverride(item, st.avatarBox, { x: fx, y: fy }, st.coverScale);
      dragOp = { type: 'focus', item };
      stageEl?.setPointerCapture(e.pointerId);
      return;
    }

    const target = e.target as HTMLElement;
    const handle = target.closest<HTMLElement>('.ip-crop-handle');
    if (handle && handle.dataset.corner) {
      e.preventDefault();
      stageEl?.setPointerCapture(e.pointerId);
      dragOp = {
        type: 'resize',
        corner: handle.dataset.corner,
        item,
        startBox: [...st.avatarBox],
      };
      return;
    }

    if (target.closest('.ip-crop-box')) {
      e.preventDefault();
      stageEl?.setPointerCapture(e.pointerId);
      dragOp = {
        type: 'move',
        item,
        startPt: clientToModel(e),
        startBox: [...st.avatarBox],
      };
    }
  };

  const onWinMove = (e: PointerEvent) => {
    if (!dragOp) return;
    const pt = clientToModel(e);
    const item = dragOp.item;
    const st = getState(item);

    if (dragOp.type === 'move') {
      const [x0, y0, x1] = dragOp.startBox;
      const side = x1 - x0;
      const dx = pt.x - dragOp.startPt.x;
      const dy = pt.y - dragOp.startPt.y;
      const nx0 = Math.max(0, Math.min(1024 - side, x0 + dx));
      const ny0 = Math.max(0, Math.min(1024 - side, y0 + dy));
      saveDraftOverride(item, [nx0, ny0, nx0 + side, ny0 + side], st.focus, st.coverScale);
    } else if (dragOp.type === 'resize') {
      const [x0, y0, x1, y1] = dragOp.startBox;
      let ax: number;
      let ay: number;
      let side: number;
      if (dragOp.corner === 'se') {
        ax = x0;
        ay = y0;
        side = Math.max(48, Math.min(Math.max(pt.x - ax, pt.y - ay), 1024 - ax, 1024 - ay));
        saveDraftOverride(item, [ax, ay, ax + side, ay + side], st.focus, st.coverScale);
      } else if (dragOp.corner === 'nw') {
        ax = x1;
        ay = y1;
        side = Math.max(48, Math.min(Math.max(ax - pt.x, ay - pt.y), ax, ay));
        saveDraftOverride(item, [ax - side, ay - side, ax, ay], st.focus, st.coverScale);
      } else if (dragOp.corner === 'ne') {
        ax = x0;
        ay = y1;
        side = Math.max(48, Math.min(Math.max(pt.x - ax, ay - pt.y), 1024 - ax, ay));
        saveDraftOverride(item, [ax, ay - side, ax + side, ay], st.focus, st.coverScale);
      } else {
        ax = x1;
        ay = y0;
        side = Math.max(48, Math.min(Math.max(ax - pt.x, pt.y - ay), ax, 1024 - ay));
        saveDraftOverride(item, [ax - side, ay, ax, ay + side], st.focus, st.coverScale);
      }
    } else if (dragOp.type === 'focus') {
      const [rx0, ry0, rx1, ry1] = item.rawBBox || [0, 0, 1024, 1024];
      const fx = ((pt.x - rx0) / Math.max(1, rx1 - rx0)) * 100;
      const fy = ((pt.y - ry0) / Math.max(1, ry1 - ry0)) * 100;
      saveDraftOverride(item, st.avatarBox, { x: fx, y: fy }, st.coverScale);
    }
  };

  const onWinUp = () => {
    dragOp = null;
  };

  reticleEl?.addEventListener('pointerdown', onReticleDown);
  stageEl?.addEventListener('pointerdown', onStageDown);
  window.addEventListener('pointermove', onWinMove);
  window.addEventListener('pointerup', onWinUp);

  capModeEl?.addEventListener('change', () => {
    if (capCustomWrap) capCustomWrap.hidden = capModeEl.value !== 'custom';
  });

  // Step 1 Actions
  capRunBtn?.addEventListener('click', async () => {
    step3Confirmed = false;
    const mode = capModeEl?.value || 'all';
    const group = mode.startsWith('group:') ? mode.slice(6) : '';
    const indices = (kind: CatalogItem['kind']) => modelCatalog[kind]
      .flatMap((model, index) => model.group === group ? [index] : []).join(',');
    const res = await fetch('/__api/icon-pipeline/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: group ? 'custom' : mode,
        resume: Boolean(capResumeEl?.checked),
        l2d: group ? indices('live2d') : capL2dEl?.value || '',
        spine: group ? indices('spine') : capSpineEl?.value || '',
      }),
    });
    const data = await res.json();
    if (!res.ok) showToast(data.error || '启动截取失败', true);
    else showToast('已开始截取模型原图');
    refreshStatus();
  });

  // Step 2 Actions
  genRunBtn?.addEventListener('click', async () => {
    step3Confirmed = false;
    const res = await fetch('/__api/icon-pipeline/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: 'generate',
        highThreshold: Number(highThreshEl?.value || 0.78),
        mediumThreshold: Number(medThreshEl?.value || 0.48),
      }),
    });
    const data = await res.json();
    if (!res.ok) showToast(data.error || '启动生成失败', true);
    else showToast('已开始自动裁剪与可靠度分组');
    refreshStatus();
  });

  const killActiveJob = async () => {
    await fetch('/__api/icon-pipeline/kill', { method: 'POST' });
    showToast('已终止当前任务');
    refreshStatus();
  };
  capKillBtn?.addEventListener('click', killActiveJob);
  genKillBtn?.addEventListener('click', killActiveJob);

  // Step 1 & 2 & 4 Preview filters
  s1Group?.addEventListener('change', renderStep1Preview);
  s2Group?.addEventListener('change', renderStep2Preview);
  queueGroup?.addEventListener('change', () => renderQueue(true));
  s4Group?.addEventListener('change', renderStep4Preview);
  s1PreviewFilterBar?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-s1f]');
    if (!btn || !btn.dataset.s1f) return;
    s1Filter = btn.dataset.s1f as typeof s1Filter;
    s1PreviewFilterBar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    renderStep1Preview();
  });

  s2PreviewFilterBar?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-s2f]');
    if (!btn || !btn.dataset.s2f) return;
    s2Filter = btn.dataset.s2f as typeof s2Filter;
    s2PreviewFilterBar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    renderStep2Preview();
  });

  s4SearchEl?.addEventListener('input', () => {
    s4Search = s4SearchEl.value;
    renderStep4Preview();
  });

  for (const input of [highThreshEl, medThreshEl]) {
    input?.addEventListener('input', () => {
      step3Confirmed = false;
      if (lastStatus) updateStepProgressAndLocks(lastStatus);
    });
  }

  // Step 3 Save & Confirm
  saveOvrBtn?.addEventListener('click', async () => {
    const merged = getMergedOverrides();
    const res = await fetch('/__api/icon-pipeline/overrides', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ overrides: merged, rerunGenerate: false }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || '保存失败', true);
      return;
    }
    resetKeys.clear();
    draftOverrides = {};
    serverOverrides = data.overrides ?? merged;
    lastOverridesSig = JSON.stringify(serverOverrides);
    renderStep2Preview();
    renderQueue();
    syncActiveUI();
    renderStep4Preview();
    showToast(`已保存 ${data.savedCount} 项校准设置`);
    refreshStatus();
  });

  s3ConfirmBtn?.addEventListener('click', () => {
    step3Confirmed = true;
    if (lastStatus) updateStepProgressAndLocks(lastStatus);
    showToast('第 3 步已确认完成，已解锁第 4 步');
    stepEls[4]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Step 4 Finalize & Cleanup
  s4FinalizeBtn?.addEventListener('click', async () => {
    const res = await fetch('/__api/icon-pipeline/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: 'finalize',
        highThreshold: Number(highThreshEl?.value || 0.78),
        mediumThreshold: Number(medThreshEl?.value || 0.48),
      }),
    });
    const data = await res.json();
    if (!res.ok) showToast(data.error || '启动最终生成失败', true);
    else showToast('正在应用校准配置生成正式图标...');
    refreshStatus();
  });

  cleanupBtn?.addEventListener('click', async () => {
    if (!window.confirm('确认清理临时截图缓存目录 (.tmp-model-captures/) 吗？')) return;
    const res = await fetch('/__api/icon-pipeline/cleanup', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) showToast(data.error || '清理失败', true);
    else {
      captures = [];
      items = [];
      draftOverrides = {};
      resetKeys.clear();
      selectedKey = '';
      step3Confirmed = false;
      renderStep1Preview();
      renderStep2Preview();
      renderQueue();
      showToast('已清理 .tmp-model-captures/');
    }
    refreshStatus();
  });

  function setQueueFilter(filter: string) {
    activeFilter = filter;
    filterBar?.querySelectorAll<HTMLButtonElement>('button[data-f]').forEach((button) => {
      button.classList.toggle('active', button.dataset.f === filter);
    });
    renderQueue(true);
  }

  filterBar?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-f]');
    if (btn?.dataset.f) setQueueFilter(btn.dataset.f);
  });

  root.querySelectorAll<HTMLButtonElement>('.ip-layer-bar button[data-layer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeLayer = (btn.dataset.layer as 'both' | 'crop' | 'focus') || 'both';
      root
        .querySelectorAll('.ip-layer-bar button[data-layer]')
        .forEach((b) => b.classList.toggle('active', b === btn));
      syncActiveUI();
    });
  });

  searchInput?.addEventListener('input', () => {
    searchTerm = searchInput.value;
    renderQueue(true);
  });

  toggleViewBtn?.addEventListener('click', () => {
    const gridOn = !workbenchEl?.classList.contains('is-grid');
    setViewMode(gridOn);
    renderQueue();
  });

  let approveAnimTimer: number | null = null;
  approveBtn?.addEventListener('click', () => {
    const item = items.find((x) => x.baseKey === selectedKey);
    if (!item || item.error) return;
    const st = getState(item);
    saveDraftOverride(item, st.avatarBox, st.focus, st.coverScale);
    renderQueue();
    showToast('已确认当前微调，请点击 SAVE 保存');

    if (approveAnimTimer !== null) window.clearTimeout(approveAnimTimer);
    if (approveBtn) {
      approveBtn.classList.remove('is-approved-flash');
      void approveBtn.offsetWidth;
      approveBtn.classList.add('is-approved-flash');
      approveBtn.textContent = 'APPROVED ✓';
    }
    if (avLg) {
      avLg.classList.remove('is-flash');
      void avLg.offsetWidth;
      avLg.classList.add('is-flash');
    }
    approveAnimTimer = window.setTimeout(() => {
      if (approveBtn) {
        approveBtn.classList.remove('is-approved-flash');
        approveBtn.textContent = 'APPROVE';
      }
      avLg?.classList.remove('is-flash');
      approveAnimTimer = null;
    }, 900);
  });

  resetItemBtn?.addEventListener('click', () => {
    if (!selectedKey) return;
    delete draftOverrides[selectedKey];
    if (serverOverrides[selectedKey]) resetKeys.add(selectedKey);
    step3Confirmed = false;
    renderQueue();
    syncActiveUI();
    if (lastStatus) updateStepProgressAndLocks(lastStatus);
    showToast('已重置为自动算法结果');
  });

  const bindNum = () => {
    const updateCrop = () => {
      const item = items.find((x) => x.baseKey === selectedKey);
      if (!item) return;
      const st = getState(item);
      const side = Math.max(48, Math.min(1024, Number(inSize?.value) || 128));
      const x0 = Math.max(0, Math.min(1024 - side, Number(inX0?.value) || 0));
      const y0 = Math.max(0, Math.min(1024 - side, Number(inY0?.value) || 0));
      saveDraftOverride(item, [x0, y0, x0 + side, y0 + side], st.focus, st.coverScale);
    };
    const updateFocus = (fromRange: boolean) => {
      const item = items.find((x) => x.baseKey === selectedKey);
      if (!item) return;
      const st = getState(item);
      const fx = Number(inFx?.value);
      const fy = Number(inFy?.value);
      const sc = Number(fromRange ? inScaleRange?.value : inScale?.value) || 1;
      saveDraftOverride(
        item,
        st.avatarBox,
        { x: Number.isNaN(fx) ? st.focus.x : fx, y: Number.isNaN(fy) ? st.focus.y : fy },
        sc
      );
    };
    [inX0, inY0, inSize].forEach((n) => n?.addEventListener('change', updateCrop));
    [inFx, inFy, inScale].forEach((n) => n?.addEventListener('change', () => updateFocus(false)));
    inScaleRange?.addEventListener('input', () => updateFocus(true));
  };
  bindNum();

  refreshStatus();
  pollTimer = window.setInterval(refreshStatus, 1500);

  activeCleanup = () => {
    destroyed = true;
    resources?.destroy();
    if (pollTimer !== null) window.clearInterval(pollTimer);
    if (approveAnimTimer !== null) window.clearTimeout(approveAnimTimer);
    reticleEl?.removeEventListener('pointerdown', onReticleDown);
    stageEl?.removeEventListener('pointerdown', onStageDown);
    window.removeEventListener('pointermove', onWinMove);
    window.removeEventListener('pointerup', onWinUp);
  };
}

export function unmountIconPipelinePage() {
  activeRoot = null;
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
}
