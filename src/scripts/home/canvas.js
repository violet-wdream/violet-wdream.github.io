export const TAU = Math.PI * 2;
export const clamp = (x) => Math.min(1, Math.max(0, x));
export const mix = (a, b, t) => a + (b - a) * t;
export function ramp(value, start, end) {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

// Use a capped backing resolution so a full-screen transition stays affordable on high-DPI displays.
export function surface(canvas, width, height, density = 2) {
  const scale = Math.min(density, Math.sqrt(5000000 / (width * height)));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  return ctx;
}

export function accent(light, alpha = 1) {
  return 'rgba(' + (light ? '34,187,255' : '255,238,0') + ',' + alpha + ')';
}
