import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { TOOL_PAGES } from '../src/content/tools.js';

const dist = join(process.cwd(), 'dist');

test('build output exists with required pages, titles, JSON-LD, og images, and footer', async () => {
  if (!(await exists(join(dist, 'index.html')))) {
    const built = spawnSync('npm', ['run', 'build'], { encoding: 'utf8', env: { ...process.env, SITE_URL: 'https://printable-calendar-preview.nealchang1988.workers.dev' } });
    assert.equal(built.status, 0, built.stderr || built.stdout);
  }

  for (const page of TOOL_PAGES) {
    const file = page.path === '/' ? join(dist, 'index.html') : join(dist, page.path.slice(1), 'index.html');
    const html = await readFile(file, 'utf8');
    const title = html.match(/<title>(.*?)<\/title>/)?.[1]?.replaceAll('&amp;', '&');
    assert.equal(title, page.title);
    assert.match(html, /<html lang="en">/);
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(json, `JSON-LD missing on ${page.path}`);
    JSON.parse(json[1]);
    const og = html.match(/property="og:image" content="([^"]+)"/);
    assert.ok(og, `og:image missing on ${page.path}`);
    const ogFile = join(dist, new URL(og[1]).pathname.slice(1));
    assert.equal((await stat(ogFile)).isFile(), true);
    assert.match(html, /href="\/privacy"/);
    assert.match(html, /href="\/about"/);
    assert.match(html, /mailto:alan.chang198807@gmail.com/);
  }

  for (const path of ['about', 'privacy']) {
    const html = await readFile(join(dist, path, 'index.html'), 'utf8');
    assert.match(html, /mailto:alan.chang198807@gmail.com/);
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    JSON.parse(json[1]);
  }

  const robots = await readFile(join(dist, 'robots.txt'), 'utf8');
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Sitemap: /);
  const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /yearly-calendar/);
});

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}