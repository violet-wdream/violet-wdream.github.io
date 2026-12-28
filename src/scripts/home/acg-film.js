import { accent, mix, ramp, surface, TAU } from './canvas.js';

const ink = '#141414';
const paper = '#f4f6f8';
const paths = new Map();

// Cache only the fixed ink contours. Moving parts use the canvas transform.
function shape(c, d, fill = ink, stroke, width = 1) {
  if (!paths.has(d)) paths.set(d, new Path2D(d));
  const path = paths.get(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(path);
  }
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke(path);
  }
}

function dot(c, x, y, r, fill) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

// Native pixel coordinates from the supplied cat.webp. The pastry, head,
// tail, paws and rainbow move on separate beats of the same running cycle.
function nyanCat(c, p, signal) {
  const tick = Math.floor(p * 16);
  const bob = [0, -1, -1, 0, 1, 1][tick % 6];
  c.fillStyle = '#292a2d';
  c.fillRect(-180, -108, 360, 216);
  c.scale(6, 6);
  for (let i = 0; i < 22; i++) {
    const x = (i * 17 + 60 - tick * 2) % 60 - 30;
    const y = i * 13 % 36 - 18;
    c.fillStyle = i % 3 ? paper : signal;
    if ((tick + i) % 6 < 2) {
      c.fillRect(x - 1, y, 3, 1);
      c.fillRect(x, y - 1, 1, 3);
    } else c.fillRect(x, y, 1, 1);
  }
  c.translate(-15 + Math.floor(12 * p), -9);
  const rainbow = ['#fe0000', '#ff9000', '#f8ff01', '#1bbf20', '#549eff', '#6c0aff'];
  for (let x = -24; x < 2; x++) {
    const y = [0, 1, 1, 0, -1, -1][Math.floor((x + 24 + tick * 2) / 3) % 6];
    for (let j = 0; j < rainbow.length; j++) {
      c.fillStyle = rainbow[j];
      c.fillRect(x, y + 1 + 3 * j, 1.04, 3.04);
    }
  }
  c.translate(0, bob);
  c.save();
  c.translate(0, 11);
  c.scale(1, tick % 6 < 3 ? 1 : -1);
  shape(c, 'M1 2H-2V1H-4V0H-5V-1H-6V-3H-5V-4H-3V-3H-2V-2H1Z');
  shape(c, 'M1 1H-2V0H-4V-1H-5V-3H-3V-1H1Z', '#828282');
  c.restore();
  for (const x of [1, 6, 14, 19]) {
    const step = [0, 1, 1, 0, -1, -1][(tick + (x % 2 ? 0 : 3)) % 6];
    c.fillStyle = ink;
    c.fillRect(x + step - 2, 15, 5, 5 + Number(step > 0));
    c.fillStyle = '#828282';
    c.fillRect(x + step - 1, 17, 3, 2 + Number(step > 0));
  }
  shape(c, 'M0 2H1V1H2V0H19V1H20V2H21V15H20V16H19V17H2V16H1V15H0Z');
  shape(c, 'M1 2H2V1H19V2H20V15H19V16H2V15H1Z', '#fff8b4');
  shape(c, 'M2 4H3V3H4V2H17V3H18V4H19V13H18V14H17V15H4V14H3V13H2Z', '#ffb3f3');
  c.fillStyle = '#ed00fe';
  for (const [x,y] of [[4,4],[9,3],[12,3],[8,7],[5,9],[9,10],[3,11],[7,13],[4,14]]) c.fillRect(x,y,1,1);
  c.translate(10, 4 + Number(tick % 6 === 3));
  shape(c, 'M2 0H4V1H5V2H6V3H10V2H11V1H12V0H14V1H15V5H16V10H15V11H14V12H13V13H3V12H2V11H1V10H0V5H1V1H2Z');
  shape(c, 'M2 1H4V2H5V3H6V4H10V3H11V2H12V1H14V5H15V10H14V11H13V12H3V11H2V10H1V5H2Z', '#828282');
  shape(c, 'M4 6H6V8H4Z M11 6H13V8H11Z M9 7H10V8H9Z M5 9H6V10H8V9H9V10H11V9H12V11H5Z');
  shape(c, 'M4 6H5V7H4Z M11 6H12V7H11Z', paper);
  shape(c, 'M2 8H4V10H2Z M13 8H15V10H13Z', '#ff8a8a');
}

let screenTone;
function dots(c) {
  if (!screenTone) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 20;
    const pen = tile.getContext('2d');
    dot(pen, 5, 5, 3.4, ink);
    dot(pen, 15, 15, 3.4, ink);
    screenTone = c.createPattern(tile, 'repeat');
    screenTone.setTransform(new DOMMatrix().scale(0.31));
  }
  return screenTone;
}

// Ink and screen tone are fixed to the page while the eyelids move.

function iris(c, signal) {
  c.translate(0, -8);
  dot(c, 0, 0, 59, ink);
  dot(c, 0, 0, 52, signal);
  c.beginPath();
  for (let i = 0; i < 101; i++) {
    const a = (i / 101) * TAU;
    const r = 35 + 13 * Math.sin(i * 17);
    c.moveTo(53 * Math.cos(a), 53 * Math.sin(a));
    c.lineTo(r * Math.cos(a + 0.02), r * Math.sin(a + 0.02));
    c.lineTo(53 * Math.cos(a + 0.035), 53 * Math.sin(a + 0.035));
  }
  c.fillStyle = ink;
  c.fill();
  shape(c, 'M-54 -4 Q0 -34 54 -2 Q34 -78 -11 -55 Q-54 -48 -54 -4Z');
  dot(c, 0, -1, 30, ink);
  dot(c, -25, -8, 11, paper);
  dot(c, -36, 5, 4, paper);
  shape(c, 'M20 -5 Q22 11 35 13 Q22 15 20 31 Q18 15 5 13 Q18 11 20 -5', paper);
  dot(c, 32, 26, 3, paper);
}

// Comics: the upper lid closes over a stationary iris, rests, then reopens.
function eye(c, p, signal) {
  c.fillStyle = paper;
  c.fillRect(-180, -108, 360, 216);
  c.scale(1.16, 1.16);
  const tone = dots(c);
  shape(c, 'M-400 -400 H400 V-16 Q100 -120 -80 -46 L-400 90Z M-400 400 V-42 Q-70 137 134 26 L400 -72 V400Z', tone);
  c.rotate(-0.085);
  const blink = ramp(p, 0.51, 0.575) * (1 - ramp(p, 0.605, 0.695));
  const corner = mix(-25, 13, blink);
  const lowerX = mix(26, 0, blink);
  const lowerY = mix(100, 61, blink);
  const lid = new Path2D();
  lid.moveTo(-115, 26);
  lid.quadraticCurveTo(mix(-18, 0, blink), mix(-78, 61, blink), 102, corner);
  if (blink < 1) {
    const opening = new Path2D(lid);
    opening.quadraticCurveTo(lowerX, lowerY, -115, 26);
    c.save();
    c.fillStyle = paper;
    c.fill(opening);
    c.clip(opening);
    iris(c, signal);
    c.restore();
  }
  // The lash follows the same edge as the clipping path, including at full closure.
  lid.lineTo(83, mix(4, 34, blink));
  lid.lineTo(102, mix(-15, 25, blink));
  lid.lineTo(140, mix(-52, 8, blink));
  lid.lineTo(110, mix(-46, 13, blink));
  lid.lineTo(126, mix(-62, 1, blink));
  lid.lineTo(86, mix(-53, 11, blink));
  lid.quadraticCurveTo(mix(-56, -16, blink), mix(-78, 46, blink), -115, 26);
  lid.moveTo(102, corner);
  lid.quadraticCurveTo(lowerX, lowerY, -115, 26);
  lid.quadraticCurveTo(lowerX, lowerY + 6, 102, corner);
  c.fillStyle = ink;
  c.fill(lid);
  c.save();
  c.translate(0, 61 * blink);
  shape(c, 'M89 -46 L126 -76 L102 -45');
  c.restore();
  shape(c, 'M-89 -25 Q-14 -92 100 -66 Q-13 -83 -89 -25');
  for (let i = 0; i < 9; i++) {
    c.save();
    c.translate(48 + i * 5, 61 - i * 2);
    shape(c, 'M0 0 L-12 19 L2 1');
    c.restore();
  }
  // Cropped bangs and brush strokes frame the eye.
  shape(c, 'M-300 -320 H300 V-36 L102 100 Q158 28 160 -88 L68 -50 Q127 -97 128 -157 Q64 -88 -63 -78 L-27 -103 Q-108 -87 -129 9 L-137 -36 L-300 230Z');
  shape(c, 'M-185 72 Q-149 -114 -40 -145 Q-124 -88 -185 72 M-63 -115 Q36 -122 95 -167 Q59 -126 -63 -115 M113 -77 L183 -179 L132 -82Z', paper);
  shape(c, 'M-200 -88 L-86 -140 Q-103 -80 -153 130 L-139 18 L-200 120 M-169 238 L-93 129 L-123 216 L-36 139 L-97 260Z');
}

// Each material has a sunlit top, a left face and a shaded right face.
const turf = ['#a3d761', '#ba8250', '#865337'];
const stream = ['#58cbea', '#41acd6', '#2589c0'];
const trunk = ['#cd9457', '#985f37', '#623f2f'];
const leaves = ['#6dc651', '#489b4a', '#28714a'];
const crown = ['#a9e55c', '#70bd42', '#42924a'];

function island(c, p) {
  c.fillStyle = '#91d5ef';
  c.fillRect(-180, -108, 360, 216);
  const tone = dots(c);
  function block(x, y, r, depth, material = turf) {
    const [top, left, right] = material;
    const d = r * 0.46;
    function face(points, color, shade = false) {
      c.beginPath();
      c.moveTo(x + points[0], y + points[1]);
      for (let i = 2; i < points.length; i += 2) c.lineTo(x + points[i], y + points[i + 1]);
      c.closePath();
      c.fillStyle = color;
      c.fill();
      if (shade) {
        c.save();
        c.globalAlpha = 0.2;
        c.fillStyle = tone;
        c.fill();
        c.restore();
      }
      c.strokeStyle = '#283e38';
      c.lineWidth = 1.1;
      c.stroke();
    }
    face([-r, 0, 0, d, 0, d + depth, -r, depth], left, true);
    face([0, d, r, 0, r, depth, 0, d + depth], right);
    if (material === turf) {
      const cap = r * 0.2;
      face([-r, 0, 0, d, 0, d + cap, -r, cap], '#74ae43');
      face([0, d, r, 0, r, cap, 0, d + cap], '#558d3e');
    }
    face([-r, 0, 0, -d, r, 0, 0, d], top);
  }
  // Drifting pixel clouds and stars.
  for (let i = 0; i < 9; i++) {
    c.fillStyle = i % 3 ? '#e1f9ff' : '#fffbdc';
    const x = (i * 53 + 360 - 28 * p) % 360 - 180;
    const y = (i * 71) % 168 - 91;
    c.fillRect(x, y, 2, 2);
    if (i % 3 === 0) {
      c.fillRect(x - 3, y, 8, 2);
      c.fillRect(x, y - 3, 2, 8);
    }
  }
  c.save();
  c.translate(-38 * p, 0);
  shape(c, 'M-154 -39h12v-9h12v-7h19v9h12v7h13v5h-68Z M86 -60h18v-9h10v-7h25v9h16v7h8v6H86Z', '#fffef3');
  shape(c, 'M-154 -39h68v5h-68Z M86 -60h77v6H86Z', '#ceeaf4');
  c.restore();
  c.translate(0, 3 * Math.sin(TAU * p));
  block(-125, 27, 12, 12);
  block(123, -12, 16, 16);
  block(121, 55, 8, 8);
  // A stepped island with a stream running over the front edge.
  const heights = [[2, 2, 1, 0], [2, 1, 0, 0], [1, 1, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const rise = heights[i][j] * 14;
      const material = i >= 2 && j === 2 ? stream : turf;
      block(26 * (i - j), 12 * (i + j) - 15 - rise, 26, 24 + rise, material);
    }
  }
  c.save();
  c.transform(1, -0.46, 0, 1, 28, 56);
  c.fillStyle = stream[1];
  c.fillRect(0, 0, 22, 45);
  c.fillStyle = stream[0];
  c.fillRect(2, 0, 5, 45);
  c.fillRect(14, 0, 3, 45);
  c.fillStyle = '#ecffff';
  for (let i = 0; i < 5; i++) {
    const y = (p * 124 + 13 * i) % 55;
    c.fillRect(i * 4, y, 3, 5);
    c.fillRect(i * 4, 45, 3, (i % 3) * 3);
  }
  c.restore();
  // Trunk and stepped canopy.
  block(-26, -48, 9, 46, trunk);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      block(-26 + 15 * (i - j), -61 + 7 * (i + j), 15, 16, leaves);
    }
  }
  block(-26, -72, 26, 19, crown);
  for (const [x, y] of [[-52, 22], [54, 1], [1, 57]]) {
    c.fillStyle = '#39713a';
    c.fillRect(x, y - 9, 3, 10);
    c.fillRect(x + 4, y - 5, 3, 6);
    c.fillStyle = '#fff1af';
    c.fillRect(x - 1, y - 12, 5, 5);
  }
}

const scenes = [nyanCat, eye, island];

// Pick once per navigation. Adjacent exposures are dim, still poses of
// the same subject. Only the frame locked between the brackets animates.
export function createFilm(width, height, light) {
  const scene = scenes[Math.floor(Math.random() * scenes.length)];
  const signal = accent(light);
  let layer;
  return (ctx, p) => {
    const opacity = ramp(p, 0.17, 0.34);
    if (!opacity) return;
    // Composite once during the dissolve, then draw directly to the screen.
    if (opacity < 1) {
      layer ??= surface(document.createElement('canvas'), width, height);
      layer.clearRect(0, 0, width, height);
    } else layer = null;
    const pen = layer ?? ctx;
    pen.save();
    pen.translate(width / 2, height / 2);
    drawStrip(pen, width, height, p, signal, scene);
    pen.restore();
    if (layer) {
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.drawImage(layer.canvas, 0, 0, width, height);
      ctx.restore();
    }
  };
}

function drawStrip(c, width, height, p, signal, scene) {
  const stop = ramp(p, 0.205, 0.55);
  const focus = ramp(p, 0.36, 0.56);
  const push = ramp(p, 0.69, 0.94);
  const wide = Math.min(width * (width < height ? 0.84 : 0.56), height * 1.04);
  const cover = Math.min(wide * 2.4, Math.max(width, height / 0.6));
  const size = mix(wide * mix(0.47, 1, ramp(p, 0.18, 0.47)), cover, push);
  const h = size * 0.6, pad = h * 0.175, span = size * 1.055;
  const length = width + h;
  c.save();
  c.rotate(-0.2 * (1 - stop));
  c.fillStyle = ink;
  c.fillRect(-length, -h / 2 - pad, length * 2, h + pad * 2);
  c.fillStyle = paper;
  for (const sign of [-1, 1]) c.fillRect(-length, sign * (h / 2 + pad), length * 2, 0.8);
  const count = Math.ceil(width / span / 2) + 2;
  for (let i = -count; i <= count; i++) {
    const x = span * (i - 1.17 * (1 - stop));
    if (Math.abs(x) > (width + size) / 2 + pad) continue;
    c.save();
    c.translate(x, 0);
    for (let n = 0; n < 12; n++) {
      const left = (n - 5.5) * span / 12 - span * 0.023;
      for (const sign of [-1, 1]) {
        c.fillRect(left, sign * (h + pad) / 2 - pad * 0.23, span * 0.046, pad * 0.46);
      }
    }
    c.scale(size / 360, size / 360);
    c.beginPath();
    c.rect(-180, -108, 360, 216);
    c.clip();
    c.save();
    scene(c, i === 0 ? p : i < 0 ? 0.4 : 0.72, signal);
    c.restore();
    if (i !== 0) {
      c.fillStyle = 'rgba(0,0,0,0.60)';
      c.fillRect(-180, -108, 360, 216);
    }
    c.lineWidth = 1.6;
    c.strokeStyle = 'rgba(244,246,248,0.52)';
    c.strokeRect(-180, -108, 360, 216);
    c.restore();
  }
  c.restore();
  const gap = 4 + (1 - focus) * 26;
  const arm = Math.min(30, width * 0.04);
  c.globalAlpha = focus * (1 - push);
  c.strokeStyle = signal;
  c.lineWidth = Math.min(4, Math.max(2, width / 420));
  c.beginPath();
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x = sx * (size / 2 + gap), y = sy * (h / 2 + gap);
      c.moveTo(x - sx * arm, y);
      c.lineTo(x, y);
      c.lineTo(x, y - sy * arm);
    }
  }
  c.stroke();
}
