// Daily TimeTrack — session rules (no UI code here, so it can be tested on its own).
//
// Key rules
// - Only one session can be active at a time.
// - A session belongs to the LOCAL DATE ON WHICH IT STARTED (startLocalDate),
//   even if it finishes after midnight. Sessions are never split.
// - Duration = endAt - startAt, using real timestamps.
// - Every operation reloads from storage first, so two open tabs cannot
//   create two active sessions.

import { elapsedMs, localDateKey, nowISO, parseISO, deviceTimeZone } from './time.js';
import { emptyData } from './storage.js';

export const STATUS = Object.freeze({ ACTIVE: 'active', COMPLETED: 'completed' });

/** Small tolerance so a device clock a few seconds off doesn't block edits. */
const FUTURE_TOLERANCE_MS = 60 * 1000;

export class SessionError extends Error {
  constructor(code, message, detail = null) {
    super(message || code);
    this.name = 'SessionError';
    this.code = code; // used by the UI to pick a translated message
    this.detail = detail; // e.g. the session it overlaps with
  }
}

/** Do two time ranges overlap? Ranges touching end-to-start do NOT overlap. */
function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function defaultId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // Fallback (older browsers): RFC 4122 v4 style
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export class SessionService {
  /**
   * @param {object} opts
   * @param {{load: Function, save: Function}} opts.store
   * @param {() => Date} [opts.now]       injectable clock (tests)
   * @param {() => string} [opts.newId]   injectable id generator (tests)
   * @param {string} [opts.deviceId]      which device made the change (for Phase 2)
   */
  constructor({ store, now = () => new Date(), newId = defaultId, deviceId = 'local' }) {
    this.store = store;
    this.now = now;
    this.newId = newId;
    this.deviceId = deviceId;
  }

  // ---------- reading ----------

  /** All non-deleted sessions, newest start first. */
  list() {
    return this._visible(this.store.load()).sort(
      (a, b) => parseISO(b.startAt).getTime() - parseISO(a.startAt).getTime(),
    );
  }

  getActive() {
    return this._visible(this.store.load()).find((s) => s.status === STATUS.ACTIVE) || null;
  }

  get(id) {
    return this._visible(this.store.load()).find((s) => s.id === id) || null;
  }

  /** Elapsed ms for a session (live for active ones). */
  durationOf(session) {
    return elapsedMs(session.startAt, session.endAt, this.now());
  }

  /** Total ms per start date, e.g. { "2026-12-15": 28800000 } (active counted live). */
  totalsByDate() {
    const totals = {};
    for (const s of this.list()) {
      totals[s.startLocalDate] = (totals[s.startLocalDate] || 0) + this.durationOf(s);
    }
    return totals;
  }

  // ---------- actions ----------

  start() {
    const data = this.store.load();
    if (this._visible(data).some((s) => s.status === STATUS.ACTIVE)) {
      throw new SessionError('ACTIVE_EXISTS');
    }
    const now = this.now();
    const ts = nowISO(now);
    const session = {
      id: this.newId(),
      startAt: ts,
      endAt: null,
      status: STATUS.ACTIVE,
      startLocalDate: localDateKey(now),
      timeZone: deviceTimeZone(),
      durationMs: null,
      source: 'timer',   // 'timer' = Start button, 'manual' = added by hand
      edited: false,     // true once its times were changed by hand
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      deviceId: this.deviceId,
    };
    data.sessions.push(session);
    this.store.save(data); // saved immediately
    return { ...session };
  }

  /**
   * FINISH the active session.
   * @param {string} [atISO] optional earlier finish time (e.g. when the PC was locked).
   *   It is clamped so it is never before the start and never after "now".
   */
  finish(atISO = null) {
    return this._mutateActive((s, now) => {
      let end = now;
      const at = atISO ? parseISO(atISO) : null;
      if (at && at.getTime() < now.getTime()) end = at;
      const ts = nowISO(end);
      s.endAt = ts < s.startAt ? s.startAt : ts; // never before the start
      s.status = STATUS.COMPLETED;
    });
  }

  /** RESTART: replace the active session's start with "now" (same record). */
  restart() {
    return this._mutateActive((s, now) => {
      s.startAt = nowISO(now);
      s.startLocalDate = localDateKey(now);
      s.timeZone = deviceTimeZone();
    });
  }

  /**
   * EDIT / ADJUST FINISH.
   * changes: { startAt?: ISO, endAt?: ISO }  (omit a field to keep it)
   * - Active sessions: only startAt can change (use finish() to end them).
   * - Completed sessions: both can change; finish may not be before start.
   */
  edit(id, changes = {}) {
    const data = this.store.load();
    const s = this._find(data, id);
    const now = this.now();

    const nextStart = changes.startAt !== undefined ? changes.startAt : s.startAt;
    const nextEnd = s.status === STATUS.ACTIVE ? null
      : (changes.endAt !== undefined ? changes.endAt : s.endAt);

    const startDate = parseISO(nextStart);
    if (!startDate) throw new SessionError('INVALID_DATE');
    if (startDate.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) throw new SessionError('FUTURE_START');

    if (s.status === STATUS.COMPLETED) {
      const endDate = parseISO(nextEnd);
      if (!endDate) throw new SessionError('INVALID_DATE');
      if (endDate.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) throw new SessionError('FUTURE_END');
      if (endDate.getTime() < startDate.getTime()) throw new SessionError('END_BEFORE_START');
    }

    const overlap = this._findOverlap(data, startDate.getTime(),
      s.status === STATUS.COMPLETED ? parseISO(nextEnd).getTime() : now.getTime(), s.id, now);
    if (overlap) throw new SessionError('OVERLAP', null, { ...overlap });

    const before = `${s.startAt}|${s.endAt}`;
    if (nextStart !== s.startAt) {
      s.startAt = startDate.toISOString();
      s.startLocalDate = localDateKey(startDate);
      s.timeZone = deviceTimeZone();
    }
    if (s.status === STATUS.COMPLETED) s.endAt = parseISO(nextEnd).toISOString();
    if (`${s.startAt}|${s.endAt}` !== before) s.edited = true;

    this._touch(s, now);
    this.store.save(data);
    return { ...s };
  }

  /** REOPEN: clear finish and make it active again (only if nothing else is active). */
  reopen(id) {
    const data = this.store.load();
    const s = this._find(data, id);
    if (s.status !== STATUS.COMPLETED) throw new SessionError('NOT_COMPLETED');
    if (this._visible(data).some((x) => x.status === STATUS.ACTIVE)) throw new SessionError('ACTIVE_EXISTS');
    // Reopening runs it until "now", so it must be the latest session (no double-counted time).
    const later = this._visible(data).find((x) => x.id !== s.id && x.startAt > s.startAt);
    if (later) throw new SessionError('LATER_EXISTS', null, { ...later });
    s.endAt = null;
    s.status = STATUS.ACTIVE;
    this._touch(s, this.now());
    this.store.save(data);
    return { ...s };
  }

  /**
   * ADD SESSION by hand (for time you forgot to record). Always saved as completed.
   * @param {{startAt: string, endAt: string}} p ISO timestamps
   */
  addManual({ startAt, endAt }) {
    const data = this.store.load();
    const now = this.now();
    const start = parseISO(startAt);
    const end = parseISO(endAt);
    if (!start || !end) throw new SessionError('INVALID_DATE');
    if (start.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) throw new SessionError('FUTURE_START');
    if (end.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) throw new SessionError('FUTURE_END');
    if (end.getTime() < start.getTime()) throw new SessionError('END_BEFORE_START');
    if (end.getTime() === start.getTime()) throw new SessionError('EMPTY_SESSION');
    const overlap = this._findOverlap(data, start.getTime(), end.getTime(), null, now);
    if (overlap) throw new SessionError('OVERLAP', null, { ...overlap });

    const ts = nowISO(now);
    const session = {
      id: this.newId(),
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      status: STATUS.COMPLETED,
      startLocalDate: localDateKey(start),
      timeZone: deviceTimeZone(),
      durationMs: end.getTime() - start.getTime(),
      source: 'manual',
      edited: false,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      deviceId: this.deviceId,
    };
    data.sessions.push(session);
    this.store.save(data);
    return { ...session };
  }

  /** Which existing session (if any) overlaps this range? Used for live warnings in the UI. */
  findOverlap(startISO, endISO, excludeId = null) {
    const start = parseISO(startISO);
    const now = this.now();
    const end = endISO ? parseISO(endISO) : now;
    if (!start || !end) return null;
    const hit = this._findOverlap(this.store.load(), start.getTime(), end.getTime(), excludeId, now);
    return hit ? { ...hit } : null;
  }

  /**
   * DELETE: soft delete (keeps a "tombstone" with deletedAt) so that in Phase 2
   * the deletion can be synced to other devices instead of the record coming back.
   */
  remove(id) {
    const data = this.store.load();
    const s = this._find(data, id);
    const now = this.now();
    s.deletedAt = nowISO(now);
    if (s.status === STATUS.ACTIVE) {
      // A deleted session must never block a new one.
      s.status = STATUS.COMPLETED;
      s.endAt = s.endAt || (nowISO(now) < s.startAt ? s.startAt : nowISO(now));
    }
    this._touch(s, now);
    this.store.save(data);
    return true;
  }

  /**
   * Sessions that a new period starting on `dateKey` would delete:
   * completed sessions that started before that day. A running session is never included.
   */
  sessionsBefore(dateKey) {
    return this._visible(this.store.load())
      .filter((s) => s.startLocalDate < dateKey && s.status !== STATUS.ACTIVE)
      .sort((a, b) => (a.startAt < b.startAt ? -1 : 1));
  }

  /**
   * Permanently remove everything that started before `dateKey` (completed sessions and old
   * deletion markers). The running session is always kept. Returns how many sessions were removed.
   */
  purgeBefore(dateKey) {
    const data = this.store.load();
    const before = data.sessions.length;
    let removedVisible = 0;
    data.sessions = data.sessions.filter((s) => {
      const keep = s.startLocalDate >= dateKey || (!s.deletedAt && s.status === STATUS.ACTIVE);
      if (!keep && !s.deletedAt) removedVisible += 1;
      return keep;
    });
    if (data.sessions.length !== before) this.store.save(data);
    return removedVisible;
  }

  /** Replace everything with imported data (validated first). */
  importData(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sessions)) throw new SessionError('BAD_IMPORT');
    const clean = [];
    for (const s of raw.sessions) {
      if (!s || typeof s.id !== 'string' || !parseISO(s.startAt)) throw new SessionError('BAD_IMPORT');
      if (s.endAt && !parseISO(s.endAt)) throw new SessionError('BAD_IMPORT');
      const status = s.endAt ? STATUS.COMPLETED : STATUS.ACTIVE;
      const item = {
        id: s.id,
        startAt: parseISO(s.startAt).toISOString(),
        endAt: s.endAt ? parseISO(s.endAt).toISOString() : null,
        status,
        startLocalDate: s.startLocalDate || localDateKey(parseISO(s.startAt)),
        timeZone: s.timeZone || deviceTimeZone(),
        durationMs: null,
        source: s.source === 'manual' ? 'manual' : 'timer',
        edited: s.edited === true,
        createdAt: s.createdAt || s.startAt,
        updatedAt: s.updatedAt || s.startAt,
        deletedAt: s.deletedAt || null,
        deviceId: s.deviceId || 'import',
      };
      if (item.endAt && item.endAt < item.startAt) throw new SessionError('BAD_IMPORT');
      item.durationMs = item.endAt ? elapsedMs(item.startAt, item.endAt) : null;
      clean.push(item);
    }
    if (clean.filter((s) => !s.deletedAt && s.status === STATUS.ACTIVE).length > 1) {
      throw new SessionError('BAD_IMPORT');
    }
    const data = emptyData();
    data.sessions = clean;
    this.store.save(data);
    return clean.filter((s) => !s.deletedAt).length;
  }

  exportData() {
    return { app: 'Daily TimeTrack', exportedAt: nowISO(this.now()), ...this.store.load() };
  }

  // ---------- internals ----------

  _visible(data) {
    return (data || emptyData()).sessions.filter((s) => !s.deletedAt);
  }

  _findOverlap(data, startMs, endMs, excludeId, now) {
    return this._visible(data).find((x) => {
      if (x.id === excludeId) return false;
      const xs = parseISO(x.startAt).getTime();
      const xe = x.endAt ? parseISO(x.endAt).getTime() : now.getTime(); // active = until now
      return rangesOverlap(startMs, endMs, xs, xe);
    }) || null;
  }

  _find(data, id) {
    const s = data.sessions.find((x) => x.id === id && !x.deletedAt);
    if (!s) throw new SessionError('NOT_FOUND');
    return s;
  }

  _touch(s, now) {
    s.updatedAt = nowISO(now);
    s.deviceId = this.deviceId;
    s.durationMs = s.endAt ? elapsedMs(s.startAt, s.endAt) : null;
  }

  _mutateActive(fn) {
    const data = this.store.load();
    const s = this._visible(data).find((x) => x.status === STATUS.ACTIVE);
    if (!s) throw new SessionError('NO_ACTIVE');
    const now = this.now();
    fn(s, now);
    this._touch(s, now);
    this.store.save(data);
    return { ...s };
  }
}
