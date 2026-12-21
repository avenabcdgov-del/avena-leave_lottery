// Encrypts a citizen submission in the browser and hands it to a GitHub issue.
import { esc, cryptoBytes } from './common.js';
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const reference = (p) => `${p}-${[...cryptoBytes(5)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`;

export async function seal(payload, publicKey) {
  const rsa = await crypto.subtle.importKey('spki', unb64(publicKey), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const raw = cryptoBytes(32), iv = cryptoBytes(12);
  const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, rsa, raw);
  return `AVENA1.${b64(key)}.${b64(iv)}.${b64(data)}`;
}

export function bindForm(form, cfg, build) {
  const out = form.querySelector('.result');
  const ready = cfg.key && cfg.repo && !cfg.repo.startsWith('OWNER/');
  if (!ready) { out.innerHTML = '<p class="notice bad">Online submission is not configured yet. An administrator must complete the setup guide.</p>'; form.querySelector('button').disabled = true; }
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const button = form.querySelector('button'); button.disabled = true;
    try {
      const payload = build(Object.fromEntries(new FormData(form)), form);
      const sealed = await seal(payload, cfg.key);
      const base = `https://github.com/${cfg.repo}/issues/new?title=${encodeURIComponent('[AVENA] Sealed submission')}`;
      const full = `${base}&body=${encodeURIComponent(sealed)}`;
      out.innerHTML = `<div class="notice good"><p><b>Your reference: ${esc(payload.ref)}</b> (keep it)</p>
        <p><b>Not yet submitted.</b> Press the button, sign in to GitHub, then press <b>Submit new issue</b> before the deadline.</p>
        ${full.length > 7000 ? '<p>This is long: press Copy first, then paste it into the empty issue body.</p>' : ''}
        <button type="button" class="copy">Copy sealed text</button> <a class="button" target="_blank" rel="noopener" href="${esc(full.length > 7000 ? base : full)}">Open GitHub to submit</a></div>`;
      out.querySelector('.copy').onclick = (e) => navigator.clipboard.writeText(sealed).then(() => { e.target.textContent = 'Copied'; });
    } catch (e) { out.innerHTML = `<p class="notice bad">${esc(e.message)}</p>`; }
    button.disabled = false;
  });
}
