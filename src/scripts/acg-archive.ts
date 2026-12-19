// One instance per Astro page. A swap disconnects the old element and all of its listeners.
class AcgArchive extends HTMLElement {
  private controller?: AbortController;

  connectedCallback() {
    if (this.controller) return;
    const controller = this.controller = new AbortController();
    const { signal } = controller;
    // Keep the current view when navigating between media, even via an empty shelf.
    const links = this.querySelectorAll<HTMLAnchorElement>('.an-index a');
    function syncLinks(hash: string) {
      links.forEach(link => { link.hash = hash === '#timeline' || hash === '#collection' ? hash : ''; });
    }
    if (!this.querySelector('.an-library')) {
      syncLinks(location.hash);
      window.addEventListener('hashchange', () => syncLinks(location.hash), { signal });
      return;
    }
    const watch = this.querySelector<HTMLElement>('.an-watching')!;
    const library = this.querySelector<HTMLElement>('.an-library')!;
    const results = library.querySelector<HTMLElement>('.an-results')!;
    const rows = Array.from(results.querySelectorAll<HTMLElement>('.an-row'));
    const features = new Map(rows.map(row => [row.dataset.id, row.querySelector('template')!.content]));
    const search = library.querySelector<HTMLInputElement>('input')!;
    const order = library.querySelector('select')!;
    const queue = Array.from(watch.querySelectorAll<HTMLButtonElement>('[data-focus]'));
    const dialog = this.querySelector('dialog')!;
    const tabs = Array.from(this.querySelectorAll<HTMLButtonElement>('[data-view-tab]'));
    let focused = 0;
    let status = '0';

    function fallback(image: HTMLImageElement) {
      const next = image.dataset.fallback;
      if (next) {
        delete image.dataset.fallback;
        image.src = next;
      } else {
        image.parentElement?.classList.add('is-missing');
      }
    }

    this.addEventListener('error', event => {
      if (event.target instanceof HTMLImageElement) fallback(event.target);
    }, { capture: true, signal });
    this.querySelectorAll('img').forEach(image => {
      if (image.complete && !image.naturalWidth) fallback(image);
    });

    function selectItem(index: number) {
      focused = (index + queue.length) % queue.length;
      const target = features.get(queue[focused].dataset.focus)!;
      watch.querySelector('.an-current')!.replaceChildren(target.cloneNode(true));
      watch.querySelector('[data-current]')!.textContent = String(focused + 1).padStart(2, '0');
      queue.forEach((button, i) => button.setAttribute('aria-pressed', String(i === focused)));
    }

    function filter() {
      const term = search.value.trim().toLowerCase();
      let previousMonth = '';
      let count = 0;
      for (const row of results.children as HTMLCollectionOf<HTMLElement>) {
        row.hidden = (status !== '0' && row.dataset.type !== status) || !row.dataset.query!.includes(term);
        if (row.hidden) continue;
        count++;
        const date = row.dataset[order.value]!;
        const month = date.slice(0, 7) || '日期待定';
        const heading = row.querySelector<HTMLElement>('.an-month')!;
        heading.hidden = month === previousMonth;
        if (!heading.hidden) {
          heading.textContent = date ? month.slice(0, 4) : month;
          if (date) {
            const label = document.createElement('span');
            label.textContent = month.slice(5);
            heading.append(label);
          }
        }
        previousMonth = month;
      }
      library.querySelector<HTMLElement>('.an-empty')!.hidden = count !== 0;
      library.querySelectorAll<HTMLElement>('[data-status]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.status === status));
      });
    }

    function sort() {
      const premiere = order.value === 'premiere';
      library.classList.toggle('by-premiere', premiere);
      const sorted = premiere
        ? [...rows].sort((a, b) => b.dataset.premiere!.localeCompare(a.dataset.premiere!))
        : rows;
      for (const row of sorted) {
        const time = row.querySelector('time')!;
        const date = row.dataset[order.value]!;
        if (date) time.dateTime = date;
        else time.removeAttribute('datetime');
        time.textContent = date ? date.replaceAll('-', '.') : '日期待定';
      }
      results.replaceChildren(...sorted);
      filter();
    }

    const selectView = (name: string) => {
      const view = tabs.some(button => button.dataset.viewTab === name) ? name : 'watching';
      syncLinks('#' + view);
      this.dataset.view = view;
      watch.hidden = view !== 'watching';
      library.hidden = !watch.hidden;
      tabs.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.viewTab === view)));
    };
    function navigate(view: string) {
      selectView(view);
      const url = new URL(location.href);
      url.hash = view === 'watching' ? '' : view;
      history.replaceState(history.state, '', url);
    }
    function onHash() { selectView(location.hash.slice(1)); }

    this.addEventListener('click', event => {
      if (event.target === dialog) return dialog.close();
      const button = event.target instanceof Element && event.target.closest('button');
      if (!button) return;
      const data = button.dataset;
      if (data.viewTab) navigate(data.viewTab);
      else if (data.focus) selectItem(queue.indexOf(button));
      else if (data.step) selectItem(focused + Number(data.step));
      else if (data.detail) {
        this.querySelector('.an-detail')!.replaceChildren(features.get(data.detail)!.cloneNode(true));
        dialog.showModal();
      } else if (button.classList.contains('an-close')) dialog.close();
      else if (data.status) {
        status = data.status;
        filter();
      } else if ('reset' in data || data.all) {
        search.value = '';
        status = data.all ?? '0';
        filter();
        if (data.all) {
          navigate('collection');
          this.querySelector<HTMLButtonElement>('[data-view-tab="collection"]')!.focus();
        } else search.focus();
      }
    }, { signal });

    search.addEventListener('input', filter, { signal });
    order.addEventListener('change', sort, { signal });
    window.addEventListener('hashchange', onHash, { signal });
    document.addEventListener('astro:before-swap', () => dialog.close(), { signal });
    sort();
    onHash();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.controller = undefined;
  }
}

if (!customElements.get('acg-archive')) customElements.define('acg-archive', AcgArchive);
