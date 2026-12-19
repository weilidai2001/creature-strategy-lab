// Creature Strategy Lab: screens, the card editor, the replay player, compare and the notebook.
// The engine is only called when Run is pressed; everything after that reads the recorded run.

import { simulate, validatePlan, adaptPlan, numericRange, PIP_MAX_HP, MAX_CHARGE } from './engine.js';
import { MISSIONS, missionById } from './missions.js';
import { buildFrames, frameSnapshot, frameIndex, alignRuns } from './replay.js';
import * as X from './explain.js';
import { loadStore, saveStore, missionState, addRun, makeBackup, readBackup, mergeBackup, cleanName, defaultStore } from './store.js';
import { pipSVG, ramSVG, chickSVG, icon } from './sprites.js';
import * as sound from './sound.js';

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const clone = (x) => JSON.parse(JSON.stringify(x));
let idCounter = 0;
const newId = (p) => (p || 'id') + Date.now().toString(36) + (idCounter++).toString(36) + Math.floor(Math.random() * 1e6).toString(36);

const memoryStorage = {
  data: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this.data, k) ? this.data[k] : null; },
  setItem(k, v) { this.data[k] = String(v); },
};
let storage = null;
try {
  storage = window.localStorage;
  storage.setItem('csl-probe', '1');
  storage.removeItem('csl-probe');
} catch (e) {
  storage = null;
}

const SPEEDS = [
  { label: 'Slow', ms: 1800 },
  { label: 'Normal', ms: 1050 },
  { label: 'Fast', ms: 500 },
];
const PREDICTIONS = {
  win: '{pip} gets past {foe}',
  lose: '{pip} gets knocked over',
  timeout: 'Time runs out',
  unsure: 'Not sure',
};
const NAME_IDEAS = ['Pip', 'Tiko', 'Nova', 'Pebble', 'Ziggy', 'Moss', 'Juno', 'Sprout'];
const PLAN_IDEAS = ['Storm dodger', 'Horn watcher', 'Berry saver', 'Shell cracker', 'Charge and blast', 'Beacon keeper'];

const S = {
  store: loadStore(storage || memoryStorage),
  screen: 'home',
  mission: null,
  mode: 'plan',
  view: null,
  undo: {},
  picker: null,
  sheetOpen: false,
  sheetReturn: null,
  notSaved: !storage,
  nbFrom: 'home',
  cmpFrom: 'mission',
  cmp: null,
  hintFrom: null,
};

const reduceMotion = (function () {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
})();

// ---- basics -------------------------------------------------------------------------------------

function persist() {
  const ok = saveStore(storage || memoryStorage, S.store);
  if (!ok || !storage) S.notSaved = true;
  $('#unsaved').hidden = !S.notSaved;
}

function eink() {
  return document.body.classList.contains('eink');
}

function resolveEink() {
  const q = location.search;
  if (/[?&]eink\b/.test(q)) return true;
  if (/[?&]colou?r\b/.test(q)) return false;
  if (typeof S.store.prefs.eink === 'boolean') return S.store.prefs.eink;
  try { return window.matchMedia('(monochrome)').matches; } catch (e) { return false; }
}

function animate() {
  return !eink() && !reduceMotion;
}

function names() {
  return { pip: S.store.companion || 'Pip', foe: S.mission ? S.mission.foe.name : 'the ram' };
}

const F = (text) => esc(X.fill(text, names()));

function show(screen) {
  S.screen = screen;
  for (const id of ['home', 'mission', 'notebook', 'compare']) $('#' + id).hidden = id !== screen;
  window.scrollTo(0, 0);
  sound.music(screenMusic());
}

// ---- sound --------------------------------------------------------------------------------------

// Calm music while planning, a steadier beat while watching a replay.
function screenMusic() {
  if (S.screen === 'mission') return S.mode === 'replay' ? 'encounter' : 'planning';
  return 'islands';
}

function musicOn() {
  return S.store.prefs.music !== false;
}

function sfxOn() {
  return S.store.prefs.sfx !== false;
}

function syncSound() {
  sound.setPrefs(musicOn(), sfxOn());
  sound.music(screenMusic());
  renderSoundButtons();
}

function renderSoundButtons() {
  const m = $('#pref-music');
  const x = $('#pref-sfx');
  const bar = $('#bar-sound');
  if (m) {
    m.classList.toggle('on', musicOn());
    m.setAttribute('aria-pressed', String(musicOn()));
    m.innerHTML = icon('note') + '<span>Music</span>';
  }
  if (x) {
    x.classList.toggle('on', sfxOn());
    x.setAttribute('aria-pressed', String(sfxOn()));
    x.innerHTML = icon('sound') + '<span>Sounds</span>';
  }
  if (bar) {
    const on = musicOn() || sfxOn();
    bar.innerHTML = icon(on ? 'sound' : 'mute');
    bar.setAttribute('aria-pressed', String(on));
    bar.setAttribute('aria-label', on ? 'Sound is on. Tap to turn music and sounds off.' : 'Sound is off. Tap to turn music and sounds on.');
  }
}

// The sound each button makes. Run, the replay and the end of a run make their own.
const ACT_SFX = {
  open: 'whoosh', home: 'back', notebook: 'page', 'notebook-back': 'back', help: 'tap', 'sheet-close': 'back',
  'screen-colour': 'tick', 'screen-eink': 'tick', 'rename-pip': 'tap', 'rename-pip-save': 'select', 'name-idea': 'tick',
  'add-card': 'cardAdd', 'card-up': 'tick', 'card-down': 'tick', 'card-del': 'cardRemove', 'add-join': 'cardAdd',
  'toggle-join': 'tick', 'del-check': 'cardRemove', 'pick-check': 'tap', 'pick-action': 'tap', 'pick-cue': 'select',
  'pick-shell': 'select', 'pick-kind': 'tap', 'pick-op': 'tick', 'num-dec': 'tick', 'num-inc': 'tick', 'picker-back': 'back',
  'picker-done': 'select', 'pick-act': 'select', undo: 'undo', 'rename-plan': 'tap', 'rename-plan-save': 'select', code: 'tap',
  'view-run': 'whoosh', play: 'tap', speed: 'tick', 'goto-turn': 'whoosh', 'edit-run': 'tap', 'back-draft': 'back',
  compare: 'whoosh', 'compare-back': 'back', 'cmp-pin': 'select', 'cmp-watch': 'whoosh', hint: 'chime', 'hint-more': 'chime',
  'hint-show': 'chime', 'try-idea': 'select', 'use-worked': 'select', 'save-plan': 'tap', 'save-plan-go': 'save',
  'nb-use': 'select', 'nb-rename': 'tap', 'nb-rename-save': 'select', 'nb-delete': 'tap', 'nb-delete-go': 'cardRemove',
};

let lastFrameSound = 0;
let lastStepSound = 0;

// One step forward in the replay plays what happens in it; a jump, a step back or a fast scrub
// only ticks.
function frameSound(from, to) {
  const v = S.view;
  const now = Date.now();
  if (to !== from + 1 || now - lastFrameSound < 140) {
    if (now - lastStepSound > 60) sound.sfx('step');
    lastStepSound = now;
    return;
  }
  lastFrameSound = now;
  const run = v.run;
  const frame = v.frames[to];
  if (frame.phase === 'end') {
    sound.stinger(run.outcome === 'win' ? (v.firstClear ? 'rescue' : 'win') : 'lose');
    return;
  }
  const t = run.turns[frame.turn];
  if (frame.phase === 'reveal') {
    sound.sfx(t.before.cue === 'glow' ? 'glow' : 'quiet');
    if (t.before.shell === 'closed') sound.sfx('shellClose', { delay: 0.2 });
  } else if (frame.phase === 'decide') {
    const index = run.plan.rules.map((r) => r.id).indexOf(t.decision.ruleId);
    sound.sfx(index === -1 ? 'cardOther' : 'cardYes', { index });
  } else if (frame.phase === 'act') {
    const e = t.events[0];
    sound.sfx(e.op === 'strike' && e.blockedBy === 'shell' ? 'bounce' : e.op);
    if (t.ended === 'win') sound.sfx('foeDown', { delay: 0.3 });
  } else if (frame.phase === 'respond') {
    const e = t.events[1];
    if (e.blockedBy === 'guard') sound.sfx('block');
    else sound.sfx('hurt', { big: e.requested >= 6 });
    if (t.ended === 'lose') sound.sfx('pipDown', { delay: 0.3 });
  }
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

function isUnlocked(m) {
  if (m.number === 1) return true;
  const prev = MISSIONS[m.number - 2];
  return !!missionState(S.store, prev.id).cleared;
}

function seen() {
  if (!S.store.seen) S.store.seen = {};
  return S.store.seen;
}

// ---- home ---------------------------------------------------------------------------------------

function renderHome() {
  const n = names();
  const mono = eink();
  $('#screen-colour').classList.toggle('on', !mono);
  $('#screen-eink').classList.toggle('on', mono);
  $('#pref-predict').checked = S.store.prefs.predict !== false;
  $('#companion-row').innerHTML =
    '<div class="companion"><div class="companion-sprite">' + pipSVG({ mono, label: n.pip }) + '</div>' +
    '<div class="companion-text"><span class="small">Your companion</span><b>' + esc(n.pip) + '</b><span class="small">Tide runner</span></div>' +
    '<button type="button" class="ghost small-btn" data-act="rename-pip">Rename</button></div>';

  let next = null;
  for (const m of MISSIONS) if (isUnlocked(m) && !missionState(S.store, m.id).cleared) { next = m; break; }
  const last = (S.store.lastMission && missionById(S.store.lastMission)) || next || MISSIONS[0];
  const cleared = MISSIONS.filter((m) => missionState(S.store, m.id).cleared).length;
  $('#continue-row').innerHTML =
    '<button type="button" class="continue" data-act="open" data-id="' + last.id + '"><span class="small">' + (S.store.lastMission ? 'Back to' : 'Start with') + '</span>' +
    '<b>' + last.number + '. ' + esc(last.title) + '</b><span class="go">' + icon('play') + '</span></button>' +
    '<p class="progress">' + cleared + ' of ' + MISSIONS.length + ' rescued' + (next && next.id !== last.id ? ' · next: ' + esc(next.title) : '') + '</p>';

  $('#islands').innerHTML = MISSIONS.map((m) => {
    const ms = missionState(S.store, m.id);
    const open = isUnlocked(m);
    const shell = m.moves.some((x) => x.shell === 'closed');
    const state = ms.cleared ? 'cleared' : open ? 'open' : 'locked';
    const status = ms.cleared
      ? '<span class="status ok">Rescued' + (ms.bestTurn ? ' · best: turn ' + ms.bestTurn : '') + '</span><span class="restored">' + esc(m.restored) + '</span>'
      : open
        ? '<span class="status">Rescue ' + esc(m.rescue) + '</span>'
        : '<span class="status">Locked: rescue ' + esc(MISSIONS[m.number - 2].title) + ' first</span>';
    return (
      '<li class="island ' + state + '"><button type="button" data-act="open" data-id="' + m.id + '"' + (open ? '' : ' disabled') + '>' +
      '<span class="isl-num">' + m.number + '</span>' +
      '<span class="isl-art">' + ramSVG({ palette: m.foe.palette, mono, shell: shell && !ms.cleared, label: m.foe.name }) + (ms.cleared ? '<span class="isl-chick">' + chickSVG({ mono }) + '</span>' : '') + '</span>' +
      '<span class="isl-text"><b>' + esc(m.title) + '</b><span class="lesson">' + esc(m.lesson) + '</span>' + status + '</span>' +
      '</button></li>'
    );
  }).join('');
}

// ---- drafts -------------------------------------------------------------------------------------

function blankPlan() {
  return { id: newId('plan'), revision: 1, name: 'My plan', rules: [], fallback: 'strike' };
}

function latestWin(missionId) {
  const ms = missionState(S.store, missionId);
  for (const e of ms.runs) if (e.run.outcome === 'win' && !e.variantId) return e.run.plan;
  return null;
}

function starterPlan(m) {
  const p = blankPlan();
  if (m.starter && m.starter.type === 'carry') {
    const src = latestWin(m.starter.from) || missionState(S.store, m.starter.from).draft;
    if (src && src.rules && src.rules.length) {
      const a = adaptPlan(src, m, () => newId('r'));
      p.rules = a.plan.rules;
      if (src.name) p.name = src.name;
      p.carriedFrom = m.starter.from;
    }
  }
  return p;
}

function draft() {
  const ms = missionState(S.store, S.mission.id);
  if (!ms.draft) ms.draft = starterPlan(S.mission);
  return ms.draft;
}

function undoStack() {
  if (!S.undo[S.mission.id]) S.undo[S.mission.id] = [];
  return S.undo[S.mission.id];
}

// Every edit is undoable and autosaved.
function editDraft(fn) {
  const d = draft();
  const stack = undoStack();
  stack.push(JSON.stringify(d));
  if (stack.length > 60) stack.shift();
  fn(d);
  d.revision = (d.revision || 1) + 1;
  persist();
  renderPanel();
}

function undo() {
  const stack = undoStack();
  if (!stack.length) return;
  const ms = missionState(S.store, S.mission.id);
  ms.draft = JSON.parse(stack.pop());
  persist();
  if (S.mode !== 'plan') leaveReplay();
  renderPanel();
  toast('Undone.');
}

// ---- mission screen -----------------------------------------------------------------------------

function openMission(id) {
  const m = missionById(id);
  if (!m || !isUnlocked(m)) return;
  stopPlayback();
  S.mission = m;
  S.store.lastMission = id;
  S.mode = 'plan';
  S.view = null;
  draft();
  persist();
  show('mission');
  renderMission();
}

function renderMission() {
  const m = S.mission;
  $('#m-title').textContent = m.number + ' · ' + m.title;
  $('#m-lesson').textContent = m.lesson;
  document.title = m.title + ' · Creature Strategy Lab';
  sound.music(screenMusic());
  renderSoundButtons();
  renderStage();
  renderPanel();
}

function startSnapshot(m) {
  return { turn: 0, pipHP: PIP_MAX_HP, foeHP: m.enemyMaxHP, berries: m.startingBerries, charge: 0, cue: null, shell: null, incomingDamage: null };
}

function usesCharge(m) {
  return m.allowedActions.indexOf('focus') !== -1 || m.allowedActions.indexOf('blast') !== -1;
}

function hpBar(value, max) {
  const pct = Math.round((100 * value) / max);
  const low = value <= max * 0.3 ? ' low' : '';
  return '<div class="hp"><div class="hp-bar' + low + '"><i style="width:' + pct + '%"></i></div><span class="hp-text"><b>' + value + '</b> / ' + max + ' HP</span></div>';
}

// The arena: Pip, the cue in the middle, the ram. fx describes what just happened, if anything.
function arenaHTML(m, snap, fx) {
  const n = names();
  const mono = eink();
  const f = fx || {};
  let stores = '';
  if (m.startingBerries > 0) {
    let b = '';
    for (let i = 0; i < m.startingBerries; i++) b += '<span class="berry' + (i < snap.berries ? '' : ' used') + '">' + icon('berry') + '</span>';
    stores += '<span class="store" title="Berries">' + b + '<span class="sr">' + snap.berries + ' berries</span></span>';
  }
  if (usesCharge(m)) {
    let c = '';
    for (let i = 0; i < MAX_CHARGE; i++) c += '<span class="pip-charge' + (i < snap.charge ? ' full' : '') + '"></span>';
    stores += '<span class="store" title="Charge">' + icon('charge') + c + '<span class="label">charge ' + snap.charge + '</span></span>';
  }
  let cue;
  if (snap.cue === null) {
    cue = '<div class="cue-box unknown"><div class="cue-title">' + (f.ended ? '' : '?') + '</div><div class="cue-dmg">' + (f.caption || 'Waiting for the first move') + '</div></div>';
  } else {
    cue =
      '<div class="cue-box ' + snap.cue + '"><div class="cue-title">' + icon(snap.cue) + ' ' + X.cueText(snap) + '</div>' +
      '<div class="cue-dmg">Incoming damage <b>' + snap.incomingDamage + '</b></div>' +
      (snap.shell === 'closed' ? '<div class="cue-shell">' + icon('closed') + ' Shell closed</div>' : '') +
      '</div>';
  }
  const pipCls = ['fighter', 'pip'];
  const foeCls = ['fighter', 'foe'];
  if (f.pipAnim) pipCls.push(f.pipAnim);
  if (f.foeAnim) foeCls.push(f.foeAnim);
  if (f.ended === 'win') foeCls.push('down');
  if (f.ended === 'lose') pipCls.push('down');
  return (
    '<div class="arena-row">' +
    '<div class="' + pipCls.join(' ') + '"><div class="sprite-wrap">' + pipSVG({ mono, guard: !!f.guard, label: n.pip }) + (f.pipBadge ? '<span class="badge ' + (f.pipBadgeCls || '') + '">' + f.pipBadge + '</span>' : '') + '</div>' +
    '<div class="f-name">' + esc(n.pip) + '</div>' + hpBar(snap.pipHP, PIP_MAX_HP) + (stores ? '<div class="stores">' + stores + '</div>' : '') + '</div>' +
    cue +
    '<div class="' + foeCls.join(' ') + '"><div class="sprite-wrap">' + ramSVG({ palette: m.foe.palette, mono, glow: snap.cue === 'glow' && f.ended !== 'win', shell: snap.shell === 'closed' && f.ended !== 'win', label: m.foe.name }) + (f.foeBadge ? '<span class="badge ' + (f.foeBadgeCls || '') + '">' + f.foeBadge + '</span>' : '') + '</div>' +
    '<div class="f-name">' + esc(m.foe.name) + ' <span class="kind">' + esc(m.foe.kind) + '</span></div>' + hpBar(snap.foeHP, m.enemyMaxHP) + '</div>' +
    '</div>' +
    (f.ended === 'win' ? '<div class="rescued">' + chickSVG({ mono }) + '<span>' + esc(m.rescue.charAt(0).toUpperCase() + m.rescue.slice(1)) + ' is safe!</span></div>' : '')
  );
}

function knownCues(m) {
  const n = names();
  const s = seen();
  const notes = [];
  const hasQuiet = m.moves.some((x) => x.cue === 'quiet');
  const hasGlow = m.moves.some((x) => x.cue === 'glow');
  const hasShell = m.moves.some((x) => x.shell === 'closed');
  const learned = S.store.learned || {};
  if (hasQuiet && learned.cue) notes.push([icon('quiet'), 'Horns quiet: a small hit is coming.']);
  if (hasGlow && learned.cue) notes.push([icon('glow'), 'Horns glowing: a big hit is coming.']);
  else if (hasGlow && s.glow) notes.push([icon('glow'), 'Sometimes the horns glow. Watch what happens right after.']);
  if (hasShell && learned.shell) notes.push([icon('closed'), 'Shell closed: Strike bounces off. Blast goes through.']);
  else if (hasShell && s.closed) notes.push([icon('closed'), 'Sometimes the shell is closed. Watch what happens when ' + esc(n.pip) + ' strikes.']);
  const unknown = (hasGlow && !s.glow) || (hasShell && !s.closed) || (hasQuiet && !s.quiet);
  let html = notes.map((x) => '<li>' + x[0] + '<span>' + x[1] + '</span></li>').join('');
  if (unknown) html += '<li class="unknown">' + icon('foe') + '<span>' + esc(n.foe) + ' may have tricks nobody has seen yet. Run a plan and watch closely.</span></li>';
  return html;
}

function runLabel(e) {
  const r = e.run;
  const what = r.outcome === 'win' ? 'Rescued, turn ' + r.finalTurn : r.outcome === 'lose' ? 'Knocked over, turn ' + r.finalTurn : 'Time ran out';
  return 'Run ' + e.number + (e.variantId ? ' (surprise)' : '') + ': ' + what;
}

function outcomeMark(outcome) {
  return '<span class="mark ' + outcome + '" aria-hidden="true">' + (outcome === 'win' ? '✓' : outcome === 'lose' ? '✗' : '…') + '</span>';
}

function renderStage() {
  const m = S.mission;
  if (S.mode === 'replay') return renderReplayStage();
  const n = names();
  const ms = missionState(S.store, m.id);
  $('#turn-label').textContent = 'Planning';
  $('#mode-tag').textContent = ms.cleared ? 'Rescued ✓' : '';
  $('#mode-tag').className = ms.cleared ? 'tag ok' : '';
  $('#arena').innerHTML = arenaHTML(m, startSnapshot(m), { caption: esc(m.foe.name) + ' has ' + m.moves.length + ' moves' });
  $('#narration').textContent = X.fill(m.objective, n);
  $('#narration').hidden = false;
  let slips = '';
  for (let i = 0; i < m.moves.length; i++) slips += '<span class="slip" aria-hidden="true">?</span>';
  const runs = ms.runs.slice(0, 6);
  $('#stage-bottom').innerHTML =
    '<div class="brief">' +
    '<div class="brief-col"><h3>Field notes</h3><ul class="cue-notes">' + knownCues(m) + '</ul>' +
    '<p class="slips"><span>' + esc(m.foe.name) + '’s moves</span>' + slips + '<span class="sr">' + m.moves.length + ' moves, still covered</span></p></div>' +
    '<div class="brief-col"><h3>Runs here</h3>' +
    (runs.length
      ? '<ul class="run-list">' + runs.map((e) => '<li><button type="button" data-act="view-run" data-run="' + e.id + '">' + outcomeMark(e.run.outcome) + esc(runLabel(e)) + '</button></li>').join('') + '</ul>' +
        (ms.runs.length >= 2 ? '<button type="button" class="ghost" data-act="compare">Compare two runs</button>' : '')
      : '<p class="muted">No runs yet. Every run is kept, win or lose.</p>') +
    '</div></div>';
}

// ---- the plan panel -----------------------------------------------------------------------------

function slotCheckHTML(rule, i, k) {
  const c = rule.checks[k];
  const n = names();
  const label = c ? esc(X.checkText(c, n)) : 'choose a check';
  const ic = c ? icon(checkIcon(c)) : '';
  return '<button type="button" class="slot check' + (c ? '' : ' empty') + '" data-act="pick-check" data-i="' + i + '" data-k="' + k + '" data-fk="c' + k + '-' + rule.id + '">' + ic + '<span>' + label + '</span></button>';
}

function checkIcon(c) {
  if (c.kind === 'cue') return c.value;
  if (c.kind === 'shell') return c.value;
  return { myHP: 'heart', foeHP: 'foe', berries: 'berry', charge: 'charge' }[c.kind];
}

function slotActionHTML(rule, i) {
  const a = rule.action;
  return '<button type="button" class="slot action' + (a ? ' act-' + a : ' empty') + '" data-act="pick-action" data-i="' + i + '" data-fk="a-' + rule.id + '">' + (a ? icon(a) + '<span>' + X.actionLabel(a) + '</span>' : '<span>choose a move</span>') + '</button>';
}

function editCardHTML(rule, i, total, warn) {
  const m = S.mission;
  let sentence = '<span class="kw">IF</span>' + slotCheckHTML(rule, i, 0);
  if (rule.checks.length === 2) {
    sentence += '<button type="button" class="join" data-act="toggle-join" data-i="' + i + '" data-fk="j-' + rule.id + '" aria-label="Join: ' + (rule.join === 'or' ? 'OR' : 'AND') + '. Tap to switch.">' + (rule.join === 'or' ? 'OR' : 'AND') + '</button>' + slotCheckHTML(rule, i, 1);
  } else if (m.allowCompound) {
    sentence += '<button type="button" class="add-join" data-act="add-join" data-i="' + i + '" data-fk="aj-' + rule.id + '">+ AND / OR</button>';
  }
  sentence += '<span class="kw then" aria-label="then">→</span>' + slotActionHTML(rule, i);
  return (
    '<li class="card edit" data-i="' + i + '">' +
    '<div class="card-main"><span class="card-num">' + (i + 1) + '</span><div class="card-sentence">' + sentence + '</div></div>' +
    '<div class="card-tools">' +
    '<button type="button" data-act="card-up" data-i="' + i + '" data-fk="up-' + rule.id + '" aria-label="Move card ' + (i + 1) + ' up"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
    '<button type="button" data-act="card-down" data-i="' + i + '" data-fk="dn-' + rule.id + '" aria-label="Move card ' + (i + 1) + ' down"' + (i === total - 1 ? ' disabled' : '') + '>▼</button>' +
    '<button type="button" data-act="card-del" data-i="' + i + '" data-fk="del-' + rule.id + '" aria-label="Remove card ' + (i + 1) + '">✕</button>' +
    '</div>' +
    (warn ? '<p class="card-warn">' + warn + '</p>' : '') +
    '</li>'
  );
}

function roCardHTML(rule, i, row) {
  const n = names();
  const status = row ? row.status : 'pending';
  let detail = '';
  if (row && row.checks) detail = row.checks.map((c) => esc(X.checkResultText(c, n))).join(rule.join === 'or' ? ' · OR · ' : ' · AND · ');
  if (row && row.status === 'skipped') detail += '. Can’t use ' + X.actionLabel(rule.action) + ': ' + X.REASONS[row.reason] + '.';
  if (row && row.status === 'not-checked') detail = 'An earlier card was used, so ' + esc(n.pip) + ' stopped reading.';
  const sentence = '<span class="kw">IF</span>' + rule.checks.map((c) => '<span class="slot check ro">' + icon(checkIcon(c)) + '<span>' + esc(X.checkText(c, n)) + '</span></span>').join('<span class="join ro">' + (rule.join === 'or' ? 'OR' : 'AND') + '</span>') +
    '<span class="kw then">→</span><span class="slot action ro act-' + rule.action + '">' + icon(rule.action) + '<span>' + X.actionLabel(rule.action) + '</span></span>';
  return (
    '<li class="card ro st-' + status + '"><div class="card-main"><span class="card-num">' + (i + 1) + '</span><div class="card-sentence">' + sentence + '</div>' +
    '<span class="status">' + (row ? X.statusLabel(row) : '') + '</span></div>' + (detail ? '<p class="card-detail">' + detail + '</p>' : '') + '</li>'
  );
}

function fallbackHTML(row) {
  const status = row ? row.status : S.mode === 'replay' ? 'pending' : '';
  return (
    '<li class="card fallback' + (status ? ' st-' + status : '') + '"><div class="card-main"><span class="card-num">·</span><div class="card-sentence"><span class="kw">Otherwise</span><span class="slot action ro act-strike">' + icon('strike') + '<span>Strike</span></span></div>' +
    '<span class="status">' + (row ? X.statusLabel(row) : S.mode === 'replay' ? '' : 'always last') + '</span></div>' +
    (row && row.status === 'used' ? '<p class="card-detail">No card above was used, so ' + esc(names().pip) + ' strikes.</p>' : '') +
    '</li>'
  );
}

function capturedFocus() {
  const a = document.activeElement;
  return a && a.dataset ? a.dataset.fk || null : null;
}

function restoreFocus(fk) {
  if (!fk) return;
  const el = document.querySelector('[data-fk="' + fk + '"]');
  if (el && !el.disabled) el.focus();
}

function renderPanel() {
  const fk = capturedFocus();
  const m = S.mission;
  const n = names();
  if (S.mode === 'replay') {
    renderReplayTop();
    renderReplayCards();
    restoreFocus(fk);
    return;
  }
  const d = draft();
  const v = validatePlan(d, m);
  const ms = missionState(S.store, m.id);
  let intro = '';
  if (d.carriedFrom && !ms.runs.length) {
    const from = missionById(d.carriedFrom);
    intro = '<p class="intro">This is your plan from <b>' + esc(from.title) + '</b>. Will it work here?</p>';
  } else if (!ms.runs.length && !d.rules.length) {
    intro = '<p class="intro">' + F('{pip} reads the cards from the top at the start of every turn. The first card that fits is used. Right now there are no cards, so {pip} always strikes. Press Run and watch what happens.') + '</p>';
  }
  $('#panel-top').innerHTML =
    '<div class="plan-head"><button type="button" class="plan-name" data-act="rename-plan" data-fk="plan-name" aria-label="Plan name: ' + esc(d.name || 'My plan') + '. Tap to rename."><span class="small">Plan</span><span class="pn"><b>' + esc(d.name || 'My plan') + '</b> <span class="pencil" aria-hidden="true">✎</span></span></button>' +
    '<div class="plan-tools"><button type="button" data-act="hint" data-fk="hint">' + icon('bulb') + ' Hint</button><button type="button" data-act="code" data-fk="code">Code</button></div></div>' + intro;

  const warnings = {};
  for (const w of v.warnings) warnings[w.rule] = 'Same as card ' + (w.sameAs + 1) + ', so ' + esc(n.pip) + ' will never use this one.';
  $('#cards').innerHTML = d.rules.map((r, i) => editCardHTML(r, i, d.rules.length, warnings[i])).join('') + fallbackHTML(null);

  const left = m.ruleLimit - d.rules.length;
  const msg = v.errors.length ? esc(v.errors[0]) : v.gaps.length ? 'Fill the empty slot to run this plan.' : '';
  $('#panel-foot').innerHTML =
    '<button type="button" class="add-card" data-act="add-card" data-fk="add-card"' + (left <= 0 ? ' disabled' : '') + '>' +
    (left > 0 ? '+ Add a card <span class="small">(' + left + ' more)</span>' : 'All ' + m.ruleLimit + ' cards used') + '</button>' +
    '<p class="plan-msg" aria-live="polite">' + msg + '</p>' +
    '<div class="foot-row"><button type="button" class="undo" data-act="undo" data-fk="undo"' + (undoStack().length ? '' : ' disabled') + '>↶ Undo</button>' +
    '<button type="button" class="run' + (v.ok ? '' : ' blocked') + '" data-act="run" data-fk="run" aria-disabled="' + (v.ok ? 'false' : 'true') + '">Run ' + icon('play') + '</button></div>';
  restoreFocus(fk);
}

function focusFirstGap() {
  const v = validatePlan(draft(), S.mission);
  if (!v.gaps.length) return;
  const g = v.gaps[0];
  const sel = g.slot === 'action' ? '[data-act="pick-action"][data-i="' + g.rule + '"]' : '[data-act="pick-check"][data-i="' + g.rule + '"][data-k="' + g.slot.slice(5) + '"]';
  const el = $(sel);
  if (el) {
    el.focus();
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }
}

// ---- pickers ------------------------------------------------------------------------------------

function openSheet(html, opts) {
  S.sheetReturn = document.activeElement;
  const box = $('.sheet-box');
  box.className = 'sheet-box' + (opts && opts.wide ? ' wide' : '');
  box.innerHTML = html;
  $('#sheet').hidden = false;
  S.sheetOpen = true;
  const first = box.querySelector('[autofocus]') || box.querySelector('button:not([disabled]), input');
  if (first) first.focus();
}

function closeSheet() {
  $('#sheet').hidden = true;
  S.sheetOpen = false;
  S.picker = null;
  const r = S.sheetReturn;
  S.sheetReturn = null;
  if (r && document.body.contains(r)) r.focus();
}

function sheetHead(title) {
  return '<div class="sheet-head"><h2 id="sheet-title">' + title + '</h2><button type="button" class="close" data-act="sheet-close" aria-label="Close">✕</button></div>';
}

function defaultNumeric(kind, m) {
  switch (kind) {
    case 'myHP': return { op: 'le', value: 4 };
    case 'foeHP': return { op: 'le', value: Math.min(m.enemyMaxHP, 4) };
    case 'berries': return { op: 'ge', value: 1 };
    case 'charge': return { op: 'eq', value: 2 };
    default: return { op: 'le', value: 0 };
  }
}

function openCheckPicker(i, k) {
  const rule = draft().rules[i];
  const cur = rule.checks[k];
  S.picker = { i, k, step: 'kind', kind: null, op: null, value: null };
  if (cur && cur.op) S.picker = { i, k, step: 'number', kind: cur.kind, op: cur.op, value: cur.value };
  renderCheckPicker();
}

function renderCheckPicker() {
  const p = S.picker;
  const m = S.mission;
  const n = names();
  if (p.step === 'kind') {
    const opts = [];
    if (m.allowedChecks.indexOf('cue') !== -1) {
      opts.push(['pick-cue', 'glow', icon('glow'), 'the horns glow']);
      opts.push(['pick-cue', 'quiet', icon('quiet'), 'the horns are quiet']);
    }
    if (m.allowedChecks.indexOf('shell') !== -1) {
      opts.push(['pick-shell', 'closed', icon('closed'), 'the shell is closed']);
      opts.push(['pick-shell', 'open', icon('open'), 'the shell is open']);
    }
    for (const kind of ['myHP', 'foeHP', 'berries', 'charge']) {
      if (m.allowedChecks.indexOf(kind) !== -1) opts.push(['pick-kind', kind, icon(checkIcon({ kind })), X.kindLabel(kind, n) + X.verb(kind) + '…']);
    }
    openSheet(
      sheetHead('What should ' + esc(n.pip) + ' look at?') +
      '<p class="muted">Card ' + (p.i + 1) + (p.k === 1 ? ', second check' : '') + '. Only the checks unlocked on this island are here.</p>' +
      '<div class="choice-grid">' + opts.map((o) => '<button type="button" class="choice" data-act="' + o[0] + '" data-v="' + o[1] + '">' + o[2] + '<span>' + esc(o[3]) + '</span></button>').join('') + '</div>' +
      (p.k === 1 ? '<button type="button" class="ghost wide-btn" data-act="del-check" data-i="' + p.i + '">Remove the second check</button>' : ''),
    );
    return;
  }
  const r = numericRange(p.kind, m);
  const label = X.kindLabel(p.kind, n);
  const ops = ['lt', 'le', 'eq', 'ge', 'gt'];
  const preview = X.checkText({ kind: p.kind, op: p.op, value: p.value }, n);
  openSheet(
    sheetHead(esc(label.charAt(0).toUpperCase() + label.slice(1)) + X.verb(p.kind) + '…') +
    '<div class="op-row" role="group" aria-label="Comparison">' + ops.map((op) => '<button type="button" class="op' + (op === p.op ? ' on' : '') + '" data-act="pick-op" data-v="' + op + '" aria-pressed="' + (op === p.op) + '"><b>' + X.OP_SYMBOLS[op] + '</b><span>' + X.OP_WORDS[op] + '</span></button>').join('') + '</div>' +
    '<div class="stepper" role="group" aria-label="Number"><button type="button" data-act="num-dec" aria-label="Smaller"' + (p.value <= r.min ? ' disabled' : '') + '>−</button><output aria-live="polite">' + p.value + '</output><button type="button" data-act="num-inc" aria-label="Bigger"' + (p.value >= r.max ? ' disabled' : '') + '>+</button></div>' +
    '<p class="range-note">' + r.min + ' to ' + r.max + '</p>' +
    '<p class="preview">IF ' + esc(preview) + '</p>' +
    '<div class="sheet-foot"><button type="button" class="ghost" data-act="picker-back">‹ Other checks</button><button type="button" class="primary" data-act="picker-done" autofocus>Done</button></div>',
  );
}

function setCheck(check) {
  const p = S.picker;
  editDraft((d) => {
    d.rules[p.i].checks[p.k] = check;
  });
  const fk = 'c' + p.k + '-' + draft().rules[p.i].id;
  closeSheet();
  restoreFocus(fk);
}

function openActionPicker(i) {
  const m = S.mission;
  const n = names();
  const list = ['strike'].concat(m.allowedActions);
  S.picker = { i };
  openSheet(
    sheetHead('What should ' + esc(n.pip) + ' do?') +
    '<div class="action-list">' + list.map((a) => '<button type="button" class="choice action-choice act-' + a + '" data-act="pick-act" data-v="' + a + '">' + icon(a) + '<span><b>' + X.actionLabel(a) + '</b><span class="small">' + F(X.ACTION_INFO[a].desc) + '</span></span></button>').join('') + '</div>',
  );
}

// ---- running ------------------------------------------------------------------------------------

function tryRun() {
  const v = validatePlan(draft(), S.mission);
  if (!v.ok) {
    sound.sfx('nope');
    focusFirstGap();
    toast(v.errors.length ? v.errors[0] : 'Fill the empty slot first.');
    return;
  }
  if (S.store.prefs.predict !== false) openPredict(null);
  else startRun(null, null);
}

function openPredict(variant) {
  const m = S.mission;
  const q = variant ? X.fill(m.variant.question, names()) : 'What do you think will happen?';
  S.picker = { variant: !!variant };
  openSheet(
    sheetHead(variant ? 'Surprise test: ' + F(m.variant.label) : 'Predict') +
    '<p class="lead">' + esc(q) + '</p><p class="muted">Say it out loud, or tap one. There’s no score.</p>' +
    '<div class="choice-grid predict">' + Object.keys(PREDICTIONS).map((k) => '<button type="button" class="choice" data-act="predict" data-v="' + k + '"><span>' + F(PREDICTIONS[k]) + '</span></button>').join('') + '</div>' +
    '<div class="sheet-foot"><button type="button" class="ghost" data-act="predict" data-v="">Just run</button></div>',
  );
}

function startRun(prediction, variant) {
  const m = S.mission;
  const ms = missionState(S.store, m.id);
  // Lock every choice now: the run gets a copy, and later edits can't reach it.
  const source = variant && S.view ? S.view.run.plan : draft();
  const run = simulate(m, source, { variant: variant ? m.variant : null });
  ms.runCount = (ms.runCount || ms.runs.length) + 1;
  const entry = { id: newId('run'), number: ms.runCount, createdAt: Date.now(), prediction: prediction || null, variantId: run.variantId, run };
  addRun(S.store, m.id, entry);
  const s = seen();
  for (const t of run.turns) {
    s[t.before.cue] = true;
    if (t.before.shell === 'closed') s.closed = true;
  }
  let firstClear = false;
  if (run.outcome === 'win') {
    // The field notes only explain a cue once a winning plan has used it.
    if (!S.store.learned) S.store.learned = {};
    for (const r of run.plan.rules) for (const c of r.checks) if (c.kind === 'cue' || c.kind === 'shell') S.store.learned[c.kind] = true;
  }
  if (run.outcome === 'win' && !variant) {
    firstClear = !ms.cleared;
    ms.cleared = true;
    if (!ms.bestTurn || run.finalTurn < ms.bestTurn) ms.bestTurn = run.finalTurn;
  }
  persist();
  sound.sfx('go');
  openReplay(entry, 0, !eink());
  S.view.firstClear = firstClear;
}

// ---- replay -------------------------------------------------------------------------------------

function findRun(id) {
  for (const m of MISSIONS) {
    const ms = missionState(S.store, m.id);
    for (const e of ms.runs) if (e.id === id) return { mission: m, entry: e };
  }
  return null;
}

function openReplay(entry, index, play) {
  stopPlayback();
  const frames = buildFrames(entry.run);
  S.mode = 'replay';
  S.view = { entry, run: entry.run, frames, index: Math.max(0, Math.min(frames.length - 1, index)), playing: false, timer: null, seen: 0 };
  S.view.seen = S.view.index;
  if (S.screen !== 'mission') show('mission');
  renderMission();
  if (play) setPlaying(true);
}

function leaveReplay() {
  stopPlayback();
  S.mode = 'plan';
  S.view = null;
  renderMission();
}

function stopPlayback() {
  if (S.view) {
    clearTimeout(S.view.timer);
    S.view.playing = false;
  }
}

function speedMs() {
  const sp = SPEEDS[S.store.prefs.speed] || SPEEDS[1];
  return eink() ? Math.max(1500, sp.ms) : sp.ms;
}

function setPlaying(on) {
  const v = S.view;
  if (!v) return;
  clearTimeout(v.timer);
  v.playing = on;
  if (on && v.index >= v.frames.length - 1) {
    v.index = 0;
    renderFrame();
  }
  if (on) v.timer = setTimeout(tick, speedMs());
  updateTransport();
}

function tick() {
  const v = S.view;
  if (!v || !v.playing) return;
  if (v.index < v.frames.length - 1) {
    v.index++;
    renderFrame();
    frameSound(v.index - 1, v.index);
  }
  if (v.index >= v.frames.length - 1) {
    v.playing = false;
    updateTransport();
    return;
  }
  v.timer = setTimeout(tick, speedMs());
}

function seek(i) {
  const v = S.view;
  if (!v) return;
  const j = Math.max(0, Math.min(v.frames.length - 1, i));
  if (j === v.index) return;
  const from = v.index;
  v.index = j;
  renderFrame();
  frameSound(from, j);
}

function renderReplayStage() {
  const v = S.view;
  const tag = $('#mode-tag');
  tag.className = 'tag replay';
  tag.textContent = 'Replay only' + (v.run.variantId ? ' · surprise test' : '');
  const decisive = X.decisiveTurn(v.run);
  let tl = '<div id="timeline" class="timeline" role="slider" tabindex="0" aria-label="Replay position" aria-valuemin="0" aria-valuemax="' + (v.frames.length - 1) + '">';
  tl += '<div class="tl-turn tl-cap"><div class="tl-cells"><span class="tl-cell" data-i="0"></span></div><span class="tl-label">Start</span></div>';
  v.run.turns.forEach((t, ti) => {
    let cells = '';
    v.frames.forEach((f, i) => { if (f.turn === ti && f.phase !== 'end') cells += '<span class="tl-cell" data-i="' + i + '"></span>'; });
    tl += '<div class="tl-turn" data-turn="' + ti + '"><span class="tl-cue" data-cue-turn="' + ti + '"></span><div class="tl-cells">' + cells + '</div><span class="tl-label">' + (ti + 1) + (decisive === ti ? '<span class="flag-wrap" hidden> ' + icon('flag', 'flag') + '</span>' : '') + '</span></div>';
  });
  tl += '<div class="tl-turn tl-cap"><div class="tl-cells"><span class="tl-cell" data-i="' + (v.frames.length - 1) + '"></span></div><span class="tl-label">End</span></div></div>';
  $('#stage-bottom').innerHTML =
    tl +
    '<div class="transport">' +
    '<button type="button" data-act="prev" data-fk="prev">' + icon('prev') + '<span>Previous</span></button>' +
    '<button type="button" class="play" data-act="play" data-fk="play"></button>' +
    '<button type="button" data-act="next" data-fk="next"><span>Next</span>' + icon('next') + '</button>' +
    '<button type="button" class="speed" data-act="speed" data-fk="speed"></button>' +
    '<button type="button" data-act="compare" data-fk="compare">Compare plans</button>' +
    '</div><div id="result"></div>';
  bindTimeline();
  renderFrame();
}

function frameFx(run, frame) {
  if (frame.phase === 'end') return { ended: run.outcome };
  if (frame.turn < 0) return { caption: 'Press Play or Next' };
  const t = run.turns[frame.turn];
  const ev = t.events[0];
  const fx = {};
  const guarding = ev.op === 'guard';
  if (frame.phase === 'act') {
    fx.guard = guarding;
    if (ev.op === 'strike' && ev.blockedBy) { fx.foeBadge = 'Bounced!'; fx.foeBadgeCls = 'miss'; fx.pipAnim = 'lunge'; fx.foeAnim = 'clang'; }
    else if (ev.op === 'strike') { fx.foeBadge = '−' + (-ev.change); fx.pipAnim = 'lunge'; fx.foeAnim = 'hurt'; }
    else if (ev.op === 'blast') { fx.foeBadge = '−' + (-ev.change) + ' Blast!'; fx.pipAnim = 'lunge'; fx.foeAnim = 'hurt'; }
    else if (ev.op === 'guard') { fx.pipBadge = 'Guard'; fx.pipBadgeCls = 'good'; fx.pipAnim = 'crouch'; }
    else if (ev.op === 'mend') { fx.pipBadge = '+' + ev.change + ' HP'; fx.pipBadgeCls = 'good'; fx.pipAnim = 'glowup'; }
    else if (ev.op === 'focus') { fx.pipBadge = '+1 charge'; fx.pipBadgeCls = 'good'; fx.pipAnim = 'glowup'; }
    if (t.ended === 'win') fx.foeAnim = 'hurt';
  } else if (frame.phase === 'respond') {
    const hit = t.events[1];
    fx.guard = guarding;
    fx.foeAnim = 'lunge-left';
    if (hit.blockedBy) { fx.pipBadge = 'Blocked ' + hit.prevented; fx.pipBadgeCls = 'good'; fx.pipAnim = 'crouch'; }
    else { fx.pipBadge = '−' + (-hit.change); fx.pipAnim = 'hurt'; }
  }
  return fx;
}

function renderFrame() {
  const v = S.view;
  if (!v) return;
  const m = S.mission;
  const run = v.run;
  const frame = v.frames[v.index];
  if (v.index > v.seen) v.seen = v.index;
  const total = run.mission.moves.length;
  $('#turn-label').textContent = frame.phase === 'start' ? 'Ready · ' + total + ' turns' : frame.phase === 'end' ? 'Turn ' + run.finalTurn + ' of ' + total + ' · ended' : 'Turn ' + (frame.turn + 1) + ' of ' + total + ' · ' + { reveal: 'reveal', decide: 'decide', act: 'act', respond: 'respond' }[frame.phase];
  const fx = frameFx(run, frame);
  $('#arena').innerHTML = arenaHTML(run.mission, frameSnapshot(run, frame), fx);
  $('#arena').classList.toggle('still', !animate());
  const line = X.narrate(run, frame, names());
  $('#narration').textContent = line;
  $('#narration').hidden = frame.phase === 'end';

  // timeline
  for (const c of $$('.tl-cell')) {
    const i = +c.dataset.i;
    c.classList.toggle('done', i < v.index);
    c.classList.toggle('now', i === v.index);
  }
  for (const c of $$('[data-cue-turn]')) {
    const ti = +c.dataset.cueTurn;
    const rv = frameIndex(v.frames, ti, 'reveal');
    const t = run.turns[ti];
    const shown = rv <= v.seen;
    c.className = 'tl-cue' + (shown ? ' ' + t.before.cue + (t.before.shell === 'closed' ? ' closed' : '') : '');
    c.textContent = shown ? (t.before.cue === 'glow' ? 'G' : 'Q') + t.before.incomingDamage + (t.before.shell === 'closed' ? 'C' : '') : '';
  }
  const endSeen = v.seen >= v.frames.length - 1;
  for (const f of $$('.flag-wrap')) f.hidden = !endSeen;
  const tl = $('#timeline');
  if (tl) {
    tl.setAttribute('aria-valuenow', String(v.index));
    tl.setAttribute('aria-valuetext', $('#turn-label').textContent);
  }
  updateTransport();
  renderReplayCards();
  renderResult(frame);
}

function updateTransport() {
  const v = S.view;
  if (!v) return;
  const play = $('[data-act="play"]');
  if (play) {
    const atEnd = v.index >= v.frames.length - 1;
    play.innerHTML = v.playing ? icon('pause') + '<span>Pause</span>' : icon('play') + '<span>' + (atEnd ? 'Replay' : 'Play') + '</span>';
  }
  const prev = $('[data-act="prev"]');
  const next = $('[data-act="next"]');
  if (prev) prev.disabled = v.index === 0;
  if (next) next.disabled = v.index >= v.frames.length - 1;
  const sp = $('[data-act="speed"]');
  if (sp) sp.textContent = 'Speed: ' + (SPEEDS[S.store.prefs.speed] || SPEEDS[1]).label;
}

function renderReplayTop() {
  const v = S.view;
  const run = v.run;
  const n = names();
  const sameAsDraft = JSON.stringify(run.plan.rules) === JSON.stringify(draft().rules);
  $('#panel-top').innerHTML =
    '<div class="replay-banner"><p><b>Replay only.</b> This is the plan ' + esc(n.pip) + ' used in run ' + v.entry.number + (run.variantId ? ' (surprise test: ' + F(missionById(run.missionId).variant.label) + ')' : '') + '. ' +
    (sameAsDraft ? 'It matches your draft.' : 'Editing it makes a new draft; this run stays as it was.') + '</p>' +
    '<div class="row"><button type="button" class="primary" data-act="edit-run" data-fk="edit-run">Edit this plan</button>' +
    (sameAsDraft ? '' : '<button type="button" class="ghost" data-act="back-draft" data-fk="back-draft">Back to my draft</button>') +
    '<button type="button" class="ghost" data-act="hint" data-fk="hint">' + icon('bulb') + ' Hint</button><button type="button" class="ghost" data-act="code" data-fk="code">Code</button></div></div>' +
    '<p class="ask" id="ask" aria-hidden="true"></p>';
  $('#panel-foot').innerHTML = '<p class="muted small">Replay controls never change the battle. The same plan always gives the same run.</p>';
}

function renderReplayCards() {
  const v = S.view;
  const run = v.run;
  const frame = v.frames[v.index];
  const showStatus = frame.phase === 'decide' || frame.phase === 'act' || frame.phase === 'respond' || frame.phase === 'end';
  const turn = frame.turn >= 0 ? run.turns[frame.turn] : null;
  const rows = {};
  if (showStatus && turn) for (const r of turn.decision.rows) rows[r.ruleId] = r;
  const ask = $('#ask');
  if (ask) ask.textContent = frame.phase === 'reveal' && turn ? X.fill('Which card will {pip} use this turn?', names()) : '';
  $('#cards').innerHTML = run.plan.rules.map((r, i) => roCardHTML(r, i, rows[r.id])).join('') + fallbackHTML(showStatus && turn ? rows.fallback : null);
}

function renderResult(frame) {
  const box = $('#result');
  if (!box) return;
  const v = S.view;
  if (frame.phase !== 'end') {
    box.innerHTML = '';
    return;
  }
  const m = S.mission;
  const run = v.run;
  const n = names();
  const e = X.explainRun(run, n);
  const nextM = MISSIONS[m.number] || null;
  let buttons = '';
  let extra = '';
  if (e.kind === 'win') {
    if (!run.variantId) {
      buttons += '<button type="button" class="primary" data-act="save-plan">Save to notebook</button>';
      buttons += '<button type="button" data-act="surprise">Surprise test: ' + F(m.variant.label) + '</button>';
      if (nextM) buttons += '<button type="button" data-act="open" data-id="' + nextM.id + '">Next island: ' + esc(nextM.title) + ' ▶</button>';
      else buttons += '<button type="button" data-act="home">All islands</button>';
    } else {
      buttons += '<button type="button" class="primary" data-act="compare">Compare with the normal run</button>';
      buttons += '<button type="button" data-act="save-plan">Save to notebook</button>';
    }
    if (v.firstClear) extra = '<p class="celebrate">' + (nextM ? esc(nextM.title) + ' is open now.' : 'Every island is safe!') + '</p>';
  } else {
    if (e.decisive !== null) buttons += '<button type="button" class="primary" data-act="goto-turn" data-turn="' + e.decisive + '">' + icon('flag') + ' Watch turn ' + (e.decisive + 1) + ' again</button>';
    buttons += '<button type="button"' + (e.decisive === null ? ' class="primary"' : '') + ' data-act="edit-run">Try a change</button>';
    buttons += '<button type="button" data-act="hint">' + icon('bulb') + ' Hint</button>';
    if (run.variantId) buttons += '<button type="button" data-act="compare">Compare with the normal run</button>';
    extra = '<p class="question">' + F(m.question) + '</p>';
  }
  const predicted = v.entry.prediction && PREDICTIONS[v.entry.prediction] ? '<p class="predicted">You predicted: ' + F(PREDICTIONS[v.entry.prediction]) + '.</p>' : '';
  box.innerHTML = '<div class="result r-' + e.kind + '" role="status"><h3>' + esc(e.headline) + '</h3><p>' + esc(e.detail) + '</p>' + extra + predicted + '<div class="row">' + buttons + '</div></div>';
  const card = box.firstChild;
  if (card && card.scrollIntoView) {
    try { card.scrollIntoView({ block: 'nearest', behavior: animate() ? 'smooth' : 'auto' }); } catch (err) { card.scrollIntoView(false); }
  }
}

function bindTimeline() {
  const tl = $('#timeline');
  if (!tl) return;
  let dragging = false;
  const pick = (ev) => {
    const r = tl.getBoundingClientRect();
    const x = Math.max(r.left + 1, Math.min(r.right - 1, ev.clientX));
    const el = document.elementFromPoint(x, r.top + r.height / 2);
    const cell = el && el.closest ? el.closest('[data-i]') : null;
    if (cell) seek(+cell.dataset.i);
    else {
      const turnEl = el && el.closest ? el.closest('.tl-turn') : null;
      const c = turnEl ? turnEl.querySelector('[data-i]') : null;
      if (c) seek(+c.dataset.i);
    }
  };
  tl.addEventListener('pointerdown', (ev) => {
    dragging = true;
    setPlaying(false);
    if (tl.setPointerCapture) try { tl.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    pick(ev);
    ev.preventDefault();
  });
  tl.addEventListener('pointermove', (ev) => { if (dragging) pick(ev); });
  const end = () => { dragging = false; };
  tl.addEventListener('pointerup', end);
  tl.addEventListener('pointercancel', end);
  tl.addEventListener('keydown', (ev) => {
    const v = S.view;
    if (!v) return;
    let handled = true;
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') seek(v.index - 1);
    else if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') seek(v.index + 1);
    else if (ev.key === 'Home') seek(0);
    else if (ev.key === 'End') seek(v.frames.length - 1);
    else handled = false;
    if (handled) { setPlaying(false); ev.preventDefault(); }
  });
}

function editRunPlan() {
  const v = S.view;
  if (!v) return;
  const runPlan = v.run.plan;
  const d = draft();
  const same = JSON.stringify(runPlan.rules) === JSON.stringify(d.rules);
  stopPlayback();
  S.mode = 'plan';
  S.view = null;
  if (!same) {
    // keep the plan's own cards; only what this island understands
    const a = adaptPlan(runPlan, S.mission, () => newId('r'));
    const stack = undoStack();
    stack.push(JSON.stringify(d));
    d.rules = a.plan.rules;
    if (runPlan.name) d.name = runPlan.name;
    d.revision = (d.revision || 1) + 1;
    delete d.carriedFrom;
    persist();
    toast('Copied that plan into your draft. Undo brings the old draft back.');
  }
  renderMission();
  const first = $('#cards .slot');
  if (first) first.focus();
}

// ---- hints --------------------------------------------------------------------------------------

function latestEntry() {
  if (S.view) return S.view.entry;
  const ms = missionState(S.store, S.mission.id);
  return ms.runs[0] || null;
}

function keyTurn(run) {
  const d = X.decisiveTurn(run);
  if (d !== null) return d;
  let best = -1;
  let at = 0;
  run.turns.forEach((t, i) => { if (t.before.incomingDamage > best) { best = t.before.incomingDamage; at = i; } });
  return at;
}

function openHints() {
  const m = S.mission;
  const ms = missionState(S.store, m.id);
  const n = names();
  const level = ms.hintLevel || 0;
  const h = m.hints;
  const items = [];
  if (level >= 1) items.push('<li><b>Watch.</b> ' + F(h.watch) + '</li>');
  if (level >= 2) {
    const e = latestEntry();
    if (e) {
      const ti = keyTurn(e.run);
      const t = e.run.turns[ti];
      const rule = X.ruleById(e.run.plan, t.decision.ruleId);
      items.push('<li><b>Look closer.</b> In run ' + e.number + ', turn ' + (ti + 1) + ': ' + esc(X.cueText(t.before).toLowerCase()) + ', ' + t.before.incomingDamage + ' damage coming' + (t.before.shell === 'closed' ? ', shell closed' : '') + '. ' + esc(n.pip) + ' had ' + t.before.pipHP + ' HP and used “' + esc(X.ruleText(rule, n)) + '”. <button type="button" class="link" data-act="hint-show" data-run="' + e.id + '" data-turn="' + ti + '">Show me</button></li>');
    } else {
      items.push('<li><b>Look closer.</b> Run your plan first. Then this hint can point at the turn that mattered.</li>');
    }
  }
  if (level >= 3) {
    items.push('<li><b>Two ideas to test.</b><ul class="ideas">' + h.ideas.map((idea, k) => '<li>' + (k ? 'B' : 'A') + '. ' + F(idea.text) + ' <button type="button" class="link" data-act="try-idea" data-k="' + k + '">Try this</button></li>').join('') + '</ul></li>');
  }
  if (level >= 4) {
    items.push('<li><b>A plan that works.</b><ol class="worked">' + m.reference.rules.map((r) => '<li>' + esc(X.ruleText(r, n)) + '</li>').join('') + '<li>Otherwise, Strike</li></ol><p>' + F(h.why) + '</p><p class="muted">' + F(h.variation) + '</p><button type="button" data-act="use-worked">Use this plan</button></li>');
  }
  openSheet(
    sheetHead('Hints for ' + esc(m.title)) +
    (items.length ? '<ol class="hint-ladder">' + items.join('') + '</ol>' : '<p class="lead">Stuck, or just curious? Hints come one at a time, and you choose when to see the next.</p>') +
    '<div class="sheet-foot">' + (level < 4 ? '<button type="button" class="primary" data-act="hint-more" autofocus>' + (level ? 'Show another hint' : 'Show a hint') + '</button>' : '') + '<button type="button" class="ghost" data-act="sheet-close">Close</button></div>',
    { wide: true },
  );
}

function applyRules(rules, name) {
  if (S.mode === 'replay') {
    stopPlayback();
    S.mode = 'plan';
    S.view = null;
  }
  editDraft((d) => {
    d.rules = rules.map((r) => Object.assign(clone(r), { id: newId('r') }));
    if (name) d.name = name;
    delete d.carriedFrom;
  });
  renderMission();
}

// ---- naming -------------------------------------------------------------------------------------

function nameSheet(title, value, ideas, act, note) {
  openSheet(
    sheetHead(title) +
    (note ? '<p class="muted">' + note + '</p>' : '') +
    '<form class="name-form" data-form="' + act + '"><input id="name-input" type="text" maxlength="24" autocomplete="off" autocapitalize="words" spellcheck="false" value="' + esc(value) + '" aria-label="Name"></form>' +
    '<div class="chips">' + ideas.map((x) => '<button type="button" class="chip" data-act="name-idea" data-v="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' +
    '<div class="sheet-foot"><button type="button" class="ghost" data-act="sheet-close">Cancel</button><button type="button" class="primary" data-act="' + act + '">Save</button></div>',
  );
}

function savePlanToNotebook(name) {
  const v = S.view;
  const m = S.mission;
  const plan = clone(v ? v.run.plan : draft());
  plan.id = newId('plan');
  plan.name = name;
  S.store.notebook.unshift({ id: newId('nb'), name, missionId: m.id, createdAt: Date.now(), plan, tiny: v ? X.tinyReplay(v.run) : null });
  const d = draft();
  if (v && JSON.stringify(v.run.plan.rules) === JSON.stringify(d.rules)) d.name = name;
  persist();
  closeSheet();
  toast('Saved “' + name + '” in the field notebook.');
  if (S.mode !== 'replay') renderPanel();
}

// ---- compare ------------------------------------------------------------------------------------

function openCompare() {
  const m = S.mission;
  const ms = missionState(S.store, m.id);
  if (ms.runs.length < 2) {
    toast('Run a second plan here first, then compare the two.');
    return;
  }
  let b = S.view ? S.view.entry : ms.runs[0];
  let a = null;
  if (b.variantId) {
    for (const e of ms.runs) if (!e.variantId && JSON.stringify(e.run.plan.rules) === JSON.stringify(b.run.plan.rules)) { a = e; break; }
  }
  if (!a) for (const e of ms.runs) if (e.id !== b.id && JSON.stringify(e.run.plan.rules) !== JSON.stringify(b.run.plan.rules)) { a = e; break; }
  if (!a) for (const e of ms.runs) if (e.id !== b.id) { a = e; break; }
  if (a.createdAt > b.createdAt) { const t = a; a = b; b = t; }
  stopPlayback();
  S.cmp = { a: a.id, b: b.id };
  show('compare');
  renderCompare();
}

function cellHTML(t, run, side, ti) {
  const n = names();
  if (!t) return '<td class="ended">Run ended</td>';
  const rule = X.ruleById(run.plan, t.decision.ruleId);
  const idx = run.plan.rules.indexOf(rule);
  return (
    '<td><div class="c-cue ' + t.before.cue + '">' + icon(t.before.cue) + ' ' + X.cueText(t.before) + ' · ' + t.before.incomingDamage + (t.before.shell === 'closed' ? ' · shell closed' : '') + '</div>' +
    '<div class="c-act act-' + t.decision.action + '">' + icon(t.decision.action) + '<b>' + X.actionLabel(t.decision.action) + '</b><span class="small">' + (idx >= 0 ? 'card ' + (idx + 1) : 'otherwise') + '</span></div>' +
    '<div class="c-hp">' + esc(n.pip) + ' ' + t.after.pipHP + ' HP · ' + esc(n.foe) + ' ' + t.after.foeHP + ' HP' + (t.ended ? ' · <b>' + (t.ended === 'win' ? 'rescued' : t.ended === 'lose' ? 'knocked over' : 'time up') + '</b>' : '') + '</div>' +
    '<button type="button" class="link" data-act="cmp-watch" data-side="' + side + '" data-turn="' + ti + '">Watch this turn</button></td>'
  );
}

function renderCompare() {
  const m = S.mission;
  const ms = missionState(S.store, m.id);
  const n = names();
  const A = ms.runs.filter((e) => e.id === S.cmp.a)[0];
  const B = ms.runs.filter((e) => e.id === S.cmp.b)[0];
  if (!A || !B) return;
  $('#cmp-sub').textContent = m.title;
  const al = alignRuns(A.run, B.run);
  const opt = (sel) => ms.runs.map((e) => '<option value="' + e.id + '"' + (e.id === sel ? ' selected' : '') + '>' + esc(runLabel(e)) + '</option>').join('');
  const planList = (e) => '<ol class="mini-plan">' + e.run.plan.rules.map((r) => '<li>' + esc(X.ruleText(r, n)) + '</li>').join('') + '<li>Otherwise, Strike</li></ol>';
  const summary = (e) => outcomeMark(e.run.outcome) + esc(X.explainRun(e.run, n).headline);
  let rows = '';
  al.rows.forEach((r, i) => {
    rows += '<tr class="' + (i === al.firstDiff ? 'first-diff' : r.differs ? 'differs' : '') + '"><th scope="row">' + r.turn + (i === al.firstDiff ? '<span class="diff-tag">First different choice</span>' : '') + '</th>' + cellHTML(r.a, A.run, 'a', i) + cellHTML(r.b, B.run, 'b', i) + '</tr>';
  });
  const pinned = A.pinned && B.pinned;
  $('#cmp-body').innerHTML =
    '<div class="cmp-pick"><label>Run A <select data-act="cmp-a">' + opt(A.id) + '</select></label><label>Run B <select data-act="cmp-b">' + opt(B.id) + '</select></label>' +
    '<button type="button" class="ghost" data-act="cmp-pin">' + (pinned ? 'Pinned ✓' : 'Pin these two runs') + '</button></div>' +
    '<div class="cmp-plans"><div><h3>Run A</h3><p>' + summary(A) + '</p>' + planList(A) + '</div><div><h3>Run B</h3><p>' + summary(B) + '</p>' + planList(B) + '</div></div>' +
    '<p class="lead">' + (al.firstDiff >= 0 && JSON.stringify(A.run.plan.rules) === JSON.stringify(B.run.plan.rules) ? 'Same plan, different moves from ' + esc(n.foe) + '. ' + esc(n.pip) + ' first chooses differently on <b>turn ' + (al.firstDiff + 1) + '</b>, because the cue was different.' : al.firstDiff >= 0 ? 'The plans first choose differently on <b>turn ' + (al.firstDiff + 1) + '</b>. Everything after that follows from it.' : A.run.outcome === B.run.outcome && A.run.finalTurn === B.run.finalTurn ? 'Both runs made the same choices every turn.' : 'Same choices on every shared turn; one run went on longer.') + '</p>' +
    '<table class="cmp-table"><thead><tr><th scope="col">Turn</th><th scope="col">Run A</th><th scope="col">Run B</th></tr></thead><tbody>' + rows + '</tbody></table>';
}

// ---- notebook -----------------------------------------------------------------------------------

function openNotebook() {
  stopPlayback();
  S.nbFrom = S.screen === 'notebook' ? S.nbFrom : S.screen;
  show('notebook');
  renderNotebook();
}

function tinyHTML(tiny) {
  if (!tiny) return '';
  return '<div class="tiny" aria-label="Tiny replay">' + tiny.actions.map((a, i) => '<span class="tiny-turn act-' + a + '" title="Turn ' + (i + 1) + ': ' + X.actionLabel(a) + '">' + icon(a) + '</span>').join('') + '<span class="tiny-end">' + outcomeMark(tiny.outcome) + (tiny.outcome === 'win' ? 'turn ' + tiny.finalTurn : tiny.outcome) + '</span></div>';
}

function renderNotebook() {
  const n = names();
  const here = S.nbFrom === 'mission' && S.mission ? S.mission : null;
  const plans = S.store.notebook;
  const list = plans.length
    ? plans.map((e) => {
        const from = e.missionId ? missionById(e.missionId) : null;
        return (
          '<article class="nb-plan"><h3>' + esc(e.name) + '</h3><p class="small">' + (from ? 'Saved on ' + esc(from.title) : 'Restored from a backup') + (e.restored ? ' · restored' : '') + '</p>' +
          '<ol class="mini-plan">' + e.plan.rules.map((r) => '<li>' + esc(X.ruleText(r, n)) + '</li>').join('') + '<li>Otherwise, Strike</li></ol>' + tinyHTML(e.tiny) +
          '<div class="row">' + (here ? '<button type="button" class="primary" data-act="nb-use" data-id="' + e.id + '">Use on ' + esc(here.title) + '</button>' : '') +
          '<button type="button" class="ghost" data-act="nb-rename" data-id="' + e.id + '">Rename</button><button type="button" class="ghost" data-act="nb-delete" data-id="' + e.id + '">Delete</button></div></article>'
        );
      }).join('')
    : '<p class="muted">No saved plans yet. Rescue an island, then tap “Save to notebook” to keep the plan with a name.</p>';
  const islands = MISSIONS.map((m) => {
    const ms = missionState(S.store, m.id);
    return '<li>' + outcomeMark(ms.cleared ? 'win' : 'timeout') + '<b>' + m.number + '. ' + esc(m.title) + '</b> <span class="muted">' + (ms.cleared ? 'rescued' + (ms.bestTurn ? ', best turn ' + ms.bestTurn : '') + (ms.surprise === 'win' ? ', surprise test passed' : '') : isUnlocked(m) ? 'open' : 'locked') + '</span></li>';
  }).join('');
  $('#nb-body').innerHTML =
    '<section><h2>Saved plans</h2><div class="nb-list">' + list + '</div></section>' +
    '<section><h2>Islands</h2><ul class="nb-islands">' + islands + '</ul></section>' +
    '<section><h2>Backup</h2><p>Plans are kept in this browser on this device. A backup file keeps them safe and moves them to another device.</p>' +
    '<div class="row"><button type="button" data-act="backup">Save a backup file</button><button type="button" data-act="restore">Restore from a file</button><input type="file" id="restore-file" accept="application/json,.json" hidden></div>' +
    (S.notSaved ? '<p class="warn">This session is not being saved on this device (storage is turned off or full). Save a backup file before closing.</p>' : '') + '</section>' +
    '<section><h2>Start over</h2><p class="muted">Clears islands, plans and runs on this device. Save a backup first if you might want them back.</p><button type="button" class="danger" data-act="reset">Clear everything</button></section>';
}

function backup() {
  const text = makeBackup(S.store, Date.now());
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'creature-strategy-lab-backup.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

function restoreFrom(file) {
  if (!file) return;
  if (file.size > 2000000) { toast('That file is too big to be a notebook backup.'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    const r = readBackup(String(reader.result), MISSIONS.map((m) => m.id));
    if (!r.ok) {
      toast(r.error + ' Nothing was changed.');
      return;
    }
    const added = mergeBackup(S.store, r.data, () => newId('nb'), Date.now());
    persist();
    renderNotebook();
    toast('Restored ' + added + (added === 1 ? ' plan' : ' plans') + ' and island progress.');
  };
  reader.onerror = () => toast('Couldn’t read that file. Nothing was changed.');
  reader.readAsText(file);
}

// ---- help ---------------------------------------------------------------------------------------

function openHelp() {
  const n = names();
  const acts = ['strike', 'guard', 'mend', 'focus', 'blast'];
  openSheet(
    sheetHead('How it works') +
    '<ol class="loop"><li><b>Plan.</b> ' + F('Write cards for {pip}: IF something is true, do a move.') + '</li><li><b>Predict.</b> Say what you think will happen.</li><li><b>Run.</b> The plan is locked and the battle plays on its own.</li><li><b>Replay.</b> Step through, scrub back, and find the turn that mattered.</li><li><b>Change one thing.</b> Then run again and compare the two runs.</li></ol>' +
    '<h3>How ' + esc(n.pip) + ' decides</h3><p>' + F('At the start of every turn, {pip} reads the cards from the top. The first card that fits, and whose move {pip} can use right now, is the one used. Cards below it aren’t checked. If no card is used: Otherwise, Strike.') + '</p>' +
    '<h3>A turn</h3><ol><li>The ram shows its move: are the horns glowing? Is the shell closed?</li><li>' + F('{pip} reads the cards and picks one move.') + '</li><li>' + F('{pip} acts. If the ram reaches 0 HP, {pip} wins straight away.') + '</li><li>' + F('The ram hits back, unless {pip} guarded.') + '</li></ol>' +
    '<h3>Moves</h3><dl class="moves">' + acts.map((a) => '<dt>' + icon(a) + ' ' + X.actionLabel(a) + '</dt><dd>' + F(X.ACTION_INFO[a].desc) + '</dd>').join('') + '</dl>' +
    '<h3>Playing together</h3><p>' + F('One person predicts what {pip} will do while the other arranges the cards. Swap after the replay. Anyone can slow the replay down; it never changes what happens.') + '</p>' +
    '<h3>Sound</h3><p>' + F('The music and sounds are made by this page as you play: calm music while you plan, a steadier beat in the replay, and a sound for every move {pip} makes. Turn them off on the islands page, or with the speaker button at the top.') + '</p>' +
    '<h3>Keys</h3><p class="muted">← → step the replay · Space play or pause · Ctrl/⌘ Z undo · Tab and Enter work everywhere.</p>',
    { wide: true },
  );
}

// ---- events -------------------------------------------------------------------------------------

function handle(act, el, ev) {
  const m = S.mission;
  const i = el.dataset.i !== undefined ? +el.dataset.i : -1;
  switch (act) {
    // navigation
    case 'open': closeSheetIfOpen(); openMission(el.dataset.id); break;
    case 'home': closeSheetIfOpen(); stopPlayback(); S.view = null; S.mode = 'plan'; document.title = 'Creature Strategy Lab'; show('home'); renderHome(); break;
    case 'notebook': openNotebook(); break;
    case 'notebook-back':
      if (S.nbFrom === 'mission' && S.mission) { show('mission'); renderMission(); }
      else { show('home'); renderHome(); }
      break;
    case 'help': openHelp(); break;
    case 'sheet-close': closeSheet(); break;
    case 'screen-colour': setEink(false); break;
    case 'screen-eink': setEink(true); break;
    case 'pref-predict': S.store.prefs.predict = el.checked; persist(); break;
    case 'pref-music': S.store.prefs.music = !musicOn(); persist(); syncSound(); break;
    case 'pref-sfx': S.store.prefs.sfx = !sfxOn(); persist(); syncSound(); sound.sfx('select'); break;
    case 'sound': {
      const on = !(musicOn() || sfxOn());
      S.store.prefs.music = on;
      S.store.prefs.sfx = on;
      persist();
      syncSound();
      sound.sfx('select');
      break;
    }
    case 'rename-pip': nameSheet('Name your companion', S.store.companion, NAME_IDEAS, 'rename-pip-save', 'Every card and replay will use this name.'); break;
    case 'rename-pip-save': {
      S.store.companion = cleanName($('#name-input').value, S.store.companion);
      persist();
      closeSheet();
      renderHome();
      break;
    }
    case 'name-idea': $('#name-input').value = el.dataset.v; $('#name-input').focus(); break;

    // editing
    case 'add-card': {
      if (draft().rules.length >= m.ruleLimit) break;
      const tpl = m.cardTemplate;
      const id = newId('r');
      editDraft((d) => { d.rules.push({ id, checks: [null], join: null, action: tpl ? tpl.action : null }); });
      restoreFocus('c0-' + id);
      break;
    }
    case 'card-up':
    case 'card-down': {
      const j = act === 'card-up' ? i - 1 : i + 1;
      const id = draft().rules[i].id;
      editDraft((d) => { const t = d.rules[i]; d.rules[i] = d.rules[j]; d.rules[j] = t; });
      restoreFocus((act === 'card-up' ? 'up-' : 'dn-') + id);
      if (document.activeElement && document.activeElement.disabled !== false) restoreFocus((act === 'card-up' ? 'dn-' : 'up-') + id);
      break;
    }
    case 'card-del': editDraft((d) => { d.rules.splice(i, 1); }); restoreFocus('add-card'); break;
    case 'add-join': {
      editDraft((d) => { d.rules[i].checks.push(null); d.rules[i].join = 'and'; });
      openCheckPicker(i, 1);
      break;
    }
    case 'toggle-join': editDraft((d) => { d.rules[i].join = d.rules[i].join === 'or' ? 'and' : 'or'; }); break;
    case 'del-check': {
      const ri = S.picker ? S.picker.i : i;
      closeSheet();
      editDraft((d) => { d.rules[ri].checks.splice(1, 1); d.rules[ri].join = null; });
      break;
    }
    case 'pick-check': openCheckPicker(i, +el.dataset.k); break;
    case 'pick-action': openActionPicker(i); break;
    case 'pick-cue': setCheck({ kind: 'cue', value: el.dataset.v }); break;
    case 'pick-shell': setCheck({ kind: 'shell', value: el.dataset.v }); break;
    case 'pick-kind': {
      const dflt = defaultNumeric(el.dataset.v, m);
      S.picker.step = 'number';
      S.picker.kind = el.dataset.v;
      S.picker.op = dflt.op;
      S.picker.value = dflt.value;
      renderCheckPicker();
      break;
    }
    case 'pick-op': S.picker.op = el.dataset.v; renderCheckPicker(); restoreSheetFocus('[data-act="pick-op"][data-v="' + el.dataset.v + '"]'); break;
    case 'num-dec':
    case 'num-inc': {
      const r = numericRange(S.picker.kind, m);
      S.picker.value = Math.max(r.min, Math.min(r.max, S.picker.value + (act === 'num-inc' ? 1 : -1)));
      renderCheckPicker();
      restoreSheetFocus('[data-act="' + act + '"]');
      break;
    }
    case 'picker-back': S.picker.step = 'kind'; renderCheckPicker(); break;
    case 'picker-done': setCheck({ kind: S.picker.kind, op: S.picker.op, value: S.picker.value }); break;
    case 'pick-act': {
      const p = S.picker;
      editDraft((d) => { d.rules[p.i].action = el.dataset.v; });
      const fk = 'a-' + draft().rules[p.i].id;
      closeSheet();
      restoreFocus(fk);
      break;
    }
    case 'undo': undo(); break;
    case 'rename-plan': nameSheet('Name this plan', draft().name || 'My plan', PLAN_IDEAS, 'rename-plan-save'); break;
    case 'rename-plan-save': {
      const name = cleanName($('#name-input').value, draft().name || 'My plan');
      closeSheet();
      editDraft((d) => { d.name = name; });
      break;
    }
    case 'code': {
      const plan = S.view ? S.view.run.plan : draft();
      openSheet(sheetHead('The plan as code') + '<p class="muted">The same cards, written the way a programmer would. Read-only: change the cards to change this.</p><pre class="code">' + esc(X.planToCode(plan)) + '</pre>', { wide: true });
      break;
    }

    // running and replay
    case 'run': tryRun(); break;
    case 'predict': {
      const variant = S.picker && S.picker.variant;
      closeSheet();
      startRun(el.dataset.v || null, variant);
      break;
    }
    case 'surprise': openPredict(true); break;
    case 'view-run': {
      const f = findRun(el.dataset.run);
      if (f) openReplay(f.entry, buildFrames(f.entry.run).length - 1, false);
      break;
    }
    case 'prev': setPlaying(false); seek(S.view.index - 1); break;
    case 'next': setPlaying(false); seek(S.view.index + 1); break;
    case 'play': setPlaying(!S.view.playing); break;
    case 'speed': S.store.prefs.speed = ((S.store.prefs.speed || 0) + 1) % SPEEDS.length; persist(); updateTransport(); if (S.view.playing) setPlaying(true); break;
    case 'goto-turn': setPlaying(false); seek(frameIndex(S.view.frames, +el.dataset.turn, 'reveal')); break;
    case 'edit-run': closeSheetIfOpen(); editRunPlan(); break;
    case 'back-draft': leaveReplay(); break;
    case 'compare': openCompare(); break;
    case 'compare-back': show('mission'); renderMission(); break;
    case 'cmp-pin': {
      const ms = missionState(S.store, m.id);
      for (const e of ms.runs) if (e.id === S.cmp.a || e.id === S.cmp.b) e.pinned = true;
      persist();
      renderCompare();
      toast('Pinned. These two runs won’t be tidied away.');
      break;
    }
    case 'cmp-watch': {
      const f = findRun(el.dataset.side === 'a' ? S.cmp.a : S.cmp.b);
      if (f) openReplay(f.entry, frameIndex(buildFrames(f.entry.run), +el.dataset.turn, 'reveal'), false);
      break;
    }

    // hints and saving
    case 'hint': openHints(); break;
    case 'hint-more': {
      const ms = missionState(S.store, m.id);
      ms.hintLevel = Math.min(4, (ms.hintLevel || 0) + 1);
      persist();
      openHints();
      const last = $$('.hint-ladder > li');
      if (last.length) last[last.length - 1].scrollIntoView({ block: 'nearest' });
      break;
    }
    case 'hint-show': {
      const f = findRun(el.dataset.run);
      closeSheet();
      if (f) openReplay(f.entry, frameIndex(buildFrames(f.entry.run), +el.dataset.turn, 'reveal'), false);
      break;
    }
    case 'try-idea': {
      const idea = m.hints.ideas[+el.dataset.k];
      closeSheet();
      applyRules(idea.plan, null);
      toast('Idea ' + (+el.dataset.k ? 'B' : 'A') + ' is in your draft. Undo brings your old plan back.');
      break;
    }
    case 'use-worked': closeSheet(); applyRules(m.reference.rules, m.reference.name); toast('The worked plan is in your draft. Try changing one thing.'); break;
    case 'save-plan': {
      const plan = S.view ? S.view.run.plan : draft();
      const suggestion = plan.name && plan.name !== 'My plan' ? plan.name : m.reference.name;
      nameSheet('Save this plan', suggestion, PLAN_IDEAS.indexOf(m.reference.name) === -1 ? [m.reference.name].concat(PLAN_IDEAS) : PLAN_IDEAS, 'save-plan-go', 'Give it a name so you can use it on another island.');
      break;
    }
    case 'save-plan-go': savePlanToNotebook(cleanName($('#name-input').value, 'My plan')); break;

    // notebook
    case 'nb-use': {
      const e = S.store.notebook.filter((x) => x.id === el.dataset.id)[0];
      if (!e || !S.mission) break;
      const a = adaptPlan(e.plan, S.mission, () => newId('r'));
      show('mission');
      S.mode = 'plan';
      S.view = null;
      editDraft((d) => { d.rules = a.plan.rules; d.name = e.name; delete d.carriedFrom; });
      renderMission();
      toast('Loaded “' + e.name + '”.' + (a.dropped ? ' ' + a.dropped + (a.dropped === 1 ? ' card doesn’t' : ' cards don’t') + ' work on this island and ' + (a.dropped === 1 ? 'was' : 'were') + ' left out.' : ''));
      break;
    }
    case 'nb-rename': {
      const e = S.store.notebook.filter((x) => x.id === el.dataset.id)[0];
      if (!e) break;
      S.picker = { nb: e.id };
      nameSheet('Rename plan', e.name, PLAN_IDEAS, 'nb-rename-save');
      break;
    }
    case 'nb-rename-save': {
      const e = S.store.notebook.filter((x) => x.id === S.picker.nb)[0];
      if (e) e.name = cleanName($('#name-input').value, e.name);
      persist();
      closeSheet();
      renderNotebook();
      break;
    }
    case 'nb-delete': {
      const e = S.store.notebook.filter((x) => x.id === el.dataset.id)[0];
      if (!e) break;
      S.picker = { nb: e.id };
      openSheet(sheetHead('Delete “' + esc(e.name) + '”?') + '<p>The plan is removed from the notebook. Islands you rescued stay rescued.</p><div class="sheet-foot"><button type="button" class="ghost" data-act="sheet-close" autofocus>Keep it</button><button type="button" class="danger" data-act="nb-delete-go">Delete</button></div>');
      break;
    }
    case 'nb-delete-go': S.store.notebook = S.store.notebook.filter((x) => x.id !== S.picker.nb); persist(); closeSheet(); renderNotebook(); break;
    case 'backup': backup(); break;
    case 'restore': $('#restore-file').click(); break;
    case 'reset':
      openSheet(sheetHead('Clear everything?') + '<p>Every island, plan, run and name on this device will be cleared. This can’t be undone, unless you have a backup file.</p><div class="sheet-foot"><button type="button" class="ghost" data-act="sheet-close" autofocus>Keep everything</button><button type="button" class="danger" data-act="reset-go">Clear everything</button></div>');
      break;
    case 'reset-go': {
      const keep = S.store.prefs;
      S.store = defaultStore();
      S.store.prefs.eink = keep.eink;
      S.store.prefs.music = keep.music;
      S.store.prefs.sfx = keep.sfx;
      S.undo = {};
      S.mission = null;
      persist();
      closeSheet();
      show('home');
      renderHome();
      toast('Cleared. A fresh start.');
      break;
    }
    default:
      break;
  }
  if (ev) ev.preventDefault();
}

function closeSheetIfOpen() {
  if (S.sheetOpen) closeSheet();
}

function restoreSheetFocus(sel) {
  const el = $('.sheet-box ' + sel);
  if (el && !el.disabled) el.focus();
}

function setEink(on) {
  S.store.prefs.eink = on;
  document.body.classList.toggle('eink', on);
  persist();
  if (S.screen === 'home') renderHome();
  else if (S.screen === 'mission') renderMission();
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest ? ev.target.closest('[data-act]') : null;
  if (!el || el.disabled) return;
  if (el.tagName === 'SELECT') return;
  if (el.tagName === 'INPUT' && el.type === 'checkbox') {
    handle(el.dataset.act, el, null);
    return;
  }
  if (ACT_SFX[el.dataset.act]) sound.sfx(ACT_SFX[el.dataset.act]);
  handle(el.dataset.act, el, ev);
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.id === 'restore-file') {
    restoreFrom(el.files && el.files[0]);
    el.value = '';
    return;
  }
  if (el.dataset && (el.dataset.act === 'cmp-a' || el.dataset.act === 'cmp-b')) {
    S.cmp[el.dataset.act === 'cmp-a' ? 'a' : 'b'] = el.value;
    renderCompare();
  }
});

document.addEventListener('submit', (ev) => {
  const form = ev.target;
  if (form.dataset && form.dataset.form) {
    ev.preventDefault();
    handle(form.dataset.form, form, null);
  }
});

$('#sheet').addEventListener('click', (ev) => {
  if (ev.target.id === 'sheet') closeSheet();
});

document.addEventListener('keydown', (ev) => {
  if (S.sheetOpen) {
    if (ev.key === 'Escape') { closeSheet(); ev.preventDefault(); return; }
    if (ev.key === 'Tab') {
      const items = $$('.sheet-box button:not([disabled]), .sheet-box input, .sheet-box select');
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (ev.shiftKey && document.activeElement === first) { last.focus(); ev.preventDefault(); }
      else if (!ev.shiftKey && document.activeElement === last) { first.focus(); ev.preventDefault(); }
    }
    return;
  }
  if (S.screen !== 'mission') return;
  const tag = ev.target && ev.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if ((ev.metaKey || ev.ctrlKey) && (ev.key === 'z' || ev.key === 'Z')) {
    if (S.mode === 'plan') { undo(); ev.preventDefault(); }
    return;
  }
  if (S.mode !== 'replay' || !S.view) return;
  if (ev.target && ev.target.id === 'timeline') return;
  if (ev.key === 'ArrowLeft') { setPlaying(false); seek(S.view.index - 1); ev.preventDefault(); }
  else if (ev.key === 'ArrowRight') { setPlaying(false); seek(S.view.index + 1); ev.preventDefault(); }
  else if (ev.key === ' ' && (tag === 'BODY' || tag === undefined)) { setPlaying(!S.view.playing); ev.preventDefault(); }
});

// Pause playback when the page is hidden; e-ink and slow devices may skip frames but never turns.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && S.view && S.view.playing) setPlaying(false);
});

// ---- start --------------------------------------------------------------------------------------

document.body.classList.toggle('eink', resolveEink());
persist();
renderHome();
sound.install();
syncSound();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
