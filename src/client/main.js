import { initAnalytics } from './analytics.js';
import { initNav } from './nav.js';
import { initShare } from './share.js';
import { initTool } from './app.js';
import { initExtensionTool } from './extension-app.js';
import { watchPreview } from './preview.js';
import { initSearch } from './search.js';

initAnalytics();
initNav();
initSearch();
initShare();
initTool();
initExtensionTool();
watchPreview();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
