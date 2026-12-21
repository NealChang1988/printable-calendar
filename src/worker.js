const SECURITY_HEADERS = {
  'Referrer-Policy': 'strict-origin',
  'X-Content-Type-Options': 'nosniff',
};

/** @type {string[] | null} */
let cachedHashes = null;

export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch: (request: Request) => Promise<Response> }, NOINDEX?: string }} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/robots.txt') {
      if (String(env.NOINDEX).toLowerCase() === 'true') {
        const blocked = new Response('User-agent: *\nDisallow: /\n', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
        return withHeaders(blocked, env, await scriptHashes(env, request));
      }
      const robots = await env.ASSETS.fetch(request);
      return withHeaders(robots, env, await scriptHashes(env, request));
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return withHeaders(assetResponse, env, await scriptHashes(env, request));
  },
};

/**
 * @param {Request} request
 * @param {{ ASSETS: { fetch: (request: Request) => Promise<Response> } }} env
 */
async function scriptHashes(env, request) {
  if (cachedHashes) return cachedHashes;
  const hashUrl = new URL('/csp-hashes.json', request.url);
  const response = await env.ASSETS.fetch(new Request(hashUrl));
  if (!response.ok) {
    cachedHashes = [];
    return cachedHashes;
  }
  cachedHashes = await response.json();
  return cachedHashes;
}

/**
 * @param {Response} response
 * @param {{ NOINDEX?: string }} env
 * @param {string[]} hashes
 */
function withHeaders(response, env, hashes) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  headers.set('Content-Security-Policy', contentSecurityPolicy(hashes));
  if (String(env.NOINDEX).toLowerCase() === 'true') {
    headers.set('X-Robots-Tag', 'noindex');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** @param {string[]} hashes */
function contentSecurityPolicy(hashes) {
  const hashSrc = hashes.map((hash) => `'sha256-${hash}'`).join(' ');
  return [
    "default-src 'self'",
    `script-src 'self' ${hashSrc} https://www.googletagmanager.com`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://static.cloudflareinsights.com https://cloudflareinsights.com",
    "connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://static.cloudflareinsights.com https://cloudflareinsights.com",
    "font-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
