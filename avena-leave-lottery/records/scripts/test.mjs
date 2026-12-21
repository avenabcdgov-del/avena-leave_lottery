import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { importance100, rawWeight, percentages, pickIndex } from './weights.mjs';
import { sixMonthsBefore, newDb, act, intake, status, publicView, append, verifyTrail, stateHash } from './engine.mjs';

const f = (v) => ({ O: v, G: v, R: v, S: v, T: v });
test('formula', () => {
  assert.equal(importance100({ O: 100, G: 0, R: 0, S: 0, T: 0 }), 3500);
  assert.equal(rawWeight(f(0)), 10n ** 18n);
  assert.equal(rawWeight(f(25)), 10n ** 18n / 4n);
  assert.equal(rawWeight(f(100)), 10n ** 18n / 25n);
  assert.throws(() => importance100(f(101)));
  const p = percentages([rawWeight(f(0)), rawWeight(f(25))]);
  assert.ok(Math.abs(p[0] - 80) < 1e-9 && Math.abs(p[0] + p[1] - 100) < 1e-9);
});
test('weighted selection follows the weights', () => {
  const n = [0, 0];
  for (let i = 0; i < 20000; i++) n[pickIndex(['3', '1'], crypto.randomBytes)]++;
  assert.ok(Math.abs(n[0] / 20000 - 0.75) < 0.02);
});

test('full cycle with safeguards', () => {
  const db = newDb('2000-01-01T00:00:00.000Z');
  db.config.officials = { pres: 'president', reg: 'registrar', w1: 'witness', w2: 'witness' };
  db.config.occupations = { Citizen: f(10), Director: f(70) };
  const policyText = 'TEST POLICY';
  const ctx = (actor, now) => ({ actor, now, policyText, testsPassed: true, softwareHash: 'h', commit: 'c' });
  const go = (who, action, p, now) => act(db, action, p, ctx(who, now));
  const t0 = '2030-01-01T00:00:00.000Z', open = '2030-01-10T00:00:00.000Z', after = '2030-02-02T00:00:00.000Z', day = '2030-08-02T00:00:00.000Z';
  go('pres', 'set-cycle', { opensAt: '2030-01-05T00:00:00Z', drawAt: '2030-08-01T00:00:00Z', reason: 'r' }, t0);
  assert.equal(db.cycles[0].closesAt, '2030-02-01T00:00:00.000Z');
  assert.throws(() => go('pres', 'set-cycle', { drawAt: '2030-09-01T00:00:00Z', reason: 'r' }, t0), /Section 10/);
  const sub = (ref, code, occupation) => intake(db, { type: 'register', ref, code, name: ref, occupation, citizen: true, understands: true, consent: true }, open);
  sub('A', '1', 'Citizen'); sub('B', '2', 'Director');
  assert.throws(() => sub('C', '1', 'Citizen'), /Duplicate/);
  assert.throws(() => intake(db, { type: 'register', ref: 'L', code: '9' }, after), /Late/);
  assert.throws(() => go('w1', 'review-registration', { ref: 'A', accept: true }, open), /may not/);
  for (const ref of ['A', 'B']) go('reg', 'review-registration', { ref, accept: true, confirmedBy: 'in person' }, open);
  assert.throws(() => go('reg', 'close-registration', {}, open), /not passed/);
  go('reg', 'close-registration', {}, after);
  assert.throws(() => go('reg', 'set-occupation', { name: 'Citizen', ...f(1), reason: 'x' }, after), /Frozen/);
  assert.throws(() => go('reg', 'remove', { ref: 'A', provision: 'Other', reason: 'r', evidence: 'e' }, after), /Section 3/);
  go('reg', 'publish-list', {}, after);
  go('reg', 'complete-verification', {}, after);
  const session = { recordingStarted: true, recordingReference: 'video' };
  assert.throws(() => go('pres', 'open-drawing', session, day), /not approved.*policy/);
  go('pres', 'approve-weighting', { reason: 'approved' }, after);
  go('pres', 'adopt-policy', { confirm: true }, after);
  go('pres', 'open-drawing', session, day);
  go('pres', 'witness-confirm', { name: 'P' }, day); go('w1', 'witness-confirm', { name: 'Q' }, day);
  assert.throws(() => go('pres', 'draw', {}, day), /three/);
  go('w2', 'witness-confirm', { name: 'R' }, day);
  go('pres', 'draw', {}, day);
  assert.throws(() => go('pres', 'draw', {}, day), /session/);
  assert.throws(() => go('pres', 'open-drawing', session, day), /already exists/);
  assert.throws(() => go('pres', 'decide', { approve: false, ground: 'Politics' }, day), /only/);
  assert.throws(() => go('reg', 'decide', { approve: true }, day), /may not/);
  go('pres', 'order-redraw', { ground: 'Selected citizen died before renunciation', explanation: 'x', evidence: 'y' }, day);
  assert.equal(status(db, db.cycles[0], day), 'Redraw Required');
  assert.throws(() => go('pres', 'declare-emergency', { type: 'Protests' }, day), /qualifying/);
  go('pres', 'open-drawing', session, day);
  for (const [w, n] of [['pres', 'P'], ['w1', 'Q'], ['w2', 'R']]) go(w, 'witness-confirm', { name: n }, day);
  go('pres', 'draw', {}, day);
  assert.equal(db.cycles[0].drawings.length, 2);
  assert.notEqual(db.cycles[0].drawings[0].winner, db.cycles[0].drawings[1].winner);
  go('pres', 'decide', { approve: true }, day);
  go('pres', 'complete-renunciation', { reference: 'ref' }, day);
  assert.equal(db.cycles.length, 2);
  assert.equal(db.cycles[1].opensAt, day);
  assert.throws(() => go('pres', 'set-cycle', { drawAt: '2033-01-01T00:00:00Z', reason: 'r' }, day), /five years/);
  const view = JSON.stringify(publicView(db, day, null, []));
  assert.ok(!view.includes('"code"') && !view.includes('confirmedBy') && !view.includes('submitter'));
});

test('tampering is detected', () => {
  const db = newDb('2000-01-01T00:00:00.000Z'); const trail = [];
  append(trail, { user: 'u', action: 'a', stateHash: stateHash(db) });
  verifyTrail(trail, db);
  db.config.publishNames = false;
  assert.throws(() => verifyTrail(trail, db), /outside/);
  db.config.publishNames = true; trail[0].user = 'x';
  assert.throws(() => verifyTrail(trail, db), /altered/);
});

test('six months before, and Section 9 postponement', () => {
  assert.equal(sixMonthsBefore('2031-08-31T17:00:00-04:00'), '2031-02-28T21:00:00.000Z');
  const db = newDb('2030-01-01T00:00:00.000Z'); db.config.officials = { p: 'president' };
  const go = (action, p, now) => act(db, action, p, { actor: 'p', now });
  const emergency = { type: 'Civil war', explanation: 'e', why: 'w', expected: 'x', expectedEndDate: '2031-01-01T00:00:00Z' };
  go('set-cycle', { opensAt: '2030-01-02T00:00:00Z', drawAt: '2030-12-01T00:00:00Z', reason: 'r' }, '2030-01-01T00:00:00.000Z');
  go('declare-emergency', emergency, '2030-02-01T00:00:00.000Z'); go('end-emergency', { reason: 'r' }, '2030-03-01T00:00:00.000Z');
  assert.equal(db.cycles[0].drawDeadline, null); // ended long before the date: the date stands
  go('declare-emergency', emergency, '2030-11-01T00:00:00.000Z'); go('end-emergency', { reason: 'r' }, '2031-01-01T00:00:00.000Z');
  assert.throws(() => go('set-cycle', { drawAt: '2031-06-01T00:00:00Z', reason: 'r' }, '2031-01-02T00:00:00.000Z'), /Section 9/);
  go('set-cycle', { drawAt: '2031-02-01T00:00:00Z', reason: 'r' }, '2031-01-02T00:00:00.000Z');
});
