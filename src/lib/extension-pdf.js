import { pageSize } from './paper.js';

const MARGIN = 36;
const INK = { r: 0.11, g: 0.1, b: 0.09 };
const MUTED = { r: 0.4, g: 0.38, b: 0.35 };
const LINE = { r: 0.75, g: 0.72, b: 0.68 };
const HEADER_BG = { r: 0.93, g: 0.91, b: 0.87 };
const ERROR_BG = { r: 0.98, g: 0.9, b: 0.9 };

/**
 * @param {any} PDFLib
 * @param {any} model
 * @param {{ paper: 'letter' | 'a4', orientation: 'portrait' | 'landscape' }} options
 */
export async function buildExtensionPdf(PDFLib, model, options) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [width, height] = pageSize(options.paper, options.orientation);
  const colors = {
    ink: rgb(INK.r, INK.g, INK.b),
    muted: rgb(MUTED.r, MUTED.g, MUTED.b),
    line: rgb(LINE.r, LINE.g, LINE.b),
    header: rgb(HEADER_BG.r, HEADER_BG.g, HEADER_BG.b),
    error: rgb(ERROR_BG.r, ERROR_BG.g, ERROR_BG.b),
    white: rgb(1, 1, 1),
  };
  const ctx = {
    doc, font, fontBold, colors, width, height, margin: MARGIN,
    page: null, y: 0,
  };
  addPage(ctx);
  if (model.kind === 'meeting-agenda') await drawAgenda(ctx, model);
  else if (model.kind === 'teacher-planner') await drawTeacher(ctx, model);
  else if (model.kind === 'trip-itinerary') await drawTrip(ctx, model);
  else if (model.kind === 'seating-chart') await drawSeating(ctx, model);
  else if (model.kind === 'project-planner') await drawProject(ctx, model);
  else if (model.kind === 'goal-planner') await drawGoal(ctx, model);
  else if (model.kind === 'bullet-journal') await drawJournal(ctx, model);
  else if (model.kind === 'time-blocking') await drawBlocking(ctx, model);
  return doc.save();
}

function addPage(ctx) {
  ctx.page = ctx.doc.addPage([ctx.width, ctx.height]);
  ctx.y = ctx.height - ctx.margin;
}

function ensure(ctx, needed) {
  if (ctx.y - needed < ctx.margin) addPage(ctx);
}

function safe(text) {
  return String(text || '')
    .replace(/[\u00B7\u2022\u2027]/g, '|')
    .replace(/[\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u25CB/g, 'o')
    .replace(/\u2610/g, '[ ]')
    .replace(/\u2611/g, '[x]')
    .replace(/[^\t\n\r\x20-\x7E]/g, '');
}

function wrapText(ctx, text, size, bold, maxWidth) {
  const font = bold ? ctx.fontBold : ctx.font;
  const words = safe(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) line = next;
    else {
      if (line) lines.push(line);
      if (font.widthOfTextAtSize(word, size) <= maxWidth) line = word;
      else {
        let chunk = '';
        for (const char of word) {
          const trial = chunk + char;
          if (font.widthOfTextAtSize(trial, size) <= maxWidth) chunk = trial;
          else {
            if (chunk) lines.push(chunk);
            chunk = char;
          }
        }
        line = chunk;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawTitle(ctx, title, subtitle) {
  ensure(ctx, 36);
  const size = 16;
  const text = safe(title);
  const width = ctx.fontBold.widthOfTextAtSize(text, size);
  ctx.page.drawText(text, {
    x: Math.max(ctx.margin, (ctx.width - width) / 2),
    y: ctx.y - 4,
    size,
    font: ctx.fontBold,
    color: ctx.colors.ink,
  });
  ctx.y -= 22;
  if (subtitle) {
    const lines = wrapText(ctx, subtitle, 10, false, ctx.width - ctx.margin * 2);
    for (const line of lines) {
      ctx.page.drawText(safe(line), {
        x: ctx.margin,
        y: ctx.y,
        size: 10,
        font: ctx.font,
        color: ctx.colors.muted,
      });
      ctx.y -= 13;
    }
  }
  ctx.y -= 6;
}

function drawTable(ctx, headers, rows, colWeights) {
  const tableW = ctx.width - ctx.margin * 2;
  const weights = colWeights || headers.map(() => 1);
  const total = weights.reduce((sum, value) => sum + value, 0);
  const cols = weights.map((weight) => (tableW * weight) / total);
  const headerH = 18;

  const paintHeader = () => {
    ensure(ctx, headerH + 16);
    let x = ctx.margin;
    for (let i = 0; i < headers.length; i += 1) {
      ctx.page.drawRectangle({
        x, y: ctx.y - headerH, width: cols[i], height: headerH,
        color: ctx.colors.header, borderColor: ctx.colors.line, borderWidth: 0.6,
      });
      ctx.page.drawText(safe(headers[i]), {
        x: x + 3, y: ctx.y - 13, size: 8, font: ctx.fontBold, color: ctx.colors.ink,
      });
      x += cols[i];
    }
    ctx.y -= headerH;
  };

  paintHeader();
  for (const row of rows) {
    const cellLines = row.cells.map((cell, i) => wrapText(ctx, cell, 8, false, cols[i] - 6));
    const lineCount = Math.max(1, ...cellLines.map((lines) => lines.length));
    const rowH = Math.max(16, lineCount * 10 + 6);
    if (ctx.y - rowH < ctx.margin) {
      addPage(ctx);
      paintHeader();
    }
    let x = ctx.margin;
    for (let i = 0; i < headers.length; i += 1) {
      ctx.page.drawRectangle({
        x, y: ctx.y - rowH, width: cols[i], height: rowH,
        color: row.error ? ctx.colors.error : ctx.colors.white,
        borderColor: ctx.colors.line, borderWidth: 0.5,
      });
      let textY = ctx.y - 11;
      for (const line of cellLines[i]) {
        ctx.page.drawText(safe(line), {
          x: x + 3, y: textY, size: 8, font: ctx.font, color: ctx.colors.ink,
        });
        textY -= 10;
      }
      x += cols[i];
    }
    ctx.y -= rowH;
  }
  ctx.y -= 10;
}

async function drawAgenda(ctx, model) {
  drawTitle(ctx, model.title, `${model.longDate || model.dateLabel} | Start ${model.startTime}${model.location ? ` | ${model.location}` : ''}`);
  drawTable(
    ctx,
    ['Time', 'Topic', 'Owner role', 'Min', 'Decision or notes'],
    (model.rows || []).map((row) => ({
      cells: [row.startLabel, row.topic, row.owner, String(row.minutes), row.notes],
    })),
    [1.3, 2, 1.4, 0.6, 2],
  );
  ensure(ctx, 16);
  ctx.page.drawText(safe(`Ends ${model.endLabel} | Total ${model.totalMinutes} min`), {
    x: ctx.margin, y: ctx.y, size: 10, font: ctx.fontBold, color: ctx.colors.ink,
  });
  ctx.y -= 18;
  drawTitle(ctx, 'Action items', '');
  drawTable(
    ctx,
    ['Action', 'Owner role', 'Due date'],
    (model.actions || []).map((item) => ({ cells: [item.action, item.owner, item.dueLabel] })),
    [3, 1.5, 1.2],
  );
}

async function drawTeacher(ctx, model) {
  drawTitle(ctx, 'Teacher Planner', `Week of ${model.weekLabel}`);
  const headers = ['Period', ...(model.days || []).map((day) => `${day.weekday.slice(0, 3)} ${day.dateLabel}`)];
  const rows = [];
  for (let p = 0; p < model.periodsPerDay; p += 1) {
    rows.push({
      cells: [
        `Period ${p + 1}`,
        ...(model.days || []).map((day) => {
          const period = day.periods[p] || {};
          return `${period.code} ${period.time} ${period.topic} ${period.materials}`.trim();
        }),
      ],
    });
  }
  drawTable(ctx, headers, rows);
  drawTitle(ctx, 'Teacher to-do', '');
  for (const item of model.todos || []) {
    ensure(ctx, 14);
    ctx.page.drawText(safe(`☐ ${item}`), { x: ctx.margin, y: ctx.y, size: 10, font: ctx.font, color: ctx.colors.ink });
    ctx.y -= 14;
  }
}

async function drawTrip(ctx, model) {
  drawTitle(ctx, model.title, model.destination);
  for (const day of model.days || []) {
    drawTitle(ctx, day.longDate, `Lodging: ${day.lodging || '-'}`);
    drawTable(
      ctx,
      ['Local time', 'Activity', 'Location', 'Notes'],
      (day.activities || []).map((item) => ({ cells: [item.time, item.activity, item.location, item.notes] })),
      [1.2, 2, 1.6, 1.8],
    );
  }
}

async function drawSeating(ctx, model) {
  drawTitle(ctx, model.title, `${model.eventType} | ${model.totalGuests} guests | ${model.unseatedCount} unseated`);
  for (const table of model.tables || []) {
    drawTitle(ctx, `${table.name} (${table.shape === 'rect' ? 'Rectangular' : 'Round'})`, '');
    drawTable(
      ctx,
      ['Seat', 'Guest'],
      (table.assignments || []).map((seat) => ({ cells: [String(seat.seat), seat.name || 'Empty'] })),
      [0.6, 3],
    );
  }
  drawTitle(ctx, 'Unseated guests', '');
  drawTable(
    ctx,
    ['Guest'],
    (model.unseated || []).length
      ? model.unseated.map((guest) => ({ cells: [guest.name] }))
      : [{ cells: ['None'] }],
  );
}

async function drawProject(ctx, model) {
  drawTitle(ctx, model.title, `${model.rangeLabel} | ${model.progressLabel}`);
  if (model.goal) {
    const lines = wrapText(ctx, model.goal, 10, false, ctx.width - ctx.margin * 2);
    for (const line of lines) {
      ensure(ctx, 13);
      ctx.page.drawText(safe(line), { x: ctx.margin, y: ctx.y, size: 10, font: ctx.font, color: ctx.colors.ink });
      ctx.y -= 13;
    }
    ctx.y -= 6;
  }
  for (const phase of model.phases || []) {
    drawTitle(ctx, phase, '');
    drawTable(
      ctx,
      ['Task', 'Owner', 'Start', 'Due', 'Priority', 'Status', 'Notes'],
      (model.tasks || []).filter((task) => task.phase === phase).map((task) => ({
        error: task.flagged,
        cells: [task.task, task.owner, task.startLabel, task.dueLabel, task.priority, task.status, task.notes],
      })),
      [1.8, 1.1, 0.9, 0.9, 0.8, 1, 1.4],
    );
  }
}

async function drawGoal(ctx, model) {
  drawTitle(ctx, 'Goal Planner', '');
  for (const goal of model.goals || []) {
    drawTitle(ctx, goal.title, `Success: ${goal.success} | Target ${goal.targetLabel} | ${goal.progressLabel}`);
    drawTable(
      ctx,
      ['Done', 'Action step', 'Owner', 'Due date'],
      (goal.steps || []).map((step) => ({ cells: [step.done ? 'Yes' : 'No', step.text, step.owner, step.dueLabel] })),
      [0.6, 2.4, 1.2, 1],
    );
  }
  drawTitle(ctx, 'Weekly review', '');
  const lines = wrapText(ctx, model.weeklyReview || '', 10, false, ctx.width - ctx.margin * 2);
  for (const line of lines) {
    ensure(ctx, 13);
    ctx.page.drawText(safe(line), { x: ctx.margin, y: ctx.y, size: 10, font: ctx.font, color: ctx.colors.ink });
    ctx.y -= 13;
  }
}

async function drawJournal(ctx, model) {
  const pages = model.pageCount || 1;
  for (let page = 1; page <= pages; page += 1) {
    if (page > 1) addPage(ctx);
    drawTitle(ctx, `Bullet Journal | Page ${page}`, `${model.monthLabel} | ${layoutLabel(model.layout)}`);
    if (model.showKey) {
      const key = (model.symbols || []).map((item) => `${item.mark} ${item.label}`).join('  ');
      ensure(ctx, 14);
      ctx.page.drawText(safe(key), { x: ctx.margin, y: ctx.y, size: 9, font: ctx.font, color: ctx.colors.muted });
      ctx.y -= 16;
    }
    drawJournalGrid(ctx, model);
    if (model.layout === 'monthly') {
      drawTable(
        ctx,
        ['Date', 'Weekday', 'Notes'],
        (model.rows || []).map((row) => ({ cells: [row.dateLabel, row.weekday, ''] })),
        [1, 1.2, 3],
      );
    } else if (model.layout === 'index') {
      drawTable(
        ctx,
        ['Page', 'Topic'],
        Array.from({ length: 20 }, (_, i) => ({ cells: [String(i + 1), ''] })),
        [0.6, 3],
      );
    } else if (model.layout === 'weekly') {
      drawTable(
        ctx,
        ['Day', 'Notes'],
        (model.weekDays || []).map((day) => ({ cells: [day, ''] })),
        [1, 3],
      );
    } else {
      for (const task of model.tasks || []) {
        ensure(ctx, 14);
        ctx.page.drawText(safe(`* ${task}`), { x: ctx.margin, y: ctx.y, size: 10, font: ctx.font, color: ctx.colors.ink });
        ctx.y -= 14;
      }
    }
  }
}

function layoutLabel(layout) {
  if (layout === 'monthly') return 'Monthly log';
  if (layout === 'weekly') return 'Weekly spread';
  if (layout === 'index') return 'Index';
  return 'Daily log';
}

function drawJournalGrid(ctx, model) {
  if (model.grid === 'blank') return;
  const spacing = model.grid === 'dot025' ? 18 : model.grid === 'square' ? 18 : 14.17;
  const color = ctx.colors.line;
  const left = ctx.margin;
  const right = ctx.width - ctx.margin;
  const top = ctx.y;
  const bottom = ctx.margin;
  if (model.grid === 'square') {
    for (let x = left; x <= right; x += spacing) {
      ctx.page.drawLine({ start: { x, y: bottom }, end: { x, y: top }, thickness: 0.3, color });
    }
    for (let y = bottom; y <= top; y += spacing) {
      ctx.page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.3, color });
    }
  } else {
    for (let x = left; x <= right; x += spacing) {
      for (let y = bottom; y <= top; y += spacing) {
        ctx.page.drawCircle({ x, y, size: 0.7, color });
      }
    }
  }
}

async function drawBlocking(ctx, model) {
  drawTitle(ctx, 'Time Blocking Planner', `${model.longDate} | ${model.dayStart} to ${model.dayEnd} | Total ${model.totalLabel} | Focus ${model.focusLabel}`);
  drawTable(
    ctx,
    ['Time', 'Block', 'Category', 'Length'],
    (model.timeline || []).map((item) => ({
      error: item.overlap,
      cells: [item.rangeLabel, item.title, item.category, item.durationLabel],
    })),
    [1.8, 2, 1.2, 0.8],
  );
}

export function extensionPdfFilename(model) {
  return `${model.kind || 'planner'}.pdf`;
}
