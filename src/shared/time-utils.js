// Dev time override (set by dev tools)
let devTimeOverride = null;
let devDateOverride = null;

/**
 * Set dev time override for testing
 */
export function setDevTimeOverride(isoString) {
  devTimeOverride = isoString ? new Date(isoString) : null;
}

/**
 * Set dev date override for testing
 */
export function setDevDateOverride(dateString) {
  devDateOverride = dateString || null;
}

/**
 * Clear all dev overrides
 */
export function clearDevOverrides() {
  devTimeOverride = null;
  devDateOverride = null;
}

/**
 * Get current date/time (respects dev override)
 */
export function getNow() {
  if (devTimeOverride) {
    return new Date(devTimeOverride);
  }
  return new Date();
}

/**
 * Get today's date as YYYY-MM-DD string
 */
export function getTodayDateString() {
  if (devDateOverride) {
    return devDateOverride;
  }
  return getNow().toISOString().split('T')[0];
}

/**
 * Parse a time string (HH:MM) into hours and minutes
 */
export function parseTimeString(timeStr) {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return { hours, minutes };
}

/**
 * Get a Date object for a specific time today
 */
export function getTimeToday(timeStr) {
  const { hours, minutes } = parseTimeString(timeStr);
  const date = getNow();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/**
 * Check if current time is past a given time string
 */
export function isPastTime(timeStr) {
  const targetTime = getTimeToday(timeStr);
  return getNow() >= targetTime;
}

/**
 * Check if current time is between two time strings
 */
export function isTimeBetween(startTimeStr, endTimeStr) {
  const now = getNow();
  const start = getTimeToday(startTimeStr);
  const end = getTimeToday(endTimeStr);
  return now >= start && now < end;
}

/**
 * Get milliseconds until a specific time today (or tomorrow if past)
 */
export function getMillisecondsUntil(timeStr) {
  const targetTime = getTimeToday(timeStr);
  const now = getNow();

  if (targetTime <= now) {
    // Time has passed, calculate for tomorrow
    targetTime.setDate(targetTime.getDate() + 1);
  }

  return targetTime.getTime() - now.getTime();
}

/**
 * Get milliseconds until midnight
 */
export function getMillisecondsUntilMidnight() {
  const now = getNow();
  const midnight = new Date(now);
  midnight.setDate(midnight.getDate() + 1);
  midnight.setHours(0, 0, 0, 0);
  return midnight.getTime() - now.getTime();
}

/**
 * Format time for display (12-hour format)
 */
export function formatTimeDisplay(timeStr) {
  const { hours, minutes } = parseTimeString(timeStr);
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 || 12;
  const displayMinutes = minutes.toString().padStart(2, '0');
  return `${displayHours}:${displayMinutes} ${period}`;
}

/**
 * Check if it's a new day compared to a stored date string
 */
export function isNewDay(storedDateStr) {
  return getTodayDateString() !== storedDateStr;
}

/**
 * Check if current time is after midnight but before morning (sleep hours)
 */
export function isAfterMidnight() {
  const hour = getNow().getHours();
  return hour >= 0 && hour < 5; // 12am - 5am considered "after midnight"
}

/**
 * Check if today is a weekend (Saturday or Sunday)
 */
export function isWeekend() {
  const day = getNow().getDay();
  return day === 0 || day === 6; // 0 = Sunday, 6 = Saturday
}

/**
 * Get current day of week (0-6, Sunday-Saturday)
 */
export function getDayOfWeek() {
  return getNow().getDay();
}

/**
 * Check if today is a rest day based on user's configured rest days
 * @param {number[]} restDays - Array of day numbers (0=Sunday, 6=Saturday)
 */
export function isRestDay(restDays = [0, 6]) {
  const day = getNow().getDay();
  return restDays.includes(day);
}

/**
 * Get current time block for rest day overlays
 * @returns {'morning' | 'afternoon' | 'evening'}
 */
export function getTimeBlock() {
  const hour = getNow().getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

/**
 * Check if it's morning hours (before logoff time, reasonable start time)
 */
export function isMorningTime(logoffTime = '18:30') {
  const hour = getNow().getHours();
  // After 5am and before logoff time
  return hour >= 5 && !isPastTime(logoffTime);
}

/**
 * Check if the evening goal is locked (2 hours before logoff time)
 * Goals lock to implement pre-commitment device from behavioral economics research
 * @param {string} logoffTime - Logoff time in HH:MM format
 * @returns {boolean} True if goal is locked
 */
export function isGoalLocked(logoffTime = '18:30') {
  const logoffDate = getTimeToday(logoffTime);
  const lockTime = new Date(logoffDate.getTime() - (2 * 60 * 60 * 1000)); // 2 hours before
  return getNow() >= lockTime;
}

/**
 * Get the lock time for a given logoff time
 * @param {string} logoffTime - Logoff time in HH:MM format
 * @returns {Date} The time when the goal becomes locked
 */
export function getGoalLockTime(logoffTime = '18:30') {
  const logoffDate = getTimeToday(logoffTime);
  return new Date(logoffDate.getTime() - (2 * 60 * 60 * 1000)); // 2 hours before
}
