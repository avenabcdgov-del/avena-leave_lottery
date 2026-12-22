import { percentages } from './weights.js';
const COLORS = ['#c8202f', '#138a4b', '#1747a6', '#0a0a0c'];

/** entries: [{label, weight}]. The wheel only DISPLAYS a result chosen elsewhere. */
export function makeWheel(canvas, entries) {
  const ctx = canvas.getContext('2d'); const size = 1040; canvas.width = canvas.height = size;
  const share = percentages(entries.map((e) => e.weight)).map((p) => p / 100);
  let angle = 0, spinning = false, paused = false;
  function draw() {
    const c = size / 2, r = c - 30; ctx.clearRect(0, 0, size, size);
    let a = angle - Math.PI / 2;
    entries.forEach((e, i) => {
      const w = share[i] * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, r, a, a + w); ctx.closePath();
      ctx.fillStyle = COLORS[(i === entries.length - 1 && i % 4 === 0 && i ? 1 : i) % 4]; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = entries.length > 200 ? 0.5 : 2; ctx.stroke();
      if (w > 0.035) {
        ctx.save(); ctx.translate(c, c); ctx.rotate(a + w / 2); ctx.fillStyle = '#fff'; ctx.font = `600 ${w > 0.09 ? 28 : 19}px system-ui`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(e.label.length > 22 ? e.label.slice(0, 21) + '…' : e.label, r - 18, 0); ctx.restore();
      }
      a += w;
    });
    ctx.beginPath(); ctx.arc(c, c, 46, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(c - 28, 2); ctx.lineTo(c + 28, 2); ctx.lineTo(c, 74); ctx.closePath(); ctx.fillStyle = '#f0a500'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.stroke();
  }
  function spinTo(index) {
    if (spinning) return Promise.resolve(false);
    spinning = true;
    const before = share.slice(0, index).reduce((a, b) => a + b, 0);
    const target = -(before + share[index] / 2) * Math.PI * 2;
    const from = angle % (Math.PI * 2);
    const delta = ((target - from) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) + Math.PI * 12;
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 6000;
    return new Promise((done) => {
      let last, elapsed = 0;
      const step = (t) => {
        if (!paused) elapsed += t - (last ?? t);
        last = t; const x = ms ? Math.min(elapsed / ms, 1) : 1;
        angle = from + delta * (1 - (1 - x) ** 4); draw();
        if (x < 1) requestAnimationFrame(step); else { spinning = false; done(true); }
      };
      requestAnimationFrame(step);
    });
  }
  draw();
  return { spinTo, toggle: () => (paused = !paused) };
}
