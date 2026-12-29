import type { NetworkPost } from './post-network';

type IndexView = 'tags' | 'topics';

class PostArchive extends HTMLElement {
  private controller?: AbortController;

  connectedCallback() {
    if (this.controller) return;
    const controller = this.controller = new AbortController();
    const { signal } = controller;
    const tabs = this.querySelectorAll<HTMLButtonElement>('[data-view-tab]');
    const switcher = this.querySelector<HTMLElement>('.index-switch');
    const modes = this.querySelectorAll<HTMLButtonElement>('[data-index-tab]');
    const topics = this.querySelector<HTMLElement>('.topic-index');
    const results = this.querySelector<HTMLElement>('.archive-results')!;
    const panel = this.querySelector<HTMLElement>('.tag-index');
    const nodes = Array.from(this.querySelectorAll<HTMLButtonElement>('.tag-node'));
    const summary = this.querySelector<HTMLElement>('.archive-summary')!;
    const years = this.querySelectorAll<HTMLElement>('.archive-year');
    let lastIndex: IndexView = nodes.length ? 'tags' : 'topics';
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

    const show = (view: 'timeline' | IndexView, tag?: string) => {
      if (!panel || (this.dataset.view === view && tag === activeTag)) return;
      const timeline = view === 'timeline';
      if (!timeline) lastIndex = view;
      this.dataset.view = view;
      for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.viewTab === (timeline ? 'timeline' : 'index')));
      if (switcher) switcher.hidden = timeline;
      for (const mode of modes) mode.setAttribute('aria-pressed', String(mode.dataset.indexTab === view));
      if (topics) topics.hidden = view !== 'topics';
      panel.hidden = summary.hidden = view !== 'tags';
      results.hidden = view === 'topics';
      activeTag = tag;
      // Direct links to the topic directory never load the tag graph.
      if (view === 'topics') return;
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
      if (hash === '#topics' && topics) return show('topics');
      if (!['#index', '#topics', '#tags'].includes(hash) && !hash.startsWith('#tags/')) return show('timeline');
      if (!nodes.length) return show('topics');
      let name = '';
      try { name = decodeURIComponent(hash.slice('#tags/'.length)); } catch { /* Invalid or obsolete bookmark. */ }
      show('tags', nodes.find(node => node.dataset.tag === name)?.dataset.tag ?? nodes[0].dataset.tag);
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
      const control = event.target.closest<HTMLElement>('[data-view-tab], [data-index-tab], [data-tag]');
      if (!control || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const { viewTab, indexTab } = control.dataset;
      let view: 'timeline' | IndexView = 'tags';
      if (viewTab === 'timeline') view = 'timeline';
      else if (viewTab === 'index') view = lastIndex;
      else if (indexTab === 'topics') view = 'topics';
      const tag = view === 'tags' ? control.dataset.tag ?? lastTag : undefined;
      const url = new URL(location.href);
      if (view === 'timeline') url.hash = '';
      else if (view === 'topics') url.hash = 'topics';
      else url.hash = tag && (control.dataset.tag || tag !== nodes[0].dataset.tag) ? 'tags/' + encodeURIComponent(tag) : 'tags';
      history.replaceState(history.state, '', url);
      show(view, tag);
      if (control instanceof HTMLAnchorElement) {
        nodes.find(node => node.dataset.tag === tag)?.focus({ preventScroll: true });
        tabs[0].parentElement!.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    }, { signal });
    window.addEventListener('hashchange', restore, { signal });
    // On a client navigation an already-defined element connects before
    // Astro updates location. Read the destination hash after that swap.
    document.addEventListener('astro:after-swap', restore, { signal });
    document.addEventListener('astro:before-swap', event => {
      if (this.dataset.view === 'topics') {
        const back = event.newDocument.querySelector<HTMLAnchorElement>('[data-archive-return]');
        if (back) {
          back.setAttribute('href', '/archive/#topics');
          back.textContent = '← 主题索引';
        }
      }
      controller.abort();
    }, { signal });
    restore();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.controller = undefined;
  }
}

if (!customElements.get('post-archive')) customElements.define('post-archive', PostArchive);
