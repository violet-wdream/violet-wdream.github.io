export interface NetworkPost {
  row: HTMLElement;
  links: HTMLAnchorElement[];
}

interface Point { x: number; y: number }

const svg = <T extends keyof SVGElementTagNameMap>(tag: T) =>
  document.createElementNS('http://www.w3.org/2000/svg', tag);

// Position the most connected tags together. Each other row is an even grid.
// No simulation, animation loop or layout work on pointer movement.
function layout(width: number, count: number) {
  const narrow = width < 640;
  const columns = narrow ? 2 : Math.min(5, Math.floor(width / 160));
  const height = narrow ? 106 : 132;
  const rows: number[][] = [];
  const rest = Array.from({ length: count }, (_, i) => i);
  if (count >= 3) {
    rest.splice(0, 3);
    if (narrow) rows.push([2, 1], [0]);
    else rows.push([2, 0, 1]);
  }
  while (rest.length) rows.push(rest.splice(0, columns));
  const centers: Point[] = [];
  const cells: number[] = [];
  rows.forEach((row, y) => row.forEach((index, x) => {
    cells[index] = width / row.length;
    centers[index] = { x: (x + 0.5) * cells[index], y: (y + 0.5) * height };
  }));
  return { centers, cells, height, total: height * rows.length };
}

export function mountNetwork(plot: HTMLElement, nodes: HTMLButtonElement[], posts: NetworkPost[], signal: AbortSignal) {
  const ids = new Map(nodes.map((node, index) => [node.dataset.tag!, index]));
  const groups = new Map<string, number>();
  const layer = svg('svg');
  layer.setAttribute('aria-hidden', 'true');
  const marks = posts.filter(post => post.links.length).map(({ row, links }) => {
    const tags = links.map(link => ids.get(link.dataset.tag!)!).sort((a, b) => a - b);
    const key = tags.join(',');
    const index = groups.get(key) ?? 0;
    groups.set(key, index + 1);
    const group = svg('g');
    const lines = tags.map(() => svg('line'));
    const dot = svg('rect');
    const size = tags.length > 1 ? 9 : 7;
    dot.setAttribute('width', String(size));
    dot.setAttribute('height', String(size));
    if (tags.length > 1) dot.classList.add('shared');
    group.append(...lines, dot);
    layer.append(group);
    return { row, tags, key, index, lines, dot, size, group };
  });

  // Dense sets remain an accessible, wrapping list of tag buttons.
  if (Array.from(groups.values()).some(count => count > 14)) return;
  plot.prepend(layer);
  const results = plot.closest('post-archive')!.querySelector('.archive-results')!;
  const byRow = new Map(marks.map(({ row, group }) => [row, group]));
  for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout'] as const) {
    results.addEventListener(type, event => {
      if (!(event.target instanceof Element)) return;
      const row = event.target.closest<HTMLElement>('.year-item');
      if (row) byRow.get(row)?.classList.toggle('trace', type === 'pointerover' || type === 'focusin');
    }, { signal });
  }

  let lastWidth = 0;
  const observer = new ResizeObserver(([entry]) => {
    const width = Math.floor(entry.contentRect.width);
    if (!width || width === lastWidth) return;
    lastWidth = width;
    const { centers, cells, height, total } = layout(width, nodes.length);
    const fits = nodes.every((node, i) => node.offsetWidth + 26 < cells[i]);
    plot.classList.toggle('is-network', fits);
    if (!fits) return;
    plot.style.setProperty('--plot-height', total + 'px');
    nodes.forEach((node, i) => {
      node.style.left = centers[i].x + 'px';
      node.style.top = centers[i].y + 'px';
    });

    for (const { tags, key, index, lines, dot, size } of marks) {
      const count = groups.get(key)!;
      const first = centers[tags[0]];
      let { x, y } = first;
      if (tags.length === 1) {
        const start = width < 640 && tags[0] === 0 ? Math.PI / 3 : -(count < 3 ? Math.PI / 3 : Math.PI / 2);
        const angle = start + index * 2 * Math.PI / count;
        x += Math.cos(angle) * Math.min(124, cells[tags[0]] * 0.42);
        y += Math.sin(angle) * height * 0.35;
      } else {
        // Each shared article gets one diamond, connected to all of its tags.
        const other = centers[tags[1]];
        const angle = Math.atan2(other.y - y, other.x - x);
        const offset = (index - (count - 1) / 2) * Math.min(36, 84 / count);
        x = tags.reduce((sum, id) => sum + centers[id].x, 0) / tags.length - Math.sin(angle) * offset;
        y = tags.reduce((sum, id) => sum + centers[id].y, 0) / tags.length + Math.cos(angle) * offset;
      }
      lines.forEach((line, i) => {
        line.setAttribute('x1', String(centers[tags[i]].x));
        line.setAttribute('y1', String(centers[tags[i]].y));
        line.setAttribute('x2', String(x));
        line.setAttribute('y2', String(y));
      });
      dot.setAttribute('x', String(x - size / 2));
      dot.setAttribute('y', String(y - size / 2));
      if (tags.length > 1) dot.setAttribute('transform', 'rotate(45 ' + x + ' ' + y + ')');
    }
  });
  observer.observe(plot);
  signal.addEventListener('abort', () => {
    observer.disconnect();
    layer.remove();
  }, { once: true });

  return () => {
    for (const { row, group } of marks) {
      group.classList.remove('trace');
      group.classList.toggle('lit', !row.hidden);
    }
  };
}
