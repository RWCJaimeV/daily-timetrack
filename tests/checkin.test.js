// Tests for the check-in rules ("Start the clock?" / "Still working?").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldCheckIn, buildCheckIn, QUIET_MS, MIN_LOCK_MS } from '../js/checkin.js';

const M = 60000; const H = 60 * M;
const at = (d) => new Date(d).toISOString();

test('asks when nothing was asked before', () => {
  assert.equal(shouldCheckIn({ now: new Date('2026-12-16T15:00:00Z'), source: 'launch' }), true);
});

test('quiet period: does not ask again within 10 minutes', () => {
  const now = new Date('2026-12-16T15:00:00Z');
  assert.equal(shouldCheckIn({ now, lastCheckinAt: at(now - 5 * M), source: 'unlock' }), false);
  assert.equal(shouldCheckIn({ now, lastCheckinAt: at(now - QUIET_MS), source: 'unlock' }), true);
});

test('short screen locks (under 5 minutes) are ignored', () => {
  const now = new Date('2026-12-16T15:00:00Z');
  assert.equal(shouldCheckIn({ now, lockedAt: at(now - 2 * M), source: 'unlock' }), false);
  assert.equal(shouldCheckIn({ now, lockedAt: at(now - MIN_LOCK_MS), source: 'unlock' }), true);
  // a "launch" (Windows opened the app) is not affected by lock length
  assert.equal(shouldCheckIn({ now, lockedAt: at(now - 2 * M), source: 'launch' }), true);
});

test('no active session -> "Start the clock?"', () => {
  assert.deepEqual(buildCheckIn({ active: null, now: new Date() }), { kind: 'start' });
});

test('active session -> "Still working?" with elapsed time and lock-time offer', () => {
  const now = new Date('2026-12-16T14:00:00Z');
  const active = { startAt: '2026-12-15T15:00:00.000Z' };
  const r = buildCheckIn({ active, now, lockedAt: '2026-12-16T00:02:00.000Z' });
  assert.equal(r.kind, 'running');
  assert.equal(r.elapsedMs, 23 * H);
  assert.equal(r.longRunning, true, 'over 12h -> "did you forget to finish?"');
  assert.equal(r.lockOfferAt, '2026-12-16T00:02:00.000Z');
});

test('no lock-time offer if the lock was before the start, unknown, or very recent', () => {
  const now = new Date('2026-12-16T14:00:00Z');
  const active = { startAt: '2026-12-16T13:00:00.000Z' };
  assert.equal(buildCheckIn({ active, now, lockedAt: '2026-12-16T12:00:00.000Z' }).lockOfferAt, null);
  assert.equal(buildCheckIn({ active, now }).lockOfferAt, null);
  assert.equal(buildCheckIn({ active, now, lockedAt: '2026-12-16T13:58:00.000Z' }).lockOfferAt, null);
  assert.equal(buildCheckIn({ active, now }).longRunning, false);
});
