import { MONTHS, WEEKDAYS_LONG, daysInMonth, parseISODate, weekday } from './dates.js';

/**
 * @param {string} iso YYYY-MM-DD
 * @returns {string} MM/DD/YYYY or empty string
 */
export function formatUsDate(iso) {
  const date = parseISODate(iso);
  if (!date) return '';
  return `${String(date.month).padStart(2, '0')}/${String(date.day).padStart(2, '0')}/${date.year}`;
}

/**
 * @param {string} value MM/DD/YYYY or YYYY-MM-DD
 * @returns {string | null} YYYY-MM-DD
 */
export function parseUsDate(value) {
  const raw = String(value || '').trim();
  const iso = parseISODate(raw);
  if (iso) return `${iso.year}-${String(iso.month).padStart(2, '0')}-${String(iso.day).padStart(2, '0')}`;
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * @param {string} iso
 */
export function formatUsLongDate(iso) {
  const date = parseISODate(iso);
  if (!date) return '';
  return `${WEEKDAYS_LONG[weekday(date.year, date.month, date.day)]}, ${MONTHS[date.month - 1]} ${date.day}, ${date.year}`;
}

/**
 * Parse 12-hour or 24-hour clock text into minutes from midnight.
 * Accepts "9:00 AM", "09:00", "9:00am".
 * @param {string} value
 * @returns {number | null}
 */
export function parseClock(value) {
  const raw = String(value || '').trim();
  const twelve = /^(\d{1,2}):(\d{2})\s*([AaPp][Mm])$/.exec(raw);
  if (twelve) {
    let hours = Number(twelve[1]);
    const minutes = Number(twelve[2]);
    const suffix = twelve[3].toUpperCase();
    if (hours < 1 || hours > 12 || minutes > 59) return null;
    if (suffix === 'AM') hours = hours === 12 ? 0 : hours;
    else hours = hours === 12 ? 12 : hours + 12;
    return hours * 60 + minutes;
  }
  const twentyFour = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!twentyFour) return null;
  const hours = Number(twentyFour[1]);
  const minutes = Number(twentyFour[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * @param {number} minutes minutes from midnight, may exceed 24h
 * @returns {{ label: string, nextDay: boolean, clock: string }}
 */
export function formatClock12(minutes) {
  const nextDay = minutes >= 24 * 60;
  const wrapped = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const rawHours = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  const suffix = rawHours >= 12 ? 'PM' : 'AM';
  const hours = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const clock = `${hours}:${String(mins).padStart(2, '0')} ${suffix}`;
  return { label: nextDay ? `${clock} Next day` : clock, nextDay, clock };
}

/**
 * Compact range such as 8:00–10:00 AM or 10:00 AM–12:00 PM.
 * @param {number} startMin
 * @param {number} endMin
 */
export function formatClockRange(startMin, endMin) {
  const start = formatClock12(startMin);
  const end = formatClock12(endMin);
  const startSuffix = start.clock.slice(-2);
  const endSuffix = end.clock.slice(-2);
  if (startSuffix === endSuffix && !start.nextDay && !end.nextDay) {
    return `${start.clock.replace(` ${startSuffix}`, '')}–${end.clock}`;
  }
  return `${start.label}–${end.label}`;
}

/** @param {number} minutes */
export function formatHoursLabel(minutes) {
  const hours = minutes / 60;
  if (Number.isInteger(hours)) return `${hours} h`;
  const rounded = Math.round(hours * 10) / 10;
  return `${rounded} h`;
}

/**
 * @param {number} value
 * @param {number} digits
 */
export function formatNumber(value, digits = 0) {
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/**
 * @param {string} value MM/YYYY
 * @returns {{ month: number, year: number } | null}
 */
export function parseMonthYear(value) {
  const match = /^(\d{1,2})\/(\d{4})$/.exec(String(value || '').trim());
  if (!match) return null;
  const month = Number(match[1]);
  const year = Number(match[2]);
  if (month < 1 || month > 12 || year < 1900 || year > 2200) return null;
  return { month, year };
}

/** @param {number} month @param {number} year */
export function formatMonthYearUs(month, year) {
  return `${String(month).padStart(2, '0')}/${year}`;
}

/**
 * Add calendar days to an ISO date.
 * @param {string} iso
 * @param {number} delta
 */
export function addIsoDays(iso, delta) {
  const date = parseISODate(iso);
  if (!date) return '';
  const next = new Date(date.year, date.month - 1, date.day + delta);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}

/** @param {string} iso */
export function isoWeekdayName(iso) {
  const date = parseISODate(iso);
  if (!date) return '';
  return WEEKDAYS_LONG[weekday(date.year, date.month, date.day)];
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
