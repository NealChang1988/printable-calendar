export const EXTENSION_TOOLS = [
  'meeting-agenda',
  'teacher-planner',
  'trip-itinerary',
  'seating-chart',
  'project-planner',
  'goal-planner',
  'bullet-journal',
  'time-blocking',
];

export const EXTENSION_TOOL_PATHS = {
  'meeting-agenda': '/meeting-agenda-template',
  'teacher-planner': '/teacher-planner',
  'trip-itinerary': '/trip-itinerary-template',
  'seating-chart': '/seating-chart-maker',
  'project-planner': '/project-planner-template',
  'goal-planner': '/goal-planner',
  'bullet-journal': '/bullet-journal-template',
  'time-blocking': '/time-blocking-planner',
};

function agendaRow(topic, owner, minutes, notes = '') {
  return { topic, owner, minutes, notes };
}

function teacherPeriod(time, code, topic, materials) {
  return { time, code, topic, materials };
}

function teacherPeriodTime(index) {
  if (index < 4) return `${8 + index}:00 AM`;
  if (index === 4) return '1:00 PM';
  return `${index - 3}:00 PM`;
}

function tripActivity(time, activity, location, notes = '') {
  return { time, activity, location, notes };
}

function defaultGuests() {
  return Array.from({ length: 20 }, (_, index) => ({
    id: `g${index + 1}`,
    name: `Guest ${String(index + 1).padStart(2, '0')}`,
  }));
}

function defaultTables() {
  const guests = defaultGuests();
  return [1, 2, 3].map((n) => {
    const assignments = Array(8).fill(null);
    for (let seat = 0; seat < 8; seat += 1) {
      const guest = guests[(n - 1) * 8 + seat];
      assignments[seat] = guest ? guest.id : null;
    }
    return {
      id: `t${n}`,
      name: `Table ${n}`,
      shape: 'round',
      seats: 8,
      assignments,
    };
  });
}

export const EXTENSION_DEFAULTS = {
  'meeting-agenda': {
    title: 'Weekly team meeting',
    date: '2027-01-06',
    startTime: '9:00 AM',
    location: 'Conference Room B',
    rows: [
      agendaRow('Updates', 'Facilitator', 10, ''),
      agendaRow('Budget discussion', 'Finance lead', 20, ''),
      agendaRow('Break', '', 5, ''),
      agendaRow('Next steps', 'Project lead', 15, ''),
    ],
    actions: [
      { action: 'Send the revised budget notes', owner: 'Finance lead', due: '2027-01-08' },
    ],
    paper: 'letter',
    orientation: 'portrait',
  },
  'teacher-planner': {
    weekStart: '2027-01-04',
    includeWeekend: false,
    periodsPerDay: 5,
    days: defaultTeacherDays(false, 5),
    todos: ['Copy fraction worksheets', 'Email families about Friday quiz', 'Prepare lab bins'],
    paper: 'letter',
    orientation: 'landscape',
  },
  'trip-itinerary': {
    tripName: 'Coastal weekend',
    destination: 'Portland, Maine',
    startDate: '2027-04-10',
    dayCount: 3,
    activitiesPerDay: 4,
    days: defaultTripDays(),
    paper: 'letter',
    orientation: 'portrait',
  },
  'seating-chart': {
    eventType: 'Wedding',
    eventName: 'Jordan and Sam wedding reception',
    guests: defaultGuests(),
    tables: defaultTables(),
    saveOnDevice: false,
    paper: 'letter',
    orientation: 'landscape',
  },
  'project-planner': {
    projectName: 'Community adult flea market',
    goal: 'Open 20 vendor tables on Saturday morning and close with a clean lot.',
    startDate: '2027-02-01',
    endDate: '2027-02-26',
    sortBy: 'due',
    phases: ['Preparation', 'Execution', 'Review'],
    tasks: [
      { task: 'Reserve the community lot', owner: 'Coordinator', start: '2027-02-01', due: '2027-02-05', priority: 'High', status: 'Done', notes: 'Confirm insurance certificate.', phase: 'Preparation' },
      { task: 'Recruit adult vendors', owner: 'Outreach lead', start: '2027-02-03', due: '2027-02-12', priority: 'High', status: 'Done', notes: 'Need 20 tables.', phase: 'Preparation' },
      { task: 'Print vendor map and signs', owner: '', start: '2027-02-13', due: '2027-02-20', priority: 'Medium', status: 'In progress', notes: 'Use large type for the entrance.', phase: 'Preparation' },
      { task: 'Set up tables on Friday evening', owner: 'Setup crew', start: '2027-02-26', due: '2027-02-26', priority: 'High', status: 'Not started', notes: 'Arrive by 5:00 PM.', phase: 'Execution' },
      { task: 'Walk the lot after close', owner: 'Coordinator', start: '2027-02-26', due: '2027-02-26', priority: 'Medium', status: 'Not started', notes: 'Note leftover trash and lost items.', phase: 'Review' },
    ],
    paper: 'letter',
    orientation: 'landscape',
  },
  'goal-planner': {
    goals: [
      {
        title: 'Organize family photo albums',
        success: 'Four labeled albums finished',
        targetDate: '2027-03-31',
        steps: [
          { text: 'Gather loose prints from drawers', owner: 'Alex', due: '2027-02-14', done: true },
          { text: 'Sort photos by year', owner: 'Alex', due: '2027-02-28', done: false },
          { text: 'Buy four archival albums', owner: 'Jordan', due: '2027-03-07', done: false },
          { text: 'Label albums and store them on the shelf', owner: 'Alex', due: '2027-03-31', done: false },
        ],
      },
    ],
    weeklyReview: 'Which album is closest to done, and what is blocking the next step?',
    paper: 'letter',
    orientation: 'portrait',
  },
  'bullet-journal': {
    layout: 'daily',
    month: '01/2027',
    weekStart: 'sunday',
    grid: 'dot5mm',
    lineColor: '#c8c2b8',
    showKey: true,
    symbols: [
      { mark: '•', label: 'task' },
      { mark: '○', label: 'event' },
      { mark: '–', label: 'note' },
      { mark: '>', label: 'migrated' },
    ],
    tasksText: 'Renew library books',
    pageCount: 1,
    paper: 'letter',
    orientation: 'portrait',
  },
  'time-blocking': {
    date: '2027-01-05',
    dayStart: '8:00 AM',
    dayEnd: '5:00 PM',
    increment: 30,
    blocks: [
      { start: '8:00 AM', end: '10:00 AM', title: 'Focus', category: 'Focus' },
      { start: '10:00 AM', end: '12:00 PM', title: 'Meetings', category: 'Meetings' },
      { start: '12:00 PM', end: '1:00 PM', title: 'Break', category: 'Breaks' },
      { start: '1:00 PM', end: '5:00 PM', title: 'Focus', category: 'Focus' },
    ],
    paper: 'letter',
    orientation: 'portrait',
  },
};

function defaultTeacherDays(includeWeekend, periodsPerDay) {
  const labels = includeWeekend
    ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const topics = ['Fractions review', 'Reading workshop', 'Lab safety', 'Writing conference', 'Quiz prep'];
  return labels.map((label) => ({
    label,
    periods: Array.from({ length: periodsPerDay }, (_, index) => teacherPeriod(
      teacherPeriodTime(index),
      `Period ${index + 1}`,
      topics[index] || `Lesson ${index + 1}`,
      index === 0 ? 'Worksheet packet' : 'Notebook',
    )),
  }));
}

function defaultTripDays() {
  return [
    {
      date: '2027-04-10',
      lodging: 'Harbor Inn',
      activities: [
        tripActivity('9:00 AM', 'Train to Portland', 'North Station', 'Reserved coach seats'),
        tripActivity('12:30 PM', 'Lunch on the waterfront', 'Commercial Street', ''),
        tripActivity('3:00 PM', 'Walk the Old Port', 'Old Port', 'Bring a light jacket'),
        tripActivity('7:00 PM', 'Dinner reservation', 'Fore Street', 'Ask for a window table'),
      ],
    },
    {
      date: '2027-04-11',
      lodging: 'Harbor Inn',
      activities: [
        tripActivity('8:30 AM', 'Breakfast at the inn', 'Harbor Inn', ''),
        tripActivity('10:00 AM', 'Ferry to the islands', 'Casco Bay Lines', 'Check the return boat'),
        tripActivity('1:00 PM', 'Picnic lunch', 'Peaks Island', ''),
        tripActivity('6:30 PM', 'Sunset walk', 'Eastern Promenade', ''),
      ],
    },
    {
      date: '2027-04-12',
      lodging: 'Harbor Inn',
      activities: [
        tripActivity('9:00 AM', 'Museum visit', 'Portland Museum of Art', ''),
        tripActivity('12:00 PM', 'Lunch downtown', 'Congress Street', ''),
        tripActivity('2:30 PM', 'Train home', 'Portland Transportation Center', 'Arrive 20 minutes early'),
        tripActivity('6:00 PM', 'Unpack and rest', 'Home', ''),
      ],
    },
  ];
}

export function extensionDefaults(tool) {
  const base = EXTENSION_DEFAULTS[tool];
  return base ? structuredClone(base) : null;
}

export function blankExtensionState(tool) {
  const defaults = extensionDefaults(tool);
  if (!defaults) return null;
  if (tool === 'meeting-agenda') {
    return {
      ...defaults,
      title: '',
      location: '',
      rows: [{ topic: '', owner: '', minutes: 15, notes: '' }],
      actions: [],
    };
  }
  if (tool === 'teacher-planner') {
    return {
      ...defaults,
      days: defaultTeacherDays(defaults.includeWeekend, defaults.periodsPerDay).map((day) => ({
        label: day.label,
        periods: day.periods.map((period) => ({ ...period, topic: '', materials: '' })),
      })),
      todos: [''],
    };
  }
  if (tool === 'trip-itinerary') {
    return {
      ...defaults,
      tripName: '',
      destination: '',
      days: defaults.days.map((day) => ({
        ...day,
        lodging: '',
        activities: day.activities.map((item) => ({ ...item, activity: '', location: '', notes: '' })),
      })),
    };
  }
  if (tool === 'seating-chart') {
    return {
      ...defaults,
      eventName: '',
      guests: [],
      tables: defaultTables().map((table) => ({ ...table, assignments: Array(table.seats).fill(null) })),
      saveOnDevice: false,
    };
  }
  if (tool === 'project-planner') {
    return {
      ...defaults,
      projectName: '',
      goal: '',
      tasks: [{ task: '', owner: '', start: defaults.startDate, due: defaults.endDate, priority: 'Medium', status: 'Not started', notes: '', phase: 'Preparation' }],
    };
  }
  if (tool === 'goal-planner') {
    return {
      ...defaults,
      goals: [{ title: '', success: '', targetDate: defaults.goals[0].targetDate, steps: [{ text: '', owner: '', due: '', done: false }] }],
      weeklyReview: '',
    };
  }
  if (tool === 'bullet-journal') {
    return { ...defaults, tasksText: '', pageCount: 1 };
  }
  if (tool === 'time-blocking') {
    return { ...defaults, blocks: [] };
  }
  return defaults;
}

export { defaultTeacherDays, defaultTripDays, defaultGuests, defaultTables };
