// Replay reads a recorded run by index. It never calls the battle engine, so scrubbing,
// stepping and jumping can't change the outcome, spend a berry or grant a reward.

export function buildFrames(run) {
  const frames = [{ phase: 'start', turn: -1 }];
  run.turns.forEach((t, i) => {
    frames.push({ phase: 'reveal', turn: i }, { phase: 'decide', turn: i }, { phase: 'act', turn: i });
    if (t.events.length > 1) frames.push({ phase: 'respond', turn: i });
  });
  frames.push({ phase: 'end', turn: run.turns.length - 1 });
  return frames;
}

// The state to show for one frame. Start shows full health and no cue yet.
export function frameSnapshot(run, frame) {
  if (frame.phase === 'start') {
    const b = run.turns[0].before;
    return { turn: 0, pipHP: b.pipHP, foeHP: b.foeHP, berries: b.berries, charge: b.charge, cue: null, shell: null, incomingDamage: null };
  }
  const t = run.turns[frame.turn];
  if (frame.phase === 'reveal' || frame.phase === 'decide') return t.before;
  if (frame.phase === 'act') return t.mid;
  return t.after;
}

export function frameIndex(frames, turn, phase) {
  for (let i = 0; i < frames.length; i++) if (frames[i].turn === turn && frames[i].phase === phase) return i;
  return -1;
}

// Line two runs up turn by turn. firstDiff is the first turn where both runs chose differently;
// a run that has already ended shows "Run ended" on the remaining rows.
export function alignRuns(a, b) {
  const n = Math.max(a.turns.length, b.turns.length);
  const rows = [];
  let firstDiff = -1;
  for (let i = 0; i < n; i++) {
    const ta = a.turns[i] || null;
    const tb = b.turns[i] || null;
    const differs = !!(ta && tb && ta.decision.action !== tb.decision.action);
    if (differs && firstDiff === -1) firstDiff = i;
    rows.push({ turn: i + 1, a: ta, b: tb, differs });
  }
  return { rows, firstDiff };
}
