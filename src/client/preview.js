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
  const scale = Math.min(1, available / width);
  scaleWrap.style.transform = `scale(${scale})`;
  scaleWrap.style.width = `${width}px`;
  scaleWrap.style.height = `${height}px`;
  frame.style.height = `${Math.ceil(height * scale) + 24}px`;
}

export function watchPreview() {
  const frame = document.querySelector('.preview-frame');
  const sheet = document.querySelector('.sheet');
  if (!(frame instanceof HTMLElement) || !(sheet instanceof HTMLElement)) return;
  const run = () => fitPreview(frame, sheet);
  run();
  window.addEventListener('resize', run);
  const observer = new ResizeObserver(run);
  observer.observe(sheet);
}
