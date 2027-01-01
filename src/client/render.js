import { pageCssSize } from './lib/paper.js';

/**
 * @param {HTMLElement} sheet
 * @param {any} model
 * @param {{ paper: string, orientation: string, style?: string }} options
 */
export function renderSheet(sheet, model, options) {
  const size = pageCssSize(options.paper, options.orientation);
  sheet.className = `sheet ${options.paper} ${options.orientation} style-${options.style || 'classic'}`;
  sheet.style.width = size.width;
  sheet.style.minHeight = size.height;
  sheet.replaceChildren();

  const title = document.createElement('h2');
  title.className = 'sheet-title';
  title.textContent = model.title;
  sheet.appendChild(title);

  switch (model.kind) {
    case 'monthly':
      renderMonthly(sheet, model, false);
      break;
    case 'yearly':
      renderYearly(sheet, model, options.orientation);
      break;
    case 'quarterly':
      renderQuarterly(sheet, model, options.orientation);
      break;
    case 'weekly-calendar':
      renderWeekly(sheet, model);
      break;
    case 'weekly-planner':
      renderPlanner(sheet, model, options.orientation);
      break;
    case 'class-schedule':
      renderClass(sheet, model);
      break;
    case 'checklist':
      renderChecklist(sheet, model);
      break;
    case 'grocery':
      renderGrocery(sheet, model);
      break;
    case 'habit-tracker':
      renderHabit(sheet, model);
      break;
    case 'todo':
      renderTodo(sheet, model);
      break;
    case 'daily-planner':
      renderDaily(sheet, model);
      break;
    case 'work-schedule':
      renderWork(sheet, model);
      break;
    default:
      break;
  }
}

/** @param {HTMLElement} sheet @param {any} model @param {boolean} mini */
function renderMonthly(sheet, model, mini) {
  if (model.holidaysOn && !mini) {
    const legend = document.createElement('p');
    legend.className = 'legend';
    legend.textContent = 'Red labels mark U.S. federal holidays.';
    sheet.appendChild(legend);
  }
  sheet.appendChild(monthTable(model, mini));
}

/** @param {any} model @param {boolean} mini @param {{ holidayMarks?: boolean }} [options] */
function monthTable(model, mini, options = {}) {
  const table = document.createElement('table');
  table.className = 'month-grid';
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  model.labels.forEach((label) => {
    const th = document.createElement('th');
    th.textContent = mini ? label.slice(0, 2) : label;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  model.weeks.forEach((week) => {
    const tr = document.createElement('tr');
    week.forEach((cell) => {
      const td = document.createElement('td');
      if (cell.day == null) {
        td.className = 'empty';
      } else {
        td.dataset.day = String(cell.day);
        td.dataset.weekday = cell.weekday;
        if (cell.weekend && model.weekendShade) td.classList.add('weekend');
        const num = document.createElement('span');
        num.className = 'day-num';
        num.textContent = String(cell.day);
        td.appendChild(num);
        if (cell.holiday) {
          if (options.holidayMarks) {
            td.classList.add('holiday-day');
            td.title = cell.holiday;
          } else {
            const hol = document.createElement('span');
            hol.className = 'holiday';
            hol.textContent = cell.holiday;
            td.appendChild(hol);
          }
        }
        if (cell.note) {
          const note = document.createElement('span');
          note.className = 'note';
          note.textContent = cell.note;
          td.appendChild(note);
        }
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  if (mini) table.classList.add('mini');
  return table;
}

/** @param {HTMLElement} sheet @param {any} model @param {string} orientation */
function renderYearly(sheet, model, orientation) {
  const wrap = document.createElement('div');
  wrap.className = `mini-months yearly ${orientation} yearly-grid`;
  model.months.forEach((month) => {
    const block = document.createElement('section');
    block.className = 'mini';
    block.dataset.month = month.title;
    const h = document.createElement('h3');
    h.textContent = month.title;
    block.appendChild(h);
    block.appendChild(monthTable(month, true, { holidayMarks: true }));
    wrap.appendChild(block);
  });
  sheet.appendChild(wrap);
  if (model.holidaysOn && model.holidayLegend?.entries?.length) {
    sheet.appendChild(renderYearlyHolidayLegend(model.holidayLegend));
  }
}

/** @param {{ title: string, entries: Array<{ label: string }> }} legend */
function renderYearlyHolidayLegend(legend) {
  const section = document.createElement('section');
  section.className = 'yearly-holidays';
  const heading = document.createElement('h3');
  heading.textContent = legend.title;
  section.appendChild(heading);
  const list = document.createElement('ul');
  for (const entry of legend.entries) {
    const item = document.createElement('li');
    item.textContent = entry.label;
    list.appendChild(item);
  }
  section.appendChild(list);
  return section;
}

/** @param {HTMLElement} sheet @param {any} model @param {string} orientation */
function renderQuarterly(sheet, model, orientation) {
  const wrap = document.createElement('div');
  wrap.className = `quarter-grid ${orientation}`;
  model.months.forEach((month) => {
    const block = document.createElement('section');
    block.dataset.month = month.title;
    const h = document.createElement('h3');
    h.textContent = month.title;
    block.appendChild(h);
    block.appendChild(monthTable(month, true));
    wrap.appendChild(block);
  });
  sheet.appendChild(wrap);
}

/** @param {HTMLElement} sheet @param {any} model */
function renderWeekly(sheet, model) {
  model.pages.forEach((page, pageIndex) => {
    if (pageIndex > 0) {
      const nextTitle = document.createElement('h3');
      nextTitle.textContent = page.title;
      sheet.appendChild(nextTitle);
    } else {
      sheet.querySelector('.sheet-title').textContent = page.title;
    }
    page.days.forEach((day) => {
      const box = document.createElement('div');
      box.className = 'week-day';
      box.dataset.weekday = day.weekday;
      box.dataset.day = String(day.day);
      const strong = document.createElement('strong');
      strong.textContent = `${day.weekday} ${day.day}`;
      box.appendChild(strong);
      if (model.showTimes) {
        const times = document.createElement('div');
        times.className = 'muted';
        times.textContent = 'Times';
        box.appendChild(times);
      }
      sheet.appendChild(box);
    });
  });
}

/** @param {HTMLElement} sheet @param {any} model @param {string} orientation */
function renderPlanner(sheet, model, orientation) {
  const wrap = document.createElement('div');
  wrap.className = `planner-wrap ${orientation}${model.side.length ? ' has-side' : ''}`;
  const grid = document.createElement('div');
  grid.className = 'planner-grid';
  model.days.forEach((day) => {
    const col = document.createElement('div');
    col.className = 'plan-col';
    col.dataset.weekday = day.weekday;
    col.dataset.day = String(day.day);
    col.textContent = day.label;
    grid.appendChild(col);
  });
  wrap.appendChild(grid);
  if (model.side.length) {
    const sideWrap = document.createElement('div');
    sideWrap.className = 'planner-side';
    model.side.forEach((label) => {
      const side = document.createElement('div');
      side.className = 'side-box';
      side.dataset.side = label;
      side.textContent = label;
      sideWrap.appendChild(side);
    });
    wrap.appendChild(sideWrap);
  }
  sheet.appendChild(wrap);
}

/** @param {HTMLElement} sheet @param {any} model */
function renderClass(sheet, model) {
  if (model.overlaps.length) {
    const warn = document.createElement('p');
    warn.className = 'legend';
    warn.id = 'overlap-warning';
    warn.textContent = `Overlap: ${model.overlaps.join('; ')}. The first class stays visible.`;
    sheet.appendChild(warn);
  }
  const table = document.createElement('table');
  table.className = 'class-grid';
  const head = document.createElement('tr');
  const corner = document.createElement('th');
  corner.textContent = 'Time';
  head.appendChild(corner);
  model.days.forEach((day) => {
    const th = document.createElement('th');
    th.textContent = day;
    th.dataset.dayName = day;
    head.appendChild(th);
  });
  table.appendChild(head);
  model.slots.forEach((slot) => {
    const tr = document.createElement('tr');
    tr.dataset.minutes = String(slot);
    const time = document.createElement('th');
    time.textContent = formatSlot(slot);
    tr.appendChild(time);
    model.days.forEach((day) => {
      const td = document.createElement('td');
      td.dataset.dayName = day;
      td.dataset.minutes = String(slot);
      const match = model.classes.find((item) => item.day === day && slot >= item.startMin && slot < item.endMin);
      if (match) {
        td.classList.add('busy');
        td.dataset.className = match.name;
        td.textContent = slot === match.startMin
          ? (match.room ? `${match.name} (${match.room})` : match.name)
          : match.name;
      }
      tr.appendChild(td);
    });
    table.appendChild(tr);
  });
  sheet.appendChild(table);
}

/** @param {number} minutes */
function formatSlot(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** @param {HTMLElement} sheet @param {any} model */
function renderChecklist(sheet, model) {
  const cols = document.createElement('div');
  cols.className = `check-cols${model.columns === 2 ? ' two' : ''}`;
  model.groups.forEach((items) => {
    const col = document.createElement('div');
    items.forEach((item) => col.appendChild(checkItem(item)));
    cols.appendChild(col);
  });
  sheet.appendChild(cols);
}

/** @param {HTMLElement} sheet @param {any} model */
function renderGrocery(sheet, model) {
  model.groups.forEach((group) => {
    if (group.category) {
      const h = document.createElement('h3');
      h.textContent = group.category;
      sheet.appendChild(h);
    }
    group.items.forEach((item) => sheet.appendChild(checkItem(item)));
  });
}

/** @param {string} item */
function checkItem(item) {
  const row = document.createElement('div');
  row.className = 'check-item';
  const box = document.createElement('span');
  box.className = 'box';
  const text = document.createElement('span');
  text.textContent = item;
  row.append(box, text);
  return row;
}

/** @param {HTMLElement} sheet @param {any} model */
function renderHabit(sheet, model) {
  const table = document.createElement('table');
  table.className = 'habit-grid';
  const head = document.createElement('tr');
  const corner = document.createElement('th');
  corner.textContent = 'Habit';
  head.appendChild(corner);
  model.days.forEach((day) => {
    const th = document.createElement('th');
    th.textContent = String(day);
    th.dataset.day = String(day);
    head.appendChild(th);
  });
  table.appendChild(head);
  model.habits.forEach((habit) => {
    const tr = document.createElement('tr');
    tr.dataset.habit = habit;
    const name = document.createElement('th');
    name.textContent = habit;
    tr.appendChild(name);
    model.days.forEach(() => tr.appendChild(document.createElement('td')));
    table.appendChild(tr);
  });
  sheet.appendChild(table);
}

/** @param {HTMLElement} sheet @param {any} model */
function renderTodo(sheet, model) {
  if (model.dateLabel) {
    const date = document.createElement('p');
    date.className = 'muted';
    date.style.textAlign = 'center';
    date.textContent = model.dateLabel;
    sheet.appendChild(date);
  }
  for (let i = 0; i < model.rows; i += 1) {
    const row = document.createElement('div');
    row.className = 'todo-row';
    if (model.priority) {
      const pri = document.createElement('span');
      pri.className = 'box todo-box';
      pri.dataset.priority = 'true';
      row.appendChild(pri);
    }
    const box = document.createElement('span');
    box.className = 'box todo-box';
    row.appendChild(box);
    sheet.appendChild(row);
  }
}

/** @param {HTMLElement} sheet @param {any} model */
function renderDaily(sheet, model) {
  const layout = document.createElement('div');
  layout.className = `daily-layout${model.showTodo || model.showNotes ? ' has-sides' : ''}`;
  const times = document.createElement('div');
  model.slots.forEach((slot) => {
    const row = document.createElement('div');
    row.className = 'daily-row';
    row.dataset.time = slot.label;
    row.textContent = slot.label;
    times.appendChild(row);
  });
  layout.appendChild(times);
  if (model.showTodo) {
    const todo = document.createElement('div');
    todo.className = 'side-box';
    todo.textContent = 'To-Do';
    layout.appendChild(todo);
  }
  if (model.showNotes) {
    const notes = document.createElement('div');
    notes.className = 'side-box';
    notes.textContent = 'Notes';
    layout.appendChild(notes);
  }
  sheet.appendChild(layout);
}

/** @param {HTMLElement} sheet @param {any} model */
function renderWork(sheet, model) {
  const table = document.createElement('table');
  table.className = 'work-grid';
  const head = document.createElement('tr');
  const corner = document.createElement('th');
  corner.textContent = 'Employee';
  head.appendChild(corner);
  model.days.forEach((day) => {
    const th = document.createElement('th');
    th.textContent = day.label;
    th.dataset.dayLabel = day.label;
    head.appendChild(th);
  });
  table.appendChild(head);
  model.employees.forEach((name) => {
    const tr = document.createElement('tr');
    tr.dataset.employee = name;
    const th = document.createElement('th');
    th.textContent = name;
    tr.appendChild(th);
    model.days.forEach((day) => {
      const td = document.createElement('td');
      const key = `${name}|${day.year}-${day.month}-${day.day}`;
      td.dataset.shiftKey = key;
      td.textContent = model.shifts[key] || '';
      tr.appendChild(td);
    });
    table.appendChild(tr);
  });
  sheet.appendChild(table);
}
