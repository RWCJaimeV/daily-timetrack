// Daily TimeTrack — "check-in" rules (when to ask "Start the clock?" / "Still working?").
// Pure functions only, so they can be tested without a browser.

import { elapsedMs, parseISO } from './time.js';

/** Don't ask again within this time after the last question (coffee-break protection). */
export const QUIET_MS = 10 * 60 * 1000;
/** Ignore very short screen locks. */
export const MIN_LOCK_MS = 5 * 60 * 1000;
/** If the app was hidden this long (and lock detection isn't available), ask on return. */
export const RETURN_AFTER_MS = 15 * 60 * 1000;
/** A running session longer than this gets a "did you forget to finish?" hint. */
export const LONG_RUNNING_MS = 12 * 60 * 60 * 1000;

/**
 * Should we show the check-in now?
 * @param {object} p
 * @param {Date}   p.now
 * @param {string} [p.lastCheckinAt]  ISO of the last time we asked
 * @param {string} [p.lockedAt]       ISO of when the screen was locked (if known)
 * @param {'launch'|'unlock'|'return'} p.source
 */
export function shouldCheckIn({ now, lastCheckinAt = null, lockedAt = null, source }) {
  const last = parseISO(lastCheckinAt);
  if (last && now.getTime() - last.getTime() < QUIET_MS) return false;
  if (source === 'unlock') {
    const locked = parseISO(lockedAt);
    if (locked && now.getTime() - locked.getTime() < MIN_LOCK_MS) return false;
  }
  return true;
}

/**
 * What should the check-in say?
 * Returns { kind: 'start' } or
 *         { kind: 'running', elapsedMs, longRunning, lockOfferAt }
 * lockOfferAt = ISO time to offer "Finish at <lock time>", or null.
 */
export function buildCheckIn({ active, now, lockedAt = null }) {
  if (!active) return { kind: 'start' };
  const ms = elapsedMs(active.startAt, null, now);
  const locked = parseISO(lockedAt);
  const start = parseISO(active.startAt);
  const lockOfferAt = locked
    && locked.getTime() > start.getTime()
    && now.getTime() - locked.getTime() >= MIN_LOCK_MS
    ? locked.toISOString() : null;
  return { kind: 'running', elapsedMs: ms, longRunning: ms >= LONG_RUNNING_MS, lockOfferAt };
}
