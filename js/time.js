// Daily TimeTrack — time helpers.
// Rule: timestamps are STORED as ISO 8601 UTC strings (e.g. "2026-12-16T04:00:00.000Z")
// and DISPLAYED in the device's local timezone. Durations are always the real
// difference between two timestamps — never a counter that is incremented.

/** Current moment as an ISO 8601 UTC string. */
export function nowISO(now = new Date()) {
  return now.toISOString();
}

/** Parse an ISO string into a Date, or null if invalid. */
export function parseISO(iso) {
  if (typeof iso !== 'string' || !iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Local calendar date ("YYYY-MM-DD") of a moment, in the device timezone. */
export function localDateKey(dateOrISO) {
  const d = typeof dateOrISO === 'string' ? parseISO(dateOrISO) : dateOrISO;
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Turn a "YYYY-MM-DD" key back into a local Date at midnight. */
export function dateFromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Milliseconds between start and end (end defaults to "now"). Never negative. */
export function elapsedMs(startISO, endISO = null, now = new Date()) {
  const start = parseISO(startISO);
  if (!start) return 0;
  const end = endISO ? parseISO(endISO) : now;
  if (!end) return 0;
  return Math.max(0, end.getTime() - start.getTime());
}

/** Split milliseconds into whole hours / minutes / seconds (floored). */
export function splitMs(ms) {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

/** Live timer text: "HH:MM:SS" (hours can exceed 24). */
export function formatClock(ms) {
  const { hours, minutes, seconds } = splitMs(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Duration text in hours and minutes: "8h 00m". Labels come from i18n.
 * round=false (default) floors — used for running sessions so it never runs ahead
 * of the live timer. round=true rounds to the nearest minute — used for completed
 * sessions, so 10:00:20 PM -> 5:30:00 AM shows "7h 30m", matching the displayed times.
 */
export function formatHM(ms, labels = { h: 'h', m: 'm' }, { round = false } = {}) {
  const value = round ? Math.round(Math.max(0, ms) / 60000) * 60000 : ms;
  const { hours, minutes } = splitMs(value);
  return `${hours}${labels.h} ${String(minutes).padStart(2, '0')}${labels.m}`;
}

/** ISO -> value for <input type="datetime-local"> ("YYYY-MM-DDTHH:MM"), local time. */
export function toInputValue(iso) {
  const d = parseISO(iso);
  if (!d) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${localDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * <input type="datetime-local"> value -> ISO UTC string, interpreting the value
 * as LOCAL time. Parsed by hand so every browser behaves the same way.
 */
export function fromInputValue(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value || '');
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map((v, i) => (i === 0 ? v : Number(v || 0)));
  const date = new Date(y, mo - 1, d, h, mi, s, 0);
  if (Number.isNaN(date.getTime())) return null;
  // Reject impossible dates like Feb 31 that JS would silently roll over.
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date.toISOString();
}

/** The device's IANA timezone name, e.g. "America/Mexico_City". */
export function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
