// Officials' console. The token is held in memory only and sent only to api.github.com.
import { $, esc, when, pct, badge, table, json, download, cryptoBytes } from './common.js';
import { makeWheel } from './wheel.js';
import { FACTORS, scoreOf, positionNames } from './anii.js';
import { rawWeight, weightNumber, percentages, pickIndex } from './weights.js';
const EMERGENCIES = ['War involving Avena', 'Foreign military invasion', 'Civil war', 'Nationwide natural disaster causing widespread government disruption', 'Nationwide pandemic preventing government operations', 'Nationwide failure of government communication or digital infrastructure', 'Another event making a secure national lottery objectively impossible'];
const REDRAW = ['Selected citizen died before renunciation', 'Fraud proven', 'Software malfunction affected the result', 'Identity fraud discovered', 'Selected citizen legally ineligible before renunciation', 'Drawing invalidated under anti-manipulation provisions'];
const points = FACTORS.map(([k, l, max]) => [k, `${l} (0 to ${max})`, 'number']);
const t = (k, l) => [k, l, 'text'], a = (k, l) => [k, l, 'area'], c = (k, l) => [k, l, 'check'], s = (k, l, o) => [k, l, 'select', o];
const reason = a('reason', 'Reason');
const ACTIONS = {
  Dashboard: { refresh: ['Create or refresh the public records', []], announce: ['Publish announcement', [t('title', 'Title'), a('body', 'Text')]], 'set-cycle': ['Set dates, e.g. 2031-01-31T17:00:00-04:00. Registration closes six months before the drawing. The drawing date is final except under Section 9', [t('opensAt', 'Registration opens (first cycle only)'), t('drawAt', 'Drawing'), reason]], 'set-officials': ['Set officials and roles', [['officials', 'JSON: {"github-login":"president|registrar|appeals|drawing|witness"}', 'json'], reason]] },
  'Citizen records': { 'import-citizens': ['Import or synchronise from the citizen system', [['citizens', 'Paste CSV with a header line: id,name,positions  (separate several positions with ; and add (acting) where needed, e.g. ASA|Head of ASA;Military rank|Soldier)', 'csv'], reason]], 'set-appointments': ['Change a citizen\u2019s appointments', [t('id', 'National ID'), ['positions', 'Positions held (hold Ctrl to choose several; choose none to clear)', 'positions'], ['acting', 'Which of these are acting?', 'positions'], reason]] },
  Registration: { 'add-registrant': ['Open a registration for a citizen (weight comes from the ANII)', [t('code', 'National ID'), t('confirmedBy', 'How you confirmed identity and consent with the citizen'), c('citizen', 'Citizenship confirmed'), c('understands', 'The citizen understands the policy'), c('consent', 'The citizen explicitly consents to permanent renunciation if selected')]], remove: ['Withdrawal or removal permitted by Section 3', [t('ref', 'Reference or public ID'), s('provision', 'Ground', ['Voluntarily withdrew before the deadline', 'Registrant died', 'Lost Avenan citizenship before the drawing', 'Registration proven fraudulent']), t('withdrawnAt', 'If withdrawal: when it was made (with time zone)'), a('evidence', 'Evidence'), reason]], 'correct-details': ['Correct a name (Section 5)', [t('ref', 'Reference or public ID'), t('name', 'Corrected name'), reason]] },
  'Importance Index': { 'set-position': ['Add a position or change its points (President)', [t('position', 'Position, written Body|Title'), ...points, c('single', 'Only one holder allowed'), reason]], 'set-options': ['Publication and acting-position rules', [c('publishNames', 'Publish names (otherwise public IDs)'), ['actingPercent', 'Acting positions count this % of full points', 'number'], reason]], 'approve-weighting': ['Approve the ANII and weighting (President)', [a('reason', 'Government approval note')]] },
  'Public verification': { 'publish-list': ['Publish the final registrant list', [reason]], 'complete-verification': ['Declare verification complete', []] },
  Appeals: { 'log-appeal': ['Record an appeal for a citizen', [t('name', 'Citizen'), t('code', 'Identification code'), s('category', 'Category', ['Exclusion', 'Incorrect personal information', 'Incorrect weighting', 'Administrative error', 'Fraud', 'Software malfunction', 'Identity error']), a('description', 'Description'), a('support', 'Supporting information')]], 'resolve-appeal': ['Update or decide an appeal', [t('ref', 'Appeal reference'), s('status', 'Status', ['Under Review', 'Awaiting Information', 'Approved', 'Denied', 'Resolved']), a('explanation', 'Written explanation')]] },
  Drawing: { 'adopt-policy': ['Adopt the uploaded policy text (President)', [c('confirm', 'The uploaded text is the complete official policy, all 14 sections')]], 'open-drawing': ['Open a drawing session', [c('recordingStarted', 'Uninterrupted recording has started'), t('recordingReference', 'Recording reference')]], 'witness-confirm': ['Confirm that I am present as a witness', [t('name', 'My full name')]], 'verify-recording': ['Verify an uploaded recording (release asset)', [t('tag', 'Release tag'), t('file', 'File name')]], 'order-redraw': ['Order a redraw (President)', [s('ground', 'Permitted reason', REDRAW), a('explanation', 'Documented reason'), a('evidence', 'Supporting evidence'), c('excludeSelected', 'Also remove the selected citizen (automatic for death, identity fraud, ineligibility)')]] },
  'Presidential approval': { decide: ['Record the decision', [c('approve', 'Approve the renunciation'), s('ground', 'If denying: ground', ['', 'Proven fraud', 'Proven identity error', 'Failure to satisfy legal eligibility requirements']), a('explanation', 'If denying: written explanation'), a('evidence', 'If denying: evidence')]], 'complete-renunciation': ['Record completed renunciation and begin next cycle', [t('reference', 'Official record reference')]] },
  'Emergency management': { 'declare-emergency': ['Declare an emergency (President)', [s('type', 'Type', EMERGENCIES), a('explanation', 'Explanation'), a('why', 'Why the lottery cannot safely occur'), t('expected', 'Expected postponement'), t('expectedEndDate', 'Expected end date (with time zone)')]], 'end-emergency': ['End the emergency', [reason]] },
};
const app = $('#app');
let positionKeys = [];
let token = '', repo = (await json('data/public/config.json', {})).recordsRepo || '';

async function api(path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${repo}${path}`, { cache: 'no-store', ...opts, headers: { authorization: `Bearer ${token}`, accept: opts.accept || 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub refused (${r.status}). Check the repository name and your token's permissions.`);
  return r;
}
const file = async (p) => (await api(`/contents/${p}`, { accept: 'application/vnd.github.raw+json' })).text();

function form(action, [title, fields]) {
  const input = ([k, l, type, o]) => {
    const id = `${action}-${k}`;
    if (type === 'positions') return `<label for="${id}">${l}</label><select id="${id}" name="${k}" data-type="positions" multiple size="8">${positionKeys.map((x) => `<option value="${esc(x)}">${esc(x.replace('|', ': '))}</option>`).join('')}</select>`;
    if (type === 'check') return `<label class="check"><input type="checkbox" name="${k}" data-type="check"> ${l}</label>`;
    const el = type === 'select' ? `<select id="${id}" name="${k}">${o.map((x) => `<option>${esc(x)}</option>`).join('')}</select>`
      : ['area', 'json', 'csv'].includes(type) ? `<textarea id="${id}" name="${k}" data-type="${type}"></textarea>`
      : `<input id="${id}" name="${k}" data-type="${type}" type="${type}" ${type === 'number' ? 'min="0" max="100" step="1"' : ''}>`;
    return `<label for="${id}">${l}</label>${el}`;
  };
  return `<details><summary>${title}</summary><form data-action="${action}">${fields.map(input).join('')}<button>Submit</button><p class="result" aria-live="polite"></p></form></details>`;
}

// id,name,positions  — quoted values may contain commas.
export function parseCsv(text) {
  const rows = text.trim().split(/\r?\n/).filter(Boolean).map((line) => (line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((v) => v.replace(/,$/, '').trim().replace(/^"|"$/g, '').replace(/""/g, '"')));
  const head = (rows.shift() || []).map((h) => h.toLowerCase());
  const at = (name) => head.indexOf(name);
  if (at('id') < 0 || at('name') < 0) throw new Error('The first line must be: id,name,positions');
  return rows.map((r) => ({ id: r[at('id')], name: r[at('name')], ...(at('positions') < 0 ? {} : { positions: (r[at('positions')] || '').split(';').map((x) => x.trim()).filter(Boolean).map((x) => ({ position: x.replace(/\s*\(acting\)$/i, ''), acting: /\(acting\)$/i.test(x) })) }) }));
}

async function send(e) {
  e.preventDefault();
  const f = e.target, action = f.dataset.action, out = f.querySelector('.result'), button = f.querySelector('button'), payload = {};
  try {
    for (const el of f.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') payload[el.name] = el.checked;
      else if (el.dataset.type === 'positions') payload[el.name] = [...el.selectedOptions].map((o) => o.value);
      else if (el.dataset.type === 'csv') payload[el.name] = parseCsv(el.value);
      else if (el.value.trim() !== '') payload[el.name] = el.dataset.type === 'json' ? JSON.parse(el.value) : el.dataset.type === 'number' ? Number(el.value) : el.value.trim();
    }
    if (action === 'set-appointments') { const acting = new Set(payload.acting); payload.positions = payload.positions.map((position) => ({ position, acting: acting.has(position) })); delete payload.acting; }
    if (!confirm('Submit this official action? It will be permanently logged.')) return;
    button.disabled = true;
    await api('/actions/workflows/records.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { action, payload: JSON.stringify(payload) } }) });
    out.innerHTML = 'Sent, not yet applied. Wait for it to finish, then press Refresh. A red run means the engine refused it; open the run to read why.';
  } catch (err) { out.textContent = err.message; button.disabled = false; }
}

function registrationPanel(cyc, live, w, share) {
  if (!cyc) return '<p class="muted">Create the records first.</p>';
  const now = new Date().toISOString();
  const state = cyc.closedAt ? 'Closed and locked' : !cyc.closesAt || now < cyc.opensAt ? 'Not yet open' : now <= cyc.closesAt ? 'Open' : 'Deadline passed, locking';
  const days = cyc.closesAt ? Math.max(0, Math.ceil((Date.parse(cyc.closesAt) - Date.now()) / 864e5)) : null;
  const canLock = !cyc.closedAt && cyc.closesAt && now > cyc.closesAt;
  const off = (label, why) => `<div><button disabled>${label}</button><p class="muted">${why}</p></div>`;
  return `<p>Status: ${badge(state)} ${days === null ? 'No deadline yet: set the drawing date under Dashboard.' : `Closes ${when(cyc.closesAt)} (${days} days left)`}</p>
    <div class="grid">${off('Open registration', cyc.number > 1 ? 'Opened automatically when this cycle began (Section 3).' : 'Set the opening and drawing dates under Dashboard. It then opens by itself.')}
    ${off('Close registration early', 'Not permitted. It closes exactly six months before the drawing (Section 3).')}${off('Reopen registration', 'Not permitted after the deadline.')}
    <div><button id="lock" ${canLock ? '' : 'disabled'}>Lock final list</button><p class="muted" id="lockOut">${cyc.closedAt ? `Locked ${when(cyc.closedAt)}.` : canLock ? 'The deadline has passed.' : 'Locks automatically after the deadline.'}</p></div></div>
    <button id="csv">Export registration list (CSV)</button>
    ${table(['Reference', 'Public ID', 'Name', 'National ID', 'Positions', 'ANII', 'Wheel weight', 'Status', 'Reasoning'], cyc.registrants.map((r) => { const i = live.indexOf(r); return [esc(r.ref), esc(r.publicId), esc(r.name), esc(r.code), i < 0 ? '—' : esc(w[i].positions), i < 0 ? '—' : w[i].score, i < 0 ? '—' : pct(share[i]), badge(r.status), i < 0 ? '—' : `<details><summary>Show</summary>${w[i].factors.map((f) => `${f.label}: ${f.value100 / 100}/${f.max}${f.from ? ` (${esc(f.from.replace('|', ': '))})` : ''}`).join('<br>')}<br>I = ${w[i].score}<br>W = 1/(1+I/25)² = ${weightNumber(w[i].weight).toPrecision(8)}<br>Share = W ÷ total W</details>`]; }))}`;
}

// The wheel shows the real entries. The winner is chosen and saved by the records engine first; the wheel then lands on it.
function officialWheel(cyc, live, w, share) {
  const box = $('#wheelBox'), done = cyc?.drawings.at(-1), current = done && !done.invalidated ? done : null;
  const entries = current ? current.entries : live.map((r, i) => ({ publicId: r.publicId, label: r.name, weight: w[i].weight }));
  if (!entries.length) { box.innerHTML = '<p class="muted">The wheel appears once citizens are registered.</p>'; return; }
  const witnesses = cyc.session?.witnesses.length || 0;
  const ready = !current && cyc.session && witnesses >= 3;
  box.innerHTML = `<p>${current ? `Recorded drawing ${esc(current.reference)}.` : ready ? '<b>Ready to spin.</b>' : `Locked: ${cyc.session ? `${witnesses} of 3 witnesses have confirmed` : 'open a drawing session under Drawing below'}.`}</p>
    <canvas class="wheel" id="gov" role="img" aria-label="Official spin wheel"></canvas>
    <button id="spinReal" class="spin" ${ready || current ? '' : 'disabled'}>${current ? 'Replay the recorded result' : 'BEGIN OFFICIAL DRAWING'}</button> ${current ? '' : '<button id="testSpin">Test wheel (not official)</button>'} <button id="pause">Pause animation</button> <a class="button" href="results.html">Previous results</a> ${current ? `<a class="button" target="_blank" rel="noopener" href="https://github.com/${esc(repo)}/releases${current.recording ? `/tag/${encodeURIComponent(current.recording.tag)}` : ''}">View recording</a>` : ''}<p class="big" id="govWon" aria-live="polite"></p>
    ${table(['Citizen', 'Public ID', 'Chance'], entries.map((e, i) => [esc(e.label), esc(e.publicId), pct(percentages(entries.map((x) => x.weight))[i])]))}`;
  const wheel = makeWheel($('#gov'), entries);
  $('#pause').onclick = () => { $('#pause').textContent = wheel.toggle() ? 'Resume animation' : 'Pause animation'; };
  if ($('#testSpin')) $('#testSpin').onclick = async () => { const i = pickIndex(entries.map((e) => e.weight), cryptoBytes); $('#govWon').textContent = ''; if (await wheel.spinTo(i)) $('#govWon').textContent = `TEST ONLY, NOT A RESULT: ${entries[i].label}`; };
  const show = async (d) => { await wheel.spinTo(d.entries.findIndex((e) => e.publicId === d.winner)); $('#govWon').textContent = `Selected: ${d.winnerLabel} (${d.winner})`; };
  $('#spinReal').onclick = async () => {
    const button = $('#spinReal'), out = $('#govWon');
    if (current) { button.disabled = true; out.textContent = ''; await show(current); button.disabled = false; return; }
    if (!confirm('This is the OFFICIAL drawing. It can happen only once. Spin?')) return;
    button.disabled = true; out.textContent = 'Drawing securely. Keep this page open; this can take a few minutes…';
    try {
      await api('/actions/workflows/records.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { action: 'draw', payload: '{}' } }) });
      for (let tries = 0; tries < 60; tries++) {
        await new Promise((r) => setTimeout(r, 5000));
        const d = JSON.parse(await file('records/db.json')).cycles.at(-1).drawings.at(-1);
        if (d && d.reference === cyc.session.reference) { out.textContent = ''; await show(d); return; }
      }
      out.textContent = 'No result yet. Do not spin again. Check Latest runs, then press Refresh.';
    } catch (e) { out.textContent = `${e.message} Check Latest runs before trying again.`; }
  };
}

async function load() {
  const db = JSON.parse(await file('records/db.json').catch(() => 'null'));
  const audit = (await file('records/audit.jsonl').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const runs = (await (await api('/actions/workflows/records.yml/runs?per_page=5')).json()).workflow_runs;
  const cyc = db?.cycles.at(-1);
  const live = (cyc?.registrants || []).filter((r) => r.status === 'Eligible');
  const w = live.map((r) => cyc.frozen?.weights[r.ref] || (() => { const x = scoreOf(db.citizens[r.code].positions, db.config.positions, db.config.actingPercent); return { score: x.score100 / 100, factors: x.factors, positions: positionNames(db.citizens[r.code].positions), weight: rawWeight(x.score100).toString() }; })());
  const share = percentages(w.map((x) => x.weight));
  const count = (st) => cyc?.registrants.filter((r) => r.status === st).length || 0;
  const views = {
    Dashboard: db ? `<p>Cycle ${cyc.number} · eligible ${count('Eligible')} · open appeals ${cyc.appeals.filter((x) => !x.resolvedAt).length}</p><p>Closes ${when(cyc.closesAt)} · Drawing ${when(cyc.drawAt)}</p><h3>Recent activity</h3>${table(['When', 'User', 'Action', 'Record', 'Reason'], audit.slice(-10).reverse().map((x) => [when(x.at), esc(x.user), esc(x.action), esc(x.record), esc(x.reason)]))}` : '<p class="notice">No records yet. Run "Process citizen submissions now" once to initialise.</p>',
    'Citizen records': table(['National ID', 'Name', 'Positions', 'ANII', 'Score history'], Object.entries(db?.citizens || {}).map(([id, x]) => [esc(id), esc(x.name), esc(positionNames(x.positions)), scoreOf(x.positions, db.config.positions, db.config.actingPercent).score100 / 100, `<details><summary>${x.history.length}</summary>${x.history.map((h) => `${when(h.at)}: ${h.score} (${esc(h.by)}: ${esc(h.why)})`).join('<br>')}</details>`]), 'No citizen records have been imported.'),
    Registration: `${registrationPanel(cyc, live, w, share)}`,
    'Importance Index': `<p>${db?.config.weightingApproval ? `Approved by ${esc(db.config.weightingApproval.by)}, ${when(db.config.weightingApproval.at)} (void if anything changed since)` : '<b>DRAFT. Not approved.</b>'}</p><details><summary>Position register (${Object.keys(db?.config.positions || {}).length})</summary>${table(['Position', ...FACTORS.map((f) => f[1])], Object.entries(db?.config.positions || {}).map(([k, v]) => [esc(k.replace('|', ': ')), ...FACTORS.map(([f]) => v.points[f])]))}</details>`,
    Appeals: table(['Reference', 'Citizen', 'ID code', 'Category', 'Description', 'Support', 'Status', 'Official', 'Explanation', 'Resolved'], (cyc?.appeals || []).map((x) => [esc(x.ref), esc(x.citizen), esc(x.code), esc(x.category), esc(x.description), esc(x.support), badge(x.status), esc(x.official), esc(x.explanation), x.resolvedAt ? when(x.resolvedAt) : '—'])),
  };
  positionKeys = Object.keys(db?.config.positions || {});
  app.querySelector('#console').innerHTML = `<div class="card" id="wheelCard"><h2>Official Spin Wheel</h2><div id="wheelBox"></div></div><div class="card"><h2>Latest runs</h2>${table(['Started', 'By', 'Result'], runs.map((r) => [when(r.created_at), esc(r.actor?.login), `<a href="${esc(r.html_url)}" target="_blank" rel="noopener">${esc(r.conclusion || r.status)}</a>`]))}<button id="refresh">Refresh</button></div>
    ${Object.entries(ACTIONS).map(([name, list]) => `<div class="card"><h2>${name}</h2>${views[name] || ''}${Object.entries(list).map(([k, v]) => form(k, v)).join('')}</div>`).join('')}
    <div class="card"><h2>Archives</h2><button id="dbdl">Download private records</button> <button id="audl">Download audit log</button></div>`;
  app.querySelector('[data-action=set-options] [name=publishNames]').checked = db?.config.publishNames ?? true;
  $('#csv').onclick = () => download(`avena-registrations-cycle-${cyc.number}.csv`, [['reference', 'public_id', 'name', 'national_id', 'positions', 'anii', 'wheel_percent', 'status'], ...(cyc.registrants || []).map((r) => { const i = live.indexOf(r); return [r.ref, r.publicId, r.name, r.code, i < 0 ? '' : w[i].positions, i < 0 ? '' : w[i].score, i < 0 ? '' : share[i], r.status]; })].map((row) => row.map((v) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  $('#lock').onclick = async () => { if (confirm('Lock the final registration list? This cannot be undone.')) { await api('/actions/workflows/records.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { action: 'close-registration', payload: '{}' } }) }); $('#lockOut').textContent = 'Sent. Press Refresh after the run finishes.'; } };
  officialWheel(cyc, live, w, share);
  $('#refresh').onclick = () => load().catch((e) => alert(e.message));
  $('#dbdl').onclick = async () => download('avena-private-records.json', await file('records/db.json'));
  $('#audl').onclick = async () => download('avena-audit.jsonl', await file('records/audit.jsonl'), 'text/plain');
  app.querySelectorAll('form[data-action]').forEach((f) => f.addEventListener('submit', send));
}

app.innerHTML = `<div class="hero"><img class="flag" src="assets/images/flag.png" alt="Flag of Avena"><h1>Government Office</h1></div><div class="notice bad">For authorised officials only. Use a private device and a short-lived, fine-grained token limited to the records repository. GitHub, not this page, enforces access. Close the tab when finished.</div>
  <form class="card" id="login"><label for="repo">Private records repository (owner/name)</label><input id="repo" required value="${esc(repo)}"><label for="token">Your token</label><input id="token" type="password" autocomplete="off" required><button>Connect</button><p class="result" aria-live="polite"></p></form>
  <div id="console"></div>`;
$('#login').onsubmit = async (e) => {
  e.preventDefault(); repo = $('#repo').value.trim(); token = $('#token').value.trim(); $('#token').value = '';
  const out = $('#login .result'); out.textContent = 'Connecting…';
  try { if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Use owner/name.'); await load(); out.textContent = 'Connected.'; } catch (err) { token = ''; out.textContent = err.message; }
};
