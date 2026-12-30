import { clamp, mix, ramp, surface } from './canvas.js';
import { segments, stride } from './heat.js';

const waveStart = 105, waveEnd = 195;
const ringStart = 640, ringEnd = 760;

// At the join, both velocity and acceleration come entirely from the moving field.
export function waveProgress(time) {
  const t = clamp((time - 160) / (ringStart - 160));
  return 1 - (1 - t) ** 3 * (1 + 3 * t);
}

// Sample the actual SVG once, including its viewBox, mobile layout and each rotated copy.
function wavePaths(svg, rows, samples) {
  const curve = svg.querySelector('#startup-contour');
  const length = curve.getTotalLength();
  const points = Array.from({ length: samples + 1 }, (_, i) => curve.getPointAtLength(length * i / samples));
  const copies = svg.querySelectorAll('g use');
  const trace = svg.querySelector('.startup-trace');
  return Array.from({ length: rows + 1 }, (_, j) => {
    const line = j === rows ? trace : copies[Math.round(j * (copies.length - 1) / (rows - 1))];
    const m = line.getScreenCTM();
    const xy = new Float32Array(points.length * 2);
    points.forEach(({ x, y }, i) => {
      xy[i * 2] = m.a * x + m.c * y + m.e;
      xy[i * 2 + 1] = m.b * x + m.d * y + m.f;
    });
    return xy;
  });
}

function createWaveMorph(panel, field, svg, { sheet, centerX, centerY, radius }) {
  const bounds = field.getBoundingClientRect();
  const cx = bounds.left + centerX, cy = bounds.top + centerY;
  const box = svg.getBoundingClientRect();
  const scale = box.width / svg.viewBox.baseVal.width;
  const trace = getComputedStyle(svg.querySelector('.startup-trace'));
  const dash = parseFloat(trace.strokeDashoffset);
  const tones = [getComputedStyle(svg).color, trace.stroke];
  // Keep the bends within a fraction of a pixel of the full-resolution contour.
  const step = sheet.rows > 16 ? 2 : 4;
  const samples = segments / step;
  const paths = wavePaths(svg, sheet.rows, samples);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const w = panel.clientWidth, h = panel.clientHeight;
  const ctx = surface(canvas, w, h, Math.min(devicePixelRatio, 1.5));
  svg.after(canvas);
  ctx.lineJoin = 'round';

  return (time) => {
    canvas.style.opacity = ramp(time, waveStart, waveEnd) * (1 - ramp(time, ringStart, ringEnd));
    if (time >= ringEnd) return;
    const p = waveProgress(time);
    const left = mix(box.left, cx - radius * 1.35, p);
    const right = mix(box.right, cx + radius * 1.35, p);
    ctx.clearRect(0, 0, w, h);
    const colors = tones.map(tone => {
      const ink = ctx.createLinearGradient(left, 0, right, 0);
      ink.addColorStop(0, 'transparent');
      ink.addColorStop(mix(.25, .05, p), tone);
      ink.addColorStop(mix(.66, .95, p), tone);
      ink.addColorStop(1, 'transparent');
      return ink;
    });
    ctx.globalAlpha = mix(.18, .3, p);
    ctx.lineWidth = mix(scale, 1, p);
    ctx.strokeStyle = colors[0];
    ctx.setLineDash([]);
    for (let j = 0; j <= sheet.rows; j++) {
      if (j === sheet.rows) {
        ctx.strokeStyle = colors[1];
        ctx.lineWidth *= 1.5;
        ctx.globalAlpha = .72;
        ctx.setLineDash([scale * (72 + 490 * p), scale * 490 * (1 - p)]);
        ctx.lineDashOffset = scale * (dash - time * 562 / 2400);
      }
      const xy = paths[j];
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        // The open ends meet on the left of the current contour.
        const k = j * stride + (segments / 2 + i * step) % segments;
        const x = mix(xy[2 * i], cx + sheet.x[k] * radius, p);
        const y = mix(xy[2 * i + 1], cy + sheet.y[k] * radius, p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  };
}

export function revealHome(panel, home, contours, signal, close) {
  const logo = panel.querySelector('.startup-brand strong');
  const title = home.querySelector('.home-intro h1');
  const field = home.querySelector('.home-field');
  const svg = panel.querySelector('.startup-field');
  const from = logo.getBoundingClientRect(), to = title.getBoundingClientRect();
  const dx = to.left - from.left;
  const dy = to.top - from.top + (to.height - from.height) / 2;
  const scale = to.height / from.height;
  const draw = createWaveMorph(panel, field, svg, contours);
  const animations = [];
  signal.addEventListener('abort', () => {
    for (const animation of animations) animation.cancel();
  }, { once: true });

  function animate(element, frames, start, end) {
    const animation = element.animate(frames, {
      delay: start, duration: end - start, easing: 'ease-in-out', fill: 'both',
    });
    animations.push(animation);
    return animation;
  }
  const fadeIn = [{ opacity: 0 }, {}], fadeOut = [{}, { opacity: 0 }];
  // The moving wordmark replaces the title until both occupy the same pixels.
  const clock = animate(title, fadeIn, 665, 800);
  clock.onfinish = close;
  animate(logo, [{}, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }], 125, 665);
  animate(logo, fadeOut, 722, 800);
  animate(panel.querySelector('.startup-brand div'), fadeOut, 95, 245);
  animate(panel.querySelector('.startup-track'), fadeOut, 205, 340);
  animate(svg, fadeOut, waveStart, waveEnd);
  animate(field, fadeIn, ringStart, ringEnd);
  for (const el of home.querySelectorAll('.home-intro > :not(h1), .home-scroll')) {
    animate(el, fadeIn, 493, 710);
  }
  // Start away from the traveling title. Leave the links' positioning transforms intact.
  const delays = { film: 420, sphere: 458, helix: 496, book: 534 };
  for (const link of home.querySelectorAll('.home-entry')) {
    const start = delays[link.dataset.model];
    animate(link, [{ opacity: 0, scale: .94 }, { opacity: 1, scale: 1 }], start, start + 260);
  }
  return {
    close,
    get secondsToJoin() { return (ringStart - clock.currentTime) / 1000; },
    draw() {
      const time = clock.currentTime;
      if (time >= waveStart) draw(time);
    },
  };
}
