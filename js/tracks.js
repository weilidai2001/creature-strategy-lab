// The music, written out like sheet music and played by js/sound.js. It is all original,
// composed for this game, so there is nothing to license or credit.
//
// One string per bar. A token is NOTE:LENGTH in steps (a step is an eighth note unless a track
// says otherwise), so D5:2 is a quarter note; a chord joins notes with + (G3+B3+D4:8); - is a
// rest; in drum parts x is a hit and o a soft one. A token without :LENGTH lasts one step.
// Every part of a track has the same length, and every note is in the track's key:
// tests/sound.test.mjs checks both.

const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midi(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) throw new Error('Not a note: ' + name);
  return 12 * (+m[3] + 1) + LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

export function freq(name) {
  return 440 * Math.pow(2, (midi(name) - 69) / 12);
}

export function parsePart(bars) {
  const events = [];
  const barLengths = [];
  let at = 0;
  for (const bar of bars) {
    let len = 0;
    for (const token of bar.trim().split(/\s+/)) {
      const parts = token.split(':');
      const what = parts[0];
      const n = parts.length > 1 ? +parts[1] : 1;
      if (!(n > 0) || Math.floor(n) !== n) throw new Error('Bad length in ' + token);
      if (what === 'x' || what === 'o') events.push({ at, len: n, vel: what === 'x' ? 1 : 0.55, notes: [] });
      else if (what !== '-') events.push({ at, len: n, vel: 1, notes: what.split('+') });
      at += n;
      len += n;
    }
    barLengths.push(len);
  }
  return { events, length: at, barLengths };
}

// Parts are named after their instrument; a trailing digit allows two parts on one instrument.
export function instrumentOf(partName) {
  return partName.replace(/\d+$/, '');
}

export function compileTrack(track) {
  const stepDur = 60 / track.bpm / (track.perBeat || 2);
  const byStep = [];
  let length = null;
  for (const name of Object.keys(track.parts)) {
    const p = parsePart(track.parts[name]);
    if (length === null) length = p.length;
    else if (p.length !== length) throw new Error(track.title + ': part ' + name + ' is ' + p.length + ' steps, not ' + length);
    for (const e of p.events) {
      if (!byStep[e.at]) byStep[e.at] = [];
      byStep[e.at].push({ inst: instrumentOf(name), len: e.len, vel: e.vel, freqs: e.notes.map(freq) });
    }
  }
  return { title: track.title, stepDur, length, byStep, duration: length * stepDur };
}

const rest = (bars) => {
  const out = [];
  for (let i = 0; i < bars; i++) out.push('-:8');
  return out;
};
const each = (chords, table) => chords.map((c) => table[c]);
const times = (n, bars) => {
  let out = [];
  for (let i = 0; i < n; i++) out = out.concat(bars);
  return out;
};

// ---- Island hopping: the islands page. G major, bright and unhurried. -----------------------------

const ISLAND_CHORDS = ['G', 'Em', 'C', 'D', 'G', 'Em', 'C/D', 'G', 'C', 'D', 'Bm', 'Em', 'C', 'D', 'G', 'G'];

const islands = {
  title: 'Island hopping',
  bpm: 92,
  key: 'G A B C D E F#',
  parts: {
    lead: [
      'D5:2 B4 D5 G5:3 -',
      'E5:2 D5 B4 G4:3 -',
      'A4 B4 C5:2 E5:2 D5 C5',
      'B4:2 A4:2 F#4:2 A4:2',
      'D5:2 B4 D5 G5:2 A5:2',
      'B5:3 A5 G5:2 E5:2',
      'E5:2 G5:2 F#5:2 A5:2',
      'G5:3 - D5 B4 G4:2',
      'E5 G5 E5 C5 E5:2 G5:2',
      'F#5 A5 F#5 D5 F#5:2 A5:2',
      'B5:2 F#5 D5 B4:2 D5:2',
      'E5:3 G5 B5:2 G5:2',
      'A5:2 G5:2 E5:2 C5:2',
      'D5:2 F#5:2 A5:3 -',
      'B5:2 A5 G5 D5:2 B4:2',
      'G5:6 -:2',
    ],
    bass: each(ISLAND_CHORDS, {
      G: 'G2:3 G2 D3:2 G2:2',
      Em: 'E2:3 E2 B2:2 E2:2',
      C: 'C3:3 C3 G2:2 C3:2',
      D: 'D3:3 D3 A2:2 D3:2',
      'C/D': 'C3:2 G2:2 D3:2 A2:2',
      Bm: 'B2:3 B2 F#2:2 B2:2',
    }),
    pad: each(ISLAND_CHORDS, {
      G: 'G3+B3+D4:8',
      Em: 'G3+B3+E4:8',
      C: 'G3+C4+E4:8',
      D: 'F#3+A3+D4:8',
      'C/D': 'G3+C4+E4:4 F#3+A3+D4:4',
      Bm: 'F#3+B3+D4:8',
    }),
    kick: times(16, ['x:4 o:4']),
    hat: times(16, ['- o - o - o - o']),
  },
};

// ---- Thinking it over: planning a run. F major, slow, no drums, room to think. -------------------

const PLAN_CHORDS = ['F', 'Am', 'Bb', 'C', 'F', 'Dm', 'Bb', 'C'];

const planning = {
  title: 'Thinking it over',
  bpm: 72,
  key: 'F G A Bb C D E',
  parts: {
    bell: times(2, each(PLAN_CHORDS, {
      F: 'F4 C5 A4 C5 F5 C5 A4 C5',
      Am: 'A3 E4 C5 E4 A4 E4 C5 E4',
      Bb: 'Bb3 F4 D5 F4 Bb4 F4 D5 F4',
      C: 'C4 G4 E5 G4 C5 G4 E5 G4',
      Dm: 'D4 A4 F5 A4 D5 A4 F5 A4',
    })),
    flute: rest(8).concat([
      'C5:4 A4:4',
      'E5:6 C5:2',
      'D5:4 F5:4',
      'E5:6 -:2',
      'F5:4 A5:4',
      'A5:4 F5:2 D5:2',
      'D5:4 C5:2 Bb4:2',
      'C5:6 -:2',
    ]),
    bass: times(2, each(PLAN_CHORDS, { F: 'F2:8', Am: 'A2:8', Bb: 'Bb2:8', C: 'C3:8', Dm: 'D3:8' })),
    pad: times(2, each(PLAN_CHORDS, {
      F: 'F3+A3+C4:8',
      Am: 'E3+A3+C4:8',
      Bb: 'F3+Bb3+D4:8',
      C: 'E3+G3+C4:8',
      Dm: 'F3+A3+D4:8',
    })),
  },
};

// ---- The encounter: watching a replay. A minor, a steady beat, never frantic. --------------------

const ENCOUNTER_CHORDS = ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'E', 'F', 'G', 'Am', 'Am', 'F', 'G', 'E', 'E'];

const encounter = {
  title: 'The encounter',
  bpm: 100,
  key: 'A B C D E F G G#',
  parts: {
    lead: [
      'A4 - A4 C5 E5:2 D5 C5',
      'F5:2 E5 C5 A4:2 C5:2',
      'G4 - G4 C5 E5:2 G5:2',
      'D5:3 B4 G4:2 B4:2',
      'A4 - A4 C5 E5:2 A5:2',
      'G5 F5 E5 F5 C5:2 A4:2',
      'B4:2 D5:2 G5:2 F5:2',
      'G#4:2 B4:2 E5:3 -',
      'A4:2 C5:2 F5:2 E5:2',
      'D5 E5 D5 B4 G4:2 B4:2',
      'C5:2 E5:2 A5:3 -',
      'G5 E5 C5 E5 A4:4',
      'F5:2 E5 D5 C5:2 A4:2',
      'B4:2 D5 G5 F5:2 D5:2',
      'E5:2 G#5:2 B5:2 G#5:2',
      'E5:3 D5 B4:2 G#4:2',
    ],
    bass: each(ENCOUNTER_CHORDS, {
      Am: 'A2:2 E3 A2 A3:2 E3:2',
      F: 'F2:2 C3 F2 F3:2 C3:2',
      C: 'C3:2 G3 C3 C4:2 G3:2',
      G: 'G2:2 D3 G2 G3:2 D3:2',
      E: 'E2:2 B2 E2 E3:2 B2:2',
    }),
    pad: each(ENCOUNTER_CHORDS, {
      Am: 'A3+C4+E4:8',
      F: 'A3+C4+F4:8',
      C: 'G3+C4+E4:8',
      G: 'G3+B3+D4:8',
      E: 'G#3+B3+E4:8',
    }),
    kick: times(16, ['x:3 o x:2 -:2']),
    snare: times(7, ['-:2 x:4 x:2']).concat(['-:2 x:2 o o x x'], times(7, ['-:2 x:4 x:2']), ['-:2 x:2 o o x x']),
    hat: times(16, ['o o o o o o o o']),
  },
};

export const TRACKS = { islands, planning, encounter };

// ---- Short jingles at the end of a run. They play once, over the music. ---------------------------

export const STINGERS = {
  win: {
    title: 'Win',
    bpm: 150,
    perBeat: 4,
    key: 'C D E F G A B',
    parts: {
      lead: ['C5 E5 G5 C6:2 G5 C6:6'],
      bell: ['-:5 E6 G6:6'],
      bass: ['C3:3 G2:2 C3:7'],
    },
  },
  rescue: {
    title: 'Rescue',
    bpm: 150,
    perBeat: 4,
    key: 'C D E F G A B',
    parts: {
      lead: ['G4 C5 E5 G5:2 E5 G5 C6:3 B5 C6 D6 E6:7'],
      bell: ['-:8 C6:4 G6:8'],
      bass: ['C3:4 G2:4 C3:4 G2:2 C3:6'],
      kick: ['x:4 x:4 x:4 x:2 x:6'],
    },
  },
  lose: {
    title: 'Try again',
    bpm: 100,
    key: 'C D E F G A B',
    parts: {
      flute: ['E5:2 C5:2 D5:2 B4:4'],
      bass: ['A2:4 G2:6'],
    },
  },
};
