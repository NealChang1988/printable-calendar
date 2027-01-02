import { track } from './analytics.js';
import { bindPreviewObserver, fitPreview } from './preview.js';
import { extensionDefaults, blankExtensionState, defaultTeacherDays, EXTENSION_TOOLS } from './lib/extension-defaults.js';
import { addIsoDays } from './lib/us-format.js';
import {
  assignGuestToSeat,
  autoAssignUnseated,
  buildExtensionModel,
  deleteSeatingTable,
  guestsFromListText,
  reconcileSeatingAssignments,
  seatingChartCsv,
} from './lib/extension-models.js';
import { renderExtensionSheetHtml } from './lib/extension-html.js';
import { buildExtensionPdf, extensionPdfFilename } from './lib/extension-pdf.js';
import { formatUsDate, parseUsDate } from './lib/us-format.js';

const PREFIX = 'printable-calendar:';

export function initExtensionTool() {
  const tool = document.body.dataset.tool;
  if (!tool || !EXTENSION_TOOLS.includes(tool)) return;

  const defaults = extensionDefaults(tool);
  const sheetHost = document.querySelector('.preview-scale');
  const frame = document.querySelector('.preview-frame');
  const settingsRoot = document.querySelector('.settings');
  if (!defaults || !(sheetHost instanceof HTMLElement) || !(frame instanceof HTMLElement) || !(settingsRoot instanceof HTMLElement)) return;

  let storageFailed = false;
  let state = normalizeState(tool, readState(tool, defaults));
  let blankPrint = false;

  const persist = () => {
    try {
      if (tool === 'seating-chart' && !state.saveOnDevice) {
        const safe = { ...state, guests: [], tables: state.tables.map((table) => ({ ...table, assignments: table.assignments.map(() => null) })) };
        localStorage.setItem(PREFIX + tool, JSON.stringify(safe));
      } else {
        localStorage.setItem(PREFIX + tool, JSON.stringify(state));
      }
      storageFailed = false;
    } catch {
      storageFailed = true;
    }
    track('save_local_planner');
  };

  const currentModel = (blank = false) => buildExtensionModel(tool, state, { blank });

  const setExportEnabled = (enabled) => {
    for (const id of ['pdf-btn', 'print-btn', 'print-blank-btn', 'csv-btn', 'copy-result-btn']) {
      const button = document.getElementById(id);
      if (button instanceof HTMLButtonElement) button.disabled = !enabled;
    }
  };

  const refresh = () => {
    const model = currentModel(blankPrint);
    sheetHost.innerHTML = renderExtensionSheetHtml(model, state);
    const sheet = sheetHost.querySelector('.sheet');
    if (sheet instanceof HTMLElement) {
      sheet.className = `sheet ${state.paper} ${state.orientation} extension-sheet`;
      bindSheet(tool, () => state, (next) => {
        state = next;
        persist();
        refresh();
      });
      fitPreview(frame, sheet);
      bindPreviewObserver(frame);
    }
    if (tool === 'seating-chart') {
      const summary = document.getElementById('unseated-summary');
      if (summary) {
        summary.textContent = `Unseated: ${model.unseatedCount} (total ${model.totalGuests} minus seated ${model.seatedCount})`;
      }
    }
    renderErrors(model);
    setExportEnabled(Boolean(model.ok) && !blankPrint ? true : Boolean(model.ok));
    if (!model.ok) setExportEnabled(false);
    persist();
    updatePrintStylesheet(state);
    const note = document.getElementById('save-note-status');
    if (note) {
      note.textContent = storageFailed
        ? 'This browser could not save settings. Download a PDF so you do not lose this plan.'
        : 'Your settings are saved on this device.';
    }
    track('adjust_preview');
  };

  const rebuildSettings = () => {
    buildSettings(tool, settingsRoot, () => state, (next, structural) => {
      state = normalizeState(tool, next);
      if (structural) rebuildSettings();
      refresh();
    });
  };

  rebuildSettings();
  refresh();

  document.getElementById('print-btn')?.addEventListener('click', () => {
    if (!currentModel().ok) return;
    blankPrint = false;
    refresh();
    track('print_planner');
    window.print();
  });
  document.getElementById('print-blank-btn')?.addEventListener('click', () => {
    if (!currentModel().ok) return;
    blankPrint = true;
    refresh();
    track('print_planner');
    window.print();
    blankPrint = false;
    refresh();
  });
  document.getElementById('pdf-btn')?.addEventListener('click', async () => {
    const model = currentModel();
    if (!model.ok) return;
    await downloadPdf(model, state);
  });
  document.getElementById('csv-btn')?.addEventListener('click', () => {
    const model = currentModel();
    if (!model.ok) return;
    const csv = seatingChartCsv(model);
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'seating-chart.csv');
    track('export_csv');
  });
  document.getElementById('copy-result-btn')?.addEventListener('click', async () => {
    const model = currentModel();
    if (!model.ok) return;
    await navigator.clipboard.writeText(resultText(model));
    track('copy_result');
  });
  document.getElementById('example-btn')?.addEventListener('click', () => {
    state = extensionDefaults(tool);
    rebuildSettings();
    refresh();
    track('load_example');
  });
  document.getElementById('clear-btn')?.addEventListener('click', () => {
    state = blankExtensionState(tool);
    rebuildSettings();
    refresh();
  });
  document.getElementById('reset-btn')?.addEventListener('click', () => {
    try { localStorage.removeItem(PREFIX + tool); } catch { /* ignore */ }
    state = extensionDefaults(tool);
    rebuildSettings();
    refresh();
    track('reset_defaults');
  });
}

function normalizeState(tool, state) {
  if (tool === 'seating-chart') {
    return reconcileSeatingAssignments(state);
  }
  if (tool === 'teacher-planner') {
    const periods = Number.isInteger(Number(state.periodsPerDay)) ? Number(state.periodsPerDay) : 5;
    const daysNeeded = state.includeWeekend ? 7 : 5;
    const template = defaultTeacherDays(state.includeWeekend, Math.min(10, Math.max(1, periods)));
    const days = template.map((day, index) => {
      const current = state.days?.[index];
      return {
        label: day.label,
        periods: day.periods.map((period, pIndex) => ({
          ...period,
          ...(current?.periods?.[pIndex] || {}),
          code: current?.periods?.[pIndex]?.code || period.code,
        })),
      };
    }).slice(0, daysNeeded);
    return { ...state, days };
  }
  if (tool === 'trip-itinerary') {
    const rawDays = state.dayCount;
    const parsedDays = Number(rawDays);
    const daysValid = Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 14;
    const parsedPerDay = Number(state.activitiesPerDay);
    const perDayValid = Number.isInteger(parsedPerDay) && parsedPerDay >= 1 && parsedPerDay <= 12;
    const storedDays = Array.isArray(state.days) ? state.days : [];
    const visibleDayCount = daysValid
      ? parsedDays
      : (Number.isInteger(Number(state.visibleDayCount)) ? Number(state.visibleDayCount) : Math.min(Math.max(storedDays.length, 1), 14));
    const visibleActivities = perDayValid
      ? parsedPerDay
      : (Number.isInteger(Number(state.visibleActivities)) ? Number(state.visibleActivities) : Math.min(Math.max(storedDays[0]?.activities?.length || 4, 1), 12));
    const storedCount = Math.min(14, Math.max(storedDays.length, daysValid ? parsedDays : 0, 1));
    const storedPerDay = Math.min(12, Math.max(
      perDayValid ? parsedPerDay : 0,
      ...storedDays.map((day) => (day.activities || []).length),
      1,
    ));
    const days = Array.from({ length: storedCount }, (_, index) => {
      const current = storedDays[index] || { lodging: '', activities: [] };
      const currentActivities = Array.isArray(current.activities) ? current.activities : [];
      const activities = Array.from({ length: Math.max(storedPerDay, currentActivities.length) }, (_, aIndex) => currentActivities[aIndex] || {
        time: '9:00 AM', activity: '', location: '', notes: '',
      }).slice(0, 12);
      return {
        date: addIsoDays(state.startDate, index),
        lodging: current.lodging || '',
        activities,
      };
    });
    return {
      ...state,
      dayCount: rawDays,
      activitiesPerDay: state.activitiesPerDay,
      visibleDayCount,
      visibleActivities,
      days,
    };
  }
  return state;
}

function readState(tool, defaults) {
  try {
    const raw = localStorage.getItem(PREFIX + tool);
    if (!raw) return structuredClone(defaults);
    const saved = JSON.parse(raw);
    if (tool === 'seating-chart' && !saved.saveOnDevice) {
      return { ...structuredClone(defaults), ...saved, guests: defaults.guests, tables: defaults.tables, saveOnDevice: false };
    }
    return { ...structuredClone(defaults), ...saved };
  } catch {
    return structuredClone(defaults);
  }
}

function renderErrors(model) {
  const box = document.getElementById('tool-errors');
  if (!(box instanceof HTMLElement)) return;
  if (model.ok) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  box.replaceChildren();
  for (const error of model.errors) {
    const p = document.createElement('p');
    p.textContent = error.message;
    box.appendChild(p);
  }
}

function updatePrintStylesheet(state) {
  let link = document.getElementById('print-page-css');
  if (!(link instanceof HTMLLinkElement)) {
    link = document.createElement('link');
    link.id = 'print-page-css';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  const paper = state.paper === 'a4' ? 'a4' : 'letter';
  const orientation = state.orientation === 'landscape' ? 'landscape' : 'portrait';
  link.href = `/css/print-${paper}-${orientation}.css`;
}

function buildSettings(tool, root, getState, apply) {
  root.replaceChildren();
  const heading = document.createElement('h2');
  heading.textContent = 'Controls';
  root.appendChild(heading);
  const privacy = document.createElement('p');
  privacy.className = 'store-note';
  privacy.textContent = tool === 'seating-chart'
    ? 'Guest names stay on this page unless you check Save on this device. Share links never include guest names.'
    : 'Your settings stay in this browser on this device. Nothing is uploaded.';
  root.appendChild(privacy);
  if (tool === 'trip-itinerary') {
    const warn = document.createElement('p');
    warn.className = 'inline-warn';
    warn.textContent = 'Do not enter passport numbers, payment cards, or booking passwords. Times are local times only.';
    root.appendChild(warn);
  }
  const errors = document.createElement('div');
  errors.id = 'tool-errors';
  errors.className = 'tool-errors';
  errors.hidden = true;
  root.appendChild(errors);

  if (tool === 'meeting-agenda') agendaSettings(root, getState, apply);
  if (tool === 'teacher-planner') teacherSettings(root, getState, apply);
  if (tool === 'trip-itinerary') tripSettings(root, getState, apply);
  if (tool === 'seating-chart') seatingSettings(root, getState, apply);
  if (tool === 'project-planner') projectSettings(root, getState, apply);
  if (tool === 'goal-planner') goalSettings(root, getState, apply);
  if (tool === 'bullet-journal') journalSettings(root, getState, apply);
  if (tool === 'time-blocking') blockingSettings(root, getState, apply);

  addPaper(root, getState, apply);
  const status = document.createElement('p');
  status.id = 'save-note-status';
  status.className = 'hint';
  status.textContent = 'Your settings are saved on this device.';
  root.appendChild(status);
}

function agendaSettings(root, getState, apply) {
  const state = getState();
  addText(root, 'Meeting title', state.title, (value) => apply({ ...getState(), title: value }));
  addDate(root, 'Date', state.date, (value) => apply({ ...getState(), date: value }));
  addText(root, 'Start time', state.startTime, (value) => apply({ ...getState(), startTime: value }));
  addText(root, 'Location', state.location, (value) => apply({ ...getState(), location: value }));
  state.rows.forEach((row, index) => {
    const wrap = section(root, `Row ${index + 1}`);
    addText(wrap, 'Topic', row.topic, (value) => updateRow(getState, apply, index, { topic: value }));
    addText(wrap, 'Owner role', row.owner, (value) => updateRow(getState, apply, index, { owner: value }));
    addText(wrap, 'Minutes', String(row.minutes), (value) => updateRow(getState, apply, index, { minutes: value }));
    addText(wrap, 'Decision or notes', row.notes, (value) => updateRow(getState, apply, index, { notes: value }));
    addButton(wrap, 'Up', () => moveRow(getState, apply, index, -1));
    addButton(wrap, 'Down', () => moveRow(getState, apply, index, 1));
  });
  addButton(root, 'Add row', () => {
    const current = getState();
    if (current.rows.length >= 20) return;
    apply({ ...current, rows: [...current.rows, { topic: '', owner: '', minutes: 10, notes: '' }] }, true);
  });
  addButton(root, 'Insert Break', () => {
    const current = getState();
    if (current.rows.length >= 20) return;
    apply({ ...current, rows: [...current.rows, { topic: 'Break', owner: '', minutes: 5, notes: '' }] }, true);
  });
  const actionsHeading = document.createElement('h3');
  actionsHeading.textContent = 'Action items';
  root.appendChild(actionsHeading);
  (state.actions || []).forEach((item, index) => {
    const wrap = section(root, `Action item ${index + 1}`);
    addField(wrap, 'Action', item.action, (value) => updateAction(getState, apply, index, { action: value }), { 'data-action-field': 'action' });
    addField(wrap, 'Owner role', item.owner, (value) => updateAction(getState, apply, index, { owner: value }), { 'data-action-field': 'owner' });
    addDateField(wrap, 'Due date', item.due, (value) => updateAction(getState, apply, index, { due: value }), { 'data-action-field': 'due' });
    addButton(wrap, 'Remove action', () => {
      const current = getState();
      apply({ ...current, actions: current.actions.filter((_, i) => i !== index) }, true);
    });
  });
  addButton(root, 'Add action item', () => {
    const current = getState();
    apply({ ...current, actions: [...(current.actions || []), { action: '', owner: '', due: '' }] }, true);
  });
}

function updateAction(getState, apply, index, patch) {
  const state = getState();
  apply({
    ...state,
    actions: (state.actions || []).map((item, i) => (i === index ? { ...item, ...patch } : item)),
  });
}

function updateRow(getState, apply, index, patch) {
  const state = getState();
  const rows = state.rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
  apply({ ...state, rows });
}

function moveRow(getState, apply, index, delta) {
  const state = getState();
  const next = index + delta;
  if (next < 0 || next >= state.rows.length) return;
  const rows = [...state.rows];
  const [item] = rows.splice(index, 1);
  rows.splice(next, 0, item);
  apply({ ...state, rows }, true);
}

function teacherSettings(root, getState, apply) {
  const state = getState();
  addDate(root, 'Week start (Monday)', state.weekStart, (value) => apply({ ...getState(), weekStart: value }, true));
  addToggle(root, 'Include weekend', state.includeWeekend, (value) => {
    const current = getState();
    apply({ ...current, includeWeekend: value, days: defaultTeacherDays(value, current.periodsPerDay) }, true);
  });
  addText(root, 'Periods per day (1-10)', String(state.periodsPerDay), (value) => {
    const current = getState();
    const periods = Number(value);
    apply({ ...current, periodsPerDay: periods, days: defaultTeacherDays(current.includeWeekend, Number.isInteger(periods) ? periods : current.periodsPerDay) }, true);
  });
  state.days.forEach((day, dIndex) => {
    const wrap = section(root, day.label);
    day.periods.forEach((period, pIndex) => {
      addText(wrap, `${period.code} topic`, period.topic, (value) => {
        const days = structuredClone(getState().days);
        days[dIndex].periods[pIndex].topic = value;
        apply({ ...getState(), days });
      });
    });
  });
  addArea(root, 'Teacher to-do, one item per line', (state.todos || []).join('\n'), (value) => {
    apply({ ...getState(), todos: value.split('\n') });
  });
  const warn = document.createElement('p');
  warn.className = 'inline-warn';
  warn.id = 'no-student-data';
  warn.textContent = 'Do not enter student names, student IDs, grades, attendance, or contact details. This planner is for lesson topics and teacher prep only.';
  root.appendChild(warn);
}

function tripSettings(root, getState, apply) {
  const state = getState();
  addText(root, 'Trip name', state.tripName, (value) => apply({ ...getState(), tripName: value }));
  addText(root, 'Destination', state.destination, (value) => apply({ ...getState(), destination: value }));
  addDate(root, 'Start date', state.startDate, (value) => apply({ ...getState(), startDate: value }, true));
  addText(root, 'Days (1-14)', String(state.dayCount ?? ''), (value) => {
    apply({ ...getState(), dayCount: value });
    syncTripDayControls(getState, apply);
  });
  addText(root, 'Activities per day (1-12)', String(state.activitiesPerDay ?? ''), (value) => {
    apply({ ...getState(), activitiesPerDay: value });
    syncTripDayControls(getState, apply);
  });
  const dayRoot = document.createElement('div');
  dayRoot.id = 'trip-day-controls';
  root.appendChild(dayRoot);
  renderTripDayControls(dayRoot, getState, apply);
}

function syncTripDayControls(getState, apply) {
  const dayRoot = document.getElementById('trip-day-controls');
  if (dayRoot instanceof HTMLElement) renderTripDayControls(dayRoot, getState, apply);
}

function renderTripDayControls(dayRoot, getState, apply) {
  dayRoot.replaceChildren();
  const state = getState();
  const dayLimit = Number.isInteger(Number(state.visibleDayCount)) ? Number(state.visibleDayCount) : state.days.length;
  const activityLimit = Number.isInteger(Number(state.visibleActivities)) ? Number(state.visibleActivities) : (state.days[0]?.activities || []).length;
  state.days.slice(0, dayLimit).forEach((day, dIndex) => {
    const wrap = section(dayRoot, `Day ${dIndex + 1} lodging`);
    addText(wrap, 'Lodging name', day.lodging, (value) => {
      const days = structuredClone(getState().days);
      days[dIndex].lodging = value;
      apply({ ...getState(), days });
    });
    day.activities.slice(0, activityLimit).forEach((activity, aIndex) => {
      addText(wrap, `Activity ${aIndex + 1} time`, activity.time, (value) => {
        const days = structuredClone(getState().days);
        days[dIndex].activities[aIndex].time = value;
        apply({ ...getState(), days });
      });
      addText(wrap, `Activity ${aIndex + 1}`, activity.activity, (value) => {
        const days = structuredClone(getState().days);
        days[dIndex].activities[aIndex].activity = value;
        apply({ ...getState(), days });
      });
    });
  });
}

function seatingSettings(root, getState, apply) {
  const state = getState();
  addSelect(root, 'Event type', state.eventType, ['Wedding', 'Banquet', 'Meeting'], (value) => apply({ ...getState(), eventType: value }));
  addText(root, 'Event name', state.eventName, (value) => apply({ ...getState(), eventName: value }));
  addArea(root, 'Guest names, one per line', state.guests.map((guest) => guest.name).join('\n'), (value) => {
    const current = getState();
    const guests = guestsFromListText(value, current.guests);
    apply(reconcileSeatingAssignments({ ...current, guests }));
  });
  addToggle(root, 'Save on this device', state.saveOnDevice, (value) => apply({ ...getState(), saveOnDevice: value }, true));
  addButton(root, 'Auto-assign unseated guests', () => apply(autoAssignUnseated(getState()), true));
  addButton(root, 'Add table', () => {
    const current = getState();
    if (current.tables.length >= 40) return;
    const seats = 8;
    apply({
      ...current,
      tables: [...current.tables, { id: `t${Date.now()}`, name: `Table ${current.tables.length + 1}`, shape: 'round', seats, assignments: Array(seats).fill(null) }],
    }, true);
  });
  state.tables.forEach((table, index) => {
    const wrap = section(root, table.name);
    addSelect(wrap, 'Shape', table.shape, ['round', 'rect'], (value) => {
      const tables = structuredClone(getState().tables);
      tables[index].shape = value;
      apply({ ...getState(), tables }, true);
    });
    addText(wrap, 'Seats (2-16)', String(table.seats), (value) => {
      const current = getState();
      const seats = Number(value);
      const tables = structuredClone(current.tables);
      tables[index].seats = seats;
      tables[index].assignments = Array.from({ length: Number.isInteger(seats) ? seats : table.seats }, (_, i) => current.tables[index].assignments[i] || null);
      apply({ ...current, tables }, true);
    });
    addButton(wrap, 'Delete table', () => apply(deleteSeatingTable(getState(), table.id), true));
  });
  const unseated = document.createElement('p');
  unseated.id = 'unseated-summary';
  const model = buildExtensionModel('seating-chart', state);
  unseated.textContent = `Unseated: ${model.unseatedCount} (total ${model.totalGuests} minus seated ${model.seatedCount})`;
  root.appendChild(unseated);
}

function projectSettings(root, getState, apply) {
  const state = getState();
  addText(root, 'Project name', state.projectName, (value) => apply({ ...getState(), projectName: value }));
  addText(root, 'Goal', state.goal, (value) => apply({ ...getState(), goal: value }));
  addDate(root, 'Start date', state.startDate, (value) => apply({ ...getState(), startDate: value }));
  addDate(root, 'End date', state.endDate, (value) => apply({ ...getState(), endDate: value }));
  addSelect(root, 'Sort by', state.sortBy, ['due', 'priority'], (value) => apply({ ...getState(), sortBy: value }));
  (state.phases || ['Preparation', 'Execution', 'Review']).forEach((phase, index) => {
    addText(root, `Phase ${index + 1} name`, phase, (value) => {
      const current = getState();
      const previous = current.phases[index];
      const phases = current.phases.map((name, i) => (i === index ? value : name));
      const tasks = current.tasks.map((task) => (task.phase === previous ? { ...task, phase: value } : task));
      apply({ ...current, phases, tasks });
    });
  });
  state.tasks.forEach((task, index) => {
    const wrap = section(root, `Task ${index + 1}`);
    addText(wrap, 'Task', task.task, (value) => updateTask(getState, apply, index, { task: value }));
    addText(wrap, 'Owner role', task.owner, (value) => updateTask(getState, apply, index, { owner: value }));
    addDate(wrap, 'Start date', task.start, (value) => updateTask(getState, apply, index, { start: value }));
    addDate(wrap, 'Due date', task.due, (value) => updateTask(getState, apply, index, { due: value }));
    addSelect(wrap, 'Priority', task.priority, ['High', 'Medium', 'Low'], (value) => updateTask(getState, apply, index, { priority: value }));
    addSelect(wrap, 'Status', task.status, ['Not started', 'In progress', 'Done'], (value) => updateTask(getState, apply, index, { status: value }));
    addText(wrap, 'Notes', task.notes, (value) => updateTask(getState, apply, index, { notes: value }));
  });
  addButton(root, 'Add task', () => {
    const current = getState();
    if (current.tasks.length >= 40) return;
    apply({
      ...current,
      tasks: [...current.tasks, { task: '', owner: '', start: current.startDate, due: current.endDate, priority: 'Medium', status: 'Not started', notes: '', phase: current.phases?.[0] || 'Preparation' }],
    }, true);
  });
}

function updateTask(getState, apply, index, patch) {
  const state = getState();
  apply({ ...state, tasks: state.tasks.map((task, i) => (i === index ? { ...task, ...patch } : task)) });
}

function goalSettings(root, getState, apply) {
  const state = getState();
  state.goals.forEach((goal, gIndex) => {
    const wrap = section(root, `Goal ${gIndex + 1}`);
    addText(wrap, 'Goal', goal.title, (value) => updateGoal(getState, apply, gIndex, { title: value }));
    addText(wrap, 'Success criteria', goal.success, (value) => updateGoal(getState, apply, gIndex, { success: value }));
    addDate(wrap, 'Target date', goal.targetDate, (value) => updateGoal(getState, apply, gIndex, { targetDate: value }));
    goal.steps.forEach((step, sIndex) => {
      addField(wrap, `Step ${sIndex + 1}`, step.text, (value) => updateStep(getState, apply, gIndex, sIndex, { text: value }), { 'data-step-field': 'text' });
      addField(wrap, 'Owner', step.owner, (value) => updateStep(getState, apply, gIndex, sIndex, { owner: value }), { 'data-step-field': 'owner' });
      addDateField(wrap, 'Due date', step.due, (value) => updateStep(getState, apply, gIndex, sIndex, { due: value }), { 'data-step-field': 'due' });
      addCheckbox(wrap, `Step ${sIndex + 1} done`, step.done, (value) => updateStep(getState, apply, gIndex, sIndex, { done: value }), { 'data-step-field': 'done' });
      addButton(wrap, 'Remove step', () => {
        const goals = structuredClone(getState().goals);
        if (goals[gIndex].steps.length <= 1) {
          goals[gIndex].steps = [{ text: '', owner: '', due: '', done: false }];
        } else {
          goals[gIndex].steps = goals[gIndex].steps.filter((_, i) => i !== sIndex);
        }
        apply({ ...getState(), goals }, true);
      });
    });
    addButton(wrap, 'Add step', () => {
      const goals = structuredClone(getState().goals);
      if (goals[gIndex].steps.length >= 10) return;
      goals[gIndex].steps = [...goals[gIndex].steps, { text: '', owner: '', due: '', done: false }];
      apply({ ...getState(), goals }, true);
    });
  });
  addButton(root, 'Add goal', () => {
    const current = getState();
    if (current.goals.length >= 3) return;
    apply({
      ...current,
      goals: [...current.goals, { title: '', success: '', targetDate: '2027-03-31', steps: [{ text: '', owner: '', due: '', done: false }] }],
    }, true);
  });
  addArea(root, 'Weekly review', state.weeklyReview, (value) => apply({ ...getState(), weeklyReview: value }));
}

function updateGoal(getState, apply, index, patch) {
  const state = getState();
  apply({ ...state, goals: state.goals.map((goal, i) => (i === index ? { ...goal, ...patch } : goal)) });
}

function updateStep(getState, apply, gIndex, sIndex, patch) {
  const goals = structuredClone(getState().goals);
  goals[gIndex].steps[sIndex] = { ...goals[gIndex].steps[sIndex], ...patch };
  apply({ ...getState(), goals });
}

function journalSettings(root, getState, apply) {
  const state = getState();
  addSelect(root, 'Layout', state.layout, ['daily', 'monthly', 'weekly', 'index'], (value) => {
    const current = getState();
    apply({ ...current, layout: value, orientation: value === 'weekly' ? 'landscape' : current.orientation }, true);
  });
  addText(root, 'Month (MM/YYYY)', state.month, (value) => apply({ ...getState(), month: value }));
  addSelect(root, 'Week start', state.weekStart, ['sunday', 'monday'], (value) => apply({ ...getState(), weekStart: value }));
  addSelect(root, 'Grid', state.grid, ['dot5mm', 'dot025', 'square', 'blank'], (value) => apply({ ...getState(), grid: value }));
  addToggle(root, 'Show key', state.showKey, (value) => apply({ ...getState(), showKey: value }));
  (state.symbols || []).forEach((symbol, index) => {
    const wrap = section(root, `Key symbol ${index + 1}`);
    addText(wrap, 'Symbol', symbol.mark, (value) => {
      const symbols = structuredClone(getState().symbols);
      symbols[index].mark = value;
      apply({ ...getState(), symbols });
    });
    addText(wrap, 'Meaning', symbol.label, (value) => {
      const symbols = structuredClone(getState().symbols);
      symbols[index].label = value;
      apply({ ...getState(), symbols });
    });
    addButton(wrap, 'Remove symbol', () => {
      const current = getState();
      apply({ ...current, symbols: current.symbols.filter((_, i) => i !== index) }, true);
    });
  });
  addButton(root, 'Add symbol', () => {
    const current = getState();
    if ((current.symbols || []).length >= 6) return;
    apply({ ...current, symbols: [...(current.symbols || []), { mark: '', label: '' }] }, true);
  });
  addText(root, 'Pages (1-20)', String(state.pageCount), (value) => apply({ ...getState(), pageCount: Number(value) }));
  addArea(root, 'Optional prefilled tasks', state.tasksText, (value) => apply({ ...getState(), tasksText: value }));
}

function blockingSettings(root, getState, apply) {
  const state = getState();
  addDate(root, 'Date', state.date, (value) => apply({ ...getState(), date: value }));
  addText(root, 'Day start', state.dayStart, (value) => apply({ ...getState(), dayStart: value }));
  addText(root, 'Day end', state.dayEnd, (value) => apply({ ...getState(), dayEnd: value }));
  addSelect(root, 'Slot increment', String(state.increment), ['15', '30', '60'], (value) => apply({ ...getState(), increment: Number(value) }));
  state.blocks.forEach((block, index) => {
    const wrap = section(root, `Block ${index + 1}`);
    addText(wrap, 'Start', block.start, (value) => updateBlock(getState, apply, index, { start: value }));
    addText(wrap, 'End', block.end, (value) => updateBlock(getState, apply, index, { end: value }));
    addText(wrap, 'Title', block.title, (value) => updateBlock(getState, apply, index, { title: value }));
    addSelect(wrap, 'Category', block.category, ['Focus', 'Meetings', 'Breaks', 'Personal'], (value) => updateBlock(getState, apply, index, { category: value }));
  });
  addButton(root, 'Add block', () => {
    const current = getState();
    apply({
      ...current,
      blocks: [...current.blocks, { start: '8:00 AM', end: '9:00 AM', title: 'Focus', category: 'Focus' }],
    }, true);
  });
}

function updateBlock(getState, apply, index, patch) {
  const state = getState();
  apply({ ...state, blocks: state.blocks.map((block, i) => (i === index ? { ...block, ...patch } : block)) });
}

function bindSheet(tool, getState, apply) {
  if (tool !== 'seating-chart') return;
  let selectedGuest = null;
  document.querySelectorAll('.unseated-list li[data-guest]').forEach((item) => {
    item.addEventListener('click', () => {
      selectedGuest = item.getAttribute('data-guest');
    });
    item.setAttribute('draggable', 'true');
    item.addEventListener('dragstart', (event) => {
      event.dataTransfer?.setData('text/plain', item.getAttribute('data-guest') || '');
    });
  });
  document.querySelectorAll('.seat').forEach((seat) => {
    seat.addEventListener('dragover', (event) => event.preventDefault());
    seat.addEventListener('drop', (event) => {
      event.preventDefault();
      const guestId = event.dataTransfer?.getData('text/plain');
      const tableId = seat.getAttribute('data-table');
      const seatIndex = Number(seat.getAttribute('data-seat'));
      if (guestId && tableId) apply(assignGuestToSeat(getState(), guestId, tableId, seatIndex));
    });
    seat.addEventListener('click', () => {
      if (!selectedGuest) return;
      const tableId = seat.getAttribute('data-table');
      const seatIndex = Number(seat.getAttribute('data-seat'));
      if (tableId) apply(assignGuestToSeat(getState(), selectedGuest, tableId, seatIndex));
      selectedGuest = null;
    });
  });
}

function addPaper(root, getState, apply) {
  const state = getState();
  addSelect(root, 'Paper', state.paper, ['letter', 'a4'], (value) => apply({ ...getState(), paper: value }, true));
  addSelect(root, 'Orientation', state.orientation, ['portrait', 'landscape'], (value) => apply({ ...getState(), orientation: value }, true));
}

function section(root, title) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const span = document.createElement('span');
  span.textContent = title;
  wrap.appendChild(span);
  root.appendChild(wrap);
  return wrap;
}

function addText(root, label, value, onChange) {
  addField(root, label, value, onChange);
}

function addField(root, label, value, onChange, attrs = {}) {
  const field = document.createElement('label');
  field.className = 'field';
  const span = document.createElement('span');
  span.textContent = label;
  const input = document.createElement('input');
  input.type = 'text';
  input.value = value || '';
  for (const [key, attr] of Object.entries(attrs)) input.setAttribute(key, attr);
  input.addEventListener('input', () => onChange(input.value));
  field.append(span, input);
  root.appendChild(field);
}

function addDateField(root, label, iso, onChange, attrs = {}) {
  const field = document.createElement('label');
  field.className = 'field';
  const span = document.createElement('span');
  span.textContent = `${label} (MM/DD/YYYY)`;
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.placeholder = 'MM/DD/YYYY';
  input.value = formatUsDate(iso) || '';
  for (const [key, attr] of Object.entries(attrs)) input.setAttribute(key, attr);
  const sync = () => onChange(input.value.trim() ? (parseUsDate(input.value) || input.value) : '');
  input.addEventListener('input', sync);
  input.addEventListener('change', sync);
  field.append(span, input);
  root.appendChild(field);
}

function addCheckbox(root, label, value, onChange, attrs = {}) {
  const field = document.createElement('label');
  field.className = 'field';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = Boolean(value);
  for (const [key, attr] of Object.entries(attrs)) input.setAttribute(key, attr);
  input.addEventListener('change', () => onChange(input.checked));
  const span = document.createElement('span');
  span.textContent = label;
  field.append(input, span);
  root.appendChild(field);
}

function addArea(root, label, value, onChange) {
  const field = document.createElement('label');
  field.className = 'field';
  const span = document.createElement('span');
  span.textContent = label;
  const input = document.createElement('textarea');
  input.value = value || '';
  input.addEventListener('input', () => onChange(input.value));
  field.append(span, input);
  root.appendChild(field);
}

function addDate(root, label, iso, onChange) {
  const field = document.createElement('label');
  field.className = 'field';
  const span = document.createElement('span');
  span.textContent = `${label} (MM/DD/YYYY)`;
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.placeholder = 'MM/DD/YYYY';
  input.value = formatUsDate(iso) || '';
  input.addEventListener('change', () => onChange(parseUsDate(input.value) || input.value));
  field.append(span, input);
  root.appendChild(field);
}

function addSelect(root, label, value, options, onChange) {
  const field = document.createElement('label');
  field.className = 'field';
  const span = document.createElement('span');
  span.textContent = label;
  const select = document.createElement('select');
  options.forEach((option) => {
    const node = document.createElement('option');
    node.value = option;
    node.textContent = option;
    if (String(option) === String(value)) node.selected = true;
    select.appendChild(node);
  });
  select.addEventListener('change', () => onChange(select.value));
  field.append(span, select);
  root.appendChild(field);
}

function addToggle(root, label, value, onChange) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chip';
  button.setAttribute('aria-pressed', value ? 'true' : 'false');
  button.textContent = `${label}: ${value ? 'On' : 'Off'}`;
  button.addEventListener('click', () => onChange(!value));
  root.appendChild(button);
}

function addButton(root, label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ghost';
  button.textContent = label;
  button.addEventListener('click', onClick);
  root.appendChild(button);
}

async function downloadPdf(model, state) {
  const PDFLib = await import('./vendor/pdf-lib.esm.min.js');
  const bytes = await buildExtensionPdf(PDFLib, model, { paper: state.paper, orientation: state.orientation });
  downloadBlob(new Blob([bytes], { type: 'application/pdf' }), extensionPdfFilename(model));
  track('download_pdf', { paper_size: state.paper });
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function resultText(model) {
  if (model.kind === 'seating-chart') return `${model.unseatedCount} unseated`;
  if (model.kind === 'meeting-agenda') {
    const rows = (model.rows || []).map((row) => `${row.startLabel} | ${row.topic} | ${row.owner} | ${row.minutes} min | ${row.notes}`).join('\n');
    const actions = (model.actions || []).map((item) => `${item.action} | ${item.owner} | ${item.dueLabel}`).join('\n');
    return `${model.title}\n${model.dateLabel} | Start ${model.startTime}${model.location ? ` | ${model.location}` : ''}\nEnds ${model.endLabel} | Total ${model.totalMinutes} min\n\nTime | Topic | Owner role | Minutes | Notes\n${rows}\n\nAction items\n${actions || 'None'}`;
  }
  if (model.kind === 'teacher-planner') {
    const days = (model.days || []).map((day) => {
      const periods = (day.periods || []).map((period) => `  ${period.code} ${period.time} | ${period.topic} | ${period.materials}`).join('\n');
      return `${day.weekday} ${day.dateLabel}\n${periods}`;
    }).join('\n\n');
    return `Teacher Planner\nWeek of ${model.weekLabel}\n\n${days}\n\nTeacher to-do\n${(model.todos || []).map((item) => `- ${item}`).join('\n')}`;
  }
  if (model.kind === 'trip-itinerary') {
    const days = (model.days || []).map((day) => {
      const activities = (day.activities || []).map((item) => `  ${item.time} | ${item.activity} | ${item.location} | ${item.notes}`).join('\n');
      return `${day.dateLabel} | ${day.longDate}\nLodging: ${day.lodging || '-'}\n${activities}`;
    }).join('\n\n');
    return `${model.title}\n${model.destination}\n\n${days}`;
  }
  if (model.kind === 'project-planner') {
    const rows = (model.tasks || []).map((task) => `${task.phase} | ${task.task} | ${task.owner} | ${task.startLabel} | ${task.dueLabel} | ${task.priority} | ${task.status} | ${task.notes}`).join('\n');
    return `${model.title}\n${model.rangeLabel}\n${model.goal}\n${model.progressLabel}\n\nPhase | Task | Owner | Start | Due | Priority | Status | Notes\n${rows}`;
  }
  if (model.kind === 'goal-planner') {
    const goals = (model.goals || []).map((goal) => {
      const steps = (goal.steps || []).map((step) => `  [${step.done ? 'x' : ' '}] ${step.text} | ${step.owner} | ${step.dueLabel}`).join('\n');
      return `${goal.title}\nSuccess: ${goal.success}\nTarget ${goal.targetLabel} | ${goal.progressLabel}\n${steps}`;
    }).join('\n\n');
    return `Goal Planner\n\n${goals}\n\nWeekly review\n${model.weeklyReview || ''}`;
  }
  if (model.kind === 'bullet-journal') {
    const key = model.showKey ? (model.symbols || []).map((item) => `${item.mark} ${item.label}`).join(' | ') : '';
    const week = (model.weekDays || []).join(', ');
    const dates = (model.rows || []).map((row) => `${row.dateLabel} ${row.weekday}`).join('\n');
    return `Bullet Journal Template\n${model.monthLabel} | ${model.layout}\n${key}\nWeekdays: ${week}\nPages: ${model.pageCount}\n\n${dates}\n${(model.tasks || []).map((task) => `- ${task}`).join('\n')}`;
  }
  if (model.kind === 'time-blocking') {
    const rows = (model.timeline || []).map((item) => `${item.rangeLabel} | ${item.title} | ${item.category} | ${item.durationLabel}`).join('\n');
    return `Time Blocking Planner\n${model.dateLabel} | ${model.dayStart} to ${model.dayEnd}\nTotal ${model.totalLabel} | Focus ${model.focusLabel}\n\nTime | Block | Category | Length\n${rows}`;
  }
  return model.title || 'Planner';
}
