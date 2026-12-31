import { Application, Assets, extensions, Graphics, Rectangle, Text } from 'pixi.js';
import type { Live2DModel as Live2DModelType } from 'untitled-pixi-live2d-engine';
import { ensureCubism, modelSource } from './live2d-resources';
import { L2D_STORAGE_KEYS } from './model-route';
import { readStoredLive2DIndex, type ModelGroup } from './model-showcase';
import type { ModelResources } from '../utils/model-resources';

type EngineModule = typeof import('untitled-pixi-live2d-engine');

// Pixi caches by URL, including across the persistent widget and gallery.
// Count pending loads too. Destroying a shared texture breaks the other canvas.
const textureUsers = new Map<string, number>();
const releaseTextures = new WeakMap<Live2DModelType, () => void>();

// The engine releases its mesh and Pixi owns the shared costume textures.
// These extra GL objects belong to one model and disappear from the SDK's
// lookup tables on destroy, so release them before destroying the model.
type MaskVector<T> = { getSize(): number; at(index: number): T };

function releaseModelGL(model: Live2DModelType) {
  const internal = model.internalModel as unknown as {
    renderer?: {
      _clippingManager?: {
        gl?: WebGLRenderingContext;
        _maskRenderTextures?: MaskVector<WebGLFramebuffer>;
        _maskColorBuffers?: MaskVector<WebGLTexture>;
      };
    };
    coreModel?: {
      drawParamWebGL?: {
        gl?: WebGLRenderingContext;
        glno?: number;
        shaderProgram?: WebGLProgram;
        shaderProgramOff?: WebGLProgram;
        disposeShader?(): void;
      };
      getModelContext?(): { clipManager?: { curFrameNo?: number } };
    };
  };
  const masks = internal?.renderer?._clippingManager;
  if (masks?.gl && !masks.gl.isContextLost()) {
    const frames = masks._maskRenderTextures;
    const colors = masks._maskColorBuffers;
    if (frames) {
      for (let i = 0; i < frames.getSize(); i++) masks.gl.deleteFramebuffer(frames.at(i));
    }
    if (colors) {
      for (let i = 0; i < colors.getSize(); i++) masks.gl.deleteTexture(colors.at(i));
    }
  }

  // Cubism 2 keeps its mask in a global slot. The widget and gallery can
  // both be alive. Never use the SDK's global reset or touch another slot.
  const draw = internal?.coreModel?.drawParamWebGL;
  if (!draw?.gl) return;
  const gl = draw.gl;
  const slot = internal.coreModel?.getModelContext?.()?.clipManager?.curFrameNo ?? draw.glno;
  const sdk = (window as unknown as { Live2D?: {
    frameBuffers?: Record<number, {
      framebuffer?: WebGLFramebuffer;
      renderbuffer?: WebGLRenderbuffer;
      texture?: WebGLTexture;
      colorBuffer?: WebGLTexture;
    }>;
    glContext?: Record<number, WebGLRenderingContext>;
  } }).Live2D;
  if (typeof slot === 'number' && slot > 0 && sdk?.frameBuffers && (!sdk.glContext?.[slot] || sdk.glContext[slot] === gl)) {
    const mask = sdk.frameBuffers[slot];
    if (mask && !gl.isContextLost()) {
      if (mask.framebuffer) gl.deleteFramebuffer(mask.framebuffer);
      if (mask.renderbuffer) gl.deleteRenderbuffer(mask.renderbuffer);
      gl.deleteTexture(mask.texture ?? mask.colorBuffer ?? null);
    }
    delete sdk.frameBuffers[slot];
    if (sdk.glContext) delete sdk.glContext[slot];
  }
  if (gl.isContextLost()) return;
  // Cubism 3 snapshots the previously bound program and restores it after
  // drawing. Do not leave it pointing at a retired Cubism 2 shader.
  const current = gl.getParameter(gl.CURRENT_PROGRAM);
  if (current && (current === draw.shaderProgram || current === draw.shaderProgramOff)) {
    gl.useProgram(null);
  }
  // The minified Cubism 2 build gives its three private buffers unstable
  // names. Only inspect direct fields, never the array of Pixi textures.
  for (const resource of Object.values<unknown>(draw)) {
    // WebGL interface constructors are not always exposed by the host.
    const type = Object.prototype.toString.call(resource);
    if (type === '[object WebGLBuffer]') gl.deleteBuffer(resource as WebGLBuffer);
    if (type === '[object WebGLShader]') gl.deleteShader(resource as WebGLShader);
  }
  draw.disposeShader?.();
}

function retainTextures(source: Awaited<ReturnType<typeof modelSource>>) {
  const paths: string[] = source.FileReferences?.Textures ?? source.textures ?? [];
  const base = new URL(source.url, location.href);
  const keys = new Set(paths.map(path => {
    const url = new URL(path, base);
    return source.url.startsWith('/') && url.origin === location.origin
      ? url.pathname + url.search + url.hash
      : url.href;
  }));
  for (const key of keys) textureUsers.set(key, (textureUsers.get(key) ?? 0) + 1);
  return () => {
    for (const key of keys) {
      const users = textureUsers.get(key)! - 1;
      if (users > 0) {
        textureUsers.set(key, users);
        continue;
      }
      textureUsers.delete(key);
      if (Assets.cache.has(key)) {
        void Assets.unload(key).catch(error => console.warn('释放模型纹理失败', error));
      }
    }
  };
}

export interface RawModelEntry extends ModelResources {
  id: string;
  name: string;
  group?: ModelGroup;
  path: string | string[];
  rotation?: number;
}

export interface ModelListItem extends ModelResources {
  index: number;
  id: string;
  name: string;
  group: ModelGroup;
  costumes: string[];
  cubism: 'C2' | 'C3+';
  rotation: number;
}

export interface Live2DMotionItem {
  group: string;
  index: number;
  name: string;
}

export interface Live2DMotionGroup {
  group: string;
  count: number;
  items: Live2DMotionItem[];
}

export interface Live2DModelInfo {
  index: number;
  id: string;
  name: string;
  group: ModelGroup;
  costumeIndex: number;
  costumeCount: number;
  cubism: 'C2' | 'C3+';
  motionGroups: Live2DMotionGroup[];
  expressions: Array<{ index: number; name: string }>;
}

export type Live2DTextureLodPreset = 'quarter' | 'half' | 'full';
export type Live2DStageSize = 'sm' | 'md' | 'lg';

export interface Live2DRenderSettings {
  textureLod: Live2DTextureLodPreset;
  resolutionScale: 1 | 1.5 | 2;
  maxAnisotropy: 1 | 2 | 4;
  antialias: boolean;
  mouseFollow: boolean;
  showHitAreas: boolean;
  stageSize: Live2DStageSize;
}

export interface Live2DRenderStats {
  canvasWidth: number;
  canvasHeight: number;
  resolution: number;
  textureWidth: number;
  textureHeight: number;
  textureLod: Live2DTextureLodPreset;
  antialias: boolean;
  mouseFollow: boolean;
  showHitAreas: boolean;
  stageSize: Live2DStageSize;
}

export const DEFAULT_RENDER_SETTINGS: Live2DRenderSettings = {
  textureLod: 'half',
  resolutionScale: 1.5,
  maxAnisotropy: 2,
  antialias: true,
  mouseFollow: true,
  showHitAreas: false,
  stageSize: 'md',
};

export const RENDER_PRESETS: Record<
  'eco' | 'balanced' | 'high',
  Pick<Live2DRenderSettings, 'textureLod' | 'resolutionScale' | 'maxAnisotropy' | 'antialias'>
> = {
  eco: { textureLod: 'quarter', resolutionScale: 1, maxAnisotropy: 1, antialias: false },
  balanced: {
    textureLod: DEFAULT_RENDER_SETTINGS.textureLod,
    resolutionScale: DEFAULT_RENDER_SETTINGS.resolutionScale,
    maxAnisotropy: DEFAULT_RENDER_SETTINGS.maxAnisotropy,
    antialias: DEFAULT_RENDER_SETTINGS.antialias,
  },
  high: { textureLod: 'full', resolutionScale: 2, maxAnisotropy: 4, antialias: true },
};

const SETTINGS_STORAGE_KEY = 'l2d-render-settings';

function loadSavedRenderSettings(): Live2DRenderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RENDER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Live2DRenderSettings>;
    return {
      textureLod:
        parsed.textureLod === 'quarter' || parsed.textureLod === 'half' || parsed.textureLod === 'full'
          ? parsed.textureLod
          : DEFAULT_RENDER_SETTINGS.textureLod,
      resolutionScale:
        parsed.resolutionScale === 1 || parsed.resolutionScale === 1.5 || parsed.resolutionScale === 2
          ? parsed.resolutionScale
          : DEFAULT_RENDER_SETTINGS.resolutionScale,
      maxAnisotropy:
        parsed.maxAnisotropy === 1 || parsed.maxAnisotropy === 2 || parsed.maxAnisotropy === 4
          ? parsed.maxAnisotropy
          : DEFAULT_RENDER_SETTINGS.maxAnisotropy,
      antialias:
        typeof parsed.antialias === 'boolean' ? parsed.antialias : DEFAULT_RENDER_SETTINGS.antialias,
      mouseFollow:
        typeof parsed.mouseFollow === 'boolean' ? parsed.mouseFollow : DEFAULT_RENDER_SETTINGS.mouseFollow,
      showHitAreas:
        typeof parsed.showHitAreas === 'boolean' ? parsed.showHitAreas : DEFAULT_RENDER_SETTINGS.showHitAreas,
      stageSize:
        parsed.stageSize === 'sm' || parsed.stageSize === 'md' || parsed.stageSize === 'lg'
          ? parsed.stageSize
          : DEFAULT_RENDER_SETTINGS.stageSize,
    };
  } catch {
    return { ...DEFAULT_RENDER_SETTINGS };
  }
}

function saveRenderSettings(settings: Live2DRenderSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 忽略受限环境存储异常
  }
}

export interface Live2DPlayerOptions {
  container: HTMLElement;
  /** A passive preview never captures input or replaces the user's gallery choice. */
  preview?: { scale?: number; offsetY?: number };
  models?: RawModelEntry[];
  assetBaseUrl?: string;
  onModelChange?: (info: Live2DModelInfo) => void;
  onMotionPlay?: (group: string, index: number) => void;
  onSettingsChange?: (settings: Live2DRenderSettings, stats: Live2DRenderStats) => void;
  onLoadingChange?: (loading: boolean, label?: string) => void;
  onError?: (err: Error) => void;
}

let sdkRegistered = false;
let motionCreatePatched = false;
let globalGlIdPatched = false;
let runtimePromise: Promise<EngineModule> | null = null;
let engineMod: EngineModule | null = null;

/**
 * 修正解包 .motion3.json 中 Meta.TotalPointCount 等计数字段偏小导致 CubismMotion.parse 越界崩溃的问题
 */
function normalizeMotion3Buffer(data: ArrayBuffer): ArrayBuffer {
  if (!(data instanceof ArrayBuffer)) return data;
  try {
    const text = new TextDecoder().decode(data);
    const json = JSON.parse(text) as {
      Curves?: Array<{ Segments?: unknown }>;
      UserData?: unknown[];
      Meta?: {
        CurveCount?: number;
        TotalSegmentCount?: number;
        TotalPointCount?: number;
        UserDataCount?: number;
      };
    };
    if (!Array.isArray(json?.Curves) || !json.Meta || typeof json.Meta !== 'object') {
      return data;
    }

    const curveCount = json.Curves.length;
    let totalSegs = 0;
    let totalPts = 0;
    for (const curve of json.Curves) {
      const seg = curve?.Segments;
      if (!Array.isArray(seg) || seg.length < 2) continue;
      let pos = 0;
      while (pos < seg.length) {
        if (pos === 0) {
          totalPts += 1;
          pos += 2;
        }
        if (pos >= seg.length) break;
        const segType = seg[pos];
        if (segType === 1) {
          totalPts += 3;
          pos += 7;
        } else {
          totalPts += 1;
          pos += 3;
        }
        totalSegs += 1;
      }
    }

    const userDataCount = Array.isArray(json.UserData) ? json.UserData.length : 0;
    const meta = json.Meta;
    const needsPatch =
      (meta.CurveCount ?? 0) < curveCount ||
      (meta.TotalSegmentCount ?? 0) < totalSegs ||
      (meta.TotalPointCount ?? 0) < totalPts ||
      (meta.UserDataCount ?? 0) < userDataCount;

    if (!needsPatch) return data;

    meta.CurveCount = Math.max(meta.CurveCount ?? 0, curveCount);
    meta.TotalSegmentCount = Math.max(meta.TotalSegmentCount ?? 0, totalSegs);
    meta.TotalPointCount = Math.max(meta.TotalPointCount ?? 0, totalPts);
    meta.UserDataCount = Math.max(meta.UserDataCount ?? 0, userDataCount);

    const encoded = new TextEncoder().encode(JSON.stringify(json));
    return encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
  } catch {
    return data;
  }
}

async function ensureRuntimesLoaded(): Promise<EngineModule> {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      await ensureCubism();
      // 必须在 window.Live2D / Live2DCubismCore 就绪后再导入引擎（其顶层会立即校验运行库）
      const engine = await import('untitled-pixi-live2d-engine');
      engineMod = engine;
      if (!sdkRegistered) {
        extensions.add(engine.Live2DPlugin);
        engine.configureCubismSDK({ memorySizeMB: 32 });
        engine.config.sound = false;
        engine.config.logLevel = engine.config.LOG_LEVEL_WARNING;
        sdkRegistered = true;
      }
      if (!motionCreatePatched && engine.CubismMotionManager?.prototype) {
        const proto = engine.CubismMotionManager.prototype as unknown as {
          createMotion: (data: ArrayBuffer, group: string, definition: unknown) => unknown;
        };
        const origCreateMotion = proto.createMotion;
        proto.createMotion = function patchedCreateMotion(
          data: ArrayBuffer,
          group: string,
          definition: unknown
        ) {
          return origCreateMotion.call(this, normalizeMotion3Buffer(data), group, definition);
        };
        motionCreatePatched = true;
      }
      // 修复 Cubism 2 多个 Live2DModel 共用全局 Live2D.frameBuffers[glno=1] 导致跨画布遮罩绘制到主屏幕的异常
      const modelProto = engine.Live2DModel?.prototype as unknown as {
        generateUID?: () => number;
      };
      if (!globalGlIdPatched && modelProto) {
        const win = window as unknown as { __l2dGlobalGlId?: number };
        modelProto.generateUID = function generateUniqueGlId(): number {
          win.__l2dGlobalGlId = (win.__l2dGlobalGlId ?? 0) + 1;
          return win.__l2dGlobalGlId;
        };
        globalGlIdPatched = true;
      }
      await engine.cubismReady();
      return engine;
    })().catch((err) => {
      runtimePromise = null;
      throw err;
    });
  }
  return runtimePromise;
}

export class Live2DPlayer {
  private container: HTMLElement;
  private readonly preview: Live2DPlayerOptions['preview'];
  private rawModels?: RawModelEntry[];
  private assetBaseUrl: string;
  private onModelChange?: (info: Live2DModelInfo) => void;
  private onMotionPlay?: (group: string, index: number) => void;
  private onSettingsChange?: (settings: Live2DRenderSettings, stats: Live2DRenderStats) => void;
  private onLoadingChange?: (loading: boolean, label?: string) => void;
  private onError?: (err: Error) => void;

  private app: Application | null = null;
  private settings: Live2DRenderSettings;
  private windowBound = false;
  private models: ModelListItem[] = [];
  private currentModel: Live2DModelType | null = null;
  private currentIndex = 0;
  private currentCostumeIndex = 0;
  private currentInfo: Live2DModelInfo | null = null;
  private lastMotion: { group: string; index: number } | null = null;

  private userScale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private baseScale = 1;

  private loadSeq = 0;
  private pending?: { index: number; costume: number; result: Promise<Live2DModelInfo | null> };
  private active = true;
  private destroyed = false;

  private dragging = false;
  private moved = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private originOffsetX = 0;
  private originOffsetY = 0;
  private focusRaf = 0;
  private resizeObserver: ResizeObserver | null = null;
  private hitAreaGraphics: Graphics | null = null;
  private hitAreaLabels = new Map<string, Text>();
  private hoveredHitAreas: string[] = [];
  private readonly hitAreaBounds = new Rectangle();

  constructor(options: Live2DPlayerOptions) {
    this.container = options.container;
    this.preview = options.preview;
    this.settings = this.preview
      ? { ...DEFAULT_RENDER_SETTINGS, ...RENDER_PRESETS.eco, mouseFollow: false }
      : loadSavedRenderSettings();
    this.rawModels = options.models;
    this.assetBaseUrl = (options.assetBaseUrl || '').replace(/\/$/, '');
    this.onModelChange = options.onModelChange;
    this.onMotionPlay = options.onMotionPlay;
    this.onSettingsChange = options.onSettingsChange;
    this.onLoadingChange = options.onLoadingChange;
    this.onError = options.onError;
  }

  private resolveResolution(): number {
    if (this.settings.resolutionScale === 2) {
      return Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
    }
    return this.settings.resolutionScale;
  }

  private getTextureOptions() {
    if (this.settings.textureLod === 'quarter') {
      return { lod: 'single-auto' as const, lodMaxLevel: 2, lodTextureSizeThreshold: 2048 };
    }
    if (this.settings.textureLod === 'half') {
      return { lod: 'single-auto' as const, lodMaxLevel: 1, lodTextureSizeThreshold: 2048 };
    }
    return { lod: 'full' as const };
  }

  private applyTextureSettings(model: Live2DModelType | null): void {
    if (!model) return;
    const wantMipmaps = this.settings.textureLod === 'full';
    for (const tex of model.textures || []) {
      const src = tex?.source as
        | {
            autoGenerateMipmaps?: boolean;
            updateMipmaps?: () => void;
            update?: () => void;
            style?: {
              scaleMode: string;
              mipmapFilter: string;
              maxAnisotropy: number;
              update: () => void;
            };
          }
        | undefined;
      if (!src) continue;
      const mipChanged = src.autoGenerateMipmaps !== wantMipmaps;
      src.autoGenerateMipmaps = wantMipmaps;
      if (src.style) {
        src.style.scaleMode = 'linear';
        src.style.mipmapFilter = wantMipmaps ? 'linear' : 'nearest';
        src.style.maxAnisotropy = this.settings.maxAnisotropy;
        src.style.update();
      }
      if (mipChanged && wantMipmaps) {
        // 仅在开启 Mipmap 时生成多级纹理；禁止调用 src.update() 以免 Pixi 默认未翻转 Y 轴重传破坏模型 UV
        src.updateMipmaps?.();
      }
    }
  }

  private async createApplication(): Promise<Application | null> {
    const app = new Application();
    await app.init({
      // Cubism needs WebGL. Let the preview fall back to its poster if absent.
      preference: this.preview ? ['webgl'] : 'webgl',
      backgroundAlpha: 0,
      antialias: this.settings.antialias,
      autoDensity: true,
      resolution: this.resolveResolution(),
      resizeTo: this.container,
    });

    if (this.destroyed) {
      app.destroy(true);
      return null;
    }

    if (!this.active) app.ticker.stop();
    this.app = app;
    const canvas = app.canvas;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.container.textContent = '';
    this.container.appendChild(canvas);
    if (this.preview) {
      // Pixi binds its own wheel handler and sets touch-action: none by default.
      app.renderer.events.setTargetElement(null!);
      app.ticker.maxFPS = 30;
    } else {
      app.ticker.add(this.handleHitAreaTick);
      this.bindCanvasInteractions(canvas);
    }
    return app;
  }

  private syncSize(): void {
    if (!this.app || this.destroyed) return;
    this.app.resize();
    this.applyTransform();
    this.emitStats();
  }

  private emitStats(): void {
    this.onSettingsChange?.(this.getRenderSettings(), this.getRenderStats());
  }

  private disposeModel(model: Live2DModelType | null): void {
    if (!model) return;
    try {
      releaseModelGL(model);
    } catch (error) {
      console.warn('释放模型绘制资源失败', error);
    }
    try {
      model.parent?.removeChild(model);
      model.destroy({ children: true });
    } catch {
      // 忽略销毁异常
    } finally {
      releaseTextures.get(model)?.();
      releaseTextures.delete(model);
    }
  }

  private resolveUrl(path: string): string {
    if (!path) return path;
    if (/^https?:\/\//i.test(path)) return path;
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return this.assetBaseUrl ? `${this.assetBaseUrl}${normalized}` : normalized;
  }

  // A gallery may change selection during initialization. Passing null lets
  // the host choose the current model once the renderer is available.
  async init(initialIndex?: number | null): Promise<void> {
    await ensureRuntimesLoaded();
    if (this.destroyed) return;

    const app = await this.createApplication();
    if (!app || this.destroyed) return;

    if (!this.preview && !this.windowBound) {
      window.addEventListener('pointermove', this.handleWindowPointerMove, { passive: true });
      window.addEventListener('pointerup', this.handleWindowPointerUp);
      this.windowBound = true;
    }
    this.resizeObserver = new ResizeObserver(() => this.syncSize());
    this.resizeObserver.observe(this.container);

    let raw: RawModelEntry[];
    if (this.rawModels && this.rawModels.length > 0) {
      raw = this.rawModels;
    } else {
      const modelsUrl = this.resolveUrl('/assets/l2d/models.json');
      const resp = await fetch(modelsUrl);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} (${modelsUrl})`);
      }
      raw = (await resp.json()) as RawModelEntry[];
    }
    this.models = raw.map((entry, idx) => {
      const paths = Array.isArray(entry.path) ? entry.path : [entry.path];
      const costumes = paths.map((p) => this.resolveUrl(p));
      const isModern = paths[0]?.toLowerCase().includes('.model3.json');
      return {
        index: idx,
        id: entry.id ?? entry.name,
        name: entry.name,
        group: entry.group ?? 'Other',
        resolution: entry.resolution,
        sizeBytes: entry.sizeBytes,
        costumes,
        cubism: isModern ? 'C3+' : 'C2',
        rotation: typeof entry.rotation === 'number' ? entry.rotation : 0,
      };
    });

    if (!this.models.length) {
      throw new Error('No Live2D models configured in models.json');
    }

    if (initialIndex !== null) await this.loadModel(initialIndex ?? readStoredLive2DIndex(this.models), 0);
  }

  getModels(): ModelListItem[] {
    return this.models;
  }

  getModelInfo(): Live2DModelInfo | null {
    return this.currentInfo;
  }

  getLastMotion(): { group: string; index: number } | null {
    return this.lastMotion;
  }

  getRenderSettings(): Live2DRenderSettings {
    return { ...this.settings };
  }

  getRenderStats(): Live2DRenderStats {
    const tex = this.currentModel?.textures?.[0] as
      | { source?: { pixelWidth?: number; pixelHeight?: number } }
      | undefined;
    return {
      canvasWidth: this.app?.canvas.width || 0,
      canvasHeight: this.app?.canvas.height || 0,
      resolution: this.resolveResolution(),
      textureWidth: tex?.source?.pixelWidth || 0,
      textureHeight: tex?.source?.pixelHeight || 0,
      textureLod: this.settings.textureLod,
      antialias: this.settings.antialias,
      mouseFollow: this.settings.mouseFollow,
      showHitAreas: this.settings.showHitAreas,
      stageSize: this.settings.stageSize,
    };
  }

  private readonly handleHitAreaTick = (): void => {
    if (this.settings.showHitAreas && this.active && this.currentModel && this.hitAreaGraphics) {
      this.drawHitAreas();
    }
  };

  private clearHitAreaFrames(): void {
    this.hoveredHitAreas = [];
    this.hitAreaLabels.clear();
    const g = this.hitAreaGraphics;
    if (!g) return;
    this.hitAreaGraphics = null;
    try {
      g.parent?.removeChild(g);
      g.destroy({ children: true });
    } catch {
      // 忽略清理期间状态异常
    }
  }

  private drawHitAreas(): void {
    const g = this.hitAreaGraphics;
    const model = this.currentModel;
    if (!g || !model || !this.settings.showHitAreas || this.destroyed) return;

    const internal = model.internalModel as
      | {
          hitAreas?: Record<string, { id: string; index: number }>;
          getDrawableIndex?: (id: string) => number;
          getDrawableBounds?: (
            index: number,
            bounds?: Rectangle
          ) => { x: number; y: number; width: number; height: number };
          localTransform?: { a: number; d: number; tx: number; ty: number };
        }
      | undefined;

    const hitAreas = internal?.hitAreas;
    const lt = internal?.localTransform;
    if (!hitAreas || !lt || !internal.getDrawableBounds) {
      g.clear();
      return;
    }

    const worldScale = Math.max(0.05, Math.abs(model.scale.x || 1));
    const invScale = 1 / worldScale;
    const strokeLocal = 1.6 * invScale;

    g.clear();
    for (const [name, area] of Object.entries(hitAreas)) {
      let drawIndex = area.index;
      if (drawIndex < 0 && internal.getDrawableIndex) {
        drawIndex = internal.getDrawableIndex(area.id);
        if (drawIndex < 0) continue;
        area.index = drawIndex;
      }
      if (drawIndex < 0) continue;

      const b = internal.getDrawableBounds(drawIndex, this.hitAreaBounds);
      const x = b.x * lt.a + lt.tx;
      const y = b.y * lt.d + lt.ty;
      const w = b.width * lt.a;
      const h = b.height * lt.d;
      if (!(w > 0 && h > 0)) continue;

      const isHovered = this.hoveredHitAreas.includes(name);
      const color = isHovered ? 0xffee00 : 0x22bbff;

      g.rect(x, y, w, h);
      if (isHovered) {
        g.fill({ color: 0xffee00, alpha: 0.14 });
      }
      g.stroke({ width: strokeLocal, color, alpha: isHovered ? 0.96 : 0.82 });

      const label = this.hitAreaLabels.get(name);
      if (label) {
        label.visible = true;
        label.scale.set(invScale);
        label.position.set(x + 4 * invScale, y + 3 * invScale);
        label.style.fill = isHovered ? '#FFEE00' : '#22BBFF';
      }
    }
  }

  private syncHitAreaFrames(): void {
    if (!this.settings.showHitAreas || !this.currentModel || this.destroyed) {
      this.clearHitAreaFrames();
      return;
    }

    if (this.hitAreaGraphics && this.hitAreaGraphics.parent === this.currentModel) {
      this.drawHitAreas();
      return;
    }

    this.clearHitAreaFrames();
    const internal = this.currentModel.internalModel as
      | { hitAreas?: Record<string, { id: string; index: number }> }
      | undefined;
    const hitAreas = internal?.hitAreas || {};

    const g = new Graphics();
    g.eventMode = 'none';
    g.zIndex = 999;

    for (const name of Object.keys(hitAreas)) {
      const label = new Text({
        text: name.toUpperCase(),
        style: {
          fontFamily: 'JetBrains Mono Variable, ui-monospace, monospace',
          fontSize: 11,
          fontWeight: '600',
          fill: '#22BBFF',
          stroke: { color: '#0A0A0A', width: 3 },
        },
      });
      label.eventMode = 'none';
      g.addChild(label);
      this.hitAreaLabels.set(name, label);
    }

    this.currentModel.addChild(g);
    this.hitAreaGraphics = g;
    this.drawHitAreas();
  }

  async updateRenderSettings(patch: Partial<Live2DRenderSettings>): Promise<Live2DRenderStats> {
    const prev = this.settings;
    const next: Live2DRenderSettings = {
      textureLod: patch.textureLod ?? prev.textureLod,
      resolutionScale: patch.resolutionScale ?? prev.resolutionScale,
      maxAnisotropy: patch.maxAnisotropy ?? prev.maxAnisotropy,
      antialias: patch.antialias ?? prev.antialias,
      mouseFollow: patch.mouseFollow ?? prev.mouseFollow,
      showHitAreas: patch.showHitAreas ?? prev.showHitAreas,
      stageSize: patch.stageSize ?? prev.stageSize,
    };
    this.settings = next;
    if (!this.preview) saveRenderSettings(next);

    if (prev.mouseFollow && !next.mouseFollow) {
      const fc = (
        this.currentModel?.internalModel as
          | { focusController?: { focus: (x: number, y: number, instant?: boolean) => void } }
          | undefined
      )?.focusController;
      fc?.focus(0, 0);
    }

    if (!this.app || this.destroyed) {
      this.emitStats();
      return this.getRenderStats();
    }

    const aaChanged = next.antialias !== prev.antialias;
    const lodChanged = next.textureLod !== prev.textureLod;
    const scaleChanged = next.resolutionScale !== prev.resolutionScale;
    const anisoChanged = next.maxAnisotropy !== prev.maxAnisotropy;
    const stageChanged = next.stageSize !== prev.stageSize;
    const hitAreaChanged = next.showHitAreas !== prev.showHitAreas;

    // 先通知宿主更新画幅尺寸属性，再进行后续缩放与重绘
    if (stageChanged) {
      this.emitStats();
    }

    if (aaChanged) {
      this.loadSeq++;
      this.clearHitAreaFrames();
      this.disposeModel(this.currentModel);
      this.currentModel = null;
      this.currentInfo = null;
      this.app.destroy(true);
      this.app = null;
      const recreatedApp = await this.createApplication();
      if (recreatedApp) {
        if (!this.active) recreatedApp.ticker.stop();
        await this.loadModel(this.currentIndex, this.currentCostumeIndex, true);
      }
    } else {
      if (scaleChanged) {
        const w = this.container.clientWidth || 340;
        const h = this.container.clientHeight || 390;
        this.app.renderer.resize(w, h, this.resolveResolution());
        this.applyTransform();
      }
      if (lodChanged) {
        await this.loadModel(this.currentIndex, this.currentCostumeIndex, true);
      } else {
        if (anisoChanged) {
          this.applyTextureSettings(this.currentModel);
        }
        if (hitAreaChanged) {
          this.syncHitAreaFrames();
        }
      }
    }

    if (stageChanged) {
      requestAnimationFrame(() => this.syncSize());
    }

    this.emitStats();
    return this.getRenderStats();
  }

  async applyPreset(preset: keyof typeof RENDER_PRESETS): Promise<Live2DRenderStats> {
    return this.updateRenderSettings(RENDER_PRESETS[preset]);
  }

  async resetRenderSettings(): Promise<Live2DRenderStats> {
    return this.updateRenderSettings({
      ...DEFAULT_RENDER_SETTINGS,
      stageSize: this.settings.stageSize,
    });
  }

  setActive(visible: boolean): void {
    this.active = visible;
    if (!this.app) return;
    if (visible) {
      this.app.ticker.start();
      this.applyTransform();
    } else {
      this.app.ticker.stop();
    }
  }

  get isLoading() {
    return !!this.pending;
  }

  // A docked player only pauses. Changing engines also invalidates the load,
  // so late completions cannot replace the last visible model or its saved ID.
  suspend() {
    this.setActive(false);
    this.loadSeq++;
    this.pending = undefined;
  }

  loadModel(index: number, costumeIndex = 0, preserveTransform = false) {
    if (!preserveTransform && this.pending?.index === index && this.pending.costume === costumeIndex) {
      return this.pending.result;
    }
    const result = this.load(index, costumeIndex, preserveTransform).finally(() => {
      if (this.pending?.result === result) this.pending = undefined;
    });
    this.pending = { index, costume: costumeIndex, result };
    return result;
  }

  private async load(
    index: number,
    costumeIndex = 0,
    preserveTransform = false
  ): Promise<Live2DModelInfo | null> {
    if (!this.app || !this.models.length || this.destroyed) return null;

    const safeIndex = ((index % this.models.length) + this.models.length) % this.models.length;
    const entry = this.models[safeIndex];
    const safeCostume = ((costumeIndex % entry.costumes.length) + entry.costumes.length) % entry.costumes.length;
    const url = entry.costumes[safeCostume];
    const seq = ++this.loadSeq;

    this.onLoadingChange?.(true, entry.name);

    try {
      const engine = engineMod ?? (await ensureRuntimesLoaded());
      const source = await modelSource(url, () => seq === this.loadSeq && !this.destroyed);
      if (!source || seq !== this.loadSeq || this.destroyed || !this.app) return null;
      const release = retainTextures(source);
      const model = await engine.Live2DModel.from(source, {
        // HTML images advertise WebP to the CDN. Pixi's bitmap fetch sends Accept: */*.
        textureOptions: { ...this.getTextureOptions(), preferCreateImageBitmap: false },
        ticker: this.app.ticker,
        autoUpdate: true,
        autoHitTest: false,
        autoFocus: false,
      }).catch(error => {
        release();
        throw error;
      });
      releaseTextures.set(model, release);

      if (seq !== this.loadSeq || this.destroyed || !this.app) {
        this.disposeModel(model);
        return null;
      }

      this.clearHitAreaFrames();
      this.disposeModel(this.currentModel);
      this.currentModel = null;

      this.applyTextureSettings(model);

      model.anchor.set(0.5, 0.5);
      model.angle = entry.rotation;
      model.on('hit', (areas: string[]) => {
        if (areas.length > 0) {
          this.triggerHitMotion(areas);
        }
      });

      this.currentModel = model;
      this.currentIndex = safeIndex;
      this.currentCostumeIndex = safeCostume;
      if (!preserveTransform) {
        this.userScale = 1;
        this.offsetX = 0;
        this.offsetY = 0;
      }
      this.lastMotion = null;

      this.app.stage.addChild(model);
      this.applyTransform();
      this.syncHitAreaFrames();

      if (!this.preview) {
        localStorage.setItem(L2D_STORAGE_KEYS.live2dId, entry.id);
        localStorage.setItem(L2D_STORAGE_KEYS.live2dIndex, String(safeIndex));
      }
      this.currentInfo = this.extractModelInfo(model, entry, safeCostume);
      this.onModelChange?.(this.currentInfo);
      this.emitStats();
      return this.currentInfo;
    } catch (err) {
      if (seq === this.loadSeq) {
        const error = err instanceof Error ? err : new Error(String(err));
        this.onError?.(error);
      }
      return null;
    } finally {
      if (seq === this.loadSeq) {
        this.onLoadingChange?.(false);
      }
    }
  }

  async nextCostume(): Promise<Live2DModelInfo | null> {
    const entry = this.models[this.currentIndex];
    if (!entry || entry.costumes.length <= 1) return this.currentInfo;
    return this.loadModel(this.currentIndex, this.currentCostumeIndex + 1);
  }

  async playMotion(group?: string, index?: number, force = true): Promise<boolean> {
    const model = this.currentModel;
    if (!model) return false;
    const defs = model.internalModel?.motionManager?.definitions;
    if (!defs) return false;

    const groups = Object.keys(defs).filter((g) => (defs[g]?.length || 0) > 0);
    if (!groups.length) return false;

    const chosenGroup = group && defs[group]?.length ? group : groups[Math.floor(Math.random() * groups.length)];
    const list = defs[chosenGroup] || [];
    if (!list.length) return false;

    const chosenIdx =
      typeof index === 'number' && index >= 0 && index < list.length
        ? index
        : Math.floor(Math.random() * list.length);

    const engine = engineMod ?? (await ensureRuntimesLoaded());
    const priority = force ? engine.MotionPriority.FORCE : engine.MotionPriority.NORMAL;
    const played = await model.motion(chosenGroup, chosenIdx, priority);
    if (played) {
      this.lastMotion = { group: chosenGroup, index: chosenIdx };
      this.onMotionPlay?.(chosenGroup, chosenIdx);
    }
    return played;
  }

  playRandomMotion(): Promise<boolean> {
    const groups = (this.currentInfo?.motionGroups || []).filter(
      (g) => g.count > 0 && g.group.toLowerCase() !== 'idle'
    );
    if (groups.length > 0) {
      const pick = groups[Math.floor(Math.random() * groups.length)];
      return this.playMotion(pick.group, undefined, true);
    }
    return this.playMotion(undefined, undefined, true);
  }

  setExpression(id?: number | string): Promise<boolean> {
    if (!this.currentModel) return Promise.resolve(false);
    return this.currentModel.expression(id);
  }

  resetTransform(): void {
    this.userScale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.applyTransform();
  }

  private extractModelInfo(model: Live2DModelType, entry: ModelListItem, costumeIndex: number): Live2DModelInfo {
    const motionDefs = (model.internalModel?.motionManager?.definitions || {}) as Record<
      string,
      Array<{ Name?: string; name?: string; File?: string; file?: string }>
    >;
    const motionGroups: Live2DMotionGroup[] = Object.entries(motionDefs)
      .filter(([, arr]) => Array.isArray(arr) && arr.length > 0)
      .map(([group, arr]) => ({
        group,
        count: arr.length,
        items: arr.map((def, idx) => {
          const rawFile = (def?.File || def?.file || '').split('/').pop() || '';
          const stripped = rawFile.replace(/\.(motion3\.json|mtn)$/i, '');
          const name = def?.Name || def?.name || stripped || `${group}_${idx + 1}`;
          return { group, index: idx, name };
        }),
      }));

    const exprDefs =
      (model.internalModel?.motionManager?.expressionManager?.definitions as Array<{ Name?: string; name?: string }> | undefined) ||
      [];
    const expressions = exprDefs.map((def, idx) => ({
      index: idx,
      name: def?.Name || def?.name || `Expr ${idx + 1}`,
    }));

    return {
      index: entry.index,
      id: entry.id,
      name: entry.name,
      group: entry.group,
      costumeIndex,
      costumeCount: entry.costumes.length,
      cubism: entry.cubism,
      motionGroups,
      expressions,
    };
  }

  private triggerHitMotion(hitAreas: string[]): void {
    const defs = this.currentModel?.internalModel?.motionManager?.definitions;
    if (!defs) return;
    const keys = Object.keys(defs);
    for (const area of hitAreas) {
      const lower = area.toLowerCase();
      const matched = keys.find((k) => k.toLowerCase().includes(lower));
      if (matched) {
        void this.playMotion(matched);
        return;
      }
    }
    void this.playRandomMotion();
  }

  private applyTransform(): void {
    if (!this.currentModel) return;
    const stageW = this.container.clientWidth || 340;
    const stageH = this.container.clientHeight || 420;
    const modelW = this.currentModel.internalModel?.width || this.currentModel.width || 600;
    const modelH = this.currentModel.internalModel?.height || this.currentModel.height || 800;

    this.baseScale = Math.min((stageW * 0.9) / Math.max(1, modelW), (stageH * 0.9) / Math.max(1, modelH));
    const scale = this.baseScale * this.userScale * (this.preview?.scale ?? 1);
    const shift = modelH * scale * (this.preview?.offsetY ?? 0);
    this.currentModel.scale.set(scale);
    this.currentModel.position.set(stageW / 2 + this.offsetX, stageH / 2 + this.offsetY + shift);
  }

  private handleWindowPointerMove = (e: PointerEvent): void => {
    if (this.dragging) {
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (Math.hypot(dx, dy) > 4) this.moved = true;
      this.offsetX = this.originOffsetX + dx;
      this.offsetY = this.originOffsetY + dy;
      this.applyTransform();
      return;
    }

    if (this.settings.showHitAreas && this.active && this.currentModel) {
      const rect = this.container.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      if (localX >= 0 && localY >= 0 && localX <= rect.width && localY <= rect.height) {
        this.hoveredHitAreas = this.currentModel.hitTest(localX, localY);
      } else {
        this.hoveredHitAreas = [];
      }
    } else if (this.hoveredHitAreas.length) {
      this.hoveredHitAreas = [];
    }

    if (!this.settings.mouseFollow || !this.active || !this.currentModel || this.focusRaf) return;
    this.focusRaf = requestAnimationFrame(() => {
      this.focusRaf = 0;
      if (!this.settings.mouseFollow || !this.active || !this.currentModel) return;
      const rect = this.container.getBoundingClientRect();
      this.currentModel.focus(e.clientX - rect.left, e.clientY - rect.top);
    });
  };

  private handleWindowPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.container.classList.remove('is-dragging');

    if (!this.moved && this.currentModel) {
      const rect = this.container.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hits = this.currentModel.hitTest(x, y);
      if (hits.length > 0) {
        this.currentModel.tap(x, y);
      } else {
        void this.playRandomMotion();
      }
    }
  };

  private bindCanvasInteractions(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !this.currentModel) return;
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
        if (!this.currentModel) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        this.userScale = Math.min(2.6, Math.max(0.4, this.userScale * factor));
        this.applyTransform();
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
    this.loadSeq++;
    this.pending = undefined;
    if (this.focusRaf) cancelAnimationFrame(this.focusRaf);
    this.resizeObserver?.disconnect();
    if (this.windowBound) {
      window.removeEventListener('pointermove', this.handleWindowPointerMove);
      window.removeEventListener('pointerup', this.handleWindowPointerUp);
      this.windowBound = false;
    }

    this.clearHitAreaFrames();
    this.disposeModel(this.currentModel);
    this.currentModel = null;
    this.currentInfo = null;
    if (this.app) {
      this.app.destroy(true);
      this.app = null;
    }
  }
}
