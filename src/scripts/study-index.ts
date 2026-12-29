import { studyMarker } from '../utils/study-markers.mjs';

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s'’·:：-]/g, '');

class StudyIndex extends HTMLElement {
  private controller?: AbortController;
  connectedCallback() {
    if (this.controller) return;
    this.controller = new AbortController();
    const { signal } = this.controller;
    const form = this.querySelector('form')!;
    const input = form.querySelector('input[type=search]') as HTMLInputElement;
    const clear = this.querySelector<HTMLButtonElement>('[data-clear]')!;
    const count = this.querySelector('.library-result strong')!;
    const empty = this.querySelector<HTMLElement>('.no-games')!;
    const keys = [...new Set(Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      'select, input[type=radio]'), field => field.name))];
    const rows = Array.from(this.querySelectorAll('li'), row => ({
      row,
      text: normalize(row.querySelector('.game-name')!.textContent || ''),
      facets: { ...JSON.parse(row.dataset.facets!), status: [row.dataset.status!] } as Record<string, string[]>,
    }));

    const filter = (writeUrl: boolean) => {
      const data = new FormData(form);
      const value = (key: string) => String(data.get(key) ?? '').trim();
      const terms = value('q').split(/\s+/).map(normalize);
      const active = keys.filter(key => value(key)).map(key => [key, value(key)]);
      let matches = 0;
      for (const { row, text, facets } of rows) {
        const visible = active.every(([key, selected]) => facets[key]?.includes(selected))
          && terms.every(term => text.includes(term));
        if (row.hidden === visible) row.hidden = !visible;
        if (visible) matches++;
      }
      count.textContent = String(matches);
      empty.hidden = matches !== 0;
      clear.hidden = !(value('q') || active.length);
      if (writeUrl) {
        const url = new URL(location.href);
        for (const key of ['q', ...keys]) {
          if (value(key)) url.searchParams.set(key, value(key));
          else url.searchParams.delete(key);
        }
        history.replaceState(history.state, '', url);
      }
    };

    const restore = () => {
      const query = new URLSearchParams(location.search);
      const status = keys.includes('status') ? query.get('status') ?? '' : '';
      const legacy = /^(?:已关服|已停服|停服了?|已跑路|懒得更|停更了|完结了|未完待续|可更新|更新器|下载器更新|PC更新)$/.test(status);
      if (legacy) query.set('status', studyMarker(status));
      input.value = query.get('q') ?? '';
      for (const radio of form.querySelectorAll<HTMLInputElement>('input[type=radio]')) {
        radio.checked = radio.value === (query.get('model') ?? '');
      }
      const all = form.querySelector<HTMLInputElement>('input[type=radio]');
      if (all && !form.querySelector(':checked[type=radio]')) all.checked = true;
      for (const select of form.querySelectorAll('select')) {
        select.value = query.get(select.name) ?? '';
        if (select.selectedIndex === -1) select.selectedIndex = 0;
      }
      filter(legacy);
    };

    clear.addEventListener('click', () => {
      form.reset();
      filter(true);
      input.focus();
    }, { signal });
    form.addEventListener('input', () => filter(true), { signal });
    form.addEventListener('submit', event => event.preventDefault(), { signal });
    document.addEventListener('astro:after-swap', restore, { signal });
    window.addEventListener('popstate', restore, { signal });
    document.addEventListener('astro:before-swap', event => {
      // Preserve filters on both explicit return links without adding them to case URLs.
      if (location.search) {
        for (const link of event.newDocument.querySelectorAll<HTMLAnchorElement>('[data-index-return]')) {
          if (link.pathname === location.pathname) link.search = location.search;
        }
      }
      this.controller?.abort();
    }, { signal });
    restore();
  }
  disconnectedCallback() {
    this.controller?.abort();
    this.controller = undefined;
  }
}

if (!customElements.get('study-index')) customElements.define('study-index', StudyIndex);
