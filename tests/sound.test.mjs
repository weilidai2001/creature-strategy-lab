import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRACKS, STINGERS, compileTrack, parsePart, midi, freq, instrumentOf } from '../js/tracks.js';
import { SFX, INSTRUMENTS } from '../js/sound.js';
import { ACTIONS, CUES } from '../js/engine.js';

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const PITCH = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const all = Object.assign({}, TRACKS, STINGERS);

test('notes: A4 is 440 Hz and the names count semitones', () => {
  assert.equal(freq('A4'), 440);
  assert.equal(midi('C4'), 60);
  assert.equal(midi('Bb3'), midi('A#3'));
  assert.equal(midi('F#4') - midi('F4'), 1);
  assert.throws(() => midi('H2'));
});

test('parts: lengths add up, rests and drums parse', () => {
  const p = parsePart(['C4:2 - E4+G4:5', 'x o:3 -:4']);
  assert.deepEqual(p.barLengths, [8, 8]);
  assert.equal(p.events.length, 4);
  assert.deepEqual(p.events[1].notes, ['E4', 'G4']);
  assert.equal(p.events[3].vel, 0.55);
  assert.throws(() => parsePart(['C4:0']));
});

test('every track: all parts the same length, every bar a full 4/4 bar', () => {
  for (const id of Object.keys(TRACKS)) {
    const t = TRACKS[id];
    const c = compileTrack(t);
    assert.ok(c.duration > 30, id + ' should loop no sooner than every 30 s');
    for (const name of Object.keys(t.parts)) {
      parsePart(t.parts[name]).barLengths.forEach((len, bar) => assert.equal(len, 8, id + ' ' + name + ' bar ' + (bar + 1)));
    }
  }
  for (const id of Object.keys(STINGERS)) assert.ok(compileTrack(STINGERS[id]).duration <= 3, id + ' is short');
});

test('every note is in its track’s key, and in a range its instrument can play', () => {
  const range = { lead: ['F#4', 'E6'], flute: ['A4', 'A5'], bell: ['A3', 'G6'], bass: ['E2', 'C4'], pad: ['E3', 'F4'] };
  for (const id of Object.keys(all)) {
    const t = all[id];
    const key = t.key.split(' ').map((n) => PITCH[n]);
    for (const name of Object.keys(t.parts)) {
      const inst = instrumentOf(name);
      for (const e of parsePart(t.parts[name]).events) {
        for (const n of e.notes) {
          assert.ok(key.indexOf(midi(n) % 12) !== -1, id + ' ' + name + ': ' + n + ' is not in ' + t.key);
          const r = range[inst];
          if (r) assert.ok(midi(n) >= midi(r[0]) && midi(n) <= midi(r[1]), id + ' ' + name + ': ' + n + ' is out of range');
        }
      }
    }
  }
});

test('every part has an instrument', () => {
  for (const id of Object.keys(all)) for (const name of Object.keys(all[id].parts)) assert.ok(INSTRUMENTS[instrumentOf(name)], id + ': no instrument ' + name);
});

test('every sound the game asks for exists', () => {
  const asked = new Set();
  // The first argument of every sound.sfx(...) call: its names, not the values it compares with.
  for (const call of app.matchAll(/sound\.sfx\(([^,)]*)/g)) {
    for (const m of call[1].matchAll(/(?<!===\s)'([A-Za-z]+)'/g)) asked.add(m[1]);
  }
  const table = /const ACT_SFX = \{([\s\S]*?)\n\};/.exec(app)[1];
  for (const m of table.matchAll(/:\s*'([A-Za-z]+)'/g)) asked.add(m[1]);
  // The replay plays each move and each cue by name.
  for (const a of ACTIONS) asked.add(a);
  for (const c of CUES) asked.add(c);
  assert.ok(asked.size > 20);
  for (const name of asked) assert.ok(SFX[name], 'no sound effect called ' + name);
  for (const m of app.matchAll(/'(win|rescue|lose)'/g)) assert.ok(STINGERS[m[1]], 'no jingle ' + m[1]);
});

test('every button with a sound is a real action', () => {
  const table = /const ACT_SFX = \{([\s\S]*?)\n\};/.exec(app)[1];
  const cases = new Set();
  for (const m of app.matchAll(/case '([a-z-]+)'/g)) cases.add(m[1]);
  for (const m of table.matchAll(/'?([a-z-]+)'?:\s*'/g)) assert.ok(cases.has(m[1]), m[1] + ' is not an action');
});
