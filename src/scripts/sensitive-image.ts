class SensitiveImage extends HTMLElement {
  connectedCallback() {
    const button = this.querySelector('button')!;
    const source = this.lastElementChild!;
    const action = button.lastElementChild!;
    button.disabled = false;
    action.textContent = source.hasAttribute('inert') ? '显示图片' : '隐藏图片';
    button.onclick = () => {
      const hidden = source.toggleAttribute('inert');
      button.setAttribute('aria-expanded', String(!hidden));
      action.textContent = hidden ? '显示图片' : '隐藏图片';
      this.dispatchEvent(new Event('sensitive-toggle', { bubbles: true }));
    };
  }
}

if (!customElements.get('sensitive-image')) {
  customElements.define('sensitive-image', SensitiveImage);
  // A page restored from the back/forward cache must require a fresh opt-in.
  window.addEventListener('pagehide', () => {
    document.querySelectorAll<HTMLButtonElement>('sensitive-image > button[aria-expanded=true]')
      .forEach(button => button.click());
  });
}
