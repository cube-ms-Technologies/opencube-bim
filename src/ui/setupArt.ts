// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The pictures in Set Up the Interface (src/ui/setup.js): the window, with the app's own
// tool icons where each layout has them and a floor plan open, and small ones of the layouts, a mouse, keys and a trackpad.
// All are drawn in the theme's colours, so they change with it. Styles: styles/start.css (.su-pic, .su-mini).
import { icon } from './icons.js';
import type { UiLayout } from './ribbon.js';

const W = 384, H = 232;
const box = (cls: string, x: number, y: number, w: number, h: number, r = 0) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const path = (cls: string, d: string) => `<path class="${cls}" d="${d}"/>`;
const at = (name: string, x: number, y: number, s: number) => icon(name, s).replace('<svg ', `<svg x="${x}" y="${y}" `);
/** A line of text too small to read: a bar. */
const words = (x: number, y: number, w: number, cls = 'txt') => box(cls, x, y, w, 2.6, 1.3);

// ---------------------------------------------------------------- the floor plan, on 210 by 150
const GRID_X = [38, 88, 128, 178], GRID_Y = [36, 76, 116];
const grids = GRID_X.map((x) => `<path class="grid" d="M${x} 19V124"/><circle class="bub" cx="${x}" cy="14" r="4.6"/>`).join('')
  + GRID_Y.map((y) => `<path class="grid" d="M22 ${y}H186"/><circle class="bub" cx="17" cy="${y}" r="4.6"/>`).join('');
// the rooms lie under the walls, the openings are cut in the walls after
const rooms = '<path class="room" d="M88 36h40v80h-40z"/>';
const walls = path('wall', 'M38 36H178V116H38zM88 36V116M128 36V116M38 76H88M128 76H178');
const openings = path('gap', 'M50 36h22M98 36h20M142 36h24M50 116h22M142 116h24M100 116h16'
  + 'M38 50v14M178 88v16M88 54v11M88 88v11M128 54v11M128 88v11');
const windows = path('glass', 'M50 34.6h22M50 37.4h22M98 34.6h20M98 37.4h20M142 34.6h24M142 37.4h24M50 114.6h22M50 117.4h22M142 114.6h24M142 117.4h24'
  + 'M36.6 50v14M39.4 50v14M176.6 88v16M179.4 88v16');
const doors = path('swing', 'M88 54h-11a11 11 0 0 0 11 11M88 88h-11a11 11 0 0 0 11 11M128 54h11a11 11 0 0 1-11 11M128 88h11a11 11 0 0 1-11 11'
  + 'M100 116v8a8 8 0 0 0 8-8M116 116v8a8 8 0 0 1-8-8');
const fittings = path('fit', 'M153 81h20v11h-20zM157 81v11M161 81v11M165 81v11M169 81v11M100 66h16v18h-16z'
  + 'M103 62h4v3h-4zM109 62h4v3h-4zM103 85h4v3h-4zM109 85h4v3h-4z'
  + 'M44 42h16v7H44zM50 51h4v3h-4zM44 104h16v7H44zM50 99h4v3h-4zM150 42h9v6h-9zM162 42h9v6h-9z');
const sizes = path('dim', 'M38 134H178M38 131v6M88 131v6M128 131v6M178 131v6M36.5 135.5l3-3M86.5 135.5l3-3M126.5 135.5l3-3M176.5 135.5l3-3');
const picked = path('pick', 'M128 76H178') + box('grip', 125.6, 73.6, 4.8, 4.8, 1) + box('grip', 175.6, 73.6, 4.8, 4.8, 1);
const PLAN = grids + rooms + walls + openings + windows + doors + fittings + sizes + picked;
const plan = (x: number, y: number, w: number, h: number) =>
  `<svg class="drawing" x="${x}" y="${y}" width="${w}" height="${h}" viewBox="4 4 192 138">${PLAN}</svg>`;

// ---------------------------------------------------------------- the parts of the window
const DRAW = ['wall', 'door', 'window', 'column', 'roof', 'ceiling', 'floor', 'stair', 'railing', 'room', 'beam', 'grid'];
const EDIT = ['move', 'copy', 'rotate', 'mirrorpick', 'array', 'align', 'trim', 'split', 'offset', 'tag', 'text', 'level'];
const bar = `${box('bar', 0, 0, W, 20)}<rect class="brand" x="8" y="5" width="10" height="10" rx="3"/>${words(22, 8.6, 30, 'txt strong')}
  ${box('field', 112, 4.5, 150, 11, 5.5)}<circle class="lens" cx="119" cy="9.6" r="2"/>${words(125, 8.7, 34)}
  ${box('go', 340, 4.5, 34, 11, 3.5)}${words(349, 8.7, 16, 'on')}<circle class="tile" cx="326" cy="10" r="5"/><circle class="tile" cx="312" cy="10" r="5"/>`;
const status = `${box('bar', 0, H - 12, W, 12)}${path('edge', `M0 ${H - 12}H${W}`)}
  ${words(8, H - 7.4, 22)}${words(38, H - 7.4, 90)}${words(344, H - 7.4, 30)}`;

/** Properties: what is selected, its sizes, and rows of a name and a field. */
function properties(x: number, y: number, w: number, h: number): string {
  let rows = '';
  const mid = x + w * 0.46;
  for (let r = y + 42; r + 9 < y + h; r += 11.5) {
    rows += words(x + 7, r + 2.6, w * 0.27) + box('field', mid, r, w * 0.54 - 7, 8, 2) + words(mid + 4, r + 2.7, w * 0.2);
  }
  return `${box('panel', x, y, w, h)}${box('card', x + 5, y + 5, w - 10, 20, 4)}
    ${box('chosen', x + 8, y + 8, 14, 14, 3.5)}${at('wall', x + 10, y + 10, 10)}
    ${words(x + 26, y + 10.5, w * 0.22, 'blue')}${words(x + 26, y + 16.5, w * 0.42, 'txt strong')}
    ${words(x + 7, y + 32, w * 0.34, 'txt strong')}${rows}`;
}
/** The Project Explorer: a tree of views, one of them open. */
function explorer(x: number, y: number, w: number, h: number): string {
  const deep = [0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1];
  let rows = '';
  for (let i = 0, r = y + 18; r + 6 < y + h; i++, r += 9.4) {
    const d = deep[i % deep.length], left = x + 8 + d * 8;
    if (i === 1) rows += box('chosen', x + 4, r - 2.4, w - 8, 8.4, 2.5);
    rows += d ? box('leaf', left, r, 4, 3.6, 1) : path('twist', `M${left} ${r + 0.4}l2 2.2 2-2.2`);
    rows += words(left + 7, r + 0.6, w * [0.42, 0.34, 0.38, 0.26][i % 4], i === 1 ? 'blue' : d ? 'txt' : 'txt strong');
  }
  return `${box('panel', x, y, w, h)}${words(x + 7, y + 7, w * 0.44, 'txt strong')}${rows}`;
}
/** The command line, over the status bar. */
const line = `${box('panel', 0, H - 25, W, 13)}${path('edge', `M0 ${H - 25}H${W}`)}
  ${path('twist', `M8 ${H - 21}l2.6 2.4-2.6 2.4`)}${words(15, H - 19.8, 74)}`;
const edges = (d: string) => path('edge', d);
/** A row of tools, each over its name where the names show. */
const toolRow = (tools: readonly string[], x: number, names: boolean) => tools.map((n, i) => at(n, x + i * 19, 23.5, 12)
  + (names ? words(x + i * 19 - 0.5, 38.5, 13) : '')).join('');
const bigTool = (n: string, x: number, on: boolean, names: boolean) => box(on ? 'chosen' : 'tile', x, 42, 21, 19, 4) + at(n, x + 3.5, 44.5, 14)
  + (names ? words(x + 3, 65.5, 15) : '');
const where = box('pill', 6, 23.5, 42, 12, 6) + words(13, 28.2, 24, 'blue');

// (`end` is where the panels and the drawing stop: over the command line, or the status bar)
const LAYOUT: Record<UiLayout, (names: boolean, end: number) => string> = {
  // the drawing tools down the left, the editing tools along the top, the panels at the right
  palette: (names, end) => {
    const top = names ? 45 : 39, left = names ? 62 : 40, right = W - 90, half = names ? 134 : 130;
    const long = [22, 17, 27, 25, 18, 24, 16, 19, 26, 20, 21, 16];
    const tools = names ? DRAW.map((n, i) => at(n, 6, top + 21 + i * 12.6, 10.5) + words(21, top + 25 + i * 12.6, long[i])).join('')
      : DRAW.map((n, i) => at(n, 5.5 + (i % 2) * 17, 64 + Math.floor(i / 2) * 18.5 + (i > 7 ? 5 : 0), 12)).join('');
    return `${box('band', 0, 20, W, top - 20)}${where}${toolRow(EDIT, 58, names)}
      ${box('band', 0, top, left, end - top)}${box('chosen', 4, top + 3, names ? left - 8 : 15, 15, 4)}
      ${at('select', 5.5, top + 4.5, 12)}${names ? words(21, top + 9.2, 22, 'blue') : ''}
      ${tools}${properties(right, top, 90, half - top)}${explorer(right, half, 90, end - half)}${plan(left + 8, top + 4, right - left - 16, end - 8 - top)}
      ${names ? '' : edges('M7 61H33M7 139.5H33')}
      ${edges(`M0 20H${W}M0 ${top}H${W}M${left} ${top}V${end}M${right} ${top}V${end}M${right} ${half}H${W}`)}`;
  },
  // tabs, and tools in named panels under them
  full: (names, end) => {
    const top = names ? 78 : 68, half = names ? 156 : 150;
    return `${box('band', 0, 20, W, top - 20)}${box('pill', 6, 23, 32, 11, 5.5)}${words(13, 27.2, 17, 'txt strong')}
      ${box('chosen', 44, 23, 40, 11, 5.5)}${words(51, 27.2, 26, 'blue')}
      ${[92, 122, 146, 182, 212].map((x, i) => words(x, 27.2, [22, 16, 28, 20, 18][i])).join('')}
      ${[[6, 128], [138, 130], [272, 96]].map(([x, w]) => box('group', x, 38, w, top - 42, 4)).join('')}
      ${['select', ...DRAW.slice(0, 10)].map((n, i) => bigTool(n, 10 + i * 31 + (i > 3 ? 8 : 0) + (i > 7 ? 10 : 0), !i, names)).join('')}
      ${properties(0, top, 92, half - top)}${explorer(0, half, 92, end - half)}${plan(118, top + 4, 238, end - 8 - top)}
      ${edges(`M0 20H${W}M0 ${top}H${W}M92 ${top}V${end}M0 ${half}H92`)}`;
  },
  // one row of icons, and all the rest for the drawing
  minimal: (names, end) => {
    const top = names ? 45 : 39;
    return `${box('band', 0, 20, W, top - 20)}${where}${box('chosen', 55, 22, 15, names ? 21 : 15, 4)}${toolRow(['select', ...DRAW], 56.5, names)}
      ${properties(0, top, 78, 123 - top)}${explorer(0, 123, 78, end - 123)}${plan(92, top + 4, 280, end - 8 - top)}
      ${edges(`M0 20H${W}M0 ${top}H${W}M78 ${top}V${end}M0 123H78`)}`;
  },
};
/** The window as a layout has it, with its tools named or not, and with the command line or not. */
export function windowPicture(id: UiLayout, names: boolean, commandLine: boolean): string {
  return `<svg class="su-pic" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <clipPath id="su-clip"><rect width="${W}" height="${H}" rx="6"/></clipPath>
    <g clip-path="url(#su-clip)">${box('paper', 0, 0, W, H)}${LAYOUT[id](names, commandLine ? H - 25 : H - 12)}${bar}${commandLine ? line : ''}${status}</g>
    <rect class="rim" x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="5.5"/></svg>`;
}

// ---------------------------------------------------------------- the small ones, on 56 by 40
const mini = (body: string) => `<svg class="su-mini" viewBox="0 0 56 40" aria-hidden="true">${body}</svg>`;
/** A layout in outline: the window, and where its tools are. */
const outline = (tools: string, rest: string) => mini(`${box('m-b', 4, 4, 48, 32, 4)}${tools}${path('m-c', rest)}`);
const mouse = (extra: string) => `${path('m-b',
  'M28 5c6.6 0 11 4.6 11 11v8c0 6.6-4.4 11-11 11s-11-4.4-11-11v-8c0-6.4 4.4-11 11-11zM17 18h22M28 5v5M28 17v1')}${box('m-w', 25.6, 9, 4.8, 9, 2.4)}${extra}`;
const key = (x: number, w: number, t: string) => `${box('k-s', x, 11, w, 21, 4)}${box('k-t', x, 9, w, 19, 4)}<text x="${x + w / 2}" y="22.8">${t}</text>`;
export const MINI = {
  palette: outline(box('m-w', 8, 16, 6, 16, 2) + box('m-w', 8, 8, 40, 4, 2), 'M41 17v14M45 17v14'),
  full: outline(box('m-w', 8, 8, 40, 9, 2), 'M8 22h8M8 26.5h8M8 31h8'),
  minimal: outline(box('m-w', 8, 8, 40, 4, 2), 'M8 17h8M8 22h8M8 27h8'),
  pan: mini(mouse(path('m-a', 'M10 20H2M5 17l-3 3 3 3M46 20h8M51 17l3 3-3 3'))),
  orbit: mini(mouse(path('m-a', 'M12 11C2 14 1 22 9 27M5.6 27.6 9.2 27.2 8.8 23.4M44 29c10-3 11-11 3-16M50.4 12.4 46.8 12.8 47.2 16.6'))),
  trackpad: mini(`${box('m-b', 6, 5, 44, 30, 5)}<circle class="m-w" cx="23" cy="22" r="3.6"/><circle class="m-w" cx="33" cy="22" r="3.6"/>
    ${path('m-a', 'M23 15V9M20.5 11.5 23 9l2.5 2.5M33 15V9M30.5 11.5 33 9l2.5 2.5')}`),
  typed: mini(`${key(1, 16, 'W')}${key(20, 16, 'A')}${key(39, 16, '')}${path('m-a', 'M50 14.5v4.5h-7M45.4 16.4 42.8 19l2.6 2.6')}`),
  pairs: mini(key(10, 16, 'W') + key(30, 16, 'A')),
  single: mini(key(20, 16, 'W')),
};
