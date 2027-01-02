import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

test('worker adds security headers and optional noindex', async () => {
  const env = {
    NOINDEX: 'true',
    ASSETS: {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (url.pathname === '/csp-hashes.json') {
          return new Response(JSON.stringify(['abc']), { headers: { 'Content-Type': 'application/json' } });
        }
        return new Response('ok', { headers: { 'Content-Type': 'text/plain' } });
      },
    },
  };
  const response = await worker.fetch(new Request('https://example.test/'), env);
  assert.equal(response.headers.get('Referrer-Policy'), 'strict-origin');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.doesNotMatch(response.headers.get('Content-Security-Policy') || '', /style-src[^;]*unsafe-inline/);
  const csp = response.headers.get('Content-Security-Policy') || '';
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(csp, /https:\/\/www.googletagmanager.com/);
  assert.match(csp, /https:\/\/www.google.com/);

  const robots = await worker.fetch(new Request('https://example.test/robots.txt'), env);
  assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n');
});

test('production robots stay crawlable', async () => {
  const env = {
    NOINDEX: 'false',
    ASSETS: {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (url.pathname === '/csp-hashes.json') {
          return new Response(JSON.stringify(['abc']), { headers: { 'Content-Type': 'application/json' } });
        }
        return new Response('User-agent: *\nAllow: /\nSitemap: https://example.test/sitemap.xml\n', {
          headers: { 'Content-Type': 'text/plain' },
        });
      },
    },
  };
  const robots = await worker.fetch(new Request('https://example.test/robots.txt'), env);
  const body = await robots.text();
  assert.match(body, /Allow: \//);
  assert.match(body, /Sitemap:/);
  assert.equal(robots.headers.get('X-Robots-Tag'), null);
});
