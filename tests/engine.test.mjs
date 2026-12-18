import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, decide, usable, parseScript, validatePlan, validateMission, adaptPlan } from '../js/engine.js';
import { MISSIONS, missionById } from '../js/missions.js';

let n = 0;
const rule = (checks, action, join) => ({ id: 'r' + ++n, checks: Array.isArray(checks) ? checks : [checks], join: join || null, action });
const plan = (...rules) => ({ id: 'p', revision: 1, name: 'test', rules, fallback: 'strike' });
const glow = { kind: 'cue', value: 'glow' };
const quiet = { kind: 'cue', value: 'quiet' };
const closed = { kind: 'shell', value: 'closed' };
const hp = (op, value) => ({ kind: 'myHP', op, value });
const charge = (op, value) => ({ kind: 'charge', op, value });
const actions = (run) => run.turns.map((t) => t.decision.action);
const M = (id) => missionById(id);

test('every mission passes validation and its reference plan is legal there', () => {
  for (const m of MISSIONS) {
    assert.deepEqual(validateMission(m), [], m.id);
    const v = validatePlan(m.reference, m);
    assert.ok(v.ok, m.id + ': ' + v.errors.join('; '));
  }
});

test('the six reference plans win on turns 5, 5, 6, 7, 3, 5 with 6, 6, 1, 1, 6, 4 HP left', () => {
  const turns = [];
  const hpLeft = [];
  for (const m of MISSIONS) {
    const run = simulate(m, m.reference);
    assert.equal(run.outcome, 'win', m.id);
    turns.push(run.finalTurn);
    hpLeft.push(run.turns[run.turns.length - 1].after.pipHP);
  }
  assert.deepEqual(turns, [5, 5, 6, 7, 3, 5]);
  assert.deepEqual(hpLeft, [6, 6, 1, 1, 6, 4]);
});

test('Pebble Bridge second run matches the paper battle turn by turn', () => {
  const run = simulate(M('pebble-bridge'), plan(rule(glow, 'guard')));
  assert.deepEqual(actions(run), ['strike', 'guard', 'strike', 'guard', 'strike']);
  assert.deepEqual(run.turns.map((t) => [t.after.pipHP, t.after.foeHP]), [[8, 8], [8, 8], [6, 4], [6, 4], [6, 0]]);
});

test('Always Strike: five defeats and a Shell Cove timeout; Pebble Bridge ends on turn 2 with the ram at 4', () => {
  const outcomes = MISSIONS.map((m) => simulate(m, plan()).outcome);
  assert.deepEqual(outcomes, ['lose', 'lose', 'lose', 'lose', 'timeout', 'lose']);
  const pebble = simulate(M('pebble-bridge'), plan());
  assert.equal(pebble.finalTurn, 2);
  assert.equal(pebble.turns[1].after.foeHP, 4);
  assert.equal(pebble.turns[1].after.pipHP, 0);
});

test('Guard every turn: Pebble Bridge times out after turn 5 with both at full HP', () => {
  const run = simulate(M('pebble-bridge'), plan(rule(glow, 'guard'), rule(quiet, 'guard')));
  assert.equal(run.outcome, 'timeout');
  assert.equal(run.finalTurn, 5);
  const last = run.turns[4].after;
  assert.equal(last.pipHP, 10);
  assert.equal(last.foeHP, 12);
});

test('Priority swap on Twin Falls: first different action on turn 3, Mend first loses on turn 4', () => {
  const m = M('twin-falls');
  const guardFirst = simulate(m, plan(rule(glow, 'guard'), rule(hp('le', 4), 'mend')));
  const mendFirst = simulate(m, plan(rule(hp('le', 4), 'mend'), rule(glow, 'guard')));
  assert.equal(guardFirst.outcome, 'win');
  assert.equal(mendFirst.outcome, 'lose');
  assert.equal(mendFirst.finalTurn, 4);
  const a = actions(guardFirst);
  const b = actions(mendFirst);
  let first = -1;
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) { first = i; break; }
  assert.equal(first + 1, 3);
  // The field guide's table, row by row.
  assert.deepEqual(a, ['strike', 'strike', 'guard', 'mend', 'strike', 'strike', 'strike']);
  assert.deepEqual(guardFirst.turns.map((t) => t.after.pipHP), [7, 4, 4, 7, 4, 1, 1]);
  assert.deepEqual(b, ['strike', 'strike', 'mend', 'strike']);
  assert.deepEqual(mendFirst.turns.map((t) => t.after.pipHP), [7, 4, 2, 0]);
});

test('Twin Falls turn 6 trace: A fails on the cue, B passes but has no berry, fallback strikes 8 to 4', () => {
  const run = simulate(M('twin-falls'), plan(rule(glow, 'guard'), rule(hp('le', 4), 'mend')));
  const t6 = run.turns[5];
  assert.equal(t6.before.pipHP, 4);
  assert.equal(t6.before.berries, 0);
  assert.equal(t6.before.cue, 'quiet');
  const [a, b, fb] = t6.decision.rows;
  assert.equal(a.status, 'no');
  assert.equal(b.status, 'skipped');
  assert.equal(b.reason, 'no-berries');
  assert.equal(b.checks[0].left, 4);
  assert.equal(b.checks[0].result, true);
  assert.equal(fb.status, 'used');
  assert.equal(t6.mid.foeHP, 4);
  assert.equal(t6.after.pipHP, 1);
});

test('Berry Wood boundary: "below 4" and "at most 4" both win but heal on different turns', () => {
  const m = M('berry-wood');
  const atMost = simulate(m, plan(rule(hp('le', 4), 'mend')));
  const below = simulate(m, plan(rule(hp('lt', 4), 'mend')));
  assert.equal(atMost.outcome, 'win');
  assert.equal(below.outcome, 'win');
  assert.equal(actions(atMost).indexOf('mend') + 1, 3);
  assert.equal(actions(below).indexOf('mend') + 1, 4);
});

test('availability: full-health Mend and empty Mend spend nothing; Focus at 2 and Blast at 1 skip on', () => {
  const base = { turn: 1, pipHP: 10, foeHP: 12, berries: 1, charge: 0, cue: 'quiet', shell: 'open', incomingDamage: 2 };
  assert.deepEqual(usable('mend', base), { ok: false, reason: 'full-hp' });
  assert.deepEqual(usable('mend', Object.assign({}, base, { pipHP: 4, berries: 0 })), { ok: false, reason: 'no-berries' });
  assert.deepEqual(usable('focus', Object.assign({}, base, { charge: 2 })), { ok: false, reason: 'charge-full' });
  assert.deepEqual(usable('blast', Object.assign({}, base, { charge: 1 })), { ok: false, reason: 'charge-low' });

  const d = decide(Object.assign({}, base, { charge: 1 }), plan(rule(quiet, 'blast'), rule(quiet, 'mend'), rule(quiet, 'focus')));
  assert.deepEqual(d.rows.map((r) => r.status), ['skipped', 'skipped', 'used', 'not-checked']);
  assert.equal(d.action, 'focus');

  // A full-health Mend run never spends the berry.
  const run = simulate(M('berry-wood'), plan(rule(hp('ge', 10), 'mend')));
  assert.equal(run.turns[0].decision.rows[0].reason, 'full-hp');
  assert.equal(run.turns[0].after.berries, 1);
});

test('strike into a closed shell is legal and bounces; the trace tells it apart from "could not use"', () => {
  const run = simulate(M('shell-cove'), plan());
  const ev = run.turns[0].events[0];
  assert.equal(ev.op, 'strike');
  assert.equal(ev.change, 0);
  assert.equal(ev.blockedBy, 'shell');
  assert.equal(run.turns[0].decision.rows[0].status, 'used');
});

test('terminal order: a final-turn knockout wins before retaliation or timeout, and HP never goes negative', () => {
  const m = Object.assign({}, M('pebble-bridge'), { enemyMaxHP: 4, moves: parseScript('G20') });
  const run = simulate(m, plan());
  assert.equal(run.outcome, 'win');
  assert.equal(run.turns[0].events.length, 1, 'no hit back');
  assert.equal(run.turns[0].after.pipHP, 10);

  const lose = simulate(Object.assign({}, m, { enemyMaxHP: 30 }), plan());
  assert.equal(lose.outcome, 'lose');
  assert.equal(lose.turns[0].after.pipHP, 0);
  assert.equal(lose.turns[0].events[1].change, -10);
});

test('the same plan always gives deeply equal runs', () => {
  for (const m of MISSIONS) {
    const a = simulate(m, m.reference);
    const b = simulate(m, m.reference);
    assert.deepEqual(a, b);
    assert.ok(Object.isFrozen(a.turns[0].before), 'runs are immutable');
  }
});

test('surprise tests: every reference plan also wins its variant', () => {
  for (const m of MISSIONS) {
    const run = simulate(m, m.reference, { variant: m.variant });
    assert.equal(run.outcome, 'win', m.id + ' / ' + m.variant.id);
    assert.equal(run.variantId, m.variant.id);
  }
  // Pebble Bridge with the storm first: the same rule still wins with 6 HP.
  const p = M('pebble-bridge');
  const storm = simulate(p, p.reference, { variant: p.variant });
  assert.equal(storm.turns[storm.turns.length - 1].after.pipHP, 6);
  // A memorised Strike, Guard, Strike... fails on turn 1 of the storm-first order: not expressible
  // as a card, but "always strike" shows it.
  assert.equal(simulate(p, plan(), { variant: p.variant }).finalTurn, 2);
});

test('a seeded stream of bounded random missions and plans keeps every invariant', () => {
  let seed = 12345;
  const rand = (k) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % k;
  };
  const kinds = ['cue', 'shell', 'myHP', 'foeHP', 'berries', 'charge'];
  const acts = ['strike', 'guard', 'mend', 'focus', 'blast'];
  const ops = ['lt', 'le', 'eq', 'ge', 'gt'];
  const randCheck = () => {
    const kind = kinds[rand(kinds.length)];
    if (kind === 'cue') return { kind, value: rand(2) ? 'glow' : 'quiet' };
    if (kind === 'shell') return { kind, value: rand(2) ? 'open' : 'closed' };
    return { kind, op: ops[rand(5)], value: rand(kind === 'charge' ? 3 : 11) };
  };
  for (let i = 0; i < 400; i++) {
    const moves = [];
    const len = 1 + rand(12);
    for (let k = 0; k < len; k++) moves.push({ cue: rand(2) ? 'glow' : 'quiet', shell: rand(3) ? 'open' : 'closed', damage: rand(10) });
    const m = { id: 'rand', revision: 1, title: 'r', objective: 'r', enemyMaxHP: 1 + rand(30), startingBerries: rand(3), allowedActions: ['guard', 'mend', 'focus', 'blast'], allowedChecks: kinds, allowCompound: true, ruleLimit: 4, moves };
    const rules = [];
    const count = rand(5);
    for (let k = 0; k < count; k++) {
      const two = rand(2) === 1;
      rules.push(rule(two ? [randCheck(), randCheck()] : [randCheck()], acts[rand(5)], two ? (rand(2) ? 'and' : 'or') : null));
    }
    const p = plan(...rules);
    const run = simulate(m, p);
    assert.ok(run.turns.length <= moves.length, 'no more turns than moves');
    assert.ok(['win', 'lose', 'timeout'].indexOf(run.outcome) !== -1);
    let berries = m.startingBerries;
    for (const t of run.turns) {
      assert.equal(t.decision.rows.filter((r) => r.status === 'used').length, 1, 'exactly one chosen action');
      for (const s of [t.before, t.mid, t.after]) {
        assert.ok(s.charge >= 0 && s.charge <= 2, 'charge 0..2');
        assert.ok(s.pipHP >= 0 && s.pipHP <= 10, 'pip HP 0..10');
        assert.ok(s.foeHP >= 0 && s.foeHP <= m.enemyMaxHP, 'foe HP 0..max');
      }
      assert.ok(t.after.berries <= berries, 'berries never increase');
      berries = t.after.berries;
    }
    assert.deepEqual(simulate(m, p), run);
  }
});

test('validation: gaps keep Run off, locked blocks and bad ranges are errors, exact duplicates warn', () => {
  const m = M('pebble-bridge');
  const gappy = validatePlan(plan({ id: 'a', checks: [null], join: null, action: 'guard' }), m);
  assert.equal(gappy.ok, false);
  assert.deepEqual(gappy.gaps, [{ slot: 'check0', rule: 0, label: 'card 1' }]);
  assert.equal(gappy.errors.length, 0);

  const locked = validatePlan(plan(rule(hp('le', 4), 'mend')), m);
  assert.equal(locked.ok, false);
  assert.ok(locked.errors.length >= 2);

  const range = validatePlan(plan(rule(hp('le', 11), 'strike')), M('berry-wood'));
  assert.equal(range.ok, false);

  const dup = validatePlan(plan(rule(glow, 'guard'), rule(glow, 'guard')), m);
  assert.equal(dup.ok, true);
  assert.deepEqual(dup.warnings, [{ rule: 1, sameAs: 0 }]);

  const tooMany = validatePlan(plan(rule(glow, 'guard'), rule(glow, 'strike'), rule(quiet, 'guard')), m);
  assert.equal(tooMany.ok, false);
});

test('adaptPlan keeps what the island understands and drops the rest', () => {
  const twin = M('twin-falls');
  const fromBerry = plan(rule(hp('le', 4), 'mend'));
  const a = adaptPlan(fromBerry, twin);
  assert.equal(a.dropped, 0);
  assert.equal(a.plan.rules.length, 1);
  const shell = M('shell-cove');
  const b = adaptPlan(plan(rule(glow, 'guard'), rule(charge('lt', 2), 'focus'), rule(closed, 'focus')), shell);
  assert.equal(b.dropped, 1);
  assert.equal(b.plan.rules.length, 2);
});
