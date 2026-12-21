// Use the same CORS mode and destination as the runtime so it can consume
// the in-flight request even when the edge sends no Cache-Control header.
export function preloadModelAsset(url: string, as: 'image' | 'fetch') {
  for (const hint of document.head.querySelectorAll<HTMLLinkElement>('link[data-gallery-asset]')) {
    if (hint.href === url && hint.as === as) return;
  }
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = as;
  link.crossOrigin = 'anonymous';
  link.href = url;
  link.onload = link.onerror = () => link.remove();
  document.head.append(link);
}
