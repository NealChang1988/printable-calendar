import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const analyticsPath = join(process.cwd(), 'src', 'client', 'analytics.js');

const CONSENT = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'granted',
};

function commands(dataLayer) {
  return (dataLayer || []).map((entry) => Array.from(entry));
}

async function runAnalytics({ href, referrer = '' }) {
  const start = new URL(href);
  const location = {
    href: start.href,
    origin: start.origin,
    pathname: start.pathname,
    search: start.search,
    hash: start.hash,
  };
  const appended = [];
  globalThis.window = globalThis;
  globalThis.PRINTABLE_CALENDAR_GA4_ID = 'G-TEST123';
  globalThis.dataLayer = [];
  globalThis.location = location;
  globalThis.document = {
    referrer,
    body: { dataset: { tool: 'monthly' } },
    createElement() {
      return { async: false, src: '' };
    },
    head: {
      appendChild(node) {
        appended.push(node);
      },
    },
  };

  const { initAnalytics } = await import(`../src/client/analytics.js?test=${Date.now()}-${Math.random()}`);
  initAnalytics();
  return { location, dataLayer: globalThis.dataLayer, appended, source: await readFile(analyticsPath, 'utf8') };
}

test('analytics.js sets consent default before gtag js and strips query and hash from page URLs', async () => {
  const source = await readFile(analyticsPath, 'utf8');
  const consentAt = source.search(/gtag\(\s*["']consent["']\s*,\s*["']default["']/);
  const jsAt = source.search(/gtag\(\s*["']js["']/);
  assert.equal(consentAt >= 0, true, 'missing gtag consent default');
  assert.equal(jsAt >= 0, true, 'missing gtag js');
  assert.equal(consentAt < jsAt, true, 'consent default must run before gtag js');
  assert.match(source, /ad_storage:\s*["']denied["']/);
  assert.match(source, /ad_user_data:\s*["']denied["']/);
  assert.match(source, /ad_personalization:\s*["']denied["']/);
  assert.match(source, /analytics_storage:\s*["']granted["']/);
  assert.match(source, /allow_google_signals:\s*false/);
  assert.match(source, /allow_ad_personalization_signals:\s*false/);
  assert.equal(source.includes('<script'), false);

  const href = 'https://calendarandplan.com/?q=SECRETGA4PROBE99&utm_source=PROBESRC#HASHPROBE99';
  const referrer = 'https://example.test/from/?q=SECRETGA4PROBE99&utm_source=PROBESRC#HASHPROBE99';
  const ran = await runAnalytics({ href, referrer });
  const queued = commands(ran.dataLayer);

  const consent = queued.find((item) => item[0] === 'consent' && item[1] === 'default');
  const js = queued.find((item) => item[0] === 'js');
  assert.ok(consent, JSON.stringify(queued));
  assert.ok(js, JSON.stringify(queued));
  assert.equal(queued.indexOf(consent) < queued.indexOf(js), true, JSON.stringify(queued));
  assert.equal(consent[2].ad_storage, CONSENT.ad_storage);
  assert.equal(consent[2].ad_user_data, CONSENT.ad_user_data);
  assert.equal(consent[2].ad_personalization, CONSENT.ad_personalization);
  assert.equal(consent[2].analytics_storage, CONSENT.analytics_storage);

  const serialized = JSON.stringify(queued);
  assert.equal(serialized.includes('SECRETGA4PROBE99'), false, serialized);
  assert.equal(serialized.includes('PROBESRC'), false, serialized);
  assert.equal(serialized.includes('HASHPROBE99'), false, serialized);
  assert.equal(serialized.includes('?q='), false, serialized);
  assert.equal(serialized.includes('#HASHPROBE99'), false, serialized);

  const set = queued.find((item) => item[0] === 'set');
  const cfg = queued.find((item) => item[0] === 'config');
  assert.ok(set && cfg, JSON.stringify(queued));
  for (const item of [set[1], cfg[2]]) {
    assert.equal(String(item.page_location).includes('?'), false, item.page_location);
    assert.equal(String(item.page_location).includes('#'), false, item.page_location);
    assert.equal(String(item.page_referrer).includes('?'), false, item.page_referrer);
    assert.equal(String(item.page_referrer).includes('#'), false, item.page_referrer);
    assert.equal(item.page_location, 'https://calendarandplan.com/');
    assert.equal(item.page_referrer, 'https://example.test/from/');
  }
  assert.equal(cfg[2].allow_google_signals, false);
  assert.equal(cfg[2].allow_ad_personalization_signals, false);
  assert.equal(cfg[2].send_page_view, true);
  assert.equal(ran.appended.length, 1);
  assert.match(ran.appended[0].src, /googletagmanager\.com\/gtag\/js\?id=G-TEST123/);

  assert.equal(ran.location.search, '?q=SECRETGA4PROBE99&utm_source=PROBESRC');
  assert.equal(ran.location.hash, '#HASHPROBE99');
});
