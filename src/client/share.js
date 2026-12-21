import { track } from './analytics.js';

export function initShare() {
  const pageUrl = `${location.origin}${location.pathname}`;
  document.querySelectorAll('[data-copy-tool]').forEach((button) => {
    button.addEventListener('click', async () => {
      await navigator.clipboard.writeText(pageUrl);
      button.textContent = 'Tool URL copied';
      track('copy_tool_url');
    });
  });
  document.querySelectorAll('[data-share]').forEach((link) => {
    link.addEventListener('click', () => {
      track('share_tool', { share_target: link.getAttribute('data-share') || 'unknown' });
    });
  });
}

/**
 * @param {string} filename
 * @param {Blob} blob
 */
export async function sendPdf(filename, blob) {
  const file = new File([blob], filename, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: filename });
    return true;
  }
  return false;
}
