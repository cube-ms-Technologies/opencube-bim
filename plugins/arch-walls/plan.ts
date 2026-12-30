// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walls in plans: cut walls with their layers and hatch at the view's detail, walls seen below
// the cut or beyond it, curtain walls as their panels and bars, a wall's centre line and ends for
// snapping. Drawn one wall at a time (a plan view keeps what each drew); the outline around the cut
// walls is drawn from all of them together, after.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { wallFrame, wallBand, wallCover, wallGaps, arcPoints, wallSection, wallEndCut } from '../../src/geometry/regen.js';
import { cutKey } from '../../src/model/overrides.js';
import { PAT_COLOR, BLACK, sameValue } from '../../src/views/display.js';
import { drawCurtain } from './curtain.js';
import type { Turned } from './parts.js';
import type { PointLike } from '../../src/core/geom.js';
import type { Shape as ClipShape } from '../../src/core/clip.js';
import type { Regen, Shape, Vec2 } from '../../src/plugin/geometry.js';
import type { Doc, ElementRec, ViewRec } from '../../src/plugin/model.js';
import type { WallG } from './geom.js';
import { entryIn, hasEnds } from '../../src/plugin/model.js';

/** An item a wall draws in a plan (src/views/display.js draws it by its t: 'poly', 'pl', 'shapes'): its element, class, depth, how it is picked, halftone, and its kind's fields. */
export interface PlanItem { id: string | null; cat: string; t: string; z: number; pick: string; ht: boolean; [field: string]: unknown }
/** Adds an item to the plan. */
export type PlanPush = (item: PlanItem) => void;
// What a plan pass hands the walls it draws (src/views/display.js): the project and the view with its range (cut height, depth), its
// detail, whether it is a ceiling plan, where items go, snap points and lines, whether an element is halftone, and what the pass keeps
// for its end (keep).
interface PlanCtx {
  doc: Doc;
  regen: Regen;
  view: ViewRec;
  R: { cut: number; depth: number };
  detail: string;
  rcp: boolean;
  push: PlanPush;
  pt(p: PointLike, kind: string, id: string): void;
  seg(a: PointLike, b: PointLike, id: string): void;
  halftone(el: ElementRec): boolean;
  keep(k: CutWall): void;
}
// A cut wall's shapes, kept for the outline round the cut walls: its group (halftone, and the override of its cut lines), and the wall
// it is outlined apart for (of).
interface CutWall { gk: string; ht: boolean; of: string | undefined; shapes: Shape[] }
// The union of a group's outlines, and the outlines it was made of.
interface KeptUnion { list: Shape[]; shapes: ClipShape[] }

/** The pass (planDisplay.register('walls', ...)). */
export const planWalls = {
  elements: [{
    cats: ['wall'],
    draw: drawWall,
    // walls whose cut lines an override draws differently are outlined apart
    reads: ({ doc, regen, view }: PlanCtx, w: ElementRec) => cutKey(doc, regen, view, w),
  }],
  after: outlineCutWalls,
};

// The spans [u0, u1] of an outline along the wall at height z.
function spansAt(ring: Vec2[], z: number): [number, number][] {
  const us: number[] = [], zz = z + 0.013;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    if ((p[1] - zz) * (q[1] - zz) < 0) us.push(p[0] + ((zz - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
  });
  us.sort((a, b) => a - b);
  return us.flatMap((u, i) => (i % 2 || i + 1 >= us.length ? [] : [[u, us[i + 1]] as [number, number]]));
}

/**
 * The wraps in a plan cut at height z: for each finish turned in, the bands it takes beside the openings, and the lines at their edges.
 * Null where there are none (a wall whose faces lean shows its layers straight).
 */
function wrapPlan(g: WallG, z: number): { ext: Vec2[][]; int: Vec2[][]; lines: Vec2[][] } | null {
  const W = g.wrap;
  if (!W || g.taper || g.sectionZ !== undefined) return null;
  const at = (u: number, o: number): Vec2 => {
    const off = g.extOff - g.s * o;
    if (!g.arc) return G.add(g.a, G.add(G.mul(g.d, u), G.mul(g.n, off)));
    const a = g.arc.a0 + ((g.arc.sweep >= 0 ? 1 : -1) * u) / g.arc.rc;
    return G.add(g.arc.c, G.fromAngle(a, g.arc.R + g.arc.sigma * off));
  };
  const along = (u0: number, u1: number, o: number) => {
    const p = at(u0, o), q = at(u1, o);
    return g.arc ? arcPoints(g.arc, g.arc.R + g.arc.sigma * (g.extOff - g.s * o), p, q) : [p, q];
  };
  const out = { ext: [] as Vec2[][], int: [] as Vec2[][], lines: [] as Vec2[][] };
  for (const k of ['ext', 'int'] as const) for (const ring of W[k]?.rings ?? []) for (const [u0, u1] of spansAt(ring, z)) {
    const t = W[k] as Turned;
    for (const [a, b] of [[Math.max(0, u0 - t.thk), u0], [Math.min(g.L, u1 + t.thk), u1]]) {
      if (Math.abs(b - a) < 0.5 || b < -0.5 || b > g.L + 0.5) continue; // (past the wall's end)
      out[k].push([...along(a, b, t.o), ...along(a, b, W.mid).reverse()]);
      out.lines.push([at(a, t.o), ...along(a, b, W.mid)]);
    }
  }
  return out;
}

function drawWall(ctx: PlanCtx, w: ElementRec, g0: WallG) {
  const { doc, view, R, detail, rcp, push, pt, seg, halftone, keep } = ctx;
  if (!hasEnds(w)) return; // (it has geometry, so it has its ends)
  // tapered and slanted walls are cut where the view cuts them
  const g = wallSection(g0, R.cut) as WallG;
  const ht = halftone(w);
  const id = w.id;
  // snaps on location line, faces and ends
  pt(w.a, 'end', id); pt(w.b, 'end', id);
  if (g.arc) {
    pt(wallFrame(g, g.L * 0.5).p, 'mid', id);
    pt(g.arc.c, 'center', id);
    for (let i = 0; i < g.poly.length; i += 1) seg(g.poly[i], g.poly[(i + 1) % g.poly.length], id);
  } else {
    pt(G.mid(w.a, w.b), 'mid', id); seg(w.a, w.b, id);
    seg(g.Ls, g.Le, id); seg(g.Rs, g.Re, id);
  }
  pt(g.Ls, 'end', id); pt(g.Le, 'end', id); pt(g.Rs, 'end', id); pt(g.Re, 'end', id);
  if (rcp ? !(g.z0 <= R.cut && g.z1 >= R.cut) : false) return;
  // The cut follows the wall's elevation shape: openings and edited profiles leave gaps.
  const isCut = g.z0 <= R.cut && g.z1 >= R.cut && (g.curtain || wallCover(g, R.cut).length > 0);
  if (isCut) {
    const gaps = g.curtain ? [] : wallGaps(g, R.cut).map(([u0, u1]) => wallBand(g, u0, u1, g.T + 20));
    if (g.curtain) {
      drawCurtain(g, id, push, ht, R.cut);
      return;
    }
    const shapes = gaps.length ? C.difference([g.poly], gaps) : [{ outer: g.poly, holes: [] }];
    // cut walls are outlined together (outlineCutWalls), apart from those halftone or with their cut lines overridden
    const ck = cutKey(doc, ctx.regen, view, w);
    keep({ gk: `${ht ? 1 : 0}|${ck}`, ht, of: ck ? id : undefined, shapes });
    push({ id, cat: 'wall', t: 'shapes', shapes, z: 50, pick: 'area', ht, cut: true });
    if (detail !== 'coarse') {
      const wrap = wrapPlan(g, R.cut); // (its finishes turned in at the openings)
      g.layerPolys.forEach((lp, i) => {
        const m = doc.mat(lp.mat);
        if (!m?.cut || m.cut === 'none') return;
        const own = wrap && (i === 0 ? wrap.ext : i === g.layerPolys.length - 1 ? wrap.int : null);
        const band = own?.length ? C.union([lp.poly, ...own]) : [lp.poly], off = wrap && !own?.length ? [...gaps, ...wrap.ext, ...wrap.int] : gaps;
        const ls = off.length ? C.difference(band, off) : [{ outer: lp.poly, holes: [] }];
        push({ id, cat: 'wall', t: 'shapes', shapes: ls, fill: { pat: m.cut, color: PAT_COLOR }, z: 51, pick: 'none', ht, cut: true });
      });
      const extIsLeft = g.s > 0;
      const at = (Lp: PointLike, Rp: PointLike, o: number) => (extIsLeft ? G.lerp(Lp, Rp, o / g.T) : G.lerp(Rp, Lp, o / g.T));
      // (an end through the point where three or more walls meet is crossed where wallEndCut says)
      const cutS = g.Hs && wallEndCut(g, g, undefined, 's'), cutE = g.He && wallEndCut(g, g, undefined, 'e');
      const atS = (o: number) => (cutS ? cutS.at(o) : at(g.Ls, g.Rs, o)), atE = (o: number) => (cutE ? cutE.at(o) : at(g.Le, g.Re, o));
      for (let i = 1; i < g.layerPolys.length; i++) {
        const o = g.layerPolys[i].o0;
        const line = g.arc
          ? arcPoints(g.arc, g.arc.R + g.arc.sigma * (g.extOff - g.s * o), atS(o), atE(o))
          : [atS(o), atE(o)];
        const isCore = Math.abs(o - g.coreA) < 0.1 || Math.abs(o - g.coreB) < 0.1;
        const off = wrap ? [...gaps, ...wrap.ext, ...wrap.int] : gaps;
        for (const l of off.length ? C.clipLines([line], off, 'difference') : [line]) {
          push({ id, cat: 'wall', t: 'pl', pts: l, stroke: BLACK, w: isCore ? 'medium' : 'fine', z: 52, pick: 'none', ht, cut: true });
        }
      }
      for (const pts of wrap ? C.clipLines(wrap.lines, gaps, 'difference') : []) {
        push({ id, cat: 'wall', t: 'pl', pts, stroke: BLACK, w: 'fine', z: 52, pick: 'none', ht, cut: true });
      }
    } else if (view.coarseFill) {
      push({ id, cat: 'wall', t: 'shapes', shapes, fill: '#5b5b5b', z: 51, pick: 'none', ht, cut: true });
    }
    // a leaning wall's foot, seen below the cut where it reaches past the cut
    if (g0.lean && g0.z0 >= R.depth - 1) {
      const foot = wallSection(g0, g0.z0).poly;
      for (const l of C.clipLines([[...foot, foot[0]]], shapes, 'difference')) push({ id, cat: 'wall', t: 'pl', pts: l, stroke: BLACK, w: 'proj', z: 30, pick: 'none', ht });
    }
  } else if (g0.z1 < R.cut && g0.z1 >= R.depth - 1) {
    push({ id, cat: 'wall', t: 'poly', pts: g0.poly, stroke: BLACK, w: 'proj', z: 30, pick: 'area', ht });
    // a leaning wall seen from above: its top as well as its foot
    if (g0.lean) push({ id, cat: 'wall', t: 'poly', pts: wallSection(g0, g0.z1).poly, stroke: BLACK, w: 'proj', z: 30, pick: 'area', ht });
  }
}

// The outline around the cut walls, one for each group, in the order the groups were met. The
// union of a group is kept (memo) while the outlines it is made of stay the same: working it out
// is most of what the walls cost.
function outlineCutWalls({ push }: PlanCtx, kept: readonly (CutWall | null | undefined)[], memo: { unions?: Map<string, KeptUnion> }) {
  const cutGroups = new Map<string, { ht: boolean; of: string | undefined; list: Shape[] }>();
  for (const k of kept) {
    if (!k) continue;
    entryIn(cutGroups, k.gk, () => ({ ht: k.ht, of: k.of, list: [] })).list.push(...k.shapes);
  }
  const before = memo.unions || new Map<string, KeptUnion>(), now = new Map<string, KeptUnion>();
  for (const [gk, { list, ht, of }] of cutGroups) {
    if (!list.length) continue;
    let u = before.get(gk);
    if (!u || !sameValue(u.list, list)) u = { list, shapes: C.union(list) };
    now.set(gk, u);
    for (const s of u.shapes) {
      for (const ring of [s.outer, ...s.holes]) push({ id: null, of, cat: 'wall', t: 'pl', pts: ring, closed: true, stroke: BLACK, w: 'cut', z: 60, pick: 'none', ht });
    }
  }
  memo.unions = now;
}
