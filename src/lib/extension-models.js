import { daysInMonth, parseISODate, weekday, WEEKDAYS_LONG } from './dates.js';
import {
  addIsoDays,
  formatClock12,
  formatClockRange,
  formatHoursLabel,
  formatMonthYearUs,
  formatUsDate,
  formatUsLongDate,
  isoWeekdayName,
  parseClock,
  parseMonthYear,
} from './us-format.js';

const PRIORITIES = ['High', 'Medium', 'Low'];
const STATUSES = ['Not started', 'In progress', 'Done'];
const CATEGORIES = ['Focus', 'Meetings', 'Breaks', 'Personal'];
const EVENT_TYPES = ['Wedding', 'Banquet', 'Meeting'];
const JOURNAL_LAYOUTS = ['daily', 'monthly', 'weekly', 'index'];
const JOURNAL_GRIDS = ['dot5mm', 'dot025', 'square', 'blank'];

/**
 * @param {string} tool
 * @param {any} state
 * @param {{ blank?: boolean }} [options]
 */
export function buildExtensionModel(tool, state, options = {}) {
  if (tool === 'meeting-agenda') return meetingAgendaModel(state, options);
  if (tool === 'teacher-planner') return teacherPlannerModel(state, options);
  if (tool === 'trip-itinerary') return tripItineraryModel(state, options);
  if (tool === 'seating-chart') return seatingChartModel(state, options);
  if (tool === 'project-planner') return projectPlannerModel(state, options);
  if (tool === 'goal-planner') return goalPlannerModel(state, options);
  if (tool === 'bullet-journal') return bulletJournalModel(state, options);
  if (tool === 'time-blocking') return timeBlockingModel(state, options);
  return { ok: false, errors: [{ field: 'tool', message: 'Unknown planner.' }], kind: tool };
}

function fail(kind, errors, extra = {}) {
  return { ok: false, kind, errors, ...extra };
}

function ok(kind, extra) {
  return { ok: true, kind, errors: [], ...extra };
}

function requireText(errors, field, value, label) {
  if (!String(value || '').trim()) {
    errors.push({ field, message: `${label} is required. Enter a value and try again.` });
  }
}

function requireDate(errors, field, value, label) {
  if (!parseISODate(value)) {
    errors.push({ field, message: `${label} must be a real date in MM/DD/YYYY format.` });
  }
}

function positiveInt(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

export function meetingAgendaModel(state, options = {}) {
  const errors = [];
  const blank = Boolean(options.blank);
  if (!blank) requireText(errors, 'title', state.title, 'Meeting title');
  requireDate(errors, 'date', state.date, 'Meeting date');
  const startMin = parseClock(state.startTime);
  if (startMin == null) {
    errors.push({ field: 'startTime', message: 'Start time must look like 9:00 AM.' });
  }
  const rows = Array.isArray(state.rows) ? state.rows.slice(0, 20) : [];
  if (!rows.length) {
    errors.push({ field: 'rows', message: 'Add at least one agenda row.' });
  }
  const timed = [];
  let cursor = startMin ?? 0;
  rows.forEach((row, index) => {
    const minutes = positiveInt(row.minutes);
    if (minutes == null) {
      errors.push({
        field: `rows.${index}.minutes`,
        message: `Row ${index + 1} minutes must be a positive whole number, such as 10.`,
      });
    }
    if (!blank && !String(row.topic || '').trim()) {
      errors.push({ field: `rows.${index}.topic`, message: `Row ${index + 1} needs a topic.` });
    }
    const start = formatClock12(cursor);
    timed.push({
      topic: String(row.topic || ''),
      owner: String(row.owner || ''),
      minutes: minutes || 0,
      notes: String(row.notes || ''),
      startMin: cursor,
      startLabel: start.label,
      nextDay: start.nextDay,
    });
    cursor += minutes || 0;
  });
  const end = formatClock12(cursor);
  const total = timed.reduce((sum, row) => sum + row.minutes, 0);
  const actions = (Array.isArray(state.actions) ? state.actions : [])
    .filter((item) => String(item.action || '').trim() || String(item.owner || '').trim() || String(item.due || '').trim())
    .map((item, index) => {
      if (item.due && !parseISODate(item.due)) {
        errors.push({ field: `actions.${index}.due`, message: `Action item ${index + 1} due date must be MM/DD/YYYY.` });
      }
      return {
        action: String(item.action || ''),
        owner: String(item.owner || ''),
        due: item.due || '',
        dueLabel: item.due ? formatUsDate(item.due) : '',
      };
    });
  const extra = {
    title: String(state.title || 'Meeting Agenda'),
    date: state.date,
    dateLabel: formatUsDate(state.date),
    longDate: formatUsLongDate(state.date),
    startTime: state.startTime,
    location: String(state.location || ''),
    rows: timed,
    actions,
    totalMinutes: total,
    endLabel: end.label,
    endNextDay: end.nextDay,
    paper: state.paper === 'a4' ? 'a4' : 'letter',
    orientation: state.orientation === 'landscape' ? 'landscape' : 'portrait',
  };
  return errors.length ? fail('meeting-agenda', errors, extra) : ok('meeting-agenda', extra);
}

export function teacherPlannerModel(state, options = {}) {
  const errors = [];
  const blank = Boolean(options.blank);
  requireDate(errors, 'weekStart', state.weekStart, 'Week start');
  const start = parseISODate(state.weekStart);
  if (start && weekday(start.year, start.month, start.day) !== 1) {
    errors.push({ field: 'weekStart', message: 'Week start must be a Monday. 01/04/2027 is a Monday.' });
  }
  const periods = Number(state.periodsPerDay);
  if (!Number.isInteger(periods) || periods < 1 || periods > 10) {
    errors.push({ field: 'periodsPerDay', message: 'Periods per day must be a whole number from 1 to 10.' });
  }
  const dayCount = state.includeWeekend ? 7 : 5;
  const days = [];
  for (let i = 0; i < dayCount; i += 1) {
    const iso = addIsoDays(state.weekStart, i);
    const source = (state.days || [])[i] || { periods: [] };
    const periodsOut = [];
    for (let p = 0; p < (Number.isInteger(periods) ? periods : 0); p += 1) {
      const row = (source.periods || [])[p] || {};
      periodsOut.push({
        time: String(row.time || ''),
        code: String(row.code || `Period ${p + 1}`),
        topic: blank ? '' : String(row.topic || ''),
        materials: blank ? '' : String(row.materials || ''),
      });
    }
    days.push({
      iso,
      dateLabel: formatUsDate(iso),
      weekday: isoWeekdayName(iso),
      periods: periodsOut,
    });
  }
  const extra = {
    title: 'Teacher Planner',
    weekStart: state.weekStart,
    weekEnd: addIsoDays(state.weekStart, dayCount - 1),
    weekLabel: `${formatUsDate(state.weekStart)} – ${formatUsDate(addIsoDays(state.weekStart, dayCount - 1))}`,
    includeWeekend: Boolean(state.includeWeekend),
    periodsPerDay: periods,
    days,
    todos: blank ? [] : (state.todos || []).map((item) => String(item || '')),
    paper: state.paper === 'a4' ? 'a4' : 'letter',
    orientation: state.orientation === 'portrait' ? 'portrait' : 'landscape',
  };
  return errors.length ? fail('teacher-planner', errors, extra) : ok('teacher-planner', extra);
}

export function tripItineraryModel(state, options = {}) {
  const errors = [];
  const blank = Boolean(options.blank);
  if (!blank) requireText(errors, 'tripName', state.tripName, 'Trip name');
  if (!blank) requireText(errors, 'destination', state.destination, 'Destination');
  requireDate(errors, 'startDate', state.startDate, 'Start date');
  const dayCount = Number(state.dayCount);
  if (!Number.isInteger(dayCount) || dayCount < 1 || dayCount > 14) {
    errors.push({ field: 'dayCount', message: 'Trip length must be a whole number from 1 to 14 days.' });
  }
  const perDay = Number(state.activitiesPerDay);
  if (!Number.isInteger(perDay) || perDay < 1 || perDay > 12) {
    errors.push({ field: 'activitiesPerDay', message: 'Activities per day must be a whole number from 1 to 12.' });
  }
  const days = [];
  const count = Number.isInteger(dayCount) && dayCount >= 1 && dayCount <= 14
    ? dayCount
    : (Number.isInteger(Number(state.visibleDayCount)) ? Number(state.visibleDayCount) : 0);
  const visiblePerDay = Number.isInteger(perDay) && perDay >= 1 && perDay <= 12
    ? perDay
    : (Number.isInteger(Number(state.visibleActivities)) ? Number(state.visibleActivities) : 0);
  for (let i = 0; i < count; i += 1) {
    const iso = addIsoDays(state.startDate, i);
    const source = (state.days || [])[i] || { activities: [], lodging: '' };
    const activities = [];
    const limit = visiblePerDay;
    for (let a = 0; a < limit; a += 1) {
      const row = (source.activities || [])[a] || {};
      const time = String(row.time || '');
      if (time && parseClock(time) == null) {
        errors.push({ field: `days.${i}.activities.${a}.time`, message: `Day ${i + 1} activity ${a + 1} time must look like 9:00 AM.` });
      }
      if (!blank && !String(row.activity || '').trim()) {
        errors.push({ field: `days.${i}.activities.${a}.activity`, message: `Day ${i + 1} activity ${a + 1} needs an activity name.` });
      }
      activities.push({
        time,
        minutes: parseClock(time) ?? 0,
        activity: blank ? '' : String(row.activity || ''),
        location: blank ? '' : String(row.location || ''),
        notes: blank ? '' : String(row.notes || ''),
      });
    }
    activities.sort((left, right) => left.minutes - right.minutes);
    days.push({
      iso,
      dateLabel: formatUsDate(iso),
      longDate: formatUsLongDate(iso),
      lodging: blank ? '' : String(source.lodging || ''),
      activities,
    });
  }
  const extra = {
    title: String(state.tripName || 'Trip Itinerary'),
    destination: String(state.destination || ''),
    startDate: state.startDate,
    dayCount,
    days,
    paper: state.paper === 'a4' ? 'a4' : 'letter',
    orientation: state.orientation === 'landscape' ? 'landscape' : 'portrait',
  };
  return errors.length ? fail('trip-itinerary', errors, extra) : ok('trip-itinerary', extra);
}

export function seatingChartModel(state, options = {}) {
  const errors = [];
  const blank = Boolean(options.blank);
  if (!EVENT_TYPES.includes(state.eventType)) {
    errors.push({ field: 'eventType', message: 'Choose Wedding, Banquet, or Meeting. This chart is for adult events only.' });
  }
  const tables = Array.isArray(state.tables) ? state.tables.slice(0, 40) : [];
  if (!tables.length) {
    errors.push({ field: 'tables', message: 'Add at least one table.' });
  }
  if (tables.length > 40) {
    errors.push({ field: 'tables', message: 'You can add up to 40 tables.' });
  }
  const guests = blank ? [] : (Array.isArray(state.guests) ? state.guests : []);
  const guestMap = new Map(guests.map((guest) => [guest.id, guest]));
  const seatedIds = new Set();
  const tableModels = tables.map((table, index) => {
    const seats = Number(table.seats);
    if (!Number.isInteger(seats) || seats < 2 || seats > 16) {
      errors.push({ field: `tables.${index}.seats`, message: `${table.name || `Table ${index + 1}`} must have 2 to 16 seats.` });
    }
    const assignments = Array.from({ length: Number.isInteger(seats) ? seats : 0 }, (_, seat) => {
      const rawId = blank ? null : (table.assignments || [])[seat] || null;
      const guestId = rawId && guestMap.has(rawId) ? rawId : null;
      if (guestId) seatedIds.add(guestId);
      const guest = guestId ? guestMap.get(guestId) : null;
      return { seat: seat + 1, guestId, name: guest ? guest.name : '' };
    });
    return {
      id: table.id,
      name: String(table.name || `Table ${index + 1}`),
      shape: table.shape === 'rect' ? 'rect' : 'round',
      seats: Number.isInteger(seats) ? seats : 0,
      assignments,
    };
  });
  const unseated = guests.filter((guest) => !seatedIds.has(guest.id));
  const extra = {
    title: String(state.eventName || 'Seating Chart'),
    eventType: state.eventType,
    guests,
    tables: tableModels,
    seatedCount: seatedIds.size,
    unseatedCount: guests.length - seatedIds.size,
    unseated,
    totalGuests: guests.length,
    paper: state.paper === 'a4' ? 'a4' : 'letter',
    orientation: state.orientation === 'portrait' ? 'portrait' : 'landscape',
  };
  return errors.length ? fail('seating-chart', errors, extra) : ok('seating-chart', extra);
}

export function guestsFromListText(text, previousGuests = []) {
  const names = String(text || '').split('\n').map((name) => name.trim()).filter(Boolean);
  const unused = previousGuests.map((guest) => ({ ...guest }));
  return names.map((name, index) => {
    const byName = unused.findIndex((guest) => guest.name === name);
    if (byName >= 0) {
      const [guest] = unused.splice(byName, 1);
      return { id: guest.id, name };
    }
    const previous = previousGuests[index];
    if (previous) {
      const byIndex = unused.findIndex((guest) => guest.id === previous.id);
      if (byIndex >= 0) {
        unused.splice(byIndex, 1);
        return { id: previous.id, name };
      }
    }
    return { id: `g-${Date.now()}-${index}`, name };
  });
}

export function reconcileSeatingAssignments(state) {
  const ids = new Set((state.guests || []).map((guest) => guest.id));
  return {
    ...state,
    tables: (state.tables || []).map((table) => ({
      ...table,
      assignments: Array.from({ length: Number(table.seats) || 0 }, (_, index) => {
        const guestId = (table.assignments || [])[index] || null;
        return guestId && ids.has(guestId) ? guestId : null;
      }),
    })),
  };
}

export function deleteSeatingTable(state, tableId) {
  const tables = (state.tables || []).filter((table) => table.id !== tableId);
  return { ...state, tables };
}

export function assignGuestToSeat(state, guestId, tableId, seatIndex) {
  const tables = (state.tables || []).map((table) => ({
    ...table,
    assignments: (table.assignments || []).map((value) => (value === guestId ? null : value)),
  }));
  const table = tables.find((item) => item.id === tableId);
  if (!table) return { ...state, tables };
  const assignments = [...(table.assignments || [])];
  assignments[seatIndex] = guestId;
  table.assignments = assignments;
  return { ...state, tables };
}

export function autoAssignUnseated(state) {
  const seated = new Set();
  for (const table of state.tables || []) {
    for (const guestId of table.assignments || []) {
      if (guestId) seated.add(guestId);
    }
  }
  const waiting = (state.guests || []).filter((guest) => !seated.has(guest.id)).map((guest) => guest.id);
  const tables = (state.tables || []).map((table) => {
    const assignments = [...(table.assignments || Array(table.seats).fill(null))];
    for (let i = 0; i < assignments.length && waiting.length; i += 1) {
      if (!assignments[i]) assignments[i] = waiting.shift();
    }
    return { ...table, assignments };
  });
  return { ...state, tables };
}

export function projectPlannerModel(state, options = {}) {
  const errors = [];
  const blank = Boolean(options.blank);
  if (!blank) requireText(errors, 'projectName', state.projectName, 'Project name');
  requireDate(errors, 'startDate', state.startDate, 'Project start date');
  requireDate(errors, 'endDate', state.endDate, 'Project end date');
  if (parseISODate(state.startDate) && parseISODate(state.endDate) && state.startDate > state.endDate) {
    errors.push({ field: 'endDate', message: 'Project end date must be on or after the start date.' });
  }
  const tasks = Array.isArray(state.tasks) ? state.tasks.slice(0, 40) : [];
  if (!tasks.length) errors.push({ field: 'tasks', message: 'Add at least one task.' });
  const rows = tasks.map((task, index) => {
    const startOk = parseISODate(task.start);
    const dueOk = parseISODate(task.due);
    let flagged = false;
    if (!startOk) {
      errors.push({ field: `tasks.${index}.start`, message: `Task ${index + 1} start date must be MM/DD/YYYY.` });
      flagged = true;
    }
    if (!dueOk) {
      errors.push({ field: `tasks.${index}.due`, message: `Task ${index + 1} due date must be MM/DD/YYYY.` });
      flagged = true;
    }
    if (startOk && dueOk && task.start > task.due) {
      errors.push({ field: `tasks.${index}.due`, message: `Task ${index + 1} start date must be on or before the due date.` });
      flagged = true;
    }
    if (startOk && parseISODate(state.startDate) && (task.start < state.startDate || task.start > state.endDate)) {
      errors.push({ field: `tasks.${index}.start`, message: `Task ${index + 1} start date must fall within the project dates.` });
      flagged = true;
    }
    if (dueOk && parseISODate(state.endDate) && (task.due < state.startDate || task.due > state.endDate)) {
      errors.push({ field: `tasks.${index}.due`, message: `Task ${index + 1} due date must fall within the project dates.` });
      flagged = true;
    }
    if (!blank && !String(task.task || '').trim()) {
      errors.push({ field: `tasks.${index}.task`, message: `Task ${index + 1} needs a task name.` });
      flagged = true;
    }
    return {
      task: String(task.task || ''),
      owner: String(task.owner || '').trim() ? String(task.owner) : 'Unassigned',
      start: task.start,
      due: task.due,
      startLabel: formatUsDate(task.start),
      dueLabel: formatUsDate(task.due),
      priority: PRIORITIES.includes(task.priority) ? task.priority : 'Medium',
      status: STATUSES.includes(task.status) ? task.status : 'Not started',
      notes: String(task.notes || ''),
      phase: String(task.phase || 'Preparation'),
      flagged,
    };
  });
  const sortBy = state.sortBy === 'priority' ? 'priority' : 'due';
  const priorityRank = { High: 0, Medium: 1, Low: 2 };
  const phases = state.phases || ['Preparation', 'Execution', 'Review'];
  const sorted = [...rows].sort((left, right) => {
    const phaseDelta = phases.indexOf(left.phase) - phases.indexOf(right.phase);
    if (phaseDelta !== 0) return phaseDelta;
    if (sortBy === 'priority') return (priorityRank[left.priority] ?? 9) - (priorityRank[right.priority] ?? 9);
    return String(left.due).localeCompare(String(right.due));
  });
  const done = rows.filter((row) => row.status === 'Done').length;
  const total = rows.length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  const extra = {
    title: String(state.projectName || 'Project Planner'),
    goal: String(state.goal || ''),
    startDate: state.startDate,
    endDate: state.endDate,
    rangeLabel: `${formatUsDate(state.startDate)} – ${formatUsDate(state.endDate)}`,
    phases,
    tasks: sorted,
    done,
    total,
    percent,
    progressLabel: `${done} of ${total} tasks complete (${percent}%)`,
    sortBy,
    paper: state.paper === 'a4' ? 'a4' : 'letter',
    orientation: state.orientation === 'portrait' ? 'portrait' : 'landscape',
  };
  return errors.length ? fail('project-planner', errors, extra) : ok('project-planner', extra);
}

export function goalPlannerModel(state, options = {}) {
  const errors = [];
  const blank = Boolean(options.blank);
  const goals = Array.isArray(state.goals) ? state.goals.slice(0, 3) : [];
  if (!goals.length) errors.push({ field: 'goals', message: 'Add at least one goal.' });
  const modeled = goals.map((goal, gIndex) => {
    if (!blank) requireText(errors, `goals.${gIndex}.title`, goal.title, `Goal ${gIndex + 1}`);
    requireDate(errors, `goals.${gIndex}.targetDate`, goal.targetDate, `Goal ${gIndex + 1} target date`);
    const steps = Array.isArray(goal.steps) ? goal.steps.slice(0, 10) : [];
    if (!steps.length) {
      errors.push({ field: `goals.${gIndex}.steps`, message: `Goal ${gIndex + 1} needs at least one action step.` });
    }
    const modeledSteps = steps.map((step, sIndex) => {
      if (step.due && !parseISODate(step.due)) {
        errors.push({ field: `goals.${gIndex}.steps.${sIndex}.due`, message: `Goal ${gIndex + 1} step ${sIndex + 1} due date must be MM/DD/YYYY.` });
      }
      if (!blank && !String(step.text || '').trim()) {
        errors.push({ field: `goals.${gIndex}.steps.${sIndex}.text`, message: `Goal ${gIndex + 1} step ${sIndex + 1} needs a description.` });
      }
      return {
        text: blank ? '' : String(step.text || ''),
        owner: blank ? '' : String(step.owner || ''),
        due: step.due || '',
        dueLabel: step.due ? formatUsDate(step.due) : '',
        done: blank ? false : Boolean(step.done),
      };
    });
    const done = modeledSteps.filter((step) => step.done).length;
    const total = modeledSteps.length;
    const percent = total ? Math.round((done / total) * 100) : 0;
    return {
      title: blank ? '' : String(goal.title || ''),
      success: blank ? '' : String(goal.success || ''),
      targetDate: goal.targetDate,
      targetLabel: formatUsDate(goal.targetDate),
      steps: modeledSteps,
      done,
      total,
      percent,
      progressLabel: `${done} of ${total} steps complete (${percent}%)`,
    };
  });
  const extra = {
    title: 'Goal Planner',
    goals: modeled,
    weeklyReview: blank ? '' : String(state.weeklyReview || ''),
    paper: state.paper === 'a4' ? 'a4' : 'letter',
    orientation: state.orientation === 'landscape' ? 'landscape' : 'portrait',
  };
  return errors.length ? fail('goal-planner', errors, extra) : ok('goal-planner', extra);
}

export function journalMonthRows(monthValue, weekStart = 'sunday') {
  const parsed = parseMonthYear(monthValue);
  if (!parsed) return [];
  const total = daysInMonth(parsed.year, parsed.month);
  const rows = [];
  for (let day = 1; day <= total; day += 1) {
    const iso = `${parsed.year}-${String(parsed.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    rows.push({
      iso,
      day,
      dateLabel: formatUsDate(iso),
      weekday: WEEKDAYS_LONG[weekday(parsed.year, parsed.month, day)],
      weekStart,
    });
  }
  return rows;
}

export function bulletJournalModel(state, options = {}) {
  const errors = [];
  const blank = Boolean(options.blank);
  if (!JOURNAL_LAYOUTS.includes(state.layout)) {
    errors.push({ field: 'layout', message: 'Choose Daily log, Monthly log, Weekly spread, or Index.' });
  }
  const month = parseMonthYear(state.month);
  if (!month) errors.push({ field: 'month', message: 'Month must look like 01/2027.' });
  if (state.weekStart !== 'sunday' && state.weekStart !== 'monday') {
    errors.push({ field: 'weekStart', message: 'Week start must be Sunday or Monday.' });
  }
  if (!JOURNAL_GRIDS.includes(state.grid)) {
    errors.push({ field: 'grid', message: 'Choose a dot grid, square grid, or blank page.' });
  }
  const pages = Number(state.pageCount);
  if (!Number.isInteger(pages) || pages < 1 || pages > 20) {
    errors.push({ field: 'pageCount', message: 'Pages must be a whole number from 1 to 20.' });
  }
  const symbols = (state.symbols || []).slice(0, 6).map((item) => ({
    mark: String(item.mark || ''),
    label: String(item.label || ''),
  }));
  const rows = month ? journalMonthRows(state.month, state.weekStart) : [];
  const weekDays = state.weekStart === 'monday'
    ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const extra = {
    weekDays,
    title: 'Bullet Journal Template',
    layout: state.layout,
    month: state.month,
    monthLabel: month ? formatMonthYearUs(month.month, month.year) : '',
    weekStart: state.weekStart,
    grid: state.grid,
    lineColor: state.lineColor || '#c8c2b8',
    showKey: Boolean(state.showKey),
    symbols,
    tasks: blank ? [] : String(state.tasksText || '').split('\n').map((line) => line.trim()).filter(Boolean),
    pageCount: pages,
    rows,
    rowCount: rows.length,
    paper: state.paper === 'a4' ? 'a4' : 'letter',
    orientation: state.layout === 'weekly'
      ? (state.orientation === 'portrait' ? 'portrait' : 'landscape')
      : (state.orientation === 'landscape' ? 'landscape' : 'portrait'),
  };
  return errors.length ? fail('bullet-journal', errors, extra) : ok('bullet-journal', extra);
}

export function timeBlockingModel(state, options = {}) {
  const errors = [];
  const blank = Boolean(options.blank);
  requireDate(errors, 'date', state.date, 'Date');
  const dayStart = parseClock(state.dayStart);
  const dayEnd = parseClock(state.dayEnd);
  if (dayStart == null) errors.push({ field: 'dayStart', message: 'Day start must look like 8:00 AM.' });
  if (dayEnd == null) errors.push({ field: 'dayEnd', message: 'Day end must look like 5:00 PM.' });
  if (dayStart != null && dayEnd != null && dayEnd <= dayStart) {
    errors.push({ field: 'dayEnd', message: 'Day end must be later than day start.' });
  }
  const increment = Number(state.increment);
  if (![15, 30, 60].includes(increment)) {
    errors.push({ field: 'increment', message: 'Slot increment must be 15, 30, or 60 minutes.' });
  }
  const blocks = blank ? [] : (Array.isArray(state.blocks) ? state.blocks : []);
  const modeled = blocks.map((block, index) => {
    const start = parseClock(block.start);
    const end = parseClock(block.end);
    if (start == null) errors.push({ field: `blocks.${index}.start`, message: `Block ${index + 1} start time must look like 8:00 AM.` });
    if (end == null) errors.push({ field: `blocks.${index}.end`, message: `Block ${index + 1} end time must look like 10:00 AM.` });
    if (start != null && end != null && end <= start) {
      errors.push({ field: `blocks.${index}.end`, message: `Block ${index + 1} must end after it starts.` });
    }
    if (start != null && dayStart != null && start < dayStart) {
      errors.push({ field: `blocks.${index}.start`, message: `Block ${index + 1} starts before the day start.` });
    }
    if (end != null && dayEnd != null && end > dayEnd) {
      errors.push({ field: `blocks.${index}.end`, message: `Block ${index + 1} ends after the day end.` });
    }
    if (!CATEGORIES.includes(block.category)) {
      errors.push({ field: `blocks.${index}.category`, message: `Block ${index + 1} needs a category: Focus, Meetings, Breaks, or Personal.` });
    }
    return {
      startMin: start ?? 0,
      endMin: end ?? 0,
      start: block.start,
      end: block.end,
      title: String(block.title || ''),
      category: CATEGORIES.includes(block.category) ? block.category : 'Focus',
      overlap: false,
      rangeLabel: start != null && end != null ? formatClockRange(start, end) : '',
      durationMin: start != null && end != null ? end - start : 0,
      durationLabel: start != null && end != null ? formatHoursLabel(end - start) : '',
    };
  });
  for (let i = 0; i < modeled.length; i += 1) {
    for (let j = i + 1; j < modeled.length; j += 1) {
      if (modeled[i].startMin < modeled[j].endMin && modeled[j].startMin < modeled[i].endMin) {
        modeled[i].overlap = true;
        modeled[j].overlap = true;
      }
    }
  }
  if (modeled.some((block) => block.overlap)) {
    errors.push({
      field: 'blocks',
      message: 'Two or more time blocks overlap. Change the highlighted start or end times so each block occupies its own minutes, then export again.',
    });
  }
  const timeline = [];
  if (dayStart != null && dayEnd != null && dayEnd > dayStart) {
    const sorted = [...modeled].sort((a, b) => a.startMin - b.startMin);
    let cursor = dayStart;
    for (const block of sorted) {
      if (block.startMin > cursor) {
        timeline.push({
          kind: 'open',
          startMin: cursor,
          endMin: block.startMin,
          rangeLabel: formatClockRange(cursor, block.startMin),
          title: 'Open / Unassigned',
          category: 'Open',
          durationLabel: formatHoursLabel(block.startMin - cursor),
        });
      }
      timeline.push({ kind: 'block', ...block });
      cursor = Math.max(cursor, block.endMin);
    }
    if (cursor < dayEnd) {
      timeline.push({
        kind: 'open',
        startMin: cursor,
        endMin: dayEnd,
        rangeLabel: formatClockRange(cursor, dayEnd),
        title: 'Open / Unassigned',
        category: 'Open',
        durationLabel: formatHoursLabel(dayEnd - cursor),
      });
    }
  }
  const totals = { Focus: 0, Meetings: 0, Breaks: 0, Personal: 0 };
  for (const block of modeled) {
    if (!block.overlap) totals[block.category] = (totals[block.category] || 0) + block.durationMin;
  }
  const totalMin = modeled.reduce((sum, block) => sum + block.durationMin, 0);
  const extra = {
    title: 'Time Blocking Planner',
    date: state.date,
    dateLabel: formatUsDate(state.date),
    longDate: formatUsLongDate(state.date),
    dayStart: state.dayStart,
    dayEnd: state.dayEnd,
    increment,
    blocks: modeled,
    timeline,
    totals,
    totalMin,
    totalLabel: formatHoursLabel(totalMin),
    focusLabel: formatHoursLabel(totals.Focus),
    paper: state.paper === 'a4' ? 'a4' : 'letter',
    orientation: state.orientation === 'landscape' ? 'landscape' : 'portrait',
  };
  return errors.length ? fail('time-blocking', errors, extra) : ok('time-blocking', extra);
}

export function csvEscape(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function seatingChartCsv(model) {
  const lines = ['Table,Shape,Seat,Guest'];
  for (const table of model.tables || []) {
    for (const seat of table.assignments || []) {
      lines.push([table.name, table.shape === 'rect' ? 'Rectangular' : 'Round', String(seat.seat), seat.name || ''].map(csvEscape).join(','));
    }
  }
  for (const guest of model.unseated || []) {
    lines.push(['Unseated', '', '', guest.name].map(csvEscape).join(','));
  }
  return `\uFEFF${lines.join('\n')}\n`;
}

export { EVENT_TYPES, CATEGORIES, PRIORITIES, STATUSES };
