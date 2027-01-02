/**
 * @param {HTMLElement} frame
 * @param {HTMLElement} sheet
 */
export function fitPreview(frame, sheet) {
  const scaleWrap = frame.querySelector('.preview-scale');
  if (!(scaleWrap instanceof HTMLElement)) return;
  scaleWrap.style.transform = 'none';
  const available = frame.clientWidth - 24;
  const width = sheet.offsetWidth;
  const height = sheet.offsetHeight;
  if (!width || !height) return;
  const mobileReadable = window.innerWidth <= 640 && Boolean(document.querySelector('.extension-sheet'));
  const scale = mobileReadable ? 1 : Math.min(1, available / width);
  scaleWrap.style.transform = `scale(${scale})`;
  scaleWrap.style.width = `${width}px`;
  scaleWrap.style.height = `${height}px`;
  frame.style.height = `${Math.ceil(height * scale) + 24}px`;
}

/** @type {ResizeObserver | null} */
let previewObserver = null;

export function watchPreview() {
  const frame = document.querySelector('.preview-frame');
  if (!(frame instanceof HTMLElement)) return;
  const run = () => {
    const sheet = document.querySelector('.sheet');
    if (sheet instanceof HTMLElement) fitPreview(frame, sheet);
  };
  run();
  window.addEventListener('resize', run);
  bindPreviewObserver(frame);
}

/** @param {HTMLElement} frame */
export function bindPreviewObserver(frame) {
  const sheet = document.querySelector('.sheet');
  if (!(sheet instanceof HTMLElement)) return;
  if (previewObserver) previewObserver.disconnect();
  previewObserver = new ResizeObserver(() => fitPreview(frame, sheet));
  previewObserver.observe(sheet);
  fitPreview(frame, sheet);
}
