// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Doors, windows and wall openings in plans: a door's leaf and swing, a window's frame and glass,
// an opening's edges, or the plan symbol of the object a type is made from. The tool previews
// with drawHosted.
import * as G from '../../src/core/geom.js';
import { BLACK, pushFamilyPlan } from '../../src/views/display.js';
                                                        
                                                                                  
                                                                         
                                                         

// Drawn where the host wall is shown and cut by the view (what the pass reads of the host).
const hostCut = ({ doc, regen, R, shown }             , el               ) => {
  const host = doc.el(el.hostId          );
  if (!host || !shown(host)) return false;
  const hg = regen.get(host.id);
  return !!hg && hg.z0 <= R.cut && hg.z1 >= R.cut;
};

/** The pass (planDisplay.register('hosted', ...)): one opening at a time. */
export const planHosted = {
  elements: [{
    cats: ['door', 'window', 'opening'],
    reads: hostCut,
    draw(ctx             , el               , g            ) { if (hostCut(ctx, el)) drawHosted(el, g, ctx.push, ctx.pt, ctx.R, ctx.detail); },
  }],
};

export function drawHosted(el                             , g             , push      , pt      , R                 , _detail        ) {
  const id = el.id, cat = el.cat;
  const t                      = g.type || {};
  const hw = g.w / 2;
  const at = (u        , v        ) => G.add(G.add(g.c, G.mul(g.d, u)), G.mul(g.n, v));
  const T2 = g.T / 2;
  const rect = [at(-hw, -T2), at(hw, -T2), at(hw, T2), at(-hw, T2)];
  pt(at(-hw, 0), 'end', id); pt(at(hw, 0), 'end', id); pt(g.c, 'mid', id);
  const cutHere = g.z0 <= R.cut && g.z1 >= R.cut;
  if (!cutHere) {
    push({ id, cat, t: 'poly', pts: rect, stroke: BLACK, w: 'thin', dash: 'hidden', z: 65, pick: 'area' });
    return;
  }
  push({ id, cat, t: 'poly', pts: rect, z: 64, pick: 'area' });
  if (g.family?.plan?.length) {
    const ex = g.extN;
    pushFamilyPlan(el, g.family.plan, (q           ) => [g.c[0] + g.d[0] * q[0] + ex[0] * q[1], g.c[1] + g.d[1] * q[0] + ex[1] * q[1]], push, Math.atan2(g.d[1], g.d[0]));
    return;
  }
  const extSide = G.dot(g.extN, g.n) > 0 ? 1 : -1; // +v is exterior when extSide = 1
  if (cat === 'door') {
    const fw = t.frameW || 50;
    const fd = Math.min(t.frameD || 100, g.T);
    // jambs
    if (fd > 0) {
      for (const s of [-1, 1]) {
        const pts = [at(s * hw, -fd / 2), at(s * (hw - fw), -fd * 0.5), at(s * (hw - fw), fd / 2), at(s * hw, fd / 2)];
        push({ id, cat, t: 'poly', pts, stroke: BLACK, w: 'proj', z: 66, pick: 'none' });
      }
    }
    const swing = -extSide * g.facing; // swing into the interior by default
    const vHinge = swing * (fd * 0.5);
    const lt = t.leafThk || 40;
    const leaf = (hingeU        , dirU        , len        ) => {
      // dirU: +1/-1 direction from hinge toward the closed leaf
      const H = at(hingeU, vHinge);
      const sv = G.mul(g.n, swing);
      const du = G.mul(g.d, dirU);
      const tip = G.add(H, G.mul(sv, len));
      push({ id, cat, t: 'poly', pts: [H, tip, G.add(tip, G.mul(du, lt)), G.add(H, G.mul(du, lt))], stroke: BLACK, w: 'proj', z: 67, pick: 'edge' });
      // Arcs run counter-clockwise from a0 to a1; order the two leaf positions accordingly.
      let s0 = G.angle(sv), s1 = G.angle(du);
      if (G.cross(sv, du) < 0) [s0, s1] = [s1, s0];
      push({ id, cat, t: 'arc', c: H, r: len, a0: s0, a1: s1, stroke: BLACK, w: 'fine', z: 67, pick: 'edge' });
    };
    const inner = hw - fw;
    if (g.kind === 'single') {
      const hingeSign = g.hand > 0 ? -1 : 1;
      leaf(hingeSign * inner, -hingeSign, inner * 2);
    } else if (g.kind === 'double') {
      leaf(-inner, 1, inner);
      leaf(inner, -1, inner);
    } else if (g.kind === 'sliding') {
      const pw = inner + 30;
      for (const [s, v] of [[-1, -lt], [1, lt]]) {
        const u0 = s < 0 ? -inner : inner - pw, u1 = u0 + pw;
        push({ id, cat, t: 'poly', pts: [at(u0, v - lt / 2), at(u1, v - lt / 2), at(u1, v + lt / 2), at(u0, v + lt / 2)], stroke: BLACK, w: 'proj', z: 67, pick: 'edge' });
      }
    }
  } else if (cat === 'window') {
    const fw = t.frameW || 50;
    const fd = Math.min(t.frameD || 70, g.T);
    push({ id, cat, t: 'line', a: at(-hw, T2), b: at(hw, T2), stroke: BLACK, w: 'thin', z: 66, pick: 'none' });
    push({ id, cat, t: 'line', a: at(-hw, -T2), b: at(hw, -T2), stroke: BLACK, w: 'thin', z: 66, pick: 'none' });
    for (const s of [-1, 1]) {
      push({ id, cat, t: 'poly', pts: [at(s * hw, -fd / 2), at(s * (hw - fw), -fd / 2), at(s * (hw - fw), fd / 2), at(s * hw, fd / 2)], stroke: BLACK, w: 'proj', z: 66, pick: 'none' });
    }
    if (g.kind === 'sliding') {
      push({ id, cat, t: 'line', a: at(-hw + fw, -10), b: at(fw, -10), stroke: BLACK, w: 'proj', z: 66, pick: 'none' });
      push({ id, cat, t: 'line', a: at(-fw, 10), b: at(hw - fw, 10), stroke: BLACK, w: 'proj', z: 66, pick: 'none' });
    } else {
      push({ id, cat, t: 'line', a: at(-hw + fw, -6), b: at(hw - fw, -6), stroke: BLACK, w: 'proj', z: 66, pick: 'none' });
      push({ id, cat, t: 'line', a: at(-hw + fw, 6), b: at(hw - fw, 6), stroke: BLACK, w: 'proj', z: 66, pick: 'none' });
      if (g.kind === 'casement') push({ id, cat, t: 'line', a: at(0, -fd / 2), b: at(0, fd / 2), stroke: BLACK, w: 'proj', z: 66, pick: 'none' });
    }
    // sill on the exterior face
    const vs = extSide * (T2 + 30);
    push({ id, cat, t: 'pl', pts: [at(-hw - 30, extSide * T2), at(-hw - 30, vs), at(hw + 30, vs), at(hw + 30, extSide * T2)], stroke: BLACK, w: 'thin', z: 66, pick: 'none' });
  } else {
    push({ id, cat, t: 'line', a: at(-hw, -T2), b: at(hw, T2), stroke: '#777', w: 'fine', dash: 'hidden', z: 66, pick: 'none' });
  }
}
