import { TAU, accent, clamp, mix, ramp } from './canvas.js';
const { min, max, sqrt, cos, sin, abs } = Math;

function random(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function path(ctx, points, fill, line, thickness = 1, closed = true) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const p of points.slice(1)) ctx.lineTo(...p);
  if (closed) ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (line) {
    ctx.strokeStyle = line;
    ctx.lineWidth = thickness;
    ctx.stroke();
  }
}
function segment(ctx, a, b, color, lw = 1) {
  path(ctx, [a, b], null, color, lw, false);
}

// All four models use a 250-unit local space, both at rest and during navigation.
export const models = {
  book: { draw: book, scale: 0.954, hover: 0.72, duration: 1300, fade: 0.76, phase: 0 },
  film: { draw: film, scale: 0.828, hover: 0.62, duration: 1460, fade: 0.864, phase: 0.94 },
  helix: { draw: helix, scale: 0.838, hover: 0.77, duration: 930, fade: 0.73, phase: 2.35 },
  sphere: { draw: sphere, scale: 0.864, hover: 0.68, duration: 1240, fade: 0.86, phase: 1.41 },
};

export function flightSize(model, size, w, h, u) {
  const center = ramp(u, 0, 0.42);
  if (model === models.book) return mix(size, min(w * 1.03, h * 0.72), center);
  if (model === models.sphere) return mix(size, min(w, h) * 0.74, center);
  if (model === models.film) {
    // Zoom through the 63 x 37 window once the countdown reaches its last frame.
    const gate = min((w * 0.8) / 93, (h * 0.42) / 41);
    const final = 1.08 * max(w / 63, h / 37);
    const mid = mix(size / 250, min(w, h) / 430, ramp(u, 0, 0.23));
    return 250 * mix(mix(mid, gate, ramp(u, 0.19, 0.485)), final, ramp(u, 0.755, 0.986));
  }
  const big = min(w, h) * 0.64;
  return mix(size, big, center) + max(0, max(w, h) * 0.55 - big) * ramp(u, 0.45, 1);
}

export function drawModel(ctx, model, size, highlight, m, view, p = 0) {
  const { light, pointer, phone } = view;
  const signal = (opacity) => accent(light, opacity);
  const base = light ? [18, 28, 43] : [238, 240, 243],
    bright = light ? [34, 187, 255] : [255, 238, 0],
    bg = light ? [244, 246, 248] : [20, 20, 20];
  const sat = highlight * (1 - ramp(p, 0.2, 0.53));
  const palette = base.map((x, k) => mix(x, bright[k], sat));
  const tone = (v = 1, alpha = 1) =>
    'rgba(' + palette.map((x, k) => Math.round(mix(bg[k], x, v))).join(',') + ',' + alpha + ')';
  const flat = ramp(p, 0.06, 0.51),
    burst = clamp((p - 0.29) / 0.71) ** 1.69;
  const theta = m.angle + (model === models.helix ? 0.08 * ramp(p, 0, 0.5) : 0);
  const f = m.t + (model === models.helix ? 0.38 * p : 0);
  const amp = m.amount * (1 - ramp(p, 0, 0.31));
  const motion = { pointer, signal, phone, tone, flat, burst, theta, f, amp, p };
  ctx.save();
  const unit = (size * (1 + 0.038 * amp)) / 250;
  ctx.scale(unit, unit);
  ctx.globalAlpha = 1 - ramp(p, model.fade, 1);
  model.draw(ctx, motion);
  ctx.restore();
}
const rotate2 = (x, y, a) => [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)];

function book(c, { pointer, tone, f, theta, amp, p }) {
  const opened = ramp(p, 0.035, 0.465);
  const leave = ramp(p, 0.54, 0.98);
  const coverTurn = 0.56 * amp;
  const progress = mix(coverTurn, Math.PI, opened);
  const roll = mix(-0.37 + 0.036 * sin(f * 0.5) + 0.09 * pointer.x, -0.025, ramp(p, 0, 0.56));
  const tilt = mix(0.825 + pointer.y * 0.07, 0.72, opened);
  const elevation = sqrt(1 - tilt * tilt);
  const height = 84,
    W = 119;
  const center = -0.49 * W * (1 - opened);
  const fall = 265 * leave ** 1.48;
  const project = (x, y, z) => {
    const [X, Y] = rotate2(center + x - 0.28 * z, tilt * y - z * elevation, roll);
    const scale = 1 + (z * 0.43 + y * 0.22) / 610;
    return [X * scale, Y * scale + 10 + fall];
  };
  const strips = (pt, x0, x1, y, steps = 11) =>
    Array.from({ length: steps + 1 }, (_, k) => pt(mix(x0, x1, k / steps), y));
  function page(pt, i, fade, thickness = 1) {
    c.save();
    c.globalAlpha *= fade;
    const poly = strips(pt, 0, 1, -1).concat(strips(pt, 1, 0, 1));
    const v = 0.69 + 0.18 * cos(1.9 * i + 0.28);
    path(c, poly, tone(v), tone(0.055), thickness);
    if (i >= 0) {
      const line = (y, end = 0.88, start = 0.14, w = 0.78) =>
        path(c, strips(pt, start, end, y, 8), null, tone(0.082), w, false);
      line(-0.816, 0.88, 0.14, 1.35);
      if (i % 3 === 1) {
        path(c, strips(pt, 0.14, 0.88, -0.734).concat(strips(pt, 0.88, 0.14, -0.174)), tone(0.14));
        for (let k = 0; k < 4; k++)
          path(c, strips(pt, 0.18, 0.84, -0.58 + k * 0.07), null, tone(0.65), 0.68, false);
      }
      for (let k = i % 3 === 1 ? 7 : 0; k < 19; k++) {
        line(-0.694 + k * 0.077, k % 5 === 4 ? 0.62 : 0.87, 0.14, k === 0 ? 2.75 : 0.86);
      }
      line(0.86, 0.88, 0.79, 1.3);
    }
    c.restore();
  }
  function cover(front) {
    const t = front ? progress : 0;
    const hinge = front ? 19 * (1 - opened) : 0;
    const pt = (x, y) => project(x * W * cos(t), y * height, hinge + x * W * sin(t));
    const back = t > Math.PI / 2;
    const frame = (a, b) => [pt(a, -b), pt(1 - a, -b), pt(1 - a, b), pt(a, b)];
    path(c, frame(0, 1), tone(front && !back ? 0.095 : 0.13), tone(0.92), 1.8);
    path(c, frame(0.043, 0.945), null, tone(0.58), 0.86);
    if (!front || back) return;
    path(c, [pt(0, -1), pt(0.105, -1), pt(0.105, 1), pt(0, 1)], tone(0.84), tone(0.98), 0.76);
    for (const y of [-0.85, -0.77, 0.77, 0.85]) segment(c, pt(0.015, y), pt(0.096, y), tone(0.1), 1.35);
    segment(c, pt(0.14, -0.94), pt(0.14, 0.94), tone(0.47), 0.98);
    const px = pt(0.19, -0.83),
      xp = pt(0.9, -0.83),
      yp = pt(0.19, 0.83);
    c.save();
    c.transform(
      (xp[0] - px[0]) / 85,
      (xp[1] - px[1]) / 85,
      (yp[0] - px[0]) / 140,
      (yp[1] - px[1]) / 140,
      ...px,
    );
    c.fillStyle = tone(0.9);
    c.font = 'bold 7.5px Consolas, monospace';
    c.fillText('02 / POSTS', 1, 8);
    c.fillRect(1, 15, 82, 1);
    for (let i = 0; i < 15; i++) {
      c.fillStyle = tone(0.37 + 0.36 * sin(i * 0.35));
      c.fillRect(1 + i * 5.6, 119, 1 + (i % 3) * 0.52, 13);
    }
    for (let i = 6; i >= 0; i--) {
      const points = [
        [3, 42],
        [18, 42],
        [29, 70],
        [38, 42],
        [48, 42],
        [57, 70],
        [67, 42],
        [81, 42],
        [62, 89],
        [52, 89],
        [43, 62],
        [34, 89],
        [23, 89],
      ].map(([x, y]) => [x, y + i * 2.45]);
      path(c, points, i === 0 ? tone(0.97) : tone(0.13), tone(0.88), 0.78);
    }
    c.restore();
  }
  const sheets = 10;
  const turn = (i) => {
    const gap = clamp((i + 1) / sheets);
    const hingeAngle = amp * (0.31 + 0.15 * sin(10 * theta + i * 0.68)) * gap;
    const destination = i >= sheets / 2 ? Math.PI - 0.026 * (sheets - i) : 0.026 * (i + 1);
    return mix(hingeAngle, destination, ramp(p, 0.09 + (sheets - i) * 0.014, 0.49 + (sheets - i) * 0.009));
  };
  const attached = (i, x, y, t) => {
    const z = 2 + i * 1.55;
    const bend = (5.7 * opened + 3.6 * amp) * sin(Math.PI * x);
    const angle = t + 0.17 * sin(t) * (x - 0.39);
    return project(
      115 * x * cos(angle),
      y * 80,
      mix(z, 2 + min(i, 9 - i) * 1.54, opened) + 115 * x * sin(angle) + bend,
    );
  };
  cover(false);
  if (progress >= Math.PI / 2) cover(true);
  // The sewn leaves stay on the binding. Loose leaves lift from exactly the same crease.
  const order = Array.from({ length: sheets }, (_, k) => k).sort((i, j) => {
    const z = (i) => i * (1 - opened) + sin(turn(i)) * 42 + opened * min(i, 9 - i);
    return z(i) - z(j);
  });
  for (const i of order) {
    const angle = turn(i);
    page((x, y) => attached(i, x, y, angle), i === 4 || i === 5 || i === 9 ? i : -i - 1, 1, 0.8);
  }
  if (progress < Math.PI / 2) cover(true);
  const loose = [
    [-1, 0.042, -0.36],
    [1, 0.0, 0.53],
    [-1, 0.105, -0.17],
    [1, 0.17, -0.73],
    [-1, 0.213, 0.54],
    [1, 0.244, 0.3],
    [-1, 0.284, -0.6],
    [1, 0.309, 0.13],
  ];
  for (let k = 0; k < loose.length; k++) {
    const [side, delay, lean] = loose[k];
    const u = clamp((p - 0.245 - delay) / (0.49 - 0.065 * delay));
    if (u === 0 || u === 1) continue;
    const lifted = ramp(u, 0, 0.23),
      drift = u * u * (1.62 - 0.62 * u);
    const a = side < 0 ? 5 : 4;
    const base = turn(a);
    const flutter = sin(TAU * u + k * 0.62);
    const angle = mix(base, Math.PI * 0.5 + 0.53 * side * flutter, ramp(u, 0, 0.58));
    const twist = side * (lean * 1.2 + 0.78 * flutter) * sin(Math.PI * u);
    const size = 1 + 0.61 * drift;
    const dx = side * (17 * u + (305 + 63 * (k % 3)) * drift);
    const dy = -(153 + 22 * (k % 3)) * sin(u * 2.1) + lean * 142 * drift + fall * 0.04;
    const pt = (x, y) => {
      const resting = attached(a, x, y, base);
      const bend = sin((x * 1.4 + y * 0.46) * Math.PI + 5 * u + k) * 18;
      const [sx, sy] = rotate2(
        109 * x * cos(angle) + bend * 0.59,
        y * 65 - 68 * x * sin(angle) + bend,
        twist,
      );
      const X = mix(resting[0], sx * size, lifted);
      const Y = mix(resting[1], sy * size, lifted);
      return [X + dx, Y + dy];
    };
    page(pt, k, ramp(u, 0, 0.11) * (1 - ramp(u, 0.7, 1)));
  }
}

function film(c, { pointer, signal, tone, f, theta, p }) {
  const count = 16,
    per = 6;
  const wind = ramp(p, 0.012, 0.45);
  const turn = f * 0.23 + theta * TAU;
  const lead = 1.43 + turn,
    delta = (TAU * 1.27) / count;
  const focus = min(
    12,
    max(
      4,
      Math.round(
        (Math.PI / 2 + Math.round((lead + 8 * delta - Math.PI / 2) / TAU) * TAU - lead) / delta - 0.5,
      ),
    ),
  );
  const tangent = (focus + 0.5) * delta + lead;
  const phase = Math.atan2(-cos(tangent), sin(tangent));
  const fold = 1 - wind;
  const pitch = mix(0.32 + 0.12 * sin(f * 0.48) + 0.12 * pointer.x, -Math.PI / 2, ramp(p, 0, 0.453));
  const run = 3 - ramp(p, 0.37, 0.52) - ramp(p, 0.53, 0.655) - ramp(p, 0.66, 0.775);
  const advance = run * wind;
  const leader = ramp(p, 0.32, 0.46) * (1 - ramp(p, 0.77, 0.94));
  const fade = ramp(p, 0.285, 0.405);
  const face = (u, y) => {
    const q = u / count,
      dist = u - focus - 0.5;
    const a = dist * delta + phase;
    // Keep the arc length along the film while its winding radius grows.
    const t = a * fold;
    const z = cos(t);
    const r = 82 + 7 * sin(q * TAU + f * 0.38) * fold;
    const sc = 1 + z * 0.083 * fold;
    const x = (-r * (abs(t) < 1e-6 ? a : sin(t) / fold) + wind * r * phase - 6 * y * fold) * sc;
    const h =
      fold * ((q - 0.5) * 154 + z * 25 + 5 * sin((t + Math.PI / 2) * 2)) * sc + y * mix(54 * sc, 93, wind);
    const [X, Y] = rotate2(x, h, pitch);
    return [X, Y + advance * 82 * delta, z];
  };
  // Fit the changing silhouette without resizing the link or moving its label.
  if (p < 0.25) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i <= count * per; i++)
      for (const edge of [-0.54, 0.54]) {
        const [x, y] = face(i / per, edge);
        x0 = min(x0, x);
        x1 = max(x1, x);
        y0 = min(y0, y);
        y1 = max(y1, y);
      }
    const hold = 1 - ramp(p, 0, 0.25);
    const s = mix(1, min(1, 245 / max(x1 - x0, y1 - y0)), hold);
    c.scale(s, s);
    c.translate(-hold * 0.5 * (x1 + x0), -hold * 0.5 * (y1 + y0));
  }
  const strip = [];
  for (let k = 0; k < count; k++)
    for (let d = 0; d < per; d++) {
      const u = k + d / per;
      strip.push({ k, d, u, z: face(u + 0.5 / per, 0)[2] });
    }
  strip.sort((a, b) => a.z - b.z);
  const step = 82 * delta;
  for (const { k, d, u, z } of strip) {
    const q = u + 1 / per;
    const quad = (a, b, y0, y1, col, width) => {
      path(c, [face(a, y0), face(b, y0), face(b, y1), face(a, y1)], col, col, width);
    };
    const level = mix(0.45 + 0.52 * (z + 1) * 0.5, 0.22, wind);
    const fog = tone(0.03);
    const rail = tone(level);
    const rim = tone(0.93);
    quad(u, q, -0.54, 0.54, rail, 0.7);
    const hole = tone(mix(0.045, 0.98, fade));
    quad(u + 0.026, q - 0.026, -0.498, -0.404, hole, 0.2);
    quad(u + 0.026, q - 0.026, 0.404, 0.498, hole, 0.2);
    const margin = mix(0.053, 0.027, wind);
    quad(max(u, k + margin), min(q, k + 1 - margin), -0.35, 0.35, fog, 0.65);
    for (let edge of [-0.54, 0.54]) segment(c, face(u, edge), face(q, edge), rim, 0.71);
    if (d === 0) segment(c, face(k, -0.54), face(k, 0.54), tone(0.11), 0.62);
    if (d === 3 && k % 4 === 1 && wind < 0.94) {
      path(c, [face(k + 0.65, -0.13), face(k + 0.65, 0.13), face(k + 0.34, 0)], tone(0.96, 1 - wind));
    }
  }
  if (leader < 0.001) return;
  for (let n = 0; n <= 3; n++) {
    c.save();
    const xy = face(focus + 0.5 - n, 0);
    c.translate(xy[0], xy[1]);
    c.rotate(pitch + Math.PI / 2);
    c.globalAlpha *= leader;
    c.beginPath();
    c.rect(-31.8, -step * 0.455, 63.6, step * 0.91);
    c.clip();
    c.strokeStyle = tone(0.65);
    c.lineWidth = 0.29;
    const shade = clamp((p - 0.28 - 0.121 * (3 - n)) / 0.27);
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 43, -Math.PI * 0.5, -Math.PI * 0.5 + shade * TAU);
    c.closePath();
    c.fillStyle = tone(0.18, 0.62);
    c.fill();
    segment(c, [-32, 0], [32, 0], tone(0.58), 0.24);
    segment(c, [0, -20], [0, 20], tone(0.58), 0.24);
    for (const r of [14.1, 16]) {
      c.beginPath();
      c.arc(0, 0, r, 0, TAU);
      c.stroke();
    }
    if (n) {
      c.font = '600 25px Arial';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = tone(0.96);
      c.fillText(String(n), 0, 1);
    } else {
      c.lineWidth = 0.45;
      c.strokeStyle = signal(0.91);
      c.strokeRect(-27, -15.15, 54, 30.3);
      c.font = 'bold 4.8px Consolas';
      c.fillStyle = tone(0.96);
      c.textAlign = 'center';
      c.globalAlpha *= 1 - ramp(p, 0.773, 0.858);
      c.fillText('ANIME', 0, 1.48);
    }
    c.restore();
  }
}

function helix(c, { pointer, signal, tone, flat, burst, theta, f, amp, p }) {
  const t = f * 0.56 + theta * TAU;
  const pitch = 0.58 + 0.15 * cos(0.45 * f) + 0.13 * pointer.y;
  const axis = -0.62 + 0.13 * sin(0.45 * f) + 0.26 * pointer.x;
  const N = 200,
    K = 10;
  const strip = (j) => {
    const ratio = j / N,
      u = ratio * TAU;
    const m = 2.5 * u + t + 0.55 + 0.2 * sin(u * 3 - f * 0.85);
    const a = cos(u),
      b = sin(u);
    const R = 81 + 6 * cos(3 * u - 0.43 * f) + 2 * amp * sin(6 * u);
    const ax = 0.95 * R * a,
      ay = R * b,
      az = 13 * sin(u * 2 - 0.56 * f);
    const cam = (r, h) => {
      const x = ax + a * r,
        y = ay + b * r,
        z = az + h;
      const yy = y * cos(pitch) - z * sin(pitch),
        zz = y * sin(pitch) + z * cos(pitch);
      const [sx, sy] = rotate2(x, yy, axis);
      return [sx * (1 + zz / 640), sy * (1 + zz / 640), zz];
    };
    const at = (side, v) => {
      const twist = m + 0.143 * v;
      const d = side * (29 + 6 * v + 2.1 * cos(m * 4 + v * 1.5));
      const r = d * cos(twist),
        h = d * sin(twist);
      const [x, y, z] = cam(r, h);
      const w = u * 2.5 + t + 0.55;
      const xr = (ratio - 0.5) * (246 + 760 * burst);
      const yr = side * ((40 + 5 * v) * sin(w + 0.17 * v + 1.3 * burst) + burst * (320 + v * 150));
      return [mix(x, xr, flat), mix(y, yr, flat), z];
    };
    const bands = [-1, 1].map((s) => Array.from({ length: K }, (_, k) => at(s, (k * 2) / (K - 1) - 1)));
    return { bands, z: cam(0, 0)[2], u };
  };
  const sections = Array.from({ length: N + 1 }, (_, i) => strip(i));
  const lines = [];
  for (let i = 0; i < N; i++) {
    const a = sections[i],
      b = sections[i + 1],
      u = a.u;
    if (i % 2 === 0) {
      const d = (0.42 + 0.25 * cos(u * 4 - t)) * clamp((a.z + 144) / 176);
      const start = a.bands[0][2],
        end = a.bands[1][2];
      lines.push({
        z: a.z - 0.2,
        draw() {
          const strength = 1 - ramp(p, 0.38, 0.62);
          segment(c, start, end, tone(0.84, strength * (0.48 + d * 0.46)), 0.95);
          if (i % 4 === 0) {
            const w = 1.28;
            c.fillStyle = tone(0.97, strength);
            for (const x of [start, end]) c.fillRect(x[0] - w, x[1] - w, w * 2, w * 2);
          }
        },
      });
    }
    for (let k = 0; k < 2; k++) {
      const v = a.bands[k],
        w = b.bands[k],
        z = v[4][2];
      lines.push({
        z,
        draw() {
          const h = 0.34 + 0.6 * clamp((z + 93) / 163);
          const sweep = (1 + cos(4 * u - t * 2 + k * Math.PI)) * 0.5;
          const lightness = min(1, h + 0.27 * sweep * sweep);
          path(c, [v[0], v.at(-1), w.at(-1), w[0]], tone(0.025), tone(0.025), 0.7);
          for (let l = 0; l < K; l++) {
            const pole = l === 0 || l === K - 1;
            const col =
              flat > 0.5 && l === 3
                ? signal()
                : tone(pole ? min(1, h + 0.25) : lightness * (0.66 + 0.32 * cos(l * 1.17 + u * 5)));
            segment(c, v[l], w[l], col, pole ? 1.33 : 0.92);
          }
        },
      });
    }
  }
  lines.sort((a, b) => a.z - b.z);
  lines.forEach((l) => l.draw());
}
const add3 = (a, b) => a.map((x, i) => x + b[i]);
const sub3 = (a, b) => a.map((x, i) => x - b[i]);
const mul3 = (a, n) => a.map((x) => x * n);
const dot3 = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const cross3 = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const unit3 = (a) => mul3(a, 1 / Math.hypot(...a));
const avg3 = (poly) => mul3(poly.reduce(add3, [0, 0, 0]), 1 / poly.length);
function polyhedra() {
  const g = (1 + sqrt(5)) / 2,
    V = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) V.push([0, a, b], [a, b, 0], [b, 0, a]);
  const verts = V.map(unit3);
  const near = V.map((v) =>
    V.map((w, j) => (Math.abs(Math.hypot(...sub3(v, w)) - 2) < 0.001 ? j : -1)).filter((j) => j >= 0),
  );
  function ordered(v, R) {
    const X = unit3(cross3(v, [0.1, 0.75, 0.68])),
      Y = cross3(v, X);
    const angle = (j) => Math.atan2(dot3(Y, verts[j]), dot3(X, verts[j]));
    return R.slice().sort((a, b) => angle(a) - angle(b));
  }
  const third = (u, v) => unit3(add3(mul3(verts[u], 2), verts[v]));
  const pentagons = verts.map((v, i) => ordered(v, near[i]).map((j) => third(i, j)));
  const hex = [],
    tri = [];
  for (const [a, row] of near.entries())
    for (let b of row)
      for (let c of row) {
        if (a < b && b < c && near[b].includes(c)) {
          hex.push([third(a, b), third(b, a), third(b, c), third(c, b), third(c, a), third(a, c)]);
          tri.push([verts[a], verts[b], verts[c]]);
        }
      }
  const dual = verts.map((v) => {
    const center = tri.filter((face) => face.includes(v)).map((face) => unit3(avg3(face)));
    const x = unit3(cross3(v, [0, 0.75, 0.62])),
      y = cross3(v, x);
    const angle = (p) => Math.atan2(dot3(p, y), dot3(p, x));
    return center.sort((a, b) => angle(a) - angle(b));
  });
  return [[...pentagons, ...hex], dual, tri];
}
const shells = polyhedra();
// Adjacent polygons share one stroke. Imperfections stay attached to the same edge.
const wires = shells.map((faces, l) => {
  const table = new Map(),
    rand = random(1739 + 641 * l);
  const key = (v) => v.map((x) => Math.round(x * 1e4)).join(',');
  faces.forEach((face, i) =>
    face.forEach((a, j) => {
      const b = face[(j + 1) % face.length],
        k = [key(a), key(b)].sort().join('|');
      if (!table.has(k)) {
        const weak = rand() < 0.25;
        table.set(k, {
          a,
          b,
          faces: [],
          phase: TAU * rand(),
          weight: 0.83 + 0.43 * rand(),
          weak,
          center: 0.24 + 0.52 * rand(),
          fade: weak ? 0.06 : rand() < 0.5 ? 0.36 : 0.92,
          length: 0.12 + 0.2 * rand(),
          trace: rand() < 0.23 ? rand() - 0.5 : 0,
        });
      }
      table.get(k).faces.push(i);
    }),
  );
  return [...table.values()];
});

function sphere(c, { pointer, signal, phone, tone, theta, f, p }) {
  const spin = [0.24, -0.48, 0.73];
  // The eye advances through the openings in the three shells in sequence.
  const approach = ramp(p, 0.18, 0.59);
  const through = ramp(p, 0.44, 0.99);
  const eye = mix(812, 151, approach) - 135 * through;
  const lens = mix(812, 208, approach) - 84 * through;
  for (let l = 2; l >= 0; l--) {
    const faces = shells[l];
    const R = [111, 76, 46][l];
    const yaw = f * spin[l] + [0.28, 1.84, 0.65][l] + [0.61, -0.95, 1.3][l] * theta * TAU + 0.16 * pointer.x;
    const pitch =
      [0.35, 0.65, 1.13][l] + sin(0.33 * f + l) * 0.14 + theta * [0.43, -0.33, 0.91][l] + pointer.y * 0.09;
    const roll = l * 0.55 + 0.19 * sin(0.31 * f) + theta * [0.48, -0.81, 0.59][l];
    const pose = ([x, y, z]) => {
      const [u, v] = rotate2(x, z, yaw);
      const [Y, Z] = rotate2(y, v, pitch);
      return [...rotate2(u, Y, roll), Z];
    };
    const current = faces.map((face) => face.map(pose));
    // Lock onto the nearest forward-facing opening, preserving the shell's rotation.
    const candidates = current
      .map((poly, i) => ({ i, n: unit3(avg3(poly)) }))
      .filter(({ i }) => l !== 0 || i >= 12);
    const target = candidates.reduce((a, b) => (a.n[2] > b.n[2] ? a : b));
    const normal = target.n;
    const axis = [normal[1], -normal[0], 0];
    const D = Math.hypot(...axis);
    const K = D > 1e-6 ? mul3(axis, 1 / D) : [0, 1, 0];
    const align = ramp(p, 0.035 * l, 0.412 + 0.078 * l);
    const angle = Math.acos(min(1, normal[2])) * align;
    const turn = [1.03, -1.43, 1.82][l] * ramp(p, 0, 0.5 + 0.101 * l);
    const aligned = (v) => {
      const A = add3(
        add3(mul3(v, cos(angle)), mul3(cross3(K, v), sin(angle))),
        mul3(K, dot3(v, K) * (1 - cos(angle))),
      );
      return [...rotate2(A[0], A[1], turn), A[2]];
    };
    const frontDepth = Math.hypot(...avg3(current[target.i])) * R;
    const shellAlpha = ramp(eye - frontDepth, 0.8, 5.8);
    if (!shellAlpha) continue;
    const project = ([x, y, z]) => {
      const k = (R * lens) / max(1.25, eye - z * R);
      return [x * k, y * k];
    };
    const front = ramp(p, 0.18 + l * 0.09, 0.45 + l * 0.09);
    const strokeScale = min(2.25, sqrt(lens / max(6, eye - frontDepth)));
    for (const w of wires[l]) {
      const a = aligned(pose(w.a)),
        b = aligned(pose(w.b));
      const d = 0.5 * (a[2] + b[2]);
      const lit = ramp(d, -0.34, 0.58);
      const presence = mix(0.25 * (1 - ramp(p, 0.32, 0.58)), 1, lit);
      if (presence < 0.015) continue;
      const X = project(a),
        Y = project(b);
      const dx = Y[0] - X[0],
        dy = Y[1] - X[1],
        len = Math.hypot(dx, dy);
      if (len < 0.08) continue;
      const at = (t) => [X[0] + dx * t, X[1] + dy * t];
      const lock = w.faces.includes(target.i) ? front : 0;
      const shimmer = 0.5 + 0.5 * cos(f * 0.86 + w.phase + theta * TAU + 0.71 * a[0] + 0.54 * b[1]);
      const alpha = shellAlpha * mix(presence * (0.84 + 0.16 * shimmer) * (w.weak ? 0.72 : 1), 1, lock);
      const width =
        [1.22, 1.09, 1.04][l] * w.weight * strokeScale * (1 + (phone ? 0.68 : 0.32) * (1 - ramp(p, 0, 0.34)));
      const ink = (v) => tone(1, v * alpha);
      const dip = mix(w.fade, 0.9, lock);
      const middle = w.center + 0.048 * (shimmer - 0.5);
      const g = c.createLinearGradient(...X, ...Y);
      g.addColorStop(0, ink(0.98));
      g.addColorStop(max(0.04, middle - w.length), ink(0.85 + 0.15 * shimmer));
      g.addColorStop(middle, ink(dip));
      g.addColorStop(min(0.96, middle + w.length), ink(0.96));
      g.addColorStop(1, ink(0.82 + 0.15 * shimmer));
      segment(c, X, Y, g, width);
      if (w.trace && lit > 0.45 && len > 6) {
        const q = (w.trace * 5.8 * strokeScale) / len;
        const echo = (t) => {
          const [x, y] = at(t);
          return [x - dy * q, y + dx * q];
        };
        segment(
          c,
          echo(0.06),
          echo(w.center + 0.11),
          ink(0.46 * ramp(lit, 0.45, 0.88) * (1 - lock)),
          0.64 * width,
        );
      }
      if (lock > 0) {
        const reach = ramp(lock, 0, 0.95);
        segment(c, X, at(reach), signal(lock * shellAlpha), width * 1.21);
      }
    }
  }
}
