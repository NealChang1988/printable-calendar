import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import puppeteer from 'puppeteer-core';
import * as PDFLib from 'pdf-lib';
import { yearlyHolidayLegend, yearlyModel } from '../src/lib/models.js';
import { buildPdf } from '../src/lib/pdf.js';

const dist = join(process.cwd(), 'dist');

test('yearly holiday legend is unique and complete for 2026-2030', () => {
  for (let year = 2026; year <= 2030; year += 1) {
    const model = yearlyModel({ year, startMonth: 1, weekStart: 'sunday', holidays: true });
    const legend = yearlyHolidayLegend(model.months);
    assert.equal(legend.title, `US Holidays (${year})`);
    assert.equal(model.holidayLegend.title, legend.title);
    assert.ok(legend.entries.length >= 11, `${year} legend too short`);
    const labels = legend.entries.map((entry) => entry.label);
    assert.equal(new Set(labels).size, labels.length, `${year} legend has duplicate labels`);
    const keys = legend.entries.map((entry) => `${entry.year}-${entry.month}-${entry.day}|${entry.name}`);
    assert.equal(new Set(keys).size, keys.length, `${year} legend has duplicate dates`);
    const observed = legend.entries.filter((entry) => (
      entry.year === year && entry.month === 12 && entry.day === 31 && entry.name === "New Year's Day (observed)"
    ));
    if (year === 2027) {
      assert.equal(observed.length, 1);
      assert.equal(observed[0].label, "Dec 31 — New Year's Day (observed)");
    }
    assert.ok(legend.entries.some((entry) => entry.label.includes("New Year's Day")));
  }

  const off = yearlyModel({ year: 2027, startMonth: 1, weekStart: 'sunday', holidays: false });
  assert.equal(off.holidaysOn, false);
  assert.deepEqual(off.holidayLegend, { title: '', entries: [] });
});

test('yearly PDF includes holiday legend text only when US Holidays is on', async () => {
  const on = yearlyModel({ year: 2027, startMonth: 1, weekStart: 'sunday', holidays: true });
  const off = yearlyModel({ year: 2027, startMonth: 1, weekStart: 'sunday', holidays: false });
  const layouts = [
    { paper: 'letter', orientation: 'landscape' },
    { paper: 'letter', orientation: 'portrait' },
    { paper: 'a4', orientation: 'landscape' },
    { paper: 'a4', orientation: 'portrait' },
  ];

  for (const layout of layouts) {
    const onBytes = await buildPdf(PDFLib, on, layout);
    const onDoc = await PDFLib.PDFDocument.load(onBytes);
    assert.equal(onDoc.getPageCount(), 1, `${layout.paper} ${layout.orientation} yearly PDF should stay on one page`);
    const onText = extractPdfText(onBytes);
    assert.match(onText, /US Holidays \(2027\)/);
    assert.match(onText, /New Year's Day/);
    assert.match(onText, /Juneteenth National Independence Day/);
    assert.match(onText, /Independence Day/);
    assert.match(onText, /Christmas Day/);
    const observedCount = onText.split("New Year's Day (observed)").length - 1;
    assert.equal(observedCount, 1, `${layout.paper} ${layout.orientation} should list Dec 31 observed New Year once`);
    assert.match(onText, /Dec 31/);

    const offBytes = await buildPdf(PDFLib, off, layout);
    const offText = extractPdfText(offBytes);
    assert.equal(offText.includes('US Holidays'), false);
    assert.equal(offText.includes("New Year's Day"), false);
    assert.equal(offText.includes('Juneteenth'), false);
    assert.equal(offText.includes('Christmas Day'), false);
  }
});

test('yearly calendar preview highlights holidays and renders a deduplicated legend', { timeout: 120000 }, async () => {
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
      await openYearly(page, server.url);
      await clickChip(page, 'year', '2027');
      await page.click('[data-setting="holidays"]');

      const preview = await page.evaluate(() => {
        const sheet = document.querySelector('.sheet');
        const cells = [...document.querySelectorAll('.mini .month-grid td[data-day]')];
        const holidayCells = cells.filter((cell) => cell.classList.contains('holiday-day'));
        const overflowing = holidayCells.filter((cell) => {
          const text = (cell.textContent || '').trim();
          return /[A-Za-z]/.test(text);
        });
        const legend = document.querySelector('.yearly-holidays');
        const labels = [...document.querySelectorAll('.yearly-holidays li')].map((item) => item.textContent || '');
        const june = document.querySelector('[data-month="June 2027"] td[data-day="18"]');
        const july = document.querySelector('[data-month="July 2027"] td[data-day="5"]');
        const december = document.querySelector('[data-month="December 2027"] td[data-day="31"]');
        return {
          sheetText: sheet?.textContent || '',
          holidayCount: holidayCells.length,
          overflowing: overflowing.length,
          legendTitle: legend?.querySelector('h3')?.textContent || '',
          labels,
          juneTitle: june?.getAttribute('title') || '',
          julyTitle: july?.getAttribute('title') || '',
          decemberTitle: december?.getAttribute('title') || '',
          juneHasHolidayText: Boolean(june?.querySelector('.holiday')),
          columns: legend ? getComputedStyle(legend.querySelector('ul')).gridTemplateColumns.split(' ').length : 0,
        };
      });

      assert.equal(preview.legendTitle, 'US Holidays (2027)');
      assert.ok(preview.holidayCount >= 11, `${viewport.width}px missing holiday highlights`);
      assert.equal(preview.overflowing, 0, `${viewport.width}px holiday cells still contain name text`);
      assert.equal(preview.juneHasHolidayText, false);
      assert.match(preview.juneTitle, /Juneteenth National Independence Day/);
      assert.match(preview.julyTitle, /Independence Day \(observed\)/);
      assert.equal(preview.decemberTitle, "New Year's Day (observed)");
      assert.equal(new Set(preview.labels).size, preview.labels.length);
      assert.equal(preview.labels.filter((label) => label.includes("New Year's Day (observed)") && label.startsWith('Dec 31')).length, 1);
      assert.match(preview.sheetText, /US Holidays \(2027\)/);
      assert.equal(preview.sheetText.includes('Juneteenth National Independence Day (observed)Juneteenth'), false);
      if (viewport.width >= 1280) assert.equal(preview.columns, 3);
      if (viewport.width <= 375) assert.ok(preview.columns >= 1 && preview.columns <= 2);

      await page.click('[data-setting="holidays"]');
      const off = await page.evaluate(() => ({
        highlights: document.querySelectorAll('.holiday-day').length,
        legend: Boolean(document.querySelector('.yearly-holidays')),
        text: document.querySelector('.sheet')?.textContent || '',
      }));
      assert.equal(off.highlights, 0);
      assert.equal(off.legend, false);
      assert.equal(off.text.includes('US Holidays'), false);
    }
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
  }
});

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

async function clickChip(page, setting, value) {
  await page.click(`[data-setting="${setting}"][data-value="${value}"]`);
}

/** @param {import('puppeteer-core').Page} page @param {string} origin */
async function openYearly(page, origin) {
  await page.goto(`${origin}/yearly-calendar`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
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
