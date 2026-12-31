import { existsSync, readFileSync } from 'node:fs';
import { SKIP, visit } from 'unist-util-visit';
import sizes from '../src/data/post-image-sizes.json' with { type: 'json' };

// Keep local image URLs out of the tracked dimensions manifest.
const localFile = new URL('../src/content/posts/private/image-sizes.json', import.meta.url);
export const imageSizes = process.env.NODE_ENV === 'development' && existsSync(localFile)
  ? { ...JSON.parse(readFileSync(localFile, 'utf8')), ...sizes }
  : sizes;

// Directory URLs on Pages redirect without the slash. Leave downloads, other
// origins, encoded path segments and the original query / fragment untouched.
function pageLink(href) {
  const [path] = href.split(/[?#]/, 1);
  if (!/^\/(?:(?:archive|tags|acg|support|about|gallery|anime)(?:\/[^/.]+)?|\d{4}\/\d{2}\/[^/]+)$/.test(path)) {
    return href;
  }
  return path + '/' + href.slice(path.length);
}

// Run after KaTeX so display equations have already been converted out of <pre>.
// Render the final code block layout once, before the browser measures the post.
function withCodeHeader(pre) {
  const label = pre.properties.dataLanguage || 'CODE';
  return {
    type: 'element', tagName: 'div', properties: { className: ['code-block-wrapper'] },
    children: [{
      type: 'element', tagName: 'div', properties: { className: ['code-header'] },
      children: [
        {
          type: 'element', tagName: 'span', properties: { className: ['code-lang'] },
          children: [{ type: 'text', value: label }],
        },
        {
          type: 'element', tagName: 'button', properties: { type: 'button', className: ['code-copy-btn'] },
          children: [{ type: 'text', value: '复制' }],
        },
      ],
    }, pre],
  };
}

function markSensitive(props) {
  const tagged = /<nsfw>/i.test(props.alt ?? '');
  const titled = /^(?:nsfw|<nsfw>)$/i.test(props.title?.trim() ?? '');
  if (tagged) props.alt = props.alt.replace(/<nsfw>/gi, '').trim();
  if (titled) delete props.title;
  return tagged || titled;
}

// Keep the original media in normal flow. Cover the entire link or picture
// so keyboard focus and the gallery cannot bypass an unrevealed image.
function coverImages(tree, sensitive) {
  visit(tree, 'element', (node, index, parent) => {
    let cover = sensitive.has(node);
    if (node.tagName === 'a' || node.tagName === 'picture') {
      visit(node, { type: 'element', tagName: 'img' }, image => {
        if (sensitive.has(image)) cover = true;
      });
    }
    if (!cover) return;
    parent.children[index] = {
      type: 'element', tagName: 'sensitive-image', properties: {},
      children: [{
        type: 'element', tagName: 'button',
        properties: { type: 'button', ariaExpanded: 'false', disabled: true },
        children: [
          { type: 'element', tagName: 'span',
            properties: { className: ['sensitive-icon'], role: 'img', ariaLabel: '敏感内容' },
            children: [] },
          { type: 'element', tagName: 'span', properties: {},
            children: [{ type: 'text', value: '已隐藏' }] },
        ],
      }, {
        type: 'element', tagName: 'span',
        // Also obscure the image before the stylesheet and JS arrive.
        properties: { inert: true, style: 'filter:var(--sensitive-filter,blur(40px))' },
        children: [node],
      }],
    };
    return SKIP;
  });
}

export default function postMedia() {
  return tree => {
    const sensitive = new Set();
    let first = true;
    let lead = 0;
    visit(tree, (node, index, parent) => {
      // Reserve priority for a single introductory image. A first screenshot
      // after many paragraphs or a code sample can be far below the fold.
      if (first && node.type === 'text') lead += node.value.trim().length;
      if (node.type !== 'element') return;
      const props = node.properties;
      if (node.tagName === 'pre' && !parent.properties?.className?.includes('code-block-wrapper')) {
        parent.children[index] = withCodeHeader(node);
      }
      if (node.tagName === 'a' && typeof props.href === 'string' && !props.download) {
        props.href = pageLink(props.href);
      }
      if (first && /^(?:p|h[1-6]|li|br|pre|tr)$/.test(node.tagName)) lead += 28;
      if (node.tagName !== 'img' || typeof props.src !== 'string') return;

      if (markSensitive(props)) sensitive.add(node);

      // Roughly one desktop intro (900px viewport, including headings).
      // The budget includes block spacing, so long code-first posts stay lazy.
      const hero = first && lead <= 720;
      first = false;
      props.loading ??= hero ? 'eager' : 'lazy';
      props.decoding ??= 'async';
      if (hero && props.loading === 'eager') props.fetchPriority ??= 'high';

      // Dimensions are measured separately. A build never waits for a CDN,
      // and author-provided sizes / zoom continue to take precedence.
      const size = imageSizes[props.src];
      if (size && props.width == null && props.height == null) {
        [props.width, props.height] = size;
      }
    });
    if (sensitive.size) coverImages(tree, sensitive);
  };
}
