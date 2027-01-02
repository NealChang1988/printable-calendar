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

test('built HTML has no FAQPage or HowTo JSON-LD and keeps WebApplication JSON-LD', async () => {
  if (!(await exists(join(dist, 'index.html')))) {
    const built = spawnSync('npm', ['run', 'build'], { encoding: 'utf8', env: { ...process.env, SITE_URL: 'https://printable-calendar-preview.nealchang1988.workers.dev' } });
    assert.equal(built.status, 0, built.stderr || built.stdout);
  }

  const htmlFiles = [
    join(dist, 'index.html'),
    join(dist, '404.html'),
    join(dist, 'about', 'index.html'),
    join(dist, 'privacy', 'index.html'),
    ...TOOL_PAGES.filter((page) => page.path !== '/').map((page) => join(dist, page.path.slice(1), 'index.html')),
  ];

  for (const file of htmlFiles) {
    const html = await readFile(file, 'utf8');
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.ok(blocks.length > 0, `JSON-LD missing in ${file}`);
    const types = [];
    for (const block of blocks) {
      const data = JSON.parse(block[1]);
      collectJsonLdTypes(data, types);
      assert.equal(block[1].includes('"FAQPage"'), false, `FAQPage JSON-LD still present in ${file}`);
      assert.equal(block[1].includes('"HowTo"'), false, `HowTo JSON-LD still present in ${file}`);
    }
    assert.equal(types.includes('FAQPage'), false, `FAQPage type still present in ${file}`);
    assert.equal(types.includes('HowTo'), false, `HowTo type still present in ${file}`);
  }

  for (const page of TOOL_PAGES) {
    const file = page.path === '/' ? join(dist, 'index.html') : join(dist, page.path.slice(1), 'index.html');
    const html = await readFile(file, 'utf8');
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(json, `JSON-LD missing on ${page.path}`);
    const data = JSON.parse(json[1]);
    const types = collectJsonLdTypes(data, []);
    assert.equal(types.includes('WebApplication'), true, `WebApplication JSON-LD missing on ${page.path}`);
    assert.equal(types.includes('BreadcrumbList'), true, `BreadcrumbList JSON-LD missing on ${page.path}`);
    if (page.extension) {
      assert.match(html, /<h2>Q&amp;A<\/h2>/);
      assert.match(html, /When to use this planner/);
      assert.match(html, /Fields, date &amp; formula rules/);
    } else {
      assert.match(html, /<section class="faq">/);
      assert.match(html, /<h2>FAQ<\/h2>/);
    }
    for (const faq of page.faqs) {
      assert.match(html, new RegExp(escapeRegExp(faq.q)));
      assert.match(html, new RegExp(escapeRegExp(faq.a).replaceAll('&gt;', '&amp;gt;')));
    }
  }
});

function collectJsonLdTypes(value, types) {
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLdTypes(item, types);
    return types;
  }
  if (value && typeof value === 'object') {
    const type = value['@type'];
    if (typeof type === 'string') types.push(type);
    else if (Array.isArray(type)) {
      for (const item of type) {
        if (typeof item === 'string') types.push(item);
      }
    }
    for (const nested of Object.values(value)) collectJsonLdTypes(nested, types);
  }
  return types;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}