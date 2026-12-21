// Runs after the records are safely pushed: answers and closes processed issues.
import fs from 'node:fs';
for (const i of JSON.parse(fs.readFileSync('to-close.json', 'utf8'))) {
  const base = `https://api.github.com/repos/${process.env.PUBLIC_REPO}/issues/${i.number}`;
  const headers = { authorization: `Bearer ${process.env.PUBLIC_REPO_TOKEN}`, accept: 'application/vnd.github+json' };
  await fetch(`${base}/comments`, { method: 'POST', headers, body: JSON.stringify({ body: i.note }) });
  await fetch(base, { method: 'PATCH', headers, body: JSON.stringify({ state: 'closed' }) });
}
