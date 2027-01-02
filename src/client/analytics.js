const GA4_ID = window.PRINTABLE_CALENDAR_GA4_ID || '';

function stripUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value, location.origin);
    return url.origin + url.pathname;
  } catch {
    return '';
  }
}

function cleanPageFields() {
  return {
    page_location: stripUrl(location.href),
    page_referrer: stripUrl(document.referrer),
  };
}

export function initAnalytics() {
  if (!GA4_ID) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
  });
  const pageFields = cleanPageFields();
  window.gtag('set', pageFields);
  window.gtag('js', new Date());
  window.gtag('config', GA4_ID, {
    send_page_view: true,
    page_location: pageFields.page_location,
    page_referrer: pageFields.page_referrer,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    npa: 1,
  });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA4_ID)}`;
  document.head.appendChild(script);
}

/**
 * @param {string} name
 * @param {Record<string, string | number | boolean>} [params]
 */
export function track(name, params = {}) {
  if (!GA4_ID || typeof window.gtag !== 'function') return;
  window.gtag('set', cleanPageFields());
  window.gtag('event', name, {
    tool_page: document.body.dataset.tool || document.body.dataset.page || 'site',
    site_language: 'en',
    ...params,
  });
}
