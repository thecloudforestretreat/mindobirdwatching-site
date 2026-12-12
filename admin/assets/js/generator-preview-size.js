(() => {
  const wrap = document.querySelector('[data-responsive-preview]');
  const button = document.querySelector('[data-preview-size]');
  if (!wrap || !button) return;

  const preview = wrap.firstElementChild;
  const mobile = matchMedia('(max-width: 760px)');
  let fullSize = false;

  function resizePreview() {
    if (!mobile.matches || fullSize) {
      preview.style.removeProperty('--preview-scale');
      return;
    }

    const style = getComputedStyle(wrap);
    const availableWidth = wrap.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const contentWidth = Math.max(preview.offsetWidth, preview.scrollWidth);
    if (availableWidth > 0 && contentWidth > 0) {
      preview.style.setProperty('--preview-scale', Math.min(1, availableWidth / contentWidth));
    }
  }

  button.addEventListener('click', () => {
    fullSize = !fullSize;
    button.textContent = fullSize ? 'Fit to screen' : 'View full size';
    resizePreview();
    wrap.scrollLeft = 0;
  });

  const observer = new ResizeObserver(resizePreview);
  observer.observe(wrap);
  observer.observe(preview);
  new MutationObserver(resizePreview).observe(preview, { childList: true, subtree: true });
  mobile.addEventListener('change', resizePreview);
  resizePreview();
})();
