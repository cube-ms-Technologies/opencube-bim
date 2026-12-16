// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Railings in plans, one at a time: the part of each below the cut (a railing is cut with its stair).
import { BLACK } from '../../src/plugin/views.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { RailingGeo } from './geom.js';

// What a plan pass hands the railings it draws (src/views/display.js): the view's range (cut height, depth), and where its items go
// (src/views/display.js draws each by its t).
interface PlanCtx { R: { cut: number; depth: number }; push(item: { id: string; cat: string; t: string; [field: string]: unknown }): void }

export const planRailings = { elements: [{ cats: ['railing'], draw: drawRailing }] };

function drawRailing({ R, push }: PlanCtx, el: ElementRec, g: RailingGeo) {
  if (g.z0 > R.cut || g.z1 < R.depth) return;
  const runs: number[][][] = [];
  let cur: number[][] = [];
  for (let i = 0; i < g.path.length; i++) {
    const p = g.path[i];
    if (p[2] <= R.cut) cur.push([p[0], p[1]]);
    const q = g.path[i + 1];
    if (!q) break;
    if ((p[2] <= R.cut) !== (q[2] <= R.cut)) {
      const t = (R.cut - p[2]) / (q[2] - p[2]);
      cur.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      if (p[2] > R.cut) continue;
      runs.push(cur); cur = [];
    }
  }
  if (cur.length) runs.push(cur);
  for (const pts of runs) if (pts.length >= 2) push({ id: el.id, cat: 'railing', t: 'pl', pts, stroke: BLACK, w: 'proj', z: 46, pick: 'edge' });
}
