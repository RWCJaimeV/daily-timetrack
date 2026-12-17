// Automated tests for Daily TimeTrack's session rules.
// Run with: npm test   (or: node --test tests/*.test.js)
// Tip: run under different timezones, e.g.  TZ=America/New_York npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SessionService, SessionError, STATUS } from '../js/sessions.js';
import { MemoryStore } from '../js/storage.js';
import { formatHM, formatClock, localDateKey, fromInputValue, toInputValue, elapsedMs } from '../js/time.js';

/** A controllable clock. Times are given in LOCAL time of the test's TZ. */
function setup(startLocal = [2026, 11, 15, 9, 0, 0]) {
  const clock = { now: new Date(...startLocal) };
  let n = 0;
  const store = new MemoryStore();
  const svc = new SessionService({ store, now: () => new Date(clock.now), newId: () => `id-${++n}` });
  const set = (...parts) => { clock.now = new Date(...parts); };
  const advance = (ms) => { clock.now = new Date(clock.now.getTime() + ms); };
  return { svc, store, set, advance, clock };
}
const H = 3600000; const M = 60000;
const code = (c) => (err) => err instanceof SessionError && err.code === c;

test('1. start and finish a normal session', () => {
  const { svc, advance } = setup();
  const s = svc.start();
  assert.equal(s.status, STATUS.ACTIVE);
  assert.equal(s.endAt, null);
  assert.match(s.startAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/); // ISO 8601 UTC
  assert.ok(svc.getActive(), 'saved immediately');
  advance(2 * H + 35 * M + 20 * 1000);
  const done = svc.finish();
  assert.equal(done.status, STATUS.COMPLETED);
  assert.equal(done.durationMs, 2 * H + 35 * M + 20000);
  assert.equal(formatHM(done.durationMs), '2h 35m');
  assert.equal(svc.getActive(), null);
});

test('2. session crossing midnight stays on the START date, never split', () => {
  const { svc, set } = setup();
  set(2026, 11, 15, 22, 0, 0); // Dec 15, 2026 10:00 PM local
  svc.start();
  set(2026, 11, 16, 6, 0, 0);  // Dec 16, 2026 6:00 AM local
  const done = svc.finish();
  assert.equal(done.startLocalDate, '2026-12-15');
  assert.equal(formatHM(elapsedMs(done.startAt, done.endAt)), '8h 00m');
  assert.equal(svc.list().length, 1, 'not split into two records');
  assert.deepEqual(Object.keys(svc.totalsByDate()), ['2026-12-15']);
  assert.equal(svc.totalsByDate()['2026-12-15'], 8 * H);
});

test('3. restart an active session keeps the same record with a new start', () => {
  const { svc, advance } = setup();
  const s = svc.start();
  advance(40 * M);
  const r = svc.restart();
  assert.equal(r.id, s.id);
  assert.notEqual(r.startAt, s.startAt);
  assert.equal(svc.durationOf(r), 0);
  advance(5 * M);
  assert.equal(svc.durationOf(svc.getActive()), 5 * M);
  assert.equal(svc.list().length, 1);
});

test('3b. restart after midnight moves the session to the new date', () => {
  const { svc, set } = setup();
  set(2026, 11, 15, 23, 50); svc.start();
  set(2026, 11, 16, 0, 10); const r = svc.restart();
  assert.equal(r.startLocalDate, '2026-12-16');
});

test('4. edit the start timestamp recalculates duration', () => {
  const { svc, set } = setup();
  set(2026, 11, 15, 9, 0); const s = svc.start();
  set(2026, 11, 15, 17, 0); svc.finish();
  const edited = svc.edit(s.id, { startAt: fromInputValue('2026-12-15T08:30') });
  assert.equal(edited.durationMs, 8 * H + 30 * M);
  // moving the start to the previous day re-assigns the date
  const moved = svc.edit(s.id, { startAt: fromInputValue('2026-12-14T23:00') });
  assert.equal(moved.startLocalDate, '2026-12-14');
  assert.equal(moved.durationMs, 18 * H);
});

test('4b. edit the start of an ACTIVE session', () => {
  const { svc, set } = setup();
  set(2026, 11, 15, 9, 0); const s = svc.start();
  set(2026, 11, 15, 10, 0);
  svc.edit(s.id, { startAt: fromInputValue('2026-12-15T08:00') });
  assert.equal(svc.durationOf(svc.getActive()), 2 * H);
  assert.equal(svc.getActive().endAt, null, 'still active');
  assert.throws(() => svc.edit(s.id, { startAt: fromInputValue('2026-12-15T11:00') }), code('FUTURE_START'));
});

test('5. edit / adjust the finish timestamp, with validation', () => {
  const { svc, set } = setup();
  set(2026, 11, 15, 9, 0); const s = svc.start();
  set(2026, 11, 15, 17, 0); svc.finish();
  set(2026, 11, 16, 12, 0);
  const adj = svc.edit(s.id, { endAt: fromInputValue('2026-12-15T18:15') });
  assert.equal(adj.durationMs, 9 * H + 15 * M);
  assert.throws(() => svc.edit(s.id, { endAt: fromInputValue('2026-12-15T08:59') }), code('END_BEFORE_START'));
  assert.throws(() => svc.edit(s.id, { endAt: fromInputValue('2026-12-17T08:00') }), code('FUTURE_END'));
  // finish equal to start is allowed (0 minutes)
  assert.equal(svc.edit(s.id, { endAt: fromInputValue('2026-12-15T09:00') }).durationMs, 0);
  // the failed edits did not change anything
  assert.equal(svc.get(s.id).endAt, fromInputValue('2026-12-15T09:00'));
  assert.throws(() => svc.edit(s.id, { startAt: 'nonsense' }), code('INVALID_DATE'));
});

test('6. reopen a completed session clears finish and makes it active', () => {
  const { svc, set } = setup();
  set(2026, 11, 15, 9, 0); const s = svc.start();
  set(2026, 11, 15, 12, 0); svc.finish();
  set(2026, 11, 15, 13, 0);
  const r = svc.reopen(s.id);
  assert.equal(r.status, STATUS.ACTIVE);
  assert.equal(r.endAt, null);
  assert.equal(r.durationMs, null);
  assert.equal(svc.durationOf(r), 4 * H, 'continues from the original start');
  assert.throws(() => svc.reopen(s.id), code('NOT_COMPLETED'));
});

test('7. delete a session (soft delete / tombstone kept for future sync)', () => {
  const { svc, store, advance } = setup();
  const a = svc.start(); advance(H); svc.finish();
  advance(H); const b = svc.start(); advance(H); svc.finish();
  svc.remove(a.id);
  assert.deepEqual(svc.list().map((s) => s.id), [b.id]);
  assert.ok(store.data.sessions.find((s) => s.id === a.id).deletedAt, 'tombstone kept');
  assert.throws(() => svc.remove(a.id), code('NOT_FOUND'));
  // deleting the ACTIVE session frees the slot for a new one
  advance(H); const c = svc.start(); svc.remove(c.id);
  assert.equal(svc.getActive(), null);
  assert.doesNotThrow(() => svc.start());
});

test('8 & 9. closing/reopening (new service instance) keeps the timer accurate', () => {
  const { store, svc, set } = setup();
  set(2026, 11, 15, 22, 0); svc.start();
  // "Browser closed": throw away the service. 3h 17m later, a new one reads the same storage.
  const later = new Date(2026, 11, 16, 1, 17, 0);
  const svc2 = new SessionService({ store, now: () => later });
  const active = svc2.getActive();
  assert.ok(active, 'active session survives restart');
  assert.equal(svc2.durationOf(active), 3 * H + 17 * M);
  assert.equal(formatClock(svc2.durationOf(active)), '03:17:00');
  assert.equal(active.startLocalDate, '2026-12-15');
});

test('10. only one active session at a time', () => {
  const { svc, store, advance } = setup();
  const a = svc.start();
  assert.throws(() => svc.start(), code('ACTIVE_EXISTS'));
  advance(H); svc.finish();
  advance(H); svc.start();
  assert.throws(() => svc.reopen(a.id), code('ACTIVE_EXISTS'));
  // A second "tab" sharing storage also cannot start one.
  const otherTab = new SessionService({ store, now: () => new Date() });
  assert.throws(() => otherTab.start(), code('ACTIVE_EXISTS'));
  assert.equal(svc.list().filter((s) => s.status === STATUS.ACTIVE).length, 1);
});

test('finish/restart with no active session give clear errors', () => {
  const { svc } = setup();
  assert.throws(() => svc.finish(), code('NO_ACTIVE'));
  assert.throws(() => svc.restart(), code('NO_ACTIVE'));
});

test('history is sorted by start, newest first', () => {
  const { svc, set } = setup();
  set(2026, 11, 13, 9); const a = svc.start(); set(2026, 11, 13, 10); svc.finish();
  set(2026, 11, 15, 9); const c = svc.start(); set(2026, 11, 15, 10); svc.finish();
  set(2026, 11, 16, 9);
  const b = svc.start(); svc.finish();
  svc.edit(b.id, { startAt: fromInputValue('2026-12-14T08:00'), endAt: fromInputValue('2026-12-14T09:00') });
  assert.deepEqual(svc.list().map((s) => s.id), [c.id, b.id, a.id]);
});

test('import/export round trip and validation', () => {
  const { svc, advance } = setup();
  svc.start(); advance(H); svc.finish();
  const backup = JSON.parse(JSON.stringify(svc.exportData()));
  const fresh = setup().svc;
  assert.equal(fresh.importData(backup), 1);
  assert.equal(fresh.list()[0].durationMs, H);
  assert.throws(() => fresh.importData({ nope: true }), code('BAD_IMPORT'));
  const twoActive = { sessions: [{ id: 'a', startAt: '2026-12-15T10:00:00Z' }, { id: 'b', startAt: '2026-12-15T11:00:00Z' }] };
  assert.throws(() => fresh.importData(twoActive), code('BAD_IMPORT'));
});

test('time helpers', () => {
  assert.equal(formatHM(0), '0h 00m');
  assert.equal(formatHM(59 * 1000), '0h 00m');
  assert.equal(formatHM(26 * H + 5 * M), '26h 05m');
  assert.equal(formatHM(7 * H + 29 * M + 59745, undefined, { round: true }), '7h 30m');
  assert.equal(formatHM(7 * H + 29 * M + 20000, undefined, { round: true }), '7h 29m');
  assert.equal(formatClock(100 * H + 1000), '100:00:01');
  assert.equal(fromInputValue('2026-02-31T10:00'), null, 'impossible date rejected');
  assert.equal(fromInputValue(''), null);
  const iso = fromInputValue('2026-12-15T22:00');
  assert.equal(toInputValue(iso), '2026-12-15T22:00');
  assert.equal(localDateKey(iso), '2026-12-15');
});

test('DST: real elapsed time is used (not wall-clock difference)', () => {
  // In zones with daylight saving, Nov 1 2026 01:00 -> 03:00 wall clock is 3 real hours in the US.
  const start = new Date(2026, 10, 1, 0, 0).toISOString();
  const end = new Date(2026, 10, 1, 3, 0).toISOString();
  const real = new Date(end) - new Date(start);
  assert.equal(elapsedMs(start, end), real);
});

test('finish at an earlier time (e.g. when the PC was locked), clamped to start/now', () => {
  const { svc, set } = setup();
  set(2026, 11, 15, 9, 0); svc.start();
  set(2026, 11, 16, 8, 0); // came back next morning
  const done = svc.finish(new Date(2026, 11, 15, 18, 2).toISOString()); // locked at 6:02 PM
  assert.equal(done.durationMs, 9 * H + 2 * M);
  assert.equal(done.startLocalDate, '2026-12-15');
  // a lock time before the start is clamped to the start (0 min); a future one is ignored
  set(2026, 11, 16, 9, 0); svc.start();
  set(2026, 11, 16, 10, 0);
  assert.equal(svc.finish(new Date(2026, 11, 16, 8, 0).toISOString()).durationMs, 0);
  set(2026, 11, 16, 11, 0); svc.start(); set(2026, 11, 16, 12, 0);
  assert.equal(svc.finish(new Date(2026, 11, 16, 13, 0).toISOString()).durationMs, H);
});
