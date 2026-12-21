import { YEAR_MAX, YEAR_MIN, MONTHS } from './lib/dates.js';
import {
  checklistModel,
  classScheduleModel,
  dailyPlannerModel,
  groceryModel,
  habitTrackerModel,
  monthlyModel,
  quarterlyModel,
  todoModel,
  weeklyCalendarModel,
  weeklyPlannerModel,
  workScheduleModel,
  yearlyModel,
} from './lib/models.js';
import { buildPdf, pdfFilename } from './lib/pdf.js';
import { track } from './analytics.js';
import { renderSheet } from './render.js';
import { applyParams, clearState, loadState, saveState, settingsToParams } from './storage.js';
import { sendPdf } from './share.js';
import { fitPreview } from './preview.js';

const DEFAULTS = {
  monthly: {
    year: 2027, month: 1, weekStart: 'sunday', holidays: false, paper: 'letter', orientation: 'portrait',
    style: 'classic', weekendShade: true, notes: {},
  },
  yearly: {
    year: 2027, startMonth: 1, weekStart: 'sunday', holidays: false, paper: 'letter', orientation: 'landscape', style: 'classic',
  },
  'weekly-calendar': {
    startDate: '2027-01-06', weekStart: 'sunday', showTimes: false, weeks: 1, paper: 'letter', orientation: 'portrait', style: 'classic',
  },
  'weekly-planner': {
    startDate: '2027-01-04', weekStart: 'monday', showTodo: true, showGoals: true, showNotes: true, paper: 'letter', orientation: 'landscape', style: 'classic',
  },
  'class-schedule': {
    daysMode: 'weekdays', startTime: '08:00', endTime: '18:00', paper: 'letter', orientation: 'landscape', style: 'classic',
    classes: [
      { name: 'Math', day: 'Mon', start: '09:00', end: '10:30', room: '' },
      { name: 'History', day: 'Wed', start: '13:00', end: '14:00', room: '' },
    ],
  },
  checklist: {
    title: 'Camping', columns: 2, paper: 'letter', orientation: 'portrait', style: 'classic',
    itemsText: 'Tent\nSleeping bag\nFlashlight\nWater bottles\nTrail map\nFirst aid kit',
  },
  grocery: {
    grouped: true, paper: 'letter', orientation: 'portrait', style: 'classic',
    itemsText: 'Produce: Apples\nDairy: Milk\nBread',
  },
  habit: {
    year: 2027, month: 2, habitsText: 'Read\nWalk', paper: 'letter', orientation: 'landscape', style: 'classic',
  },
  quarterly: {
    year: 2027, quarter: 2, weekStart: 'sunday', holidays: false, paper: 'letter', orientation: 'landscape', style: 'classic',
  },
  todo: {
    title: 'To Do', date: '2027-01-04', rows: 20, priority: true, paper: 'letter', orientation: 'portrait', style: 'classic',
  },
  'daily-planner': {
    date: '2027-01-04', startTime: '06:00', endTime: '22:00', interval: 60, showTodo: true, showNotes: true, paper: 'letter', orientation: 'portrait', style: 'classic',
  },
  'work-schedule': {
    employeesText: 'Amy\nBen\nCara', startDate: '2027-01-04', weekStart: 'monday', shifts: {}, paper: 'letter', orientation: 'landscape', style: 'classic',
  },
};

const URL_KEYS = {
  monthly: ['year', 'month', 'weekStart', 'holidays', 'paper', 'orientation', 'style'],
  yearly: ['year', 'startMonth', 'weekStart', 'holidays', 'paper', 'orientation'],
  'weekly-calendar': ['startDate', 'weekStart', 'showTimes', 'weeks', 'paper', 'orientation'],
  'weekly-planner': ['startDate', 'weekStart', 'showTodo', 'showGoals', 'showNotes', 'paper', 'orientation'],
  'class-schedule': ['daysMode', 'startTime', 'endTime', 'paper', 'orientation'],
  checklist: ['columns', 'paper', 'orientation'],
  grocery: ['grouped', 'paper', 'orientation'],
  habit: ['year', 'month', 'paper', 'orientation'],
  quarterly: ['year', 'quarter', 'weekStart', 'holidays', 'paper', 'orientation'],
  todo: ['date', 'rows', 'priority', 'paper', 'orientation'],
  'daily-planner': ['date', 'startTime', 'endTime', 'interval', 'showTodo', 'showNotes', 'paper', 'orientation'],
  'work-schedule': ['startDate', 'weekStart', 'paper', 'orientation'],
};

export function initTool() {
  const tool = document.body.dataset.tool;
  if (!tool || !DEFAULTS[tool]) return;
  const defaults = structuredClone(DEFAULTS[tool]);
  let state = applyParams(loadState(tool, defaults), URL_KEYS[tool] || []);
  const sheet = document.querySelector('.sheet');
  const frame = document.querySelector('.preview-frame');
  const settingsRoot = document.querySelector('.settings');
  if (!(sheet instanceof HTMLElement) || !(frame instanceof HTMLElement) || !(settingsRoot instanceof HTMLElement)) return;

  const persist = () => saveState(tool, state);
  const currentModel = () => makeModel(tool, state);
  const refresh = () => {
    const model = currentModel();
    if (!model) return;
    renderSheet(sheet, model, state);
    bindSheetEditors(tool, state, refresh, persist);
    fitPreview(frame, sheet);
    persist();
    updatePrintPageStyle(state);
  };
  const applyLive = (next) => {
    state = next;
    refresh();
  };
  const applyStructural = (next) => {
    state = next;
    syncSettings();
    refresh();
  };
  const syncSettings = () => {
    buildSettings(tool, settingsRoot, () => state, applyLive, applyStructural);
  };

  syncSettings();

  document.getElementById('print-btn')?.addEventListener('click', () => {
    track('print_page');
    window.print();
  });

  document.getElementById('pdf-btn')?.addEventListener('click', async () => {
    await downloadPdf(tool, state, currentModel());
  });

  document.getElementById('send-btn')?.addEventListener('click', async () => {
    const blob = await makePdfBlob(currentModel(), state);
    const name = pdfFilename(currentModel(), state);
    const sent = await sendPdf(name, blob);
    if (!sent) await downloadPdf(tool, state, currentModel());
    track('share_tool', { share_target: 'send_pdf' });
  });

  document.getElementById('copy-link-btn')?.addEventListener('click', async () => {
    const params = settingsToParams(state, URL_KEYS[tool] || []);
    const url = `${location.origin}${location.pathname}${params.toString() ? `?${params}` : ''}`;
    await navigator.clipboard.writeText(url);
    track('copy_result_link');
  });

  document.getElementById('reset-btn')?.addEventListener('click', () => {
    clearState(tool);
    state = structuredClone(DEFAULTS[tool]);
    history.replaceState({}, '', location.pathname);
    syncSettings();
    refresh();
    track('reset_defaults');
  });

  document.getElementById('clear-btn')?.addEventListener('click', () => {
    state = clearPersonal(tool, state);
    syncSettings();
    refresh();
    track('clear_inputs');
  });

  document.getElementById('example-btn')?.addEventListener('click', () => {
    state = { ...state, ...structuredClone(DEFAULTS[tool]) };
    syncSettings();
    refresh();
    track('load_example');
  });

  refresh();
}

/** @param {string} tool @param {any} state */
function makeModel(tool, state) {
  if (tool === 'monthly') return monthlyModel(state);
  if (tool === 'yearly') return yearlyModel(state);
  if (tool === 'weekly-calendar') return weeklyCalendarModel(state);
  if (tool === 'weekly-planner') return weeklyPlannerModel(state);
  if (tool === 'class-schedule') return classScheduleModel(state);
  if (tool === 'checklist') return checklistModel(state);
  if (tool === 'grocery') return groceryModel(state);
  if (tool === 'habit') return habitTrackerModel(state);
  if (tool === 'quarterly') return quarterlyModel(state);
  if (tool === 'todo') return todoModel(state);
  if (tool === 'daily-planner') return dailyPlannerModel(state);
  if (tool === 'work-schedule') return workScheduleModel(state);
  return null;
}

/** @param {string} tool @param {any} state */
function clearPersonal(tool, state) {
  const next = { ...state };
  if (tool === 'monthly') next.notes = {};
  if (tool === 'checklist') next.itemsText = '';
  if (tool === 'grocery') next.itemsText = '';
  if (tool === 'habit') next.habitsText = '';
  if (tool === 'class-schedule') next.classes = [];
  if (tool === 'work-schedule') {
    next.employeesText = '';
    next.shifts = {};
  }
  if (tool === 'todo') next.title = '';
  return next;
}

/**
 * @param {{ paper?: string, orientation?: string }} state
 */
function updatePrintPageStyle(state) {
  let style = document.getElementById('print-page-style');
  if (!(style instanceof HTMLStyleElement)) {
    style = document.createElement('style');
    style.id = 'print-page-style';
    document.head.appendChild(style);
  }
  const paper = state.paper === 'a4' ? 'A4' : 'letter';
  const orientation = state.orientation === 'landscape' ? 'landscape' : 'portrait';
  style.textContent = `@page { size: ${paper} ${orientation}; margin: 0.35in; }`;
}

/**
 * @param {string} tool
 * @param {HTMLElement} root
 * @param {() => any} getState
 * @param {(state: any) => void} applyLive
 * @param {(state: any) => void} applyStructural
 */
function buildSettings(tool, root, getState, applyLive, applyStructural) {
  root.replaceChildren();
  const heading = document.createElement('h2');
  heading.textContent = 'Settings';
  root.appendChild(heading);

  const state = getState();
  const updateLive = (patch, eventName, extra) => {
    applyLive({ ...getState(), ...patch });
    if (eventName) track(eventName, extra || {});
    else track('input_change', extra || {});
  };
  const update = (patch, eventName, extra) => {
    applyStructural({ ...getState(), ...patch });
    if (eventName) track(eventName, extra || {});
    else track('change_setting', extra || {});
  };

  if (tool === 'weekly-calendar' || tool === 'weekly-planner' || tool === 'work-schedule' || tool === 'daily-planner' || tool === 'todo') {
    addDateField(root, tool === 'daily-planner' || tool === 'todo' ? 'date' : 'startDate', state, updateLive);
  }
  if (tool === 'class-schedule') addClassSettings(root, state, update, updateLive);
  if (tool === 'checklist') {
    addText(root, 'Title', 'title', state, updateLive);
    addArea(root, 'One item per line (up to 100)', 'itemsText', state, updateLive);
  }
  if (tool === 'grocery') {
    addArea(root, 'One item per line (up to 150). Use Category: Item to group.', 'itemsText', state, updateLive);
  }
  if (tool === 'habit') addArea(root, 'One habit per line (up to 20)', 'habitsText', state, updateLive);
  if (tool === 'todo') addText(root, 'Title', 'title', state, updateLive);
  if (tool === 'daily-planner') {
    addTime(root, 'Start time', 'startTime', state, updateLive);
    addTime(root, 'End time', 'endTime', state, updateLive);
  }
  if (tool === 'work-schedule') addArea(root, 'One employee per line (up to 40)', 'employeesText', state, updateLive);

  addPaperControls(root, state, update);
  if (tool === 'monthly' || tool === 'yearly' || tool === 'quarterly' || tool === 'habit') {
    addYearMonth(root, state, update, tool);
  }
  if (tool === 'yearly') addStartMonth(root, state, update);
  if (tool === 'quarterly') addQuarter(root, state, update);
  if (['monthly', 'yearly', 'weekly-calendar', 'weekly-planner', 'quarterly', 'work-schedule'].includes(tool)) {
    addWeekStart(root, state, update);
  }
  if (['monthly', 'yearly', 'quarterly'].includes(tool)) addHolidayToggle(root, state, update);
  if (tool === 'monthly') {
    addStyle(root, state, update);
    addToggle(root, 'Weekend shading', 'weekendShade', state, update);
  }
  if (tool === 'weekly-calendar') {
    addToggle(root, 'Time column', 'showTimes', state, update);
    addNumber(root, 'Weeks (1-4)', 'weeks', state, updateLive, 1, 4);
  }
  if (tool === 'weekly-planner') {
    addToggle(root, 'To-Do column', 'showTodo', state, update);
    addToggle(root, 'Goals column', 'showGoals', state, update);
    addToggle(root, 'Notes column', 'showNotes', state, update);
  }
  if (tool === 'checklist') addChips(root, 'Columns', 'columns', [1, 2], state, update);
  if (tool === 'grocery') addToggle(root, 'Group by category', 'grouped', state, update);
  if (tool === 'todo') {
    addNumber(root, 'Lines (up to 40)', 'rows', state, updateLive, 1, 40);
    addToggle(root, 'Priority column', 'priority', state, update);
  }
  if (tool === 'daily-planner') {
    addChips(root, 'Interval', 'interval', [30, 60], state, update);
    addToggle(root, 'To-Do box', 'showTodo', state, update);
    addToggle(root, 'Notes box', 'showNotes', state, update);
  }

  const note = document.createElement('p');
  note.className = 'hint';
  note.textContent = 'Settings save on this device, so the next visit can restore them.';
  root.appendChild(note);
}

function addPaperControls(root, state, update) {
  addChips(root, 'Paper', 'paper', ['letter', 'a4'], state, update, { letter: 'Letter', a4: 'A4' });
  addChips(root, 'Orientation', 'orientation', ['portrait', 'landscape'], state, update, { portrait: 'Portrait', landscape: 'Landscape' });
}

function addYearMonth(root, state, update, tool) {
  addChips(root, 'Year', 'year', [2025, 2026, 2027, 2028, 2029, 2030], state, update);
  if (tool === 'monthly' || tool === 'habit') {
    addChips(root, 'Month', 'month', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], state, update, Object.fromEntries(MONTHS.map((name, i) => [i + 1, name])));
  }
}

function addStartMonth(root, state, update) {
  addChips(root, 'Starting month', 'startMonth', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], state, update, Object.fromEntries(MONTHS.map((name, i) => [i + 1, name])));
}

function addQuarter(root, state, update) {
  addChips(root, 'Quarter', 'quarter', [1, 2, 3, 4], state, update, { 1: 'Q1', 2: 'Q2', 3: 'Q3', 4: 'Q4' });
}

function addWeekStart(root, state, update) {
  addChips(root, 'Week starts', 'weekStart', ['sunday', 'monday'], state, update, { sunday: 'Sunday', monday: 'Monday' }, 'change_week_start');
}

function addHolidayToggle(root, state, update) {
  addToggle(root, 'U.S. federal holidays', 'holidays', state, update, 'toggle_holidays');
}

function addStyle(root, state, update) {
  addChips(root, 'Layout', 'style', ['classic', 'bold', 'compact'], state, update, { classic: 'Classic', bold: 'Bold', compact: 'Compact' });
}

function addChips(root, label, key, values, state, update, labels = {}, eventName) {
  const field = fieldWrap(label);
  const chips = document.createElement('div');
  chips.className = 'chips';
  values.forEach((value) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.setting = key;
    btn.dataset.value = String(value);
    btn.textContent = labels[value] || String(value);
    btn.setAttribute('aria-pressed', String(state[key]) === String(value) ? 'true' : 'false');
    btn.addEventListener('click', () => {
      const parsed = typeof state[key] === 'number' ? Number(value) : value;
      update({ [key]: parsed }, eventName, { setting_name: key, setting_value: String(value) });
    });
    chips.appendChild(btn);
  });
  field.appendChild(chips);
  root.appendChild(field);
}

function addToggle(root, label, key, state, update, eventName) {
  const field = fieldWrap(label);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'chip';
  btn.dataset.setting = key;
  btn.setAttribute('aria-pressed', state[key] ? 'true' : 'false');
  btn.textContent = state[key] ? 'On' : 'Off';
  btn.addEventListener('click', () => update({ [key]: !state[key] }, eventName, { setting_name: key, setting_value: String(!state[key]) }));
  field.appendChild(btn);
  root.appendChild(field);
}

function addText(root, label, key, state, updateLive) {
  const field = fieldWrap(label);
  const input = document.createElement('input');
  input.type = 'text';
  input.value = state[key] || '';
  const sync = () => updateLive({ [key]: input.value }, 'input_change', { setting_name: key });
  input.addEventListener('input', sync);
  input.addEventListener('change', sync);
  field.appendChild(input);
  root.appendChild(field);
}

function addArea(root, label, key, state, updateLive) {
  const field = fieldWrap(label);
  const input = document.createElement('textarea');
  input.value = state[key] || '';
  const sync = () => updateLive({ [key]: input.value }, 'input_change', { setting_name: key });
  input.addEventListener('input', sync);
  input.addEventListener('change', sync);
  field.appendChild(input);
  root.appendChild(field);
}

function addDateField(root, key, state, updateLive) {
  const field = fieldWrap(key === 'date' ? 'Date' : 'Start date');
  const input = document.createElement('input');
  input.type = 'date';
  input.value = state[key] || '';
  input.min = `${YEAR_MIN}-01-01`;
  input.max = `${YEAR_MAX}-12-31`;
  input.addEventListener('change', () => updateLive({ [key]: input.value }, 'change_setting', { setting_name: key }));
  field.appendChild(input);
  root.appendChild(field);
}

function addTime(root, label, key, state, updateLive) {
  const field = fieldWrap(label);
  const input = document.createElement('input');
  input.type = 'time';
  input.value = state[key] || '';
  input.addEventListener('change', () => updateLive({ [key]: input.value }, 'change_setting', { setting_name: key }));
  field.appendChild(input);
  root.appendChild(field);
}

function addNumber(root, label, key, state, updateLive, min, max) {
  const field = fieldWrap(label);
  const input = document.createElement('input');
  input.type = 'number';
  input.min = String(min);
  input.max = String(max);
  input.value = String(state[key]);
  input.addEventListener('change', () => updateLive({ [key]: Number(input.value) }, 'change_setting', { setting_name: key }));
  field.appendChild(input);
  root.appendChild(field);
}

function addClassSettings(root, state, update, updateLive) {
  const field = fieldWrap('Add a class (up to 30)');
  const name = document.createElement('input');
  name.type = 'text';
  name.placeholder = 'Class name';
  name.id = 'class-name';
  const day = document.createElement('select');
  ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((value) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    day.appendChild(option);
  });
  const start = document.createElement('input');
  start.type = 'time';
  start.value = '09:00';
  start.id = 'class-start';
  const end = document.createElement('input');
  end.type = 'time';
  end.value = '10:00';
  end.id = 'class-end';
  const room = document.createElement('input');
  room.type = 'text';
  room.placeholder = 'Room (optional)';
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'chip';
  add.id = 'add-class';
  add.textContent = 'Add class';
  add.addEventListener('click', () => {
    if (!name.value.trim() || state.classes.length >= 30) return;
    update({
      classes: [...state.classes, { name: name.value.trim(), day: day.value, start: start.value, end: end.value, room: room.value.trim() }],
    });
  });
  field.append(name, day, start, end, room, add);
  root.appendChild(field);
  state.classes.forEach((item, index) => {
    const row = document.createElement('p');
    row.textContent = `${item.day} ${item.start}–${item.end} ${item.name}`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'ghost';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => update({ classes: state.classes.filter((_, i) => i !== index) }));
    row.appendChild(remove);
    root.appendChild(row);
  });
  addChips(root, 'Days', 'daysMode', ['weekdays', 'full'], state, update, { weekdays: 'Monday-Friday', full: 'Monday-Sunday' });
  addTime(root, 'Grid start', 'startTime', state, updateLive);
  addTime(root, 'Grid end', 'endTime', state, updateLive);
}

function fieldWrap(label) {
  const field = document.createElement('div');
  field.className = 'field';
  const span = document.createElement('span');
  span.textContent = label;
  field.appendChild(span);
  return field;
}

function bindSheetEditors(tool, state, refresh, persist) {
  if (tool === 'monthly') {
    document.querySelectorAll('.month-grid td[data-day]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const day = cell.getAttribute('data-day');
        const key = `${state.year}-${String(state.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const editor = document.getElementById('day-editor');
        const input = document.getElementById('day-note');
        if (!(editor instanceof HTMLElement) || !(input instanceof HTMLTextAreaElement)) return;
        editor.classList.add('open');
        editor.dataset.key = key;
        input.value = state.notes[key] || '';
        input.focus();
      });
    });
    const save = document.getElementById('save-note');
    save?.replaceWith(save.cloneNode(true));
    document.getElementById('save-note')?.addEventListener('click', () => {
      const editor = document.getElementById('day-editor');
      const input = document.getElementById('day-note');
      if (!(editor instanceof HTMLElement) || !(input instanceof HTMLTextAreaElement) || !editor.dataset.key) return;
      const lines = input.value.split('\n').slice(0, 3).join('\n');
      state.notes = { ...state.notes, [editor.dataset.key]: lines };
      persist();
      refresh();
      track('add_day_note');
    });
  }
  if (tool === 'work-schedule') {
    document.querySelectorAll('[data-shift-key]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const key = cell.getAttribute('data-shift-key');
        if (!key) return;
        const value = window.prompt('Shift or Off', state.shifts[key] || '');
        if (value == null) return;
        state.shifts = { ...state.shifts, [key]: value };
        persist();
        refresh();
      });
    });
  }
}

async function makePdfBlob(model, state) {
  const PDFLib = await import('./vendor/pdf-lib.esm.min.js');
  const bytes = await buildPdf(PDFLib, model, { paper: state.paper, orientation: state.orientation });
  return new Blob([bytes], { type: 'application/pdf' });
}

async function downloadPdf(tool, state, model) {
  const button = document.getElementById('pdf-btn');
  if (button instanceof HTMLButtonElement) {
    button.disabled = true;
    button.textContent = 'Preparing PDF…';
  }
  try {
    const blob = await makePdfBlob(model, state);
    const name = pdfFilename(model, state);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
    track('download_pdf', { paper_size: state.paper });
  } finally {
    if (button instanceof HTMLButtonElement) {
      button.disabled = false;
      button.textContent = 'Download PDF';
    }
  }
}
