// Weighting formula and weighted selection. Identical copy lives in the private repo as scripts/weights.mjs.
export const FORMULA_VERSION = '2.0-ANII';

/** W = 1/(1+I/25)^2, scaled by 10^18. score100 is the ANII score x 100 (0..10000). Higher score, smaller weight. */
export function rawWeight(score100) {
  if (!Number.isInteger(score100) || score100 < 0 || score100 > 10000) throw new Error('ANII score must be from 0 to 100');
  const d = 2500n + BigInt(score100);
  return (6250000n * 10n ** 18n) / (d * d);
}

export const weightNumber = (w) => Number(BigInt(w)) / 1e18;

/** Probabilities in percent, for display only. */
export function percentages(weights) {
  const total = weights.reduce((a, w) => a + BigInt(w), 0n);
  return weights.map((w) => (total ? Number((BigInt(w) * 10n ** 15n) / total) / 1e13 : 0));
}

/** Unbiased weighted pick. randomBytes(n) must return n cryptographically random bytes. */
export function pickIndex(weights, randomBytes) {
  const total = weights.reduce((a, w) => a + BigInt(w), 0n);
  if (total <= 0n) throw new Error('No eligible entries');
  const bits = total.toString(2).length;
  const size = Math.ceil(bits / 8);
  let r;
  do {
    r = 0n;
    for (const b of randomBytes(size)) r = (r << 8n) | BigInt(b);
    r >>= BigInt(size * 8 - bits);
  } while (r >= total); // rejection sampling: no modulo bias
  for (let i = 0; i < weights.length; i++) {
    r -= BigInt(weights[i]);
    if (r < 0n) return i;
  }
  throw new Error('Selection failed');
}
