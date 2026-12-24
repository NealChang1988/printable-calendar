import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import worker from '../src/worker.js';

const dist = join(process.cwd(), 'dist');

test('wrangler drops trailing slashes for HTML assets', async () => {
  const raw = await readFile(join(process.cwd(), 'wrangler.jsonc'), 'utf8');
  const config = JSON.parse(stripJsonc(raw));
  assert.equal(config.assets.html_handling, 'drop-trailing-slash');
});

test('sitemap locs match page canonicals and omit trailing slashes', async () => {
  await ensureDist();
  const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
  assert.ok(locs.length > 1, 'sitemap should list the homepage and tool pages');

  for (const loc of locs) {
    const url = new URL(loc);
    const htmlFile = url.pathname === '/'
      ? join(dist, 'index.html')
      : join(dist, url.pathname.slice(1), 'index.html');
    const html = await readFile(htmlFile, 'utf8');
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    assert.equal(canonical, loc, `canonical should match sitemap loc ${loc}`);
    if (url.pathname === '/') {
      assert.equal(loc.endsWith('/'), true);
    } else {
      assert.equal(url.pathname.endsWith('/'), false, `${loc} should not end with /`);
      assert.equal(loc.endsWith('/'), false, `${loc} should not end with /`);
    }
  }
});

test('worker issues 301 canonical redirects for HTTP and trailing slashes', async () => {
  const env = mockEnv();

  await assertRedirect(env, 'http://calendarandplan.com/', 'https://calendarandplan.com/');
  await assertRedirect(
    env,
    'http://calendarandplan.com/weekly-planner/',
    'https://calendarandplan.com/weekly-planner',
  );
  await assertRedirect(
    env,
    'https://calendarandplan.com/weekly-planner/',
    'https://calendarandplan.com/weekly-planner',
  );
  await assertRedirect(
    env,
    'https://calendarandplan.com/weekly-planner/?year=2028&month=2',
    'https://calendarandplan.com/weekly-planner?year=2028&month=2',
  );

  const home = await worker.fetch(new Request('https://calendarandplan.com/'), env);
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('Location'), null);
});

async function assertRedirect(env, from, to) {
  const response = await worker.fetch(new Request(from), env);
  assert.equal(response.status, 301, `${from} should 301`);
  assert.equal(response.headers.get('Location'), to);
}

function mockEnv() {
  return {
    NOINDEX: 'false',
    ASSETS: {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (url.pathname === '/csp-hashes.json') {
          return new Response(JSON.stringify(['abc']), { headers: { 'Content-Type': 'application/json' } });
        }
        return new Response('ok', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      },
    },
  };
}

async function ensureDist() {
  if (await exists(join(dist, 'index.html'))) return;
  const built = spawnSync('npm', ['run', 'build'], {
    encoding: 'utf8',
    env: { ...process.env, SITE_URL: 'https://printable-calendar-preview.nealchang1988.workers.dev' },
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** @param {string} text */
function stripJsonc(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}
