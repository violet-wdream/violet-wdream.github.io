// Bundled once across article and study routes, including ClientRouter swaps.
document.addEventListener('click', async event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>('.prose .code-copy-btn');
  const pre = button?.closest('.code-block-wrapper')?.querySelector('pre');
  if (!button || !pre) return;
  try {
    await navigator.clipboard.writeText((pre.querySelector('code') ?? pre).innerText);
    button.textContent = '已复制';
  } catch {
    button.textContent = '失败';
  }
  setTimeout(() => { button.textContent = '复制'; }, 1600);
});
