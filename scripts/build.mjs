import { createHash } from 'node:crypto';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATIC_PAGES, TOOL_GROUPS, TOOL_PAGES } from '../src/content/tools.js';
import { extensionDefaults } from '../src/lib/extension-defaults.js';
import { buildExtensionModel } from '../src/lib/extension-models.js';
import { renderExtensionSheetHtml } from '../src/lib/extension-html.js';
import { renderOgPng } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://printable-calendar-preview.nealchang1988.workers.dev').replace(/\/$/, '');
const GA4_ID = process.env.GA4_ID || '';

await rm(dist, { recursive: true, force: true });
await mkdir(join(dist, 'js', 'lib'), { recursive: true });
await mkdir(join(dist, 'js', 'vendor'), { recursive: true });
await mkdir(join(dist, 'css'), { recursive: true });
await mkdir(join(dist, 'og'), { recursive: true });

await cp(join(root, 'src', 'styles', 'site.css'), join(dist, 'css', 'site.css'));
for (const name of [
  'print-letter-portrait.css',
  'print-letter-landscape.css',
  'print-a4-portrait.css',
  'print-a4-landscape.css',
  'print-letter-portrait-legacy.css',
  'print-letter-landscape-legacy.css',
  'print-a4-portrait-legacy.css',
  'print-a4-landscape-legacy.css',
]) {
  await cp(join(root, 'src', 'styles', name), join(dist, 'css', name));
}
await cp(join(root, 'src', 'lib'), join(dist, 'js', 'lib'), { recursive: true });
await cp(join(root, 'src', 'client'), join(dist, 'js'), { recursive: true });
await cp(join(root, 'node_modules', 'pdf-lib', 'dist', 'pdf-lib.esm.min.js'), join(dist, 'js', 'vendor', 'pdf-lib.esm.min.js'));

await writeFile(join(dist, 'js', 'config.js'), `window.PRINTABLE_CALENDAR_GA4_ID = ${JSON.stringify(GA4_ID)};\n`);
await writeFile(join(dist, 'favicon.svg'), faviconSvg());
await writeFile(join(dist, 'manifest.webmanifest'), JSON.stringify(manifest(), null, 2));
await writeFile(join(dist, 'sw.js'), "self.addEventListener('install', (event) => { self.skipWaiting(); });\nself.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });\n");
await writeFile(join(dist, 'robots.txt'), robotsTxt());
await writeFile(join(dist, 'sitemap.xml'), sitemapXml());

const hashes = new Set();

for (const page of TOOL_PAGES) {
  const html = toolHtml(page);
  collectHashes(html, hashes);
  await writePage(page.path, html);
  await writeOg(page.path, page.name, page.lede);
}

for (const page of STATIC_PAGES) {
  const html = staticHtml(page);
  collectHashes(html, hashes);
  await writePage(page.path, html);
  await writeOg(page.path, page.name, page.description);
}

const notFound = notFoundHtml();
collectHashes(notFound, hashes);
await writeFile(join(dist, '404.html'), notFound);
await writeOg('/404', 'Page not found', 'That page is not on this site.');

await writeFile(join(dist, 'csp-hashes.json'), JSON.stringify([...hashes]));
console.log(`Built ${TOOL_PAGES.length + STATIC_PAGES.length + 1} pages into dist/ with SITE_URL=${SITE_URL}`);

async function writePage(path, html) {
  if (path === '/') {
    await writeFile(join(dist, 'index.html'), html);
    return;
  }
  const dir = join(dist, path.slice(1));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'index.html'), html);
}

function collectHashes(html, hashes) {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let match;
  while ((match = re.exec(html))) {
    hashes.add(createHash('sha256').update(match[1]).digest('base64'));
  }
}

function abs(path) {
  return path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`;
}

function ogPath(path) {
  const slug = path === '/' ? 'home' : path.replace(/^\//, '').replace(/\//g, '-');
  return `/og/${slug}.png`;
}

function toolHtml(page) {
  if (page.extension) return extensionHtml(page);
  const group = TOOL_GROUPS.find((item) => item.tools.some((tool) => tool.path === page.path));
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: page.name,
        url: abs(page.path),
        inLanguage: 'en',
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Printable Calendar', item: abs('/') },
          { '@type': 'ListItem', position: 2, name: page.name, item: abs(page.path) },
        ],
      },
    ],
  };

  return layout({
    title: page.title,
    description: page.description,
    path: page.path,
    tool: page.tool,
    jsonLd,
    body: `
      ${header()}
      <main>
        <section class="hero wrap">
          <h1>${escapeHtml(page.name)}</h1>
          <p class="lede">${escapeHtml(page.lede)}</p>
          <p class="store-note">Your settings and notes stay in this browser on this device. Nothing is uploaded.</p>
        </section>
        <div class="wrap">
          <nav class="tabs" aria-label="Tools in this group">
            ${group.tools.map((tool) => `<a href="${tool.path}"${tool.path === page.path ? ' aria-current="page"' : ''}>${escapeHtml(tool.name)}</a>`).join('')}
          </nav>
          <div class="actions">
            <button class="big" id="print-btn" type="button">Print</button>
            <button class="big" id="pdf-btn" type="button">Download PDF</button>
            <button class="ghost" id="send-btn" type="button">Send PDF</button>
          </div>
          <div class="workspace">
            <aside class="settings" aria-label="Settings"></aside>
            <div class="preview-pane">
              <div class="preview-frame">
                <div class="preview-scale">
                  <article class="sheet letter portrait" id="print-root"></article>
                </div>
              </div>
              ${page.tool === 'monthly' ? dayEditor() : ''}
            </div>
          </div>
          <div class="actions no-print">
            <button class="ghost" id="example-btn" type="button">Load example</button>
            <button class="ghost" id="clear-btn" type="button">Clear and start over</button>
            <button class="ghost" id="reset-btn" type="button">Reset defaults</button>
          </div>
          <section class="how">
            <h2>How to use</h2>
            <div class="how-grid">
              ${page.how.map((step, i) => `<div class="how-card"><strong>${i + 1}</strong><p>${escapeHtml(step)}</p></div>`).join('')}
            </div>
          </section>
          <section class="example">
            <h2>Example</h2>
            <div class="example-grid">
              <div class="example-card"><h3>Before</h3><p>${escapeHtml(page.exampleBefore)}</p></div>
              <div class="example-card"><h3>After</h3><p>${escapeHtml(page.exampleAfter)}</p></div>
            </div>
          </section>
          <section class="guide">
            <h2>How to choose</h2>
            <p>${escapeHtml(page.choose)}</p>
            <h2>When to use this</h2>
            <p>${escapeHtml(page.situations)}</p>
            <h2>How to use this page</h2>
            <p>${escapeHtml(page.how.join(' '))}</p>
          </section>
          <section class="faq">
            <h2>FAQ</h2>
            ${page.faqs.map((faq) => `<details open><summary>${escapeHtml(faq.q)}</summary><p>${escapeHtml(faq.a)}</p></details>`).join('')}
          </section>
          <section class="share-block">
            <h2>Take it with you</h2>
            <div class="actions">
              <button class="ghost" id="copy-link-btn" type="button">Copy result link</button>
            </div>
            <h2>Share this tool</h2>
            <div class="actions">
              <button class="share-btn" type="button" data-copy-tool>Copy tool URL</button>
              <a class="share-btn" data-share="pinterest" href="https://pinterest.com/pin/create/button/?url=${encodeURIComponent(abs(page.path))}&description=${encodeURIComponent(page.name)}">Share on Pinterest</a>
              <a class="share-btn" data-share="facebook" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(abs(page.path))}">Share on Facebook</a>
              <a class="share-btn" data-share="email" href="mailto:?subject=${encodeURIComponent(page.name)}&body=${encodeURIComponent(abs(page.path))}">Share by Email</a>
            </div>
          </section>
          <section class="related">
            <h2>Related tools</h2>
            <p>${page.related.map((path) => {
              const target = TOOL_PAGES.find((item) => item.path === path);
              return `<a href="${path}">${escapeHtml(target.name)}</a>`;
            }).join(' · ')}</p>
          </section>
          ${page.path === '/' ? plannerCards() : ''}
        </div>
      </main>
      ${footer()}
    `,
  });
}

function plannerCards() {
  const planners = TOOL_GROUPS.find((group) => group.id === 'planners');
  return `
          <section class="planner-cards">
            <h2>Planners</h2>
            <div class="card-grid">
              ${planners.tools.map((tool) => `<a class="tool-card" href="${tool.path}"><strong>${escapeHtml(tool.name)}</strong></a>`).join('')}
            </div>
          </section>`;
}

function extensionHtml(page) {
  const group = TOOL_GROUPS.find((item) => item.tools.some((tool) => tool.path === page.path));
  const defaults = extensionDefaults(page.tool);
  const model = buildExtensionModel(page.tool, defaults);
  const preview = renderExtensionSheetHtml(model, defaults);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: page.name,
        url: abs(page.path),
        inLanguage: 'en',
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Printable Calendar', item: abs('/') },
          { '@type': 'ListItem', position: 2, name: page.name, item: abs(page.path) },
        ],
      },
    ],
  };
  const shareUrl = abs(page.path);
  return layout({
    title: page.title,
    description: page.description,
    path: page.path,
    tool: page.tool,
    jsonLd,
    body: `
      ${header()}
      <main>
        <section class="hero wrap">
          <h1>${escapeHtml(page.name)}</h1>
          <p class="lede">${escapeHtml(page.lede)}</p>
          <p class="store-note">Your settings stay in this browser on this device. Nothing is uploaded.</p>
        </section>
        <div class="wrap">
          <nav class="tabs" aria-label="Tools in this group">
            ${group.tools.map((tool) => `<a href="${tool.path}"${tool.path === page.path ? ' aria-current="page"' : ''}>${escapeHtml(tool.name)}</a>`).join('')}
          </nav>
          <div class="actions">
            <button class="big" id="print-btn" type="button">Print</button>
            <button class="big" id="pdf-btn" type="button">Download PDF</button>
            <button class="ghost" id="print-blank-btn" type="button">Print blank</button>
            ${page.tool === 'seating-chart' ? '<button class="ghost" id="csv-btn" type="button">Export CSV</button>' : ''}
            <button class="ghost" id="copy-result-btn" type="button">Copy result</button>
          </div>
          <div class="workspace">
            <aside class="settings" aria-label="Settings"></aside>
            <div class="preview-pane">
              <div class="preview-frame">
                <div class="preview-scale">
                  ${preview}
                </div>
              </div>
            </div>
          </div>
          <div class="actions no-print">
            <button class="ghost" id="example-btn" type="button">Load example</button>
            <button class="ghost" id="clear-btn" type="button">Clear and start over</button>
            <button class="ghost" id="reset-btn" type="button">Reset defaults</button>
          </div>
          <section class="guide">
            <h2>When to use this planner</h2>
            ${page.when.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('')}
          </section>
          <section class="example">
            <h2>Before &amp; After example</h2>
            <div class="example-grid">
              <div class="example-card"><h3>Before</h3><p>${escapeHtml(page.before)}</p></div>
              <div class="example-card"><h3>After</h3><p>${escapeHtml(page.after)}</p></div>
            </div>
          </section>
          <section class="guide">
            <h2>Fields, date &amp; formula rules</h2>
            <div class="table-scroll">
              <table class="plan-table spec-table">
                <thead><tr><th>Field or rule</th><th>Specification</th></tr></thead>
                <tbody>
                  ${page.rules.map((row) => `<tr><td>${escapeHtml(row[0])}</td><td>${escapeHtml(row[1])}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
          </section>
          <section class="guide">
            <h2>Common mistakes &amp; reading the output</h2>
            ${page.mistakes.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('')}
          </section>
          <section class="qa">
            <h2>Q&amp;A</h2>
            ${page.faqs.map((faq) => `<article class="qa-item"><h3>${escapeHtml(faq.q)}</h3><p>${escapeHtml(faq.a)}</p></article>`).join('')}
          </section>
          <section class="share-block">
            <h2>Take it with you</h2>
            <p>Download the PDF or print the sheet, then keep the paper copy with you. The file stays on your device.</p>
            <h2>Share this tool</h2>
            <div class="actions">
              <a class="share-btn" data-share="email" href="mailto:?subject=${encodeURIComponent(page.name)}&body=${encodeURIComponent(shareUrl)}">Email</a>
              <a class="share-btn" data-share="reddit" href="https://www.reddit.com/submit?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(page.name)}">Reddit</a>
              <a class="share-btn" data-share="x" href="https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(page.name)}">X</a>
              <button class="share-btn" type="button" data-copy-tool>Copy tool URL</button>
            </div>
          </section>
          <section class="related">
            <h2>Related tools</h2>
            <p>${page.related.map((path) => {
              const target = TOOL_PAGES.find((item) => item.path === path);
              return `<a href="${path}">${escapeHtml(target.name)}</a>`;
            }).join(' · ')}</p>
          </section>
        </div>
      </main>
      ${footer()}
    `,
  });
}

function staticHtml(page) {
  const isPrivacy = page.path === '/privacy';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: page.name,
    url: abs(page.path),
  };
  const content = isPrivacy ? privacyBody() : aboutBody();
  return layout({
    title: page.title,
    description: page.description,
    path: page.path,
    page: page.path.slice(1),
    jsonLd,
    body: `${header()}<main class="wrap"><h1>${escapeHtml(page.name)}</h1>${content}</main>${footer()}`,
  });
}

function notFoundHtml() {
  return layout({
    title: 'Page not found – Printable Calendar',
    description: 'That page is not on Printable Calendar.',
    path: '/404',
    page: '404',
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Page not found', url: abs('/404') },
    body: `${header()}<main class="wrap"><h1>Page not found</h1><p>That address is not a tool on this site. Open the <a href="/">Monthly Calendar</a> or use Menu to pick another tool.</p></main>${footer()}`,
  });
}

function layout({ title, description, path, tool, page, jsonLd, body }) {
  const canonical = abs(path === '/404' ? '/' : path);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${canonical}">
  <link rel="alternate" hreflang="en" href="${canonical}">
  <link rel="alternate" hreflang="x-default" href="${canonical}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:type" content="website">
  <meta property="og:image" content="${SITE_URL}${ogPath(path)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="stylesheet" href="/css/site.css">
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>
<body${tool ? ` data-tool="${tool}"` : ''}${page ? ` data-page="${page}"` : ''}>
  <a class="skip" href="#print-root">Skip to preview</a>
  ${body}
  <script src="/js/config.js"></script>
  <script type="module" src="/js/main.js"></script>
</body>
</html>`;
}

function header() {
  return `
  <header class="site-header wrap">
    <a class="brand" href="/">Printable Calendar</a>
    <nav class="desk-nav" aria-label="Tools">
      ${TOOL_GROUPS.map((group) => `
        <div class="drop">
          <button type="button" aria-expanded="false">${escapeHtml(group.label)}</button>
          <div class="drop-menu">
            ${group.tools.map((tool) => `<a href="${tool.path}">${escapeHtml(tool.name)}</a>`).join('')}
          </div>
        </div>`).join('')}
    </nav>
    <form class="tool-search" role="search" action="/" method="get">
      <input id="tool-search" type="search" placeholder="Search tools" aria-label="Search tools" autocomplete="off">
      <div id="tool-search-results" hidden></div>
      <div id="tool-search-index" hidden>
        ${TOOL_GROUPS.flatMap((group) => group.tools).map((tool) => `<a href="${tool.path}">${escapeHtml(tool.name)}</a>`).join('')}
      </div>
    </form>
    <button class="menu-btn" type="button" aria-expanded="false">Menu</button>
  </header>
  <div class="mobile-panel wrap">
    ${TOOL_GROUPS.map((group) => `
      <section>
        <h2>${escapeHtml(group.label)}</h2>
        ${group.tools.map((tool) => `<a href="${tool.path}">${escapeHtml(tool.name)}</a>`).join('')}
      </section>`).join('')}
  </div>`;
}

function footer() {
  return `
  <footer class="site-footer wrap">
    <nav>
      <a href="/privacy">Privacy</a>
      <a href="/about">About</a>
      <a href="mailto:alan.chang198807@gmail.com">Feedback</a>
    </nav>
    <p class="hint">Add this site to your home screen from the browser menu if you print calendars often.</p>
  </footer>`;
}

function dayEditor() {
  return `
    <div class="day-editor" id="day-editor">
      <label for="day-note">Note for the selected day (up to 3 lines)</label>
      <textarea id="day-note" maxlength="180"></textarea>
      <button class="chip" id="save-note" type="button">Save day note</button>
    </div>`;
}

function aboutBody() {
  return `
    <p>Printable Calendar makes blank calendars, planners, and lists that you can print or save as a PDF. Everything is calculated in your browser. You do not need an account.</p>
    <p>The site includes monthly, yearly, weekly, and quarterly calendars, plus weekly and daily planners, a class timetable, a work schedule, and printable lists.</p>
    <p>Questions or problems: <a href="mailto:alan.chang198807@gmail.com">alan.chang198807@gmail.com</a>.</p>`;
}

function privacyBody() {
  return `
    <p>Printable Calendar does not ask you to sign in and does not collect your name. Calendar settings, notes, class lists, grocery items, employee names, and planner settings stay in this browser on this device. They are not uploaded to our server. Seating Chart Maker saves guest names on this device only if you check Save on this device.</p>
    <p>If analytics is turned on later, Google Analytics 4 may use browser cookies to count anonymous visits. Those reports do not include the notes, lists, or names you type. We do not collect the text you enter into a tool.</p>
    <p>The site may show third-party ads in the future, such as Google AdSense. Ad partners may use cookies to measure ads. Tool previews, Print, and Download PDF stay free of ads.</p>
    <p>Questions: <a href="mailto:alan.chang198807@gmail.com">alan.chang198807@gmail.com</a>.</p>`;
}

function robotsTxt() {
  const bots = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot'];
  return [
    'User-agent: *',
    'Allow: /',
    ...bots.flatMap((bot) => ['', `User-agent: ${bot}`, 'Allow: /']),
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    '',
  ].join('\n');
}

function sitemapXml() {
  const updated = new Set([
    '/',
    '/work-schedule-maker',
    '/weekly-planner',
    '/daily-planner',
    '/checklist-maker',
    '/to-do-list',
    '/quarterly-calendar',
    '/weekly-calendar',
    ...TOOL_PAGES.filter((page) => page.extension).map((page) => page.path),
  ]);
  const urls = [...TOOL_PAGES, ...STATIC_PAGES].map((page) => {
    const lastmod = updated.has(page.path) ? '<lastmod>2027-01-02</lastmod>' : '';
    return `  <url><loc>${abs(page.path)}</loc>${lastmod}</url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function manifest() {
  return {
    name: 'Printable Calendar',
    short_name: 'Calendar',
    start_url: '/',
    display: 'standalone',
    background_color: '#f3efe6',
    theme_color: '#1d4e89',
    lang: 'en',
    icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}

function faviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#1d4e89"/><rect x="12" y="16" width="40" height="36" rx="4" fill="#fffdf8"/><rect x="12" y="16" width="40" height="10" fill="#9b2335"/><text x="32" y="42" text-anchor="middle" font-size="16" font-family="Arial" fill="#1c1917">31</text></svg>`;
}

async function writeOg(path, title, subtitle) {
  const slug = path === '/' ? 'home' : path.replace(/^\//, '').replace(/\//g, '-');
  await writeFile(join(dist, 'og', `${slug}.png`), renderOgPng(title, subtitle));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
