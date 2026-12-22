import { $, esc, when, pct, badge, table, json, download, cryptoBytes } from './common.js';
import { rawWeight, weightNumber, percentages, pickIndex } from './weights.js';
import { makeWheel } from './wheel.js';
import { FACTORS, scoreOf, positionNames, defaultPositions } from './anii.js';

const site = await json('data/public/site.json', null);
const cycles = site?.cycles || [];
const cur = cycles.at(-1) || { number: 1, status: 'Not Yet Started', registrants: [], drawings: [], appeals: [], totalRegistered: 0, eligibleCount: 0 };
const register = () => cur.positionsFrozen || site?.positions || defaultPositions();
const shares = (list) => list.length ? `<div class="bars">${list.slice().sort((a, b) => b.probability - a.probability).slice(0, 12).map((r) => `<div><span>${esc(r.name || r.publicId)}</span><i style="--w:${r.probability}%"></i><b>${pct(r.probability)}</b></div>`).join('')}</div>` : '';
const app = $('#app');
const card = (title, value) => `<div class="card"><div class="muted">${title}</div><div class="big">${value}</div></div>`;
const banner = () => (site ? '' : '<p class="notice">No official data has been published yet. No official dates exist.</p>')
  + (site && !site.weightingApproved ? '<p class="notice bad"><b>DEMONSTRATION MODE.</b> The weighting system has not been approved. No official drawing can be held.</p>' : '')
  + ((site?.emergencies || []).some((e) => !e.actualEndDate) ? '<p class="notice bad"><b>EMERGENCY POSTPONEMENT in effect.</b> <a href="emergency.html">Read the declaration</a>.</p>' : '');
const field = (name, label, extra = '') => `<label for="${name}">${label}</label><input id="${name}" name="${name}" ${extra} required>`;

const pages = {
  home() {
    const left = (t) => { if (!t) return 'Not yet set'; const s = Math.max(0, Math.floor((Date.parse(t) - Date.now()) / 1000)); return s ? `${Math.floor(s / 86400)}d ${Math.floor(s / 3600) % 24}h ${Math.floor(s / 60) % 60}m` : 'Passed'; };
    app.innerHTML = `${banner()}<div class="hero"><img class="flag" src="assets/images/flag.png" alt="Flag of Avena"><div><h1>National Dashboard</h1><p>Official Leave Lottery of the Republic of Avena</p></div><a class="button" href="drawing.html">Watch the drawing</a></div><div class="grid">
      ${card('Five-year cycle', esc(cur.number))}${card('Lottery status', badge(cur.status))}${card('Registered citizens', cur.totalRegistered)}${card('Eligible entries', cur.eligibleCount)}
      ${card('Registration closes in', '<span id="c1"></span>')}${card('Drawing in', '<span id="c2"></span>')}</div>
      <div class="card">${table(['Date', 'When'], [['Registration opens', when(cur.opensAt)], ['Registration closes', when(cur.closesAt)], ['Scheduled drawing', when(cur.drawAt)], ...(cur.drawDeadline ? [['Latest permitted drawing', when(cur.drawDeadline)]] : [])])}</div>
      ${cur.registrants.length ? `<div class="card"><h2>Largest shares of the wheel</h2>${shares(cur.registrants.filter((r) => r.status === 'Eligible'))}</div>` : ''}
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
    app.innerHTML = `${banner()}<h1>Registration</h1><p>${badge(cur.status)} Deadline: ${when(cur.closesAt)}</p>
      <div class="card"><p>Registration is voluntary and is recorded by government employees. To register or withdraw, contact a government registrar before the deadline.</p><p>Registering is legal consent to permanent renunciation if selected.</p></div>
      <form class="card" id="look"><h2>Check a status</h2>${field('ref', 'Registration reference')}<button>Check</button><p class="result" aria-live="polite"></p></form>`;
    $('#look').onsubmit = (e) => { e.preventDefault(); const r = site?.receipts?.[new FormData(e.target).get('ref').trim().toUpperCase()]; $('#look .result').textContent = r ? `Cycle ${r.cycle}: ${r.status}` : 'No record found.'; };
  },
  weighting() {
    const reg = register(), keys = Object.keys(reg);
    app.innerHTML = `${banner()}<h1>Avena National Importance Index</h1>${site?.weightingApproved ? '' : '<p class="notice bad"><b>DRAFT.</b> This scoring framework has not been formally approved.</p>'}
      <div class="card"><p>Your positions give an ANII score <code>I</code> from 0 to 100. A higher score means a <b>smaller</b> chance.</p><p><code>W = 1 / (1 + I/25)²</code> &nbsp; <code>Wheel share = W / total W × 100</code></p><p class="muted">Each factor counts only your highest position, so overlapping duties never count twice. Serving in more than one body adds 2 points for each extra body, up to 5.</p>
      ${table(['Factor', 'Maximum'], FACTORS.map((f) => [f[1], f[2]]))}</div>
      <form class="card" id="calc"><h2>Calculator <span class="muted">(estimate only)</span></h2><label for="pos">Positions held (choose none for an ordinary citizen)</label><select id="pos" multiple size="10">${keys.map((k) => `<option value="${esc(k)}">${esc(k.replace('|', ': '))}</option>`).join('')}</select><div class="result" aria-live="polite"></div></form>
      <div class="card"><h2>Position register</h2><details><summary>Show all ${keys.length} proposed positions</summary>${table(['Position', 'Points alone'], keys.map((k) => [esc(k.replace('|', ': ')), scoreOf([{ position: k }], reg).score100 / 100]))}</details></div>`;
    const run = () => {
      const x = scoreOf([...$('#pos').selectedOptions].map((o) => ({ position: o.value })), reg, cur.actingPercent ?? 100);
      const w = rawWeight(x.score100), others = cur.registrants.filter((r) => r.status === 'Eligible').map((r) => r.weight);
      $('#calc .result').innerHTML = `${table(['Factor', 'Points', 'Counted from'], x.factors.map((f) => [f.label, `${f.value100 / 100} / ${f.max}`, esc((f.from || '—').replace('|', ': '))]))}<p><b>ANII = ${x.score100 / 100}</b><br>Raw weight ${weightNumber(w)}${others.length ? `<br>Share if added to the current published list: <b>${pct(percentages([...others, w]).at(-1))}</b>` : ''}</p>`;
    };
    $('#pos').onchange = run; $('#calc').onsubmit = (e) => e.preventDefault(); run();
  },
  verification() {
    app.innerHTML = `${banner()}<h1>Public Verification</h1><p>Published: ${when(cur.publishedAt)} · Drawing: ${when(cur.drawAt)}</p>
      ${cur.listHash ? `<p class="muted">Frozen list fingerprint: <code>${esc(cur.listHash)}</code></p>` : ''}
      <div class="card"><label for="q">Search by name or public ID</label><input id="q" type="search"><div id="list"></div></div>
      <p><a class="button" href="appeals.html">Report an error or a missing registration</a></p>`;
    const show = () => {
      const q = $('#q').value.toLowerCase();
      $('#list').innerHTML = table(['ID', 'Name', 'Positions', 'ANII', 'Raw weight', 'Wheel weight', 'Status'],
        cur.registrants.filter((r) => `${r.publicId} ${r.name}`.toLowerCase().includes(q)).map((r) => [esc(r.publicId), esc(r.name || 'Withheld'), esc(r.occupation),
          `<details><summary>${r.importance}</summary>${r.factors.map((f) => `${f.label}: ${f.value100 / 100}/${f.max}`).join('<br>')}</details>`, r.weightDisplay.toPrecision(6), pct(r.probability), badge(r.status)]),
        cur.publishedAt ? 'No match.' : 'The final list has not been published. It is due within 30 days after registration closes.');
    };
    $('#q').oninput = show; show();
  },
  async drawing() {
    const d = cur.drawings.at(-1), live = d && !d.invalidated ? d : null;
    const list = cur.registrants.filter((r) => r.status === 'Eligible');
    const entries = live ? live.entries : list.map((r) => ({ publicId: r.publicId, label: r.name || r.publicId, weight: r.weight }));
    const stage = live ? 'Drawing complete' : cur.session ? `Drawing in session: ${cur.session.witnesses.length} witnesses confirmed` : cur.publishedAt ? 'Awaiting the drawing' : 'Final list not yet published';
    app.innerHTML = `${banner()}<div class="hero"><img class="flag" src="assets/images/flag.png" alt="Flag of Avena"><div><h1>Official Drawing</h1><p>Scheduled ${when(cur.drawAt)} · <b id="count"></b></p></div>${badge(stage)}</div>
      <div class="stage">${entries.length ? '<canvas class="wheel" id="official" role="img" aria-label="National lottery wheel"></canvas>' : '<p>The wheel appears when the final registration list is published.</p>'}
        <p class="big" id="won" aria-live="assertive"></p>${live ? '<button id="replay">Replay the result</button> <button id="pause">Pause animation</button>' : ''}</div>
      ${live ? `<div class="card"><h2>Drawing information</h2>${table(['Record', 'Value'], [['Reference', esc(live.reference)], ['Recorded', when(live.drawnAt)], ['Witnesses', live.witnesses.map((w) => esc(w.name)).join(', ')]])}<p><a href="results.html">Full official record</a></p></div>` : ''}
      <div class="card"><h2>Eligible registrants</h2>${table(['ID', 'Name', 'ANII', 'Wheel weight'], list.map((r) => [esc(r.publicId), esc(r.name || 'Withheld'), r.importance, pct(r.probability)]), 'Published within 30 days after registration closes (Section 5).')}</div>
      <p class="muted">This page checks for news every 20 seconds. It shows the recorded result, usually a few minutes after the officials draw. Officials draw from the <a href="admin.html">Government Office</a>.</p>
      <div class="card demo"><h2>TEST WHEEL: DEMONSTRATION ONLY</h2><p>Fictional citizens. Nothing here is saved or official.</p><canvas class="wheel" id="demo" role="img" aria-label="Demonstration wheel"></canvas>
        <button id="spin">Spin test wheel</button> <button id="add">Add a fictional citizen</button> <button id="reset">Reset</button><p class="big" id="demoWon" aria-live="polite"></p><div id="demoTable"></div></div>`;
    const count = () => { const s = Math.floor((Date.parse(cur.drawAt) - Date.now()) / 1000); $('#count').textContent = live ? 'Result recorded' : !cur.drawAt ? 'Date not set' : s <= 0 ? 'Drawing time reached' : `${Math.floor(s / 86400)}d ${Math.floor(s / 3600) % 24}h ${Math.floor(s / 60) % 60}m ${s % 60}s`; };
    count(); setInterval(count, 1000);
    if (entries.length) {
      const wheel = makeWheel($('#official'), entries);
      if (live) {
        const show = async () => { $('#won').textContent = ''; $('#replay').disabled = true; await wheel.spinTo(entries.findIndex((e) => e.publicId === live.winner)); $('#won').textContent = `Selected: ${live.winnerLabel} (${live.winner})`; $('#replay').disabled = false; };
        $('#replay').onclick = show; $('#pause').onclick = () => { $('#pause').textContent = wheel.toggle() ? 'Resume animation' : 'Pause animation'; };
        show();
      }
    }
    // Spectators: reload when the published wheel, session or result changes.
    const sign = (s) => { const c = s?.cycles?.at(-1); return JSON.stringify([s?.auditHead, c?.drawings.length, c?.session?.witnesses.length, c?.registrants.length]); };
    setInterval(async () => { const next = await json('data/public/site.json', null); if (next && sign(next) !== sign(site)) location.reload(); }, 20000);
    const reg = defaultPositions();
    const start = await json('data/demonstration/citizens.json', []);
    let demo, wheel;
    const build = () => {
      const items = demo.map((c) => { const x = scoreOf(c.positions, reg); return { label: c.name, score: x.score100 / 100, positions: positionNames(c.positions), weight: rawWeight(x.score100).toString() }; });
      wheel = makeWheel($('#demo'), items); const p = percentages(items.map((e) => e.weight));
      $('#demoTable').innerHTML = table(['Fictional citizen', 'Positions', 'ANII', 'Wheel weight'], items.map((e, i) => [esc(e.label), esc(e.positions), e.score, pct(p[i])]));
      $('#spin').onclick = async () => {
        const i = pickIndex(items.map((e) => e.weight), cryptoBytes);
        const buttons = ['#spin', '#add', '#reset'].map((s) => $(s)); buttons.forEach((b) => { b.disabled = true; }); $('#demoWon').textContent = '';
        await wheel.spinTo(i); buttons.forEach((b) => { b.disabled = false; });
        $('#demoWon').textContent = `DEMONSTRATION ONLY: ${items[i].label}`;
      };
    };
    $('#add').onclick = () => { const keys = Object.keys(reg); demo.push({ name: `Demo ${demo.length + 1} (fictional)`, positions: [{ position: keys[cryptoBytes(1)[0] % keys.length] }] }); build(); };
    $('#reset').onclick = () => { demo = [...start]; $('#demoWon').textContent = ''; build(); };
    $('#reset').click();
  },
  appeals() {
    app.innerHTML = `${banner()}<h1>Appeals and Error Reports</h1><div class="card"><p>Contact a government appeals officer, who records the appeal. Before the drawing: exclusion, incorrect personal information, incorrect weighting or administrative errors. After it: fraud, software malfunction or identity errors.</p></div>
      <div class="card"><h2>Appeals register</h2>${table(['Reference', 'Category', 'Submitted', 'Status', 'Resolved'], cycles.flatMap((c) => c.appeals).map((a) => [esc(a.ref), esc(a.category), when(a.submittedAt), badge(a.status), a.resolvedAt ? when(a.resolvedAt) : '—']))}<p class="muted">Names, descriptions and written explanations are private. Ask the appeals officer for your written explanation.</p></div>`;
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
