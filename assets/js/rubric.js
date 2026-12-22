// Detailed rating questions. Occupation importance (O) comes from the occupation list; G, R, S, T come from these answers.
// PROPOSED rules: they count only once the President approves the weighting system. Each factor's top answers add to 100.
export const QUESTIONS = {
  G: [
    ['authority', 'Highest level of decision-making authority', [['None', 0], ['Carries out decisions only', 10], ['Decides matters within a team', 20], ['Heads a department', 35], ['Makes national decisions', 50]]],
    ['offices', 'Government offices or portfolios held', [['None', 0], ['One', 10], ['Two', 18], ['Three or more', 25]]],
    ['people', 'People directly supervised', [['None', 0], ['1 to 2', 8], ['3 to 9', 16], ['10 or more', 25]]],
  ],
  R: [
    ['backup', 'Who can take over their duties today?', [['Several people', 0], ['One trained person', 25], ['Someone, after training', 45], ['Nobody', 60]]],
    ['time', 'Time needed to train a replacement', [['Under 1 week', 0], ['1 to 4 weeks', 10], ['1 to 6 months', 25], ['Over 6 months', 40]]],
  ],
  S: [
    ['disruption', 'If they left tomorrow, what would be disrupted?', [['Nothing noticeable', 0], ['One minor service', 20], ['An important service', 45], ['Government as a whole', 70]]],
    ['frequency', 'How often are their duties needed?', [['Rarely', 0], ['Monthly', 10], ['Weekly', 20], ['Daily', 30]]],
  ],
  T: [
    ['training', 'Specialized training for their duties', [['None', 0], ['Basic', 20], ['Substantial', 45], ['Advanced', 70]]],
    ['rare', 'How many other citizens have the same skill?', [['Many', 0], ['A few', 15], ['None', 30]]],
  ],
};
export function scoresFrom(O, answers) {
  const out = { O };
  for (const [factor, list] of Object.entries(QUESTIONS)) {
    out[factor] = list.reduce((sum, [id, label, options]) => {
      const i = answers?.[id];
      if (!Number.isInteger(i) || !options[i]) throw new Error(`Answer the question: ${label}`);
      return sum + options[i][1];
    }, 0);
  }
  return out;
}
export const questionHtml = (prefix = '') => Object.entries(QUESTIONS).map(([f, list]) =>
  `<fieldset><legend>${{ G: 'Government responsibilities (25%)', R: 'Replacement difficulty (20%)', S: 'National stability (15%)', T: 'Skills and training (5%)' }[f]}</legend>${list.map(([id, label, options]) =>
    `<label for="${prefix}${id}">${label}</label><select id="${prefix}${id}" name="q_${id}" data-type="answer" required><option value="">Choose</option>${options.map(([text, pts], i) => `<option value="${i}">${text} (${pts} points)</option>`).join('')}</select>`).join('')}</fieldset>`).join('');
