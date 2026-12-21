import { pageSize } from './paper.js';

/**
 * @typedef {import('./paper.js').PaperSize} PaperSize
 * @typedef {import('./paper.js').Orientation} Orientation
 */

const INK = { r: 0.11, g: 0.1, b: 0.09 };
const MUTED = { r: 0.4, g: 0.38, b: 0.35 };
const LINE = { r: 0.75, g: 0.72, b: 0.68 };
const HOLIDAY = { r: 0.61, g: 0.14, b: 0.21 };
const WEEKEND = { r: 0.95, g: 0.93, b: 0.89 };
const HEADER_BG = { r: 0.93, g: 0.91, b: 0.87 };

/**
 * @param {any} PDFLib
 * @param {any} model
 * @param {{ paper: PaperSize, orientation: Orientation }} options
 */
export async function buildPdf(PDFLib, model, options) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const colors = {
    ink: rgb(INK.r, INK.g, INK.b),
    muted: rgb(MUTED.r, MUTED.g, MUTED.b),
    line: rgb(LINE.r, LINE.g, LINE.b),
    holiday: rgb(HOLIDAY.r, HOLIDAY.g, HOLIDAY.b),
    weekend: rgb(WEEKEND.r, WEEKEND.g, WEEKEND.b),
    header: rgb(HEADER_BG.r, HEADER_BG.g, HEADER_BG.b),
    white: rgb(1, 1, 1),
  };

  const pages = model.kind === 'weekly-calendar' ? model.pages : [model];
  for (const pageModel of pages) {
    const [width, height] = pageSize(options.paper, options.orientation);
    const page = doc.addPage([width, height]);
    const ctx = { page, font, fontBold, colors, width, height, margin: 32 };
    drawModel(ctx, model.kind === 'weekly-calendar' ? { ...model, ...pageModel, kind: 'weekly-calendar' } : model);
  }

  return doc.save();
}

/**
 * @param {any} ctx
 * @param {any} model
 */
function drawModel(ctx, model) {
  switch (model.kind) {
    case 'monthly':
      drawMonthly(ctx, model);
      break;
    case 'yearly':
      drawYearly(ctx, model);
      break;
    case 'weekly-calendar':
      drawWeeklyCalendar(ctx, model);
      break;
    case 'weekly-planner':
      drawWeeklyPlanner(ctx, model);
      break;
    case 'class-schedule':
      drawClassSchedule(ctx, model);
      break;
    case 'checklist':
      drawChecklist(ctx, model);
      break;
    case 'grocery':
      drawGrocery(ctx, model);
      break;
    case 'habit-tracker':
      drawHabit(ctx, model);
      break;
    case 'quarterly':
      drawQuarterly(ctx, model);
      break;
    case 'todo':
      drawTodo(ctx, model);
      break;
    case 'daily-planner':
      drawDaily(ctx, model);
      break;
    case 'work-schedule':
      drawWork(ctx, model);
      break;
    default:
      break;
  }
}

/** @param {any} ctx @param {string} title */
function drawTitle(ctx, title) {
  const size = 18;
  const text = safe(title);
  const textWidth = ctx.fontBold.widthOfTextAtSize(text, size);
  ctx.page.drawText(text, {
    x: (ctx.width - textWidth) / 2,
    y: ctx.height - ctx.margin - 8,
    size,
    font: ctx.fontBold,
    color: ctx.colors.ink,
  });
}

/** @param {any} ctx @param {any} model */
function drawMonthly(ctx, model) {
  drawTitle(ctx, model.title);
  let top = ctx.height - ctx.margin - 28;
  if (model.holidaysOn) {
    ctx.page.drawText('Red labels mark U.S. federal holidays.', {
      x: ctx.margin,
      y: top,
      size: 8,
      font: ctx.font,
      color: ctx.colors.holiday,
    });
    top -= 14;
  }
  drawMonthGrid(ctx, model, ctx.margin, ctx.margin, ctx.width - ctx.margin * 2, top - ctx.margin, false);
}

/**
 * @param {any} ctx
 * @param {any} model
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {boolean} compact
 */
function drawMonthGrid(ctx, model, x, y, w, h, compact) {
  const headerH = compact ? 12 : 18;
  const rows = model.weeks.length;
  const gridH = h - headerH;
  const rowH = gridH / rows;
  const colW = w / 7;
  const labelSize = compact ? 6 : 9;
  const daySize = compact ? 7 : model.style === 'bold' ? 14 : 11;

  for (let c = 0; c < 7; c += 1) {
    ctx.page.drawRectangle({
      x: x + c * colW,
      y: y + gridH,
      width: colW,
      height: headerH,
      color: ctx.colors.header,
      borderColor: ctx.colors.line,
      borderWidth: 0.6,
    });
    const label = compact ? model.labels[c].slice(0, 2) : model.labels[c];
    const lw = ctx.fontBold.widthOfTextAtSize(label, labelSize);
    ctx.page.drawText(label, {
      x: x + c * colW + (colW - lw) / 2,
      y: y + gridH + (compact ? 3 : 5),
      size: labelSize,
      font: ctx.fontBold,
      color: ctx.colors.ink,
    });
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const cell = model.weeks[r][c];
      const cx = x + c * colW;
      const cy = y + gridH - (r + 1) * rowH;
      const weekend = cell.weekend && model.weekendShade;
      ctx.page.drawRectangle({
        x: cx,
        y: cy,
        width: colW,
        height: rowH,
        color: weekend ? ctx.colors.weekend : ctx.colors.white,
        borderColor: ctx.colors.line,
        borderWidth: 0.6,
      });
      if (cell.day == null) continue;
      ctx.page.drawText(String(cell.day), {
        x: cx + 3,
        y: cy + rowH - daySize - 3,
        size: daySize,
        font: ctx.fontBold,
        color: ctx.colors.ink,
      });
      if (!compact && cell.holiday) {
        const lines = wrap(ctx.font, cell.holiday, 7, colW - 6).slice(0, 2);
        lines.forEach((line, i) => {
          ctx.page.drawText(line, {
            x: cx + 3,
            y: cy + rowH - daySize - 14 - i * 8,
            size: 7,
            font: ctx.font,
            color: ctx.colors.holiday,
          });
        });
      }
      if (!compact && cell.note) {
        const lines = cell.note.split('\n').flatMap((part) => wrap(ctx.font, part, 7, colW - 6)).slice(0, 3);
        lines.forEach((line, i) => {
          ctx.page.drawText(line, {
            x: cx + 3,
            y: cy + 6 + (lines.length - 1 - i) * 8,
            size: 7,
            font: ctx.font,
            color: ctx.colors.ink,
          });
        });
      }
    }
  }
}

/** @param {any} ctx @param {any} model */
function drawYearly(ctx, model) {
  drawTitle(ctx, model.title);
  const landscape = ctx.width > ctx.height;
  const cols = landscape ? 4 : 3;
  const rows = landscape ? 3 : 4;
  const gap = 8;
  const top = ctx.height - ctx.margin - 28;
  const areaW = ctx.width - ctx.margin * 2;
  const areaH = top - ctx.margin;
  const cellW = (areaW - gap * (cols - 1)) / cols;
  const cellH = (areaH - gap * (rows - 1)) / rows;
  model.months.forEach((month, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = ctx.margin + col * (cellW + gap);
    const y = top - (row + 1) * cellH - row * gap;
    const title = `${month.title}`;
    ctx.page.drawText(title, {
      x,
      y: y + cellH - 10,
      size: 8,
      font: ctx.fontBold,
      color: ctx.colors.ink,
    });
    drawMonthGrid(ctx, month, x, y, cellW, cellH - 12, true);
  });
}

/** @param {any} ctx @param {any} model */
function drawQuarterly(ctx, model) {
  drawTitle(ctx, model.title);
  const gap = 10;
  const top = ctx.height - ctx.margin - 28;
  const areaW = ctx.width - ctx.margin * 2;
  const areaH = top - ctx.margin;
  const landscape = ctx.width > ctx.height;
  if (landscape) {
    const cellW = (areaW - gap * 2) / 3;
    model.months.forEach((month, index) => {
      const x = ctx.margin + index * (cellW + gap);
      ctx.page.drawText(month.title, {
        x,
        y: top - 12,
        size: 10,
        font: ctx.fontBold,
        color: ctx.colors.ink,
      });
      drawMonthGrid(ctx, month, x, ctx.margin, cellW, areaH - 16, true);
    });
  } else {
    const cellH = (areaH - gap * 2) / 3;
    model.months.forEach((month, index) => {
      const y = top - (index + 1) * cellH - index * gap;
      ctx.page.drawText(month.title, {
        x: ctx.margin,
        y: y + cellH - 12,
        size: 10,
        font: ctx.fontBold,
        color: ctx.colors.ink,
      });
      drawMonthGrid(ctx, month, ctx.margin, y, areaW, cellH - 16, true);
    });
  }
}

/** @param {any} ctx @param {any} model */
function drawWeeklyCalendar(ctx, model) {
  drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 28;
  const areaH = top - ctx.margin;
  const rowH = areaH / 7;
  model.days.forEach((day, index) => {
    const y = top - (index + 1) * rowH;
    ctx.page.drawRectangle({
      x: ctx.margin,
      y,
      width: ctx.width - ctx.margin * 2,
      height: rowH - 4,
      borderColor: ctx.colors.line,
      borderWidth: 0.8,
      color: ctx.colors.white,
    });
    ctx.page.drawText(`${day.weekday} ${day.day}`, {
      x: ctx.margin + 8,
      y: y + rowH - 20,
      size: 11,
      font: ctx.fontBold,
      color: ctx.colors.ink,
    });
    if (model.showTimes) {
      ctx.page.drawText('Times', {
        x: ctx.width - ctx.margin - 48,
        y: y + rowH - 20,
        size: 8,
        font: ctx.font,
        color: ctx.colors.muted,
      });
    }
  });
}

/** @param {any} ctx @param {any} model */
function drawWeeklyPlanner(ctx, model) {
  drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 28;
  const sideW = model.side.length ? 120 : 0;
  const areaW = ctx.width - ctx.margin * 2 - sideW - (sideW ? 8 : 0);
  const colW = areaW / 7;
  const areaH = top - ctx.margin;
  model.days.forEach((day, index) => {
    const x = ctx.margin + index * colW;
    ctx.page.drawRectangle({
      x,
      y: ctx.margin,
      width: colW - 3,
      height: areaH,
      borderColor: ctx.colors.line,
      borderWidth: 0.8,
    });
    ctx.page.drawText(day.label, {
      x: x + 4,
      y: top - 16,
      size: 9,
      font: ctx.fontBold,
      color: ctx.colors.ink,
    });
  });
  model.side.forEach((label, index) => {
    const h = areaH / model.side.length;
    const y = top - (index + 1) * h;
    const x = ctx.width - ctx.margin - sideW;
    ctx.page.drawRectangle({
      x,
      y: y + 3,
      width: sideW,
      height: h - 6,
      borderColor: ctx.colors.line,
      borderWidth: 0.8,
    });
    ctx.page.drawText(label, {
      x: x + 6,
      y: y + h - 18,
      size: 10,
      font: ctx.fontBold,
      color: ctx.colors.ink,
    });
  });
}

/** @param {any} ctx @param {any} model */
function drawClassSchedule(ctx, model) {
  drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 28;
  const timeW = 52;
  const areaW = ctx.width - ctx.margin * 2 - timeW;
  const colW = areaW / model.days.length;
  const headerH = 18;
  const areaH = top - ctx.margin - headerH;
  const rowH = areaH / Math.max(model.slots.length, 1);

  ctx.page.drawRectangle({
    x: ctx.margin,
    y: top - headerH,
    width: timeW,
    height: headerH,
    color: ctx.colors.header,
    borderColor: ctx.colors.line,
    borderWidth: 0.5,
  });
  ctx.page.drawText('Time', {
    x: ctx.margin + 6,
    y: top - 13,
    size: 9,
    font: ctx.fontBold,
    color: ctx.colors.ink,
  });

  model.days.forEach((day, index) => {
    const x = ctx.margin + timeW + index * colW;
    ctx.page.drawRectangle({
      x,
      y: top - headerH,
      width: colW,
      height: headerH,
      color: ctx.colors.header,
      borderColor: ctx.colors.line,
      borderWidth: 0.5,
    });
    ctx.page.drawText(day, {
      x: x + 6,
      y: top - 13,
      size: 9,
      font: ctx.fontBold,
      color: ctx.colors.ink,
    });
  });

  model.slots.forEach((slot, index) => {
    const y = top - headerH - (index + 1) * rowH;
    ctx.page.drawText(formatTimeLabel(slot), {
      x: ctx.margin + 4,
      y: y + Math.max(2, rowH / 2 - 3),
      size: 7,
      font: ctx.font,
      color: ctx.colors.ink,
    });
    model.days.forEach((_, dayIndex) => {
      ctx.page.drawRectangle({
        x: ctx.margin + timeW + dayIndex * colW,
        y,
        width: colW,
        height: rowH,
        borderColor: ctx.colors.line,
        borderWidth: 0.4,
      });
    });
  });

  const drawn = new Set();
  for (const item of model.classes) {
    const dayIndex = model.days.indexOf(item.day);
    if (dayIndex < 0) continue;
    const key = `${item.day}-${item.startMin}-${item.name}`;
    if (drawn.has(key)) continue;
    const conflict = model.classes.some((other, idx) =>
      idx !== item.index && other.day === item.day && other.startMin < item.endMin && item.startMin < other.endMin,
    );
    if (conflict && model.classes.findIndex((other) => other.day === item.day && other.startMin < item.endMin && item.startMin < other.endMin) < item.index) {
      continue;
    }
    drawn.add(key);
    const startIndex = Math.max(0, Math.round((item.startMin - model.start) / 30));
    const span = Math.max(1, Math.round((item.endMin - item.startMin) / 30));
    const x = ctx.margin + timeW + dayIndex * colW + 2;
    const y = top - headerH - (startIndex + span) * rowH + 1;
    ctx.page.drawRectangle({
      x,
      y,
      width: colW - 4,
      height: span * rowH - 2,
      color: ctx.colors.header,
      borderColor: ctx.colors.ink,
      borderWidth: 0.6,
    });
    ctx.page.drawText(safe(item.name).slice(0, 18), {
      x: x + 3,
      y: y + span * rowH - 14,
      size: 8,
      font: ctx.fontBold,
      color: ctx.colors.ink,
    });
  }
}

/** @param {number} minutes */
function formatTimeLabel(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** @param {any} ctx @param {any} model */
function drawChecklist(ctx, model) {
  drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 36;
  const cols = model.groups.length;
  const colW = (ctx.width - ctx.margin * 2) / cols;
  model.groups.forEach((items, col) => {
    items.forEach((item, index) => {
      const y = top - index * 22;
      const x = ctx.margin + col * colW;
      ctx.page.drawRectangle({
        x,
        y: y - 2,
        width: 10,
        height: 10,
        borderColor: ctx.colors.ink,
        borderWidth: 0.8,
      });
      ctx.page.drawText(safe(item).slice(0, 42), {
        x: x + 16,
        y,
        size: 11,
        font: ctx.font,
        color: ctx.colors.ink,
      });
    });
  });
}

/** @param {any} ctx @param {any} model */
function drawGrocery(ctx, model) {
  drawTitle(ctx, model.title);
  let y = ctx.height - ctx.margin - 36;
  for (const group of model.groups) {
    if (group.category) {
      ctx.page.drawText(safe(group.category), {
        x: ctx.margin,
        y,
        size: 12,
        font: ctx.fontBold,
        color: ctx.colors.ink,
      });
      y -= 18;
    }
    for (const item of group.items) {
      ctx.page.drawRectangle({
        x: ctx.margin,
        y: y - 2,
        width: 10,
        height: 10,
        borderColor: ctx.colors.ink,
        borderWidth: 0.8,
      });
      ctx.page.drawText(safe(item).slice(0, 60), {
        x: ctx.margin + 16,
        y,
        size: 11,
        font: ctx.font,
        color: ctx.colors.ink,
      });
      y -= 20;
    }
    y -= 8;
  }
}

/** @param {any} ctx @param {any} model */
function drawHabit(ctx, model) {
  drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 32;
  const nameW = 110;
  const areaW = ctx.width - ctx.margin * 2 - nameW;
  const colW = areaW / Math.max(model.days.length, 1);
  const rowH = 22;
  ctx.page.drawText('Habit', {
    x: ctx.margin,
    y: top,
    size: 8,
    font: ctx.fontBold,
    color: ctx.colors.ink,
  });
  model.days.forEach((day, index) => {
    const x = ctx.margin + nameW + index * colW;
    ctx.page.drawText(String(day), {
      x: x + 1,
      y: top,
      size: 7,
      font: ctx.font,
      color: ctx.colors.muted,
    });
  });
  model.habits.forEach((habit, row) => {
    const y = top - 16 - (row + 1) * rowH;
    ctx.page.drawText(safe(habit).slice(0, 16), {
      x: ctx.margin,
      y: y + 6,
      size: 9,
      font: ctx.font,
      color: ctx.colors.ink,
    });
    model.days.forEach((_, index) => {
      ctx.page.drawRectangle({
        x: ctx.margin + nameW + index * colW,
        y,
        width: colW - 1,
        height: rowH - 2,
        borderColor: ctx.colors.line,
        borderWidth: 0.5,
      });
    });
  });
}

/** @param {any} ctx @param {any} model */
function drawTodo(ctx, model) {
  drawTitle(ctx, model.title);
  let top = ctx.height - ctx.margin - 28;
  if (model.dateLabel) {
    const text = safe(model.dateLabel);
    const w = ctx.font.widthOfTextAtSize(text, 11);
    ctx.page.drawText(text, {
      x: (ctx.width - w) / 2,
      y: top,
      size: 11,
      font: ctx.font,
      color: ctx.colors.muted,
    });
    top -= 18;
  }
  const areaH = top - ctx.margin;
  const rowH = areaH / model.rows;
  for (let i = 0; i < model.rows; i += 1) {
    const y = top - (i + 1) * rowH;
    let x = ctx.margin;
    if (model.priority) {
      ctx.page.drawRectangle({
        x,
        y: y + 4,
        width: 16,
        height: 12,
        borderColor: ctx.colors.line,
        borderWidth: 0.6,
      });
      x += 22;
    }
    ctx.page.drawRectangle({
      x,
      y: y + 4,
      width: 10,
      height: 10,
      borderColor: ctx.colors.ink,
      borderWidth: 0.8,
    });
    ctx.page.drawLine({
      start: { x: x + 16, y: y + 4 },
      end: { x: ctx.width - ctx.margin, y: y + 4 },
      thickness: 0.6,
      color: ctx.colors.line,
    });
  }
}

/** @param {any} ctx @param {any} model */
function drawDaily(ctx, model) {
  drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 28;
  const sideW = (model.showTodo ? 110 : 0) + (model.showNotes ? 110 : 0);
  const areaW = ctx.width - ctx.margin * 2 - sideW;
  const areaH = top - ctx.margin;
  const rowH = areaH / Math.max(model.slots.length, 1);
  model.slots.forEach((slot, index) => {
    const y = top - (index + 1) * rowH;
    ctx.page.drawText(slot.label, {
      x: ctx.margin,
      y: y + rowH / 2 - 3,
      size: 8,
      font: ctx.font,
      color: ctx.colors.ink,
    });
    ctx.page.drawLine({
      start: { x: ctx.margin + 62, y },
      end: { x: ctx.margin + areaW, y },
      thickness: 0.5,
      color: ctx.colors.line,
    });
  });
  let sideX = ctx.margin + areaW + 8;
  if (model.showTodo) {
    drawSideBox(ctx, sideX, ctx.margin, 104, areaH, 'To-Do');
    sideX += 110;
  }
  if (model.showNotes) drawSideBox(ctx, sideX, ctx.margin, 104, areaH, 'Notes');
}

/** @param {any} ctx @param {any} model */
function drawWork(ctx, model) {
  drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 32;
  const nameW = 80;
  const areaW = ctx.width - ctx.margin * 2 - nameW;
  const colW = areaW / 7;
  const headerH = 20;
  const rows = Math.max(model.employees.length, 1);
  const rowH = Math.min(36, (top - ctx.margin - headerH) / rows);

  ctx.page.drawRectangle({
    x: ctx.margin,
    y: top - headerH,
    width: nameW,
    height: headerH,
    color: ctx.colors.header,
    borderColor: ctx.colors.line,
    borderWidth: 0.5,
  });
  ctx.page.drawText('Employee', {
    x: ctx.margin + 4,
    y: top - 14,
    size: 8,
    font: ctx.fontBold,
    color: ctx.colors.ink,
  });

  model.days.forEach((day, index) => {
    const x = ctx.margin + nameW + index * colW;
    ctx.page.drawRectangle({
      x,
      y: top - headerH,
      width: colW,
      height: headerH,
      color: ctx.colors.header,
      borderColor: ctx.colors.line,
      borderWidth: 0.5,
    });
    ctx.page.drawText(day.label, {
      x: x + 3,
      y: top - 14,
      size: 7,
      font: ctx.fontBold,
      color: ctx.colors.ink,
    });
  });

  model.employees.forEach((name, row) => {
    const y = top - headerH - (row + 1) * rowH;
    ctx.page.drawRectangle({
      x: ctx.margin,
      y,
      width: nameW,
      height: rowH,
      borderColor: ctx.colors.line,
      borderWidth: 0.5,
    });
    ctx.page.drawText(safe(name).slice(0, 12), {
      x: ctx.margin + 4,
      y: y + rowH / 2 - 3,
      size: 9,
      font: ctx.font,
      color: ctx.colors.ink,
    });
    model.days.forEach((day, index) => {
      const x = ctx.margin + nameW + index * colW;
      ctx.page.drawRectangle({
        x,
        y,
        width: colW,
        height: rowH,
        borderColor: ctx.colors.line,
        borderWidth: 0.5,
      });
      const key = `${name}|${day.year}-${day.month}-${day.day}`;
      const value = model.shifts[key] || '';
      if (value) {
        ctx.page.drawText(safe(value).slice(0, 10), {
          x: x + 3,
          y: y + rowH / 2 - 3,
          size: 8,
          font: ctx.font,
          color: ctx.colors.ink,
        });
      }
    });
  });
}

/**
 * @param {any} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {string} label
 */
function drawSideBox(ctx, x, y, w, h, label) {
  ctx.page.drawRectangle({
    x,
    y,
    width: w,
    height: h,
    borderColor: ctx.colors.line,
    borderWidth: 0.8,
  });
  ctx.page.drawText(label, {
    x: x + 6,
    y: y + h - 16,
    size: 10,
    font: ctx.fontBold,
    color: ctx.colors.ink,
  });
}

/**
 * @param {any} font
 * @param {string} text
 * @param {number} size
 * @param {number} maxWidth
 */
function wrap(font, text, size, maxWidth) {
  const words = safe(text).split(/\s+/).filter(Boolean);
  /** @type {string[]} */
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) line = next;
    else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** @param {string} text */
function safe(text) {
  return String(text || '')
    .replace(/[\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E]/g, '?');
}

/**
 * @param {any} model
 * @param {{ year?: number, month?: number, startDate?: string, date?: string, quarter?: number }} settings
 */
export function pdfFilename(model, settings) {
  const kind = model.kind;
  if (kind === 'monthly') {
    const name = ['january','february','march','april','may','june','july','august','september','october','november','december'][(settings.month || 1) - 1];
    return `calendar-${name}-${settings.year}.pdf`;
  }
  if (kind === 'yearly') return `yearly-calendar-${settings.year}.pdf`;
  if (kind === 'weekly-calendar') return `weekly-calendar-${settings.startDate}.pdf`;
  if (kind === 'weekly-planner') return `weekly-planner-${settings.startDate}.pdf`;
  if (kind === 'class-schedule') return 'class-schedule.pdf';
  if (kind === 'checklist') return 'checklist.pdf';
  if (kind === 'grocery') return 'grocery-list.pdf';
  if (kind === 'habit-tracker') return `habit-tracker-${settings.year}-${String(settings.month).padStart(2, '0')}.pdf`;
  if (kind === 'quarterly') return `quarterly-calendar-${settings.year}-q${settings.quarter}.pdf`;
  if (kind === 'todo') return 'to-do-list.pdf';
  if (kind === 'daily-planner') return `daily-planner-${settings.date}.pdf`;
  if (kind === 'work-schedule') return `work-schedule-${settings.startDate}.pdf`;
  return 'printable.pdf';
}
