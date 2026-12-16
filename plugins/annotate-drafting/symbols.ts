// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 2D symbols, placed in a view as its annotations: Break Line (a zigzag whose white band on the
// left, seen from the first point, hides what is behind), Insulation (a batt wave along the middle
// of the layer), Centre Line, Arrow, and North Arrow (one point; Angle turns it).
// Sizes are paper mm, so a symbol reads the same at any scale; the break's band and the
// insulation's thickness are in the drawing's own units.
import * as G from '../../src/core/geom.js';

import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import { hasEnds, hasPoint } from '../../src/plugin/model.js';

/** What a 2D symbol draws: display items of the kinds the painter draws (src/views/painter.js), each with the element's id (none for a preview). */
export type SymbolItem = { id: string | null; cat: string; z: number; pick: string; stroke?: string; fill?: string; w?: string } & (
  | { t: 'line'; a: PointLike; b: PointLike }
  | { t: 'pl' | 'poly'; pts: PointLike[]; closed?: boolean }
  | { t: 'multi'; segs: PointLike[][] }
  | { t: 'circle'; c: PointLike; r: number }
  | { t: 'arc'; c: PointLike; r: number; a0: number; a1: number }
  | { t: 'text'; p: PointLike; text: string; size: number; rot: number; align: string; base: string; color: string; bold?: boolean });

const BLACK = '#000000';

export const SYMBOL_KINDS: [kind: string, label: string][] = [
  ['break', 'Break Line'],
  ['insulation', 'Insulation'],
  ['centre', 'Centre Line'],
  ['arrow', 'Arrow'],
  ['north', 'North Arrow'],
];
export const symbolLabel = (kind: string) => SYMBOL_KINDS.find(([k]) => k === kind)?.[1] || '2D Symbol';
/** Placed with two clicks (a line) or one (a point). */
export const twoPoint = (kind: string) => kind !== 'north';

/** Points of a symbol's wave, and dashes of a centre line, at most. */
export const MOST_POINTS = 20000;

/**
 * The display items of a 2D symbol, in view coordinates; `paper(mm)` turns paper millimetres into
 * them. `push` takes each item (painter.js); the items carry the element's id so it can be picked.
 */
export function drawSymbol(el: Partial<ElementRecord>, push: (it: SymbolItem) => void, paper: (mm: number) => number) {
  const id = el.id ?? null;
  const kind = el.kind || 'break';
  if (kind === 'north') {
    if (!hasPoint(el)) return;
    const p: PointLike = el.p, r = paper(el.size || 6), rot = el.rot || 0;
    const at = (x: number, y: number) => G.add(p, G.rotate([x * r, y * r], rot));
    push({ id, cat: 'symbol', t: 'circle', c: p, r, stroke: BLACK, w: 'thin', z: 95, pick: 'edge' });
    push({ id, cat: 'symbol', t: 'poly', pts: [at(0, 0.9), at(-0.38, -0.7), at(0, -0.35)], stroke: BLACK, w: 'thin', z: 96, pick: 'area' });
    push({ id, cat: 'symbol', t: 'poly', pts: [at(0, 0.9), at(0, -0.35), at(0.38, -0.7)], fill: BLACK, stroke: BLACK, w: 'thin', z: 96, pick: 'area' });
    push({ id, cat: 'symbol', t: 'text', p: at(0, 1.45), text: 'N', size: paper(3), rot, align: 'center', base: 'middle', color: BLACK, bold: true, z: 96, pick: 'area' });
    return;
  }
  if (!hasEnds(el)) return;
  const a: PointLike = el.a, b: PointLike = el.b;
  const L = G.dist(a, b);
  if (!(L > 0)) return;
  const d = G.mul(G.sub(b, a), 1 / L), n = G.perp(d);
  const at = (s: number, t: number) => G.add(G.add(a, G.mul(d, s)), G.mul(n, t)); // s along, t to the left
  if (kind === 'break') {
    const z = Math.min(paper(2.2), L / 4), h = paper(3.2);
    const m = L / 2;
    if (el.mask !== false) {
      // the band it hides, on the left of the line
      const dp = el.depth ?? 0, depth = dp > 0 ? dp : paper(10);
      push({ id, cat: 'symbol', t: 'poly', pts: [at(0, 0), at(L, 0), at(L, depth), at(0, depth)], fill: '#ffffff', z: 84, pick: 'area' });
    }
    push({ id, cat: 'symbol', t: 'pl', pts: [at(0, 0), at(m - z, 0), at(m - z / 2, h), at(m + z / 2, -h), at(m + z, 0), at(L, 0)], stroke: BLACK, w: 'thin', z: 86, pick: 'edge' });
    return;
  }
  if (kind === 'insulation') {
    // a batt: the wave between the faces, a loop every half thickness
    const wd = el.width ?? 0, W = wd > 0 ? wd : 100;
    const half = W / 2, pitch = W * 0.5;
    const pts: Vec2[] = [];
    const steps = Math.min(MOST_POINTS, Math.max(8, Math.ceil(L / (pitch / 8))));
    for (let i = 0; i <= steps; i++) {
      const s = (L * i) / steps;
      const ph = (s / pitch) * Math.PI;
      // a rounded wave: the sine pushed toward the faces, so the batt looks soft and full
      const w = Math.sign(Math.sin(ph)) * Math.abs(Math.sin(ph)) ** 0.6;
      pts.push(at(s + (pitch / 3) * Math.cos(ph) * 0.35, w * half));
    }
    push({ id, cat: 'symbol', t: 'pl', pts, stroke: BLACK, w: 'thin', z: 86, pick: 'edge' });
    return;
  }
  if (kind === 'centre') {
    // long dash, gap, dot, gap
    // (a line longer than MOST_POINTS dashes has them longer)
    const k = Math.max(1, L / (paper(12.8) * MOST_POINTS));
    const dash = paper(9) * k, gap = paper(1.6) * k, dot = paper(0.6) * k;
    const segs: Vec2[][] = [];
    for (let s = 0, n = 0; s < L && n < MOST_POINTS; n++) {
      segs.push([at(s, 0), at(Math.min(L, s + dash), 0)]);
      s += dash + gap;
      if (s < L) segs.push([at(s, 0), at(Math.min(L, s + dot), 0)]);
      s += dot + gap;
    }
    push({ id, cat: 'symbol', t: 'multi', segs, stroke: BLACK, w: 'thin', z: 86, pick: 'edge' });
    // the centre-line mark past the end: a C with an L through it
    const c = at(L + paper(3.4), 0);
    const r = paper(1.6);
    push({ id, cat: 'symbol', t: 'arc', c, r, a0: Math.atan2(d[1], d[0]) + 0.75, a1: Math.atan2(d[1], d[0]) - 0.75 + Math.PI * 2, stroke: BLACK, w: 'thin', z: 86, pick: 'none' });
    const up = G.mul(n, r * 1.25), ax = G.mul(d, -r * 0.2);
    push({ id, cat: 'symbol', t: 'line', a: G.add(G.add(c, up), ax), b: G.sub(G.add(c, ax), up), stroke: BLACK, w: 'thin', z: 86, pick: 'none' });
    push({ id, cat: 'symbol', t: 'line', a: G.sub(G.add(c, ax), up), b: G.add(G.sub(G.add(c, ax), up), G.mul(d, r * 0.9)), stroke: BLACK, w: 'thin', z: 86, pick: 'none' });
    return;
  }
  if (kind === 'arrow') {
    const hl = Math.min(paper(3), L / 2), hw = paper(1);
    push({ id, cat: 'symbol', t: 'line', a, b: at(L - hl * 0.8, 0), stroke: BLACK, w: 'thin', z: 86, pick: 'edge' });
    push({ id, cat: 'symbol', t: 'poly', pts: [b, at(L - hl, hw), at(L - hl, -hw)], fill: BLACK, stroke: BLACK, w: 'thin', z: 86, pick: 'area' });
  }
}
