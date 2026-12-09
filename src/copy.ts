// Every user-facing string lives here, so Spanish can be added later.

const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

export const copy = {
  appName: 'Sidedoor',
  appDescription: 'A task list that gets you from stuck to doing something useful.',
  locale: 'en-US',

  tabs: {
    now: 'Now',
    list: 'List',
    repeats: 'Repeats',
  },
  tabsLabel: 'Main',

  settings: 'Settings',
  back: 'Back',
  undo: 'Undo',

  capture: {
    label: "What's on your mind?",
    add: 'Add',
    shortcut: 'Add a thought',
    saved: (title: string) => `Saved. ${title}`,
    howOften: 'How often',
    mic: 'Speak a task',
    stopMic: 'Stop listening',
    listening: 'Listening. Tap the mic to stop.',
    nothingHeard: "Didn't catch that. Try again or type it.",
    useDictation: 'To speak, use the dictation key on your keyboard.',
    micBlocked: 'The mic is blocked. Allow it in your browser settings, or type it.',
  },
  kinds: {
    once: 'One time',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
  },
  when: {
    today: 'today',
    tomorrow: 'tomorrow',
    until: (day: string) => `until ${day}`,
  },
  rule: {
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    shortDays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    ordinal,
    daily: 'Every day',
    weekdays: 'Weekdays',
    weekends: 'Weekends',
    weekly: (day: string) => `Every ${day}`,
    monthly: (day: number) => `Monthly on the ${ordinal(day)}`,
    interval: (days: number) => `Every ${days} days`,
  },

  now: {
    screenName: 'Now',
    empty: "Nothing here yet. Add one thing that's on your mind.",
  },
  list: {
    screenName: 'List',
    doneToday: (n: number) => `Done today: ${n}`,
    empty: {
      daily: 'Nothing left today',
      weekly: 'Nothing left this week',
      monthly: 'Nothing left this month',
      once: 'Nothing here yet',
    },
    showMore: (n: number) => `Show ${n} more`,
    showFewer: 'Show fewer',
    firstStep: 'First step',
    time: 'Time',
    times: { 5: '5 minutes', 20: '20 minutes', 60: 'An hour' },
    effort: 'Effort',
    efforts: { 1: 'Easy', 2: 'Medium', 3: 'Hard' },
    important: 'Important',
    due: 'Due date',
    repeat: 'Repeat',
    notToday: 'Not today',
    notNeeded: 'Not needed',
    smaller: 'Make it smaller, or let it go?',
    keep: 'Keep this for next time?',
    everyTime: 'Every time',
    justThisOne: 'Just this one',
  },
  repeats: {
    screenName: 'Repeats',
    empty: 'Nothing repeats yet.',
    emptyHint: 'Add one below and choose Daily, Weekly or Monthly.',
    groups: { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', interval: 'Custom' },
    name: 'Name',
    howOften: 'How often',
    whichDays: 'Which days',
    whichDay: 'Which day',
    dayOfMonth: 'Day of the month',
    shortMonths: 'In shorter months, the last day.',
    everyDays: 'Every how many days',
    pause: 'Pause',
    resume: 'Resume',
    delete: 'Delete',
    paused: (rule: string) => `${rule}. Paused.`,
    next: (day: string) => `Next one: ${day}`,
  },
  settingsScreen: {
    empty: 'Nothing to change yet.',
  },
} as const
