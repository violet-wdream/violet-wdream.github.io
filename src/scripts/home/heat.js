import { TAU, clamp, mix, ramp } from './canvas.js';

const { abs, cos, exp, max, sin, sqrt } = Math;
const sq = (x) => x * x;

// Each closed contour repeats its first point at the end of the row.
export const segments = 448;
export const stride = segments + 1;
const radians = TAU / segments;
const curlStrength = 0.22;

// Average nearby parameters rather than picking a single nearest pixel. At a fold,
// the endpoint stays on one family of contours instead of jumping across the gap.
export function contactAt({ rows, baseX, baseY, cross }, anchorX, anchorY) {
  const bearing = Math.atan2(anchorY, anchorX) / radians;
  let total = 0,
    along = 0,
    across = 0;
  for (let j = Math.round(rows * 0.21); j < rows * 0.86; j++) {
    const rowBias = 0.28 * sq(j / (rows - 1) - 0.55);
    for (let i = Math.floor(bearing - 0.56 / radians); i <= bearing + 1.35 / radians; i += 2) {
      const index = j * stride + ((i + segments) % segments);
      const distance = sq(baseX[index] - anchorX) + sq(baseY[index] - anchorY);
      const weight = exp(-43 * (distance + rowBias + 0.115 * sq((i - bearing) * radians - 0.41)));
      along += weight * i;
      across += weight * j;
      total += weight;
    }
  }
  const u = (along / total + segments) % segments,
    row = across / total;
  const k = Math.floor(u),
    j = Math.floor(row);
  const p = j * stride + k;
  const read = (data) =>
    mix(mix(data[p], data[p + 1], u - k), mix(data[p + stride], data[p + stride + 1], u - k), row - j);
  return { x: read(baseX), y: read(baseY), u, v: mix(cross[j], cross[j + 1], row - j) };
}

// Travel in both directions along the sheet. Only contours adjacent in surface
// coordinates conduct heat, even when an unrelated fold projects to the same pixel.
export function conduct(sheet, item, phone) {
  const { rows, baseX, baseY, cross, x, y, heat } = sheet;
  const { contact, age, energy } = item;
  const spread = 0.15 + 0.85 * ramp(age, 0, 0.47);
  const amplitude = energy * (phone ? 0.85 : 1);
  for (let j = 0; j <= rows; j++) {
    const dv = cross[j] - contact.v;
    if (abs(dv) > 0.33) continue;
    const band = exp(-sq(dv / 0.137));
    const proximity = 1 - ramp(abs(dv), 0.16, 0.33);
    const row = j * stride;
    for (let k = 0; k <= segments; k++) {
      const delta = k - contact.u;
      const ds = (delta - Math.round(delta / segments) * segments) * radians;
      const path = abs(ds + 0.33 * dv);
      if (path >= 1.28 * spread) continue;
      const p = row + k;
      const dx = baseX[p] - contact.x,
        dy = baseY[p] - contact.y;
      const distance = sqrt(dx * dx + dy * dy);
      if (distance >= 0.85) continue;
      const envelope =
        band * (1 - ramp(path, 0.28 * spread, 1.28 * spread)) * (1 - ramp(distance, 0.46, 0.85));
      const phase = 10.7 * path - age * 6.4 + dv * 14;
      const wave = envelope * 0.041 * sin(phase) * ramp(distance, 0.01, 0.09);
      const left = row + ((k + segments - 8) % segments),
        right = row + ((k + 8) % segments);
      const tx = baseX[right] - baseX[left],
        ty = baseY[right] - baseY[left];
      const offset = (amplitude * wave) / sqrt(tx * tx + ty * ty + 0.078 ** 2);
      x[p] -= ty * offset;
      y[p] += tx * offset;
      const crest = 0.72 + 1.38 * sq(0.5 + 0.5 * cos(phase + 0.63));
      const local = proximity * (1 - ramp(path, 0.8 * spread, 1.28 * spread));
      const core = 0.76 * local * exp(-105 * distance * distance);
      heat[p] = max(heat[p], energy * clamp(envelope * crest + core));

      if (distance < 0.42 * spread) {
        curl(sheet, p, dx, dy, distance, age, spread, amplitude * curlStrength * local);
      }
    }
  }
}

// Bend the inner creases without adding color or a second wave front.
// The displacement vanishes at the contact itself.
function curl({ x, y }, p, dx, dy, distance, age, spread, strength) {
  const z = 0.07 - dy;
  const plume = dx - 0.055 * sin(12 * z - 4.6 * age) * ramp(-dy, 0, 0.4);
  const mask =
    exp(-sq(plume / (0.23 + 0.06 * cos(10 * z - 4 * age))) - sq((dy + 0.09) / 0.369)) *
    (1 - ramp(distance, 0.17 * spread, 0.42 * spread));
  const phi = 16 * z - 5.7 * age + sin(dx * 8 + age * 3);
  const turn = mask * (0.83 * sin(age * 3.55 + z * 5) + 0.39 * cos(phi + dx * 4));
  const lift = (1 - exp(-210 * distance * distance)) * mask;
  x[p] += strength * (0.79 * (dx * cos(turn) - dy * sin(turn) - dx) + 0.047 * lift * sin(phi));
  y[p] +=
    strength * (0.52 * (dy * cos(turn) + dx * sin(turn) - dy) - 0.083 * lift * (0.72 + 0.28 * cos(phi)));
}
