// Plain-language text: cards as sentences, a narration line per replay step, the explanation
// of a finished run and the read-only code view. Pure functions, so tests can check them.

export const ACTION_INFO = {
  strike: { label: 'Strike', desc: '4 damage to {foe}. Bounces off a closed shell.' },
  guard: { label: 'Guard', desc: 'Blocks this turn’s hit, big or small.' },
  mend: { label: 'Mend', desc: 'Eat a berry: +6 HP, up to 10. Needs a berry, and {pip} can’t be at full HP.' },
  focus: { label: 'Focus', desc: '+1 charge, up to 2.' },
  blast: { label: 'Blast', desc: 'Spend 2 charge: 12 damage, even through a shell.' },
};

export const OP_WORDS = { lt: 'below', le: 'at most', eq: 'equal to', ge: 'at least', gt: 'above' };
export const OP_SYMBOLS = { lt: '<', le: '≤', eq: '=', ge: '≥', gt: '>' };

export const REASONS = {
  'no-berries': 'no berries left',
  'full-hp': 'already at full HP',
  'charge-full': 'charge is already 2',
  'charge-low': 'needs 2 charge',
};

export function fill(text, names) {
  return String(text)
    .replace(/\{pip\}/g, names.pip)
    .replace(/\{foe\}/g, names.foe);
}

export function actionLabel(action) {
  return ACTION_INFO[action] ? ACTION_INFO[action].label : action;
}

export function kindLabel(kind, names) {
  switch (kind) {
    case 'myHP': return 'my HP';
    case 'foeHP': return names.foe + '’s HP';
    case 'berries': return 'my berries';
    case 'charge': return 'charge';
    case 'cue': return 'horns';
    case 'shell': return 'shell';
    default: return kind;
  }
}

export function verb(kind) {
  return kind === 'berries' ? ' are ' : ' is ';
}

// "the horns glow", "my HP is at most 4 (≤ 4)"
export function checkText(check, names, withSymbol) {
  if (!check) return '…';
  if (check.kind === 'cue') return check.value === 'glow' ? 'the horns glow' : 'the horns are quiet';
  if (check.kind === 'shell') return check.value === 'closed' ? 'the shell is closed' : 'the shell is open';
  const words = kindLabel(check.kind, names) + verb(check.kind) + OP_WORDS[check.op] + ' ' + check.value;
  return withSymbol === false ? words : words + ' (' + OP_SYMBOLS[check.op] + ' ' + check.value + ')';
}

export function condText(rule, names, withSymbol) {
  const parts = rule.checks.map((c) => checkText(c, names, withSymbol));
  return parts.join(rule.join === 'or' ? ' OR ' : ' AND ');
}

export function ruleText(rule, names, withSymbol) {
  if (!rule || rule.id === 'fallback') return 'Otherwise, Strike';
  return 'IF ' + condText(rule, names, withSymbol) + ', ' + actionLabel(rule.action);
}

export function ruleById(plan, id) {
  if (id === 'fallback') return { id: 'fallback', checks: [], action: plan.fallback || 'strike' };
  for (const r of plan.rules) if (r.id === id) return r;
  return null;
}

export function cueText(snap) {
  return snap.cue === 'glow' ? 'Horns glowing' : 'Horns quiet';
}

// One logged check, e.g. "my HP is 4: 4 ≤ 4, yes".
export function checkResultText(ev, names) {
  const yes = ev.result ? 'yes' : 'no';
  if (ev.kind === 'cue') return 'Horns ' + (ev.left === 'glow' ? 'glowing' : 'quiet') + ' → ' + yes;
  if (ev.kind === 'shell') return 'Shell ' + ev.left + ' → ' + yes;
  return kindLabel(ev.kind, names) + verb(ev.kind) + ev.left + ': ' + ev.left + ' ' + OP_SYMBOLS[ev.op] + ' ' + ev.right + ' → ' + yes;
}

export function statusLabel(row) {
  switch (row.status) {
    case 'used': return 'YES / USED';
    case 'skipped': return 'YES / CAN’T USE';
    case 'no': return 'NO';
    default: return 'NOT CHECKED';
  }
}

function cardName(plan, id) {
  if (id === 'fallback') return '“Otherwise”';
  for (let i = 0; i < plan.rules.length; i++) if (plan.rules[i].id === id) return 'Card ' + (i + 1);
  return 'A card';
}

function decideLine(run, turn, names) {
  const d = turn.decision;
  const notes = [];
  for (const row of d.rows) {
    if (row.status === 'skipped') notes.push(cardName(run.plan, row.ruleId) + ' fits, but ' + REASONS[row.reason] + '.');
  }
  const chosen = d.ruleId === 'fallback' ? 'No card fits, so: Otherwise, Strike.' : cardName(run.plan, d.ruleId) + ' fits: ' + names.pip + ' will ' + actionLabel(d.action) + '.';
  return names.pip + ' reads the cards. ' + notes.join(' ') + (notes.length ? ' ' : '') + chosen;
}

function actLine(turn, names) {
  const ev = turn.events[0];
  const b = turn.before;
  const a = turn.mid;
  switch (ev.op) {
    case 'strike':
      if (ev.blockedBy === 'shell') return names.pip + ' strikes, but it bounces off the shell. ' + names.foe + ' stays at ' + a.foeHP + '.';
      return names.pip + ' strikes: ' + names.foe + ' ' + b.foeHP + ' → ' + a.foeHP + '.';
    case 'guard': return names.pip + ' crouches and guards.';
    case 'mend': return names.pip + ' eats the berry: HP ' + b.pipHP + ' → ' + a.pipHP + '.';
    case 'focus': return names.pip + ' focuses: charge ' + b.charge + ' → ' + a.charge + '.';
    case 'blast': return names.pip + ' blasts through: ' + names.foe + ' ' + b.foeHP + ' → ' + a.foeHP + '.';
    default: return '';
  }
}

function respondLine(turn, names) {
  const hit = turn.events[1];
  if (!hit) return '';
  const big = turn.before.cue === 'glow' ? 'big hit' : 'hit';
  if (hit.blockedBy === 'guard') return names.foe + '’s ' + big + ' is blocked! ' + hit.prevented + ' damage stopped.';
  return names.foe + '’s ' + big + ' lands: ' + names.pip + ' ' + turn.mid.pipHP + ' → ' + turn.after.pipHP + '.';
}

// A single concise summary per replay step (also announced to screen readers).
export function narrate(run, frame, names) {
  const total = run.mission.moves.length;
  if (frame.phase === 'start') return names.pip + ' faces ' + names.foe + '. ' + names.foe + ' has ' + total + ' moves.';
  if (frame.phase === 'end') return explainRun(run, names).headline;
  const turn = run.turns[frame.turn];
  const b = turn.before;
  switch (frame.phase) {
    case 'reveal': {
      const warn = b.cue === 'glow' ? 'The horns are glowing: ' + b.incomingDamage + ' damage is coming.' : 'The horns are quiet: ' + b.incomingDamage + ' damage is coming.';
      return 'Turn ' + b.turn + ' of ' + total + '. ' + warn + (b.shell === 'closed' ? ' The shell is closed.' : '');
    }
    case 'decide': return decideLine(run, turn, names);
    case 'act': return actLine(turn, names) + (turn.ended === 'win' ? ' ' + names.foe + ' is out of the way!' : '');
    case 'respond': return respondLine(turn, names) + (turn.ended === 'lose' ? ' ' + names.pip + ' is knocked over.' : '');
    default: return '';
  }
}

// The turn worth going back to after a loss: the biggest hit, the latest if tied.
export function decisiveTurn(run) {
  if (run.outcome !== 'lose') return null;
  let best = 0;
  let at = run.turns.length - 1;
  run.turns.forEach((t, i) => {
    const hit = t.events[1];
    const dmg = hit && !hit.blockedBy ? hit.requested : 0;
    if (dmg >= best) { best = dmg; at = i; }
  });
  return at;
}

// What kept repeating (for a timeout, or any run).
export function repeats(run, names) {
  const counts = {};
  let bounced = 0;
  for (const t of run.turns) {
    counts[t.decision.action] = (counts[t.decision.action] || 0) + 1;
    if (t.events[0].blockedBy === 'shell') bounced++;
  }
  let top = null;
  for (const k of Object.keys(counts)) if (!top || counts[k] > counts[top]) top = k;
  if (!top) return '';
  let line = names.pip + ' used ' + actionLabel(top) + ' ' + counts[top] + (counts[top] === 1 ? ' time' : ' times');
  if (top === 'strike' && bounced) line += ', and it bounced off the shell ' + (bounced === 1 ? 'once' : bounced + ' times');
  if (top === 'guard') line += '. Guarding stops hits, but it never wins on its own';
  return line + '.';
}

export function explainRun(run, names) {
  const last = run.turns[run.turns.length - 1];
  const n = run.finalTurn;
  if (run.outcome === 'win') {
    return {
      kind: 'win',
      headline: 'Rescued! ' + names.foe + ' is out of the way on turn ' + n + '.',
      detail: (run.mission.restored || '') + ' ' + names.pip + ' finished with ' + last.after.pipHP + ' HP.',
      decisive: null,
    };
  }
  if (run.outcome === 'lose') {
    const d = decisiveTurn(run);
    const t = run.turns[d];
    const rule = ruleById(run.plan, t.decision.ruleId);
    return {
      kind: 'lose',
      headline: names.pip + ' was knocked over on turn ' + n + '.',
      detail: 'Turn ' + (d + 1) + ': ' + cueText(t.before).toLowerCase() + ', ' + t.before.incomingDamage + ' damage coming. ' + names.pip + ' used “' + ruleText(rule, names) + '”.',
      decisive: d,
    };
  }
  return {
    kind: 'timeout',
    headline: 'Time’s up after turn ' + n + '. ' + names.foe + ' still has ' + last.after.foeHP + ' HP.',
    detail: repeats(run, names),
    decisive: null,
  };
}

// A tiny replay for the notebook: one glyph per turn.
export function tinyReplay(run) {
  return {
    outcome: run.outcome,
    finalTurn: run.finalTurn,
    actions: run.turns.map((t) => t.decision.action),
  };
}

// The read-only code view: the same program tree, written as code.
const CODE_KEYS = { cue: 'horns', shell: 'shell', myHP: 'my_hp', foeHP: 'foe_hp', berries: 'berries', charge: 'charge' };
const CODE_OPS = { lt: '<', le: '<=', eq: '==', ge: '>=', gt: '>' };

function checkCode(c) {
  if (!c) return '???';
  if (c.kind === 'cue' || c.kind === 'shell') return CODE_KEYS[c.kind] + ' == "' + c.value + '"';
  return CODE_KEYS[c.kind] + ' ' + CODE_OPS[c.op] + ' ' + c.value;
}

export function planToCode(plan) {
  const lines = ['every turn:', '    # read top to bottom; a card whose move can’t be used is skipped'];
  plan.rules.forEach((r, i) => {
    const cond = r.checks.map(checkCode).join(r.join === 'or' ? ' or ' : ' and ');
    lines.push('    ' + (i === 0 ? 'if ' : 'elif ') + cond + ':');
    lines.push('        ' + (r.action || '???') + '()');
  });
  if (plan.rules.length) {
    lines.push('    else:');
    lines.push('        strike()');
  } else {
    lines.push('    strike()');
  }
  return lines.join('\n');
}
