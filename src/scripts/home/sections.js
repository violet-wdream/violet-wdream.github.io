export function mountSections(home, signal) {
  const sections = [...document.querySelectorAll('[data-home-section]')];
  const header = document.querySelector('.header-shell');
  const rail = header.querySelector('.rail-nav');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const byRoute = new Map(sections.map(section => [section.dataset.homeSection, section]));
  let current;
  let mark = document.querySelector('.hud-watermark');
  let spare = mark.cloneNode(false);
  spare.classList.add('home-mark-out');
  mark.after(spare);

  // Keep normal route URLs for new tabs and the persistent header on other pages.
  function follow(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('.rail-link, .home-scroll');
    if (!link) return;
    const section = link.matches('.home-scroll') ? document.getElementById('archive') : byRoute.get(link.getAttribute('href'));
    if (!section) return;
    event.preventDefault();
    const url = new URL(location.href);
    url.hash = section === home ? '' : section.id;
    history.replaceState(history.state, '', url);
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start', behavior: reduced.matches ? 'instant' : 'smooth' });
  }
  document.addEventListener('click', follow, { capture: true, signal });

  function activate(section) {
    if (signal.aborted || section === current) return;
    current?.removeAttribute('data-current-section');
    current = section;
    current.setAttribute('data-current-section', '');
    document.dispatchEvent(new Event('home:section'));
    if (mark.textContent !== current.dataset.watermark) {
      spare.textContent = current.dataset.watermark;
      mark.classList.add('home-mark-out');
      spare.classList.remove('home-mark-out');
      [mark, spare] = [spare, mark];
    }
    const active = rail.querySelector('.is-active');
    if (active && rail.scrollWidth > rail.clientWidth) {
      rail.scrollTo({
        left: active.offsetLeft - (rail.clientWidth - active.offsetWidth) / 2,
        behavior: reduced.matches ? 'instant' : 'smooth',
      });
    }
  }

  // Watch the midpoint of the unobscured viewport, including on tall sections.
  let middle;
  function observeMiddle() {
    const top = header.offsetHeight;
    const height = window.innerHeight;
    const y = Math.floor((height + top) / 2);
    home.parentElement.style.setProperty('--home-bar', top + 'px');
    middle?.disconnect();
    middle = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) activate(entry.target);
    }, { rootMargin: `-${y}px 0px -${height - y - 1}px 0px` });
    sections.forEach(section => middle.observe(section));
  }
  const bounds = new ResizeObserver(observeMiddle);
  bounds.observe(header);
  window.addEventListener('resize', observeMiddle, { signal });
  const initial = requestAnimationFrame(observeMiddle);

  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('has-entered');
      reveal.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px 12px 0px' });
  sections.slice(1).forEach(section => reveal.observe(section.querySelector('.home-panel-inner')));
  signal.addEventListener('abort', () => {
    reveal.disconnect();
    cancelAnimationFrame(initial);
    middle?.disconnect();
    bounds.disconnect();
    spare.remove();
  }, { once: true });
}
