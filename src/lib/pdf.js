import { pageSize } from './paper.js';

/**
 * @typedef {import('./paper.js').PaperSize} PaperSize
 * @typedef {import('./paper.js').Orientation} Orientation
 */

const INK = { r: 0.11, g: 0.1, b: 0.09 };
const MUTED = { r: 0.4, g: 0.38, b: 0.35 };
const LINE = { r: 0.75, g: 0.72, b: 0.68 };
const HOLIDAY = { r: 0.61, g: 0.14, b: 0.21 };
const HOLIDAY_FILL = { r: 0.965, g: 0.894, b: 0.831 };
const WEEKEND = { r: 0.95, g: 0.93, b: 0.89 };
const HEADER_BG = { r: 0.93, g: 0.91, b: 0.87 };
const FONT_STACK = 'system-ui, -apple-system, "Noto Sans CJK TC", "PingFang TC", "Microsoft JhengHei", "WenQuanYi Micro Hei", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const RASTER_SCALE = 4;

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
    holidayFill: rgb(HOLIDAY_FILL.r, HOLIDAY_FILL.g, HOLIDAY_FILL.b),
    weekend: rgb(WEEKEND.r, WEEKEND.g, WEEKEND.b),
    header: rgb(HEADER_BG.r, HEADER_BG.g, HEADER_BG.b),
    white: rgb(1, 1, 1),
  };

  const pages = model.kind === 'weekly-calendar' ? model.pages : [model];
  for (const pageModel of pages) {
    const [width, height] = pageSize(options.paper, options.orientation);
    const page = doc.addPage([width, height]);
    const ctx = { doc, page, font, fontBold, colors, width, height, margin: 32 };
    await drawModel(ctx, model.kind === 'weekly-calendar' ? { ...model, ...pageModel, kind: 'weekly-calendar' } : model);
  }

  return doc.save();
}

/**
 * @param {any} ctx
 * @param {any} model
 */
async function drawModel(ctx, model) {
  switch (model.kind) {
    case 'monthly':
      await drawMonthly(ctx, model);
      break;
    case 'yearly':
      await drawYearly(ctx, model);
      break;
    case 'weekly-calendar':
      await drawWeeklyCalendar(ctx, model);
      break;
    case 'weekly-planner':
      await drawWeeklyPlanner(ctx, model);
      break;
    case 'class-schedule':
      await drawClassSchedule(ctx, model);
      break;
    case 'checklist':
      await drawChecklist(ctx, model);
      break;
    case 'grocery':
      await drawGrocery(ctx, model);
      break;
    case 'habit-tracker':
      await drawHabit(ctx, model);
      break;
    case 'quarterly':
      await drawQuarterly(ctx, model);
      break;
    case 'todo':
      await drawTodo(ctx, model);
      break;
    case 'daily-planner':
      await drawDaily(ctx, model);
      break;
    case 'work-schedule':
      await drawWork(ctx, model);
      break;
    default:
      break;
  }
}

/** @param {any} ctx @param {string} title */
async function drawTitle(ctx, title) {
  const size = 18;
  const text = normalizePdfText(title);
  const textWidth = measureText(ctx, text, size, true);
  await drawText(ctx, text, {
    x: (ctx.width - textWidth) / 2,
    y: ctx.height - ctx.margin - 8,
    size,
    bold: true,
    color: ctx.colors.ink,
  });
}

/** @param {any} ctx @param {any} model */
async function drawMonthly(ctx, model) {
  await drawTitle(ctx, model.title);
  let top = ctx.height - ctx.margin - 28;
  if (model.holidaysOn) {
    await drawText(ctx, 'Red labels mark U.S. federal holidays.', {
      x: ctx.margin,
      y: top,
      size: 8,
      color: ctx.colors.holiday,
    });
    top -= 14;
  }
  await drawMonthGrid(ctx, model, ctx.margin, ctx.margin, ctx.width - ctx.margin * 2, top - ctx.margin, false);
}

/**
 * @param {any} ctx
 * @param {any} model
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {boolean} compact
 * @param {{ holidayMarks?: boolean }} [options]
 */
async function drawMonthGrid(ctx, model, x, y, w, h, compact, options = {}) {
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
    const lw = measureText(ctx, label, labelSize, true);
    await drawText(ctx, label, {
      x: x + c * colW + (colW - lw) / 2,
      y: y + gridH + (compact ? 3 : 5),
      size: labelSize,
      bold: true,
      color: ctx.colors.ink,
    });
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const cell = model.weeks[r][c];
      const cx = x + c * colW;
      const cy = y + gridH - (r + 1) * rowH;
      const weekend = cell.weekend && model.weekendShade;
      const holidayMark = Boolean(options.holidayMarks && cell.holiday);
      ctx.page.drawRectangle({
        x: cx,
        y: cy,
        width: colW,
        height: rowH,
        color: holidayMark ? ctx.colors.holidayFill : weekend ? ctx.colors.weekend : ctx.colors.white,
        borderColor: ctx.colors.line,
        borderWidth: 0.6,
      });
      if (cell.day == null) continue;
      await drawText(ctx, String(cell.day), {
        x: cx + 3,
        y: cy + rowH - daySize - 3,
        size: daySize,
        bold: true,
        color: holidayMark ? ctx.colors.holiday : ctx.colors.ink,
      });
      if (!compact && cell.holiday) {
        const lines = wrap(ctx, cell.holiday, 7, colW - 6).slice(0, 2);
        for (let i = 0; i < lines.length; i += 1) {
          await drawText(ctx, lines[i], {
            x: cx + 3,
            y: cy + rowH - daySize - 14 - i * 8,
            size: 7,
            color: ctx.colors.holiday,
          });
        }
      }
      if (!compact && cell.note) {
        const lines = cell.note.split('\n').flatMap((part) => wrap(ctx, part, 7, colW - 6)).slice(0, 3);
        for (let i = 0; i < lines.length; i += 1) {
          await drawText(ctx, lines[i], {
            x: cx + 3,
            y: cy + 6 + (lines.length - 1 - i) * 8,
            size: 7,
            color: ctx.colors.ink,
            maxWidth: colW - 6,
          });
        }
      }
    }
  }
}

/** @param {any} ctx @param {any} model */
async function drawYearly(ctx, model) {
  await drawTitle(ctx, model.title);
  const landscape = ctx.width > ctx.height;
  const cols = landscape ? 4 : 3;
  const rows = landscape ? 3 : 4;
  const gap = 8;
  const top = ctx.height - ctx.margin - 28;
  const areaW = ctx.width - ctx.margin * 2;
  const legend = yearlyLegendLayout(ctx, model, 3);
  const legendGap = legend.height ? 8 : 0;
  const areaH = top - ctx.margin - legend.height - legendGap;
  const cellW = (areaW - gap * (cols - 1)) / cols;
  const cellH = (areaH - gap * (rows - 1)) / rows;
  for (let index = 0; index < model.months.length; index += 1) {
    const month = model.months[index];
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = ctx.margin + col * (cellW + gap);
    const y = top - (row + 1) * cellH - row * gap;
    await drawText(ctx, `${month.title}`, {
      x,
      y: y + cellH - 10,
      size: 8,
      bold: true,
      color: ctx.colors.ink,
    });
    await drawMonthGrid(ctx, month, x, y, cellW, cellH - 12, true, {
      holidayMarks: Boolean(model.holidaysOn),
    });
  }
  if (legend.height) {
    await drawYearlyHolidayLegend(ctx, legend, ctx.margin);
  }
}

/**
 * @param {any} ctx
 * @param {any} model
 * @param {number} preferredCols
 */
function yearlyLegendLayout(ctx, model, preferredCols) {
  const entries = model.holidaysOn ? (model.holidayLegend?.entries || []) : [];
  if (!entries.length) {
    return {
      height: 0,
      cols: preferredCols,
      size: 6.5,
      lineH: 8,
      titleH: 12,
      colW: 0,
      gap: 8,
      rows: [],
      wrapped: [],
      title: '',
      bottom: ctx.margin,
    };
  }
  const gap = 8;
  const areaW = ctx.width - ctx.margin * 2;
  const size = 6.5;
  const lineH = 8;
  const titleH = 12;
  let cols = preferredCols;
  const longest = entries.reduce((max, entry) => Math.max(max, measureText(ctx, entry.label, size, false)), 0);
  while (cols > 1 && longest > (areaW - gap * (cols - 1)) / cols - 2) cols -= 1;
  const colW = (areaW - gap * (cols - 1)) / cols;
  const wrapped = entries.map((entry) => wrap(ctx, entry.label, size, colW - 2));
  const rowCount = Math.ceil(entries.length / cols);
  /** @type {number[]} */
  const rowLines = [];
  for (let row = 0; row < rowCount; row += 1) {
    let maxLines = 1;
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      if (index < wrapped.length) maxLines = Math.max(maxLines, wrapped[index].length || 1);
    }
    rowLines.push(maxLines);
  }
  const bodyH = rowLines.reduce((sum, lines) => sum + lines * lineH + 1, 0);
  return {
    height: titleH + bodyH + 6,
    cols,
    size,
    lineH,
    titleH,
    colW,
    gap,
    rows: rowLines,
    wrapped,
    title: model.holidayLegend?.title || 'US Holidays',
    bottom: ctx.margin,
  };
}

/**
 * @param {any} ctx
 * @param {ReturnType<typeof yearlyLegendLayout>} legend
 * @param {number} x
 */
async function drawYearlyHolidayLegend(ctx, legend, x) {
  let y = ctx.margin + legend.height - legend.titleH + 2;
  await drawText(ctx, legend.title, {
    x,
    y,
    size: 8,
    bold: true,
    color: ctx.colors.holiday,
    maxWidth: ctx.width - ctx.margin * 2,
  });
  y -= 4;
  for (let row = 0; row < legend.rows.length; row += 1) {
    const lines = legend.rows[row];
    y -= lines * legend.lineH;
    for (let col = 0; col < legend.cols; col += 1) {
      const index = row * legend.cols + col;
      const wrapped = legend.wrapped[index];
      if (!wrapped) continue;
      const colX = x + col * (legend.colW + legend.gap);
      for (let line = 0; line < wrapped.length; line += 1) {
        await drawText(ctx, wrapped[line], {
          x: colX,
          y: y + (lines - 1 - line) * legend.lineH,
          size: legend.size,
          color: ctx.colors.ink,
          maxWidth: legend.colW - 2,
        });
      }
    }
    y -= 1;
  }
}

/** @param {any} ctx @param {any} model */
async function drawQuarterly(ctx, model) {
  await drawTitle(ctx, model.title);
  const gap = 10;
  const top = ctx.height - ctx.margin - 28;
  const areaW = ctx.width - ctx.margin * 2;
  const areaH = top - ctx.margin;
  const landscape = ctx.width > ctx.height;
  if (landscape) {
    const cellW = (areaW - gap * 2) / 3;
    for (let index = 0; index < model.months.length; index += 1) {
      const month = model.months[index];
      const x = ctx.margin + index * (cellW + gap);
      await drawText(ctx, month.title, {
        x,
        y: top - 12,
        size: 10,
        bold: true,
        color: ctx.colors.ink,
      });
      await drawMonthGrid(ctx, month, x, ctx.margin, cellW, areaH - 16, true);
    }
  } else {
    const cellH = (areaH - gap * 2) / 3;
    for (let index = 0; index < model.months.length; index += 1) {
      const month = model.months[index];
      const y = top - (index + 1) * cellH - index * gap;
      await drawText(ctx, month.title, {
        x: ctx.margin,
        y: y + cellH - 12,
        size: 10,
        bold: true,
        color: ctx.colors.ink,
      });
      await drawMonthGrid(ctx, month, ctx.margin, y, areaW, cellH - 16, true);
    }
  }
}

/** @param {any} ctx @param {any} model */
async function drawWeeklyCalendar(ctx, model) {
  await drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 28;
  const areaH = top - ctx.margin;
  const rowH = areaH / 7;
  for (let index = 0; index < model.days.length; index += 1) {
    const day = model.days[index];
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
    await drawText(ctx, `${day.weekday} ${day.day}`, {
      x: ctx.margin + 8,
      y: y + rowH - 20,
      size: 11,
      bold: true,
      color: ctx.colors.ink,
    });
    if (model.showTimes) {
      await drawText(ctx, 'Times', {
        x: ctx.width - ctx.margin - 48,
        y: y + rowH - 20,
        size: 8,
        color: ctx.colors.muted,
      });
    }
  }
}

/** @param {any} ctx @param {any} model */
async function drawWeeklyPlanner(ctx, model) {
  await drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 28;
  const sideW = model.side.length ? 120 : 0;
  const areaW = ctx.width - ctx.margin * 2 - sideW - (sideW ? 8 : 0);
  const colW = areaW / 7;
  const areaH = top - ctx.margin;
  for (let index = 0; index < model.days.length; index += 1) {
    const day = model.days[index];
    const x = ctx.margin + index * colW;
    ctx.page.drawRectangle({
      x,
      y: ctx.margin,
      width: colW - 3,
      height: areaH,
      borderColor: ctx.colors.line,
      borderWidth: 0.8,
    });
    await drawText(ctx, day.label, {
      x: x + 4,
      y: top - 16,
      size: 9,
      bold: true,
      color: ctx.colors.ink,
    });
  }
  for (let index = 0; index < model.side.length; index += 1) {
    const label = model.side[index];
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
    await drawText(ctx, label, {
      x: x + 6,
      y: y + h - 18,
      size: 10,
      bold: true,
      color: ctx.colors.ink,
    });
  }
}

/** @param {any} ctx @param {any} model */
async function drawClassSchedule(ctx, model) {
  await drawTitle(ctx, model.title);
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
  await drawText(ctx, 'Time', {
    x: ctx.margin + 6,
    y: top - 13,
    size: 9,
    bold: true,
    color: ctx.colors.ink,
  });

  for (let index = 0; index < model.days.length; index += 1) {
    const day = model.days[index];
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
    await drawText(ctx, day, {
      x: x + 6,
      y: top - 13,
      size: 9,
      bold: true,
      color: ctx.colors.ink,
    });
  }

  for (let index = 0; index < model.slots.length; index += 1) {
    const slot = model.slots[index];
    const y = top - headerH - (index + 1) * rowH;
    await drawText(ctx, formatTimeLabel(slot), {
      x: ctx.margin + 4,
      y: y + Math.max(2, rowH / 2 - 3),
      size: 7,
      color: ctx.colors.ink,
    });
    for (let dayIndex = 0; dayIndex < model.days.length; dayIndex += 1) {
      ctx.page.drawRectangle({
        x: ctx.margin + timeW + dayIndex * colW,
        y,
        width: colW,
        height: rowH,
        borderColor: ctx.colors.line,
        borderWidth: 0.4,
      });
    }
  }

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
    const startIndex = Math.round((item.startMin - model.start) / 30);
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
    await drawText(ctx, item.name, {
      x: x + 3,
      y: y + span * rowH - 14,
      size: 8,
      bold: true,
      color: ctx.colors.ink,
      maxWidth: colW - 10,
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
async function drawChecklist(ctx, model) {
  await drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 36;
  const cols = model.groups.length;
  const colW = (ctx.width - ctx.margin * 2) / cols;
  for (let col = 0; col < model.groups.length; col += 1) {
    const items = model.groups[col];
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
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
      await drawText(ctx, item, {
        x: x + 16,
        y,
        size: 11,
        color: ctx.colors.ink,
        maxWidth: colW - 22,
      });
    }
  }
}

/** @param {any} ctx @param {any} model */
async function drawGrocery(ctx, model) {
  await drawTitle(ctx, model.title);
  let y = ctx.height - ctx.margin - 36;
  for (const group of model.groups) {
    if (group.category) {
      await drawText(ctx, group.category, {
        x: ctx.margin,
        y,
        size: 12,
        bold: true,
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
      await drawText(ctx, item, {
        x: ctx.margin + 16,
        y,
        size: 11,
        color: ctx.colors.ink,
        maxWidth: ctx.width - ctx.margin * 2 - 16,
      });
      y -= 20;
    }
    y -= 8;
  }
}

/** @param {any} ctx @param {any} model */
async function drawHabit(ctx, model) {
  await drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 32;
  const nameW = 110;
  const areaW = ctx.width - ctx.margin * 2 - nameW;
  const colW = areaW / Math.max(model.days.length, 1);
  const rowH = 22;
  await drawText(ctx, 'Habit', {
    x: ctx.margin,
    y: top,
    size: 8,
    bold: true,
    color: ctx.colors.ink,
  });
  for (let index = 0; index < model.days.length; index += 1) {
    const day = model.days[index];
    const x = ctx.margin + nameW + index * colW;
    await drawText(ctx, String(day), {
      x: x + 1,
      y: top,
      size: 7,
      color: ctx.colors.muted,
    });
  }
  for (let row = 0; row < model.habits.length; row += 1) {
    const habit = model.habits[row];
    const y = top - 16 - (row + 1) * rowH;
    await drawText(ctx, habit, {
      x: ctx.margin,
      y: y + 6,
      size: 9,
      color: ctx.colors.ink,
      maxWidth: nameW - 6,
    });
    for (let index = 0; index < model.days.length; index += 1) {
      ctx.page.drawRectangle({
        x: ctx.margin + nameW + index * colW,
        y,
        width: colW - 1,
        height: rowH - 2,
        borderColor: ctx.colors.line,
        borderWidth: 0.5,
      });
    }
  }
}

/** @param {any} ctx @param {any} model */
async function drawTodo(ctx, model) {
  await drawTitle(ctx, model.title);
  let top = ctx.height - ctx.margin - 28;
  if (model.dateLabel) {
    const text = normalizePdfText(model.dateLabel);
    const w = measureText(ctx, text, 11, false);
    await drawText(ctx, text, {
      x: (ctx.width - w) / 2,
      y: top,
      size: 11,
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
async function drawDaily(ctx, model) {
  await drawTitle(ctx, model.title);
  const top = ctx.height - ctx.margin - 28;
  const sideW = (model.showTodo ? 110 : 0) + (model.showNotes ? 110 : 0);
  const areaW = ctx.width - ctx.margin * 2 - sideW;
  const areaH = top - ctx.margin;
  const rowH = areaH / Math.max(model.slots.length, 1);
  for (let index = 0; index < model.slots.length; index += 1) {
    const slot = model.slots[index];
    const y = top - (index + 1) * rowH;
    await drawText(ctx, slot.label, {
      x: ctx.margin,
      y: y + rowH / 2 - 3,
      size: 8,
      color: ctx.colors.ink,
    });
    ctx.page.drawLine({
      start: { x: ctx.margin + 62, y },
      end: { x: ctx.margin + areaW, y },
      thickness: 0.5,
      color: ctx.colors.line,
    });
  }
  let sideX = ctx.margin + areaW + 8;
  if (model.showTodo) {
    await drawSideBox(ctx, sideX, ctx.margin, 104, areaH, 'To-Do');
    sideX += 110;
  }
  if (model.showNotes) await drawSideBox(ctx, sideX, ctx.margin, 104, areaH, 'Notes');
}

/** @param {any} ctx @param {any} model */
async function drawWork(ctx, model) {
  await drawTitle(ctx, model.title);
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
  await drawText(ctx, 'Employee', {
    x: ctx.margin + 4,
    y: top - 14,
    size: 8,
    bold: true,
    color: ctx.colors.ink,
  });

  for (let index = 0; index < model.days.length; index += 1) {
    const day = model.days[index];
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
    await drawText(ctx, day.label, {
      x: x + 3,
      y: top - 14,
      size: 7,
      bold: true,
      color: ctx.colors.ink,
    });
  }

  for (let row = 0; row < model.employees.length; row += 1) {
    const name = model.employees[row];
    const y = top - headerH - (row + 1) * rowH;
    ctx.page.drawRectangle({
      x: ctx.margin,
      y,
      width: nameW,
      height: rowH,
      borderColor: ctx.colors.line,
      borderWidth: 0.5,
    });
    await drawText(ctx, name, {
      x: ctx.margin + 4,
      y: y + rowH / 2 - 3,
      size: 9,
      color: ctx.colors.ink,
      maxWidth: nameW - 8,
    });
    for (let index = 0; index < model.days.length; index += 1) {
      const day = model.days[index];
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
        await drawText(ctx, value, {
          x: x + 3,
          y: y + rowH / 2 - 3,
          size: 8,
          color: ctx.colors.ink,
          maxWidth: colW - 6,
        });
      }
    }
  }
}

/**
 * @param {any} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {string} label
 */
async function drawSideBox(ctx, x, y, w, h, label) {
  ctx.page.drawRectangle({
    x,
    y,
    width: w,
    height: h,
    borderColor: ctx.colors.line,
    borderWidth: 0.8,
  });
  await drawText(ctx, label, {
    x: x + 6,
    y: y + h - 16,
    size: 10,
    bold: true,
    color: ctx.colors.ink,
  });
}

/**
 * @param {any} ctx
 * @param {string} text
 * @param {{ x: number, y: number, size: number, bold?: boolean, color: any, maxWidth?: number }} options
 */
async function drawText(ctx, text, options) {
  const value = clipText(ctx, normalizePdfText(text), options.size, Boolean(options.bold), options.maxWidth);
  if (!value) return;
  const font = options.bold ? ctx.fontBold : ctx.font;
  if (fontCanEncode(font, value)) {
    ctx.page.drawText(value, {
      x: options.x,
      y: options.y,
      size: options.size,
      font,
      color: options.color,
    });
    return;
  }
  if (!canRasterize()) return;
  const raster = rasterizeText(value, options);
  const image = await ctx.doc.embedPng(raster.bytes);
  ctx.page.drawImage(image, {
    x: options.x,
    y: options.y - raster.descent,
    width: raster.width,
    height: raster.height,
  });
}

/**
 * @param {any} ctx
 * @param {string} text
 * @param {number} size
 * @param {boolean} bold
 */
function measureText(ctx, text, size, bold) {
  const value = normalizePdfText(text);
  const font = bold ? ctx.fontBold : ctx.font;
  if (fontCanEncode(font, value)) return font.widthOfTextAtSize(value, size);
  if (!canRasterize()) return value.length * size * 0.6;
  const canvas = document.createElement('canvas');
  const paint = canvas.getContext('2d');
  if (!paint) return value.length * size * 0.6;
  paint.font = `${bold ? '700' : '400'} ${size}px ${FONT_STACK}`;
  return paint.measureText(value).width;
}

/**
 * @param {any} ctx
 * @param {string} text
 * @param {number} size
 * @param {number} maxWidth
 */
function wrap(ctx, text, size, maxWidth) {
  const value = normalizePdfText(text);
  if (!value) return [];
  if (/\s/.test(value) && fontCanEncode(ctx.font, value)) {
    const words = value.split(/\s+/).filter(Boolean);
    /** @type {string[]} */
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (measureText(ctx, next, size, false) <= maxWidth) line = next;
      else {
        if (line) lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  /** @type {string[]} */
  const lines = [];
  let line = '';
  for (const char of value) {
    const next = `${line}${char}`;
    if (!line || measureText(ctx, next, size, false) <= maxWidth) line = next;
    else {
      lines.push(line);
      line = char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * @param {any} ctx
 * @param {string} text
 * @param {number} size
 * @param {boolean} bold
 * @param {number} [maxWidth]
 */
function clipText(ctx, text, size, bold, maxWidth) {
  if (!maxWidth || measureText(ctx, text, size, bold) <= maxWidth) return text;
  let clipped = '';
  for (const char of text) {
    const next = `${clipped}${char}`;
    if (measureText(ctx, next, size, bold) > maxWidth) break;
    clipped = next;
  }
  return clipped;
}

/** @param {any} font @param {string} text */
function fontCanEncode(font, text) {
  if (!text) return true;
  try {
    font.widthOfTextAtSize(text, 10);
    return true;
  } catch {
    return false;
  }
}

function canRasterize() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

/**
 * @param {string} text
 * @param {{ size: number, bold?: boolean, color: any }} options
 */
function rasterizeText(text, options) {
  const canvas = document.createElement('canvas');
  const paint = canvas.getContext('2d');
  if (!paint) {
    return { bytes: new Uint8Array(), width: 0, height: 0, descent: 0 };
  }
  const weight = options.bold ? '700' : '400';
  paint.font = `${weight} ${options.size * RASTER_SCALE}px ${FONT_STACK}`;
  const metrics = paint.measureText(text);
  const ascent = Math.ceil((metrics.actualBoundingBoxAscent || options.size * RASTER_SCALE * 0.8) + 2);
  const descent = Math.ceil((metrics.actualBoundingBoxDescent || options.size * RASTER_SCALE * 0.25) + 2);
  const widthPx = Math.ceil(metrics.width + 4);
  const heightPx = ascent + descent;
  canvas.width = Math.max(1, widthPx);
  canvas.height = Math.max(1, heightPx);
  paint.font = `${weight} ${options.size * RASTER_SCALE}px ${FONT_STACK}`;
  paint.textBaseline = 'alphabetic';
  paint.fillStyle = rgbToCss(options.color);
  paint.fillText(text, 2, ascent);
  return {
    bytes: canvasToPngBytes(canvas),
    width: canvas.width / RASTER_SCALE,
    height: canvas.height / RASTER_SCALE,
    descent: descent / RASTER_SCALE,
  };
}

/** @param {HTMLCanvasElement} canvas */
function canvasToPngBytes(canvas) {
  const dataUrl = canvas.toDataURL('image/png');
  const binary = atob(dataUrl.split(',')[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** @param {any} color */
function rgbToCss(color) {
  const r = Math.round((color?.red ?? INK.r) * 255);
  const g = Math.round((color?.green ?? INK.g) * 255);
  const b = Math.round((color?.blue ?? INK.b) * 255);
  return `rgb(${r}, ${g}, ${b})`;
}

/** @param {string} text */
function normalizePdfText(text) {
  return String(text || '')
    .replace(/[\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...');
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
