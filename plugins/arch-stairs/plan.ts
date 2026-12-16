// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Stairs in plans: the flights up to the cut with their treads, the break line, the landings, and
// the walking line with its arrow and UP or DN.
import * as G from '../../src/core/geom.js';
import { BLACK } from '../../src/plugin/views.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { PointLike } from '../../src/core/geom.js';
import type { StairGeo } from './geom.js';

/** The heights a plan shows: its cut plane, how far down it sees, and its storey's elevation. */
interface PlanRange { cut: number; depth: number; lv: number }
/** Adds an item to the plan's display list. */
type Push = (item: { id: string; cat: string; t: string; [field: string]: unknown }) => void;
/** What a plan pass is given (src/views/display.js), as far as this one reads it: paper(mm) is that many millimetres of paper in the model. */
interface PlanCtx { R: PlanRange; paper(mm: number): number; push: Push }

// The pass, one stair at a time.
export const planStairs = {
  elements: [{
    cats: ['stair'],
    draw({ R, paper, push }: PlanCtx, el: ElementRecord, g: StairGeo) {
      if (g.z1 < R.depth - 1 || g.z0 > R.cut) return;
      drawStair(el, g, R, push, paper);
    },
  }],
};

function drawStair(el: ElementRecord, g: StairGeo, R: PlanRange, push: Push, paper: (mm: number) => number) {
  const id = el.id;
  const hw = g.width / 2;
  const arrives = Math.abs(g.z1 - R.lv) < 1;
  let cutDone = false;
  const walk: PointLike[] = [];
  for (const r of g.runs) {
    const at = (u: number, v: number) => G.add(G.add(r.a, G.mul(r.d, u)), G.mul(r.nrm, v));
    // u along the run where the cut plane crosses the nosing line
    const uc = arrives ? Infinity : ((R.cut - r.zs) / g.R) * g.tread;
    const uMax = Math.min(r.len, Math.max(0, uc));
    const visibleRun = arrives || r.zs < R.cut;
    if (!visibleRun) { continue; }
    push({ id, cat: 'stair', t: 'poly', pts: [at(0, -hw), at(r.len, -hw), at(r.len, hw), at(0, hw)], z: 42, pick: 'area' });
    for (let k = 0; k < r.n; k++) {
      const u = k * g.tread;
      if (u > uMax + 0.5) break;
      push({ id, cat: 'stair', t: 'line', a: at(u, -hw), b: at(u, hw), stroke: BLACK, w: 'proj', z: 43, pick: 'none' });
    }
    push({ id, cat: 'stair', t: 'line', a: at(0, -hw), b: at(uMax, -hw), stroke: BLACK, w: 'proj', z: 43, pick: 'none' });
    push({ id, cat: 'stair', t: 'line', a: at(0, hw), b: at(uMax, hw), stroke: BLACK, w: 'proj', z: 43, pick: 'none' });
    walk.push(at(0, 0), at(Math.min(r.len, uMax), 0));
    if (!arrives && uc < r.len && !cutDone) {
      // break line across the run at the cut
      const u1 = Math.max(0, uc - g.tread * 0.2), u2 = u1 + g.tread * 0.6;
      const zig = [at(u1, -hw - 50), at(u1 + g.tread * 0.15, -hw * 0.2), at(u1 + g.tread * 0.45, hw * 0.2), at(u2, hw + 50)];
      push({ id, cat: 'stair', t: 'pl', pts: zig, stroke: BLACK, w: 'proj', z: 44, pick: 'none' });
      cutDone = true;
      break;
    }
  }
  if (arrives || !cutDone) {
    for (const l of g.landings) if (arrives || l.z <= R.cut) push({ id, cat: 'stair', t: 'pl', pts: l.poly, closed: true, stroke: BLACK, w: 'proj', z: 43, pick: 'edge' });
  }
  if (walk.length >= 2) {
    const clean = walk.filter((p, i) => { return i === 0 || G.dist(p, walk[i - 1]) > 1; });
    push({ id, cat: 'stair', t: 'pl', pts: clean, stroke: BLACK, w: 'thin', z: 44, pick: 'none' });
    const end = clean[clean.length - 1], prev = clean[clean.length - 2] || clean[0];
    const dirv = G.norm(G.sub(end, prev));
    const ah = paper(2.5);
    const p1 = G.add(G.sub(end, G.mul(dirv, ah)), G.mul(G.perp(dirv), ah * 0.4));
    const p2 = G.sub(G.sub(end, G.mul(dirv, ah)), G.mul(G.perp(dirv), ah * 0.4));
    push({ id, cat: 'stair', t: 'poly', pts: [end, p1, p2], fill: BLACK, z: 44, pick: 'none' });
    push({ id, cat: 'stair', t: 'text', p: clean[0], text: arrives ? 'DN' : 'UP', size: paper(2.2), align: 'center', base: 'top', color: BLACK, z: 44, pick: 'none' });
  }
}
