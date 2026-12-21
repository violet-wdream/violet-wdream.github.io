import { preloadModelAsset } from './model-preload';
import type { RawModelEntry } from './live2d-player';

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

// Inserting both classic scripts with async=false downloads them together but
// preserves execution order. Keep the promise across Astro head replacements.
let core: Promise<void> | undefined;
export function ensureCubism() {
  return core ??= Promise.all(RUNTIME_SCRIPTS.map(({ src, check }) => {
    if (check()) return;
    return new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.async = false;
      script.src = src;
      script.onload = () => check() ? resolve() : reject(new Error(`Missing runtime: ${src}`));
      script.onerror = () => {
        script.remove();
        reject(new Error(`Failed to load ${src}`));
      };
      document.head.append(script);
    });
  })).then(() => {}).catch(error => {
    core = undefined;
    throw error;
  });
}

// A small configuration can be shared with another player. Check that a
// consumer still wants it before starting the much larger dependent files.
const primed = new WeakSet<object>();
function primeAssets(settings: Awaited<ReturnType<typeof readSource>>) {
  if (primed.has(settings)) return;
  primed.add(settings);
  const base = new URL(settings.url, location.href);
  const refs = settings.FileReferences;
  const files = refs ? [refs.Moc, refs.Pose, refs.Physics] : [settings.model, settings.pose, settings.physics];
  for (const file of files) {
    if (typeof file === 'string' && file) preloadModelAsset(new URL(file, base).href, 'fetch');
  }
  // Cubism 2 uses HTMLImageElement. For Cubism 3+ Pixi picks an image
  // bitmap loader at runtime, so an image hint could cause two transfers.
  if (!refs && Array.isArray(settings.textures)) {
    for (const path of settings.textures) preloadModelAsset(new URL(path, base).href, 'image');
  }
}

async function readSource(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} (${url})`);
  const settings = await response.json();

  // These Cubism 2 exports use an empty motion group, which the UI treats as no selection.
  if (!/\/GirlsFrontline\/[^/]+\/(normal|destroy)\/model\.json$/.test(url)) return { ...settings, url };
  const motions = settings.motions;
  if (Array.isArray(motions?.[''])) {
    // The damaged costume references a login motion supplied only for the normal costume.
    const actions = url.endsWith('/kp31_1103/destroy/model.json')
      ? motions[''].filter((motion: { file: string }) => motion.file !== 'motions/login.mtn')
      : motions[''];
    motions.Action = [...(motions.Action ?? []), ...actions];
    delete motions[''];
  }
  return { ...settings, url };
}

// Share the in-flight configuration with the engine. Send a fresh object to
// each instance because Cubism normalizes its settings in place.
const sources = new Map<string, ReturnType<typeof readSource>>();
function sourceFor(url: string) {
  const cached = sources.get(url);
  if (cached) return cached;
  if (sources.size >= 4) sources.delete(sources.keys().next().value!);
  const pending = readSource(url);
  sources.set(url, pending);
  pending.catch(() => {
    if (sources.get(url) === pending) sources.delete(url);
  });
  return pending;
}

export async function modelSource(url: string, isCurrent: () => boolean) {
  const settings = await sourceFor(url);
  if (!isCurrent()) return null;
  primeAssets(settings);
  return structuredClone(settings);
}

export function prepareLive2D(entry: RawModelEntry, assetBase: string, isCurrent: () => boolean) {
  const path = Array.isArray(entry.path) ? entry.path[0] : entry.path;
  const url = /^https?:\/\//i.test(path) ? path : assetBase + '/' + path.replace(/^\//, '');
  void sourceFor(url).then(settings => {
    if (isCurrent()) primeAssets(settings);
  }).catch(() => {}); // A later foreground load can retry.
  // The player awaits this same promise and handles any initialization error.
  void ensureCubism().catch(() => {});
}
