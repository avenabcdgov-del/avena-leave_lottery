// Avena National Importance Index (DRAFT until approved). Identical copy: scripts/anii.mjs in the private repository.
export const FACTORS = [['exec', 'National executive authority', 25], ['mil', 'Military rank and command', 20], ['sec', 'National security', 15],
  ['lead', 'Departmental leadership', 15], ['adm', 'Administrative authority', 10], ['svc', 'Public service and contribution', 10], ['add', 'Additional national responsibilities', 5]];
export const MILITARY_RANKS = ['Rookie', 'Soldier', 'Base Soldier', "Avena's Guard", 'Battalion Commander', 'Battalion Captain', 'Army Commander', 'Army Captain', 'Military General', 'President'];

const P = (o) => Object.fromEntries(FACTORS.map(([k]) => [k, o[k] || 0]));
const TIER = { head: { lead: 15, adm: 8, svc: 8 }, deputy: { lead: 11, adm: 7, svc: 7 }, director: { lead: 11, adm: 6, svc: 7 }, ddirector: { lead: 8, adm: 5, svc: 6 },
  manager: { lead: 6, adm: 4, svc: 6 }, coordinator: { lead: 4, adm: 4, svc: 5 }, senior: { lead: 4, adm: 3, svc: 6 }, officer: { adm: 2, svc: 5 },
  admin: { adm: 5, svc: 4 }, secretary: { adm: 6, svc: 5 }, assistant: { adm: 2, svc: 3 }, trainee: { svc: 2 } };
// The same title gets the same tier in every body, so equivalent heads score equally.
function tier(t) {
  if (/^Deputy (Head|Chief Officer|Chairperson)|^Deputy Head/.test(t)) return 'deputy';
  if (/^Head of|^Director of TGAU$/.test(t)) return 'head';
  if (/^Deputy Director of TGAU$/.test(t)) return 'deputy';
  if (/^Deputy .*Director/.test(t)) return 'ddirector';
  if (/Director|Chief Officer|Chairperson/.test(t)) return 'director';
  if (/Trainee/.test(t)) return 'trainee';
  if (/Assistant/.test(t)) return 'assistant';
  if (/Project Manager|Records Manager/.test(t)) return 'manager';
  if (/Coordinator/.test(t)) return 'coordinator';
  if (/Secretary/.test(t)) return 'secretary';
  if (/Administrative|Records Officer/.test(t)) return 'admin';
  if (/^Senior/.test(t)) return 'senior';
  return 'officer';
}
const BODIES = {
  ASA: 'Head of ASA,Deputy Head of ASA,Director of Intelligence,Deputy Director of Intelligence,Senior Intelligence Officer,Intelligence Officer,Intelligence Analyst,Investigations Director,Investigations Officer,Security Operations Director,Security Operations Officer,Cybersecurity Officer,Security Records Officer,ASA Administrative Officer',
  ANDED: 'Head of ANDED,Deputy Head of ANDED,Director of Operations,Deputy Director of Operations,Senior Development Officer,Development Officer,Research Director,Research Officer,Project Manager,Project Coordinator,ANDED Secretary,ANDED Administrative Officer',
  TGAU: 'Director of TGAU,Deputy Director of TGAU,TGAU Council Chairperson,TGAU Council Member,Internal Aid Director,Internal Aid Officer,Finance Director,Deputy Finance Director,Finance Officer,Financial Records Officer,Elections Director,Deputy Elections Director,Elections Officer,Electoral Records Officer,TGAU Secretary,TGAU Administrative Officer',
  AMLK: 'Head of AMLK,Deputy Head of AMLK,Director of Operations,Senior Officer,Officer,Research Officer,Records Officer,AMLK Administrative Officer',
  AISS: 'Head of AISS,Deputy Head of AISS,Director of Operations,Senior Specialist,Specialist,Research Officer,Records Officer,AISS Administrative Officer',
  APPS: 'Head of APPS,Deputy Head of APPS,Director of Operations,Senior Officer,Officer,Project Coordinator,Records Officer,APPS Administrative Officer',
  BCD: 'Head of BCD,Deputy Head of BCD,Director of Operations,Senior Officer,Officer,Research Officer,Records Officer,BCD Administrative Officer',
  ASASO: 'Head of ASASO,Deputy Head of ASASO,Observatory Director,Deputy Observatory Director,Senior Observatory Officer,Observatory Officer,Research Director,Research Officer,Black Star Project Director,Black Star Project Officer,Records Officer,ASASO Administrative Officer',
  AFC: 'Head of AFC,Deputy Head of AFC,Director of Operations,Senior Officer,Officer,Research Officer,Records Officer,AFC Administrative Officer',
  UFAM: 'Head of UFAM,Deputy Head of UFAM,Director of Operations,Senior Officer,Officer,Research Officer,Records Officer,UFAM Administrative Officer',
  General: 'Department Director,Deputy Department Director,Department Secretary,Chief Officer,Senior Officer,Officer,Junior Officer,Specialist,Researcher,Project Manager,Project Coordinator,Records Manager,Records Officer,Administrative Officer,Assistant,Trainee',
};

export function defaultPositions() {
  const out = {};
  const put = (org, title, points, single = false) => { out[`${org}|${title}`] = { points: P(points), single }; };
  for (const [title, exec, adm, svc] of [['President', 25, 8, 10], ['Vice President', 20, 7, 9], ['Acting President', 25, 8, 10], ['Presidential Chief of Staff', 16, 8, 8], ['Presidential Secretary', 10, 7, 6],
    ['Presidential Adviser', 8, 3, 6], ['Presidential Legal Adviser', 10, 4, 7], ['Presidential Spokesperson', 7, 3, 6], ['Presidential Communications Officer', 5, 3, 5], ['Presidential Administrative Officer', 4, 5, 4]])
    put('Executive', title, { exec, adm, svc }, /President$|Chief of Staff/.test(title));
  for (const [title, exec, lead, adm, svc] of [['Council Chairperson', 14, 12, 6, 9], ['Deputy Chairperson', 11, 9, 5, 8], ['National Councillor', 9, 0, 3, 8], ['Committee Chairperson', 9, 8, 4, 7], ['Committee Member', 6, 0, 2, 6],
    ['Council Secretary', 4, 4, 8, 6], ['Deputy Council Secretary', 3, 3, 7, 5], ['Council Clerk', 2, 0, 6, 4], ['Council Administrative Officer', 1, 0, 5, 4]])
    put('National Council', title, { exec, lead, adm, svc }, /Chairperson$|^(Deputy )?Council Secretary/.test(title) && !/Committee/.test(title));
  MILITARY_RANKS.forEach((rank, i) => put('Military rank', rank, { mil: [2, 4, 5, 7, 10, 12, 15, 16, 18, 20][i], svc: 5 }, rank === 'President'));
  for (const [title, mil, sec, lead] of [['Chief of Staff', 14, 6, 8], ['Deputy Chief of Staff', 11, 5, 6], ['Military Training Officer', 7, 0, 0], ['Military Logistics Officer', 7, 0, 0], ['Military Communications Officer', 7, 2, 0],
    ['Military Intelligence Officer', 9, 8, 0], ['Military Records Officer', 4, 0, 0], ['Military Recruitment Officer', 5, 0, 0]])
    put('Military appointment', title, { mil, sec, lead, adm: /Records/.test(title) ? 4 : 2, svc: 5 }, /Chief of Staff/.test(title));
  for (const [org, list] of Object.entries(BODIES)) for (const title of list.split(',')) {
    const t = tier(title); const points = { ...TIER[t] };
    if (org === 'ASA') points.sec = { head: 15, deputy: 13, director: 12, ddirector: 10, senior: 8, officer: 6 }[t] ?? 3;
    put(org, title, points, ['head', 'deputy'].includes(t) && org !== 'General');
  }
  for (const [title, sec] of [['Head of GAFP', 12], ['Deputy Head of GAFP', 10], ['Chief Commissioner', 11], ['Deputy Commissioner', 9], ['Superintendent', 7], ['Inspector', 6], ['Sergeant', 5], ['Senior Officer', 4], ['Officer', 3], ['Recruit / Trainee', 1], ['Investigations Officer', 4], ['Records Officer', 1], ['GAFP Administrative Officer', 1]]) {
    const t = /^Deputy Head/.test(title) ? 'deputy' : /Head|Chief Comm/.test(title) ? 'head' : /Deputy Comm/.test(title) ? 'ddirector' : /Superintendent/.test(title) ? 'manager' : /Inspector|Sergeant/.test(title) ? 'coordinator' : tier(title);
    put('GAFP', title, { ...TIER[t], sec }, /Head|Commissioner/.test(title));
  }
  return out;
}

/**
 * held: [{position: 'Org|Title', acting: bool}]. Each factor counts only the HIGHEST position, so overlapping duties never count twice.
 * Serving in more than one body adds 2 points each (maximum 5). score100 is the score x 100, a whole number.
 */
export function scoreOf(held, register, actingPercent = 100) {
  const items = (held || []).map((h) => ({ ...h, def: register[h.position] || (() => { throw new Error(`Unknown position: ${h.position}`); })() }));
  const factors = FACTORS.map(([key, label, max]) => {
    let value = 0, from = null;
    for (const h of items) { const v = h.def.points[key] * (h.acting ? actingPercent : 100); if (v > value) { value = v; from = h.position + (h.acting ? ' (acting)' : ''); } }
    if (key === 'add') {
      const bodies = new Set(items.map((h) => h.position.split('|')[0].replace(/^Military.*/, 'Military')));
      const extra = Math.max(0, bodies.size - 1) * 200;
      if (extra > value) { value = extra; from = `Serves in ${bodies.size} separate bodies`; }
    }
    return { key, label, max, value100: Math.min(value, max * 100), from };
  });
  return { score100: factors.reduce((a, f) => a + f.value100, 0), factors };
}
export const positionNames = (held) => (held || []).map((h) => `${h.position.replace('|', ': ')}${h.acting ? ' (acting)' : ''}`).join('; ') || 'No government or military position';
