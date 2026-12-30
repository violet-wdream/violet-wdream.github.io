import { clamp, mix, ramp, surface } from './canvas.js';
import { createFilm } from './acg-film.js';
import { layout, rippleDuration, rippleRise } from './field.js';
import { drawModel, flightSize, models } from './models.js';
import { mountSections } from './sections.js';
import { revealHome } from './startup.js';

function hoverTurn(progress) {
  const t = clamp(progress);
  return 1 - (1 - t) ** 4 * (1 + 4 * t);
}

function sizeOf(item) {
  return item.art * (item.model.scale + 0.064 * item.highlight);
}

// Draw the first transition frame at the exact position and pose of the selected miniature.
function transition(item, view, signal, preparation, navigation) {
  const { canvas, link, model, highlight } = item;
  const motion = { ...item.motion };
  const box = canvas.getBoundingClientRect();
  const overlay = document.createElement('canvas');
  overlay.className = 'home-flight';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.append(overlay);
  const { width, height } = overlay.getBoundingClientRect();
  const ctx = surface(overlay, width, height);
  const x = box.left + box.width * 0.5,
    y = box.top + box.height * 0.51;
  const start = performance.now();
  const film = model === models.film ? createFilm(width, height, view.light) : null;
  const modelEnd = film ? 0.34 : 1;
  let ready = false;
  const size = sizeOf(item);
  link.classList.add('is-flying');

  return new Promise((resolve) => {
    const tail = new AbortController();
    let id;
    let fading = false;
    function finish() {
      cancelAnimationFrame(id);
      signal.removeEventListener('abort', finish);
      tail.abort();
      link.classList.remove('is-flying');
      overlay.remove();
      resolve();
    }
    function fade() {
      if (!overlay.isConnected) document.body.append(overlay);
      // Anchor the compositor to the canvas clock, even if the first paint after swap is late.
      const now = performance.now();
      const opacity = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: Math.max(0, start + model.duration - now),
        easing: 'ease-in-out',
        fill: 'forwards',
      });
      opacity.startTime = now;
    }
    function reveal() {
      fading = true;
      overlay.style.pointerEvents = 'none';
      link.classList.remove('is-flying');
      if (!ready) return fade();

      // Release the loader, but keep drawing the same canvas after HomeOverview unmounts.
      signal.removeEventListener('abort', finish);
      const once = { once: true, signal: tail.signal };
      navigation.addEventListener('abort', finish, once);
      document.addEventListener('astro:before-preparation', finish, once);
      document.addEventListener('visibilitychange', finish, once);
      document.addEventListener('astro:after-swap', fade, once);
      resolve();
    }
    preparation.then(() => { ready = true; }, finish);
    function frame(now) {
      const progress = clamp((now - start) / model.duration);
      if (progress >= 1) return finish();
      // Give late responses a little extra time, then fade back to Home over the final 200 ms.
      if (!fading && progress >= model.reveal && (ready || model.duration * (1 - progress) <= 200)) reveal();
      overlay.style.setProperty('--veil', ramp(progress, 0, 0.28) * 82 + '%');
      ctx.clearRect(0, 0, width, height);
      // Unroll the miniature, then crossfade to the horizontal strip.
      if (progress < modelEnd) {
        // Ease the exit velocity down to zero so the geometry stays in view as it fades.
        const elapsed = Math.max(0, progress - model.reveal);
        const pose = film ? progress / modelEnd : progress - elapsed ** 2 / (2 * (1 - model.reveal));
        const center = ramp(progress, 0, film ? 0.27 : 0.42);
        ctx.save();
        ctx.translate(mix(x, width / 2, center), mix(y, height / 2, center));
        drawModel(
          ctx,
          model,
          flightSize(model, size, width, height, pose),
          mix(highlight, 1, ramp(pose, 0, 0.22)),
          motion,
          view,
          pose,
        );
        ctx.restore();
      }
      if (film) film(ctx, progress);
      id = requestAnimationFrame(frame);
    }
    signal.addEventListener('abort', finish, { once: true });
    frame(start);
  });
}

function mount(home, signal) {
  const orbit = home.querySelector('.home-orbit');
  const toggle = home.querySelector('.home-motion');
  const items = Array.from(orbit.querySelectorAll('a[data-model]'), (link) => ({
    link,
    canvas: link.querySelector('canvas'),
    model: models[link.dataset.model],
    motion: { t: 0, angle: 0, amount: 0 },
    trigger: -1,
    highlight: 0,
    age: 1,
    energy: 0,
  }));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 720px)');
  const aim = { x: 0, y: 0 };
  const view = { time: 0, phase: 0.2, phone: compact.matches, pointer: { x: 0, y: 0 }, light: false };
  let active = items.find((item) => item.model === models.sphere) ?? items[0];
  let firstFrame = true;
  let rippleStart = -Infinity, modelElapsed = 0;
  let hovered, focused;
  let field, startup,
    visible = false,
    paused = reduced.matches,
    previous = 0,
    frameId = 0,
    flight;

  function select(item, animate = true) {
    active = item;
    if (animate && !paused && view.time - item.trigger > 0.15) item.trigger = view.time;
    for (const other of items) {
      other.link.classList.toggle('is-active', other === item);
      if (paused || !animate) other.highlight = Number(other === item);
    }
    requestPaint();
  }

  function update(item, dt) {
    const { motion, model } = item;
    const heating = item === (hovered ?? focused);
    if (paused) {
      item.energy = Number(heating);
      item.age = 0.72;
      return;
    }
    item.age = view.time - item.trigger;
    const goal = heating ? ramp(item.age, 0.07, 0.24) : 0;
    item.energy = mix(item.energy, goal, 1 - Math.exp(-dt * (heating ? 28 : 9)));
    const p = item.age / model.hover;
    motion.angle += hoverTurn(p) - hoverTurn(p - dt / model.hover);
    motion.amount = Math.sin(clamp(p) * Math.PI) ** 2;
    item.highlight = mix(item.highlight, Number(active === item), 1 - Math.exp(-dt * 13));
  }

  function requestPaint() {
    if (visible && !frameId && !flight && !document.hidden && !signal.aborted) frameId = requestAnimationFrame(paint);
  }
  function paint(now) {
    frameId = 0;
    if (!field || flight || signal.aborted) return;
    const elapsed = now - previous;
    const rippling = view.time - rippleStart < rippleDuration;
    const hovering = items.some((item) => item.energy > 0.01 || view.time - item.trigger < item.model.hover);
    if (previous && !paused && elapsed < (startup || rippling || hovering ? 15 : 32)) return requestPaint();
    const dt = paused || !previous ? 0 : Math.min(0.064, elapsed / 1000);
    previous = now;
    if (!paused) {
      view.time += dt;
      view.pointer.x = mix(view.pointer.x, aim.x, 0.12);
      view.pointer.y = mix(view.pointer.y, aim.y, 0.12);
      view.phase = mix(view.phase, active.model.phase, 1 - Math.exp(-dt * 3));
    }
    view.light = document.documentElement.dataset.theme === 'light';
    for (const item of items) update(item, dt);
    // Build the crest before the ends meet, then carry its phase onto the field clock.
    const toJoin = startup?.secondsToJoin ?? 0;
    if (startup && toJoin <= rippleRise) rippleStart = view.time + toJoin - rippleRise;
    field.update(view, view.time - rippleStart);
    startup?.draw();
    if (toJoin <= 0) field.draw(view);
    // Keep the miniatures in their first pose while their links fade in.
    if (startup && !hovering) return requestPaint();
    // Only the water needs the faster cadence. Keep idle models at their usual rate.
    modelElapsed += dt;
    if (rippling && !hovering && !paused && modelElapsed < 0.032) return requestPaint();
    for (const item of items) {
      const { ctx, art, model, motion } = item;
      motion.t += modelElapsed;
      ctx.clearRect(0, 0, art, art);
      ctx.save();
      ctx.translate(art * 0.5, art * 0.51);
      drawModel(ctx, model, sizeOf(item), item.highlight, motion, view);
      ctx.restore();
    }
    modelElapsed = 0;
    if (firstFrame) {
      firstFrame = false;
      function reveal(panel, startupSignal, close) {
        startup = revealHome(panel, home, field, startupSignal, close);
        startupSignal.addEventListener('abort', () => {
          startup = undefined;
          requestPaint();
        }, { once: true });
      }
      document.dispatchEvent(new CustomEvent('home:paint', { detail: reveal }));
    }
    if (!paused) requestPaint();
  }

  let width = 0, height = 0;
  function resize() {
    const w = orbit.clientWidth, h = orbit.clientHeight;
    if (!w || !h || (width === w && height === h && view.phone === compact.matches)) return;
    startup?.close();
    width = w;
    height = h;
    view.phone = compact.matches;
    field = layout(orbit, items, view.phone);
    requestPaint();
  }
  function setPaused(value) {
    paused = value;
    if (reduced.matches) rippleStart = -Infinity;
    modelElapsed = 0;
    toggle.hidden = false;
    toggle.title = paused ? '播放动画' : '暂停动画';
    toggle.setAttribute('aria-label', toggle.title);
    toggle.classList.toggle('is-paused', paused);
    previous = 0;
    requestPaint();
  }

  // The router already handles modified clicks, history, prefetching and native fallback.
  // Only the four home links add a parallel animation to its preparation step.
  document.addEventListener(
    'astro:before-preparation',
    (event) => {
      flight?.abort();
      const item = items.find((item) => item.link === event.sourceElement);
      if (!item || paused || reduced.matches || !item.ctx || document.hidden) return;
      const load = event.loader;
      event.loader = async () => {
        const controller = new AbortController();
        flight = controller;
        const stop = () => controller.abort();
        event.signal.addEventListener('abort', stop, { once: true });
        const resume = () => {
          if (flight !== controller) return;
          flight = undefined;
          requestPaint();
        };
        try {
          const preparation = load();
          // Keep the home surface interactive if the page takes longer than the flight.
          await Promise.all([preparation, transition(item, view, controller.signal, preparation, event.signal).finally(resume)]);
        } finally {
          event.signal.removeEventListener('abort', stop);
          stop();
          resume();
        }
      };
    },
    { signal },
  );

  for (const item of items) {
    item.link.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType === 'touch') return;
        hovered = item;
        select(item);
      },
      { signal },
    );
    const leave = () => {
      if (hovered !== item) return;
      hovered = undefined;
      if (focused && focused !== active) select(focused, false);
      else requestPaint();
    };
    item.link.addEventListener('pointerleave', leave, { signal });
    item.link.addEventListener('pointercancel', leave, { signal });
    item.link.addEventListener(
      'focus',
      () => {
        if (!item.link.matches(':focus-visible')) return;
        focused = item;
        hovered = undefined;
        select(item);
      },
      { signal },
    );
    item.link.addEventListener(
      'blur',
      () => {
        if (focused === item) focused = undefined;
        requestPaint();
      },
      { signal },
    );
  }
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!visible || e.pointerType === 'touch' || flight) return;
      aim.x = e.clientX / innerWidth - 0.5;
      aim.y = e.clientY / innerHeight - 0.5;
    },
    { signal, passive: true },
  );
  toggle.addEventListener('click', () => setPaused(!paused), { signal });
  reduced.addEventListener(
    'change',
    () => {
      flight?.abort();
      setPaused(reduced.matches);
    },
    { signal },
  );
  compact.addEventListener('change', resize, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) flight?.abort();
      else requestPaint();
    },
    { signal },
  );
  const bounds = new ResizeObserver(resize);
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    previous = 0;
    if (visible) requestPaint();
  });
  viewport.observe(orbit);
  const theme = new MutationObserver(requestPaint);
  bounds.observe(orbit);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  signal.addEventListener(
    'abort',
    () => {
      bounds.disconnect();
      viewport.disconnect();
      theme.disconnect();
      cancelAnimationFrame(frameId);
      startup?.close();
      flight?.abort();
    },
    { once: true },
  );
  select(active, false);
  setPaused(paused);
  // The initial ResizeObserver notification supplies the first laid-out
  // orbit. Reading clientWidth here would force layout during page setup.
}

class HomeOverview extends HTMLElement {
  connectedCallback() {
    if (this.controller) return;
    const controller = (this.controller = new AbortController());
    document.addEventListener('astro:before-swap', () => controller.abort(), {
      once: true,
      signal: controller.signal,
    });
    // Astro moves the persisted header into the new body after elements connect.
    queueMicrotask(() => {
      if (!controller.signal.aborted) mountSections(this, controller.signal);
    });
    mount(this, controller.signal);
  }
  disconnectedCallback() {
    this.controller?.abort();
    this.controller = undefined;
  }
}

if (!customElements.get('home-overview')) customElements.define('home-overview', HomeOverview);
