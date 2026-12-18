// Creature Strategy Lab: the battle engine. Pure and deterministic: no clock, no randomness,
// no DOM. simulate(mission, plan) always returns the same run for the same inputs, so a replay
// only ever reads what was recorded and never calls back into the engine.

export const ENGINE_VERSION = 1;
export const SCHEMA_VERSION = 1;

export const PIP_MAX_HP = 10;
export const MAX_CHARGE = 2;
export const STRIKE_DAMAGE = 4;
export const BLAST_DAMAGE = 12;
export const MEND_AMOUNT = 6;
export const MAX_RULES = 4;
export const MAX_MOVES = 30;

// Strike is always available and is the fixed fallback; the others are unlocked per mission.
export const ACTIONS = ['strike', 'guard', 'mend', 'focus', 'blast'];
export const CHECK_KINDS = ['cue', 'shell', 'myHP', 'foeHP', 'berries', 'charge'];
export const NUMERIC_KINDS = ['myHP', 'foeHP', 'berries', 'charge'];
export const OPS = ['lt', 'le', 'eq', 'ge', 'gt'];
export const CUES = ['glow', 'quiet'];
export const SHELLS = ['open', 'closed'];

const has = (list, x) => list.indexOf(x) !== -1;
const isInt = (n) => typeof n === 'number' && isFinite(n) && Math.floor(n) === n;
const clone = (x) => JSON.parse(JSON.stringify(x));
const neg = (x) => (x === 0 ? 0 : -x); // never record -0

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

// "Q2 G8C Q3x6" -> moves. Q/G is the cue (quiet / glow), the number is the damage, a trailing C
// closes the shell, and xN (or ×N) repeats the move.
export function parseScript(script) {
  const moves = [];
  for (const token of String(script).trim().split(/\s+/)) {
    const m = /^([QG])(\d+)(C?)(?:[x×](\d+))?$/i.exec(token);
    if (!m) throw new Error('Bad move "' + token + '" in script "' + script + '"');
    const move = {
      cue: m[1].toUpperCase() === 'G' ? 'glow' : 'quiet',
      shell: m[3] ? 'closed' : 'open',
      damage: parseInt(m[2], 10),
    };
    const times = m[4] ? parseInt(m[4], 10) : 1;
    for (let i = 0; i < times; i++) moves.push(Object.assign({}, move));
  }
  return moves;
}

export function scriptOf(moves) {
  return moves.map((m) => (m.cue === 'glow' ? 'G' : 'Q') + m.damage + (m.shell === 'closed' ? 'C' : '')).join(' ');
}

// ---- conditions ---------------------------------------------------------------------------------

export function snapshotValue(kind, snap) {
  switch (kind) {
    case 'cue': return snap.cue;
    case 'shell': return snap.shell;
    case 'myHP': return snap.pipHP;
    case 'foeHP': return snap.foeHP;
    case 'berries': return snap.berries;
    case 'charge': return snap.charge;
    default: throw new Error('Unknown check ' + kind);
  }
}

export function compare(left, op, right) {
  switch (op) {
    case 'lt': return left < right;
    case 'le': return left <= right;
    case 'eq': return left === right;
    case 'ge': return left >= right;
    case 'gt': return left > right;
    default: throw new Error('Unknown comparison ' + op);
  }
}

// One check against one snapshot, with its operands logged for the explanation.
export function evalCheck(check, snap) {
  const left = snapshotValue(check.kind, snap);
  if (check.kind === 'cue' || check.kind === 'shell') {
    return { kind: check.kind, left, op: 'is', right: check.value, result: left === check.value };
  }
  return { kind: check.kind, left, op: check.op, right: check.value, result: compare(left, check.op, check.value) };
}

// Can Pip do this right now? "Tried and blocked" (Strike into a shell) is usable; "could not
// use" (Mend with no berries) is not, and the reason is recorded.
export function usable(action, snap) {
  switch (action) {
    case 'strike':
    case 'guard':
      return { ok: true };
    case 'mend':
      if (snap.berries < 1) return { ok: false, reason: 'no-berries' };
      if (snap.pipHP >= PIP_MAX_HP) return { ok: false, reason: 'full-hp' };
      return { ok: true };
    case 'focus':
      if (snap.charge >= MAX_CHARGE) return { ok: false, reason: 'charge-full' };
      return { ok: true };
    case 'blast':
      if (snap.charge < MAX_CHARGE) return { ok: false, reason: 'charge-low' };
      return { ok: true };
    default:
      throw new Error('Unknown action ' + action);
  }
}

// Read the cards top to bottom against a single snapshot. The first card that is true AND
// usable is chosen; cards below it are "not checked" (not "false"). Both sides of an AND / OR
// are evaluated for the explanation, since checking changes nothing.
export function decide(snap, plan) {
  const rows = [];
  let chosen = null;
  for (const rule of plan.rules) {
    if (chosen) {
      rows.push({ ruleId: rule.id, status: 'not-checked' });
      continue;
    }
    const checks = rule.checks.map((c) => evalCheck(c, snap));
    const pass = rule.join === 'or' ? checks.some((c) => c.result) : checks.every((c) => c.result);
    if (!pass) {
      rows.push({ ruleId: rule.id, status: 'no', checks });
      continue;
    }
    const u = usable(rule.action, snap);
    if (u.ok) {
      chosen = { ruleId: rule.id, action: rule.action };
      rows.push({ ruleId: rule.id, status: 'used', checks });
    } else {
      rows.push({ ruleId: rule.id, status: 'skipped', reason: u.reason, checks });
    }
  }
  if (chosen) {
    rows.push({ ruleId: 'fallback', status: 'not-checked' });
  } else {
    chosen = { ruleId: 'fallback', action: plan.fallback || 'strike' };
    rows.push({ ruleId: 'fallback', status: 'used' });
  }
  return { ruleId: chosen.ruleId, action: chosen.action, rows };
}

// ---- the battle ---------------------------------------------------------------------------------

function snap(turn, s, move) {
  return {
    turn,
    pipHP: s.pipHP,
    foeHP: s.foeHP,
    berries: s.berries,
    charge: s.charge,
    cue: move.cue,
    shell: move.shell,
    incomingDamage: move.damage,
  };
}

// The mission as it is actually fought: a variant replaces the script (and may change the
// starting charge) without touching anything else.
export function effectiveMission(mission, variant) {
  const m = clone(mission);
  delete m.variant;
  delete m.reference;
  delete m.hints;
  if (variant) {
    m.variantId = variant.id;
    m.moves = variant.moves ? clone(variant.moves) : parseScript(variant.script);
    m.script = scriptOf(m.moves);
    if (isInt(variant.startingCharge)) m.startingCharge = variant.startingCharge;
  }
  return m;
}

// simulate(mission, plan) -> an immutable run. Every phase of every turn is recorded:
// 1 Reveal, 2 Decide, 3 Act (a knockout wins at once), 4 Respond (unless guarded), 5 Advance.
export function simulate(mission, plan, options) {
  const variant = options && options.variant ? options.variant : null;
  const m = effectiveMission(mission, variant);
  const p = clone(plan);
  const s = {
    pipHP: PIP_MAX_HP,
    foeHP: m.enemyMaxHP,
    berries: m.startingBerries || 0,
    charge: m.startingCharge || 0,
  };
  const turns = [];
  let outcome = null;

  for (let i = 0; i < m.moves.length && !outcome; i++) {
    const move = m.moves[i];
    const before = snap(i + 1, s, move); // 1 Reveal
    const decision = decide(before, p); // 2 Decide
    const events = [];
    let guarding = false;

    // 3 Act
    switch (decision.action) {
      case 'strike': {
        const bounced = move.shell === 'closed';
        const actual = bounced ? 0 : Math.min(STRIKE_DAMAGE, s.foeHP);
        s.foeHP -= actual;
        events.push({ source: 'pip', target: 'foe', op: 'strike', requested: STRIKE_DAMAGE, change: neg(actual), prevented: bounced ? STRIKE_DAMAGE : 0, blockedBy: bounced ? 'shell' : null });
        break;
      }
      case 'guard':
        guarding = true;
        events.push({ source: 'pip', target: 'pip', op: 'guard', requested: 0, change: 0 });
        break;
      case 'mend': {
        const heal = Math.min(MEND_AMOUNT, PIP_MAX_HP - s.pipHP);
        s.berries -= 1;
        s.pipHP += heal;
        events.push({ source: 'pip', target: 'pip', op: 'mend', requested: MEND_AMOUNT, change: heal, spent: { berries: 1 } });
        break;
      }
      case 'focus':
        s.charge = Math.min(MAX_CHARGE, s.charge + 1);
        events.push({ source: 'pip', target: 'pip', op: 'focus', requested: 1, change: 1 });
        break;
      case 'blast': {
        const actual = Math.min(BLAST_DAMAGE, s.foeHP);
        s.charge -= MAX_CHARGE;
        s.foeHP -= actual;
        events.push({ source: 'pip', target: 'foe', op: 'blast', requested: BLAST_DAMAGE, change: neg(actual), prevented: 0, spent: { charge: MAX_CHARGE } });
        break;
      }
      default:
        throw new Error('Unknown action ' + decision.action);
    }
    const mid = snap(i + 1, s, move);
    if (s.foeHP <= 0) {
      s.foeHP = 0;
      outcome = 'win';
      turns.push({ before, decision, events, mid, after: mid, ended: 'win' });
      break;
    }

    // 4 Respond
    if (guarding) {
      events.push({ source: 'foe', target: 'pip', op: 'hit', requested: move.damage, change: 0, prevented: move.damage, blockedBy: 'guard' });
    } else {
      const actual = Math.min(move.damage, s.pipHP);
      s.pipHP -= actual;
      events.push({ source: 'foe', target: 'pip', op: 'hit', requested: move.damage, change: neg(actual), prevented: 0, blockedBy: null });
    }
    const after = snap(i + 1, s, move);
    const turn = { before, decision, events, mid, after };
    if (s.pipHP <= 0) {
      outcome = 'lose';
      turn.ended = 'lose';
    } else if (i === m.moves.length - 1) {
      // 5 Advance: both survived the last move.
      outcome = 'timeout';
      turn.ended = 'timeout';
    }
    turns.push(turn);
  }

  return deepFreeze({
    schemaVersion: SCHEMA_VERSION,
    engineVersion: ENGINE_VERSION,
    missionId: m.id,
    missionRevision: m.revision,
    variantId: m.variantId || null,
    mission: m,
    plan: p,
    turns,
    outcome,
    finalTurn: turns.length,
  });
}

// ---- validation ---------------------------------------------------------------------------------

export function numericRange(kind, mission) {
  switch (kind) {
    case 'myHP': return { min: 0, max: PIP_MAX_HP };
    case 'foeHP': return { min: 0, max: mission ? mission.enemyMaxHP : 99 };
    case 'berries': return { min: 0, max: mission ? Math.max(1, mission.startingBerries || 0) : 9 };
    case 'charge': return { min: 0, max: MAX_CHARGE };
    default: return null;
  }
}

export function validateMission(m) {
  const errors = [];
  const need = (ok, msg) => { if (!ok) errors.push(msg); };
  need(m && typeof m === 'object', 'mission is not an object');
  if (errors.length) return errors;
  need(typeof m.id === 'string' && /^[a-z0-9-]+$/.test(m.id), 'id must be a lowercase slug');
  need(isInt(m.revision) && m.revision >= 1, 'revision must be a whole number from 1');
  need(typeof m.title === 'string' && m.title.length > 0, 'title is missing');
  need(typeof m.objective === 'string' && m.objective.length > 0, 'objective is missing');
  need(isInt(m.enemyMaxHP) && m.enemyMaxHP >= 1 && m.enemyMaxHP <= 99, 'enemyMaxHP must be 1 to 99');
  need(isInt(m.startingBerries) && m.startingBerries >= 0 && m.startingBerries <= 9, 'startingBerries must be 0 to 9');
  need(Array.isArray(m.allowedActions) && m.allowedActions.every((a) => has(ACTIONS, a) && a !== 'strike'), 'allowedActions must list guard, mend, focus or blast');
  need(Array.isArray(m.allowedChecks) && m.allowedChecks.length > 0 && m.allowedChecks.every((c) => has(CHECK_KINDS, c)), 'allowedChecks must list known checks');
  need(isInt(m.ruleLimit) && m.ruleLimit >= 1 && m.ruleLimit <= MAX_RULES, 'ruleLimit must be 1 to ' + MAX_RULES);
  need(Array.isArray(m.moves) && m.moves.length >= 1 && m.moves.length <= MAX_MOVES, 'moves must have 1 to ' + MAX_MOVES + ' entries');
  if (Array.isArray(m.moves)) {
    m.moves.forEach((mv, i) => {
      need(mv && has(CUES, mv.cue), 'move ' + (i + 1) + ': cue must be glow or quiet');
      need(mv && has(SHELLS, mv.shell), 'move ' + (i + 1) + ': shell must be open or closed');
      need(mv && isInt(mv.damage) && mv.damage >= 0 && mv.damage <= 20, 'move ' + (i + 1) + ': damage must be 0 to 20');
    });
  }
  if (m.allowedActions && m.allowedActions.indexOf('mend') !== -1) need(m.startingBerries >= 1, 'Mend needs at least one berry');
  return errors;
}

function validateCheck(c, mission, where, errors, gaps, slot) {
  if (c === null || c === undefined) {
    gaps.push(Object.assign({ slot }, where));
    return;
  }
  if (typeof c !== 'object' || !has(CHECK_KINDS, c.kind)) {
    errors.push(where.label + ': unknown check');
    return;
  }
  if (mission && mission.allowedChecks.indexOf(c.kind) === -1) errors.push(where.label + ': that check is not unlocked here');
  if (c.kind === 'cue') {
    if (!has(CUES, c.value)) errors.push(where.label + ': cue must be glow or quiet');
  } else if (c.kind === 'shell') {
    if (!has(SHELLS, c.value)) errors.push(where.label + ': shell must be open or closed');
  } else {
    if (!has(OPS, c.op)) errors.push(where.label + ': unknown comparison');
    const r = numericRange(c.kind, mission);
    if (!isInt(c.value) || c.value < r.min || c.value > r.max) errors.push(where.label + ': number must be ' + r.min + ' to ' + r.max);
  }
}

// Structure first, then (with a mission) only unlocked blocks and legal ranges. Blank slots are
// "gaps", not errors: a draft may have them, but Run stays off until they are filled.
export function validatePlan(plan, mission) {
  const errors = [];
  const gaps = [];
  const warnings = [];
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.rules)) return { ok: false, errors: ['plan has no rules list'], gaps, warnings };
  const limit = mission ? mission.ruleLimit : MAX_RULES;
  if (plan.rules.length > limit) errors.push('too many cards: at most ' + limit);
  if ((plan.fallback || 'strike') !== 'strike') errors.push('the fallback is always Strike');
  const ids = {};
  plan.rules.forEach((rule, i) => {
    const where = { rule: i, label: 'card ' + (i + 1) };
    if (!rule || typeof rule !== 'object') {
      errors.push(where.label + ': not a card');
      return;
    }
    if (typeof rule.id !== 'string' || !rule.id || rule.id === 'fallback') errors.push(where.label + ': bad id');
    else if (ids[rule.id]) errors.push(where.label + ': duplicate id');
    ids[rule.id] = true;
    if (!Array.isArray(rule.checks) || rule.checks.length < 1 || rule.checks.length > 2) {
      errors.push(where.label + ': needs one or two checks');
      return;
    }
    if (rule.checks.length === 2) {
      if (rule.join !== 'and' && rule.join !== 'or') errors.push(where.label + ': join must be AND or OR');
      if (mission && !mission.allowCompound) errors.push(where.label + ': AND / OR is not unlocked here');
    }
    rule.checks.forEach((c, k) => validateCheck(c, mission, where, errors, gaps, 'check' + k));
    if (rule.action === null || rule.action === undefined) gaps.push({ rule: i, slot: 'action' });
    else if (!has(ACTIONS, rule.action)) errors.push(where.label + ': unknown action');
    else if (mission && rule.action !== 'strike' && mission.allowedActions.indexOf(rule.action) === -1) errors.push(where.label + ': ' + rule.action + ' is not unlocked here');
  });
  // Exact duplicates can never run (the first copy always wins first), so warn softly.
  const seen = {};
  plan.rules.forEach((rule, i) => {
    if (!rule || !Array.isArray(rule.checks)) return;
    const key = JSON.stringify([rule.checks, rule.checks.length === 2 ? rule.join : null, rule.action]);
    if (seen[key] !== undefined) warnings.push({ rule: i, sameAs: seen[key] });
    else seen[key] = i;
  });
  return { ok: errors.length === 0 && gaps.length === 0, errors, gaps, warnings };
}

// Bring a plan from another island: keep the cards this island understands, drop the rest.
export function adaptPlan(plan, mission, makeId) {
  const out = { id: plan.id, revision: plan.revision || 1, name: plan.name, rules: [], fallback: 'strike' };
  let dropped = 0;
  for (const rule of plan.rules || []) {
    if (out.rules.length >= mission.ruleLimit) { dropped++; continue; }
    const actionOk = rule.action === null || rule.action === 'strike' || mission.allowedActions.indexOf(rule.action) !== -1;
    let checks = (rule.checks || []).slice(0, 2);
    if (checks.length === 2 && !mission.allowCompound) { dropped++; continue; }
    const checksOk = checks.every((c) => c === null || (mission.allowedChecks.indexOf(c.kind) !== -1));
    if (!actionOk || !checksOk || checks.length === 0) { dropped++; continue; }
    checks = checks.map((c) => {
      if (!c || c.kind === 'cue' || c.kind === 'shell') return c;
      const r = numericRange(c.kind, mission);
      return { kind: c.kind, op: c.op, value: Math.max(r.min, Math.min(r.max, c.value)) };
    });
    out.rules.push({ id: makeId ? makeId() : rule.id, checks, join: checks.length === 2 ? rule.join : null, action: rule.action });
  }
  return { plan: out, dropped };
}
