// The first child remains the native scroll container for touch, focus and lazy images.
class ScrollRail extends HTMLElement {
  private controller?: AbortController;

  connectedCallback() {
    const port = this.firstElementChild;
    if (this.controller || !(port instanceof HTMLElement) || !port.id) return;
    this.controller = new AbortController();
    const track = document.createElement('div');
    track.className = 'wd-track';
    track.hidden = true;
    track.tabIndex = 0;
    track.setAttribute('role', 'scrollbar');
    track.setAttribute('aria-label', this.dataset.label || port.getAttribute('aria-label') || '滚动');
    track.setAttribute('aria-controls', port.id);
    track.setAttribute('aria-valuenow', '0');
    track.append(document.createElement('span'));
    this.append(track);
    mountScrollRail(this, port, track, this.controller.signal);
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.controller = undefined;
  }
}

if (!customElements.get('wd-scroll')) {
  customElements.define('wd-scroll', ScrollRail);
  // ClientRouter can keep the widget alive across pages without a fresh connection.
  document.addEventListener('astro:before-swap', () => {
    document.querySelectorAll<ScrollRail>('wd-scroll').forEach(rail => rail.disconnectedCallback());
  });
  document.addEventListener('astro:page-load', () => {
    document.querySelectorAll<ScrollRail>('wd-scroll').forEach(rail => rail.connectedCallback());
  });
}

function mountScrollRail(wrapper: HTMLElement, port: HTMLElement, track: HTMLElement, signal: AbortSignal) {
  let horizontal = false;
  let viewport = 0;
  let range = 0;
  let length = 0;
  let travel = 0;
  let grab = 0;
  let frame = 0;

  const position = () => horizontal ? port.scrollLeft : port.scrollTop;
  function move(value: number) {
    if (horizontal) port.scrollLeft = value;
    else port.scrollTop = value;
  }
  function sync() {
    if (!range) return;
    const ratio = Math.max(0, Math.min(1, position() / range));
    track.style.setProperty('--offset', Math.round(travel * ratio) + 'px');
    track.setAttribute('aria-valuenow', String(Math.round(100 * ratio)));
  }

  function measure() {
    frame = 0;
    horizontal = getComputedStyle(wrapper).flexDirection === 'column';
    viewport = horizontal ? port.clientWidth : port.clientHeight;
    const total = horizontal ? port.scrollWidth : port.scrollHeight;
    range = Math.max(0, total - viewport);
    track.hidden = !viewport || range === 0;
    if (track.hidden) return;
    track.setAttribute('aria-orientation', horizontal ? 'horizontal' : 'vertical');
    const size = horizontal ? track.clientWidth : track.clientHeight;
    length = Math.min(size, Math.max(48, Math.round(size * viewport / total)));
    travel = size - length;
    track.style.setProperty('--length', length + 'px');
    sync();
  }

  function coordinate(event: PointerEvent) {
    const rect = track.getBoundingClientRect();
    return horizontal ? event.clientX - rect.left : event.clientY - rect.top;
  }
  function drag(event: PointerEvent) {
    if (travel && track.hasPointerCapture(event.pointerId)) {
      move((coordinate(event) - grab) * range / travel);
    }
  }
  track.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    track.focus({ preventScroll: true });
    const offset = coordinate(event) - position() * travel / range;
    grab = offset >= 0 && offset <= length ? offset : length / 2;
    track.setPointerCapture(event.pointerId);
    if (offset < 0 || offset > length) drag(event);
  }, { signal });
  track.addEventListener('pointermove', drag, { signal });
  track.addEventListener('wheel', event => {
    if (event.ctrlKey) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport : 1;
    const delta = horizontal && event.deltaX ? event.deltaX : event.deltaY;
    if (delta) {
      event.preventDefault();
      move(position() + delta * unit);
    }
  }, { signal, passive: false });
  track.addEventListener('keydown', event => {
    const pos = position();
    const item = port.querySelector<HTMLElement>(':scope > :not([hidden])');
    if (!item) return;
    const css = getComputedStyle(port);
    const gap = parseFloat(horizontal ? css.columnGap : css.rowGap) || 0;
    const step = (horizontal ? item.offsetWidth : item.offsetHeight) + gap;
    switch (event.key) {
      case 'Home': move(0); break;
      case 'End': move(range); break;
      case 'PageUp': move(pos - viewport); break;
      case 'PageDown': move(pos + viewport); break;
      case 'ArrowUp': case 'ArrowLeft': move(pos - step); break;
      case 'ArrowDown': case 'ArrowRight': move(pos + step); break;
      default: return;
    }
    event.preventDefault();
  }, { signal });
  port.addEventListener('scroll', sync, { signal });
  // Showing the rail can resize the port. Defer layout changes until after resize delivery.
  function refresh() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(measure);
  }
  const observer = new ResizeObserver(refresh);
  observer.observe(port);
  // Filtering, changing view and replacing rows can leave the viewport size unchanged.
  const content = new MutationObserver(refresh);
  content.observe(port, { childList: true, subtree: true, attributeFilter: ['hidden', 'class'] });
  port.addEventListener('load', refresh, { capture: true, signal });
  signal.addEventListener('abort', () => {
    observer.disconnect();
    content.disconnect();
    cancelAnimationFrame(frame);
    track.remove();
  }, { once: true });
}
