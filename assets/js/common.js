export const $ = (s, el = document) => el.querySelector(s);
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const when = (v) => (v ? new Date(v).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' }) : 'Not yet set');
export const pct = (p) => `${p.toFixed(p < 1 ? 4 : 2)}%`;
export const badge = (s) => `<span class="badge ${/Approved|Completed|Open|Eligible|Resolved/.test(s) ? 'good' : /Denied|Emergency|Redraw|Removed|Rejected/.test(s) ? 'bad' : ''}">${esc(s)}</span>`;
export const table = (heads, rows, empty = 'No records yet.') => rows.length
  ? `<div class="scroll"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  : `<p class="muted">${empty}</p>`;
export const json = async (url, fallback) => { try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.json() : fallback; } catch { return fallback; } };
export const download = (name, text, type = 'application/json') => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href);
};
export const cryptoBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
