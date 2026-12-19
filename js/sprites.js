// Pixel-art creatures and icons, drawn as SVG from character grids. Every sprite has a colour
// version and a black-and-white version for e-ink (outlined, with patterns instead of colour).

const PIP_LEFT = [
  '...b.......b....',
  '..bbb.....bbb...',
  '..bbbbbbbbbbb...',
  '.bbbbbbbbbbbbb..',
  '.bbddbbbbbddbb..',
  '.bbddbbbbbddbb..',
  '.bbwwwwwwwwwbb..',
  '..bwwwwwwwwwb.bb',
  '..bwwwwwwwwwbbb.',
  '..bbbwwwwwbbb...',
  '..bbb.....bbb...',
  '..bbb.....bbb...',
];

// Pip faces right, towards the ram.
const PIP = PIP_LEFT.map((row) => row.split('').reverse().join(''));

const RAM = [
  'hh............hh',
  'hhh..........hhh',
  '.hhh.bbbbbb.hhh.',
  '..hbbbbbbbbbbh..',
  '..bbbbbbbbbbbb..',
  '.bbbddbbbbddbbb.',
  '.bbbddbbbbddbbb.',
  '.bbbwwwwwwwwbbb.',
  '..bbwwwnnwwwbb..',
  '..bbbwwwwwwbbb..',
  '...bbbbbbbbbb...',
  '...bbb....bbb...',
  '...bbb....bbb...',
];

const CHICK = [
  '...yyyy...',
  '..yyyyyy..',
  '..ydyydy..',
  '..yyooyy..',
  '.yyyyyyyy.',
  'w.w.w.w.ww',
  'wwwwwwwwww',
  '.wwwwwwww.',
  '..wwwwww..',
];

const PIP_COLOURS = { b: '#5fd3b5', w: '#dff6ee', d: '#15303d' };
const PIP_MONO = { b: '#c4c4c4', w: '#ffffff', d: '#000000' };

export const RAM_PALETTES = {
  storm: { b: '#f8c766', w: '#fff0cc' },
  fog: { b: '#a9bccb', w: '#eef3f7' },
  thorn: { b: '#9cc46a', w: '#eef6df' },
  falls: { b: '#6fb0e6', w: '#e4f1fc' },
  shell: { b: '#f49a85', w: '#fde6df' },
  beacon: { b: '#b79cf0', w: '#efe8ff' },
};

const CHICK_COLOURS = { y: '#ffd86b', d: '#15303d', o: '#f08a3c', w: '#fbf7ee' };
const CHICK_MONO = { y: '#d8d8d8', d: '#000000', o: '#000000', w: '#ffffff' };

let uid = 0;

// Merge each row into runs of one colour so a sprite is a few dozen rects, not hundreds.
function rects(rows, colours, dx, dy) {
  let out = '';
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      const fillColour = colours[ch];
      if (ch !== '.' && fillColour) out += '<rect x="' + (x + dx) + '" y="' + (y + dy) + '" width="' + (end - x) + '" height="1" fill="' + fillColour + '"/>';
      x = end;
    }
  });
  return out;
}

// Empty cells next to a filled cell, for outlines and halos.
function ring(rows, test, radius) {
  const h = rows.length;
  const w = rows[0].length;
  const r = radius || 1;
  const out = [];
  for (let y = -r; y < h + r; y++) {
    for (let x = -r; x < w + r; x++) {
      const here = y >= 0 && y < h && x >= 0 && x < w ? rows[y][x] : '.';
      if (here !== '.') continue;
      let near = false;
      for (let yy = y - r; yy <= y + r && !near; yy++) {
        for (let xx = x - r; xx <= x + r && !near; xx++) {
          if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
          if (r === 1 && Math.abs(yy - y) + Math.abs(xx - x) !== 1) continue;
          if (test(rows[yy][xx])) near = true;
        }
      }
      if (near) out.push([x, y]);
    }
  }
  return out;
}

function cells(list, colour, dx, dy, extra) {
  return list.map((p) => '<rect x="' + (p[0] + dx) + '" y="' + (p[1] + dy) + '" width="1" height="1" fill="' + colour + '"' + (extra || '') + '/>').join('');
}

function svg(w, h, body, label, cls) {
  return '<svg class="sprite ' + (cls || '') + '" viewBox="0 0 ' + w + ' ' + h + '" shape-rendering="crispEdges" role="img" aria-label="' + label + '" xmlns="http://www.w3.org/2000/svg">' + body + '</svg>';
}

// opts: mono, guard, outline
export function pipSVG(opts) {
  const o = opts || {};
  const pad = 2;
  const colours = o.mono ? PIP_MONO : PIP_COLOURS;
  let body = '';
  if (o.mono || o.outline) body += cells(ring(PIP, (c) => c !== '.'), o.mono ? '#000' : '#15303d', pad, pad);
  body += rects(PIP, colours, pad, pad);
  if (o.guard) {
    const stroke = o.mono ? '#000' : '#bff3ff';
    body += '<ellipse cx="' + (8 + pad) + '" cy="' + (6.5 + pad) + '" rx="9.2" ry="8" fill="' + (o.mono ? 'none' : 'rgba(150,230,255,0.18)') + '" stroke="' + stroke + '" stroke-width="0.7" stroke-dasharray="' + (o.mono ? '1.2 0.8' : 'none') + '" shape-rendering="geometricPrecision"/>';
  }
  return svg(16 + pad * 2, 12 + pad * 2, body, o.label || 'Pip', 'pip');
}

// opts: palette, mono, glow, shell, outline
export function ramSVG(opts) {
  const o = opts || {};
  const pad = 2;
  const pal = RAM_PALETTES[o.palette] || RAM_PALETTES.storm;
  const colours = o.mono
    ? { b: '#c4c4c4', w: '#ffffff', d: '#000000', n: '#000000', h: o.glow ? '#000000' : '#ffffff' }
    : { b: pal.b, w: pal.w, d: '#15303d', n: '#7a4b22', h: o.glow ? '#ff7a2f' : '#b88a4a' };
  let body = '';
  if (o.glow) {
    const halo = ring(RAM, (c) => c === 'h', 2);
    if (o.mono) body += cells(halo.filter((p) => (p[0] + p[1]) % 2 === 0), '#000', pad, pad);
    else body += cells(halo, '#ffb347', pad, pad, ' opacity="0.45"');
  }
  if (o.mono || o.outline) body += cells(ring(RAM, (c) => c !== '.'), o.mono ? '#000' : '#15303d', pad, pad);
  body += rects(RAM, colours, pad, pad);
  if (o.shell) {
    const id = 'hatch' + ++uid;
    const fill = o.mono ? 'url(#' + id + ')' : '#6f7f8f';
    if (o.mono) body += '<defs><pattern id="' + id + '" width="1.5" height="1.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.5" height="1.5" fill="#fff"/><rect width="0.6" height="1.5" fill="#000"/></pattern></defs>';
    const x0 = pad + 1;
    const y0 = pad + 2;
    body += '<path d="M' + x0 + ' ' + (y0 + 9) + ' L' + x0 + ' ' + (y0 + 4) + ' Q' + (x0 + 7) + ' ' + (y0 - 3) + ' ' + (x0 + 14) + ' ' + (y0 + 4) + ' L' + (x0 + 14) + ' ' + (y0 + 9) + ' Z" fill="' + fill + '" stroke="' + (o.mono ? '#000' : '#3d4a57') + '" stroke-width="0.6" shape-rendering="geometricPrecision"/>';
    if (!o.mono) body += '<path d="M' + (x0 + 7) + ' ' + (y0 + 0.6) + ' V' + (y0 + 9) + ' M' + (x0 + 3) + ' ' + (y0 + 2.6) + ' V' + (y0 + 9) + ' M' + (x0 + 11) + ' ' + (y0 + 2.6) + ' V' + (y0 + 9) + '" stroke="#9fb0bf" stroke-width="0.5" shape-rendering="geometricPrecision"/>';
    // the eyes peek out of a slit
    body += '<rect x="' + (pad + 3) + '" y="' + (pad + 5) + '" width="10" height="2" fill="' + (o.mono ? '#fff' : '#2c3640') + '" stroke="' + (o.mono ? '#000' : 'none') + '" stroke-width="0.3"/>';
    body += '<rect x="' + (pad + 4) + '" y="' + (pad + 5) + '" width="2" height="2" fill="' + (o.mono ? '#000' : '#ffe9a8') + '"/><rect x="' + (pad + 10) + '" y="' + (pad + 5) + '" width="2" height="2" fill="' + (o.mono ? '#000' : '#ffe9a8') + '"/>';
  }
  return svg(16 + pad * 2, 13 + pad * 2, body, o.label || 'Storm ram', 'ram');
}

export function chickSVG(opts) {
  const o = opts || {};
  const pad = 1;
  let body = '';
  if (o.mono || o.outline) body += cells(ring(CHICK, (c) => c !== '.'), o.mono ? '#000' : '#15303d', pad, pad);
  body += rects(CHICK, o.mono ? CHICK_MONO : CHICK_COLOURS, pad, pad);
  return svg(10 + pad * 2, 9 + pad * 2, body, o.label || 'Hatchling', 'chick');
}

// ---- small icons (currentColor) --------------------------------------------------------------

const ICONS = {
  strike: ['......##', '.....###', '....###.', '#..###..', '.####...', '..##....', '.#..#...', '#.......'],
  guard: ['.######.', '########', '##.##.##', '########', '.######.', '.######.', '..####..', '...##...'],
  mend: ['....##..', '...#....', '.######.', '##.#####', '#.######', '########', '.######.', '..####..'],
  focus: ['...##...', '...##...', '########', '.######.', '..####..', '.######.', '.##..##.', '##....##'],
  blast: ['#..##..#', '.#.##.#.', '..####..', '########', '########', '..####..', '.#.##.#.', '#..##..#'],
  glow: ['#.#..#.#', '.#....#.', '##....##', '###..###', '.##..##.', '..####..', '..####..', '........'],
  quiet: ['........', '........', '##....##', '###..###', '.##..##.', '..####..', '..####..', '........'],
  closed: ['........', '..####..', '.#.##.#.', '#..##..#', '#..##..#', '########', '........', '........'],
  open: ['........', '..#..#..', '.#....#.', '#......#', '#......#', '########', '........', '........'],
  heart: ['........', '.##.##..', '#######.', '#######.', '.#####..', '..###...', '...#....', '........'],
  berry: ['....##..', '...#....', '.######.', '##.#####', '#.######', '########', '.######.', '..####..'],
  charge: ['....###.', '...###..', '..###...', '.######.', '...###..', '..###...', '.##.....', '#.......'],
  foe: ['#......#', '##....##', '.######.', '########', '#.####.#', '########', '.######.', '.#....#.'],
  play: ['.##.....', '.####...', '.######.', '.#######', '.######.', '.####...', '.##.....', '........'],
  pause: ['........', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '........'],
  prev: ['........', '.#....#.', '.#...##.', '.#..###.', '.#..###.', '.#...##.', '.#....#.', '........'],
  next: ['........', '.#....#.', '.##...#.', '.###..#.', '.###..#.', '.##...#.', '.#....#.', '........'],
  flag: ['.#......', '.#####..', '.######.', '.#####..', '.#......', '.#......', '.#......', '........'],
  bulb: ['..####..', '.######.', '.######.', '.######.', '..####..', '..#..#..', '..####..', '...##...'],
  sound: ['...#..#.', '..##...#', '####.#.#', '####.#.#', '####.#.#', '####.#.#', '..##...#', '...#..#.'],
  mute: ['...#....', '..##....', '####.#.#', '####..#.', '####..#.', '####.#.#', '..##....', '...#....'],
  note: ['...#####', '...#####', '...#...#', '...#...#', '...#...#', '.###.###', '########', '.##..##.'],
};

export function icon(name, cls) {
  const rows = ICONS[name];
  if (!rows) return '';
  let body = '';
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x] !== '#') { x++; continue; }
      let end = x + 1;
      while (end < row.length && row[end] === '#') end++;
      body += '<rect x="' + x + '" y="' + y + '" width="' + (end - x) + '" height="1"/>';
      x = end;
    }
  });
  return '<svg class="icon ' + (cls || '') + '" viewBox="0 0 8 8" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true" focusable="false">' + body + '</svg>';
}
