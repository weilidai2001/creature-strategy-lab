// Writes icons/icon.svg from the sprite code: Pip on the lab's navy, with a glowing horn spark.
// PNGs: rsvg-convert -w 512 -h 512 icons/icon.svg -o icons/icon-512.png (and 192).
import { writeFileSync } from 'node:fs';
import { pipSVG } from '../js/sprites.js';

const pip = pipSVG({ label: 'Pip' }).replace(/<svg[^>]*>/, '').replace('</svg>', '');
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" shape-rendering="crispEdges">' +
  '<rect width="64" height="64" rx="14" fill="#162e3b"/>' +
  '<rect x="6" y="50" width="52" height="3" fill="#0f6e66"/>' +
  '<g transform="translate(6 10) scale(2.6)">' + pip + '</g>' +
  '<rect x="50" y="8" width="6" height="6" fill="#f8c766"/><rect x="52" y="4" width="2" height="14" fill="#f8c766"/><rect x="46" y="10" width="14" height="2" fill="#f8c766"/>' +
  '</svg>\n';
writeFileSync(new URL('../icons/icon.svg', import.meta.url), svg);
console.log('icons/icon.svg written');
