// v1.3 tests: periods and clearing old sessions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, daysBetween, periodEnd, periodStatus, validPeriod } from '../js/period.js';
import { SessionService, STATUS } from '../js/sessions.js';
import { MemoryStore } from '../js/storage.js';

const L = (...a) => new Date(...a).toISOString();

test('date math across month/year ends', () => {
  assert.equal(addDays('2026-12-16', 19), '2027-01-04');
  assert.equal(periodEnd('2026-12-16', 20), '2027-01-04');
  assert.equal(addDays('2027-03-07', 1), '2027-03-08'); // US daylight-saving change weekend
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
});

test('period status: during, last day, ended, away for several periods', () => {
  const p = { start: '2026-12-16', length: 20 };
  assert.deepEqual(periodStatus(p, '2026-12-21'), { start: '2026-12-16', end: '2027-01-04', length: 20, day: 6, ended: false, nextStart: '2026-12-16' });
  assert.equal(periodStatus(p, '2027-01-04').ended, false, 'last day is still in the period');
  const e = periodStatus(p, '2027-01-05');
  assert.equal(e.ended, true);
  assert.equal(e.nextStart, '2027-01-05');
  assert.equal(periodStatus(p, '2027-02-10').nextStart, '2027-01-25', 'skips to the period containing today');
});

test('validPeriod', () => {
  assert.ok(validPeriod({ start: '2026-12-16', length: 20 }));
  assert.ok(!validPeriod({ start: '2026-12-16', length: 21 }));
  assert.ok(!validPeriod(null));
});

test('sessionsBefore / purgeBefore keep the running session and everything from the start date on', () => {
  let n = 0;
  const clock = { now: new Date(2026, 11, 21, 15, 0) };
  const svc = new SessionService({ store: new MemoryStore(), now: () => new Date(clock.now), newId: () => `id-${++n}` });
  svc.addManual({ startAt: L(2026, 11, 16, 8, 0), endAt: L(2026, 11, 16, 12, 0) });
  svc.addManual({ startAt: L(2026, 11, 17, 8, 0), endAt: L(2026, 11, 17, 12, 0) });
  const deleted = svc.addManual({ startAt: L(2026, 11, 17, 13, 0), endAt: L(2026, 11, 17, 14, 0) });
  svc.remove(deleted.id); // a deletion marker before the date: also cleared
  svc.addManual({ startAt: L(2026, 11, 20, 22, 0), endAt: L(2026, 11, 21, 2, 0) }); // overnight on Dec 20
  svc.addManual({ startAt: L(2026, 11, 21, 8, 0), endAt: L(2026, 11, 21, 12, 0) });
  // a session started before the date and still running must survive
  clock.now = new Date(2026, 11, 21, 13, 0);
  const store = svc.store;
  const data = store.load();
  data.sessions.push({ id: 'run', startAt: L(2026, 11, 18, 23, 0), endAt: null, status: STATUS.ACTIVE, startLocalDate: '2026-12-18', timeZone: 'x', durationMs: null, source: 'timer', edited: false, createdAt: L(2026, 11, 18, 23, 0), updatedAt: L(2026, 11, 18, 23, 0), deletedAt: null, deviceId: 'x' });
  store.save(data);

  assert.deepEqual(svc.sessionsBefore('2026-12-21').map((s) => s.startLocalDate), ['2026-12-16', '2026-12-17', '2026-12-20']);
  assert.equal(svc.purgeBefore('2026-12-21'), 3);
  const left = svc.list();
  assert.deepEqual(left.map((s) => s.startLocalDate).sort(), ['2026-12-18', '2026-12-21']);
  assert.ok(svc.getActive(), 'running session kept');
  assert.equal(store.load().sessions.length, 2, 'deletion markers before the date are gone too');
  assert.equal(svc.purgeBefore('2026-12-21'), 0, 'running again deletes nothing');
});
