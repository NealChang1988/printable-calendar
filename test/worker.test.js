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
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
  const csp = response.headers.get('Content-Security-Policy') || '';
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(csp, /https:\/\/www.googletagmanager.com/);
  assert.match(csp, /https:\/\/www.google.com/);
});
