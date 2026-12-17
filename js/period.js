// Daily TimeTrack — periods (v1.3).
// A period is a run of N days starting on a date you choose (e.g. 20 days from Dec 16 = Dec 16 – Jan 4).
// When it ends, the app asks whether to clear the sessions from before the new period.
// Pure date math on "YYYY-MM-DD" keys (local calendar days), so it can be tested on its own.

import { dateFromKey, localDateKey } from './time.js';

export const PERIOD_LENGTHS = [7, 14, 20, 30, 60, 90];
export const DEFAULT_PERIOD_LENGTH = 20;

/** "YYYY-MM-DD" plus n calendar days (handles month/year ends and daylight-saving changes). */
export function addDays(key, n) {
  const d = dateFromKey(key);
  d.setDate(d.getDate() + n);
  return localDateKey(d);
}

/** Whole calendar days from a to b (b - a). */
export function daysBetween(aKey, bKey) {
  return Math.round((dateFromKey(bKey) - dateFromKey(aKey)) / 86400000);
}

/** Last day of a period. */
export function periodEnd(start, length) {
  return addDays(start, length - 1);
}

/**
 * Where are we in the period?
 * @returns {{ start, end, length, day, ended, nextStart }}
 *   day       = 1-based day number today (can exceed length once it has ended)
 *   ended     = today is after the last day
 *   nextStart = start of the period that contains today (only meaningful when ended);
 *               if you were away for more than one period, it skips ahead to the current one.
 */
export function periodStatus(period, todayKey) {
  const { start, length } = period;
  const end = periodEnd(start, length);
  const passed = daysBetween(start, todayKey);
  const ended = passed >= length;
  const nextStart = ended ? addDays(start, Math.floor(passed / length) * length) : start;
  return { start, end, length, day: passed + 1, ended, nextStart };
}

/** Is a stored period object usable? */
export function validPeriod(p) {
  return !!p && /^\d{4}-\d{2}-\d{2}$/.test(p.start || '') && PERIOD_LENGTHS.includes(p.length);
}
