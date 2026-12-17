// v1.2 tests: adding sessions by hand, overlap protection, Added/Edited tags.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SessionService, SessionError, STATUS } from '../js/sessions.js';
import { MemoryStore } from '../js/storage.js';

const H = 3600000; const M = 60000;
const L = (...a) => new Date(...a).toISOString(); // local time -> ISO
const code = (c) => (err) => err instanceof SessionError && err.code === c;
function setup(now = new Date(2026, 11, 16, 18, 0)) {
  let n = 0;
  const clock = { now };
  const svc = new SessionService({ store: new MemoryStore(), now: () => new Date(clock.now), newId: () => `id-${++n}` });
  return { svc, clock };
}

test('add a missed session: completed, tagged manual, on its start date', () => {
  const { svc } = setup();
  const s = svc.addManual({ startAt: L(2026, 11, 16, 8, 0), endAt: L(2026, 11, 16, 12, 0) });
  assert.equal(s.status, STATUS.COMPLETED);
  assert.equal(s.source, 'manual');
  assert.equal(s.durationMs, 4 * H);
  assert.equal(s.startLocalDate, '2026-12-16');
  assert.equal(svc.getActive(), null);
});

test('add a missed overnight session stays on the start date', () => {
  const { svc } = setup();
  const s = svc.addManual({ startAt: L(2026, 11, 14, 22, 0), endAt: L(2026, 11, 15, 6, 0) });
  assert.equal(s.startLocalDate, '2026-12-14');
  assert.equal(s.durationMs, 8 * H);
});

test('add: validation (future, reversed, zero length)', () => {
  const { svc } = setup();
  assert.throws(() => svc.addManual({ startAt: L(2026, 11, 16, 17, 0), endAt: L(2026, 11, 16, 19, 0) }), code('FUTURE_END'));
  assert.throws(() => svc.addManual({ startAt: L(2026, 11, 16, 12, 0), endAt: L(2026, 11, 16, 11, 0) }), code('END_BEFORE_START'));
  assert.throws(() => svc.addManual({ startAt: L(2026, 11, 16, 12, 0), endAt: L(2026, 11, 16, 12, 0) }), code('EMPTY_SESSION'));
  assert.throws(() => svc.addManual({ startAt: 'x', endAt: L(2026, 11, 16, 12, 0) }), code('INVALID_DATE'));
  assert.equal(svc.list().length, 0, 'nothing saved after failed adds');
});

test('overlaps are refused (completed and running sessions), touching is fine', () => {
  const { svc, clock } = setup();
  svc.addManual({ startAt: L(2026, 11, 16, 13, 0), endAt: L(2026, 11, 16, 15, 15) });
  let err;
  try { svc.addManual({ startAt: L(2026, 11, 16, 14, 30), endAt: L(2026, 11, 16, 15, 45) }); } catch (e) { err = e; }
  assert.ok(code('OVERLAP')(err));
  assert.equal(err.detail.startAt, L(2026, 11, 16, 13, 0), 'error names the session it overlaps');
  // back-to-back is allowed
  assert.doesNotThrow(() => svc.addManual({ startAt: L(2026, 11, 16, 15, 15), endAt: L(2026, 11, 16, 16, 0) }));
  // a running session counts until "now"
  svc.start(); // 6:00 PM
  clock.now = new Date(2026, 11, 16, 19, 0);
  assert.throws(() => svc.addManual({ startAt: L(2026, 11, 16, 18, 30), endAt: L(2026, 11, 16, 18, 45) }), code('OVERLAP'));
  assert.equal(svc.findOverlap(L(2026, 11, 16, 14, 0), L(2026, 11, 16, 14, 10)).startAt, L(2026, 11, 16, 13, 0));
  assert.equal(svc.findOverlap(L(2026, 11, 16, 9, 0), L(2026, 11, 16, 10, 0)), null);
});

test('editing into another session is refused; editing marks the session as edited', () => {
  const { svc } = setup();
  const a = svc.addManual({ startAt: L(2026, 11, 16, 8, 0), endAt: L(2026, 11, 16, 12, 0) });
  const b = svc.addManual({ startAt: L(2026, 11, 16, 13, 0), endAt: L(2026, 11, 16, 15, 0) });
  assert.throws(() => svc.edit(a.id, { endAt: L(2026, 11, 16, 13, 30) }), code('OVERLAP'));
  assert.equal(svc.get(a.id).edited, false, 'failed edit changes nothing');
  const e = svc.edit(a.id, { endAt: L(2026, 11, 16, 12, 30) });
  assert.equal(e.edited, true);
  assert.equal(e.durationMs, 4 * H + 30 * M);
  // saving without changing anything does not mark it edited
  assert.equal(svc.edit(b.id, {}).edited, false);
});

test('reopen is only allowed for the latest session (prevents double-counted time)', () => {
  const { svc } = setup();
  const a = svc.addManual({ startAt: L(2026, 11, 16, 8, 0), endAt: L(2026, 11, 16, 12, 0) });
  const b = svc.addManual({ startAt: L(2026, 11, 16, 13, 0), endAt: L(2026, 11, 16, 15, 0) });
  assert.throws(() => svc.reopen(a.id), code('LATER_EXISTS'));
  assert.equal(svc.reopen(b.id).status, STATUS.ACTIVE);
});

test('timer sessions are tagged as such', () => {
  const { svc } = setup();
  assert.equal(svc.start().source, 'timer');
});
