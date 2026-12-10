import { Application, extensions } from 'pixi.js';
import type { Live2DModel as Live2DModelType } from 'untitled-pixi-live2d-engine';

type EngineModule = typeof import('untitled-pixi-live2d-engine');

export interface RawModelEntry {
  name: string;
  path: string | string[];
  position?: [number, number];
  scale?: number;
  rotation?: number;
}

export interface ModelListItem {
  index: number;
  name: string;
  costumes: string[];
  cubism: 'C2' | 'C3+';
  rotation: number;
}

export interface Live2DModelInfo {
  index: number;
  name: string;
  costumeIndex: number;
  costumeCount: number;
  cubism: 'C2' | 'C3+';
  motionGroups: Array<{ group: string; count: number }>;
  expressions: Array<{ index: number; name: string }>;
}

export interface Live2DPlayerOptions {
  container: HTMLElement;
  assetBaseUrl?: string;
  onModelChange?: (info: Live2DModelInfo) => void;
  onLoadingChange?: (loading: boolean, label?: string) => void;
  onError?: (err: Error) => void;
}

const RUNTIME_SCRIPTS = [
  {
    src: '/vendor/live2d/live2d.min.js',
    check: () => typeof (window as unknown as Record<string, unknown>).Live2D !== 'undefined',
  },
  {
    src: '/vendor/live2d/live2dcubismcore.min.js',
    check: () => typeof (window as unknown as Record<string, unknown>).Live2DCubismCore !== 'undefined',
  },
];

let sdkRegistered = false;
let runtimePromise: Promise<EngineModule> | null = null;
let engineMod: EngineModule | null = null;

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-l2d-runtime="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.l2dRuntime = src;
    script.addEventListener(
      'load',
      () => {
        script.dataset.loaded = '1';
        resolve();
      },
      { once: true }
    );
    script.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
    document.head.appendChild(script);
  });
}

async function ensureRuntimesLoaded(): Promise<EngineModule> {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      for (const item of RUNTIME_SCRIPTS) {
        if (!item.check()) {
          await loadScriptOnce(item.src);
        }
      }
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
  private assetBaseUrl: string;
  private onModelChange?: (info: Live2DModelInfo) => void;
  private onLoadingChange?: (loading: boolean, label?: string) => void;
  private onError?: (err: Error) => void;

  private app: Application | null = null;
  private models: ModelListItem[] = [];
  private currentModel: Live2DModelType | null = null;
  private currentIndex = 0;
  private currentCostumeIndex = 0;
  private currentInfo: Live2DModelInfo | null = null;

  private userScale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private baseScale = 1;

  private loadSeq = 0;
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

  constructor(options: Live2DPlayerOptions) {
    this.container = options.container;
    this.assetBaseUrl = (options.assetBaseUrl || '').replace(/\/$/, '');
    this.onModelChange = options.onModelChange;
    this.onLoadingChange = options.onLoadingChange;
    this.onError = options.onError;
  }

  private resolveUrl(path: string): string {
    if (!path) return path;
    if (/^https?:\/\//i.test(path)) return path;
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return this.assetBaseUrl ? `${this.assetBaseUrl}${normalized}` : normalized;
  }

  async init(initialIndex?: number): Promise<void> {
    await ensureRuntimesLoaded();
    if (this.destroyed) return;

    const app = new Application();
    await app.init({
      preference: 'webgl',
      backgroundAlpha: 0,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      resizeTo: this.container,
    });

    if (this.destroyed) {
      app.destroy(true);
      return;
    }

    this.app = app;
    const canvas = app.canvas;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.container.textContent = '';
    this.container.appendChild(canvas);

    this.bindInteractions(canvas);
    this.resizeObserver = new ResizeObserver(() => this.applyTransform());
    this.resizeObserver.observe(this.container);

    const modelsUrl = this.resolveUrl('/assets/l2d/models.json');
    const resp = await fetch(modelsUrl);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} (${modelsUrl})`);
    }
    const raw = (await resp.json()) as RawModelEntry[];
    this.models = raw.map((entry, idx) => {
      const paths = Array.isArray(entry.path) ? entry.path : [entry.path];
      const costumes = paths.map((p) => this.resolveUrl(p));
      const isModern = paths[0]?.toLowerCase().includes('.model3.json');
      return {
        index: idx,
        name: entry.name,
        costumes,
        cubism: isModern ? 'C3+' : 'C2',
        rotation: typeof entry.rotation === 'number' ? entry.rotation : 0,
      };
    });

    if (!this.models.length) {
      throw new Error('No Live2D models configured in models.json');
    }

    const savedIdx = Number(localStorage.getItem('l2d-model-index'));
    const targetIdx =
      typeof initialIndex === 'number'
        ? initialIndex
        : Number.isFinite(savedIdx) && savedIdx >= 0 && savedIdx < this.models.length
          ? savedIdx
          : 0;

    await this.loadModel(targetIdx, 0);
  }

  getModels(): ModelListItem[] {
    return this.models;
  }

  getModelInfo(): Live2DModelInfo | null {
    return this.currentInfo;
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

  async loadModel(index: number, costumeIndex = 0): Promise<Live2DModelInfo | null> {
    if (!this.app || !this.models.length || this.destroyed) return null;

    const safeIndex = ((index % this.models.length) + this.models.length) % this.models.length;
    const entry = this.models[safeIndex];
    const safeCostume = ((costumeIndex % entry.costumes.length) + entry.costumes.length) % entry.costumes.length;
    const url = entry.costumes[safeCostume];
    const seq = ++this.loadSeq;

    this.onLoadingChange?.(true, entry.name);

    try {
      const engine = engineMod ?? (await ensureRuntimesLoaded());
      const model = await engine.Live2DModel.from(url, {
        textureOptions: { lod: 'single-auto' },
        ticker: this.app.ticker,
        autoUpdate: true,
        autoHitTest: false,
        autoFocus: false,
      });

      if (seq !== this.loadSeq || this.destroyed || !this.app) {
        model.destroy({ children: true, texture: true });
        return null;
      }

      if (this.currentModel) {
        this.app.stage.removeChild(this.currentModel);
        this.currentModel.destroy({ children: true, texture: true });
        this.currentModel = null;
      }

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
      this.userScale = 1;
      this.offsetX = 0;
      this.offsetY = 0;

      this.app.stage.addChild(model);
      this.applyTransform();

      localStorage.setItem('l2d-model-index', String(safeIndex));
      this.currentInfo = this.extractModelInfo(model, entry, safeCostume);
      this.onModelChange?.(this.currentInfo);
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

  async playMotion(group?: string, index?: number): Promise<boolean> {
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
    return model.motion(chosenGroup, chosenIdx, engine.MotionPriority.NORMAL);
  }

  playRandomMotion(): Promise<boolean> {
    const groups = (this.currentInfo?.motionGroups || []).filter(
      (g) => g.count > 0 && g.group.toLowerCase() !== 'idle'
    );
    if (groups.length > 0) {
      const pick = groups[Math.floor(Math.random() * groups.length)];
      return this.playMotion(pick.group);
    }
    return this.playMotion();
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
    const motionDefs = model.internalModel?.motionManager?.definitions || {};
    const motionGroups = Object.entries(motionDefs)
      .filter(([, arr]) => Array.isArray(arr) && arr.length > 0)
      .map(([group, arr]) => ({ group, count: arr!.length }));

    const exprDefs =
      (model.internalModel?.motionManager?.expressionManager?.definitions as Array<{ Name?: string; name?: string }> | undefined) ||
      [];
    const expressions = exprDefs.map((def, idx) => ({
      index: idx,
      name: def?.Name || def?.name || `Expr ${idx + 1}`,
    }));

    return {
      index: entry.index,
      name: entry.name,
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
    this.currentModel.scale.set(this.baseScale * this.userScale);
    this.currentModel.position.set(stageW / 2 + this.offsetX, stageH / 2 + this.offsetY);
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

    if (!this.active || !this.currentModel || this.focusRaf) return;
    this.focusRaf = requestAnimationFrame(() => {
      this.focusRaf = 0;
      if (!this.active || !this.currentModel) return;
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

  private bindInteractions(canvas: HTMLCanvasElement): void {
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

    window.addEventListener('pointermove', this.handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', this.handleWindowPointerUp);
  }

  destroy(): void {
    this.destroyed = true;
    this.loadSeq++;
    if (this.focusRaf) cancelAnimationFrame(this.focusRaf);
    this.resizeObserver?.disconnect();
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);

    if (this.currentModel) {
      this.currentModel.destroy({ children: true, texture: true });
      this.currentModel = null;
    }
    if (this.app) {
      this.app.destroy(true);
      this.app = null;
    }
  }
}
