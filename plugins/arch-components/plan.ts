// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Placed objects in plans: the plan symbol of the object's definition, or the outline of a built-in shape.
import * as G from '../../src/core/geom.js';
import { pushFamilyPlan, BLACK } from '../../src/views/display.js';
import type { PointLike } from '../../src/core/geom.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { PlanContext, Push } from '../../src/plugin/views.js';
import type { FurnitureGeo } from './geom.js';

// The pass, one placed object at a time.
export const planFurniture = {
  elements: [{
    cats: ['furniture'],
    draw({ R, push, pt, inRange }: PlanContext, el: ElementRec, g: FurnitureGeo) {
      // interior library items carry their own overhead symbols (wall cabinets dashed): shown up to the view's top
      if (g.family?.lib ? !inRange(g) : g.z0 > R.cut || g.z1 < R.depth) return;
      drawFurniture(el, g, push);
      pt(g.p, 'center', el.id);
    },
  }],
};

// The plan symbol of one placed object.
function drawFurniture(el: ElementRec, g: FurnitureGeo, push: Push) {
  const id = el.id;
  if (g.family) {
    push({ id, cat: el.cat, t: 'poly', pts: g.rect, z: 48, pick: 'area' });
    const c = Math.cos(g.rot), s = Math.sin(g.rot);
    const map = (q: PointLike) => [g.p[0] + q[0] * c - q[1] * s, g.p[1] + q[0] * s + q[1] * c];
    if (g.family.plan?.length) pushFamilyPlan(el, g.family.plan, map, push, g.rot);
    else push({ id, cat: el.cat, t: 'poly', pts: g.rect, stroke: BLACK, w: 'proj', z: 48, pick: 'none' });
    return;
  }
  const ax = [Math.cos(g.rot), Math.sin(g.rot)], ay = [-Math.sin(g.rot), Math.cos(g.rot)];
  const at = (x: number, y: number) => G.add(G.add(g.p, G.mul(ax, x)), G.mul(ay, y));
  const R = (x0: number, y0: number, x1: number, y1: number, w = 'proj') => push({ id, cat: 'furniture', t: 'poly', pts: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], stroke: BLACK, w, z: 48, pick: 'none' });
  const w = g.w / 2, d = g.d * 0.5;
  push({ id, cat: 'furniture', t: 'poly', pts: g.rect, stroke: BLACK, w: 'proj', z: 48, pick: 'area' });
  if (g.shape === 'chair') R(-w, d - 60, w, d, 'thin');
  if (g.shape === 'bed') { R(-w + 60, d - 260, -60, d - 60, 'thin'); R(60, d - 260, w - 60, d - 60, 'thin'); push({ id, cat: 'furniture', t: 'line', a: at(-w, d - 700), b: at(w, d - 700), stroke: BLACK, w: 'thin', z: 48, pick: 'none' }); }
  if (g.shape === 'sofa') { R(-w, d - 200, w, d, 'thin'); R(-w, -d, -w + 180, d - 200, 'thin'); R(w - 180, -d, w, d - 200, 'thin'); }
  if (g.shape === 'wc') { R(-w + 20, d - 180, w - 20, d, 'thin'); push({ id, cat: 'furniture', t: 'circle', c: at(0, -60), r: Math.min(w, d) * 0.75, stroke: BLACK, w: 'thin', z: 48, pick: 'none' }); }
}
