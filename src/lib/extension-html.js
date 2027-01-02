import { escapeHtml } from './us-format.js';

/**
 * @param {any} model
 * @param {{ paper?: string, orientation?: string }} [options]
 */
export function renderExtensionSheetHtml(model, options = {}) {
  const paper = options.paper || model.paper || 'letter';
  const orientation = options.orientation || model.orientation || 'portrait';
  const inner = sheetBody(model);
  return `<article class="sheet ${paper} ${orientation} extension-sheet" id="print-root">${inner}</article>`;
}

function sheetBody(model) {
  if (!model) return '<p>Preview unavailable.</p>';
  switch (model.kind) {
    case 'meeting-agenda':
      return agendaHtml(model);
    case 'teacher-planner':
      return teacherHtml(model);
    case 'trip-itinerary':
      return tripHtml(model);
    case 'seating-chart':
      return seatingHtml(model);
    case 'project-planner':
      return projectHtml(model);
    case 'goal-planner':
      return goalHtml(model);
    case 'bullet-journal':
      return journalHtml(model);
    case 'time-blocking':
      return blockingHtml(model);
    default:
      return '<p>Preview unavailable.</p>';
  }
}

function agendaHtml(model) {
  const rows = (model.rows || []).map((row) => `
    <tr>
      <td>${escapeHtml(row.startLabel)}</td>
      <td>${escapeHtml(row.topic)}</td>
      <td>${escapeHtml(row.owner)}</td>
      <td>${escapeHtml(String(row.minutes))}</td>
      <td>${escapeHtml(row.notes)}</td>
    </tr>`).join('');
  const actions = (model.actions || []).map((item) => `
    <tr>
      <td>${escapeHtml(item.action)}</td>
      <td>${escapeHtml(item.owner)}</td>
      <td>${escapeHtml(item.dueLabel)}</td>
    </tr>`).join('');
  return `
    <h2 class="sheet-title">${escapeHtml(model.title)}</h2>
    <p class="sheet-meta">${escapeHtml(model.longDate || model.dateLabel)} · Start ${escapeHtml(model.startTime || '')}${model.location ? ` · ${escapeHtml(model.location)}` : ''}</p>
    <div class="table-scroll">
      <table class="plan-table">
        <thead><tr><th>Time</th><th>Topic</th><th>Owner role</th><th>Minutes</th><th>Decision or notes</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="sheet-meta">Ends ${escapeHtml(model.endLabel || '')} · Total ${escapeHtml(String(model.totalMinutes || 0))} min</p>
    <h3>Action items</h3>
    <div class="table-scroll">
      <table class="plan-table">
        <thead><tr><th>Action</th><th>Owner role</th><th>Due date</th></tr></thead>
        <tbody>${actions || '<tr><td colspan="3">No action items yet.</td></tr>'}</tbody>
      </table>
    </div>`;
}

function teacherHtml(model) {
  const periods = model.periodsPerDay || 0;
  const head = `<tr><th>Period</th>${(model.days || []).map((day) => `<th>${escapeHtml(day.weekday)}<br>${escapeHtml(day.dateLabel)}</th>`).join('')}</tr>`;
  const body = Array.from({ length: periods }, (_, index) => {
    const cells = (model.days || []).map((day) => {
      const period = day.periods[index] || {};
      return `<td><strong>${escapeHtml(period.code)}</strong><br>${escapeHtml(period.time)}<br>${escapeHtml(period.topic)}<br><span class="muted">${escapeHtml(period.materials)}</span></td>`;
    }).join('');
    return `<tr><th>Period ${index + 1}</th>${cells}</tr>`;
  }).join('');
  const todos = (model.todos || []).map((item) => `<li>${escapeHtml(item)}</li>`).join('') || '<li></li><li></li><li></li>';
  return `
    <h2 class="sheet-title">Teacher Planner</h2>
    <p class="sheet-meta">Week of ${escapeHtml(model.weekLabel || '')}</p>
    <div class="teacher-layout">
      <div class="table-scroll">
        <table class="plan-table teacher-grid">${head}${body}</table>
      </div>
      <aside class="teacher-todos">
        <h3>Teacher to-do</h3>
        <ul>${todos}</ul>
      </aside>
    </div>`;
}

function tripHtml(model) {
  const days = (model.days || []).map((day) => {
    const rows = (day.activities || []).map((item) => `
      <tr>
        <td>${escapeHtml(item.time)}</td>
        <td>${escapeHtml(item.activity)}</td>
        <td>${escapeHtml(item.location)}</td>
        <td>${escapeHtml(item.notes)}</td>
      </tr>`).join('');
    return `
      <section class="trip-day">
        <h3>${escapeHtml(day.longDate)}</h3>
        <p class="sheet-meta">Lodging: ${escapeHtml(day.lodging || '—')}</p>
        <div class="table-scroll">
          <table class="plan-table">
            <thead><tr><th>Local time</th><th>Activity</th><th>Location</th><th>Notes</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>`;
  }).join('');
  return `
    <h2 class="sheet-title">${escapeHtml(model.title)}</h2>
    <p class="sheet-meta">${escapeHtml(model.destination || '')}</p>
    ${days}`;
}

function seatingHtml(model) {
  const tables = (model.tables || []).map((table) => {
    const seats = (table.assignments || []).map((seat, index) => {
      const seatNumber = seat && seat.seat ? seat.seat : index + 1;
      const seatName = seat && seat.name ? seat.name : '';
      return `
      <li class="seat ${table.shape}" data-table="${escapeHtml(table.id)}" data-seat="${seatNumber - 1}">
        <span class="seat-num">${seatNumber}</span>
        <span class="seat-name">${escapeHtml(seatName || 'Empty')}</span>
      </li>`;
    }).join('');
    return `
      <section class="seat-table ${table.shape}">
        <h3>${escapeHtml(table.name)} · ${table.shape === 'rect' ? 'Rectangular' : 'Round'} · ${table.seats} seats</h3>
        <ol class="seat-list">${seats}</ol>
      </section>`;
  }).join('');
  const unseated = (model.unseated || []).map((guest) => `<li data-guest="${escapeHtml(guest.id)}">${escapeHtml(guest.name)}</li>`).join('') || '<li>None</li>';
  return `
    <h2 class="sheet-title">${escapeHtml(model.title)}</h2>
    <p class="sheet-meta">${escapeHtml(model.eventType || '')} · ${escapeHtml(String(model.totalGuests || 0))} guests · ${escapeHtml(String(model.unseatedCount || 0))} unseated</p>
    <div class="seat-grid">${tables}</div>
    <h3>Unseated guests</h3>
    <ul class="unseated-list">${unseated}</ul>`;
}

function projectHtml(model) {
  const phases = model.phases || [];
  const groups = phases.map((phase) => {
    const rows = (model.tasks || []).filter((task) => task.phase === phase).map((task) => `
    <tr class="${task.flagged ? 'row-error' : ''}">
      <td>${escapeHtml(task.task)}</td>
      <td>${escapeHtml(task.owner)}</td>
      <td>${escapeHtml(task.startLabel)}</td>
      <td>${escapeHtml(task.dueLabel)}</td>
      <td>${escapeHtml(task.priority)}</td>
      <td>${escapeHtml(task.status)}</td>
      <td>${escapeHtml(task.notes)}</td>
    </tr>`).join('');
    return `
      <h3 class="phase-heading">${escapeHtml(phase)}</h3>
      <div class="table-scroll">
        <table class="plan-table">
          <thead><tr><th>Task</th><th>Owner role</th><th>Start date</th><th>Due date</th><th>Priority</th><th>Status</th><th>Notes</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7">No tasks in this phase.</td></tr>'}</tbody>
        </table>
      </div>`;
  }).join('');
  return `
    <h2 class="sheet-title">${escapeHtml(model.title)}</h2>
    <p class="sheet-meta">${escapeHtml(model.rangeLabel || '')}</p>
    <p>${escapeHtml(model.goal || '')}</p>
    <p class="sheet-meta">${escapeHtml(model.progressLabel || '')}</p>
    ${groups}`;
}

function goalHtml(model) {
  const goals = (model.goals || []).map((goal) => {
    const steps = (goal.steps || []).map((step) => `
      <tr>
        <td>${step.done ? '☑' : '☐'}</td>
        <td>${escapeHtml(step.text)}</td>
        <td>${escapeHtml(step.owner)}</td>
        <td>${escapeHtml(step.dueLabel)}</td>
      </tr>`).join('');
    return `
      <section class="goal-block">
        <h3>${escapeHtml(goal.title)}</h3>
        <p>Success: ${escapeHtml(goal.success || '')}</p>
        <p class="sheet-meta">Target ${escapeHtml(goal.targetLabel || '')} · ${escapeHtml(goal.progressLabel || '')}</p>
        <div class="table-scroll">
          <table class="plan-table">
            <thead><tr><th>Done</th><th>Action step</th><th>Owner</th><th>Due date</th></tr></thead>
            <tbody>${steps}</tbody>
          </table>
        </div>
      </section>`;
  }).join('');
  return `
    <h2 class="sheet-title">Goal Planner</h2>
    ${goals}
    <h3>Weekly review</h3>
    <p>${escapeHtml(model.weeklyReview || '')}</p>`;
}

function journalHtml(model) {
  const gridClass = `journal-grid grid-${model.grid || 'dot5mm'}`;
  const key = model.showKey
    ? `<p class="journal-key">${(model.symbols || []).map((item) => `${escapeHtml(item.mark)} ${escapeHtml(item.label)}`).join(' · ')}</p>`
    : '';
  const tasks = (model.tasks || []).map((task) => `<li>• ${escapeHtml(task)}</li>`).join('');
  let body = '';
  if (model.layout === 'monthly') {
    body = `<ol class="journal-month">${(model.rows || []).map((row) => `<li><strong>${escapeHtml(row.dateLabel)}</strong> ${escapeHtml(row.weekday)}</li>`).join('')}</ol>`;
  } else if (model.layout === 'weekly') {
    body = `<div class="journal-week">${(model.weekDays || []).map((label) => `<section><h3>${escapeHtml(label)}</h3></section>`).join('')}</div>`;
  } else if (model.layout === 'index') {
    body = `<ol class="journal-index">${Array.from({ length: 20 }, (_, i) => `<li>Page ${i + 1}</li>`).join('')}</ol>`;
  } else {
    body = `<p class="sheet-meta">${escapeHtml(model.monthLabel || '')} daily log</p><ul>${tasks}</ul><div class="journal-write"></div>`;
  }
  const pages = Array.from({ length: model.pageCount || 1 }, (_, index) => `
    <section class="journal-page ${gridClass}" data-page="${index + 1}">
      <h2 class="sheet-title">Bullet Journal · Page ${index + 1}</h2>
      ${key}
      ${body}
    </section>`).join('');
  return pages;
}

function blockingHtml(model) {
  const rows = (model.timeline || []).map((item) => `
    <tr class="${item.overlap ? 'row-error' : ''} cat-${escapeHtml((item.category || 'open').toLowerCase())}">
      <td>${escapeHtml(item.rangeLabel)}</td>
      <td>${escapeHtml(item.title)}</td>
      <td>${escapeHtml(item.category)}</td>
      <td>${escapeHtml(item.durationLabel)}</td>
    </tr>`).join('');
  return `
    <h2 class="sheet-title">Time Blocking Planner</h2>
    <p class="sheet-meta">${escapeHtml(model.longDate || model.dateLabel)} · ${escapeHtml(model.dayStart || '')} to ${escapeHtml(model.dayEnd || '')}</p>
    <p class="sheet-meta">Total ${escapeHtml(model.totalLabel || '')} · Focus ${escapeHtml(model.focusLabel || '')}</p>
    ${model.ok === false && (model.blocks || []).some((block) => block.overlap) ? '<p class="overlap-banner">Two or more time blocks overlap. Change the highlighted start or end times so each block occupies its own minutes.</p>' : ''}
    <div class="table-scroll">
      <table class="plan-table">
        <thead><tr><th>Time</th><th>Block</th><th>Category</th><th>Length</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="legend-text">Focus, Meetings, Breaks, and Personal are labeled in text so the page still reads in black and white.</p>`;
}

export function renderExtensionPreviewFallback(model, options) {
  return renderExtensionSheetHtml(model, options);
}
