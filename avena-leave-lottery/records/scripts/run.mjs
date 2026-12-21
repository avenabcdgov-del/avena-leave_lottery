// Command-line wrapper used by the workflows.  node scripts/run.mjs <public-repo-folder>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { newDb, intake, act, publicView, append, verifyTrail, stateHash } from './engine.mjs';

const pub = process.argv[2] || 'public';
const read = (f, d) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : d);
const now = new Date().toISOString();
const dbFile = 'records/db.json', auditFile = 'records/audit.jsonl';

const trail = read(auditFile, '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
let db = fs.existsSync(dbFile) ? JSON.parse(read(dbFile)) : null;
if (!db) {
  if (trail.length) throw new Error('INTEGRITY FAILURE: db.json is missing');
  db = newDb(now);
  const president = process.env.PRESIDENT_LOGIN;
  if (!president) throw new Error('Set the PRESIDENT_LOGIN repository variable first');
  db.config.officials[president] = 'president';
  db.config.occupations = JSON.parse(read('examples/occupations.json'));
}
verifyTrail(trail, db);

// Anchor: the last published audit hash must still be in our history.
const published = JSON.parse(read(path.join(pub, 'data/public/site.json'), '{}'));
if (published.auditHead && !trail.some((e) => e.hash === published.auditHead))
  throw new Error('INTEGRITY FAILURE: private history does not contain the last published audit hash');

const softwareHash = crypto.createHash('sha256')
  .update(['scripts/engine.mjs', 'scripts/weights.mjs', 'scripts/run.mjs', '.github/workflows/records.yml'].map((f) => read(f)).join('\0')).digest('hex');
let testsPassed = false;
try { execFileSync('node', ['--test', 'scripts/test.mjs'], { stdio: 'ignore' }); testsPassed = true; } catch {}
const policyText = read(path.join(pub, 'data/public/policy.md'), '');

const save = (entry) => { append(trail, { at: now, ...entry, stateHash: stateHash(db) }); };

// 1. Citizen submissions (GitHub issues in the public repository)
async function gh(url, opts = {}) {
  const r = await fetch(url.startsWith('http') ? url : `https://api.github.com${url}`, { ...opts,
    headers: { authorization: `Bearer ${process.env.PUBLIC_REPO_TOKEN}`, accept: 'application/vnd.github+json', ...opts.headers } });
  if (!r.ok) throw new Error(`GitHub API ${r.status} for ${url}`);
  return r;
}
function decrypt(body) {
  const m = /AVENA1\.([\w+/=]+)\.([\w+/=]+)\.([\w+/=]+)/.exec(body || '');
  if (!m) throw new Error('not a submission');
  const [key, iv, data] = m.slice(1).map((x) => Buffer.from(x, 'base64'));
  const rsa = crypto.createPrivateKey({ key: Buffer.from(process.env.INTAKE_PRIVATE_KEY, 'base64'), format: 'der', type: 'pkcs8' });
  const aes = crypto.privateDecrypt({ key: rsa, oaepHash: 'sha256' }, key);
  const dec = crypto.createDecipheriv('aes-256-gcm', aes, iv);
  dec.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([dec.update(data.subarray(0, -16)), dec.final()]).toString('utf8'));
}
const toClose = [];
if (process.env.PUBLIC_REPO && process.env.INTAKE_PRIVATE_KEY) {
  const [owner, name] = process.env.PUBLIC_REPO.split('/');
  let cursor = null, nodes = [];
  do { // oldest first; all pages
    const res = await (await gh('/graphql', { method: 'POST', body: JSON.stringify({
      query: 'query($o:String!,$n:String!,$c:String){repository(owner:$o,name:$n){issues(states:OPEN,first:100,after:$c,orderBy:{field:CREATED_AT,direction:ASC}){pageInfo{hasNextPage endCursor}nodes{number title body createdAt lastEditedAt author{login}}}}}',
      variables: { o: owner, n: name, c: cursor } }) })).json();
    if (res.errors) throw new Error(res.errors[0].message);
    const page = res.data.repository.issues;
    nodes.push(...page.nodes); cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (cursor);
  for (const i of nodes.filter((n) => n.title.startsWith('[AVENA]'))) {
    if (db.seenIssues.includes(i.number)) continue;
    const snapshot = structuredClone(db);
    let ok = true, note = '';
    try { intake(db, decrypt(i.body), i.lastEditedAt || i.createdAt, i.author?.login); }
    catch (e) { db = snapshot; ok = false; note = e.message; }
    db.seenIssues.push(i.number);
    save({ user: 'intake', action: ok ? 'submission accepted' : 'submission rejected', record: `issue ${i.number}`, previous: null, value: null, reason: note });
    toClose.push({ number: i.number, note: ok ? 'Received. Check your reference on the portal for its status.' : `Not accepted: ${note}` });
  }
}

// 2. One official action, if this run has one
const action = process.env.ACTION;
if (action && action !== 'intake') {
  const p = JSON.parse(process.env.PAYLOAD || '{}');
  let recording = null;
  if (action === 'verify-recording') { // the file must exist as a release asset in THIS repository; hash what is really there
    const rel = await (await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/releases/tags/${encodeURIComponent(p.tag)}`,
      { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } })).json();
    const asset = rel.assets?.find((a) => a.name === p.file);
    if (asset && asset.size > 0) {
      const r = await fetch(asset.url, { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/octet-stream' } });
      if (r.ok) {
        const h = crypto.createHash('sha256'); let size = 0;
        for await (const chunk of r.body) { h.update(chunk); size += chunk.length; }
        if (size === asset.size) recording = { tag: p.tag, file: p.file, size, sha256: h.digest('hex') };
      }
    }
  }
  const actor = process.env.ACTOR;
  if (process.env.TRIGGERING_ACTOR && process.env.TRIGGERING_ACTOR !== actor) throw new Error('Re-runs by another user are not allowed');
  const out = act(db, action, p, { actor, now, softwareHash, testsPassed, policyText, recording, commit: process.env.GITHUB_SHA });
  save({ user: actor, action, ...out });
}

fs.mkdirSync('records', { recursive: true });
fs.writeFileSync(dbFile, JSON.stringify(db, null, 1));
fs.writeFileSync(auditFile, trail.map((e) => JSON.stringify(e)).join('\n') + '\n');
fs.mkdirSync(path.join(pub, 'data/public'), { recursive: true });
fs.writeFileSync(path.join(pub, 'data/public/site.json'), JSON.stringify(publicView(db, now, trail.at(-1)?.hash || null, trail), null, 1));
fs.writeFileSync('to-close.json', JSON.stringify(toClose));
