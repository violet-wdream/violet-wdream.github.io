import { mountResourceCompare } from './icon-resource-compare';
import { mountCapturePicker, type CapturePlan, type CaptureScope as Scope } from './icon-capture-picker';
import { modelCatalog } from './model-catalog';
import { formatModelResources, MODEL_RESOURCES_TITLE, type ModelResources } from '../utils/model-resources';

interface CatalogItem extends ModelResources {
  kind: 'live2d' | 'spine';
  index: number;
  id?: string;
  group?: string;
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
  batchError?: string;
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
    scope: Scope;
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
    batch?: { scope: Scope; thresholds: { high: number; medium: number } };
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
  const resources = mountResourceCompare(() => publishedItems);

  const $ = <T extends Element>(id: string) => document.querySelector<T>(`#${id}`);

  // Header
  const apiBadge = $<HTMLElement>('ip-api-badge');
  const assetsBadge = $<HTMLElement>('ip-assets-badge');
  const rawCountEl = $<HTMLElement>('ip-raw-count');
  const pubCountEl = $<HTMLElement>('ip-pub-count');
  const ovrHeaderEl = $<HTMLElement>('ip-ovr-header-count');
  const toastEl = $<HTMLElement>('ip-toast');

  const captureState = $<HTMLElement>('ip-s1-state')!;
  const reviewStep = $<HTMLDetailsElement>('ip-step-2')!;
  const reviewControls = reviewStep.querySelectorAll<HTMLElement>('.ip-wb-topbar, .ip-wb-wrap, .ip-s3-footer');
  const outputStep = $<HTMLDetailsElement>('ip-step-3')!;
  const reviewState = $<HTMLElement>('ip-s3-state')!;
  const outputState = $<HTMLElement>('ip-s4-state')!;
  const controls = $<HTMLElement>('ip-workflow')!;
  const inspect = $<HTMLElement>('ip-resources');
  const viewButtons = [$<HTMLButtonElement>('ip-show-workflow'), $<HTMLButtonElement>('ip-show-resources')];
  function setWorkspace(showResources: boolean) {
    if (!inspect) return;
    inspect.hidden = !showResources;
    controls.hidden = showResources;
    viewButtons.forEach((btn, i) => btn?.setAttribute('aria-pressed', String(showResources === (i === 1))));
  }
  viewButtons.forEach((btn, i) => btn?.addEventListener('click', () => {
    setWorkspace(i === 1);
    const url = new URL(location.href);
    url.hash = i === 1 ? 'resources' : '';
    history.replaceState(history.state, '', url);
  }));
  setWorkspace(location.hash === '#resources');

  const picker = mountCapturePicker(changeScope);
  const captureProgress = $<HTMLElement>('ip-capture-progress')!;
  const panels = Array.from(root.querySelectorAll<HTMLButtonElement>('#ip-picker button[aria-controls]'), button => ({
    button, panel: $<HTMLElement>(button.getAttribute('aria-controls')!)!,
  }));
  function showPanel(id: string | null) {
    for (const { button, panel } of panels) {
      panel.hidden = panel.id !== id;
      button.setAttribute('aria-expanded', String(!panel.hidden));
    }
  }
  for (const { button, panel } of panels) {
    button.addEventListener('click', () => showPanel(panel.hidden ? panel.id : null));
  }
  const assetsWarning = $<HTMLElement>('ip-assets-warning')!;
  const captureResults = $<HTMLElement>('ip-capture-results')!;
  const s1Fill = $<HTMLElement>('ip-s1-fill');
  const s1Pct = $<HTMLElement>('ip-s1-pct');
  const s1Meta = $<HTMLElement>('ip-s1-meta');
  const capResumeEl = $<HTMLInputElement>('ip-capture-resume');
  const capRunBtn = $<HTMLButtonElement>('ip-run-capture');
  const capKillBtn = $<HTMLButtonElement>('ip-kill-s1');
  const s1LogEl = $<HTMLElement>('ip-s1-log');
  const s1PreviewFilterBar = $<HTMLElement>('ip-s1-filter');
  const s1PreviewGrid = $<HTMLElement>('ip-s1-preview-grid');
  const s1PreviewStat = $<HTMLElement>('ip-s1-preview-stat');

  // Automatic crop preview
  const highThreshEl = $<HTMLInputElement>('ip-high-thresh');
  const medThreshEl = $<HTMLInputElement>('ip-med-thresh');
  const sumTotalEl = $<HTMLElement>('ip-sum-total');
  const sumHighEl = $<HTMLElement>('ip-sum-high');
  const sumMedEl = $<HTMLElement>('ip-sum-med');
  const sumLowEl = $<HTMLElement>('ip-sum-low');
  const sumOvrEl = $<HTMLElement>('ip-sum-ovr');
  const s2PreviewFilterBar = $<HTMLElement>('ip-s2-filter');
  const s2PreviewGrid = $<HTMLElement>('ip-s2-preview-grid');

  // Calibration workbench & confirmation
  const s3Fill = $<HTMLElement>('ip-s3-fill');
  const s3Pct = $<HTMLElement>('ip-s3-pct');
  const s3Meta = $<HTMLElement>('ip-s3-meta');
  const filterBar = $<HTMLElement>('ip-filter-bar');
  const searchInput = $<HTMLInputElement>('ip-search');
  const queueStatEl = $<HTMLElement>('ip-queue-stat');
  const queueListEl = $<HTMLElement>('ip-queue-list');
  const gridViewEl = $<HTMLElement>('ip-grid-view');
  const workbenchEl = $<HTMLElement>('ip-workbench-wrap');
  const toggleViewBtn = $<HTMLButtonElement>('ip-toggle-view');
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

  // Finalize & final preview
  const s4Fill = $<HTMLElement>('ip-s4-fill');
  const s4Pct = $<HTMLElement>('ip-s4-pct');
  const s4Meta = $<HTMLElement>('ip-s4-meta');
  const s4FinalizeBtn = $<HTMLButtonElement>('ip-finalize-btn');
  const cleanupBtn = $<HTMLButtonElement>('ip-cleanup-btn');
  const s4LogEl = $<HTMLElement>('ip-s4-log');
  const s4Group = $<HTMLSelectElement>('ip-s4-group')!;
  const s4SearchEl = $<HTMLInputElement>('ip-s4-search');
  const s4PreviewGrid = $<HTMLElement>('ip-s4-preview-grid');
  const s4PreviewStat = $<HTMLElement>('ip-s4-preview-stat');

  // State
  let captures: CaptureSummaryItem[] = [];
  let items: PipelineQueueItem[] = [];
  let publishedItems: PublishedIconItem[] = [];
  let serverOverrides: Record<string, PipelineOverride> = {};
  let draftOverrides: Record<string, PipelineOverride> = {};
  let reviewConfirmed = false;
  let planState: 'loading' | 'ready' | 'error' = 'loading';
  let pendingRequest = false;
  let planRequest = 0;
  let lastBatchKey = '';
  let initialized = false;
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
      if (s1Filter === 'error') return Boolean(c.error);
      if (s1Filter === 'all') return true;
      return c.kind === s1Filter;
    });
    const okCount = captures.filter((c) => !c.error && c.pngFile).length;
    const errCount = captures.filter((c) => Boolean(c.error)).length;
    s1PreviewStat.textContent = captures.length
      ? `已截取 ${okCount} 个模型（${errCount} 异常）· 展示 ${filtered.length} 项`
      : '本批暂无截图';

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
      more.textContent = `还有 ${filtered.length - slice.length} 项已截取，可切换筛选或进入第 2 步查看全部`;
      s1PreviewGrid.appendChild(more);
    }
  }

  // ------- Auto crop preview -------
  function renderStep2Preview() {
    if (!s2PreviewGrid) return;
    const filtered = items.filter((m) => !m.error
      && (s2Filter === 'all' || m.route === s2Filter ||
      (s2Filter === 'override' && serverOverrides[m.baseKey])));
    s2PreviewGrid.innerHTML = '';
    if (!filtered.length) {
      const note = document.createElement('div');
      note.className = 'ip-empty-note font-mono';
      note.textContent = !items.length ? '运行后可在这里查看裁剪结果。'
        : items.every(item => item.error) ? '本批模型处理失败，请查看运行日志。' : '当前筛选下没有模型。';
      s2PreviewGrid.appendChild(note);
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
      card.addEventListener('click', () => openReviewItem(m.baseKey));
      s2PreviewGrid.appendChild(card);
    }
  }

  // ------- Calibration workbench -------
  function openReviewItem(baseKey: string) {
    if (reviewStep.classList.contains('is-locked')) return;
    reviewStep.open = true;
    setViewMode(false);
    if (!getFilteredItems().some(item => item.baseKey === baseKey)) {
      if (searchInput) searchInput.value = '';
      searchTerm = '';
      setQueueFilter('all');
    }
    selectItem(baseKey);
    const row = queueListEl?.querySelector<HTMLButtonElement>('.ip-q-item.selected');
    if (row && queueListEl) {
      row.focus({ preventScroll: true });
      const offset = row.getBoundingClientRect().top - queueListEl.getBoundingClientRect().top;
      queueListEl.scrollTop += offset - (queueListEl.clientHeight - row.offsetHeight) / 2;
    }
    reviewStep.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  }

  function setViewMode(gridOn: boolean) {
    workbenchEl?.classList.toggle('is-grid', gridOn);
    toggleViewBtn?.classList.toggle('is-grid-active', gridOn);
    if (toggleViewBtn) {
      toggleViewBtn.title = gridOn ? '切换到单图精调' : '切换到网格视图';
      toggleViewBtn.setAttribute('aria-label', toggleViewBtn.title);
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
    const merged = getMergedOverrides();
    const mergedCount = items.filter(item => merged[item.baseKey]).length;
    const hasDirty = dirtyKeys.length > 0;
    s3DiffBox.classList.toggle('has-dirty', hasDirty);
    if (!hasDirty) {
      s3DiffBox.textContent = mergedCount ? `已保存 ${mergedCount} 项校准` : items.length ? '本批未做手动调整' : '';
      return;
    }
    s3DiffBox.textContent = `${dirtyKeys.length} 项改动待保存`;
  }

  function getFilteredItems() {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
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
    const groupItems = items;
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
      const { resolution, size } = formatModelResources(item);
      btn.innerHTML = `
        <span class="ip-q-name">[#${item.index}] ${escapeHtml(item.name)} [${engine}]</span>
        <span class="ip-q-sub font-mono" title="${MODEL_RESOURCES_TITLE}">${escapeHtml(resolution)} · ${size}</span>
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
        <div class="ip-grid-sub font-mono">
          <span>THUMB</span><span>COVER</span><span>AVATAR</span>
        </div>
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
    for (const button of [approveBtn, resetItemBtn]) {
      if (button) button.disabled = !item || !!item.error;
    }
    if (!item || item.error) {
      for (const canvas of [avLg, avSm, posterMini]) {
        canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      }
      for (const el of [posterName, posterSub, telemetryEl, activeKeyEl, scaleReadout]) {
        if (el) el.textContent = '';
      }
      for (const field of [inX0, inY0, inSize, inFx, inFy, inScale, inScaleRange]) {
        if (field) field.value = '';
      }
      if (activeBadgeEl) {
        activeBadgeEl.textContent = item ? 'ERR' : '–';
        activeBadgeEl.className = 'ip-badge';
      }
      if (stageEmptyEl) stageEmptyEl.textContent = item?.error || 'NO RENDER // 请先完成第 1 步';
      if (activeTitleEl) activeTitleEl.textContent = item ? `${item.name} (ERROR)` : '暂未加载模型队列';
      if (stageEmptyEl) stageEmptyEl.hidden = false;
      if (stageImg) stageImg.hidden = true;
      if (rawGuideEl) rawGuideEl.hidden = true;
      if (cropBoxEl) cropBoxEl.hidden = true;
      if (reticleEl) reticleEl.hidden = true;
      if (posterBg) {
        posterBg.hidden = true;
        posterBg.removeAttribute('src');
      }
      return;
    }
    if (stageEmptyEl) stageEmptyEl.hidden = true;
    if (stageImg) stageImg.hidden = false;
    if (rawGuideEl) rawGuideEl.hidden = false;
    if (cropBoxEl) cropBoxEl.hidden = false;
    if (reticleEl) reticleEl.hidden = false;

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
      const thumb = itemPreviewThumbUrl(item);
      if (posterBg.getAttribute('src') !== thumb) {
        posterBg.hidden = true;
        if (thumb) posterBg.src = thumb;
        else posterBg.removeAttribute('src');
      }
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

  // ------- Publication preview -------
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
    const group = s4Group.value;
    const filtered = entries.filter((e) => {
      if (group && e.group !== group) return false;
      if (!q) return true;
      return (
        e.displayTitle.toLowerCase().includes(q) ||
        e.baseKey.toLowerCase().includes(q) ||
        e.thumbName.toLowerCase().includes(q) ||
        e.kind.toLowerCase().includes(q) ||
        String(e.index).includes(q)
      );
    });

    s4PreviewStat.textContent = !items.length ? '本批暂无预览' :
      `预览 ${filtered.length} 项 · 本批${isFinalized ? '已生成' : '待生成'} ${entries.length} 项`;

    s4PreviewGrid.innerHTML = '';
    for (const e of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'ip-s4-card';
      card.title = `在第 2 步校准 ${e.displayTitle}`;
      card.setAttribute('aria-label', card.title);
      card.addEventListener('click', () => openReviewItem(e.baseKey));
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
    reviewConfirmed = false;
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

  function batchMatches(data: StatusResponse) {
    const q = data.queues;
    const requested = picker.scope();
    // Older custom batches kept indices in the order they were entered.
    const normalized = (list: string) => list ? list.split(',').map(Number).sort((a, b) => a - b).join(',') : '';
    return q && requested.mode === q.scope.mode && requested.group === q.scope.group
      && requested.l2d === normalized(q.scope.l2d) && requested.spine === normalized(q.scope.spine)
      && q.thresholds?.high === Number(highThreshEl?.value) && q.thresholds.medium === Number(medThreshEl?.value);
  }

  function unresolved() {
    const merged = getMergedOverrides();
    return items.filter(item => item.error || (item.route === 'manual-queue' && !merged[item.baseKey]?.avatarBox));
  }

  function actionLabel(button: HTMLButtonElement, label: string, title: string) {
    const text = button.querySelector('span')!;
    if (text.textContent === label && button.title === title) return;
    text.textContent = label;
    button.title = title;
    button.setAttribute('aria-label', title);
  }

  function badge(element: HTMLElement, text: string, state = text.toLowerCase()) {
    // Keep manual toggles across polls until the step changes state.
    if (element.textContent === text && element.dataset.state === state) return;
    element.textContent = text;
    element.dataset.state = state;
    const step = element.closest('details');
    if (step) step.open = state !== 'done' && state !== 'locked';
  }

  function updateStepProgressAndLocks(data: StatusResponse) {
    const { job } = data;
    const running = job.status === 'running';
    const busy = pendingRequest || running;
    const preparing = running && job.task !== 'finalize';
    const dirty = dirtyKeysList().length;
    const ready = items.length > 0 && batchMatches(data) && !preparing;
    const group = picker.groupLabel;
    const label = `${group} · 本批 ${items.length} 项`;
    const remaining = unresolved();
    const errors = remaining.filter(item => item.error).length;
    const progress = job.progress;
    const failed = job.status === 'error' || job.status === 'killed';
    picker.setLocked(busy || !!dirty);
    for (const field of [highThreshEl, medThreshEl, capResumeEl]) {
      if (field) field.disabled = busy || !!dirty;
    }
    const selected = planState === 'ready' ? picker.selectedIds.length : 0;
    const manual = selected > 0 && picker.manual;
    const recheck = !selected;
    assetsWarning.hidden = !selected || data.assetsExists;
    captureResults.hidden = !items.length;
    captureProgress.hidden = !(preparing || (failed && job.task !== 'finalize') || data.batchError || ready);
    if (capResumeEl?.parentElement) capResumeEl.parentElement.hidden = manual;
    if (capRunBtn) {
      capRunBtn.disabled = busy || !!dirty || planState === 'loading' || (!recheck && !data.assetsExists);
      capRunBtn.toggleAttribute('data-recheck', recheck);
      if (recheck) actionLabel(capRunBtn, 'RECHECK', 'Recheck for new models and missing icons');
      else {
        const action = manual ? 'Retake screenshots without reusing originals' : 'Capture and auto-crop';
        const models = selected === 1 ? '1 model' : selected + ' models';
        actionLabel(capRunBtn, manual ? 'RETAKE' : 'CAPTURE', data.assetsExists
          ? action + ' · ' + models
          : action + ' · Add local model files to assets/ first');
      }
    }
    if (capKillBtn) {
      capKillBtn.hidden = !preparing;
      capKillBtn.disabled = !preparing || pendingRequest;
    }
    capRunBtn?.setAttribute('aria-busy', String(preparing));
    s4FinalizeBtn?.setAttribute('aria-busy', String(running && job.task === 'finalize'));
    if (preparing) {
      const capturing = job.task === 'capture';
      badge(captureState, capturing ? 'CAPTURE' : 'CROP', 'running');
      setProgressBar(s1Fill, s1Pct, s1Meta, Math.round(progress.percent / 2) + (capturing ? 0 : 50),
        `${group} · ${capturing ? '正在截图' : '自动裁剪'} ${progress.completed} / ${progress.total} · ${progress.label}`);
    } else if (failed && job.task !== 'finalize') {
      badge(captureState, job.status === 'error' ? 'ERROR' : 'STOPPED', 'ready');
      setProgressBar(s1Fill, s1Pct, s1Meta, 0, '本次处理未完成，可查看日志后重新开始。');
    } else if (data.batchError) {
      badge(captureState, 'STALE', 'ready');
      setProgressBar(s1Fill, s1Pct, s1Meta, 0, data.batchError);
    } else if (ready) {
      badge(captureState, errors ? 'ERROR' : 'DONE', errors ? 'ready' : 'done');
      setProgressBar(s1Fill, s1Pct, s1Meta, 100, label + (errors ? ' · ' + errors + ' 项失败，请查看日志' : ' · 截图与裁剪已完成'));
    } else {
      badge(captureState, 'READY');
      setProgressBar(s1Fill, s1Pct, s1Meta, 0, group + ' · 截图后自动裁剪并分级');
    }

    const open = Boolean(ready);
    const confirmed = open && !remaining.length && !dirty && (reviewConfirmed || data.finalizedCompleted);
    reviewStep.classList.toggle('is-locked', !open);
    reviewControls.forEach(control => { control.inert = !open || busy; });
    $<HTMLElement>('ip-s3-lock')!.hidden = open;
    if (saveOvrBtn) {
      saveOvrBtn.disabled = busy || !open || (!!remaining.length && !dirty) || confirmed;
      saveOvrBtn.toggleAttribute('data-next', !confirmed && !remaining.length);
      if (confirmed) actionLabel(saveOvrBtn, 'SAVED', '本批校准已确认');
      else if (remaining.length) actionLabel(saveOvrBtn, 'SAVE DRAFT', '保存当前进度，稍后继续校准');
      else actionLabel(saveOvrBtn, 'SAVE & CONTINUE', '保存并确认本批校准');
    }
    const reviewHint = errors ? `${errors} 项处理失败，请查看第 1 步日志并重试`
      : remaining.length ? `还有 ${remaining.length} 项 LOW 需要确认头像框`
      : confirmed ? '已确认，可以生成正式图标' : '核对裁剪效果后，保存并进入下一步';
    badge(reviewState, !open ? 'LOCKED' : confirmed ? 'DONE' : 'REVIEW', !open ? 'locked' : confirmed ? 'done' : 'ready');
    setProgressBar(s3Fill, s3Pct, s3Meta,
      !open ? 0 : confirmed ? 100 : Math.round(95 * (items.length - remaining.length) / items.length),
      open ? label + ' · ' + reviewHint : '等待截图与裁剪完成');

    outputStep.classList.toggle('is-locked', !confirmed);
    $<HTMLElement>('ip-s4-lock')!.hidden = confirmed;
    if (s4FinalizeBtn) s4FinalizeBtn.disabled = !confirmed || busy || data.finalizedCompleted;
    if (cleanupBtn) cleanupBtn.disabled = busy || !!dirty || !data.capturesReady;
    const publishing = running && job.task === 'finalize';
    const done = confirmed && data.finalizedCompleted;
    badge(outputState, publishing ? 'RUNNING' : done ? 'DONE' : confirmed ? 'READY' : 'LOCKED');
    setProgressBar(s4Fill, s4Pct, s4Meta, publishing ? progress.percent : done ? 100 : 0,
      publishing ? `正在生成图标 ${progress.completed} / ${progress.total}`
      : done ? label + ' · 正式图标已更新'
      : !confirmed ? '等待第 2 步保存并确认'
      : failed && job.task === 'finalize' ? '生成失败，请查看下方日志' : label + ' · 只更新本批模型的正式图标');
  }

  function applyStatus(data: StatusResponse) {
    const { job } = data;
    const running = job.status === 'running';
    const finishedNow = !running && (lastJobStatus === 'running' || (job.id !== lastJobId && job.id > 0));
    if (!initialized) {
      initialized = true;
      const previous = job.batch ?? data.queues;
      if (previous?.scope) {
        picker.restore(previous.scope);
        if (previous.thresholds) {
          highThreshEl!.value = String(previous.thresholds.high);
          medThreshEl!.value = String(previous.thresholds.medium);
        }
      }
    }
    lastStatus = data;
    if (apiBadge) {
      apiBadge.textContent = 'API.ONLINE';
      apiBadge.classList.add('is-online');
    }
    if (assetsBadge) {
      assetsBadge.textContent = data.assetsExists ? 'ASSETS.READY' : 'ASSETS.MISSING';
      assetsBadge.classList.toggle('is-online', data.assetsExists);
    }
    if (rawCountEl) rawCountEl.textContent = String(data.rawCount);
    if (pubCountEl) pubCountEl.textContent = String(data.publishedCount);
    if (ovrHeaderEl) ovrHeaderEl.textContent = String(data.overridesCount);

    const incomplete = job.task !== 'finalize' && (running || job.status === 'error' || job.status === 'killed');
    const batch = !incomplete && batchMatches(data) ? data.queues : null;
    const batchKey = batch?.fingerprint ?? 'empty';
    const changed = batchKey !== lastBatchKey;
    if (changed || (finishedNow && job.task === 'generate')) reviewConfirmed = false;
    lastBatchKey = batchKey;
    serverOverrides = data.overrides || {};
    const overridesSig = JSON.stringify(serverOverrides);
    const publishedSig = JSON.stringify(data.publishedItems);
    const overridesChanged = overridesSig !== lastOverridesSig;
    if (overridesChanged) reviewConfirmed = false;
    if (publishedSig !== lastPublishedSig) publishedItems = data.publishedItems.map(withCatalogInfo);
    if (publishedSig !== lastPublishedSig || (finishedNow && job.task === 'finalize' && job.status === 'done')) {
      void refreshPlan();
    }
    if (changed || finishedNow) {
      cacheBust = Date.now();
      rawImageCache.clear();
      queueThumbs.clear();
      items = batch?.items?.map(withCatalogInfo) || [];
      const groups = new Set(items.map(item => item.group));
      for (const option of s4Group.options) {
        option.hidden = !!option.value && !groups.has(option.value);
      }
      if (changed || !groups.has(s4Group.value)) s4Group.value = picker.scope().group;
      s4Group.disabled = !items.length;
      const keys = new Set(items.map(m => m.kind + ':' + m.index));
      captures = data.captures.filter(c => keys.has(c.kind + ':' + c.index)).map(withCatalogInfo);
      if (!items.some(m => m.baseKey === selectedKey)) {
        selectedKey = (unresolved()[0] ?? items[0])?.baseKey || '';
      }
      renderStep1Preview();
      if (sumTotalEl) sumTotalEl.textContent = String(items.length);
      if (sumHighEl) sumHighEl.textContent = String(batch?.summary?.high ?? 0);
      if (sumMedEl) sumMedEl.textContent = String(batch?.summary?.mediumSpotCheck ?? 0);
      if (sumLowEl) sumLowEl.textContent = String(batch?.summary?.lowManualQueue ?? 0);
    }
    if (changed || finishedNow || overridesChanged) {
      renderStep2Preview();
      renderQueue(true);
      if (selectedKey) selectItem(selectedKey);
      else syncActiveUI();
      renderStep3Diff();
    }
    if (sumOvrEl) sumOvrEl.textContent = String(items.filter(m => serverOverrides[m.baseKey]).length);
    if (changed || finishedNow || overridesChanged || publishedSig !== lastPublishedSig) renderStep4Preview();
    lastPublishedSig = publishedSig;
    lastOverridesSig = overridesSig;

    const log = job.task === 'finalize' ? s4LogEl : s1LogEl;
    const text = job.logs.join('\n');
    if (log && text && text !== log.textContent) {
      const bottom = log.scrollHeight - log.scrollTop - log.clientHeight <= 24;
      log.textContent = text;
      if (bottom) log.scrollTop = log.scrollHeight;
    }
    if (finishedNow) {
      if (job.status === 'done') {
        const errors = items.filter(item => item.error).length;
        if (errors) showToast(`${errors} 项处理失败，请查看运行日志`, true);
        else showToast(job.task === 'finalize' ? '正式图标已生成' : '截图与裁剪已完成');
      } else if (job.status === 'error') {
        if (job.task !== 'finalize') showPanel('ip-job-log');
        showToast('处理失败，请查看日志', true);
      }
    }
    lastJobStatus = job.status;
    lastJobId = job.id;
    updateStepProgressAndLocks(data);
  }

  let statusRequest = 0;
  async function refreshStatus() {
    if (destroyed) return;
    const requestId = ++statusRequest;
    try {
      const res = await fetch('/__api/icon-pipeline/status', { cache: 'no-store', signal: requests.signal });
      if (!res.ok) throw new Error('offline');
      const data = (await res.json()) as StatusResponse;
      if (!destroyed && requestId === statusRequest) applyStatus(data);
    } catch {
      if (destroyed || requestId !== statusRequest) return;
      if (apiBadge) {
        apiBadge.textContent = 'API.OFFLINE';
        apiBadge.classList.remove('is-online');
      }
      if (capRunBtn) capRunBtn.disabled = true;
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

  const requests = new AbortController();
  if (posterBg) {
    const syncPoster = () => { posterBg.hidden = !posterBg.complete || !posterBg.naturalWidth; };
    posterBg.addEventListener('load', syncPoster, { signal: requests.signal });
    posterBg.addEventListener('error', syncPoster, { signal: requests.signal });
  }
  async function post(action: string, payload: object) {
    const res = await fetch('/__api/icon-pipeline/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: requests.signal,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '操作失败，请重试。');
    return data;
  }

  async function refreshPlan() {
    const id = ++planRequest;
    planState = 'loading';
    if (capRunBtn) capRunBtn.disabled = true;
    picker.reset('正在核对本地模型…');
    try {
      // Check the whole library once. Searching and selecting need no further requests.
      const data: CapturePlan = await post('plan', { mode: 'changed', group: '' });
      if (id !== planRequest || destroyed) return;
      picker.load(data, publishedItems);
      planState = 'ready';
    } catch (error) {
      if (id !== planRequest || destroyed) return;
      planState = 'error';
      picker.reset(error instanceof Error ? error.message : '无法确认处理范围。');
    }
    if (lastStatus) updateStepProgressAndLocks(lastStatus);
  }

  function changeScope() {
    reviewConfirmed = false;
    searchTerm = s4Search = '';
    if (searchInput) searchInput.value = '';
    if (s4SearchEl) s4SearchEl.value = '';
    s1Filter = s2Filter = 'all';
    for (const bar of [s1PreviewFilterBar, s2PreviewFilterBar]) {
      bar?.querySelectorAll('button').forEach(b => b.classList.toggle('active', (b.dataset.s1f ?? b.dataset.s2f) === 'all'));
    }
    setQueueFilter('all');
    if (lastStatus) applyStatus(lastStatus);
  }
  for (const field of [highThreshEl, medThreshEl]) {
    field?.addEventListener('input', () => {
      reviewConfirmed = false;
      if (lastStatus) applyStatus(lastStatus);
    });
  }

  const previewButtons = [$<HTMLButtonElement>('ip-view-crops')!, $<HTMLButtonElement>('ip-view-captures')!];
  function showCaptures(raw: boolean) {
    $<HTMLElement>('ip-preview-crops')!.hidden = raw;
    $<HTMLElement>('ip-preview-captures')!.hidden = !raw;
    previewButtons.forEach((button, i) => {
      button.classList.toggle('active', raw === (i === 1));
      button.setAttribute('aria-pressed', String(raw === (i === 1)));
    });
  }
  previewButtons.forEach((button, i) => button.addEventListener('click', () => showCaptures(i === 1)));

  async function submit(action: () => Promise<void>) {
    if (pendingRequest || destroyed) return;
    pendingRequest = true;
    if (lastStatus) updateStepProgressAndLocks(lastStatus);
    try {
      await action();
    } catch (error) {
      if (!destroyed) showToast(error instanceof Error ? error.message : '操作失败', true);
    } finally {
      pendingRequest = false;
      await refreshStatus();
    }
  }

  capRunBtn?.addEventListener('click', () => submit(async () => {
    const expectedIds = picker.selectedIds;
    if (planState !== 'ready' || !expectedIds.length) return refreshPlan();
    const scope = picker.scope();
    const result = await post('capture', {
      ...scope, expectedIds, resume: scope.mode !== 'custom' && capResumeEl?.checked,
      highThreshold: Number(highThreshEl?.value), mediumThreshold: Number(medThreshEl?.value),
    }).catch(async error => {
      if (!destroyed) await refreshPlan();
      throw error;
    });
    if (result.skipped) return refreshPlan();
    reviewConfirmed = false;
    showCaptures(false);
    showToast('已开始截图，完成后自动裁剪。');
  }));

  capKillBtn?.addEventListener('click', () => submit(async () => {
    await post('kill', {});
    showToast('已停止处理');
  }));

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

  s4Group.addEventListener('change', renderStep4Preview);
  s4SearchEl?.addEventListener('input', () => {
    s4Search = s4SearchEl.value;
    renderStep4Preview();
  });

  // Save a partial draft if needed. Only a fully reviewed batch can advance.
  saveOvrBtn?.addEventListener('click', () => submit(async () => {
    const fingerprint = lastStatus?.queues?.fingerprint;
    if (!fingerprint) return;
    if (dirtyKeysList().length) {
      const data = await post('overrides', {
        fingerprint, overrides: draftOverrides, reset: [...resetKeys],
      });
      if (destroyed || fingerprint !== lastStatus?.queues?.fingerprint) return;
      resetKeys.clear();
      draftOverrides = {};
      serverOverrides = data.overrides;
      lastOverridesSig = JSON.stringify(serverOverrides);
      if (lastStatus) {
        lastStatus.overrides = serverOverrides;
        lastStatus.finalizedCompleted = false;
      }
      renderStep2Preview();
      renderQueue();
      syncActiveUI();
      renderStep3Diff();
      renderStep4Preview();
    }
    if (unresolved().length) {
      showToast('已保存进度，完成剩余校准后可继续。');
      return;
    }
    reviewConfirmed = true;
    if (lastStatus) updateStepProgressAndLocks(lastStatus);
    showToast('校准已确认，请核对本批图标。');
    outputStep.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  s4FinalizeBtn?.addEventListener('click', () => submit(async () => {
    await post('generate', { stage: 'finalize', fingerprint: lastStatus?.queues?.fingerprint });
    showToast('正在生成本批正式图标…');
  }));

  cleanupBtn?.addEventListener('click', () => {
    if (!window.confirm('清理所有分组的原始截图和裁剪预览？已保存的校准和正式图标会保留。')) return;
    void submit(async () => {
      await post('cleanup', {});
      reviewConfirmed = false;
      showToast('已清理截图和裁剪缓存');
    });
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
    showToast('已记录本次调整，完成后请保存并确认');

    if (approveAnimTimer !== null) window.clearTimeout(approveAnimTimer);
    approveBtn.classList.remove('is-approved-flash');
    void approveBtn.offsetWidth;
    approveBtn.classList.add('is-approved-flash');
    if (avLg) {
      avLg.classList.remove('is-flash');
      void avLg.offsetWidth;
      avLg.classList.add('is-flash');
    }
    approveAnimTimer = window.setTimeout(() => {
      approveBtn.classList.remove('is-approved-flash');
      avLg?.classList.remove('is-flash');
      approveAnimTimer = null;
    }, 900);
  });

  resetItemBtn?.addEventListener('click', () => {
    if (!selectedKey) return;
    delete draftOverrides[selectedKey];
    if (serverOverrides[selectedKey]) resetKeys.add(selectedKey);
    reviewConfirmed = false;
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
    requests.abort();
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
