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
                                                        
                                                                 
                                                                 
                                                                          
                                       
import { entryIn, hasEnds } from '../../src/plugin/model.js';

/** An item a wall draws in a plan (src/views/display.js draws it by its t: 'poly', 'pl', 'shapes'): its element, class, depth, how it is picked, halftone, and its kind's fields. */
                                                                                                                                       
/** Adds an item to the plan. */
                                                
// What a plan pass hands the walls it draws (src/views/display.js): the project and the view with its range (cut height, depth), its
// detail, whether it is a ceiling plan, where items go, snap points and lines, whether an element is halftone, and what the pass keeps
// for its end (keep).
                   
           
               
                
                                    
                 
               
                 
                                                   
                                                    
                                    
                         
 
// A cut wall's shapes, kept for the outline round the cut walls: its group (halftone, and the override of its cut lines), and the wall
// it is outlined apart for (of).
                                                                                      
// The union of a group's outlines, and the outlines it was made of.
                                                          

/** The pass (planDisplay.register('walls', ...)). */
export const planWalls = {
  elements: [{
    cats: ['wall'],
    draw: drawWall,
    // walls whose cut lines an override draws differently are outlined apart
    reads: ({ doc, regen, view }         , w            ) => cutKey(doc, regen, view, w),
  }],
  after: outlineCutWalls,
};

function drawWall(ctx         , w            , g0       ) {
  const { doc, view, R, detail, rcp, push, pt, seg, halftone, keep } = ctx;
  if (!hasEnds(w)) return; // (it has geometry, so it has its ends)
  // tapered and slanted walls are cut where the view cuts them
  const g = wallSection(g0, R.cut)         ;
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
      for (const lp of g.layerPolys) {
        const m = doc.mat(lp.mat);
        if (!m?.cut || m.cut === 'none') continue;
        const ls = gaps.length ? C.difference([lp.poly], gaps) : [{ outer: lp.poly, holes: [] }];
        push({ id, cat: 'wall', t: 'shapes', shapes: ls, fill: { pat: m.cut, color: PAT_COLOR }, z: 51, pick: 'none', ht, cut: true });
      }
      const extIsLeft = g.s > 0;
      const at = (Lp           , Rp           , o        ) => (extIsLeft ? G.lerp(Lp, Rp, o / g.T) : G.lerp(Rp, Lp, o / g.T));
      // (an end through the point where three or more walls meet is crossed where wallEndCut says)
      const cutS = g.Hs && wallEndCut(g, g, undefined, 's'), cutE = g.He && wallEndCut(g, g, undefined, 'e');
      const atS = (o        ) => (cutS ? cutS.at(o) : at(g.Ls, g.Rs, o)), atE = (o        ) => (cutE ? cutE.at(o) : at(g.Le, g.Re, o));
      for (let i = 1; i < g.layerPolys.length; i++) {
        const o = g.layerPolys[i].o0;
        const line = g.arc
          ? arcPoints(g.arc, g.arc.R + g.arc.sigma * (g.extOff - g.s * o), atS(o), atE(o))
          : [atS(o), atE(o)];
        const isCore = Math.abs(o - g.coreA) < 0.1 || Math.abs(o - g.coreB) < 0.1;
        for (const l of gaps.length ? C.clipLines([line], gaps, 'difference') : [line]) {
          push({ id, cat: 'wall', t: 'pl', pts: l, stroke: BLACK, w: isCore ? 'medium' : 'fine', z: 52, pick: 'none', ht, cut: true });
        }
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
function outlineCutWalls({ push }         , kept                                         , memo                                     ) {
  const cutGroups = new Map                                                                ();
  for (const k of kept) {
    if (!k) continue;
    entryIn(cutGroups, k.gk, () => ({ ht: k.ht, of: k.of, list: [] })).list.push(...k.shapes);
  }
  const before = memo.unions || new Map                   (), now = new Map                   ();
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
