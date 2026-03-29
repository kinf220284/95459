// State machine states
export const States = {
  NOT_STARTED: 'NOT_STARTED',
  MORNING_PENDING: 'MORNING_PENDING',
  WORK_HOURS: 'WORK_HOURS',
  LOGOFF_PENDING: 'LOGOFF_PENDING',
  EVENING_ACTIVE: 'EVENING_ACTIVE',
  BEDTIME: 'BEDTIME',
  SLEEP: 'SLEEP',
  // Rest day states (no traceback - start from current time block)
  REST_MORNING_PENDING: 'REST_MORNING_PENDING',
  REST_AFTERNOON_PENDING: 'REST_AFTERNOON_PENDING',
  REST_EVENING_PENDING: 'REST_EVENING_PENDING',
  REST_ACTIVE: 'REST_ACTIVE'
};

// Message types for communication between background and content scripts
export const MessageTypes = {
  GET_STATE: 'GET_STATE',
  STATE_CHANGED: 'STATE_CHANGED',
  SHOW_OVERLAY: 'SHOW_OVERLAY',
  HIDE_OVERLAY: 'HIDE_OVERLAY',
  SET_MORNING_INTENTION: 'SET_MORNING_INTENTION',
  SET_EVENING_TASK: 'SET_EVENING_TASK',
  COMPLETE_LOGOFF: 'COMPLETE_LOGOFF',
  DISMISS_PROMPT: 'DISMISS_PROMPT',
  COMPLETE_MICRO_ACTION: 'COMPLETE_MICRO_ACTION',
  ACKNOWLEDGE_BEDTIME: 'ACKNOWLEDGE_BEDTIME',
  TOGGLE_MUTE: 'TOGGLE_MUTE',
  GET_TODAY_DATA: 'GET_TODAY_DATA',
  UPDATE_BUBBLE_POSITION: 'UPDATE_BUBBLE_POSITION',
  // Dev/testing
  SET_DEV_TIME: 'SET_DEV_TIME',
  CLEAR_DEV_TIME: 'CLEAR_DEV_TIME',
  GET_DEV_SETTINGS: 'GET_DEV_SETTINGS',
  FORCE_STATE: 'FORCE_STATE'
};

// Overlay types
export const OverlayTypes = {
  MORNING_CHECKIN: 'MORNING_CHECKIN',
  LOGOFF_RITUAL: 'LOGOFF_RITUAL',
  EVENING_PROMPT: 'EVENING_PROMPT',
  TIRED_BRAIN: 'TIRED_BRAIN',
  ONBOARDING: 'ONBOARDING',
  BEDTIME_PIP: 'BEDTIME_PIP',
  // Rest day overlays
  REST_MORNING: 'REST_MORNING',
  REST_AFTERNOON: 'REST_AFTERNOON',
  REST_EVENING: 'REST_EVENING'
};

// Alarm names
export const AlarmNames = {
  LOGOFF_TIME: 'LOGOFF_TIME',
  BEDTIME: 'BEDTIME',
  MIDNIGHT_RESET: 'MIDNIGHT_RESET',
  EVENING_PROMPT: 'EVENING_PROMPT',
  // Rest day time block transitions
  REST_AFTERNOON: 'REST_AFTERNOON',  // 12pm
  REST_EVENING: 'REST_EVENING'       // 5pm
};

// Default settings
export const DefaultSettings = {
  logoffTime: '18:30',
  bedtime: '22:30',
  audioEnabled: true,
  volume: 0.7,
  weekendModeEnabled: true,
  restDays: [0, 6]  // Sunday=0, Saturday=6 (default rest days)
};

// Rest Activities based on Sonnentag's 4 recovery dimensions
// Peer-reviewed research from Journal of Organizational Behavior
export const RestActivities = {
  detachment: [
    // Mental disengagement from work (strongest effect on fatigue/exhaustion)
    "Put phone in another room for 1 hour",
    "Go somewhere with no screens",
    "Do something completely unrelated to work"
  ],
  relaxation: [
    // Low-activation calming activities
    "Slow deep breathing for 5 minutes",
    "Sit or lie down with eyes closed",
    "Listen to calming music"
  ],
  mastery: [
    // Challenging non-work activities
    "Work on a hobby or creative project",
    "Learn something new just for fun",
    "Play a game or solve a puzzle"
  ],
  control: [
    // Autonomy - choose what YOU want
    "Do whatever feels right (no shoulds)",
    "Spend time alone if you need it",
    "Connect with someone you care about"
  ]
};

// Dev/testing settings (not persisted by default)
export const DevSettings = {
  timeOverride: null,  // ISO string or null
  dateOverride: null   // YYYY-MM-DD or null
};

// Default log-off ritual checklist items
export const DefaultLogoffRitual = [
  "Close work applications",
  "Clear browser tabs",
  "Set 'away' status on work chat",
  "Take a deep breath"
];

// Design tokens
export const DesignTokens = {
  colorBg: 'rgba(26, 26, 46, 0.97)',
  colorAccent: '#c9a87c',
  colorText: '#ffffff',
  colorTextMuted: 'rgba(255, 255, 255, 0.7)',
  font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  radius: '16px'
};

// Timing constants
export const Timing = {
  BUTTON_DELAY_SECONDS: 4,
  EVENING_PROMPT_INTERVAL_MINUTES: 20,
  TIRED_BRAIN_THRESHOLD: 3,
  HISTORY_DAYS_TO_KEEP: 30
};

// Storage keys
export const StorageKeys = {
  TODAY: 'today',
  HISTORY: 'history',
  SETTINGS: 'settings',
  CURRENT_STATE: 'currentState',
  BUBBLE_POSITION: 'bubblePosition',
  FIRST_RUN: 'firstRun',
  DEV_SETTINGS: 'devSettings'
};
