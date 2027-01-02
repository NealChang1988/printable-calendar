import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { inflateSync } from 'node:zlib';
import puppeteer from 'puppeteer-core';
import * as PDFLib from 'pdf-lib';
import { TOOL_GROUPS, TOOL_PAGES, STATIC_PAGES } from '../src/content/tools.js';
import { EXTENSION_PAGES, wordCount } from '../src/content/extension-pages.js';
import { extensionDefaults } from '../src/lib/extension-defaults.js';
import {
  buildExtensionModel,
  deleteSeatingTable,
  guestsFromListText,
  journalMonthRows,
  meetingAgendaModel,
  reconcileSeatingAssignments,
  seatingChartCsv,
  seatingChartModel,
  timeBlockingModel,
} from '../src/lib/extension-models.js';
import { renderExtensionSheetHtml } from '../src/lib/extension-html.js';
import { buildExtensionPdf } from '../src/lib/extension-pdf.js';
import { loadState, saveState, clearState } from '../src/client/storage.js';

const dist = join(process.cwd(), 'dist');
const EXISTING = [
  '/',
  '/yearly-calendar',
  '/weekly-calendar',
  '/weekly-planner',
  '/class-schedule-maker',
  '/checklist-maker',
  '/grocery-list',
  '/habit-tracker',
  '/quarterly-calendar',
  '/to-do-list',
  '/daily-planner',
  '/work-schedule-maker',
  '/about',
  '/privacy',
];

test('batch 1 pages return built HTML with exact titles, h1, canonical, and JSON-LD', async () => {
  await ensureDist();
  for (const page of EXTENSION_PAGES) {
    const html = await readFile(join(dist, page.path.slice(1), 'index.html'), 'utf8');
    assert.equal(html.match(/<title>(.*?)<\/title>/)?.[1], page.title);
    assert.match(html, new RegExp(`<h1>${page.name}</h1>`));
    assert.match(html, new RegExp(`rel="canonical" href="[^"]+${page.path}"`));
    assert.match(html, /<html lang="en">/);
    assert.match(html, /When to use this planner/);
    assert.match(html, /Before/);
    assert.match(html, /After/);
    assert.match(html, /Fields, date &amp; formula rules/);
    assert.match(html, /Common mistakes/);
    assert.match(html, /Q&amp;A/);
    assert.match(html, /Related tools/);
    assert.equal(html.includes('FAQPage'), false);
    assert.equal(html.includes('HowTo'), false);
    assert.equal(html.includes('aggregateRating'), false);
    const json = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const app = json['@graph'].find((item) => item['@type'] === 'WebApplication');
    assert.equal(app.name, page.name);
    assert.equal(app.inLanguage, 'en');
    assert.equal(app.operatingSystem, 'Any');
    assert.equal(app.offers.price, 0);
    assert.equal(app.offers.priceCurrency, 'USD');
    assert.ok(wordCount(page) >= 800, `${page.path} has ${wordCount(page)} words`);
    assert.match(html, /id="print-root"/);
    assert.doesNotMatch(html, /style="/);
  }
});

test('sitemap has 22 urls and existing urls stay unchanged', async () => {
  await ensureDist();
  const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
  assert.equal(locs.length, 22);
  for (const path of EXISTING) {
    const suffix = path === '/' ? '/' : path;
    assert.equal(locs.some((loc) => loc.endsWith(suffix) || (path === '/' && loc.endsWith('/'))), true, path);
  }
  for (const page of EXTENSION_PAGES) {
    assert.equal(locs.filter((loc) => loc.endsWith(page.path)).length, 1);
  }
  const robots = await readFile(join(dist, 'robots.txt'), 'utf8');
  for (const bot of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot']) {
    assert.match(robots, new RegExp(bot));
  }
  assert.equal(await exists(join(dist, 'llms.txt')), false);
});

test('internal links resolve and planners nav lists the 8 new tools', async () => {
  await ensureDist();
  const planners = TOOL_GROUPS.find((group) => group.id === 'planners').tools.map((tool) => tool.name);
  assert.deepEqual(planners.slice(0, 2), ['Weekly Planner', 'Teacher Planner']);
  assert.equal(planners[planners.indexOf('Work Schedule Maker') + 1], 'Meeting Agenda Template');
  const known = new Set([...TOOL_PAGES, ...STATIC_PAGES].map((page) => page.path));
  for (const page of [...TOOL_PAGES, ...STATIC_PAGES]) {
    const file = page.path === '/' ? join(dist, 'index.html') : join(dist, page.path.slice(1), 'index.html');
    const html = await readFile(file, 'utf8');
    for (const href of [...html.matchAll(/href="(\/[^"]*)"/g)].map((match) => match[1])) {
      if (href.startsWith('/css') || href.startsWith('/js') || href.startsWith('/og') || href.startsWith('/favicon') || href.startsWith('/manifest')) continue;
      assert.equal(known.has(href), true, `${page.path} links to missing ${href}`);
    }
  }
  const home = await readFile(join(dist, 'index.html'), 'utf8');
  assert.match(home, /<h1>Monthly Calendar<\/h1>/);
  assert.match(home, /Printable Calendar – Make &amp; Print a Monthly Calendar PDF/);
  for (const page of EXTENSION_PAGES) {
    assert.match(home, new RegExp(page.name));
  }
});

test('meeting agenda auto times, midnight rollover, and minute validation', () => {
  const model = meetingAgendaModel(extensionDefaults('meeting-agenda'));
  assert.equal(model.ok, true);
  assert.deepEqual(model.rows.map((row) => row.startLabel), ['9:00 AM', '9:10 AM', '9:30 AM', '9:35 AM']);
  assert.equal(model.endLabel, '9:50 AM');
  assert.equal(model.totalMinutes, 50);
  const overnight = meetingAgendaModel({
    ...extensionDefaults('meeting-agenda'),
    startTime: '11:30 PM',
    rows: [{ topic: 'Late wrap', owner: 'Facilitator', minutes: 40, notes: '' }],
  });
  assert.match(overnight.endLabel, /Next day/);
  const bad = meetingAgendaModel({
    ...extensionDefaults('meeting-agenda'),
    rows: [{ topic: 'Updates', owner: 'Facilitator', minutes: 0, notes: '' }],
  });
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0].message, /positive whole number/);
});

test('bullet journal month lengths', () => {
  assert.equal(journalMonthRows('02/2027').length, 28);
  assert.equal(journalMonthRows('02/2027')[0].dateLabel, '02/01/2027');
  assert.equal(journalMonthRows('02/2027')[0].weekday, 'Monday');
  assert.equal(journalMonthRows('02/2028').length, 29);
  assert.equal(journalMonthRows('01/2027').length, 31);
});

test('seating chart deletion, csv bom, formula neutralization, and adult-only copy', async () => {
  await ensureDist();
  const state = extensionDefaults('seating-chart');
  const firstTable = state.tables[0];
  const seated = firstTable.assignments.filter(Boolean);
  const next = deleteSeatingTable(state, firstTable.id);
  const model = seatingChartModel(next);
  assert.equal(model.tables.length, 2);
  for (const guestId of seated) {
    assert.equal(model.unseated.some((guest) => guest.id === guestId), true);
  }
  const csv = seatingChartCsv(seatingChartModel({
    ...state,
    guests: [{ id: 'gx', name: '=CMD' }, { id: 'gy', name: '+SUM' }],
    tables: [{ id: 't1', name: 'Table 1', shape: 'round', seats: 2, assignments: ['gx', 'gy'] }],
  }));
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.match(csv, /'=CMD/);
  assert.match(csv, /'\+SUM/);
  const html = await readFile(join(dist, 'seating-chart-maker', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /classroom|student roster|kids'? event/i);
  assert.match(html, /Wedding/);
  assert.match(html, /Banquet/);
  assert.match(html, /Meeting/);
});

test('teacher planner has zero student PII fields', async () => {
  await ensureDist();
  const html = await readFile(join(dist, 'teacher-planner', 'index.html'), 'utf8');
  assert.match(html, /Do not enter student names|Do not type student names/);
  assert.doesNotMatch(html, /<input[^>]*(student|grade|attendance)/i);
  assert.doesNotMatch(html, /<textarea[^>]*(student|grade|attendance)/i);
  const model = buildExtensionModel('teacher-planner', extensionDefaults('teacher-planner'));
  assert.equal(model.ok, true);
  assert.equal(model.days.length, 5);
  assert.equal(JSON.stringify(model).includes('studentName'), false);
});

test('time blocking overlap blocks export state', () => {
  const ok = timeBlockingModel(extensionDefaults('time-blocking'));
  assert.equal(ok.ok, true);
  assert.equal(ok.totalLabel, '9 h');
  assert.equal(ok.focusLabel, '6 h');
  const overlap = timeBlockingModel({
    ...extensionDefaults('time-blocking'),
    blocks: [
      { start: '8:00 AM', end: '11:00 AM', title: 'Focus', category: 'Focus' },
      { start: '10:00 AM', end: '12:00 PM', title: 'Meetings', category: 'Meetings' },
    ],
  });
  assert.equal(overlap.ok, false);
  assert.equal(overlap.blocks.every((block) => block.overlap), true);
  assert.match(overlap.errors.at(-1).message, /overlap/i);
});

test('multi-page PDFs for Letter and A4 at high item counts', async () => {
  const agenda = extensionDefaults('meeting-agenda');
  agenda.rows = Array.from({ length: 20 }, (_, i) => ({ topic: `Topic ${i + 1} with a longer note for wrapping`, owner: 'Owner', minutes: 10, notes: 'Decision text that should wrap onto several lines because the note is intentionally long enough to force the agenda table onto a second printed page when twenty rows are present on Letter or A4 paper.' }));
  await assertMultiPage(buildExtensionModel('meeting-agenda', agenda), 'letter', 'portrait');
  await assertMultiPage(buildExtensionModel('meeting-agenda', agenda), 'a4', 'portrait');

  const teacher = extensionDefaults('teacher-planner');
  teacher.includeWeekend = true;
  teacher.periodsPerDay = 10;
  teacher.days = extensionDefaults('teacher-planner').days;
  const teacherDays = (await import('../src/lib/extension-defaults.js')).defaultTeacherDays(true, 10).map((day) => ({
    ...day,
    periods: day.periods.map((period) => ({
      ...period,
      topic: `${period.topic} with a longer lesson note that wraps across the printed cell`,
      materials: 'Worksheet packet, slides, lab bins, and a long prep note that forces extra row height',
    })),
  }));
  const teacherModel = buildExtensionModel('teacher-planner', { ...teacher, days: teacherDays });
  await assertMultiPage(teacherModel, 'letter', 'landscape');

  const trip = extensionDefaults('trip-itinerary');
  trip.dayCount = 14;
  trip.activitiesPerDay = 12;
  trip.days = Array.from({ length: 14 }, (_, d) => ({
    date: `2027-04-${String(10 + d).padStart(2, '0')}`,
    lodging: 'Inn',
    activities: Array.from({ length: 12 }, (_, a) => ({ time: '9:00 AM', activity: `Activity ${a + 1}`, location: 'Town', notes: 'Note' })),
  }));
  await assertMultiPage(buildExtensionModel('trip-itinerary', trip), 'letter', 'portrait');

  const seating = extensionDefaults('seating-chart');
  seating.tables = Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, name: `Table ${i + 1}`, shape: 'round', seats: 8, assignments: Array(8).fill(null) }));
  await assertMultiPage(buildExtensionModel('seating-chart', seating), 'a4', 'landscape');

  const project = extensionDefaults('project-planner');
  project.tasks = Array.from({ length: 40 }, (_, i) => ({
    task: `Task ${i + 1}`, owner: 'Lead', start: '2027-02-01', due: '2027-02-26', priority: 'Medium', status: 'Not started', notes: 'Notes', phase: 'Preparation',
  }));
  await assertMultiPage(buildExtensionModel('project-planner', project), 'letter', 'landscape');

  const goals = extensionDefaults('goal-planner');
  goals.goals = Array.from({ length: 3 }, (_, g) => ({
    title: `Goal ${g + 1}`, success: 'Done', targetDate: '2027-03-31',
    steps: Array.from({ length: 10 }, (_, s) => ({ text: `Step ${s + 1}`, owner: 'Alex', due: '2027-03-01', done: false })),
  }));
  await assertMultiPage(buildExtensionModel('goal-planner', goals), 'letter', 'portrait');

  const journal = extensionDefaults('bullet-journal');
  journal.pageCount = 20;
  journal.layout = 'monthly';
  await assertMultiPage(buildExtensionModel('bullet-journal', journal), 'a4', 'portrait');
});

test('invalid input disables a successful model', () => {
  const model = buildExtensionModel('project-planner', {
    ...extensionDefaults('project-planner'),
    tasks: [{ task: 'Late task', owner: '', start: '2027-03-01', due: '2027-03-02', priority: 'High', status: 'Not started', notes: '', phase: 'Review' }],
  });
  assert.equal(model.ok, false);
  assert.match(model.errors.map((error) => error.message).join(' '), /within the project dates/);
});

test('seating chart guest removal updates preview without null-seat errors', () => {
  const state = extensionDefaults('seating-chart');
  const remaining = state.guests.filter((guest) => guest.name !== 'Guest 01' && guest.name !== 'Guest 02');
  const next = reconcileSeatingAssignments({
    ...state,
    guests: guestsFromListText(remaining.map((guest) => guest.name).join('\n'), state.guests),
  });
  const model = seatingChartModel(next);
  assert.equal(model.ok, true);
  assert.equal(model.totalGuests, 18);
  assert.equal(model.tables.every((table) => table.assignments.every((seat) => seat && typeof seat.seat === 'number')), true);
  const html = renderExtensionSheetHtml(model, next);
  assert.match(html, /18 guests/);
  assert.doesNotMatch(html, /Guest 01/);
  assert.doesNotMatch(html, /null/);
});

test('teacher planner default periods never use 12:00 AM', () => {
  const state = extensionDefaults('teacher-planner');
  const times = state.days.flatMap((day) => day.periods.map((period) => period.time));
  assert.equal(times.includes('12:00 AM'), false);
  assert.equal(state.days[0].periods[4].time, '1:00 PM');
});

test('generated PDFs across all 8 pages contain zero question-mark separator artifacts', async () => {
  for (const tool of ['meeting-agenda', 'teacher-planner', 'trip-itinerary', 'seating-chart', 'project-planner', 'goal-planner', 'bullet-journal', 'time-blocking']) {
    const state = extensionDefaults(tool);
    const model = buildExtensionModel(tool, state);
    assert.equal(model.ok, true, `${tool} default model should be valid`);
    const bytes = await buildExtensionPdf(PDFLib, model, { paper: state.paper, orientation: state.orientation });
    const text = extractPdfText(bytes).split('þÿ')[0];
    const sourceQuestions = (JSON.stringify(model).match(/\?/g) || []).length;
    const pdfQuestions = (text.match(/\?/g) || []).length;
    assert.equal(text.includes('·'), false, `${tool} PDF still has a middle dot`);
    assert.ok(pdfQuestions <= sourceQuestions, `${tool} PDF has unexpected ? artifacts: ${text}`);
    assert.doesNotMatch(text, / \? /);
  }
});

test('goal planner step editing and meeting agenda action items leave no example leftovers', { timeout: 180000 }, async () => {
  await ensureDist();
  const server = await serveDist();
  const browser = await puppeteer.launch({
    executablePath: resolveChrome(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });

    await page.goto(`${server.url}/goal-planner`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    assert.equal((await page.$$('[data-step-field="text"]')).length, 4);
    assert.equal((await page.$$('[data-step-field="owner"]')).length, 4);
    assert.equal((await page.$$('[data-step-field="due"]')).length, 4);
    assert.equal((await page.$$('[data-step-field="done"]')).length, 4);

    for (let i = 0; i < 6; i += 1) {
      await clickButton(page, 'Add step');
    }
    assert.equal((await page.$$('[data-step-field="text"]')).length, 10);
    await clickButton(page, 'Add step');
    assert.equal((await page.$$('[data-step-field="text"]')).length, 10);

    await page.click('#clear-btn');
    const clearedGoal = await page.$eval('.sheet', (el) => el.textContent || '');
    for (const leftover of ['Alex', 'Jordan', 'Buy four archival albums', 'Label albums and store them on the shelf', '02/14/2027', '02/28/2027', '03/07/2027', '03/31/2027']) {
      assert.equal(clearedGoal.includes(leftover), false, `cleared goal preview still has ${leftover}`);
    }

    await setAttrValue(page, '[data-step-field="text"]', 'Pack the labeled boxes');
    await setAttrValue(page, '[data-step-field="owner"]', 'Morgan');
    await setAttrValue(page, '[data-step-field="due"]', '04/15/2027');
    await setLabeledValue(page, 'Goal', 'Finish the garage shelves');
    await setLabeledValue(page, 'Target date', '04/30/2027');
    const customGoal = await page.$eval('.sheet', (el) => el.textContent || '');
    assert.match(customGoal, /Pack the labeled boxes/);
    assert.match(customGoal, /Morgan/);
    assert.match(customGoal, /04\/15\/2027/);
    for (const leftover of ['Alex', 'Jordan', 'Buy four archival albums', '02/14/2027']) {
      assert.equal(customGoal.includes(leftover), false, `custom goal preview still has ${leftover}`);
    }
    const goalPdf = extractPdfText(await downloadPdf(page)).split('þÿ')[0];
    assert.match(goalPdf, /Pack the labeled boxes/);
    assert.match(goalPdf, /Morgan/);
    assert.match(goalPdf, /04\/15\/2027/);
    for (const leftover of ['Alex', 'Jordan', 'Buy four archival albums', '02/14/2027']) {
      assert.equal(goalPdf.includes(leftover), false, `custom goal PDF still has ${leftover}`);
    }

    await page.goto(`${server.url}/meeting-agenda-template`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    assert.ok(await page.$('[data-action-field="action"]'));
    await setAttrValue(page, '[data-action-field="action"]', 'Email the venue');
    await setAttrValue(page, '[data-action-field="owner"]', 'Host');
    await setAttrValue(page, '[data-action-field="due"]', '01/09/2027');
    await clickButton(page, 'Add action item');
    const actionFields = await page.$$('[data-action-field="action"]');
    assert.equal(actionFields.length, 2);
    await setAttrValue(page, '[data-action-field="action"]', 'Print the packet', 1);
    await clickButton(page, 'Remove action', 1);
    assert.equal((await page.$$('[data-action-field="action"]')).length, 1);
    const editedAgenda = await page.$eval('.sheet', (el) => el.textContent || '');
    assert.match(editedAgenda, /Email the venue/);
    assert.equal(editedAgenda.includes('Send the revised budget notes'), false);
    const editedPdf = extractPdfText(await downloadPdf(page)).split('þÿ')[0];
    assert.match(editedPdf, /Email the venue/);
    assert.equal(editedPdf.includes('Send the revised budget notes'), false);

    await page.click('#clear-btn');
    const clearedAgenda = await page.$eval('.sheet', (el) => el.textContent || '');
    for (const leftover of ['Send the revised budget notes', 'Finance lead', '01/08/2027']) {
      assert.equal(clearedAgenda.includes(leftover), false, `cleared agenda preview still has ${leftover}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('project planner groups tasks by phase after rename and priority sort', () => {
  const state = extensionDefaults('project-planner');
  state.phases = ['Planning', 'Execution', 'Review'];
  state.tasks = state.tasks.map((task) => (task.phase === 'Preparation' ? { ...task, phase: 'Planning' } : task));
  state.tasks[0].priority = 'Low';
  state.sortBy = 'priority';
  const model = buildExtensionModel('project-planner', state);
  assert.equal(model.ok, true);
  const phases = model.tasks.map((task) => task.phase);
  assert.deepEqual([...new Set(phases)], ['Planning', 'Execution', 'Review']);
  const planning = model.tasks.filter((task) => task.phase === 'Planning');
  assert.equal(planning[0].priority, 'High');
  const html = renderExtensionSheetHtml(model, state);
  assert.equal((html.match(/phase-heading/g) || []).length, 3);
  assert.match(html, /Planning/);
});

test('trip itinerary rejects invalid days and blank activities', () => {
  for (const dayCount of ['0', '15', '', 'abc']) {
    const model = buildExtensionModel('trip-itinerary', { ...extensionDefaults('trip-itinerary'), dayCount });
    assert.equal(model.ok, false, `dayCount ${dayCount} should fail`);
    assert.match(model.errors.map((error) => error.message).join(' '), /1 to 14/);
  }
  const blankActivity = extensionDefaults('trip-itinerary');
  blankActivity.days[0].activities[0].activity = '';
  const model = buildExtensionModel('trip-itinerary', blankActivity);
  assert.equal(model.ok, false);
  assert.match(model.errors.map((error) => error.message).join(' '), /activity name/);
});

test('bullet journal weekly headers follow week start and keep custom key symbols', () => {
  const sunday = buildExtensionModel('bullet-journal', { ...extensionDefaults('bullet-journal'), layout: 'weekly', weekStart: 'sunday' });
  const monday = buildExtensionModel('bullet-journal', { ...extensionDefaults('bullet-journal'), layout: 'weekly', weekStart: 'monday' });
  assert.deepEqual(sunday.weekDays, ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
  assert.deepEqual(monday.weekDays, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  const custom = buildExtensionModel('bullet-journal', {
    ...extensionDefaults('bullet-journal'),
    symbols: [
      { mark: '*', label: 'task' },
      { mark: 'o', label: 'event' },
      { mark: '-', label: 'note' },
      { mark: '>', label: 'migrated' },
      { mark: '!', label: 'priority' },
      { mark: 'x', label: 'done' },
    ],
  });
  assert.equal(custom.symbols.length, 6);
  const html = renderExtensionSheetHtml(sunday, { paper: 'letter', orientation: 'landscape' });
  assert.match(html, /Sunday/);
  assert.doesNotMatch(html, /Day 1/);
});

test('copy result, project controls, trip validation, journal keys, and 375px preview', { timeout: 180000 }, async () => {
  await ensureDist();
  const server = await serveDist();
  const browser = await puppeteer.launch({
    executablePath: resolveChrome(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.evaluateOnNewDocument(() => {
      window.__copied = '';
      navigator.clipboard.writeText = async (text) => {
        window.__copied = String(text);
      };
    });

    const copyPages = [
      ['/meeting-agenda-template', ['Weekly team meeting', 'Updates', 'Budget discussion', '9:50 AM']],
      ['/teacher-planner', ['Teacher Planner', 'Fractions review', 'Period 1', '01/04/2027']],
      ['/trip-itinerary-template', ['Coastal weekend', 'Train to Portland', 'Harbor Inn', '04/10/2027']],
      ['/project-planner-template', ['Community adult flea market', 'Reserve the community lot', 'Preparation', '40%']],
      ['/goal-planner', ['Organize family photo albums', 'Gather loose prints', 'Alex', '25%']],
      ['/bullet-journal-template', ['Bullet Journal Template', '01/2027', 'Renew library books']],
      ['/time-blocking-planner', ['Time Blocking Planner', 'Focus', 'Meetings', '9 h']],
    ];
    for (const [path, needles] of copyPages) {
      await page.goto(`${server.url}${path}`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => localStorage.clear());
      await page.reload({ waitUntil: 'networkidle0' });
      await page.click('#copy-result-btn');
      const copied = await page.evaluate(() => window.__copied || '');
      assert.ok(copied.split('\n').length >= 4, `${path} copy was too short: ${copied}`);
      for (const needle of needles) assert.match(copied, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }

    await page.goto(`${server.url}/seating-chart-maker`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('#copy-result-btn');
    assert.equal(await page.evaluate(() => window.__copied || ''), '0 unseated');

    await page.goto(`${server.url}/project-planner-template`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await setLabeledValue(page, 'Phase 1 name', 'Planning');
    await page.select('.settings select', 'priority');
    const projectPreview = await page.$eval('.sheet', (el) => el.textContent || '');
    assert.match(projectPreview, /Planning/);
    assert.equal((projectPreview.match(/Planning/g) || []).length >= 1, true);
    const headings = await page.$$eval('.phase-heading', (nodes) => nodes.map((node) => node.textContent));
    assert.deepEqual(headings, ['Planning', 'Execution', 'Review']);

    await page.goto(`${server.url}/trip-itinerary-template`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    for (const value of ['0', '15', '']) {
      await setLabeledValue(page, 'Days (1-14)', value);
      assert.equal(await labeledValue(page, 'Days (1-14)'), value);
      assert.equal(await page.$eval('#pdf-btn', (el) => el.disabled), true);
      assert.equal(await page.$eval('#print-btn', (el) => el.disabled), true);
      assert.equal(await page.$eval('#copy-result-btn', (el) => el.disabled), true);
      assert.match(await page.$eval('#tool-errors', (el) => el.textContent || ''), /1 to 14/);
    }
    await setLabeledValue(page, 'Days (1-14)', '3');
    await setLabeledValue(page, 'Activity 1', '', 1);
    assert.equal(await page.$eval('#pdf-btn', (el) => el.disabled), true);
    assert.match(await page.$eval('#tool-errors', (el) => el.textContent || ''), /activity name/);

    await page.goto(`${server.url}/bullet-journal-template`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await clickButton(page, 'Add symbol');
    await clickButton(page, 'Add symbol');
    assert.equal((await page.$$('.settings input[type="text"]')).length >= 6, true);
    await page.evaluate(() => {
      const selects = [...document.querySelectorAll('.settings select')];
      const layout = selects.find((select) => [...select.options].some((option) => option.value === 'weekly'));
      if (layout) {
        layout.value = 'weekly';
        layout.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    assert.match(await page.$eval('.sheet', (el) => el.textContent || ''), /Sunday/);
    await page.evaluate(() => {
      const selects = [...document.querySelectorAll('.settings select')];
      const week = selects.find((select) => [...select.options].some((option) => option.value === 'monday'));
      if (week) {
        week.value = 'monday';
        week.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    const mondayPreview = await page.$eval('.sheet', (el) => el.textContent || '');
    assert.match(mondayPreview, /Monday/);
    assert.doesNotMatch(mondayPreview, /Day 1/);

    await page.setViewport({ width: 375, height: 812 });
    for (const path of ['/meeting-agenda-template', '/teacher-planner', '/trip-itinerary-template', '/seating-chart-maker', '/project-planner-template', '/goal-planner', '/bullet-journal-template', '/time-blocking-planner']) {
      await page.goto(`${server.url}${path}`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => localStorage.clear());
      await page.reload({ waitUntil: 'networkidle0' });
      const mobile = await page.evaluate(() => {
        const sheet = document.querySelector('.sheet');
        const frame = document.querySelector('.preview-frame');
        const scale = frame?.querySelector('.preview-scale');
        const transform = scale ? getComputedStyle(scale).transform : '';
        const font = sheet ? parseFloat(getComputedStyle(sheet).fontSize) : 0;
        const seat = document.querySelector('.seat');
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          font,
          transform,
          frameOverflow: frame ? getComputedStyle(frame).overflowX : '',
          seatHeight: seat ? seat.getBoundingClientRect().height : 44,
        };
      });
      assert.ok(mobile.overflow <= 1, `${path} page overflow ${mobile.overflow}`);
      assert.ok(mobile.font >= 11, `${path} preview font ${mobile.font}`);
      assert.equal(mobile.frameOverflow === 'auto' || mobile.frameOverflow === 'scroll', true, `${path} preview should scroll internally`);
      if (path === '/seating-chart-maker') assert.ok(mobile.seatHeight >= 44, `seat target ${mobile.seatHeight}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('trip itinerary Days input keeps focus while typing 12 and still validates invalid days', { timeout: 120000 }, async () => {
  await ensureDist();
  const server = await serveDist();
  const browser = await puppeteer.launch({
    executablePath: resolveChrome(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${server.url}/trip-itinerary-template`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });

    const daysFocused = async () => page.evaluate(() => {
      const labels = [...document.querySelectorAll('.settings label')];
      const field = labels.find((node) => (node.textContent || '').includes('Days (1-14)'));
      const input = field?.querySelector('input');
      return {
        focused: document.activeElement === input,
        value: input instanceof HTMLInputElement ? input.value : '',
        dayBlocks: document.querySelectorAll('#trip-day-controls .field').length,
        previewDays: document.querySelectorAll('.sheet .trip-day').length,
        pdfDisabled: document.getElementById('pdf-btn')?.disabled || false,
        printDisabled: document.getElementById('print-btn')?.disabled || false,
        copyDisabled: document.getElementById('copy-result-btn')?.disabled || false,
        errors: document.getElementById('tool-errors')?.textContent || '',
      };
    });

    await page.evaluate(() => {
      const labels = [...document.querySelectorAll('.settings label')];
      const field = labels.find((node) => (node.textContent || '').includes('Days (1-14)'));
      const input = field?.querySelector('input');
      if (input instanceof HTMLInputElement) {
        input.focus();
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await page.keyboard.type('1');
    let state = await daysFocused();
    assert.equal(state.focused, true, JSON.stringify(state));
    assert.equal(state.value, '1');
    await page.keyboard.type('2');
    state = await daysFocused();
    assert.equal(state.focused, true, JSON.stringify(state));
    assert.equal(state.value, '12');
    assert.equal(state.previewDays, 12);
    assert.ok(state.dayBlocks >= 12);

    for (const value of ['0', '15', '99', '']) {
      await page.evaluate((next) => {
        const labels = [...document.querySelectorAll('.settings label')];
        const field = labels.find((node) => (node.textContent || '').includes('Days (1-14)'));
        const input = field?.querySelector('input');
        if (input instanceof HTMLInputElement) {
          input.focus();
          input.value = next;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }, value);
      state = await daysFocused();
      assert.equal(state.focused, true, JSON.stringify(state));
      assert.equal(state.value, value);
      assert.equal(state.pdfDisabled, true);
      assert.equal(state.printDisabled, true);
      assert.equal(state.copyDisabled, true);
      assert.match(state.errors, /1 to 14/);
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('trip itinerary preserves hidden day and activity data while resizing', { timeout: 120000 }, async () => {
  await ensureDist();
  const server = await serveDist();
  const browser = await puppeteer.launch({
    executablePath: resolveChrome(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${server.url}/trip-itinerary-template`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });

    const fieldState = async (label) => page.evaluate((fieldLabel) => {
      const labels = [...document.querySelectorAll('.settings label')];
      const field = labels.find((node) => (node.textContent || '').includes(fieldLabel));
      const input = field?.querySelector('input');
      return {
        focused: document.activeElement === input,
        value: input instanceof HTMLInputElement ? input.value : '',
        preview: document.querySelector('.sheet')?.textContent || '',
        previewDays: document.querySelectorAll('.sheet .trip-day').length,
        dayControls: document.querySelectorAll('#trip-day-controls > .field').length,
      };
    }, label);

    await page.evaluate(() => {
      const labels = [...document.querySelectorAll('.settings label')];
      const field = labels.find((node) => (node.textContent || '').includes('Days (1-14)'));
      const input = field?.querySelector('input');
      if (input instanceof HTMLInputElement) {
        input.focus();
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await page.keyboard.type('1');
    let state = await fieldState('Days (1-14)');
    assert.equal(state.focused, true, JSON.stringify(state));
    await page.keyboard.type('2');
    state = await fieldState('Days (1-14)');
    assert.equal(state.focused, true, JSON.stringify(state));
    assert.equal(state.value, '12');
    assert.equal(state.previewDays, 12);
    assert.equal(state.dayControls, 12);
    for (const kept of ['Harbor Inn', 'Train to Portland', 'Ferry to the islands', 'Museum visit', 'Lunch downtown']) {
      assert.match(state.preview, new RegExp(kept));
    }

    await page.click('#reset-btn');
    await page.evaluate(() => {
      const labels = [...document.querySelectorAll('.settings label')];
      const field = labels.find((node) => (node.textContent || '').includes('Activities per day (1-12)'));
      const input = field?.querySelector('input');
      if (input instanceof HTMLInputElement) {
        input.focus();
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await page.keyboard.type('1');
    state = await fieldState('Activities per day (1-12)');
    assert.equal(state.focused, true, JSON.stringify(state));
    await page.keyboard.type('0');
    state = await fieldState('Activities per day (1-12)');
    assert.equal(state.focused, true, JSON.stringify(state));
    assert.equal(state.value, '10');
    for (const kept of ['Train to Portland', 'Lunch on the waterfront', 'Walk the Old Port', 'Dinner reservation']) {
      assert.match(state.preview, new RegExp(kept));
    }
    const dayOneActivities = await page.$$eval('#trip-day-controls > .field:first-child input', (inputs) => inputs.length);
    assert.ok(dayOneActivities >= 21, `expected lodging plus 10 activity pairs, got ${dayOneActivities}`);

    await setLabeledValue(page, 'Days (1-14)', '2');
    const reduced = await page.$eval('.sheet', (el) => el.textContent || '');
    assert.equal((await page.$$('.sheet .trip-day')).length, 2);
    assert.equal(reduced.includes('Museum visit'), false);
    assert.match(reduced, /Train to Portland/);
  } finally {
    await browser.close();
    server.close();
  }
});

test('successive field edits, seating typing, overlap preview, and 1280px tabs', { timeout: 180000 }, async () => {
  await ensureDist();
  const server = await serveDist();
  const browser = await puppeteer.launch({
    executablePath: resolveChrome(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });

    await page.goto(`${server.url}/meeting-agenda-template`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await setLabeledValue(page, 'Meeting title', 'Changed meeting title');
    await setLabeledValue(page, 'Location', 'Room 12');
    assert.equal(await labeledValue(page, 'Meeting title'), 'Changed meeting title');
    assert.equal(await labeledValue(page, 'Location'), 'Room 12');
    assert.match(await page.$eval('.sheet', (el) => el.textContent || ''), /Changed meeting title/);
    assert.match(await page.$eval('.sheet', (el) => el.textContent || ''), /Room 12/);

    await page.goto(`${server.url}/seating-chart-maker`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    const guestBox = await page.$('.settings textarea');
    assert.ok(guestBox);
    await guestBox.click();
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Milk', { delay: 10 });
    await page.keyboard.press('Enter');
    await page.keyboard.type('Eggs', { delay: 10 });
    await page.keyboard.press('Enter');
    await page.keyboard.type('Bread', { delay: 10 });
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'TEXTAREA');
    assert.equal(await page.$eval('.settings textarea', (el) => el.value), 'Milk\nEggs\nBread');
    assert.match(await page.$eval('.sheet', (el) => el.textContent || ''), /3 guests/);
    assert.match(await page.$eval('.sheet', (el) => el.textContent || ''), /Milk/);

    await page.goto(`${server.url}/time-blocking-planner`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle0' });
    await setLabeledValue(page, 'End', '11:00 AM', 0);
    const overlap = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.sheet tr.row-error')];
      const focus = document.querySelector('.sheet tr.cat-focus:not(.row-error)');
      const frame = document.querySelector('.preview-frame');
      const first = rows[0];
      const firstStyle = first ? getComputedStyle(first.querySelector('td') || first) : null;
      const focusStyle = focus ? getComputedStyle(focus.querySelector('td') || focus) : null;
      return {
        rowCount: rows.length,
        frameHeight: frame?.getBoundingClientRect().height || 0,
        sheetText: document.querySelector('.sheet')?.textContent || '',
        errorBg: firstStyle?.backgroundColor || '',
        focusBg: focusStyle?.backgroundColor || '',
        pdfDisabled: document.getElementById('pdf-btn')?.disabled || false,
        printDisabled: document.getElementById('print-btn')?.disabled || false,
        copyDisabled: document.getElementById('copy-result-btn')?.disabled || false,
      };
    });
    assert.ok(overlap.rowCount >= 2, JSON.stringify(overlap));
    assert.ok(overlap.frameHeight > 80, `preview collapsed to ${overlap.frameHeight}`);
    assert.match(overlap.sheetText, /overlap/i);
    assert.notEqual(overlap.errorBg, overlap.focusBg);
    assert.equal(overlap.pdfDisabled, true);
    assert.equal(overlap.printDisabled, true);
    assert.equal(overlap.copyDisabled, true);

    await page.goto(`${server.url}/teacher-planner`, { waitUntil: 'networkidle0' });
    const tabs = await page.evaluate(() => {
      const nav = document.querySelector('.tabs');
      const links = [...(nav?.querySelectorAll('a') || [])];
      const navBox = nav?.getBoundingClientRect();
      return {
        clipped: links.some((link) => {
          const box = link.getBoundingClientRect();
          return box.right > (navBox?.right || 0) + 1 || box.right > 1280;
        }),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    assert.equal(tabs.clipped, false, JSON.stringify(tabs));
    assert.ok(tabs.overflow <= 1, `horizontal overflow ${tabs.overflow}`);
    assert.doesNotMatch(await page.$eval('.sheet', (el) => el.textContent || ''), /12:00 AM/);
  } finally {
    await browser.close();
    server.close();
  }
});

test('localStorage persistence and reset defaults', () => {
  installMemoryStorage();
  const defaults = extensionDefaults('goal-planner');
  saveState('goal-planner', { ...defaults, weeklyReview: 'Saved review' });
  const loaded = loadState('goal-planner', defaults);
  assert.equal(loaded.weeklyReview, 'Saved review');
  clearState('goal-planner');
  const reset = loadState('goal-planner', defaults);
  assert.equal(reset.weeklyReview, defaults.weeklyReview);
});

async function assertMultiPage(model, paper, orientation) {
  assert.equal(model.ok, true, model.errors?.map((error) => error.message).join('; '));
  const bytes = await buildExtensionPdf(PDFLib, model, { paper, orientation });
  const doc = await PDFLib.PDFDocument.load(bytes);
  assert.ok(doc.getPageCount() > 1, `${model.kind} ${paper} produced ${doc.getPageCount()} pages`);
  const size = doc.getPage(0).getSize();
  if (paper === 'letter' && orientation === 'portrait') {
    assert.equal(size.width, 612);
    assert.equal(size.height, 792);
  }
  if (paper === 'letter' && orientation === 'landscape') {
    assert.equal(size.width, 792);
    assert.equal(size.height, 612);
  }
  if (paper === 'a4' && orientation === 'portrait') {
    assert.ok(Math.abs(size.width - 595.28) < 0.1);
    assert.ok(Math.abs(size.height - 841.89) < 0.1);
  }
}

function installMemoryStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
    clear() { store.clear(); },
  };
}

async function ensureDist() {
  if (await exists(join(dist, 'index.html'))) return;
  const built = spawnSync('npm', ['run', 'build'], { encoding: 'utf8', env: { ...process.env, SITE_URL: 'https://calendarandplan.com' } });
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

async function clickButton(page, label, occurrence = 0) {
  const clicked = await page.evaluate((text, index) => {
    const buttons = [...document.querySelectorAll('button')].filter((button) => (button.textContent || '').trim() === text);
    const button = buttons[index];
    if (!button) return false;
    button.click();
    return true;
  }, label, occurrence);
  assert.equal(clicked, true, `Missing button ${label}`);
}

async function setAttrValue(page, selector, value, occurrence = 0) {
  await page.evaluate((sel, nextValue, index) => {
    const input = document.querySelectorAll(sel)[index];
    if (!(input instanceof HTMLInputElement)) throw new Error(`Missing ${sel}`);
    input.focus();
    input.value = nextValue;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, selector, value, occurrence);
}

async function downloadPdf(page) {
  const dir = await mkdtemp(join(tmpdir(), 'batch1-pdf-'));
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await page.click('#pdf-btn');
  const started = Date.now();
  while (Date.now() - started < 20000) {
    const files = (await readdir(dir)).filter((name) => name.endsWith('.pdf') && !name.endsWith('.crdownload'));
    if (files.length) return new Uint8Array(await readFile(join(dir, files[0])));
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('PDF download timed out');
}

async function setLabeledValue(page, label, value, occurrence = 0) {
  await page.evaluate((fieldLabel, nextValue, index) => {
    const labels = [...document.querySelectorAll('.settings label')].filter((node) => (node.textContent || '').includes(fieldLabel));
    const input = labels[index]?.querySelector('input, textarea');
    if (!(input instanceof HTMLInputElement) && !(input instanceof HTMLTextAreaElement)) {
      throw new Error(`Missing field ${fieldLabel}`);
    }
    input.focus();
    input.value = nextValue;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, label, value, occurrence);
}

async function labeledValue(page, label) {
  return page.evaluate((fieldLabel) => {
    const labels = [...document.querySelectorAll('.settings label')].filter((node) => (node.textContent || '').includes(fieldLabel));
    const input = labels[0]?.querySelector('input, textarea');
    return input && 'value' in input ? input.value : '';
  }, label);
}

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
  const candidates = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/local/bin/google-chrome'];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  for (const name of ['google-chrome', 'chromium', 'chromium-browser', 'google-chrome-stable']) {
    try {
      const found = execSync(`command -v ${name}`, { encoding: 'utf8' }).trim();
      if (found) return found;
    } catch {
      // Keep looking.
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
