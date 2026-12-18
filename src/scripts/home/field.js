import { TAU, accent, ramp, surface } from './canvas.js';
const { min, max, sin, cos, sqrt, abs } = Math;

// Each anchor places a model in the available area and a connector end relative to the wave radius.
const anchors = {
  book: [
    [0.149, 0.288, -0.49, -0.45],
    [0.204, 0.225, -0.38, -0.55],
  ],
  film: [
    [0.753, 0.193, 0.37, -0.6],
    [0.786, 0.181, 0.38, -0.67],
  ],
  helix: [
    [0.235, 0.79, -0.4, 0.48],
    [0.211, 0.822, -0.46, 0.51],
  ],
  sphere: [
    [0.841, 0.701, 0.56, 0.27],
    [0.795, 0.778, 0.46, 0.4],
  ],
};

export function layout(orbit, items, phone) {
  const { width: w, height: h } = orbit.getBoundingClientRect();
  const areaW = min(w, h * (phone ? 1.24 : 1.84));
  const areaH = min(h, w * (phone ? 1.56 : 1.16));
  const art = Math.round(
    phone ? min(areaW * 0.286, areaH * 0.255, 155) : min(areaW * 0.223, areaH * 0.226, 242),
  );
  const radius = phone ? min(areaW * 0.332, areaH * 0.291) : min(areaW * 0.326, areaH * 0.392);
  const ctx = surface(orbit.querySelector('.home-field'), w, h);
  orbit.style.setProperty('--art', art + 'px');
  orbit.classList.add('is-ready');
  const heights = items.map((item) => item.link.offsetHeight);
  const masks = items.map((item, index) => {
    const { link, line, canvas } = item;
    const [u, v, m, n] = anchors[link.dataset.model][Number(phone)];
    const height = heights[index];
    const x = (w - areaW) * 0.5 + u * areaW;
    const y = max(height / 2 + 6, min(h - height / 2 - 6, (h - areaH) * 0.5 + areaH * v));
    link.style.left = x + 'px';
    link.style.top = y + 'px';
    item.art = art;
    item.ctx = surface(canvas, art, art);
    const dx = w / 2 + radius * m,
      dy = h * 0.502 + radius * n;
    const sx = x + Math.sign(dx - x) * (art * 0.51 + 4),
      sy = y - (height - art) / 2;
    const diff = min(abs(dx - sx), abs(dy - sy));
    const bx = phone ? sx : dx - Math.sign(dx - sx) * diff;
    const by = phone ? dy - Math.sign(dy - sy) * abs(dx - sx) : dy - Math.sign(dy - sy) * diff;
    line.querySelector('path').setAttribute('d', `M${sx} ${sy}L${bx} ${by} ${dx} ${dy}`);
    line.querySelector('rect').setAttribute('transform', `translate(${dx} ${dy})`);
    item.end = [dx, dy];

    // Fade contours under the model and its caption, even as the wave changes shape.
    const mask = ctx.createRadialGradient(x, y, height * 0.31, x, y, height * 0.76);
    mask.addColorStop(0, '#000');
    mask.addColorStop(1, '#0000');
    return { mask, x, y, height };
  });

  return (view, active) => {
    ctx.clearRect(0, 0, w, h);
    waves(ctx, w * 0.5, h * 0.502, radius, view);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (const { mask, x, y, height } of masks) {
      ctx.fillStyle = mask;
      ctx.fillRect(x - height, y - height, 2 * height, 2 * height);
    }
    ctx.restore();
    const [x, y] = active.end;
    const k = sin(view.time * 1.8) * 0.5 + 0.5,
      d = (phone ? 5 : 7) + k * 2.8;
    ctx.strokeStyle = accent(view.light, 0.55 + 0.27 * k);
    ctx.strokeRect(x - d, y - d, d * 2, d * 2);
  };
}
function waves(ctx, cx, cy, r, { time: clock, pointer, phase: phaseOffset, light, phone }) {
  const tint = (alpha) => 'rgba(' + (light ? '20,24,31' : '244,244,244') + ',' + alpha + ')';
  const n = phone ? 16 : 29,
    N = 244,
    a = clock * 0.285 + 0.21 * pointer.x + 0.14 * phaseOffset + 1.52;
  const co = cos(-0.42 + 0.07 * sin(a * 0.6) + 0.08 * pointer.y),
    si = -sqrt(1 - co * co);
  const pulse = 1 + 0.043 * cos(a * 1.1);

  ctx.save();
  ctx.translate(cx, cy);
  const tilt = 0.74 + 0.09 * cos(a - 0.8) + pointer.y * 0.09;
  ctx.transform(co * r, si * r, -si * r, co * r, 0, 0);
  // Cross-sections of a closed moving surface. The outline and interior share one phase.
  const unit = new Float32Array((N + 1) * 8);
  for (let i = 0; i <= N; i++) {
    const u = (TAU * i) / N,
      p = i * 8;
    unit[p] = cos(u);
    unit[p + 1] = sin(u);
    unit[p + 2] =
      0.104 * cos(3 * u - 0.9 * a) + 0.082 * sin(2 * u + 0.63 * a) + 0.035 * cos(5 * u + 1.34 * a);
    unit[p + 3] = 0.14 * sin(2 * u - a * 0.81) + 0.062 * sin(4 * u + a);
    unit[p + 4] = 0.182 * sin(u * 2 + a * 1.09 - 0.45) + 0.082 * sin(u * 3 - a * 0.58 + 0.5);
    unit[p + 5] = 2 * u + 0.52 * sin(3 * u - 0.7 * a) + a * 1.08;
    unit[p + 6] = 0.11 * cos(3 * u + 0.6 * a) + 0.08 * sin(4 * u - a * 0.63);
    unit[p + 7] = 0.32 * sin(3 * u + a) - 0.14 * cos(2 * u - a);
  }
  const ring = new Float32Array((N + 1) * 2),
    prev = new Float32Array((N + 1) * 2);
  ctx.lineJoin = 'round';
  for (let j = 0; j <= n; j++) {
    const v =
        j === n
          ? 0.34 + 0.14 * sin(phaseOffset * 1.42 + 0.41 * a)
          : (j + 0.16 * sin(j * 1.33) * sin((Math.PI * j) / (n - 1))) / (n - 1),
      s = v * 2 - 1,
      b = sin(v * Math.PI);
    const alpha = 0.1 + 0.68 * b ** 0.86;
    const d = s * 0.89;
    for (let k = 0; k <= N; k++) {
      const p = k * 8,
        x = unit[p],
        y = unit[p + 1],
        tw = unit[p + 5] + s * 1.97;
      const R =
        0.555 +
        0.203 * s +
        0.84 * unit[p + 2] * pulse +
        (0.164 + 0.036 * s) * cos(tw) +
        0.05 * b * unit[p + 7];
      const z = 0.224 * sin(tw) + 0.85 * unit[p + 4] + 0.129 * d;
      const A = x * R + 0.072 * y * z + unit[p + 3] * d + 0.043 * sin(tw);
      const B = y * R * tilt + 0.77 * z + d * unit[p + 6];

      ring[k * 2] = A;
      ring[k * 2 + 1] = B;
    }
    // Fade grazing edges continuously as neighboring curves become sub-pixel.
    const marker = j === n;
    ctx.lineWidth = (marker ? 1.62 : phone ? 1.03 : 1.12) / r;
    const stride = marker ? N : 6;
    for (let k = 0; k < N; k += stride) {
      const stop = min(k + stride, N);
      const m = ((k + stop) >> 1) * 2;
      const tx = ring[stop * 2] - ring[k * 2],
        ty = ring[stop * 2 + 1] - ring[k * 2 + 1];
      const gap =
        (abs(tx * (prev[m + 1] - ring[m + 1]) - ty * (prev[m] - ring[m])) * r) /
        max(1e-7, Math.hypot(tx, ty));
      const opacity = alpha * (light ? 0.82 : 1) * (j === 0 ? 1 : 0.12 + 0.88 * ramp(gap, 0.35, 3.5));
      if (!marker && opacity < 0.027) continue;
      ctx.strokeStyle = marker ? accent(light, 0.91) : tint(opacity);
      ctx.beginPath();
      ctx.moveTo(ring[k * 2], ring[k * 2 + 1]);
      for (let t = k + 1; t <= stop; t++) ctx.lineTo(ring[t * 2], ring[t * 2 + 1]);
      ctx.stroke();
    }
    prev.set(ring);
  }
  ctx.restore();
}
