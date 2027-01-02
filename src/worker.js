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
    const redirect = canonicalRedirect(request);
    if (redirect) return redirect;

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
 * Permanent GET/HEAD redirects so live URLs match canonical, hreflang, and sitemap.
 * HTTP upgrades to HTTPS (except local hosts). Non-home HTML paths drop a trailing slash
 * in the same hop, which also avoids Cloudflare Assets' default 307.
 * @param {Request} request
 * @returns {Response | null}
 */
function canonicalRedirect(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;

  const url = new URL(request.url);
  let changed = false;
  const localHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';

  if (url.protocol === 'http:' && !localHost) {
    url.protocol = 'https:';
    changed = true;
  }

  if (shouldDropTrailingSlash(url.pathname)) {
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    changed = true;
  }

  if (!changed) return null;
  return Response.redirect(url.href, 301);
}

/**
 * Drop a trailing slash on HTML-like paths. Keep `/` and static files such as `/css/site.css`.
 * @param {string} pathname
 */
function shouldDropTrailingSlash(pathname) {
  if (pathname === '/' || !pathname.endsWith('/')) return false;
  const lastSegment = pathname.slice(0, -1).split('/').pop() || '';
  if (!lastSegment.includes('.')) return true;
  return lastSegment.toLowerCase().endsWith('.html');
}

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
    headers.set('X-Robots-Tag', 'noindex, nofollow');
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
    "style-src 'self'",
    "img-src 'self' data: blob: https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://static.cloudflareinsights.com https://cloudflareinsights.com",
    "connect-src 'self' blob: https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://static.cloudflareinsights.com https://cloudflareinsights.com",
    "font-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
