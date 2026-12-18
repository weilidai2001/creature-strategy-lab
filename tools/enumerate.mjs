// Check every puzzle before shipping it: enumerate the short legal plans for each island
// (no cards, one card, two cards; single checks only) and report how many win, the simplest
// winners, and whether a plan that ignores the island's lesson can win.
//
//   node tools/enumerate.mjs            all islands
//   node tools/enumerate.mjs twin-falls one island, listing every winning plan

import { simulate, numericRange } from '../js/engine.js';
import { MISSIONS } from '../js/missions.js';
import { ruleText } from '../js/explain.js';

const only = process.argv[2];

function checksFor(m) {
  const out = [];
  for (const kind of m.allowedChecks) {
    if (kind === 'cue') out.push({ kind, value: 'glow' }, { kind, value: 'quiet' });
    else if (kind === 'shell') out.push({ kind, value: 'open' }, { kind, value: 'closed' });
    else {
      const r = numericRange(kind, m);
      for (const op of ['lt', 'le', 'eq', 'ge', 'gt']) for (let v = r.min; v <= r.max; v++) out.push({ kind, op, value: v });
    }
  }
  return out;
}

function cardsFor(m) {
  const cards = [];
  for (const c of checksFor(m)) for (const action of ['strike'].concat(m.allowedActions)) cards.push({ id: 'x', checks: [c], join: null, action });
  return cards;
}

const names = { pip: 'Pip', foe: 'foe' };
const show = (p) => (p.rules.length ? p.rules.map((r) => ruleText(r, names)).join('; ') : '(no cards: always Strike)');

for (const m of MISSIONS) {
  if (only && m.id !== only) continue;
  const cards = cardsFor(m);
  const plans = [{ rules: [] }];
  for (const a of cards) plans.push({ rules: [Object.assign({}, a, { id: 'a' })] });
  if (m.ruleLimit >= 2) for (const a of cards) for (const b of cards) plans.push({ rules: [Object.assign({}, a, { id: 'a' }), Object.assign({}, b, { id: 'b' })] });
  const tally = { win: 0, lose: 0, timeout: 0 };
  const winners = [];
  for (const p of plans) {
    p.fallback = 'strike';
    const run = simulate(m, p);
    tally[run.outcome]++;
    if (run.outcome === 'win') winners.push(p);
  }
  const oneCard = winners.filter((p) => p.rules.length <= 1);
  const pct = ((100 * tally.win) / plans.length).toFixed(1);
  console.log(`\n${m.number}. ${m.title} (${m.lesson}): ${plans.length} plans, ${tally.win} win (${pct}%), ${tally.lose} lose, ${tally.timeout} time out`);
  console.log(`   one card or fewer that win: ${oneCard.length}`);
  for (const p of oneCard.slice(0, 8)) console.log('     ' + show(p));
  if (only) for (const p of winners) console.log('   ' + show(p));
  const ref = simulate(m, m.reference);
  const variant = simulate(m, m.reference, { variant: m.variant });
  console.log(`   reference: ${ref.outcome} on turn ${ref.finalTurn}; surprise test (${m.variant.label}): ${variant.outcome}`);
}
