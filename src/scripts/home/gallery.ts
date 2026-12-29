import type { Live2DPlayer } from '../live2d-player';
import type { SpinePlayer, SpineModelEntry } from '../spine-player';

class HomeGallery extends HTMLElement {
  private controller?: AbortController;

  connectedCallback() {
    if (this.controller) return;
    const controller = this.controller = new AbortController();
    const { signal } = controller;
    const slides = [...this.querySelectorAll<HTMLElement>('[data-engine]')];
    const posters = this.querySelectorAll('img');
    const counter = this.querySelector<HTMLElement>('[data-current]');
    const play = this.querySelector<HTMLButtonElement>('[data-play]')!;
    const stage = this.querySelector<HTMLElement>('.home-stage')!;
    const loader = this.querySelector<HTMLElement>('.home-model-loading')!;
    const container = this.querySelector<HTMLElement>('.home-renderer')!;
    const options = { container, assetBaseUrl: this.dataset.assetBase };
    const home = document.querySelector('home-overview')!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    let paused = reduced.matches || !!saveData;
    let current = slides.findIndex(slide => !slide.hidden);
    let visible = false;
    let failed = false;
    let player: Live2DPlayer | SpinePlayer | undefined;
    let generation = 0;
    let timer: number | undefined;

    function release() {
      clearTimeout(timer);
      generation++;
      loader.hidden = true;
      stage.classList.remove('is-live');
      player?.destroy();
      player = undefined;
    }

    function showPoster() {
      release();
      failed = true;
      sync();
    }

    // A late import / texture completion must never replace a newer selection.
    async function load() {
      loader.hidden = false;
      const token = ++generation;
      const { engine, index, scale, offsetY } = slides[current].dataset;
      try {
        if (engine === 'live2d') {
          const [{ Live2DPlayer }, { live2dEntries }] = await Promise.all([
            import('../live2d-player'), import('../model-showcase'),
          ]);
          if (token !== generation) return;
          const preview = { scale: Number(scale ?? 1), offsetY: Number(offsetY ?? 0) };
          const live = player = new Live2DPlayer({ ...options, models: live2dEntries, preview });
          await live.init(null);
        } else {
          const [{ SpinePlayer }, { default: models }] = await Promise.all([
            import('../spine-player'), import('../../data/spine-models.json'),
          ]);
          if (token !== generation) return;
          player = new SpinePlayer({ ...options, models: models as SpineModelEntry[], preview: true });
        }
        if (token !== generation) return;
        const info = await player.loadModel(Number(index));
        if (token !== generation) return;
        if (!info) throw new Error('Preview unavailable');
        loader.hidden = true;
        stage.classList.add('is-live');
      } catch {
        if (token !== generation) return;
        // The local poster and the link to this model also work without WebGL.
        showPoster();
      }
    }

    function sync() {
      if (signal.aborted) return;
      const widget = home.hasAttribute('data-l2d-enabled');
      play.hidden = widget;
      play.classList.toggle('is-paused', paused || failed);
      play.title = failed ? '重试动态预览' : paused ? '播放预览' : '暂停预览';
      play.setAttribute('aria-label', play.title);
      clearTimeout(timer);
      if (widget) return release();
      if (!visible || document.hidden || paused || failed) {
        if (!loader.hidden) return release();
        player?.setActive(false);
        if (player && (!visible || document.hidden)) timer = window.setTimeout(release, 10000);
        return;
      }
      if (player) player.setActive(true);
      // Skip intermediate slides on a rapid sequence of clicks.
      else if (loader.hidden) timer = window.setTimeout(load, 120);
    }

    function select(index: number) {
      if (!slides[index] || index === current) return;
      release();
      slides[current].hidden = posters[current].hidden = true;
      current = index;
      failed = false;
      slides[current].hidden = posters[current].hidden = false;
      if (counter) counter.textContent = String(index + 1).padStart(2, '0');
      sync();
    }

    this.querySelector<HTMLElement>('.home-switch')!.hidden = false;
    for (const button of this.querySelectorAll<HTMLButtonElement>('[data-step]')) {
      button.addEventListener('click', () => {
        select((current + Number(button.dataset.step) + slides.length) % slides.length);
        history.replaceState({ ...history.state, homeModel: current }, '');
      }, { signal });
    }
    play.addEventListener('click', () => {
      paused = !(paused || failed);
      failed = false;
      sync();
    }, { signal });
    container.addEventListener('webglcontextlost', showPoster, { capture: true, signal });
    reduced.addEventListener('change', () => { paused = reduced.matches; sync(); }, { signal });
    document.addEventListener('visibilitychange', sync, { signal });
    const restore = () => select(history.state?.homeModel ?? 0);
    document.addEventListener('astro:after-swap', restore, { signal });
    restore();
    const widget = new MutationObserver(sync);
    widget.observe(home, { attributes: true, attributeFilter: ['data-l2d-enabled'] });
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      sync();
    });
    observer.observe(stage);
    document.addEventListener('astro:before-swap', () => controller.abort(), { once: true, signal });
    signal.addEventListener('abort', () => {
      observer.disconnect();
      widget.disconnect();
      release();
    }, { once: true });
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.controller = undefined;
  }
}

if (!customElements.get('home-gallery')) customElements.define('home-gallery', HomeGallery);
