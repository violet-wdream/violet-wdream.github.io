export const L2D_STORAGE_KEYS = {
  enabled: 'l2d-enabled',
  engine: 'l2d-active-engine',
  live2dId: 'l2d-model-id',
  live2dIndex: 'l2d-model-index',
  spineIndex: 'l2d-spine-index',
  renderSettings: 'l2d-render-settings',
} as const;

export function isGalleryRoute(pathname = window.location.pathname): boolean {
  return /^\/gallery(?:\/index\.html)?\/?$/.test(pathname);
}

function isModelTool(pathname: string) {
  return isGalleryRoute(pathname) || (import.meta.env.DEV && /^\/icon-pipeline(?:\/index\.html)?\/?$/.test(pathname));
}

// Keep the distance to the blog on each history entry, including across reloads.
// Back/forward already restores that entry's state, so only count new entries.
export function trackHudReturn(event: DocumentEventMap['astro:before-swap']) {
  if (event.navigationType !== 'push' || !isModelTool(event.to.pathname)) return;
  const previous = isModelTool(event.from.pathname) ? history.state?.hudReturnSteps : 0;
  if (!Number.isSafeInteger(previous) || previous < 0) return;

  document.addEventListener('astro:after-swap', () => {
    history.replaceState({ ...history.state, hudReturnSteps: previous + 1 }, '');
  }, { once: true, signal: event.signal });
}
