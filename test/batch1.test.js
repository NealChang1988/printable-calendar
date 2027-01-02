import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import * as PDFLib from 'pdf-lib';
import { TOOL_GROUPS, TOOL_PAGES, STATIC_PAGES } from '../src/content/tools.js';
import { EXTENSION_PAGES, wordCount } from '../src/content/extension-pages.js';
import { extensionDefaults } from '../src/lib/extension-defaults.js';
import {
  buildExtensionModel,
  deleteSeatingTable,
  journalMonthRows,
  meetingAgendaModel,
  seatingChartCsv,
  seatingChartModel,
  timeBlockingModel,
} from '../src/lib/extension-models.js';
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
