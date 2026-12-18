import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../js/engine.js';
import { MISSIONS, missionById } from '../js/missions.js';
import { buildFrames, frameSnapshot, frameIndex, alignRuns } from '../js/replay.js';
import { narrate, explainRun, ruleText, planToCode, decisiveTurn } from '../js/explain.js';
import { defaultStore, addRun, readBackup, mergeBackup, makeBackup, loadStore, saveStore, missionState, KEEP_RUNS } from '../js/store.js';

const names = { pip: 'Pip', foe: 'Rumble' };
const glow = { kind: 'cue', value: 'glow' };
const hp = (op, value) => ({ kind: 'myHP', op, value });
const plan = (...rules) => ({ id: 'p', revision: 1, name: 't', rules, fallback: 'strike' });
const rule = (id, checks, action) => ({ id, checks: [checks], join: null, action });

test('replay integrity: jumping final -> first -> middle shows identical snapshots and changes nothing', () => {
  for (const m of MISSIONS) {
    const run = simulate(m, m.reference);
    const before = JSON.stringify(run);
    const frames = buildFrames(run);
    const forward = frames.map((f) => JSON.stringify(frameSnapshot(run, f)));
    const order = [frames.length - 1, 0, Math.floor(frames.length / 2)];
    for (const i of order) assert.equal(JSON.stringify(frameSnapshot(run, frames[i])), forward[i]);
    for (let i = frames.length - 1; i >= 0; i--) {
      narrate(run, frames[i], names);
      assert.equal(JSON.stringify(frameSnapshot(run, frames[i])), forward[i]);
    }
    assert.equal(JSON.stringify(run), before, 'the run is untouched');
  }
});

test('frames: a knockout turn has no respond frame; start and end bracket the run', () => {
  const m = missionById('pebble-bridge');
  const run = simulate(m, m.reference);
  const frames = buildFrames(run);
  assert.equal(frames[0].phase, 'start');
  assert.equal(frames[frames.length - 1].phase, 'end');
  assert.equal(frameIndex(frames, 4, 'respond'), -1, 'the ram is down before it can hit back');
  assert.ok(frameIndex(frames, 3, 'respond') > 0);
});

test('compare: Twin Falls guard-first vs mend-first differ first on turn 3, and the short run ends', () => {
  const m = missionById('twin-falls');
  const a = simulate(m, plan(rule('a', glow, 'guard'), rule('b', hp('le', 4), 'mend')));
  const b = simulate(m, plan(rule('b', hp('le', 4), 'mend'), rule('a', glow, 'guard')));
  const { rows, firstDiff } = alignRuns(a, b);
  assert.equal(firstDiff + 1, 3);
  assert.equal(rows.length, 7);
  assert.equal(rows[4].b, null, 'Run ended');
});

test('explanations read like sentences and point at the decisive turn', () => {
  const m = missionById('pebble-bridge');
  const lost = simulate(m, plan());
  const e = explainRun(lost, names);
  assert.equal(e.kind, 'lose');
  assert.equal(decisiveTurn(lost), 1);
  assert.match(e.detail, /Turn 2: horns glowing, 8 damage coming/);
  assert.equal(ruleText(rule('x', hp('le', 4), 'mend'), names), 'IF my HP is at most 4 (≤ 4), Mend');
  const timeout = explainRun(simulate(missionById('shell-cove'), plan()), names);
  assert.match(timeout.detail, /bounced off the shell 3 times/);
  assert.match(planToCode(m.reference), /if horns == "glow":\n {8}guard\(\)\n {4}else:\n {8}strike\(\)/);
});

test('store: keeps the latest ten unpinned runs plus pinned ones', () => {
  const s = defaultStore();
  addRun(s, 'x', { id: 'pinned', pinned: true });
  for (let i = 0; i < 15; i++) addRun(s, 'x', { id: 'r' + i });
  const ids = missionState(s, 'x').runs.map((r) => r.id);
  assert.equal(ids.length, KEEP_RUNS + 1);
  assert.equal(ids[0], 'r14');
  assert.ok(ids.indexOf('pinned') !== -1);
});

test('store: a failing storage leaves play usable and reports not saved', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  const s = loadStore(broken);
  assert.equal(s.companion, 'Pip');
  assert.equal(saveStore(broken, s), false);
});

test('backup round trip imports plans as copies; invalid files change nothing', () => {
  const ids = MISSIONS.map((m) => m.id);
  const s = defaultStore();
  s.notebook.push({ id: 'n1', name: 'Storm dodger', missionId: 'pebble-bridge', createdAt: 1, plan: missionById('pebble-bridge').reference, tiny: null });
  missionState(s, 'pebble-bridge').cleared = true;
  const text = makeBackup(s, 2);
  const parsed = readBackup(text, ids);
  assert.ok(parsed.ok, parsed.error);
  const t = defaultStore();
  let k = 0;
  assert.equal(mergeBackup(t, parsed.data, () => 'new' + ++k, 3), 1);
  assert.equal(t.notebook[0].name, 'Storm dodger');
  assert.notEqual(t.notebook[0].plan.id, 'ref-pebble');
  assert.equal(t.missions['pebble-bridge'].cleared, true);

  assert.equal(readBackup('nope', ids).ok, false);
  assert.equal(readBackup(JSON.stringify({ app: 'other' }), ids).ok, false);
  assert.equal(readBackup(JSON.stringify({ app: 'creature-strategy-lab', schemaVersion: 99 }), ids).ok, false);
  const bad = JSON.parse(text);
  bad.data.notebook[0].plan.rules[0].action = 'teleport';
  const r = readBackup(JSON.stringify(bad), ids);
  assert.equal(r.ok, false);
  assert.match(r.error, /unknown action/);
});

test('store: everything written survives a reload', () => {
  const mem = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = v; } };
  const s = defaultStore();
  s.seen.glow = true;
  s.learned.cue = true;
  s.companion = 'Nova';
  missionState(s, 'pebble-bridge').cleared = true;
  assert.equal(saveStore(mem, s), true);
  const t = loadStore(mem);
  assert.deepEqual(t, JSON.parse(JSON.stringify(s)));
});
