// Official records engine. Runs only inside GitHub Actions in the PRIVATE repository.
// State: records/db.json, records/audit.jsonl (hash-chained). Publishes <public>/data/public/site.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { importance100, rawWeight, weightNumber, percentages, pickIndex, FORMULA_VERSION } from './weights.mjs';

export const EMERGENCIES = ['War involving Avena', 'Foreign military invasion', 'Civil war',
  'Nationwide natural disaster causing widespread government disruption', 'Nationwide pandemic preventing government operations',
  'Nationwide failure of government communication or digital infrastructure', 'Another event making a secure national lottery objectively impossible'];
export const REDRAW_REASONS = ['Selected citizen died before renunciation', 'Fraud proven', 'Software malfunction affected the result',
  'Identity fraud discovered', 'Selected citizen legally ineligible before renunciation', 'Drawing invalidated under anti-manipulation provisions'];
const DENIALS = ['Proven fraud', 'Proven identity error', 'Failure to satisfy legal eligibility requirements'];
const PRE = ['Exclusion', 'Incorrect personal information', 'Incorrect weighting', 'Administrative error']; // Section 11
export const REMOVALS = ['Voluntarily withdrew before the deadline', 'Registrant died', 'Lost Avenan citizenship before the drawing', 'Registration proven fraudulent']; // Section 3

// Section 3: exactly six calendar months before the drawing, on the drawing's own local clock (month ends clamp).
export function sixMonthsBefore(drawAt) {
  const m = /(Z|([+-])(\d\d):(\d\d))$/.exec(drawAt);
  const off = m[1] === 'Z' ? 0 : (m[2] === '-' ? -1 : 1) * (+m[3] * 60 + +m[4]) * 60000;
  const d = new Date(Date.parse(drawAt) + off), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 6);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return new Date(d.getTime() - off).toISOString();
}
const POST = ['Fraud', 'Software malfunction', 'Identity error'];
const APPEAL_STATUS = ['Under Review', 'Awaiting Information', 'Approved', 'Denied', 'Resolved'];
const OPEN = ['Submitted', 'Under Review', 'Awaiting Information'];

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',')}}`
  : JSON.stringify(v ?? null);
const fail = (m) => { throw new Error(m); };
const need = (v, name) => (typeof v === 'string' && v.trim() ? v.trim() : fail(`${name} is required`));
const date = (v, name) => { const t = Date.parse(need(v, name)); return Number.isNaN(t) || !/(Z|[+-]\d\d:\d\d)$/.test(v) ? fail(`${name} must be a date with a time zone, e.g. 2030-01-31T17:00:00-04:00`) : new Date(t).toISOString(); };

export const newCycle = (n, startedOn) => ({ number: n, startedOn, opensAt: null, closesAt: null, drawAt: null, drawDeadline: null,
  closedAt: null, publishedAt: null, verifiedAt: null, frozen: null, registrants: [], appeals: [], drawings: [], session: null,
  decision: null, completedAt: null, denied: false, redrawNeeded: null });

export function newDb(now) {
  return {
    config: { publishNames: true, weightingApproval: null, policyHash: null,
      officials: {}, occupations: {} },
    cycles: [newCycle(1, now)], announcements: [], emergencies: [], receipts: {}, seenIssues: [], nextRef: 1,
  };
}

const cur = (db) => db.cycles[db.cycles.length - 1];
const scoringHash = (db) => sha(canon({ v: FORMULA_VERSION, o: db.config.occupations }));
const approved = (db) => db.config.weightingApproval?.hash === scoringHash(db);
const activeEmergency = (db) => db.emergencies.find((e) => !e.actualEndDate);
const eligible = (c) => c.registrants.filter((r) => r.status === 'Eligible');
const registrationOver = (c, now) => !!c.closedAt || (!!c.closesAt && now > c.closesAt);
const latestDrawing = (c) => c.drawings[c.drawings.length - 1];
const liveDrawing = (c) => { const d = latestDrawing(c); return d && !d.invalidated ? d : null; };
const openAppeals = (c) => c.appeals.filter((a) => OPEN.includes(a.status));

export function status(db, c, now) {
  if (c.completedAt) return 'Renunciation Completed';
  if (activeEmergency(db)) return 'Emergency Postponement';
  if (c.redrawNeeded) return 'Redraw Required';
  if (c.decision?.approved) return 'Renunciation Approved';
  if (c.denied) return 'Renunciation Denied';
  if (liveDrawing(c)) return c.decision ? 'Drawing Completed' : 'Awaiting Presidential Approval';
  if (c.verifiedAt) return 'Awaiting Drawing';
  if (c.publishedAt) return 'Verification Period';
  if (registrationOver(c, now)) return 'Registration Closed';
  if (c.opensAt && now >= c.opensAt) return 'Registration Open';
  return 'Not Yet Started';
}

function weigh(db, r) {
  const f = r.assessment || db.config.occupations[r.occupation] || fail(`No ratings configured for occupation "${r.occupation}"`);
  return { factors: { O: f.O, G: f.G, R: f.R, S: f.S, T: f.T }, importance: importance100(f) / 100, weight: rawWeight(f).toString() };
}
// Before the freeze, weights follow current ratings; afterwards they come only from the frozen record.
const weighted = (db, c, r) => (c.frozen ? c.frozen.weights[r.ref] : weigh(db, r));

const ROLES = {
  'set-officials': ['president'], 'set-cycle': ['president', 'registrar'], 'set-occupation': ['president', 'registrar'],
  'set-options': ['president'], 'correct-details': ['registrar', 'president'], 'approve-weighting': ['president'], 'adopt-policy': ['president'], 'assess': ['president', 'registrar'],
  'review-registration': ['registrar'], 'add-registrant': ['registrar'], 'remove': ['registrar', 'president'],
  'close-registration': ['registrar', 'president'], 'publish-list': ['registrar', 'president'], 'complete-verification': ['registrar', 'president'],
  'resolve-appeal': ['appeals', 'president'], 'open-drawing': ['drawing', 'president'], 'witness-confirm': ['president', 'registrar', 'appeals', 'drawing', 'witness'],
  'draw': ['drawing', 'president'], 'verify-recording': ['drawing', 'president'], 'decide': ['president'], 'complete-renunciation': ['president'],
  'order-redraw': ['president'], 'declare-emergency': ['president'], 'end-emergency': ['president'], 'announce': ['president', 'registrar'],
};

function register(db, c, p, at, submitter) {
  const ref = need(p.ref, 'Reference');
  if (db.receipts[ref]) fail('Reference already used');
  if (!c.opensAt || !c.closesAt || at < c.opensAt) fail('Registration is not open');
  if (at > c.closesAt) fail('Late: submitted after the deadline');
  const code = need(p.code, 'Identification code').toUpperCase().replace(/\s+/g, '');
  if (c.registrants.some((r) => r.code === code && !['Withdrawn', 'Rejected'].includes(r.status))) fail('Duplicate registration');
  if (p.citizen !== true || p.understands !== true || p.consent !== true) fail('All three confirmations are required');
  const occupation = need(p.occupation, 'Occupation');
  if (!db.config.occupations[occupation]) fail('Unknown occupation');
  c.registrants.push({ ref, publicId: `R${c.number}-${String(db.nextRef++).padStart(4, '0')}`, name: need(p.name, 'Name').slice(0, 120), code,
    occupation, registeredAt: at, consent: { citizen: true, understands: true, renunciation: true, at }, submitter: submitter || null, status: 'Pending review' });
  db.receipts[ref] = { cycle: c.number, status: 'Pending review' };
}

// Encrypted citizen submissions. `at` is GitHub's own timestamp for the issue (or its last edit).
export function intake(db, p, at, submitter) {
  const c = cur(db);
  if (p.type === 'register') return register(db, c, p, at, submitter);
  if (p.type === 'withdraw') {
    const r = c.registrants.find((x) => x.ref === p.ref && x.code === String(p.code).toUpperCase().replace(/\s+/g, ''));
    if (!r) fail('No matching registration');
    if (!c.closesAt || at > c.closesAt || c.closedAt) fail('Withdrawal is only possible before registration closes');
    r.status = 'Withdrawn'; r.withdrawnAt = at; db.receipts[r.ref].status = 'Withdrawn';
    return;
  }
  if (p.type === 'appeal') {
    const ref = need(p.ref, 'Reference');
    if (db.receipts[ref]) fail('Reference already used');
    const post = !!liveDrawing(c);
    if (!(post ? POST : PRE).includes(p.category)) fail(post ? 'After a drawing, appeals may only concern fraud, software malfunction or identity errors' : 'Category not available before the drawing');
    c.appeals.push({ ref, citizen: need(p.name, 'Name'), code: need(p.code, 'Identification code'), category: p.category, submittedAt: at,
      description: need(p.description, 'Description').slice(0, 4000), support: String(p.support || '').slice(0, 4000), status: 'Submitted',
      official: null, resolution: null, resolvedAt: null, explanation: null });
    db.receipts[ref] = { cycle: c.number, status: 'Appeal submitted' };
    return;
  }
  fail('Unknown submission type');
}

/** Applies one official action. Returns {record, previous, value, reason} for the audit log. */
export function act(db, action, p, ctx) {
  const { actor, now } = ctx;
  if (!ROLES[action]) fail('Unknown action');
  const role = db.config.officials[actor];
  if (!ROLES[action].includes(role)) fail(`${actor} (${role || 'not an official'}) may not perform ${action}`);
  const c = cur(db);
  const log = (record, value, previous = null, reason = p.reason || '') => ({ record, value, previous, reason });
  const reg = (ref) => c.registrants.find((r) => r.ref === ref || r.publicId === ref) || fail('Registrant not found');
  const scoringOpen = () => { if (registrationOver(c, now)) fail('Frozen: scoring cannot change after registration closes'); };
  if (c.completedAt && !['announce', 'set-officials'].includes(action)) fail('Cycle already completed');

  switch (action) {
    case 'set-officials': {
      const list = p.officials || fail('officials is required');
      if (!Object.values(list).includes('president')) fail('There must be a president');
      const prev = db.config.officials; db.config.officials = list; need(p.reason, 'Reason');
      return log('config.officials', list, prev);
    }
    case 'set-cycle': {
      need(p.reason, 'Reason');
      const prev = { opensAt: c.opensAt, closesAt: c.closesAt, drawAt: c.drawAt };
      const next = { ...prev };
      if (p.opensAt) {
        if (c.number > 1) fail('Section 3: registration opened automatically when this cycle began');
        if (prev.opensAt && (c.registrants.length || now >= prev.opensAt)) fail('Registration has already opened');
        next.opensAt = date(p.opensAt, 'opensAt');
      }
      if (p.drawAt) {
        const drawAt = date(p.drawAt, 'drawAt');
        if (prev.drawAt && drawAt !== prev.drawAt) { // Section 10: only Section 9 allows a change
          if (!c.postponed || activeEmergency(db)) fail('Section 10: the drawing date may not be altered except under Section 9');
          if (drawAt <= now || drawAt > c.drawDeadline) fail(`Section 9: choose a future date no later than ${c.drawDeadline}`);
          c.postponed = false;
        }
        next.drawAt = drawAt;
        if (!c.closedAt && !registrationOver(c, now)) next.closesAt = sixMonthsBefore(p.drawAt);
        const last = db.cycles[c.number - 2]?.drawings.at(-1);
        if (last) {
          const min = new Date(last.drawnAt); min.setUTCFullYear(min.getUTCFullYear() + 5);
          if (drawAt < min.toISOString()) fail(`Section 4: once every five years. Not before ${min.toISOString()}`);
        }
        if (!prev.drawAt && next.closesAt <= (next.opensAt > now ? next.opensAt : now)) fail('Section 3: the drawing must be more than six months after registration opens');
      }
      Object.assign(c, next);
      return log(`cycle ${c.number}`, next, prev);
    }
    case 'set-occupation': {
      scoringOpen(); need(p.reason, 'Reason');
      const name = need(p.name, 'Name'); const prev = db.config.occupations[name] || null;
      const value = { O: +p.O, G: +p.G, R: +p.R, S: +p.S, T: +p.T }; importance100(value);
      db.config.occupations[name] = value;
      return log(`occupation ${name}`, value, prev);
    }
    case 'assess': {
      scoringOpen(); need(p.reason, 'Reason');
      const r = reg(p.ref); const prev = r.assessment || null;
      const value = { O: +p.O, G: +p.G, R: +p.R, S: +p.S, T: +p.T }; importance100(value);
      r.assessment = value;
      return log(r.publicId, value, prev);
    }
    case 'set-options': {
      scoringOpen(); need(p.reason, 'Reason');
      const prev = db.config.publishNames;
      if (typeof p.publishNames === 'boolean') db.config.publishNames = p.publishNames;
      return log('config.publishNames', db.config.publishNames, prev);
    }
    case 'approve-weighting': {
      if (!Object.keys(db.config.occupations).length) fail('No occupations configured');
      db.config.weightingApproval = { hash: scoringHash(db), formulaVersion: FORMULA_VERSION, by: actor, at: now, note: need(p.reason, 'Reason') };
      return log('weighting', db.config.weightingApproval);
    }
    case 'adopt-policy': {
      const text = ctx.policyText?.trim() || fail('data/public/policy.md is empty. Upload the official policy first.');
      const sections = (text.match(/^#{0,3}\s*(section\s+)?\d{1,2}[.:)\s]/gim) || []).length;
      if (p.confirm !== true) fail('Confirm that the uploaded text is the complete official policy');
      const prev = db.config.policyHash; db.config.policyHash = sha(text);
      return log('policy', { hash: db.config.policyHash, numberedHeadingsFound: sections }, prev);
    }
    case 'add-registrant': {
      need(p.confirmedBy, 'How identity and consent were confirmed');
      register(db, c, p, now, null);
      return log(c.registrants.at(-1).publicId, { enteredByOfficial: true, confirmedBy: p.confirmedBy });
    }
    case 'review-registration': {
      const r = reg(p.ref);
      if (r.status !== 'Pending review') fail('Already reviewed');
      if (p.accept === true) { weigh(db, r); r.status = 'Eligible'; r.confirmedBy = need(p.confirmedBy, 'How identity and consent were confirmed'); }
      else { r.status = 'Rejected'; need(p.reason, 'Reason'); }
      db.receipts[r.ref].status = r.status;
      return log(r.publicId, r.status, 'Pending review');
    }
    case 'correct-details': { // Section 5: administrative errors. Never touches weights (Sections 4 and 10).
      const r = reg(p.ref);
      if (liveDrawing(c)) fail('Errors must be corrected before the drawing');
      need(p.reason, 'Reason');
      const prev = { name: r.name, code: r.code };
      if (p.name) r.name = p.name.trim().slice(0, 120);
      if (p.code) {
        const code = p.code.toUpperCase().replace(/\s+/g, '');
        if (c.registrants.some((x) => x !== r && x.code === code && !['Withdrawn', 'Rejected'].includes(x.status))) fail('Duplicate identification code');
        r.code = code;
      }
      c.session = null;
      return log(r.publicId, { name: r.name, code: r.code }, prev);
    }
    case 'remove': {
      const r = reg(p.ref);
      if (!['Eligible', 'Pending review'].includes(r.status)) fail('Registrant is not on the list');
      if (!REMOVALS.includes(p.provision)) fail('Section 3 does not permit removal on that ground');
      need(p.reason, 'Reason'); need(p.evidence, 'Evidence');
      if (p.provision === REMOVALS[0] && !(date(p.withdrawnAt, 'Date of withdrawal') <= c.closesAt)) fail('Section 3: the withdrawal must be made before the deadline');
      if (liveDrawing(c)) fail('Use the redraw process after a drawing');
      const prev = r.status;
      r.status = 'Removed'; r.removal = { provision: p.provision, reason: p.reason, evidence: p.evidence, by: actor, at: now };
      db.receipts[r.ref].status = 'Removed'; c.session = null;
      return log(r.publicId, r.removal, prev);
    }
    case 'close-registration': {
      if (c.closedAt) fail('Already closed');
      if (!c.closesAt || now <= c.closesAt) fail('The deadline has not passed');
      if (c.registrants.some((r) => r.status === 'Pending review')) fail('Review every pending registration first');
      c.frozen = { at: now, formulaVersion: FORMULA_VERSION, configHash: scoringHash(db), occupations: structuredClone(db.config.occupations),
        weights: Object.fromEntries(eligible(c).map((r) => [r.ref, weigh(db, r)])), softwareHash: ctx.softwareHash };
      c.frozen.listHash = sha(canon(eligible(c).map((r) => [r.publicId, c.frozen.weights[r.ref].weight])));
      c.closedAt = now;
      return log(`cycle ${c.number}`, { listHash: c.frozen.listHash, entries: eligible(c).length });
    }
    case 'publish-list': {
      if (!c.closedAt) fail('Close registration first');
      if (c.publishedAt) fail('Already published');
      c.publishedAt = now;
      const late = Date.parse(now) - Date.parse(c.closesAt) > 30 * 864e5;
      if (late) need(p.reason, 'Reason (publication is more than 30 days after closing)');
      return log(`cycle ${c.number}`, { publishedAt: now, late });
    }
    case 'complete-verification': {
      if (!c.publishedAt) fail('Publish the list first');
      if (openAppeals(c).length) fail('Unresolved appeals remain');
      c.verifiedAt = now;
      return log(`cycle ${c.number}`, 'Verification complete');
    }
    case 'resolve-appeal': {
      const a = c.appeals.find((x) => x.ref === p.ref) || fail('Appeal not found');
      if (!OPEN.includes(a.status)) fail('Appeal is closed');
      if (!APPEAL_STATUS.includes(p.status)) fail('Invalid status');
      const prev = a.status; a.status = p.status; a.official = actor;
      a.explanation = need(p.explanation, 'Written explanation');
      if (!OPEN.includes(p.status)) { a.resolution = p.status; a.resolvedAt = now; }
      db.receipts[a.ref].status = `Appeal: ${a.status}`;
      return log(a.ref, a.status, prev, a.explanation);
    }
    case 'open-drawing': {
      const blockers = drawBlockers(db, c, ctx);
      if (blockers.length) fail('Drawing blocked: ' + blockers.join('; '));
      if (p.recordingStarted !== true) fail('Uninterrupted recording must have started');
      c.session = { reference: `AVN-D${c.number}-${c.drawings.length + 1}`, openedAt: now, openedBy: actor, listHash: c.frozen.listHash,
        softwareHash: ctx.softwareHash, recordingReference: need(p.recordingReference, 'Recording reference'), witnesses: [] };
      return log(c.session.reference, 'Drawing session opened');
    }
    case 'witness-confirm': {
      const s = c.session || fail('No drawing session is open');
      if (s.witnesses.some((w) => w.login === actor)) fail('Already confirmed');
      s.witnesses.push({ login: actor, name: need(p.name, 'Witness full name'), at: now });
      return log(s.reference, `Witness ${p.name}`);
    }
    case 'draw': {
      const s = c.session || fail('Open a drawing session first');
      const blockers = drawBlockers(db, c, ctx);
      if (blockers.length) fail('Drawing blocked: ' + blockers.join('; '));
      if (s.witnesses.length < 3) fail('At least three government witnesses must confirm with their own accounts');
      if (s.listHash !== c.frozen.listHash || s.softwareHash !== ctx.softwareHash) fail('List or software changed since the session opened');
      const entries = eligible(c).map((r) => ({ publicId: r.publicId, label: db.config.publishNames ? r.name : r.publicId, weight: c.frozen.weights[r.ref].weight }));
      const i = pickIndex(entries.map((e) => e.weight), ctx.randomBytes || crypto.randomBytes);
      const d = { ...s, drawnAt: now, drawnBy: actor, entries, winner: entries[i].publicId, winnerLabel: entries[i].label,
        winnerProbability: percentages(entries.map((e) => e.weight))[i], formulaVersion: c.frozen.formulaVersion, configHash: c.frozen.configHash,
        commit: ctx.commit, recording: null, invalidated: null };
      c.drawings.push(d); c.session = null; c.redrawNeeded = null; c.decision = null; c.denied = false;
      return log(d.reference, { winner: d.winner });
    }
    case 'verify-recording': {
      const d = latestDrawing(c) || fail('No drawing');
      const rec = ctx.recording || fail('Recording asset was not found or could not be read');
      if (d.recording) fail('A recording is already verified');
      d.recording = { ...rec, verifiedAt: now, verifiedBy: actor };
      return log(d.reference, d.recording);
    }
    case 'decide': {
      const d = liveDrawing(c) || fail('No valid drawing to decide on');
      if (c.decision || c.denied) fail('Already decided');
      if (p.approve === true) c.decision = { approved: true, drawing: d.reference, by: actor, at: now };
      else {
        if (!DENIALS.includes(p.ground)) fail('Denial is permitted only for proven fraud, proven identity error or ineligibility');
        c.decision = { approved: false, drawing: d.reference, by: actor, at: now, ground: p.ground, explanation: need(p.explanation, 'Written explanation'), evidence: need(p.evidence, 'Evidence') };
        c.denied = true;
      }
      return log(d.reference, c.decision);
    }
    case 'complete-renunciation': {
      if (!c.decision?.approved) fail('Presidential approval is required');
      c.completedAt = now; c.renunciationReference = need(p.reference, 'Official record reference');
      db.cycles.push({ ...newCycle(c.number + 1, now), opensAt: now }); // Sections 3 and 13
      return log(`cycle ${c.number}`, 'Renunciation completed; next cycle begun');
    }
    case 'order-redraw': {
      const d = liveDrawing(c) || fail('No drawing to redraw');
      if (!REDRAW_REASONS.includes(p.ground)) fail('Not a permitted redraw reason');
      need(p.explanation, 'Documented reason'); need(p.evidence, 'Supporting evidence');
      d.invalidated = { ground: p.ground, explanation: p.explanation, evidence: p.evidence, by: actor, at: now, previousDecision: c.decision };
      const r = reg(d.winner);
      const mustExclude = [0, 3, 4].includes(REDRAW_REASONS.indexOf(p.ground));
      if (mustExclude || p.excludeSelected === true) {
        r.status = 'Removed'; r.removal = { provision: p.ground, reason: p.explanation, by: actor, at: now }; db.receipts[r.ref].status = 'Removed';
      }
      if (REDRAW_REASONS.indexOf(p.ground) === 2) c.frozen.softwareHash = ctx.softwareHash; // corrected software, recorded
      c.redrawNeeded = p.ground; c.decision = null; c.denied = false; c.session = null;
      return log(d.reference, d.invalidated, null, p.explanation);
    }
    case 'declare-emergency': {
      if (activeEmergency(db)) fail('An emergency is already active');
      if (!EMERGENCIES.includes(p.type)) fail('Not a qualifying emergency');
      const e = { id: `E${db.emergencies.length + 1}`, type: p.type, explanation: need(p.explanation, 'Explanation'), why: need(p.why, 'Why the lottery cannot safely occur'),
        expected: need(p.expected, 'Expected postponement'), declaredAt: now, expectedEndDate: date(p.expectedEndDate, 'Expected end date'), actualEndDate: null, by: actor };
      db.emergencies.push(e); c.session = null;
      return log(e.id, e);
    }
    case 'end-emergency': {
      const e = activeEmergency(db) || fail('No active emergency');
      e.actualEndDate = now; e.endNote = need(p.reason, 'Reason');
      // Only a drawing whose date fell due during the emergency is postponed.
      if (c.drawAt && c.drawAt <= now && !liveDrawing(c)) { c.drawDeadline = new Date(Date.parse(now) + 90 * 864e5).toISOString(); c.postponed = true; }
      return log(e.id, { actualEndDate: now, drawDeadline: c.drawDeadline });
    }
    case 'announce': {
      const a = { title: need(p.title, 'Title'), body: need(p.body, 'Body'), at: now, by: actor };
      db.announcements.unshift(a);
      return log('announcement', a.title);
    }
  }
}

export function drawBlockers(db, c, ctx) {
  const b = [];
  if (activeEmergency(db)) b.push('emergency postponement active');
  if (!c.closedAt) b.push('registration not closed');
  if (!c.publishedAt) b.push('final list not published');
  if (!c.verifiedAt) b.push('public verification not completed');
  if (openAppeals(c).length) b.push('unresolved appeals');
  if (!approved(db)) b.push('weighting system not approved');
  if (c.frozen && c.frozen.configHash !== scoringHash(db)) b.push('scoring configuration differs from the frozen record');
  if (c.frozen && c.frozen.softwareHash !== ctx.softwareHash) b.push('software changed after registration closed');
  if (!ctx.testsPassed) b.push('software tests did not pass');
  if (!db.config.policyHash || sha(ctx.policyText?.trim() || '') !== db.config.policyHash) b.push('official policy text not adopted or since changed');
  if (!c.drawAt || ctx.now < c.drawAt) b.push('scheduled drawing time not reached');
  if (liveDrawing(c)) b.push('a drawing already exists');
  if (!eligible(c).length) b.push('no eligible entries');
  return b;
}

export function publicView(db, now, auditHead, trail) {
  const cycles = db.cycles.map((c) => {
    const list = eligible(c);
    const shown = c.publishedAt ? c.registrants.filter((r) => ['Eligible', 'Removed'].includes(r.status)) : [];
    const pct = percentages(list.map((r) => weighted(db, c, r).weight));
    return {
      number: c.number, status: status(db, c, now), startedOn: c.startedOn, opensAt: c.opensAt, closesAt: c.closesAt, drawAt: c.drawAt, drawDeadline: c.drawDeadline,
      closedAt: c.closedAt, publishedAt: c.publishedAt, verifiedAt: c.verifiedAt, completedAt: c.completedAt,
      totalRegistered: c.registrants.filter((r) => !['Withdrawn', 'Rejected'].includes(r.status)).length, eligibleCount: list.length,
      listHash: c.frozen?.listHash || null, formulaVersion: c.frozen?.formulaVersion || FORMULA_VERSION,
      occupationsFrozen: c.frozen?.occupations || null,
      corrections: (c.frozen?.corrections || []).map((x) => ({ appeal: x.appeal, at: x.at })),
      registrants: shown.map((r) => { const w = weighted(db, c, r) || c.frozen.weights[r.ref]; return {
        publicId: r.publicId, name: db.config.publishNames ? r.name : null, occupation: r.occupation, factors: w.factors, importance: w.importance,
        weight: w.weight, weightDisplay: weightNumber(w.weight), probability: r.status === 'Eligible' ? pct[list.indexOf(r)] : 0, status: r.status }; }),
      drawings: c.drawings.map(({ openedBy, drawnBy, ...d }) => ({ ...d, witnesses: d.witnesses.map((w) => ({ name: w.name, at: w.at })),
        recording: d.recording && { sha256: d.recording.sha256, size: d.recording.size, verifiedAt: d.recording.verifiedAt },
        invalidated: d.invalidated && { ground: d.invalidated.ground, explanation: d.invalidated.explanation, at: d.invalidated.at } })),
      session: c.session && { reference: c.session.reference, openedAt: c.session.openedAt, witnesses: c.session.witnesses.map((w) => w.name) },
      decision: c.decision && { approved: c.decision.approved, at: c.decision.at, ground: c.decision.ground, explanation: c.decision.explanation, drawing: c.decision.drawing },
      appeals: c.appeals.map((a) => ({ ref: a.ref, category: a.category, status: a.status, submittedAt: a.submittedAt, resolvedAt: a.resolvedAt })),
    };
  });
  return { generatedAt: now, weightingApproved: approved(db), publishNames: db.config.publishNames, policyHash: db.config.policyHash,
    occupations: db.config.occupations, cycles, announcements: db.announcements.map(({ by, ...a }) => a),
    emergencies: db.emergencies.map(({ by, ...e }) => e), receipts: db.receipts, auditHead,
    updates: trail.slice(-200).map((e) => ({ seq: e.seq, at: e.at, action: e.action, hash: e.hash })) };
}

export function append(trail, e) {
  const entry = { seq: trail.length + 1, ...e, prevHash: trail.at(-1)?.hash || '0'.repeat(64) };
  entry.hash = sha(canon(entry)); trail.push(entry); return entry;
}
export function verifyTrail(trail, db) {
  let prev = '0'.repeat(64);
  for (const [i, e] of trail.entries()) {
    const { hash, ...rest } = e;
    if (e.seq !== i + 1 || e.prevHash !== prev || sha(canon(rest)) !== hash) fail(`INTEGRITY FAILURE: audit entry ${i + 1} was altered`);
    prev = hash;
  }
  if (trail.length && trail.at(-1).stateHash !== sha(canon(db))) fail('INTEGRITY FAILURE: db.json was changed outside the engine');
}
export const stateHash = (db) => sha(canon(db));
