import type { ModelGroup } from './model-showcase';
import { preloadModelAsset } from './model-preload';
import type { ModelResources } from '../utils/model-resources';

export type SpineRuntimeFamily = 'v3' | 'v4';
export type SpineStageSize = 'sm' | 'md' | 'lg';

export interface SpineRuntimeEntry {
  family: SpineRuntimeFamily;
  src: string;
}

/**
 * 按 Spine major.minor 注册官方 WebGL 运行时。
 * 后续扩展 3.6 / 3.7 / 4.0 / 4.2 等版本时，只需把对应版本的 spine-webgl.js 放入 public/vendor/spine/<minor>/ 即可。
 */
export const SPINE_RUNTIME_REGISTRY: Record<string, SpineRuntimeEntry> = {
  '3.6': { family: 'v3', src: '/vendor/spine/3.6/spine-webgl.js' },
  '3.7': { family: 'v3', src: '/vendor/spine/3.7/spine-webgl.js' },
  '3.8': { family: 'v3', src: '/vendor/spine/3.8/spine-webgl.js' },
  '4.0': { family: 'v4', src: '/vendor/spine/4.0/spine-webgl.min.js' },
  '4.1': { family: 'v4', src: '/vendor/spine/4.1/spine-webgl.min.js' },
  '4.2': { family: 'v4', src: '/vendor/spine/4.2/spine-webgl.min.js' },
};

export interface SpineBackgroundRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpineModelEntry extends ModelResources {
  id: string;
  name: string;
  group: ModelGroup;
  version: string;
  atlas: string;
  /** Optional page names from the atlas. The runtime remains authoritative. */
  atlasPages?: string[];
  skel?: string;
  json?: string;
  background?: string;
  backgroundRect?: SpineBackgroundRect;
  defaultAnimation?: string;
  defaultSkin?: string;
  pma?: boolean;
}

const QUAD_INDICES = [0, 1, 2, 2, 3, 0];

function buildWorldQuad(rect: SpineBackgroundRect): Float32Array {
  const { x, y, width: w, height: h } = rect;
  // Two-color-tint vertex layout: x, y, r, g, b, a, u, v, r2, g2, b2, a2
  return new Float32Array([
    x,     y,     1, 1, 1, 1, 0, 1, 0, 0, 0, 0,
    x + w, y,     1, 1, 1, 1, 1, 1, 0, 0, 0, 0,
    x + w, y + h, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0,
    x,     y + h, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0,
  ]);
}

function loadImageElement(src: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const cancel = () => {
      img.removeAttribute('src');
      reject(signal.reason);
    };
    signal.addEventListener('abort', cancel, { once: true });
    img.onload = () => {
      signal.removeEventListener('abort', cancel);
      resolve(img);
    };
    img.onerror = () => {
      signal.removeEventListener('abort', cancel);
      reject(new Error(`Failed to load image: ${src}`));
    };
    img.src = src;
  });
}

export interface SpineAnimationItem {
  index: number;
  name: string;
  duration: number;
}

export interface SpineModelInfo {
  index: number;
  id: string;
  name: string;
  group: ModelGroup;
  version: string;
  majorMinor: string;
  animations: SpineAnimationItem[];
  skins: string[];
  currentSkin: string;
  currentAnimation: string;
  hasBackground: boolean;
}

export interface SpineRenderSettings {
  speed: 0.5 | 1 | 1.5 | 2;
  loop: boolean;
  pma: boolean;
  defaultMix: 0 | 0.2 | 0.4;
  showBackground: boolean;
  resolutionScale: 1 | 1.5 | 2;
  antialias: boolean;
  stageSize: SpineStageSize;
}

export interface SpineRenderStats {
  canvasWidth: number;
  canvasHeight: number;
  version: string;
  speed: number;
  pma: boolean;
  loop: boolean;
  stageSize: SpineStageSize;
}

export interface SpinePlayerOptions {
  container: HTMLElement;
  preview?: boolean;
  models: SpineModelEntry[];
  assetBaseUrl?: string;
  initialShared?: Partial<Pick<SpineRenderSettings, 'resolutionScale' | 'antialias' | 'stageSize'>>;
  onModelChange?: (info: SpineModelInfo) => void;
  onAnimationPlay?: (name: string) => void;
  onSettingsChange?: (settings: SpineRenderSettings, stats: SpineRenderStats) => void;
  onLoadingChange?: (loading: boolean, label?: string) => void;
  onError?: (err: Error) => void;
}

export const DEFAULT_SPINE_SETTINGS: SpineRenderSettings = {
  speed: 1,
  loop: true,
  pma: true,
  defaultMix: 0.2,
  showBackground: true,
  resolutionScale: 1.5,
  antialias: true,
  stageSize: 'md',
};

const SPINE_STORAGE_KEY = 'l2d-spine-settings';

function loadSavedSpineSettings(
  shared?: Partial<Pick<SpineRenderSettings, 'resolutionScale' | 'antialias' | 'stageSize'>>
): SpineRenderSettings {
  let parsed: Partial<SpineRenderSettings> = {};
  try {
    const raw = localStorage.getItem(SPINE_STORAGE_KEY);
    if (raw) parsed = JSON.parse(raw) as Partial<SpineRenderSettings>;
  } catch {
    parsed = {};
  }
  return {
    speed:
      parsed.speed === 0.5 || parsed.speed === 1 || parsed.speed === 1.5 || parsed.speed === 2
        ? parsed.speed
        : DEFAULT_SPINE_SETTINGS.speed,
    loop: typeof parsed.loop === 'boolean' ? parsed.loop : DEFAULT_SPINE_SETTINGS.loop,
    pma: typeof parsed.pma === 'boolean' ? parsed.pma : DEFAULT_SPINE_SETTINGS.pma,
    defaultMix:
      parsed.defaultMix === 0 || parsed.defaultMix === 0.2 || parsed.defaultMix === 0.4
        ? parsed.defaultMix
        : DEFAULT_SPINE_SETTINGS.defaultMix,
    showBackground:
      typeof parsed.showBackground === 'boolean'
        ? parsed.showBackground
        : DEFAULT_SPINE_SETTINGS.showBackground,
    resolutionScale:
      shared?.resolutionScale === 1 || shared?.resolutionScale === 1.5 || shared?.resolutionScale === 2
        ? shared.resolutionScale
        : DEFAULT_SPINE_SETTINGS.resolutionScale,
    antialias: typeof shared?.antialias === 'boolean' ? shared.antialias : DEFAULT_SPINE_SETTINGS.antialias,
    stageSize:
      shared?.stageSize === 'sm' || shared?.stageSize === 'md' || shared?.stageSize === 'lg'
        ? shared.stageSize
        : DEFAULT_SPINE_SETTINGS.stageSize,
  };
}

function saveSpineSettings(settings: SpineRenderSettings): void {
  try {
    localStorage.setItem(
      SPINE_STORAGE_KEY,
      JSON.stringify({
        speed: settings.speed,
        loop: settings.loop,
        defaultMix: settings.defaultMix,
        showBackground: settings.showBackground,
      })
    );
  } catch {
    // 忽略受限存储环境异常
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface LoadedSpineRuntime {
  majorMinor: string;
  family: SpineRuntimeFamily;
  core: any;
  ns: any;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const runtimeCache = new Map<string, LoadedSpineRuntime>();
let runtimeLoadChain: Promise<unknown> = Promise.resolve();

export function getSpineMajorMinor(version: string): string {
  const m = String(version || '').match(/^(\d+\.\d+)/);
  return m ? m[1] : '3.8';
}

function loadScriptIsolated(src: string, majorMinor: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const win = window as unknown as Record<string, unknown>;
    const prev = win.spine;
    win.spine = undefined;

    const cleanupRestore = (loadedObj: unknown) => {
      win.spine = prev;
      return loadedObj;
    };

    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-spine-runtime="${majorMinor}"]`
    );
    if (existing) {
      win.spine = prev;
      reject(new Error(`Spine ${majorMinor} script element exists without cached runtime`));
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.spineRuntime = majorMinor;
    script.addEventListener(
      'load',
      () => {
        const captured = win.spine;
        cleanupRestore(captured);
        if (!captured) {
          reject(new Error(`Spine ${majorMinor} loaded cleanly but window.spine is empty`));
          return;
        }
        resolve(captured);
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        cleanupRestore(null);
        script.remove();
        reject(new Error(`Failed to load Spine runtime ${majorMinor} (${src})`));
      },
      { once: true }
    );
    document.head.appendChild(script);
  });
}

async function loadSpineRuntime(version: string): Promise<LoadedSpineRuntime> {
  const minor = getSpineMajorMinor(version);
  const cached = runtimeCache.get(minor);
  if (cached) return cached;

  const entry = SPINE_RUNTIME_REGISTRY[minor];
  if (!entry) {
    throw new Error(`Unsupported Spine runtime version: ${version}`);
  }

  const job = runtimeLoadChain.then(async () => {
    const again = runtimeCache.get(minor);
    if (again) return again;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = (await loadScriptIsolated(entry.src, minor)) as any;
    const ns = entry.family === 'v3' ? raw.webgl || raw : raw;
    const loaded: LoadedSpineRuntime = {
      majorMinor: minor,
      family: entry.family,
      core: raw,
      ns,
    };
    runtimeCache.set(minor, loaded);
    return loaded;
  });

  runtimeLoadChain = job.catch(() => undefined);
  return job;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function waitV3AssetManager(am: any): Promise<void> {
  for (let i = 0; i < 600; i++) {
    const done =
      typeof am.isLoadingComplete === 'function'
        ? am.isLoadingComplete()
        : typeof am.isLoading === 'function'
          ? !am.isLoading()
          : true;
    if (done) {
      if (typeof am.hasErrors === 'function' && am.hasErrors()) {
        const errs = typeof am.getErrors === 'function' ? am.getErrors() : {};
        throw new Error(`Spine asset load error: ${JSON.stringify(errs)}`);
      }
      return;
    }
    await new Promise((r) => window.setTimeout(r, 25));
  }
  throw new Error('Spine asset loading timeout');
}

export class SpinePlayer {
  private container: HTMLElement;
  private readonly preview: boolean;
  private models: SpineModelEntry[];
  private assetBaseUrl: string;
  private settings: SpineRenderSettings;

  private onModelChange?: (info: SpineModelInfo) => void;
  private onAnimationPlay?: (name: string) => void;
  private onSettingsChange?: (settings: SpineRenderSettings, stats: SpineRenderStats) => void;
  private onLoadingChange?: (loading: boolean, label?: string) => void;
  private onError?: (err: Error) => void;

  private canvas: HTMLCanvasElement | null = null;

  /* eslint-disable @typescript-eslint/no-explicit-any */
  private runtime: LoadedSpineRuntime | null = null;
  private glCtx: any = null;
  private shader: any = null;
  private batcher: any = null;
  private skeletonRenderer: any = null;
  private assetManager: any = null;
  private bgTexture: any = null;
  private bgQuad: Float32Array | null = null;
  private mvp: any = null;
  private skeleton: any = null;
  private animState: any = null;
  private animStateData: any = null;
  /* eslint-enable @typescript-eslint/no-explicit-any */

  private bounds = { x: -300, y: 0, width: 600, height: 800 };
  private currentIndex = 0;
  private currentInfo: SpineModelInfo | null = null;

  private active = true;
  private destroyed = false;
  private pending?: { index: number; controller: AbortController; result: Promise<SpineModelInfo | null> };
  private rafId = 0;
  private lastTime = 0;

  private userScale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private dragging = false;
  private moved = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private originOffsetX = 0;
  private originOffsetY = 0;

  private resizeObserver: ResizeObserver | null = null;
  private windowBound = false;

  constructor(options: SpinePlayerOptions) {
    this.container = options.container;
    this.preview = !!options.preview;
    this.models = options.models;
    this.assetBaseUrl = (options.assetBaseUrl || '').replace(/\/$/, '');
    this.settings = this.preview
      ? { ...DEFAULT_SPINE_SETTINGS, resolutionScale: 1, antialias: false }
      : loadSavedSpineSettings(options.initialShared);
    this.onModelChange = options.onModelChange;
    this.onAnimationPlay = options.onAnimationPlay;
    this.onSettingsChange = options.onSettingsChange;
    this.onLoadingChange = options.onLoadingChange;
    this.onError = options.onError;
  }

  private resolveUrl(path: string): string {
    if (!path) return path;
    if (/^https?:\/\//i.test(path)) return path;
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return this.assetBaseUrl ? `${this.assetBaseUrl}${normalized}` : normalized;
  }

  private resolveResolution(): number {
    if (this.settings.resolutionScale === 2) {
      return Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
    }
    return this.settings.resolutionScale;
  }

  private setupDomAndContext(rt: LoadedSpineRuntime, forceRecreateCanvas = false): void {
    if (!this.canvas || forceRecreateCanvas || (this.runtime && this.runtime !== rt)) {
      this.stopLoop();
      this.disposeGlResources();
      this.container.textContent = '';

      const canvas = document.createElement('canvas');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      this.canvas = canvas;

      this.container.appendChild(canvas);
      if (!this.preview) this.bindCanvasEvents(canvas);
      this.syncCanvasSize();
    }

    // 若切换了运行时代际/版本实例（3.8 <-> 4.1）或重新创建 canvas，需用新 runtime 重建 WebGL 辅助对象
    if (this.runtime !== rt || !this.glCtx || !this.shader) {
      this.disposeGlResources(false);
      this.runtime = rt;
      const canvas = this.canvas!;
      this.glCtx = new rt.ns.ManagedWebGLRenderingContext(canvas, {
        alpha: true,
        antialias: this.settings.antialias,
        premultipliedAlpha: true,
      });
      this.shader = rt.ns.Shader.newTwoColoredTextured(this.glCtx);
      this.batcher = new rt.ns.PolygonBatcher(this.glCtx, true);
      this.skeletonRenderer = new rt.ns.SkeletonRenderer(this.glCtx, true);
      this.mvp = new rt.ns.Matrix4();
    }
  }

  private disposeBackgroundTexture(): void {
    try {
      this.bgTexture?.dispose?.();
    } catch {
      // 忽略背景纹理释放异常
    }
    this.bgTexture = null;
    this.bgQuad = null;
  }

  private disposeGlResources(clearModel = true): void {
    this.disposeBackgroundTexture();
    try {
      this.assetManager?.dispose?.();
    } catch {
      // 忽略清理异常
    }
    this.assetManager = null;
    if (clearModel) {
      this.currentInfo = null;
      this.skeleton = null;
      this.animState = null;
      this.animStateData = null;
    }
    try {
      this.batcher?.dispose?.();
      this.shader?.dispose?.();
    } catch {
      // 忽略 WebGL 资源释放异常
    }
    if (clearModel && this.glCtx) {
      // This canvas is being retired. Release its context without waiting for GC.
      this.glCtx.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.batcher = null;
    this.shader = null;
    this.skeletonRenderer = null;
    this.glCtx = null;
    this.mvp = null;
  }

  private syncCanvasSize(): void {
    if (!this.canvas) return;
    const cssW = this.container.clientWidth || 340;
    const cssH = this.container.clientHeight || 390;
    const res = this.resolveResolution();
    const targetW = Math.max(1, Math.round(cssW * res));
    const targetH = Math.max(1, Math.round(cssH * res));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.emitStats();
  }

  private ensureObservers(): void {
    if (!this.resizeObserver) {
      this.resizeObserver = new ResizeObserver(() => this.syncCanvasSize());
      this.resizeObserver.observe(this.container);
    }
    if (!this.preview && !this.windowBound) {
      window.addEventListener('pointermove', this.handleWindowPointerMove, { passive: true });
      window.addEventListener('pointerup', this.handleWindowPointerUp);
      this.windowBound = true;
    }
  }

  get isLoading() {
    return !!this.pending;
  }

  suspend() {
    this.setActive(false);
    this.pending?.controller.abort();
    this.pending = undefined;
  }

  loadModel(index: number, preserveTransform = false): Promise<SpineModelInfo | null> {
    if (!this.models.length || this.destroyed) return Promise.resolve(null);
    const safeIndex = ((index % this.models.length) + this.models.length) % this.models.length;
    if (this.pending?.index === safeIndex && !preserveTransform) return this.pending.result;
    this.pending?.controller.abort();
    const controller = new AbortController();
    const result = this.load(safeIndex, preserveTransform, controller.signal).finally(() => {
      // Stop outstanding siblings if a request failed before Promise.all settled.
      controller.abort();
      if (this.pending?.controller === controller) {
        this.pending = undefined;
        this.onLoadingChange?.(false);
      }
    });
    this.pending = { index: safeIndex, controller, result };
    return result;
  }

  private async loadAtlas(entry: SpineModelEntry, signal: AbortSignal) {
    const url = this.resolveUrl(entry.atlas);
    const base = new URL(url, location.href);
    preloadModelAsset(base.href, 'fetch');
    for (const page of entry.atlasPages ?? []) {
      preloadModelAsset(new URL(page, base).href, 'image');
    }
    const rt = await loadSpineRuntime(entry.version);
    signal.throwIfAborted();
    this.setupDomAndContext(rt);
    const offset = url.lastIndexOf('/') + 1;
    const file = url.slice(offset);
    const am = new rt.ns.AssetManager(this.glCtx, url.slice(0, offset));
    try {
      am.loadTextureAtlas(file);
      if (typeof am.loadAll === 'function') await am.loadAll();
      else await waitV3AssetManager(am);
      signal.throwIfAborted();
      const atlas = am.get(file) || am.get(url);
      if (!atlas) throw new Error(`Spine atlas missing after load: ${url}`);
      return { rt, am, atlas };
    } catch (error) {
      am.dispose?.();
      throw error;
    }
  }

  private async load(safeIndex: number, preserveTransform: boolean, signal: AbortSignal) {
    const entry = this.models[safeIndex];
    this.onLoadingChange?.(true, entry.name);
    this.ensureObservers();

    // The version-specific global is serialized, but the skeleton and optional
    // background can arrive while the runtime resolves the atlas textures.
    const atlasTask = this.loadAtlas(entry, signal);
    let committed = false;
    try {
      const source = entry.skel || entry.json;
      if (!source) throw new Error(`Spine model ${entry.name} has neither skel nor json`);
      const url = this.resolveUrl(source);
      const [{ rt, am, atlas }, data, bgImgEl] = await Promise.all([
        atlasTask,
        fetch(url, { signal }).then(response => {
          if (!response.ok) throw new Error(`HTTP ${response.status} (${url})`);
          return response.arrayBuffer();
        }),
        !this.preview && entry.background ? loadImageElement(this.resolveUrl(entry.background), signal) : null,
      ]);
      signal.throwIfAborted();
      const attachmentLoader = new rt.core.AtlasAttachmentLoader(atlas);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let skeletonData: any;
      if (entry.skel) {
        const binary = new rt.core.SkeletonBinary(attachmentLoader);
        skeletonData = binary.readSkeletonData(new Uint8Array(data));
      } else {
        const parsed = JSON.parse(new TextDecoder().decode(data));
        if (parsed?.skeleton?.spine === '3.8.75') parsed.skeleton.spine = '3.8.76';
        const json = new rt.core.SkeletonJson(attachmentLoader);
        skeletonData = json.readSkeletonData(parsed);
      }

      const skeleton = new rt.core.Skeleton(skeletonData);
      const skinNames: string[] = (skeletonData.skins || [])
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((s: any) => String(s?.name || ''))
        .filter(Boolean);
      const initialSkin =
        (entry.defaultSkin && skinNames.includes(entry.defaultSkin) && entry.defaultSkin) ||
        (skinNames.includes('default') && 'default') ||
        skinNames[0] ||
        '';
      if (initialSkin) {
        skeleton.setSkinByName(initialSkin);
        skeleton.setSlotsToSetupPose();
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rawAnims = (skeletonData.animations || []) as Array<{ name: string; duration?: number }>;
      const animations: SpineAnimationItem[] = rawAnims.map((a, i) => ({
        index: i,
        name: String(a.name),
        duration: Number(a.duration || 0),
      }));

      const animNames = animations.map((a) => a.name);
      const initialAnim =
        (entry.defaultAnimation && animNames.includes(entry.defaultAnimation) && entry.defaultAnimation) ||
        animNames.find((n) => n.toLowerCase() === 'idle') ||
        animNames[0] ||
        '';

      const stateData = new rt.core.AnimationStateData(skeletonData);
      stateData.defaultMix = this.settings.defaultMix;
      const state = new rt.core.AnimationState(stateData);
      if (initialAnim) {
        state.setAnimation(0, initialAnim, this.settings.loop);
      }
      state.apply(skeleton);
      if (typeof skeleton.updateWorldTransform === 'function') {
        if (rt.family === 'v4' && rt.core.Physics?.update !== undefined) {
          skeleton.updateWorldTransform(rt.core.Physics.update);
        } else {
          skeleton.updateWorldTransform();
        }
      }

      const offset = new rt.core.Vector2();
      const size = new rt.core.Vector2();
      skeleton.getBounds(offset, size, []);
      const validBounds =
        Number.isFinite(size.x) &&
        Number.isFinite(size.y) &&
        size.x > 1 &&
        size.y > 1;

      if (validBounds) {
        this.bounds = { x: offset.x, y: offset.y, width: size.x, height: size.y };
      } else {
        const fw = Number(skeletonData.width) > 1 ? Number(skeletonData.width) : 800;
        const fh = Number(skeletonData.height) > 1 ? Number(skeletonData.height) : 800;
        this.bounds = { x: -fw / 2, y: -fh / 2, width: fw, height: fh };
      }

      this.disposeBackgroundTexture();
      this.assetManager?.dispose?.();
      this.assetManager = am;
      committed = true;
      this.settings.pma = entry.pma ?? true;
      this.skeleton = skeleton;
      this.animState = state;
      this.animStateData = stateData;
      this.currentIndex = safeIndex;
      if (bgImgEl && this.glCtx) {
        this.bgTexture = new rt.ns.GLTexture(this.glCtx, bgImgEl, false);
        const bgRect: SpineBackgroundRect = entry.backgroundRect ?? {
          x: this.bounds.x,
          y: this.bounds.y,
          width: this.bounds.width,
          height: this.bounds.height,
        };
        this.bgQuad = buildWorldQuad(bgRect);
      }
      if (!preserveTransform) {
        this.userScale = 1;
        this.offsetX = 0;
        this.offsetY = 0;
      }

      this.currentInfo = {
        index: safeIndex,
        id: entry.id,
        name: entry.name,
        group: entry.group,
        version: entry.version,
        majorMinor: rt.majorMinor,
        animations,
        skins: skinNames,
        currentSkin: initialSkin,
        currentAnimation: initialAnim,
        hasBackground: Boolean(entry.background),
      };

      this.syncCanvasSize();
      this.onModelChange?.(this.currentInfo);
      this.emitStats();
      if (this.active) this.startLoop();

      return this.currentInfo;
    } catch (err) {
      if (!signal.aborted) {
        const error = err instanceof Error ? err : new Error(String(err));
        this.onError?.(error);
      }
      return null;
    } finally {
      // A failed companion request may finish before the runtime's own
      // texture loader. Dispose its manager even when that happens later.
      if (!committed) void atlasTask.then(({ am }) => am.dispose?.(), () => {});
    }
  }

  getModels(): SpineModelEntry[] {
    return this.models;
  }

  getModelInfo(): SpineModelInfo | null {
    return this.currentInfo;
  }

  getRenderSettings(): SpineRenderSettings {
    return { ...this.settings };
  }

  getRenderStats(): SpineRenderStats {
    return {
      canvasWidth: this.canvas?.width || 0,
      canvasHeight: this.canvas?.height || 0,
      version: this.currentInfo?.version || '--',
      speed: this.settings.speed,
      pma: this.settings.pma,
      loop: this.settings.loop,
      stageSize: this.settings.stageSize,
    };
  }

  private emitStats(): void {
    this.onSettingsChange?.(this.getRenderSettings(), this.getRenderStats());
  }

  async updateRenderSettings(patch: Partial<SpineRenderSettings>): Promise<SpineRenderStats> {
    const prev = this.settings;
    const next: SpineRenderSettings = {
      speed: patch.speed ?? prev.speed,
      loop: patch.loop ?? prev.loop,
      pma: patch.pma ?? prev.pma,
      defaultMix: patch.defaultMix ?? prev.defaultMix,
      showBackground: patch.showBackground ?? prev.showBackground,
      resolutionScale: patch.resolutionScale ?? prev.resolutionScale,
      antialias: patch.antialias ?? prev.antialias,
      stageSize: patch.stageSize ?? prev.stageSize,
    };
    this.settings = next;
    if (!this.preview) saveSpineSettings(next);

    if (this.animStateData) {
      this.animStateData.defaultMix = next.defaultMix;
    }
    if (next.loop !== prev.loop && this.animState && this.currentInfo?.currentAnimation) {
      const track = this.animState.getCurrent?.(0);
      if (track) track.loop = next.loop;
    }
    if (next.stageSize !== prev.stageSize) {
      this.emitStats();
      requestAnimationFrame(() => this.syncCanvasSize());
    }

    if (next.antialias !== prev.antialias && this.runtime && this.currentInfo) {
      this.setupDomAndContext(this.runtime, true);
      await this.loadModel(this.currentIndex, true);
    } else if (next.resolutionScale !== prev.resolutionScale) {
      this.syncCanvasSize();
    }

    this.emitStats();
    return this.getRenderStats();
  }

  async resetRenderSettings(): Promise<SpineRenderStats> {
    const entry = this.models[this.currentIndex];
    return this.updateRenderSettings({
      ...DEFAULT_SPINE_SETTINGS,
      pma: typeof entry?.pma === 'boolean' ? entry.pma : DEFAULT_SPINE_SETTINGS.pma,
      stageSize: this.settings.stageSize,
    });
  }

  playAnimation(name: string): boolean {
    if (!this.animState || !this.currentInfo) return false;
    const exists = this.currentInfo.animations.some((a) => a.name === name);
    if (!exists) return false;
    this.animState.setAnimation(0, name, this.settings.loop);
    this.currentInfo.currentAnimation = name;
    this.onAnimationPlay?.(name);
    return true;
  }

  playRandomAnimation(): boolean {
    if (!this.currentInfo?.animations.length) return false;
    const anims = this.currentInfo.animations;
    const others = anims.filter((a) => a.name !== this.currentInfo?.currentAnimation);
    const pool = others.length ? others : anims;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return this.playAnimation(pick.name);
  }

  setSkin(skinName: string): boolean {
    if (!this.skeleton || !this.currentInfo) return false;
    if (!this.currentInfo.skins.includes(skinName)) return false;
    this.skeleton.setSkinByName(skinName);
    this.skeleton.setSlotsToSetupPose();
    this.currentInfo.currentSkin = skinName;
    return true;
  }

  nextSkin(): boolean {
    if (!this.currentInfo || this.currentInfo.skins.length <= 1) return false;
    const idx = this.currentInfo.skins.indexOf(this.currentInfo.currentSkin);
    const next = this.currentInfo.skins[(idx + 1) % this.currentInfo.skins.length];
    return this.setSkin(next);
  }

  resetTransform(): void {
    this.userScale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
  }

  setActive(visible: boolean): void {
    this.active = visible;
    if (visible && this.skeleton && this.animState) {
      this.startLoop();
    } else {
      this.stopLoop();
    }
  }

  private startLoop(): void {
    if (this.rafId || !this.active || this.destroyed) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (!this.active || this.destroyed) {
        this.rafId = 0;
        return;
      }
      if (!this.preview || now - this.lastTime >= 32) {
        const dt = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
        this.lastTime = now;
        this.renderFrame(dt);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private renderFrame(dt: number): void {
    if (!this.glCtx || !this.shader || !this.batcher || !this.skeletonRenderer || !this.skeleton || !this.animState || !this.canvas) {
      return;
    }

    const rt = this.runtime!;
    const canvas = this.canvas;
    const cssW = canvas.clientWidth || this.container.clientWidth || 340;
    const cssH = canvas.clientHeight || this.container.clientHeight || 390;

    this.animState.update(dt * this.settings.speed);
    this.animState.apply(this.skeleton);
    if (typeof this.skeleton.update === 'function') {
      this.skeleton.update(dt * this.settings.speed);
    }
    if (typeof this.skeleton.updateWorldTransform === 'function') {
      if (rt.family === 'v4' && rt.core.Physics?.update !== undefined) {
        this.skeleton.updateWorldTransform(rt.core.Physics.update);
      } else {
        this.skeleton.updateWorldTransform();
      }
    }

    const baseFit = Math.min(
      (cssW * 0.9) / Math.max(1, this.bounds.width),
      (cssH * 0.9) / Math.max(1, this.bounds.height)
    );
    const effScale = baseFit * this.userScale;
    const viewW = cssW / effScale;
    const viewH = cssH / effScale;
    const centerX = this.bounds.x + this.bounds.width / 2 - this.offsetX / effScale;
    const centerY = this.bounds.y + this.bounds.height / 2 + this.offsetY / effScale;

    this.mvp.ortho2d(centerX - viewW / 2, centerY - viewH / 2, viewW, viewH);

    const gl = this.glCtx.gl as WebGLRenderingContext;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    this.shader.bind();
    this.shader.setUniform4x4f(rt.ns.Shader.MVP_MATRIX, this.mvp.values);
    this.batcher.begin(this.shader);
    if (this.bgTexture && this.bgQuad && this.settings.showBackground) {
      // 背景图层随同一 MVP 世界空间矩阵缩放/平移
      if (rt.family === 'v3') {
        this.batcher.setBlendMode(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        this.batcher.setBlendMode(rt.core.BlendMode.Normal, false);
      }
      this.batcher.draw(this.bgTexture, this.bgQuad, QUAD_INDICES);
    }
    this.skeletonRenderer.premultipliedAlpha = this.settings.pma;
    this.skeletonRenderer.draw(this.batcher, this.skeleton);
    this.batcher.end();
    this.shader.unbind();
  }

  private handleWindowPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    if (Math.hypot(dx, dy) > 4) this.moved = true;
    this.offsetX = this.originOffsetX + dx;
    this.offsetY = this.originOffsetY + dy;
  };

  private handleWindowPointerUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.container.classList.remove('is-dragging');
    if (!this.moved && this.active) {
      this.playRandomAnimation();
    }
  };

  private bindCanvasEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !this.skeleton) return;
      this.dragging = true;
      this.moved = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.originOffsetX = this.offsetX;
      this.originOffsetY = this.offsetY;
      this.container.classList.add('is-dragging');
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.skeleton) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        this.userScale = Math.min(3.5, Math.max(0.3, this.userScale * factor));
      },
      { passive: false }
    );

    canvas.addEventListener('dblclick', () => {
      this.resetTransform();
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pending?.controller.abort();
    this.pending = undefined;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.windowBound) {
      window.removeEventListener('pointermove', this.handleWindowPointerMove);
      window.removeEventListener('pointerup', this.handleWindowPointerUp);
      this.windowBound = false;
    }
    this.disposeGlResources();
    this.container.textContent = '';
    this.canvas = null;
  }
}
