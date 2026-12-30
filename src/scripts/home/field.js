import { TAU, accent, clamp, mix, ramp, surface } from './canvas.js';
import { conduct, contactAt, segments, stride } from './heat.js';
const { min, max, sin, cos, sqrt, abs } = Math;

export const rippleRise = 0.15, rippleDuration = 1.25;

// The highlighted contour closes halfway around its row. Let a crest and a
// weaker trough travel out from that seam on a slightly foreshortened plane.
export function ripple({ rows, baseX, baseY }, age) {
  if (age <= 0 || age >= rippleDuration) return;
  const seam = rows * stride + segments / 2;
  const cx = baseX[seam], cy = baseY[seam];
  const front = 0.04 + 1.55 * age;
  const fade = ramp(age, 0, rippleRise) * (1 - ramp(age, 0.78, rippleDuration));
  const strength = 0.05 * fade / (1 + 1.65 * age);
  for (let i = 0; i < baseX.length; i++) {
    const dx = baseX[i] - cx, dy = baseY[i] - cy;
    const distance = sqrt(dx * dx + 1.6 * dy * dy + 0.04 ** 2);
    const d = distance - front;
    const width = d < 0 ? 0.74 : 0.3;
    if (abs(d) >= width) continue;
    const amplitude = strength * (1 - ramp(abs(d), 0, width));
    const phase = TAU * d / 0.59;
    // Water particles move out and back a quarter cycle apart from the lift.
    const radial = -0.46 * amplitude * sin(phase) / distance;
    baseX[i] += dx * radial;
    baseY[i] += dy * radial - amplitude * cos(phase);
  }
}

// Each anchor places a model in the available area and a target for the moving contact relative to the wave radius.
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
  const ctx = surface(orbit.querySelector('.home-field'), w, h, min(devicePixelRatio, 2));
  const sheet = createSheet(phone ? 16 : 29);
  const centerX = w * 0.5,
    centerY = h * 0.502;
  orbit.style.setProperty('--art', art + 'px');
  orbit.classList.add('is-ready');
  const heights = items.map((item) => item.link.offsetHeight);
  const masks = items.map((item, index) => {
    const { link, canvas } = item;
    const [u, v, m, n] = anchors[link.dataset.model][Number(phone)];
    const height = heights[index];
    const x = (w - areaW) * 0.5 + u * areaW;
    const y = max(height / 2 + 6, min(h - height / 2 - 6, (h - areaH) * 0.5 + areaH * v));
    link.style.left = x + 'px';
    link.style.top = y + 'px';
    item.art = art;
    item.ctx = surface(canvas, art, art);
    item.anchor = { x, y: y - (height - art) / 2, targetX: m, targetY: n };

    // Fade contours under the model and its caption, even as the wave changes shape.
    const mask = ctx.createRadialGradient(x, y, height * 0.31, x, y, height * 0.76);
    mask.addColorStop(0, '#000');
    mask.addColorStop(1, '#0000');
    return { mask, x, y, height };
  });

  // Both renderers use the same moving surface, even while the field itself is covered.
  let power;
  function update(view, rippleAge = Infinity) {
    sample(sheet, view);
    ripple(sheet, rippleAge);
    sheet.x.set(sheet.baseX);
    sheet.y.set(sheet.baseY);
    sheet.heat.fill(0);
    power = 0;
    for (const item of items) {
      item.contact = contactAt(sheet, item.anchor.targetX, item.anchor.targetY);
      if (item.energy < 0.003) continue;
      conduct(sheet, item, phone);
      power = max(power, item.energy);
    }
  }
  function draw(view) {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(radius, radius);
    drawSheet(ctx, sheet, view, radius, power);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (const { mask, x, y, height } of masks) {
      ctx.fillStyle = mask;
      ctx.fillRect(x - height, y - height, 2 * height, 2 * height);
    }
    ctx.restore();
    for (const item of items) {
      connector(ctx, view, item, centerX + item.contact.x * radius, centerY + item.contact.y * radius);
    }
  }
  return { sheet, centerX, centerY, radius, update, draw };
}

// Reuse both the undeformed positions and the drawing buffers across frames.
// This keeps a cooling contact independent of a new one when switching links.
function createSheet(rows) {
  const points = stride * (rows + 1);
  return {
    rows,
    unit: new Float32Array(stride * 8),
    baseX: new Float32Array(points),
    baseY: new Float32Array(points),
    x: new Float32Array(points),
    y: new Float32Array(points),
    heat: new Float32Array(points),
    cross: new Float32Array(rows + 1),
    intensity: new Float32Array(rows + 1),
  };
}

function sample(sheet, { time: clock, pointer, phase: phaseOffset }) {
  const { rows: n, unit, baseX, baseY, cross, intensity } = sheet;
  const a = clock * 0.285 + 0.21 * pointer.x + 0.14 * phaseOffset + 1.52;
  const co = cos(-0.42 + 0.07 * sin(a * 0.6) + 0.08 * pointer.y),
    si = -sqrt(1 - co * co);
  const pulse = 1 + 0.043 * cos(a * 1.1);

  const tilt = 0.74 + 0.09 * cos(a - 0.8) + pointer.y * 0.09;
  // Cross-sections of a closed moving surface. The outline and interior share one phase.
  for (let i = 0; i <= segments; i++) {
    const u = (TAU * i) / segments,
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
  for (let j = 0; j <= n; j++) {
    const v =
        j === n
          ? 0.34 + 0.14 * sin(phaseOffset * 1.42 + 0.41 * a)
          : (j + 0.16 * sin(j * 1.33) * sin((Math.PI * j) / (n - 1))) / (n - 1),
      s = v * 2 - 1,
      b = sin(v * Math.PI);
    cross[j] = v;
    intensity[j] = 0.1 + 0.68 * b ** 0.86;
    const d = s * 0.89;
    for (let k = 0; k <= segments; k++) {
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

      const index = j * stride + k;
      baseX[index] = co * A - si * B;
      baseY[index] = si * A + co * B;
    }
  }
}

function palette(gray, hot) {
  return Array.from(
    { length: 101 },
    (_, i) => 'rgb(' + gray.map((v, k) => Math.round(mix(v, hot[k], i / 100))).join(',') + ')',
  );
}
const darkTones = palette([244, 244, 244], [255, 238, 0]);
const lightTones = palette([20, 24, 31], [34, 187, 255]);

function drawSheet(ctx, { rows, x, y, intensity, heat }, { light, phone }, radius, power) {
  const colors = light ? lightTones : darkTones;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let j = 0; j <= rows; j++) {
    const marker = j === rows;
    const end = j * stride + segments;
    for (let a = j * stride; a < end; ) {
      // Keep the long, cool spans cheap. Subdivide only around a pulse.
      const warm = heat[a] > 0.021 || heat[min(a + 4, end)] > 0.037;
      const size = marker && !power ? segments : warm ? 1 : 6;
      const b = min(a + size, end);
      const i = (a + b) >> 1;
      const tx = x[b] - x[a],
        ty = y[b] - y[a];
      const gap =
        j === 0
          ? 5
          : (abs(tx * (y[i - stride] - y[i]) - ty * (x[i - stride] - x[i])) * radius) /
            max(1e-7, sqrt(tx * tx + ty * ty));
      // Fade near-tangent lines before they build up into a moiré pattern.
      const spacing = 0.11 + 0.89 * ramp(gap, 0.42, 3.45);
      const temperature = (heat[a] + heat[b]) * 0.5;
      const base = marker ? 0.74 - 0.52 * power : intensity[j] * (light ? 0.67 : 0.765) * spacing;
      const alpha = mix(base, marker ? 0.98 : 0.46 + 0.54 * spacing, temperature ** 0.78);
      if (alpha > 0.022) {
        ctx.strokeStyle = colors[marker ? 100 : Math.round(100 * ramp(temperature, 0.025, 0.83))];
        ctx.globalAlpha = alpha;
        ctx.lineWidth =
          (marker ? 1.55 : (phone ? 0.95 : 1.08) + (phone ? 0.48 : 0.88) * temperature ** 1.7) / radius;
        ctx.beginPath();
        ctx.moveTo(x[a], y[a]);
        for (let p = a + 1; p <= b; p++) ctx.lineTo(x[p], y[p]);
        ctx.stroke();
      }
      a = b;
    }
  }
}

function connector(ctx, { light, phone }, { anchor, art, highlight, age, energy }, tx, ty) {
  const sx = anchor.x + Math.sign(tx - anchor.x) * (art * 0.506 + 3),
    sy = anchor.y;
  const d = min(abs(tx - sx), abs(ty - sy));
  const ex = phone ? sx : tx - Math.sign(tx - sx) * d,
    ey = ty - Math.sign(ty - sy) * d;
  const bg = light ? '#f4f6f8' : '#141414';
  const line = light ? '#94a3b8' : '#666666';
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = line;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  if (highlight > 0.008) {
    // Run a short signal from the model to the moving contact before the wave spreads.
    const progress = ramp(age, 0, 0.137);
    const first = Math.hypot(ex - sx, ey - sy),
      second = Math.hypot(tx - ex, ty - ey);
    const length = progress * (first + second);
    ctx.globalAlpha = highlight;
    ctx.strokeStyle = light ? '#22bbff' : '#8c8900';
    if (progress < 1) ctx.setLineDash([length, first + second + 1]);
    ctx.stroke();
    if (progress < 1) {
      ctx.setLineDash([]);
      const u = clamp(length / max(first, 0.001)),
        v = clamp((length - first) / max(second, 0.001));
      ctx.fillStyle = accent(light);
      ctx.fillRect(mix(mix(sx, ex, u), tx, v) - 2, mix(mix(sy, ey, u), ty, v) - 2, 4, 4);
    }
    const z = (phone ? 5.5 : 8) + 2 * sin(age * 6) * energy;
    ctx.fillStyle = bg;
    ctx.fillRect(tx - z, ty - z, 2 * z, 2 * z);
    ctx.strokeStyle = accent(light, 0.97);
    ctx.strokeRect(tx - z, ty - z, 2 * z, 2 * z);
  }
  const edge = phone ? 2.2 : 3.1;
  ctx.globalAlpha = 1;
  ctx.fillStyle = bg;
  ctx.fillRect(tx - edge, ty - edge, edge * 2, edge * 2);
  ctx.strokeStyle = highlight > 0.4 ? accent(light) : line;
  ctx.strokeRect(tx - edge, ty - edge, edge * 2, edge * 2);
  ctx.globalAlpha = highlight;
  ctx.fillStyle = accent(light);
  ctx.fillRect(tx - edge, ty - edge, edge * 2, edge * 2);
  ctx.restore();
}
