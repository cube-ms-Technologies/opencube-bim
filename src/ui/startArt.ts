// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The start screen's picture: blocks on a grid, seen at the angle of the openCUBE mark, some drawn as lines and
// some solid, as a drawing becomes a model. Its colours are the theme's (styles/start.css, .sa-*).

/** A block: where it stands on the grid, its size there, its height, and how it is drawn: 'wire' as lines, else in a tone. */
type Block = [x: number, y: number, w: number, d: number, h: number, look: 'wire' | 'deep' | 'mid' | 'pale'];
const BLOCKS: Block[] = [
  [0, 0, 2, 1, 2.2, 'deep'], [2, 0, 1, 2, 1.1, 'pale'], [0, 1, 1, 2, 1.3, 'mid'], [1, 1, 1, 1, 0.45, 'pale'], [1, 2, 2, 1, 0.8, 'deep'],
  [0, 3, 1, 1, 0.6, 'wire'], [-1, 2, 1, 1, 1.7, 'wire'], [3, 0, 1, 1, 0.35, 'wire'], [2, -1, 1, 1, 1.6, 'wire'],
];
const W = 880, H = 440;
// a step of the grid, and where its corner (0, 0) is in the picture
const STEP = 62, AT = [610, 196], GRID = [-3, 6];
type Pt = [x: number, y: number];
const at = (x: number, y: number, z = 0): Pt => [AT[0] + (x - y) * STEP * Math.cos(Math.PI / 6), AT[1] + (x + y) * STEP / 2 - z * STEP];
const path = (pts: Pt[]) => `M${pts.map((p) => p.map((v) => +v.toFixed(1)).join(' ')).join('L')}`;
const shape = (...pts: Pt[]) => `${path(pts)}Z`;

function block([x, y, w, d, h, look]: Block): string {
  const top = shape(at(x, y, h), at(x + w, y, h), at(x + w, y + d, h), at(x, y + d, h));
  const left = shape(at(x, y + d, h), at(x + w, y + d, h), at(x + w, y + d), at(x, y + d));
  const right = shape(at(x + w, y, h), at(x + w, y + d, h), at(x + w, y + d), at(x + w, y));
  if (look !== 'wire') return [['top', top], ['left', left], ['right', right]].map(([side, d]) => `<path class="sa-${look} sa-${side}" d="${d}"/>`).join('');
  const hidden = [at(x, y, h), at(x + w, y), at(x, y + d)].map((p) => path([at(x, y), p])).join('');
  return `<path class="sa-hid" d="${hidden}"/><path class="sa-wire" d="${top}${left}${right}"/>`;
}

/** The picture, as the SVG it is: it fills what it is in, its right side kept. */
export function startArt(): string {
  const [n0, n1] = GRID;
  const lines = Array.from({ length: n1 - n0 + 1 }, (_, i) => n0 + i)
    .map((i) => path([at(i, n0), at(i, n1)]) + path([at(n0, i), at(n1, i)])).join('');
  const blocks = [...BLOCKS].sort((a, b) => a[0] + a[2] / 2 + a[1] + a[3] / 2 - (b[0] + b[2] / 2 + b[1] + b[3] / 2)); // (the farthest first)
  return `<svg class="ss-art" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">`
    + '<defs><linearGradient id="sa-fade" x1="0" x2="1"><stop offset=".36" stop-color="#000"/><stop offset=".62" stop-color="#fff"/></linearGradient>'
    + `<mask id="sa-mask"><rect width="${W}" height="${H}" fill="url(#sa-fade)"/></mask></defs>`
    + `<path class="sa-grid" d="${lines}" mask="url(#sa-mask)"/>${blocks.map(block).join('')}</svg>`;
}
