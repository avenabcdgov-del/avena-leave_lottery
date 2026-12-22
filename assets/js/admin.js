// Officials' console. The token is held in memory only and sent only to api.github.com.
import { $, esc, when, pct, badge, table, json, download } from './common.js';
import { makeWheel } from './wheel.js';
import { scoresFrom, questionHtml } from './rubric.js';
import { FACTORS, importance100, rawWeight, weightNumber, percentages } from './weights.js';
const EMERGENCIES = ['War involving Avena', 'Foreign military invasion', 'Civil war', 'Nationwide natural disaster causing widespread government disruption', 'Nationwide pandemic preventing government operations', 'Nationwide failure of government communication or digital infrastructure', 'Another event making a secure national lottery objectively impossible'];
const REDRAW = ['Selected citizen died before renunciation', 'Fraud proven', 'Software malfunction affected the result', 'Identity fraud discovered', 'Selected citizen legally ineligible before renunciation', 'Drawing invalidated under anti-manipulation provisions'];
const q = ['q', '', 'questions'];
const t = (k, l) => [k, l, 'text'], a = (k, l) => [k, l, 'area'], c = (k, l) => [k, l, 'check'], s = (k, l, o) => [k, l, 'select', o];
const reason = a('reason', 'Reason');
const ACTIONS = {
  Dashboard: { refresh: ['Create or refresh the public records', []], announce: ['Publish announcement', [t('title', 'Title'), a('body', 'Text')]], 'set-cycle': ['Set dates, e.g. 2031-01-31T17:00:00-04:00. Registration closes six months before the drawing. The drawing date is final except under Section 9', [t('opensAt', 'Registration opens (first cycle only)'), t('drawAt', 'Drawing'), reason]], 'set-officials': ['Set officials and roles', [['officials', 'JSON: {"github-login":"president|registrar|appeals|drawing|witness"}', 'json'], reason]] },
  Registration: { 'add-registrant': ['Register a citizen', [t('name', 'Full name'), t('code', 'Avenan identification code'), ['occupation', 'Officially recorded occupation', 'occupation'], a('duties', 'Actual duties and responsibilities (describe)'), q, t('confirmedBy', 'How you confirmed identity and consent with the citizen'), c('citizen', 'Citizenship confirmed'), c('understands', 'The citizen understands the policy'), c('consent', 'The citizen explicitly consents to permanent renunciation if selected')]], remove: ['Withdrawal or removal permitted by Section 3', [t('ref', 'Reference or public ID'), s('provision', 'Ground', ['Voluntarily withdrew before the deadline', 'Registrant died', 'Lost Avenan citizenship before the drawing', 'Registration proven fraudulent']), t('withdrawnAt', 'If withdrawal: when it was made (with time zone)'), a('evidence', 'Evidence'), reason]], 'correct-details': ['Correct a name or ID code (Section 5)', [t('ref', 'Reference or public ID'), t('name', 'Corrected name'), t('code', 'Corrected ID code'), reason]], 'close-registration': ['Close registration and freeze weights', []] },
  Weighting: { 'set-occupation': ['Add or edit an occupation', [t('name', 'Occupation'), ['O', 'Occupation importance (0 to 100)', 'number'], reason]], assess: ['Re-rate a citizen (before the deadline)', [t('ref', 'Reference or public ID'), a('duties', 'Updated duties (optional)'), q, reason]], 'set-options': ['Publication rule', [c('publishNames', 'Publish names (otherwise public IDs)'), reason]], 'approve-weighting': ['Approve the weighting system (President)', [a('reason', 'Government approval note')]] },
  'Public verification': { 'publish-list': ['Publish the final registrant list', [reason]], 'complete-verification': ['Declare verification complete', []] },
  Appeals: { 'log-appeal': ['Record an appeal for a citizen', [t('name', 'Citizen'), t('code', 'Identification code'), s('category', 'Category', ['Exclusion', 'Incorrect personal information', 'Incorrect weighting', 'Administrative error', 'Fraud', 'Software malfunction', 'Identity error']), a('description', 'Description'), a('support', 'Supporting information')]], 'resolve-appeal': ['Update or decide an appeal', [t('ref', 'Appeal reference'), s('status', 'Status', ['Under Review', 'Awaiting Information', 'Approved', 'Denied', 'Resolved']), a('explanation', 'Written explanation')]] },
  Drawing: { 'adopt-policy': ['Adopt the uploaded policy text (President)', [c('confirm', 'The uploaded text is the complete official policy, all 14 sections')]], 'open-drawing': ['Open a drawing session', [c('recordingStarted', 'Uninterrupted recording has started'), t('recordingReference', 'Recording reference')]], 'witness-confirm': ['Confirm that I am present as a witness', [t('name', 'My full name')]], 'verify-recording': ['Verify an uploaded recording (release asset)', [t('tag', 'Release tag'), t('file', 'File name')]], 'order-redraw': ['Order a redraw (President)', [s('ground', 'Permitted reason', REDRAW), a('explanation', 'Documented reason'), a('evidence', 'Supporting evidence'), c('excludeSelected', 'Also remove the selected citizen (automatic for death, identity fraud, ineligibility)')]] },
  'Presidential approval': { decide: ['Record the decision', [c('approve', 'Approve the renunciation'), s('ground', 'If denying: ground', ['', 'Proven fraud', 'Proven identity error', 'Failure to satisfy legal eligibility requirements']), a('explanation', 'If denying: written explanation'), a('evidence', 'If denying: evidence')]], 'complete-renunciation': ['Record completed renunciation and begin next cycle', [t('reference', 'Official record reference')]] },
  'Emergency management': { 'declare-emergency': ['Declare an emergency (President)', [s('type', 'Type', EMERGENCIES), a('explanation', 'Explanation'), a('why', 'Why the lottery cannot safely occur'), t('expected', 'Expected postponement'), t('expectedEndDate', 'Expected end date (with time zone)')]], 'end-emergency': ['End the emergency', [reason]] },
};
const app = $('#app');
let occupationNames = [];
let token = '', repo = (await json('data/public/config.json', {})).recordsRepo || '';

async function api(path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${repo}${path}`, { cache: 'no-store', ...opts, headers: { authorization: `Bearer ${token}`, accept: opts.accept || 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub refused (${r.status}). Check the repository name and your token's permissions.`);
  return r;
}
const file = async (p) => (await api(`/contents/${p}`, { accept: 'application/vnd.github.raw+json' })).text();

function form(action, [title, fields]) {
  const input = ([k, l, type, o]) => {
    if (type === 'questions') return questionHtml(`${action}-`);
    const id = `${action}-${k}`;
    if (type === 'check') return `<label class="check"><input type="checkbox" name="${k}" data-type="check"> ${l}</label>`;
    const el = type === 'select' || type === 'occupation' ? `<select id="${id}" name="${k}">${(o || occupationNames).map((x) => `<option>${esc(x)}</option>`).join('')}</select>`
      : type === 'area' || type === 'json' ? `<textarea id="${id}" name="${k}" data-type="${type}"></textarea>`
      : `<input id="${id}" name="${k}" data-type="${type}" type="${type}" ${type === 'number' ? 'min="0" max="100" step="1"' : ''}>`;
    return `<label for="${id}">${l}</label>${el}`;
  };
  return `<details><summary>${title}</summary><form data-action="${action}">${fields.map(input).join('')}<button>Submit</button><p class="result" aria-live="polite"></p></form></details>`;
}

async function send(e) {
  e.preventDefault();
  const f = e.target, action = f.dataset.action, out = f.querySelector('.result'), button = f.querySelector('button'), payload = {};
  try {
    for (const el of f.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') payload[el.name] = el.checked;
      else if (el.dataset.type === 'answer') { if (el.value !== '') (payload.answers ||= {})[el.name.slice(2)] = Number(el.value); }
      else if (el.value.trim() !== '') payload[el.name] = el.dataset.type === 'json' ? JSON.parse(el.value) : el.dataset.type === 'number' ? Number(el.value) : el.value.trim();
    }
    if (!confirm('Submit this official action? It will be permanently logged.')) return;
    button.disabled = true;
    await api('/actions/workflows/records.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { action, payload: JSON.stringify(payload) } }) });
    out.innerHTML = 'Sent, not yet applied. Wait for it to finish, then press Refresh. A red run means the engine refused it; open the run to read why.';
  } catch (err) { out.textContent = err.message; button.disabled = false; }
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
    <button id="spinReal" ${ready || current ? '' : 'disabled'}>${current ? 'Replay the recorded result' : 'SPIN THE OFFICIAL WHEEL'}</button><p class="big" id="govWon" aria-live="polite"></p>
    ${table(['Citizen', 'Public ID', 'Chance'], entries.map((e, i) => [esc(e.label), esc(e.publicId), pct(percentages(entries.map((x) => x.weight))[i])]))}`;
  const wheel = makeWheel($('#gov'), entries);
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
  const w = live.map((r) => cyc.frozen?.weights[r.ref] || (() => { const v = scoresFrom(db.config.occupations[r.occupation].O, r.answers); return { factors: v, importance: importance100(v) / 100, weight: rawWeight(v).toString() }; })());
  const share = percentages(w.map((x) => x.weight));
  const count = (st) => cyc?.registrants.filter((r) => r.status === st).length || 0;
  const views = {
    Dashboard: db ? `<p>Cycle ${cyc.number} · eligible ${count('Eligible')} · open appeals ${cyc.appeals.filter((x) => !x.resolvedAt).length}</p><p>Closes ${when(cyc.closesAt)} · Drawing ${when(cyc.drawAt)}</p><h3>Recent activity</h3>${table(['When', 'User', 'Action', 'Record', 'Reason'], audit.slice(-10).reverse().map((x) => [when(x.at), esc(x.user), esc(x.action), esc(x.record), esc(x.reason)]))}` : '<p class="notice">No records yet. Run "Process citizen submissions now" once to initialise.</p>',
    Registration: table(['Reference', 'Public ID', 'Name', 'ID code', 'Occupation', 'Duties', 'Entered by', 'Status'], (cyc?.registrants || []).map((r) => [esc(r.ref), esc(r.publicId), esc(r.name), esc(r.code), esc(r.occupation), esc(r.duties), esc(r.enteredBy), badge(r.status)])),
    Weighting: `<p>${db?.config.weightingApproval ? `Last approval: ${esc(db.config.weightingApproval.by)}, ${when(db.config.weightingApproval.at)} (void if ratings changed since)` : 'Not approved: demonstration mode.'}</p>${table(['Citizen', 'Occupation', ...FACTORS.map((f) => f[0]), 'I', 'Raw weight', 'Chance if eligible', 'Breakdown'], live.map((r, i) => [esc(r.name), esc(r.occupation), ...FACTORS.map(([k]) => w[i].factors[k]), w[i].importance, weightNumber(w[i].weight).toPrecision(8), pct(share[i]), `<details><summary>Show</summary>I = ${FACTORS.map(([k, , p]) => `${p / 100}×${w[i].factors[k]}`).join(' + ')}<br>W = 1/(1+${w[i].importance}/25)²<br>Status: ${esc(r.status)}</details>`]))}<h3>Frozen configurations</h3>${table(['Cycle', 'Frozen', 'Formula', 'Configuration fingerprint'], (db?.cycles || []).filter((x) => x.frozen).map((x) => [x.number, when(x.frozen.at), esc(x.frozen.formulaVersion), `<code>${esc(x.frozen.configHash)}</code>`]))}`,
    Appeals: table(['Reference', 'Citizen', 'ID code', 'Category', 'Description', 'Support', 'Status', 'Official', 'Explanation', 'Resolved'], (cyc?.appeals || []).map((x) => [esc(x.ref), esc(x.citizen), esc(x.code), esc(x.category), esc(x.description), esc(x.support), badge(x.status), esc(x.official), esc(x.explanation), x.resolvedAt ? when(x.resolvedAt) : '—'])),
  };
  occupationNames = Object.keys(db?.config.occupations || {});
  app.querySelector('#console').innerHTML = `<div class="card" id="wheelCard"><h2>Official Spin Wheel</h2><div id="wheelBox"></div></div><div class="card"><h2>Latest runs</h2>${table(['Started', 'By', 'Result'], runs.map((r) => [when(r.created_at), esc(r.actor?.login), `<a href="${esc(r.html_url)}" target="_blank" rel="noopener">${esc(r.conclusion || r.status)}</a>`]))}<button id="refresh">Refresh</button></div>
    ${Object.entries(ACTIONS).map(([name, list]) => `<div class="card"><h2>${name}</h2>${views[name] || ''}${Object.entries(list).map(([k, v]) => form(k, v)).join('')}</div>`).join('')}
    <div class="card"><h2>Archives</h2><button id="dbdl">Download private records</button> <button id="audl">Download audit log</button></div>`;
  app.querySelector('[data-action=set-options] [name=publishNames]').checked = db?.config.publishNames ?? true;
  officialWheel(cyc, live, w, share);
  $('#refresh').onclick = () => load().catch((e) => alert(e.message));
  $('#dbdl').onclick = async () => download('avena-private-records.json', await file('records/db.json'));
  $('#audl').onclick = async () => download('avena-audit.jsonl', await file('records/audit.jsonl'), 'text/plain');
  app.querySelectorAll('form[data-action]').forEach((f) => f.addEventListener('submit', send));
}

app.innerHTML = `<h1>Government Office</h1><div class="notice bad">For authorised officials only. Use a private device and a short-lived, fine-grained token limited to the records repository. GitHub, not this page, enforces access. Close the tab when finished.</div>
  <form class="card" id="login"><label for="repo">Private records repository (owner/name)</label><input id="repo" required value="${esc(repo)}"><label for="token">Your token</label><input id="token" type="password" autocomplete="off" required><button>Connect</button><p class="result" aria-live="polite"></p></form>
  <div id="console"></div>`;
$('#login').onsubmit = async (e) => {
  e.preventDefault(); repo = $('#repo').value.trim(); token = $('#token').value.trim(); $('#token').value = '';
  const out = $('#login .result'); out.textContent = 'Connecting…';
  try { if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Use owner/name.'); await load(); out.textContent = 'Connected.'; } catch (err) { token = ''; out.textContent = err.message; }
};
