// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A roof in plans, drawn one element at a time among floors, ceilings and shafts, in the order of
// the document (planDisplay.element in src/kernel/api.js).
import { BLACK } from '../../src/plugin/views.js';
import type { PointLike } from '../../src/core/geom.js';
import type { DisplayItem } from '../../src/plugin/model.js';
import type { ElementRecord, Regen } from '../../src/plugin-api/declared.js';
import type { RoofGeo } from './geom.js';

/** What a plan gives the classes it draws, as this module reads it (src/views/display.js, buildPlan). */
interface PlanCtx {
  regen: Regen;
  /** The view range: the heights of its cut plane, its bottom and its top. */
  R: { cut: number; depth: number; top: number };
  push(item: DisplayItem): unknown;
  pt(p: PointLike, kind: string, id: string): unknown;
  seg(a: PointLike, b: PointLike, id: string): unknown;
}

/** A roof in plans: its faces where the plan sees it, its outline dashed where it is above. */
export function planRoof(ctx: PlanCtx, el: ElementRecord) {
  const { regen, R, push, pt, seg } = ctx;
  const g: RoofGeo | null = regen.get(el.id);
  if (!g) return;
  if (g.z0 <= R.cut + 1 && g.z1 >= R.depth - 1) {
    for (const f of g.faces) for (const s of f.shapes) for (const ring of [s.outer, ...s.holes]) {
      push({ id: el.id, cat: 'roof', t: 'pl', pts: ring, closed: true, stroke: BLACK, w: 'proj', z: 14, pick: 'edge' });
      ring.forEach((p, i) => { pt(p, 'end', el.id); seg(p, ring[(i + 1) % ring.length], el.id); });
    }
  } else if (g.z0 <= R.top + 600 && g.z0 > R.cut) {
    push({ id: el.id, cat: 'roof', t: 'pl', pts: g.outline, closed: true, stroke: BLACK, w: 'thin', dash: 'hidden', z: 14, pick: 'edge' });
  }
}
