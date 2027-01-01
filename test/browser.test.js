import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { TOOL_PAGES } from '../src/content/tools.js';

const dist = join(process.cwd(), 'dist');

test('acceptance flows and 375px overflow', { timeout: 180000 }, async () => {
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
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${server.url}/`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });

    await clickChip(page, 'year', '2027');
    await clickChip(page, 'month', '1');
    await clickChip(page, 'weekStart', 'sunday');
    assert.equal(await page.$eval('.sheet-title', (el) => el.textContent), 'January 2027');
    const firstRow = await page.$$eval('.month-grid tbody tr:first-child td', (cells) => cells.map((cell) => cell.textContent.trim()));
    assert.equal(firstRow[5].startsWith('1'), true);
    assert.equal(firstRow[6].startsWith('2'), true);
    const lastDay = await page.$eval('.month-grid td[data-day="31"]', (el) => el.dataset.weekday);
    assert.equal(lastDay, 'Sun');

    await clickChip(page, 'weekStart', 'monday');
    assert.equal(page.url().includes('?'), false);
    assert.equal(await page.$eval('.month-grid th', (el) => el.textContent), 'Mon');
    const mondayRow = await page.$$eval('.month-grid tbody tr:first-child td', (cells) => cells.map((cell) => cell.dataset.day || ''));
    assert.deepEqual(mondayRow.slice(4), ['1', '2', '3']);

    await clickChip(page, 'year', '2028');
    await clickChip(page, 'month', '2');
    const febDays = await page.$$eval('.month-grid td[data-day]', (cells) => cells.length);
    assert.equal(febDays, 29);
    assert.equal(await page.$eval('.month-grid td[data-day="29"]', (el) => el.dataset.weekday), 'Tue');

    await clickChip(page, 'year', '2027');
    await clickChip(page, 'month', '1');
    await page.click('[data-setting="holidays"]');
    assert.match(await page.$eval('.month-grid td[data-day="1"]', (el) => el.textContent), /New Year's Day/);
    await clickChip(page, 'month', '7');
    assert.match(await page.$eval('.month-grid td[data-day="4"]', (el) => el.textContent), /Independence Day/);
    await clickChip(page, 'month', '11');
    assert.match(await page.$eval('.month-grid td[data-day="25"]', (el) => el.textContent), /Thanksgiving Day/);

    await clickChip(page, 'month', '1');
    await page.click('.month-grid td[data-day="15"]');
    await page.$eval('#day-note', (el) => { el.value = 'Dentist'; });
    await page.click('#save-note');
    assert.match(await page.$eval('.month-grid td[data-day="15"]', (el) => el.textContent), /Dentist/);

    const letterWidth = await page.$eval('.sheet', (el) => el.style.width);
    await clickChip(page, 'paper', 'a4');
    const a4Width = await page.$eval('.sheet', (el) => el.style.width);
    assert.notEqual(letterWidth, a4Width);

    await page.setViewport({ width: 375, height: 800 });
    for (const tool of TOOL_PAGES) {
      await page.goto(`${server.url}${tool.path}`, { waitUntil: 'networkidle0' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 1, `${tool.path} overflowed by ${overflow}px`);
      const preview = await page.$('.sheet');
      assert.ok(preview, `${tool.path} missing preview`);
    }

    await page.goto(`${server.url}/`, { waitUntil: 'networkidle0' });
    await clickChip(page, 'year', '2028');
    await page.reload({ waitUntil: 'networkidle0' });
    assert.equal(await page.$eval('[data-setting="year"][data-value="2028"]', (el) => el.getAttribute('aria-pressed')), 'true');

    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${server.url}/yearly-calendar`, { waitUntil: 'networkidle0' });
    await clickChip(page, 'year', '2027');
    await clickChip(page, 'startMonth', '7');
    const months = await page.$$eval('[data-month]', (nodes) => nodes.map((node) => node.dataset.month));
    assert.deepEqual(months, [
      'July 2027', 'August 2027', 'September 2027', 'October 2027', 'November 2027', 'December 2027',
      'January 2028', 'February 2028', 'March 2028', 'April 2028', 'May 2028', 'June 2028',
    ]);

    await page.goto(`${server.url}/weekly-calendar`, { waitUntil: 'networkidle0' });
    await page.$eval('input[type="date"]', (el) => { el.value = '2027-01-06'; el.dispatchEvent(new Event('change')); });
    await clickChip(page, 'weekStart', 'sunday');
    assert.equal(await page.$eval('.sheet-title', (el) => el.textContent), 'January 3 – January 9, 2027');

    await page.goto(`${server.url}/quarterly-calendar`, { waitUntil: 'networkidle0' });
    await clickChip(page, 'year', '2027');
    await clickChip(page, 'quarter', '2');
    const quarter = await page.$$eval('[data-month]', (nodes) => nodes.map((node) => node.dataset.month));
    assert.deepEqual(quarter, ['April 2027', 'May 2027', 'June 2027']);

    await page.goto(`${server.url}/habit-tracker`, { waitUntil: 'networkidle0' });
    await clickChip(page, 'year', '2027');
    await clickChip(page, 'month', '2');
    const habitDays = await page.$$eval('.habit-grid th[data-day]', (nodes) => nodes.map((node) => node.dataset.day));
    assert.equal(habitDays[0], '1');
    assert.equal(habitDays.at(-1), '28');
    assert.equal((await page.$$('.habit-grid tr[data-habit]')).length, 2);

    await page.goto(`${server.url}/daily-planner`, { waitUntil: 'networkidle0' });
    await page.$eval('input[type="date"]', (el) => { el.value = '2027-01-04'; el.dispatchEvent(new Event('change')); });
    await clickChip(page, 'interval', '30');
    assert.equal(await page.$eval('.sheet-title', (el) => el.textContent), 'Monday, January 4, 2027');
    assert.equal((await page.$$('.daily-row')).length, 33);

    await page.goto(`${server.url}/class-schedule-maker`, { waitUntil: 'networkidle0' });
    assert.match(await page.content(), /Math/);

    await page.goto(`${server.url}/work-schedule-maker`, { waitUntil: 'networkidle0' });
    await page.$eval('input[type="date"]', (el) => { el.value = '2027-01-04'; el.dispatchEvent(new Event('change')); });
    const headers = await page.$$eval('.work-grid th[data-day-label]', (nodes) => nodes.map((node) => node.textContent));
    assert.deepEqual(headers, ['Mon 1/4', 'Tue 1/5', 'Wed 1/6', 'Thu 1/7', 'Fri 1/8', 'Sat 1/9', 'Sun 1/10']);
    assert.equal((await page.$$('.work-grid tr[data-employee]')).length, 3);

    await page.goto(`${server.url}/class-schedule-maker`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('#clear-btn');
    await page.$eval('#class-name', (el) => { el.value = 'Math'; });
    await page.select('select', 'Mon');
    await page.$eval('#class-start', (el) => { el.value = '09:00'; });
    await page.$eval('#class-end', (el) => { el.value = '10:30'; });
    await page.click('#add-class');
    const classNames = await page.$$eval('td[data-class-name]', (cells) => [...new Set(cells.map((cell) => cell.dataset.className))]);
    assert.deepEqual(classNames, ['Math']);
    assert.equal(await page.$('#overlap-warning'), null);
    assert.doesNotMatch(await page.$eval('.sheet', (el) => el.textContent || ''), /History/);

    await page.setViewport({ width: 375, height: 812 });
    for (const tool of TOOL_PAGES) {
      await page.goto(`${server.url}${tool.path}`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => localStorage.clear());
      await page.reload({ waitUntil: 'networkidle0' });
      const metrics = await page.evaluate(() => {
        const field = document.querySelector('.settings input, .settings select, .settings textarea');
        const buttons = [...document.querySelectorAll('button')].filter((button) => button.offsetParent !== null);
        return {
          overflow: document.documentElement.scrollWidth,
          inputTop: field ? field.getBoundingClientRect().top : -1,
          minButton: Math.min(...buttons.map((button) => button.getBoundingClientRect().height)),
          printTop: document.getElementById('print-btn')?.getBoundingClientRect().top ?? 9999,
          pdfTop: document.getElementById('pdf-btn')?.getBoundingClientRect().top ?? 9999,
        };
      });
      assert.ok(metrics.overflow <= 375, `${tool.path} overflow ${metrics.overflow}`);
      if (metrics.inputTop >= 0) {
        assert.ok(metrics.inputTop < 650, `${tool.path} first input top ${metrics.inputTop}`);
      }
      assert.ok(metrics.minButton >= 44, `${tool.path} button height ${metrics.minButton}`);
      assert.ok(metrics.printTop < 812 && metrics.pdfTop < 812, `${tool.path} actions not in first screen`);
    }
  } finally {
    if (browser) await browser.close();
    if (server) server.close();
  }
});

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
