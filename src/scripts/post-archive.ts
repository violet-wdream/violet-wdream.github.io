import type { NetworkPost } from './post-network';

class PostArchive extends HTMLElement {
  private controller?: AbortController;

  connectedCallback() {
    if (this.controller) return;
    const controller = this.controller = new AbortController();
    const { signal } = controller;
    const tabs = this.querySelectorAll<HTMLButtonElement>('[data-view-tab]');
    const panel = this.querySelector<HTMLElement>('.tag-index');
    const nodes = Array.from(this.querySelectorAll<HTMLButtonElement>('.tag-node'));
    const summary = this.querySelector<HTMLElement>('.archive-summary')!;
    const years = this.querySelectorAll<HTMLElement>('.archive-year');
    let lastTag = nodes[0]?.dataset.tag;
    let activeTag: string | undefined;
    let posts: NetworkPost[] | undefined;
    let highlight: (() => void) | undefined;

    // Keep a single copy of each post link. Even the membership index is lazy.
    const prepareIndex = () => {
      const entries = Array.from(this.querySelectorAll<HTMLElement>('.year-item'), row => ({
        row,
        links: Array.from(row.querySelectorAll<HTMLAnchorElement>('[data-tag]')),
      }));
      const plot = panel!.querySelector<HTMLElement>('.tag-plot')!;
      if (nodes.length <= 10 && entries.length <= 80 && entries.every(post => post.links.length <= 3)) {
        import('./post-network').then(({ mountNetwork }) => {
          if (!signal.aborted) {
            highlight = mountNetwork(plot, nodes, entries, signal);
            highlight?.();
          }
        }).catch(() => { /* The HTML tag buttons work without the optional graph. */ });
      }
      return entries;
    };

    const show = (tag?: string) => {
      if (!panel || tag === activeTag) return;
      activeTag = tag;
      const view = tag ? 'tags' : 'timeline';
      this.dataset.view = view;
      for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.viewTab === view));
      panel.hidden = summary.hidden = !tag;
      if (tag) {
        lastTag = tag;
        posts ??= prepareIndex();
      }
      if (!posts) return;

      let count = 0;
      const related = new Set<string>();
      for (const { row, links } of posts) {
        row.hidden = !!tag && !links.some(link => link.dataset.tag === tag);
        if (!row.hidden) count++;
        for (const link of links) {
          link.hidden = link.dataset.tag === tag;
          if (!row.hidden) related.add(link.dataset.tag!);
        }
      }
      for (const year of years) year.hidden = !!tag && !year.querySelector('.year-item:not([hidden])');
      if (!tag) return;
      for (const node of nodes) {
        const name = node.dataset.tag!;
        node.setAttribute('aria-pressed', String(name === tag));
        node.classList.toggle('joined', name !== tag && related.has(name));
      }
      summary.querySelector('h2')!.textContent = '#' + tag;
      summary.querySelector('span')!.textContent = count + ' 篇';
      highlight?.();
    };

    const restore = () => {
      const hash = location.hash;
      if (hash !== '#tags' && !hash.startsWith('#tags/')) return show();
      let name = '';
      try { name = decodeURIComponent(hash.slice(6)); } catch { /* Invalid or obsolete bookmark. */ }
      show(nodes.find(node => node.dataset.tag === name)?.dataset.tag ?? nodes[0]?.dataset.tag);
    };

    this.addEventListener('click', event => {
      if (!(event.target instanceof Element)) return;
      const toggle = event.target.closest<HTMLButtonElement>('.year-toggle');
      if (toggle) {
        const expanded = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', String(!expanded));
        toggle.closest('.archive-year')!.classList.toggle('expanded', !expanded);
        return;
      }
      const control = event.target.closest<HTMLElement>('[data-view-tab], [data-tag]');
      if (!control || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const tag = control.dataset.viewTab === 'tags' ? lastTag : control.dataset.tag;
      const url = new URL(location.href);
      const defaultIndex = control.dataset.viewTab === 'tags' && tag === nodes[0].dataset.tag;
      url.hash = defaultIndex ? 'tags' : tag ? 'tags/' + encodeURIComponent(tag) : '';
      history.replaceState(history.state, '', url);
      show(tag);
      if (control instanceof HTMLAnchorElement) {
        nodes.find(node => node.dataset.tag === tag)?.focus({ preventScroll: true });
        tabs[0].parentElement!.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    }, { signal });
    window.addEventListener('hashchange', restore, { signal });
    // On a client navigation an already-defined element connects before
    // Astro updates location. Read the destination hash after that swap.
    document.addEventListener('astro:after-swap', restore, { signal });
    document.addEventListener('astro:before-swap', () => controller.abort(), { signal });
    restore();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.controller = undefined;
  }
}

if (!customElements.get('post-archive')) customElements.define('post-archive', PostArchive);
