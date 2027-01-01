import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import puppeteer from 'puppeteer-core';
import * as PDFLib from 'pdf-lib';

const dist = join(process.cwd(), 'dist');

test('QA fixes: typing, print, class range, and Unicode PDF', { timeout: 300000 }, async () => {
  /** @type {{ url: string, close: () => void } | undefined} */
  let server;
  /** @type {import('puppeteer-core').Browser | undefined} */
  let browser;
  try {
    server = await serveDist();
    browser = await puppeteer.launch({
      executablePath: resolveChrome(),
      headless: true,
      args: ['--no-sandbox', '--disable-gpu'],
    });
    const page = await browser.newPage();

    for (const viewport of [{ width: 1280, height: 900 }, { width: 375, height: 812 }]) {
      await page.setViewport(viewport);
      for (const path of ['/checklist-maker', '/grocery-list', '/habit-tracker', '/work-schedule-maker']) {
        await openTool(page, server.url, path);
        await page.click('#clear-btn');
        const textarea = await page.$('.settings textarea');
        assert.ok(textarea, `${path} missing textarea`);
        await textarea.click();
        for (const [index, word] of ['Milk', 'Eggs', 'Bread'].entries()) {
          await page.keyboard.type(word, { delay: 10 });
          await sleep(600);
          assert.equal(
            await page.evaluate(() => document.activeElement?.tagName),
            'TEXTAREA',
            `${path} ${viewport.width}px lost focus after ${word}`,
          );
          if (index < 2) await page.keyboard.press('Enter');
        }
        assert.equal(await page.$eval('.settings textarea', (el) => el.value), 'Milk\nEggs\nBread');
        const preview = await page.$eval('.sheet', (el) => el.textContent || '');
        assert.match(preview, /Milk/);
        assert.match(preview, /Eggs/);
        assert.match(preview, /Bread/);
      }
    }

    await page.setViewport({ width: 1280, height: 900 });
    await openTool(page, server.url, '/class-schedule-maker');
    await page.click('#clear-btn');
    await page.$eval('#class-name', (el) => { el.value = 'Math'; });
    await page.select('.settings select', 'Mon');
    await page.$eval('#class-start', (el) => { el.value = '09:00'; });
    await page.$eval('#class-end', (el) => { el.value = '10:30'; });
    await page.click('#add-class');
    const classNames = await page.$$eval('td[data-class-name]', (cells) => [...new Set(cells.map((cell) => cell.dataset.className))]);
    assert.deepEqual(classNames, ['Math']);
    assert.equal(await page.$('#overlap-warning'), null);
    assert.doesNotMatch(await page.$eval('.sheet', (el) => el.textContent || ''), /History/);

    const printCases = [
      {
        path: '/',
        paper: 'letter',
        orientation: 'portrait',
        size: { width: 612, height: 792 },
        expect: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      },
      {
        path: '/yearly-calendar',
        paper: 'letter',
        orientation: 'landscape',
        size: { width: 792, height: 612 },
        expect: ['January', 'April', 'August', 'December'],
      },
      {
        path: '/quarterly-calendar',
        paper: 'letter',
        orientation: 'landscape',
        size: { width: 792, height: 612 },
        expect: ['April', 'May', 'June'],
        setup: async (page) => {
          await page.click('[data-setting="year"][data-value="2027"]');
          await page.click('[data-setting="quarter"][data-value="2"]');
        },
      },
      {
        path: '/habit-tracker',
        paper: 'letter',
        orientation: 'landscape',
        size: { width: 792, height: 612 },
        expect: ['Habit', '1', '21', '28'],
        setup: async (page) => {
          await page.click('[data-setting="year"][data-value="2027"]');
          await page.click('[data-setting="month"][data-value="2"]');
        },
      },
      {
        path: '/to-do-list',
        paper: 'letter',
        orientation: 'portrait',
        size: { width: 612, height: 792 },
        expect: ['To Do'],
      },
    ];

    for (const item of printCases) {
      await openTool(page, server.url, item.path);
      if (item.setup) await item.setup(page);
      const pageStyle = await page.$eval('#print-page-style', (el) => el.textContent || '');
      assert.match(pageStyle, new RegExp(`size:\\s*${item.paper}\\s+${item.orientation}`));
      await page.setViewport({
        width: item.orientation === 'landscape' ? 1056 : 816,
        height: item.orientation === 'landscape' ? 816 : 1056,
      });
      await page.emulateMediaType('print');
      const layout = await page.evaluate((expected) => {
        const sheet = document.querySelector('.sheet');
        if (!(sheet instanceof HTMLElement)) return { ok: false, reason: 'missing sheet' };
        const sheetBox = sheet.getBoundingClientRect();
        const text = sheet.textContent || '';
        const missing = expected.filter((value) => !text.includes(value));
        const nodes = [...sheet.querySelectorAll('th, td, h2, h3, .todo-box')];
        const clipped = nodes.filter((node) => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && (box.right > sheetBox.right + 1.5 || box.left < sheetBox.left - 1.5);
        }).length;
        const boxes = [...sheet.querySelectorAll('.todo-box')].map((node) => {
          const box = node.getBoundingClientRect();
          return { width: box.width, height: box.height };
        });
        return {
          ok: missing.length === 0 && clipped === 0,
          missing,
          clipped,
          boxes,
          sheetWidth: sheetBox.width,
        };
      }, item.expect);
      assert.equal(layout.ok, true, `${item.path} print layout ${JSON.stringify(layout)}`);
      if (item.path === '/to-do-list') {
        assert.ok(layout.boxes.length > 0, 'to-do checkboxes missing');
        for (const box of layout.boxes) {
          assert.ok(Math.abs(box.width - box.height) <= 1, `checkbox not square ${box.width}x${box.height}`);
          assert.ok(box.width >= 12 && box.height >= 12, `checkbox too small ${box.width}x${box.height}`);
        }
      }
      const printed = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      const printedDoc = await PDFLib.PDFDocument.load(printed);
      assert.equal(printedDoc.getPageCount(), 1, `${item.path} printed ${printedDoc.getPageCount()} pages`);
      const printedSize = printedDoc.getPage(0).getSize();
      assert.equal(Math.round(printedSize.width), item.size.width, `${item.path} print width ${printedSize.width}`);
      assert.equal(Math.round(printedSize.height), item.size.height, `${item.path} print height ${printedSize.height}`);
      await page.emulateMediaType('screen');
    }

    for (const paper of ['letter', 'a4']) {
      await openTool(page, server.url, '/quarterly-calendar');
      await page.click('[data-setting="year"][data-value="2027"]');
      await page.click('[data-setting="quarter"][data-value="2"]');
      await page.click(`[data-setting="paper"][data-value="${paper}"]`);
      await page.click('[data-setting="orientation"][data-value="portrait"]');
      const pageStyle = await page.$eval('#print-page-style', (el) => el.textContent || '');
      assert.match(pageStyle, new RegExp(`size:\\s*${paper === 'a4' ? 'A4' : 'letter'}\\s+portrait`));
      await page.setViewport({ width: paper === 'a4' ? 794 : 816, height: paper === 'a4' ? 1123 : 1056 });
      await page.emulateMediaType('print');
      const months = await page.$$eval('[data-month]', (nodes) => nodes.map((node) => node.dataset.month));
      assert.deepEqual(months, ['April 2027', 'May 2027', 'June 2027']);
      const mayRows = await page.$$eval('[data-month="May 2027"] tbody tr', (rows) => rows.length);
      assert.equal(mayRows, 6, `May 2027 should span 6 week rows, got ${mayRows}`);
      const printed = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      const printedDoc = await PDFLib.PDFDocument.load(printed);
      assert.equal(printedDoc.getPageCount(), 1, `/quarterly-calendar ${paper} portrait printed ${printedDoc.getPageCount()} pages`);
      const printLayout = await page.evaluate(() => {
        const sheet = document.querySelector('.sheet');
        const months = [...document.querySelectorAll('[data-month]')].map((node) => {
          const heading = node.querySelector('h3');
          const grid = node.querySelector('table');
          return {
            title: node.dataset.month,
            heading: heading?.textContent || '',
            hasGrid: Boolean(grid),
            headingBottom: heading?.getBoundingClientRect().bottom ?? 0,
            gridTop: grid?.getBoundingClientRect().top ?? 0,
            gridBottom: grid?.getBoundingClientRect().bottom ?? 0,
          };
        });
        return {
          sheetBottom: sheet?.getBoundingClientRect().bottom ?? 0,
          months,
        };
      });
      assert.deepEqual(printLayout.months.map((month) => month.title), ['April 2027', 'May 2027', 'June 2027']);
      for (const month of printLayout.months) {
        assert.equal(month.heading, month.title);
        assert.equal(month.hasGrid, true, `${month.title} missing calendar grid`);
        assert.ok(month.gridTop >= month.headingBottom - 1, `${month.title} heading separated from its grid`);
        assert.ok(month.gridBottom <= printLayout.sheetBottom + 1, `${month.title} grid clipped`);
      }
      const printedSize = printedDoc.getPage(0).getSize();
      if (paper === 'letter') {
        assert.equal(Math.round(printedSize.width), 612);
        assert.equal(Math.round(printedSize.height), 792);
      } else {
        assert.ok(Math.abs(printedSize.width - 595.28) < 1, `A4 portrait width ${printedSize.width}`);
        assert.ok(Math.abs(printedSize.height - 841.89) < 1, `A4 portrait height ${printedSize.height}`);
      }
      await page.emulateMediaType('screen');
    }

    await page.setViewport({ width: 1280, height: 900 });
    const todoBoxes = await (async () => {
      await openTool(page, server.url, '/to-do-list');
      return page.$$eval('.todo-box', (nodes) => nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { width: box.width, height: box.height };
      }));
    })();
    for (const box of todoBoxes) {
      assert.ok(Math.abs(box.width - box.height) <= 1, `screen checkbox not square ${box.width}x${box.height}`);
      assert.ok(box.width >= 12, `screen checkbox width ${box.width}`);
    }

    await openTool(page, server.url, '/class-schedule-maker');
    await addClass(page, 'Early Swim', 'Wed', '06:30', '07:30');
    await addClass(page, 'Yoga', 'Tue', '18:00', '19:00');
    await addClass(page, 'Evening Yoga', 'Tue', '19:00', '20:00');
    assert.equal(await page.$eval('.class-grid tr[data-minutes="390"] th', (el) => el.textContent), '6:30 AM');
    assert.match(await page.$eval('td[data-day-name="Wed"][data-minutes="390"]', (el) => el.textContent || ''), /Early Swim/);
    assert.match(await page.$eval('td[data-day-name="Tue"][data-minutes="1080"]', (el) => el.textContent || ''), /Yoga/);
    assert.match(await page.$eval('td[data-day-name="Tue"][data-minutes="1140"]', (el) => el.textContent || ''), /Evening Yoga/);
    const classPdf = await downloadPdf(page);
    const classText = extractPdfText(classPdf);
    assert.match(classText, /Early Swim/);
    assert.match(classText, /Yoga/);
    assert.match(classText, /Evening Yoga/);
    assert.match(classText, /6:30 AM/);
    assert.match(classText, /6:00 PM/);
    assert.match(classText, /7:00 PM/);

    await openTool(page, server.url, '/');
    await page.click('.month-grid td[data-day="15"]');
    await page.$eval('#day-note', (el) => { el.value = '鋼琴課 José 🌙'; });
    await page.click('#save-note');
    assert.match(await page.$eval('.month-grid td[data-day="15"]', (el) => el.textContent || ''), /鋼琴課/);
    await assertUnicodePdf(await downloadPdf(page), 'monthly', { image: true });

    await openTool(page, server.url, '/to-do-list');
    await page.$eval('.settings input[type="text"]', (el) => {
      el.value = 'José';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(await page.$eval('.sheet-title', (el) => el.textContent || ''), 'José');
    await assertUnicodePdf(await downloadPdf(page), 'todo-jose', { vectorJose: true });

    await page.$eval('.settings input[type="text"]', (el) => {
      el.value = '鋼琴課 José 🌙';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.match(await page.$eval('.sheet-title', (el) => el.textContent || ''), /鋼琴課 José 🌙/);
    await assertUnicodePdf(await downloadPdf(page), 'todo', { image: true });

    await openTool(page, server.url, '/work-schedule-maker');
    await page.$eval('.settings textarea', (el) => {
      el.value = '鋼琴課\nJosé\n🌙';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const workPreview = await page.$eval('.sheet', (el) => el.textContent || '');
    assert.match(workPreview, /鋼琴課/);
    assert.match(workPreview, /José/);
    assert.match(workPreview, /🌙/);
    await assertUnicodePdf(await downloadPdf(page), 'work', { image: true, vectorJose: true });
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
  }
});

/**
 * @param {Uint8Array} bytes
 * @param {string} label
 * @param {{ image?: boolean, vectorJose?: boolean }} [options]
 */
async function assertUnicodePdf(bytes, label, options = {}) {
  const raw = Buffer.from(bytes).toString('latin1');
  const text = extractPdfText(bytes);
  assert.equal(raw.includes('???'), false, `${label} PDF still has ???`);
  assert.equal(raw.includes('?????????'), false, `${label} PDF still has ?????????`);
  assert.equal(raw.includes('Jos?'), false, `${label} PDF still has Jos?`);
  assert.equal(text.includes('???'), false, `${label} extracted text still has ???`);
  assert.equal(text.includes('Jos?'), false, `${label} extracted text still has Jos?`);
  if (options.vectorJose) {
    assert.match(text, /Jos(?:\xe9|é)/, `${label} PDF missing vector José`);
  }
  if (options.image) {
    assert.match(raw, /\/Image|\/XObject/, `${label} PDF missing embedded Unicode image`);
  }
  const doc = await PDFLib.PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
}

/**
 * @param {import('puppeteer-core').Page} page
 * @param {string} origin
 * @param {string} path
 */
async function openTool(page, origin, path) {
  await page.goto(`${origin}${path}`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
}

/**
 * @param {import('puppeteer-core').Page} page
 * @param {string} name
 * @param {string} day
 * @param {string} start
 * @param {string} end
 */
async function addClass(page, name, day, start, end) {
  await page.$eval('#class-name', (el, value) => { el.value = value; }, name);
  await page.select('.settings select', day);
  await page.$eval('#class-start', (el, value) => { el.value = value; }, start);
  await page.$eval('#class-end', (el, value) => { el.value = value; }, end);
  await page.click('#add-class');
}

/** @param {import('puppeteer-core').Page} page */
async function downloadPdf(page) {
  const dir = await mkdtemp(join(tmpdir(), 'printable-pdf-'));
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await page.click('#pdf-btn');
  const started = Date.now();
  while (Date.now() - started < 20000) {
    const files = (await readdir(dir)).filter((name) => name.endsWith('.pdf') && !name.endsWith('.crdownload'));
    if (files.length) return new Uint8Array(await readFile(join(dir, files[0])));
    await sleep(100);
  }
  throw new Error('PDF download timed out');
}

function resolveChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/local/bin/google-chrome',
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  for (const name of ['google-chrome', 'chromium', 'chromium-browser', 'google-chrome-stable']) {
    try {
      const found = execSync(`command -v ${name}`, { encoding: 'utf8' }).trim();
      if (found) return found;
    } catch {
      // Keep looking through PATH names.
    }
  }
  throw new Error('Chrome executable not found. Set CHROME_PATH.');
}

async function serveDist() {
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    let file = join(dist, url.pathname === '/' ? 'index.html' : url.pathname);
    try {
      const info = await stat(file);
      if (info.isDirectory()) file = join(file, 'index.html');
    } catch {
      file = join(dist, url.pathname.replace(/^\//, ''), 'index.html');
    }
    const body = await readFile(file);
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => server.close(),
  };
}

/** @param {Uint8Array} bytes */
function extractPdfText(bytes) {
  const raw = Buffer.from(bytes).toString('latin1');
  let decoded = '';
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRe.exec(raw))) {
    const chunk = Buffer.from(match[1], 'latin1');
    try {
      decoded += inflateSync(chunk).toString('latin1');
    } catch {
      decoded += match[1];
    }
  }
  const parts = [];
  for (const hex of decoded.matchAll(/<([0-9A-Fa-f]+)>/g)) {
    parts.push(Buffer.from(hex[1], 'hex').toString('latin1'));
  }
  for (const literal of decoded.matchAll(/\((?:\\.|[^\\)])*\)/g)) {
    parts.push(literal[0].slice(1, -1));
  }
  return parts.join('\n');
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
