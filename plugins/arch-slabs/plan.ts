// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Floors, ceilings and shafts in plans, each drawn one element at a time in document order
// (planDisplay.element in src/kernel/api.js). Edge profiles are a pass of their own, over the slabs.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { PAT_COLOR, BLACK } from '../../src/views/display.js';
import { drawEdgeProfile } from './edgeProfile.js';
import type { ElementRecord, Regen } from '../../src/plugin-api/declared.js';
import type { EdgeProfileGeo, PlanRange, Push, SnapPoint, SnapSegment } from './edgeProfile.js';
import type { ShaftGeo, SlabGeo } from './geom.js';

/** What a plan pass is given (src/views/display.js), as far as these read it. */
interface PlanCtx {
  regen: Regen;
  R: PlanRange;
  /** A reflected ceiling plan. */
  rcp: boolean;
  push: Push;
  pt: SnapPoint;
  seg: SnapSegment;
  halftone(el: ElementRecord): boolean;
  /** Whether geometry between these heights is in the plan's range. */
  inRange(g: { z0: number; z1: number }): boolean;
}

/** A floor: hatched where the plan cuts it, its edges where it is seen below. Not in ceiling plans. */
export function planFloor(ctx: PlanCtx, el: ElementRecord) {
  const { regen, R, rcp, push, pt, seg, halftone } = ctx;
  if (rcp) return;
  const g: SlabGeo | null = regen.get(el.id);
  if (!g) return;
  const cut = g.z0 <= R.cut && g.z1 >= R.cut;
  if (!cut && !(g.z1 <= R.cut + 1 && g.z1 >= R.depth - 1)) return;
  const ht = halftone(el);
  for (const s of g.shapes) {
    if (cut) push({ id: el.id, cat: 'floor', t: 'shapes', shapes: [s], fill: { pat: 'concrete', color: PAT_COLOR }, stroke: BLACK, w: 'cut', z: 20, pick: 'edge', ht });
    for (const ring of [s.outer, ...s.holes]) {
      push({ id: el.id, cat: 'floor', t: 'pl', pts: ring, closed: true, stroke: BLACK, w: 'proj', z: 10, pick: 'edge', ht });
      ring.forEach((p, i) => { pt(p, 'end', el.id); seg(p, ring[(i + 1) % ring.length], el.id); });
    }
  }
}

/** A ceiling, in ceiling plans: its edges, and its grid where its type has one. */
export function planCeiling(ctx: PlanCtx, el: ElementRecord) {
  const { regen, R, rcp, push } = ctx;
  if (!rcp) return;
  const g: SlabGeo | null = regen.get(el.id);
  if (!g || g.z0 < R.cut - 1 || g.z0 > R.top + 1) return;
  for (const s of g.shapes) {
    for (const ring of [s.outer, ...s.holes]) push({ id: el.id, cat: 'ceiling', t: 'pl', pts: ring, closed: true, stroke: BLACK, w: 'proj', z: 12, pick: 'edge' });
    const bb = G.bbox(s.outer);
    if (g.grid > 0 && (bb.maxX - bb.minX) / g.grid + (bb.maxY - bb.minY) / g.grid <= 4000) {
      const lines: number[][][] = [];
      // (counted rather than stepped: far from the origin a small step can be lost in the coordinate)
      const along = (lo: number, hi: number) => { const out: number[] = [], x0 = Math.ceil(lo / g.grid) * g.grid; for (let k = 0; k <= 4000; k++) { const x = x0 + k * g.grid; if (!(x < hi)) break; out.push(x); } return out; };
      for (const x of along(bb.minX, bb.maxX)) lines.push([[x, bb.minY], [x, bb.maxY]]);
      for (const y of along(bb.minY, bb.maxY)) lines.push([[bb.minX, y], [bb.maxX, y]]);
      for (const l of C.clipLines(lines, [s])) push({ id: el.id, cat: 'ceiling', t: 'pl', pts: l, stroke: '#8a8a8a', w: 'fine', z: 11, pick: 'none' });
    }
  }
}

/** A shaft: its outline, crossed. */
export function planShaft(ctx: PlanCtx, el: ElementRecord) {
  const { regen, R, push } = ctx;
  const g: ShaftGeo | null = regen.get(el.id);
  if (!g || g.z0 > R.cut || g.z1 < R.bottom) return;
  const b = el.boundary;
  if (!b) return;
  push({ id: el.id, cat: 'shaft', t: 'pl', pts: b, closed: true, stroke: BLACK, w: 'proj', z: 15, pick: 'edge' });
  const bb = G.bbox(b);
  push({ id: el.id, cat: 'shaft', t: 'line', a: [bb.minX, bb.minY], b: [bb.maxX, bb.maxY], stroke: BLACK, w: 'fine', z: 15, pick: 'none' });
  push({ id: el.id, cat: 'shaft', t: 'line', a: [bb.minX, bb.maxY], b: [bb.maxX, bb.minY], stroke: BLACK, w: 'fine', z: 15, pick: 'none' });
}

/** Edge profiles along slab edges, one at a time: their section's outline along the edge. Not in ceiling plans. */
export const planSlabEdges = {
  elements: [{
    cats: ['slabEdge'],
    when: ({ rcp }: PlanCtx) => !rcp,
    draw({ R, push, pt, seg, halftone, inRange }: PlanCtx, el: ElementRecord, g: EdgeProfileGeo) {
      if (inRange(g)) drawEdgeProfile(el, g, push, pt, seg, R, { halftone: halftone(el) });
    },
  }],
};
