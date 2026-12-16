// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A linked DXF in plans: its lines, polylines, circles, arcs and text under the model, on its storey
// or in the one view it was linked into. Its points and lines can be snapped to.
import * as G from '../../src/core/geom.js';
import type { ElementRec, ViewRec } from '../../src/plugin/model.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { CadEntity } from '../../src/plugin/io.js';

/** A linked drawing's record: its offset is a point (where other classes' is a length), and it keeps what it draws. */
export interface CadLink {
  id: string;
  name?: string;
  offset?: number[];
  rot?: number;
  scale?: number;
  mirrored?: boolean;
  color?: string;
  entities?: CadEntity[];
}

/** What a plan's pass is given (buildPlan in src/views/display.js): the part of it a linked drawing uses. */
export interface PlanPassContext {
  view: ViewRec;
  /** Every element of the project. */
  all: readonly ElementRec[];
  /** Whether the view shows an element. */
  shown(el: ElementRec): boolean;
  /** Adds an item to the plan's display list. */
  push(item: object): unknown;
  /** Adds a point to snap to. */
  pt(p: PointLike, kind: string, id: string): void;
  /** Adds a line to snap to. */
  seg(a: PointLike, b: PointLike, id: string): void;
  [field: string]: unknown;
}

export function planCadLinks(ctx: PlanPassContext) {
  const { view, push, pt, seg, shown, all } = ctx;
  for (const el of all) {
    if (el.cat !== 'cadLink' || !shown(el)) continue;
    if (el.viewId ? el.viewId !== view.id && el.viewId !== view.partOf : el.levelId !== view.levelId) continue;
    // (mirrored: the drawing is turned over, its y the other way, before it is scaled, turned and moved)
    const cad = el as CadLink;
    const off = cad.offset || [0, 0], rot = el.rot || 0, sc = el.scale || 1, flip = el.mirrored ? -1 : 1;
    const xf = (p: PointLike): Vec2 => G.add(G.rotate(G.mul([p[0], flip * p[1]], sc), rot), off);
    for (const ent of cad.entities || []) {
      if (ent.t === 'line') {
        const a = xf(ent.a), b = xf(ent.b);
        push({ id: el.id, cat: 'cadLink', t: 'line', a, b, stroke: el.color || '#7d8a99', w: 'fine', z: 2, pick: 'edge' });
        pt(a, 'end', el.id); pt(b, 'end', el.id); pt(G.mid(a, b), 'mid', el.id); seg(a, b, el.id);
      } else if (ent.t === 'pl') {
        const pts = ent.pts.map(xf);
        push({ id: el.id, cat: 'cadLink', t: 'pl', pts, closed: ent.closed, stroke: el.color || '#7d8a99', w: 'fine', z: 2, pick: 'edge' });
        pts.forEach((p: Vec2, i: number) => { pt(p, 'end', el.id); if (i) { seg(pts[i - 1], p, el.id); pt(G.mid(pts[i - 1], p), 'mid', el.id); } });
        if (ent.closed && pts.length > 2) seg(pts[pts.length - 1], pts[0], el.id);
      } else if (ent.t === 'circle') {
        push({ id: el.id, cat: 'cadLink', t: 'circle', c: xf(ent.c), r: ent.r * sc, stroke: el.color || '#7d8a99', w: 'fine', z: 2, pick: 'edge' });
        pt(xf(ent.c), 'center', el.id);
      } else if (ent.t === 'arc') {
        // (turned over, an arc runs the other way round: from the mirror of its end to the mirror of its start)
        const [a0, a1] = flip < 0 ? [rot - ent.a1, rot - ent.a0] : [ent.a0 + rot, ent.a1 + rot];
        push({ id: el.id, cat: 'cadLink', t: 'arc', c: xf(ent.c), r: ent.r * sc, a0, a1, stroke: el.color || '#7d8a99', w: 'fine', z: 2, pick: 'edge' });
      } else if (ent.t === 'text') {
        // turned over, a text takes the place of its mirror image and still reads forwards: along the mirrored direction,
        // hanging from its line, or back along it, its alignment the other way (one that started at its point ends there)
        const dir = rot + flip * (ent.rot || 0), back = flip < 0 && Math.cos(dir) < -1e-9;
        const align: 'left' | 'center' | 'right' = ent.align === 'center' || ent.align === 'right' ? ent.align : 'left';
        push({ id: el.id, cat: 'cadLink', t: 'text', p: xf(ent.p), text: ent.text, size: ent.h * sc, rot: back ? dir + Math.PI : dir, align: back ? ({ left: 'right', right: 'left', center: 'center' } as const)[align] : align, base: flip < 0 && !back ? 'top' : 'bottom', color: '#7d8a99', z: 2, pick: 'none' });
      }
    }
  }
}
