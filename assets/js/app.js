import { $, esc, when, pct, badge, table, json, download, cryptoBytes } from './common.js';
import { FACTORS, importance100, rawWeight, weightNumber, percentages, pickIndex } from './weights.js';
import { makeWheel } from './wheel.js';
import { bindForm, reference } from './submit.js';

const site = await json('data/public/site.json', null);
const config = await json('data/public/config.json', {});
const keyFile = await json('data/public/key.json', {});
const cfg = { repo: config.repo, key: keyFile.key };
const cycles = site?.cycles || [];
const cur = cycles.at(-1) || { number: 1, status: 'Not Yet Started', registrants: [], drawings: [], appeals: [], totalRegistered: 0, eligibleCount: 0 };
const occupations = () => cur.occupationsFrozen || (Object.keys(site?.occupations || {}).length ? site.occupations : null);
const app = $('#app');
const card = (title, value) => `<div class="card"><div class="muted">${title}</div><div class="big">${value}</div></div>`;
const banner = () => (site ? '' : '<p class="notice">No official data has been published yet. No official dates exist.</p>')
  + (site && !site.weightingApproved ? '<p class="notice bad"><b>DEMONSTRATION MODE.</b> The weighting system has not been approved. No official drawing can be held.</p>' : '')
  + ((site?.emergencies || []).some((e) => !e.actualEndDate) ? '<p class="notice bad"><b>EMERGENCY POSTPONEMENT in effect.</b> <a href="emergency.html">Read the declaration</a>.</p>' : '');
const occupationSelect = () => `<label for="occupation">Officially recorded occupation</label><select id="occupation" name="occupation" required><option value="">Choose</option>${Object.keys(occupations() || {}).map((o) => `<option>${esc(o)}</option>`).join('')}</select>`;
const field = (name, label, extra = '') => `<label for="${name}">${label}</label><input id="${name}" name="${name}" ${extra} required>`;

const pages = {
  home() {
    const left = (t) => { if (!t) return 'Not yet set'; const s = Math.max(0, Math.floor((Date.parse(t) - Date.now()) / 1000)); return s ? `${Math.floor(s / 86400)}d ${Math.floor(s / 3600) % 24}h ${Math.floor(s / 60) % 60}m` : 'Passed'; };
    app.innerHTML = `${banner()}<h1>National Dashboard</h1><div class="grid">
      ${card('Five-year cycle', esc(cur.number))}${card('Lottery status', badge(cur.status))}${card('Registered citizens', cur.totalRegistered)}${card('Eligible entries', cur.eligibleCount)}
      ${card('Registration closes in', '<span id="c1"></span>')}${card('Drawing in', '<span id="c2"></span>')}</div>
      <div class="card">${table(['Date', 'When'], [['Registration opens', when(cur.opensAt)], ['Registration closes', when(cur.closesAt)], ['Scheduled drawing', when(cur.drawAt)], ...(cur.drawDeadline ? [['Latest permitted drawing', when(cur.drawDeadline)]] : [])])}</div>
      <div class="grid"><div class="card"><h2>Announcements</h2>${(site?.announcements || []).slice(0, 5).map((a) => `<h3>${esc(a.title)}</h3><p>${esc(a.body)}</p><p class="muted">${when(a.at)}</p>`).join('') || '<p class="muted">No announcements.</p>'}</div>
      <div class="card"><h2>Official updates</h2>${table(['When', 'Action'], (site?.updates || []).slice(-8).reverse().map((u) => [when(u.at), esc(u.action)]))}</div></div>
      <div class="grid">${[['registration', 'Register'], ['verification', 'Verify your entry'], ['appeals', 'Lodge an appeal'], ['results', 'Official results'], ['policy', 'Read the policy']].map(([p, t]) => `<a class="card" href="${p}.html">${t} →</a>`).join('')}</div>`;
    const tick = () => { $('#c1').textContent = left(cur.closesAt); $('#c2').textContent = left(cur.drawAt); };
    tick(); setInterval(tick, 30000);
  },
  about() {
    app.innerHTML = `<h1>About the Leave Lottery</h1><div class="card"><p>Once every five-year cycle, one volunteer is selected by weighted lottery for renunciation of Avenan citizenship. The <a href="policy.html">Citizenship Renunciation Policy</a> is the authority; this page is only a plain guide.</p>
      <ol><li>Citizens volunteer and consent to permanent renunciation if selected.</li><li>Registration closes and all weights are frozen.</li><li>The list is published and checked, and appeals are settled.</li><li>The President approves the weighting; a witnessed, recorded drawing is held.</li><li>The President reviews the selection.</li></ol>
      <p>Responsibilities that matter more to the nation mean a smaller, but never zero, chance.</p></div>`;
  },
  registration() {
    const open = cur.status === 'Registration Open';
    app.innerHTML = `${banner()}<h1>Registration</h1><p>${badge(cur.status)} Deadline: ${when(cur.closesAt)}</p>
      <div class="notice">Registration is voluntary. Your details are encrypted before they leave this device. Your GitHub username is visible on the submission. No GitHub account? Ask a registrar to enter you.</div>
      <form class="card" id="reg">${field('name', 'Full name', 'maxlength="120" autocomplete="name"')}${field('code', 'Avenan identification code', 'maxlength="60" autocomplete="off"')}${occupationSelect()}
        <label>Registration date</label><p>${esc(new Date().toLocaleDateString(undefined, { dateStyle: 'long' }))} <span class="muted">(the official time is when GitHub receives it)</span></p>
        <label class="check"><input type="checkbox" name="citizen" required> I confirm that I am a citizen of Avena.</label>
        <label class="check"><input type="checkbox" name="understands" required> I have read and understand the Citizenship Renunciation Policy.</label>
        <label class="check"><input type="checkbox" name="consent" required> I explicitly consent to the permanent renunciation of my citizenship if I am selected.</label>
        <button>Seal my registration</button><div class="result" aria-live="polite"></div></form>
      <form class="card" id="wd"><h2>Withdraw before the deadline</h2>${field('ref', 'Registration reference')}${field('code', 'Identification code', 'autocomplete="off"')}<button>Seal my withdrawal</button><div class="result" aria-live="polite"></div></form>
      <form class="card noprint" id="look"><h2>Check a status</h2>${field('ref', 'Reference')}<button>Check</button><p class="result" aria-live="polite"></p></form>`;
    bindForm($('#reg'), cfg, (v) => ({ type: 'register', ref: reference('AVN'), name: v.name.trim(), code: v.code.trim(), occupation: v.occupation, citizen: v.citizen === 'on', understands: v.understands === 'on', consent: v.consent === 'on' }));
    bindForm($('#wd'), cfg, (v) => ({ type: 'withdraw', ref: v.ref.trim().toUpperCase(), code: v.code.trim() }));
    if (!open) for (const id of ['#reg', '#wd']) { $(`${id} button`).disabled = true; $(`${id} .result`).innerHTML = '<p class="notice">Registration is not open.</p>'; }
    $('#look').onsubmit = (e) => { e.preventDefault(); const r = site?.receipts?.[new FormData(e.target).get('ref').trim().toUpperCase()]; $('#look .result').textContent = r ? `Cycle ${r.cycle}: ${r.status}` : 'No record yet. Submissions are processed about once an hour.'; };
  },
  weighting() {
    const occ = occupations() || {};
    app.innerHTML = `${banner()}<h1>National Weighting System</h1><div class="card"><p><code>I = 0.35·O + 0.25·G + 0.20·R + 0.15·S + 0.05·T</code></p><p><code>W = 1 / (1 + I/25)²</code> &nbsp; <code>P = W / ΣW × 100</code></p><p class="muted">Formula version ${esc(cur.formulaVersion || '1.0')}. Ratings may be set for an individual's actual responsibilities, so a title alone does not decide them.</p></div>
      <div class="card"><h2>Occupation classifications</h2>${table(['Occupation', ...FACTORS.map((f) => f[0]), 'I'], Object.entries(occ).map(([n, v]) => [esc(n), ...FACTORS.map(([k]) => v[k]), importance100(v) / 100]))}</div>
      <form class="card" id="calc"><h2>Calculator <span class="muted">(estimate only)</span></h2><div class="grid">${FACTORS.map(([k, l, p]) => `<div>${field(k, `${l} (${p}%)`, 'type="number" min="0" max="100" step="1" value="20"')}</div>`).join('')}</div><p class="result" aria-live="polite"></p></form>`;
    const run = () => {
      try {
        const v = Object.fromEntries(FACTORS.map(([k]) => [k, Number($(`#${k}`).value)]));
        const w = rawWeight(v), others = cur.registrants.filter((r) => r.status === 'Eligible').map((r) => r.weight);
        $('#calc .result').innerHTML = `${FACTORS.map(([k, , p]) => `${p / 100}×${v[k]}`).join(' + ')} = <b>I = ${importance100(v) / 100}</b><br>Raw weight <b>${weightNumber(w)}</b>${others.length ? `<br>Share if added to the current published list: <b>${pct(percentages([...others, w]).at(-1))}</b>` : ''}`;
      } catch (e) { $('#calc .result').textContent = e.message; }
    };
    $('#calc').oninput = run; $('#calc').onsubmit = (e) => e.preventDefault(); run();
  },
  verification() {
    app.innerHTML = `${banner()}<h1>Public Verification</h1><p>Published: ${when(cur.publishedAt)} · Drawing: ${when(cur.drawAt)}</p>
      ${cur.listHash ? `<p class="muted">Frozen list fingerprint: <code>${esc(cur.listHash)}</code></p>` : ''}
      <div class="card"><label for="q">Search by name or public ID</label><input id="q" type="search"><div id="list"></div></div>
      <p><a class="button" href="appeals.html">Report an error or a missing registration</a></p>`;
    const show = () => {
      const q = $('#q').value.toLowerCase();
      $('#list').innerHTML = table(['ID', 'Name', 'Occupation', 'Importance', 'Raw weight', 'Chance', 'Status'],
        cur.registrants.filter((r) => `${r.publicId} ${r.name}`.toLowerCase().includes(q)).map((r) => [esc(r.publicId), esc(r.name || 'Withheld'), esc(r.occupation),
          `<details><summary>${r.importance}</summary>${FACTORS.map(([k, l]) => `${l}: ${r.factors[k]}`).join('<br>')}</details>`, r.weightDisplay.toPrecision(6), pct(r.probability), badge(r.status)]),
        cur.publishedAt ? 'No match.' : 'The final list has not been published. It is due within 30 days after registration closes.');
    };
    $('#q').oninput = show; show();
  },
  async drawing() {
    const d = cur.drawings.at(-1), emergency = (site?.emergencies || []).some((e) => !e.actualEndDate);
    const checks = [['Registration closed', cur.closedAt], ['Final list published', cur.publishedAt], ['Public verification and appeals complete', cur.verifiedAt], ['Weighting approved', site?.weightingApproved], ['Official policy adopted', site?.policyHash], ['No emergency', !emergency], ['Three witnesses confirmed', (cur.session?.witnesses.length || d?.witnesses.length || 0) >= 3]];
    app.innerHTML = `${banner()}<h1>Official Drawing</h1><p>${badge(cur.status)} Scheduled: ${when(cur.drawAt)}</p>
      <div class="card"><h2>Requirements</h2><ul>${checks.map(([t, ok]) => `<li>${ok ? '✅' : '⬜'} ${t}</li>`).join('')}</ul><p class="muted">The records engine re-checks these, plus software tests and software version, before it will draw. Officials act from <a href="admin.html">Administration</a>.</p></div>
      <div class="card"><h2>National Wheel</h2>${d && !d.invalidated ? `<p>Drawing ${esc(d.reference)}, recorded ${when(d.drawnAt)}.</p><canvas class="wheel" id="official" role="img" aria-label="Official weighted wheel"></canvas><button id="replay">Replay the recorded result</button><p class="big" id="won" aria-live="polite"></p>` : '<p class="muted">No valid official result exists for this cycle.</p>'}</div>
      <div class="card demo"><h2>TEST WHEEL: DEMONSTRATION ONLY</h2><p>Fictional citizens. Nothing here is saved or official.</p><canvas class="wheel" id="demo" role="img" aria-label="Demonstration wheel"></canvas>
        <button id="spin">Spin test wheel</button> <button id="add">Add a fictional citizen</button> <button id="reset">Reset</button><p class="big" id="demoWon" aria-live="polite"></p><div id="demoTable"></div></div>`;
    if (d && !d.invalidated) {
      const w = makeWheel($('#official'), d.entries);
      $('#replay').onclick = async () => { $('#won').textContent = ''; $('#replay').disabled = true; await w.spinTo(d.entries.findIndex((e) => e.publicId === d.winner)); $('#won').textContent = `Selected: ${d.winnerLabel} (${d.winner})`; $('#replay').disabled = false; };
    }
    const occ = await json('data/demonstration/occupations.json', {});
    const start = await json('data/demonstration/citizens.json', []);
    let list, wheel;
    const build = () => {
      const entries = list.map((c) => ({ label: c.name, weight: rawWeight(occ[c.occupation]).toString(), occupation: c.occupation }));
      wheel = makeWheel($('#demo'), entries); const p = percentages(entries.map((e) => e.weight));
      $('#demoTable').innerHTML = table(['Fictional citizen', 'Occupation', 'I', 'Chance'], entries.map((e, i) => [esc(e.label), esc(e.occupation), importance100(occ[e.occupation]) / 100, pct(p[i])]));
      $('#spin').onclick = async () => {
        const i = pickIndex(entries.map((e) => e.weight), cryptoBytes);
        const buttons = ['#spin', '#add', '#reset'].map((s) => $(s)); buttons.forEach((b) => { b.disabled = true; }); $('#demoWon').textContent = '';
        await wheel.spinTo(i); buttons.forEach((b) => { b.disabled = false; });
        $('#demoWon').textContent = `DEMONSTRATION ONLY: ${entries[i].label}`;
      };
    };
    $('#add').onclick = () => { const names = Object.keys(occ); list.push({ name: `Demo ${list.length + 1} (fictional)`, occupation: names[cryptoBytes(1)[0] % names.length] }); build(); };
    $('#reset').onclick = () => { list = [...start]; $('#demoWon').textContent = ''; build(); };
    $('#reset').click();
  },
  appeals() {
    const post = cur.drawings.some((d) => !d.invalidated);
    const cats = post ? ['Fraud', 'Software malfunction', 'Identity error'] : ['Exclusion', 'Incorrect personal information', 'Incorrect weighting', 'Administrative error'];
    app.innerHTML = `${banner()}<h1>Appeals and Error Reports</h1><form class="card" id="ap">${field('name', 'Full name', 'maxlength="120"')}${field('code', 'Identification code', 'autocomplete="off"')}
      <label for="category">Category</label><select id="category" name="category">${cats.map((c) => `<option>${c}</option>`).join('')}</select>
      <label for="description">Description</label><textarea id="description" name="description" required maxlength="3000"></textarea><label for="support">Supporting information</label><textarea id="support" name="support" maxlength="3000"></textarea>
      <button>Seal my appeal</button><div class="result" aria-live="polite"></div></form>
      <div class="card"><h2>Appeals register</h2>${table(['Reference', 'Category', 'Submitted', 'Status', 'Resolved'], cycles.flatMap((c) => c.appeals).map((a) => [esc(a.ref), esc(a.category), when(a.submittedAt), badge(a.status), a.resolvedAt ? when(a.resolvedAt) : '—']))}<p class="muted">Names, descriptions and written explanations are private. Ask the appeals officer for your written explanation.</p></div>`;
    bindForm($('#ap'), cfg, (v) => ({ type: 'appeal', ref: reference('APL'), name: v.name.trim(), code: v.code.trim(), category: v.category, description: v.description.trim(), support: v.support.trim() }));
  },
  approval() {
    const d = cur.drawings.at(-1), x = cur.decision;
    app.innerHTML = `${banner()}<h1>Presidential Approval</h1><div class="notice">The President must approve unless there is proven fraud, proven identity error, or failure to meet legal eligibility requirements. Political, personal or discriminatory reasons are not permitted. Every denial needs a written explanation.</div>
      <div class="card"><p>Status ${badge(cur.status)}</p>${d && !d.invalidated ? `<p>Selected: <b>${esc(d.winnerLabel)}</b> (${esc(d.reference)})</p>` : '<p class="muted">No selection is awaiting review.</p>'}
      ${x ? `<p>Decision: <b>${x.approved ? 'Approved' : 'Denied'}</b>, ${when(x.at)}</p>${x.approved ? '' : `<p>${esc(x.ground)}: ${esc(x.explanation)}</p>`}` : ''}<p><a href="admin.html">President: record a decision</a></p></div>`;
  },
  emergency() {
    app.innerHTML = `${banner()}<h1>Emergency Postponements</h1><div class="card"><p>Only the President may declare one, and only for:</p><ul>${['War involving Avena', 'Foreign military invasion', 'Civil war', 'Nationwide natural disaster causing widespread government disruption', 'Nationwide pandemic preventing government operations', 'Nationwide failure of government communication or digital infrastructure', 'Another event making a secure national lottery objectively impossible'].map((t) => `<li>${t}</li>`).join('')}</ul>
      <p>Political disagreement, elections, government changes, public opinion, protests and administrative inconvenience do not qualify. The drawing must be held within 90 days after the emergency ends.</p></div>
      ${(site?.emergencies || []).slice().reverse().map((e) => `<div class="card"><h2>${esc(e.id)}: ${esc(e.type)}</h2>${badge(e.actualEndDate ? 'Ended' : 'Emergency in effect')}<p>${esc(e.explanation)}</p><p><b>Why the lottery cannot safely occur:</b> ${esc(e.why)}</p><p><b>Expected postponement:</b> ${esc(e.expected)}</p><p class="muted">Declared ${when(e.declaredAt)} · Expected end ${when(e.expectedEndDate)} · Actual end ${e.actualEndDate ? when(e.actualEndDate) : 'not yet'}</p></div>`).join('') || '<p class="muted">No declarations have been made.</p>'}
      <p><a href="admin.html">President: declare or end an emergency</a></p>`;
  },
  results() {
    const all = cycles.flatMap((c) => c.drawings.map((d) => ({ c, d }))).reverse();
    app.innerHTML = `<h1>Official Results</h1>${all.map(({ c, d }, i) => `<div class="card"><h2>${esc(d.reference)}</h2>${d.invalidated ? `${badge('Redraw: invalidated')}<p>${esc(d.invalidated.ground)}. ${esc(d.invalidated.explanation)}</p>` : badge(c.completedAt ? 'Renunciation Completed' : c.decision ? (c.decision.approved ? 'Renunciation Approved' : 'Renunciation Denied') : 'Awaiting Presidential Approval')}
      <p class="big">${esc(d.winnerLabel)} <span class="muted">${esc(d.winner)}, ${pct(d.winnerProbability)}</span></p>
      ${table(['Record', 'Value'], [['Date and time', when(d.drawnAt)], ['Witnesses', d.witnesses.map((w) => esc(w.name)).join(', ')], ['Software version', `<code>${esc(d.softwareHash)}</code><br><code>commit ${esc(d.commit)}</code>`], ['Registration list', `<code>${esc(d.listHash)}</code>`], ['Weighting configuration', `${esc(d.formulaVersion)} <code>${esc(d.configHash)}</code>`], ['Recording reference', esc(d.recordingReference)], ['Recording verified', d.recording ? `Yes, ${when(d.recording.verifiedAt)} <code>SHA-256 ${esc(d.recording.sha256)}</code>` : 'No. No recording has been uploaded and verified.']])}
      <button class="report" data-i="${i}">Download drawing report</button></div>`).join('') || '<p class="muted">No official drawing has been held.</p>'}`;
    app.querySelectorAll('.report').forEach((b) => { b.onclick = () => { const { d } = all[b.dataset.i]; download(`${d.reference}-report.json`, JSON.stringify(d, null, 2)); }; });
  },
  archives() {
    app.innerHTML = `<h1>National Archives</h1>${cycles.slice().reverse().map((c) => `<div class="card"><h2>Cycle ${c.number}</h2>${badge(c.status)}<p>${c.eligibleCount} eligible · ${c.drawings.length} drawing(s) · ${c.appeals.length} appeal(s)</p><button data-n="${c.number}">Download public record</button></div>`).join('') || '<p class="muted">The archive is empty.</p>'}
      <div class="card"><p>Audit head: <code>${esc(site?.auditHead || 'none')}</code></p><button id="all">Download everything public</button><p class="muted">Keep a copy. A saved audit head lets anyone notice later rewriting. Private records and recordings are available to officials through <a href="admin.html">Administration</a>.</p></div>`;
    app.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => download(`avena-cycle-${b.dataset.n}.json`, JSON.stringify(cycles.find((c) => c.number === +b.dataset.n), null, 2)); });
    $('#all').onclick = () => download('avena-public-archive.json', JSON.stringify(site || {}, null, 2));
  },
  async policy() {
    let text = ''; try { const r = await fetch('data/public/policy.md', { cache: 'no-store' }); if (r.ok) text = (await r.text()).trim(); } catch {}
    app.innerHTML = `<article class="card document"></article><button id="print" ${text ? '' : 'disabled'}>Print or save as PDF</button>`;
    // The text is shown exactly as adopted; only headings are styled.
    (text || 'The official policy text has not been uploaded yet.').split('\n').forEach((line, i) => {
      const el = document.createElement(i === 1 ? 'h1' : /^Section \d+ /.test(line) ? 'h2' : 'p');
      el.textContent = line; if (i < 3) el.style.textAlign = 'center';
      $('article').append(el);
    });
    $('#print').onclick = () => print();
  },
};
await pages[document.body.dataset.page]?.();
