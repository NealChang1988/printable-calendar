import { initAnalytics } from './analytics.js';
import { initNav } from './nav.js';
import { initShare } from './share.js';
import { initTool } from './app.js';
import { watchPreview } from './preview.js';

initAnalytics();
initNav();
initShare();
initTool();
watchPreview();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
