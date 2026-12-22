// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC walls read in as walls: the location line and thickness from the body (or its faces), the
// layered type, the storey, base and top, and a profile where the wall is not a box; what it read
// is kept for the doors and windows (imp.wallInfo). `imp` is the importer (plugins/io-ifc-import).
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { arcFromBulge, arcParam, bulgeThrough } from '../../src/geometry/regen.js';
import { v3, fx, round1, round6, round2, lowOf, highOf } from '../../src/io/ifcMath.js';
import { psetName } from '../../src/plugin/io.js';
import { WALL_FUNCTIONS } from './params.js';
                                                                                   
                                                    
                                                                                                 

// A face of a faceted body: its outline and holes, as points in the model [x, y, z].
                                                              
// A wall's axis in plan: its two ends, and its arc (with its bulge) where it is curved.
                                                                                      

export function readWall(imp          , id        )          {
  const p = imp.L(id);
  if (!p) return false;
  const F = imp.placement(p.ObjectPlacement);
  const items = imp.bodyItems(p, F);
  if (!items.length) return false;
  const exts = items.map((x) => imp.extrusion(x.item, x.frame));
  const vertical = exts.every((e) => e && Math.abs(e.dirW[2]) > 0.999);
  const ax = wallAxis(imp, p, F);
  const pts3             = [];
  let faces                    = null;
  if (vertical) {
    for (const e of exts               ) for (const q of e.prof.outer) { const w = e.toW(q); pts3.push(w, v3.add(w, v3.mul(e.dirW, e.depth))); }
  } else {
    if (!ax) return false; // faceted body without an axis: generic
    faces = imp.facePolys(items);
    for (const f of faces) pts3.push(...f.outer);
  }
  if (pts3.length < 3) return false;
  let z0 = Infinity, z1 = -Infinity;
  for (const q of pts3) { z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
  const e0 = exts[0];
  if (vertical && exts.length === 1 && e0) [z0, z1] = imp.trimmedZ(e0, z0, z1);
  const plan = pts3.map((q) => [q[0], q[1]]);
  // Axis, thickness and the centre line's offset to the left of the axis.
  let A          , B          , arc                                   = null, T        , centreOff        , rc = 0;
  if (ax?.arc) {
    const ac = ax.arc;
    arc = ac;
    const rs = plan.map((q) => G.dist(q, ac.c));
    const rMin = lowOf(rs), rMax = highOf(rs);
    T = rMax - rMin;
    rc = (rMin + rMax) / 2;
    centreOff = arc.sigma * (rc - arc.R);
    A = ax.a; B = ax.b;
  } else if (ax) {
    A = ax.a; B = ax.b;
    const n = G.perp(G.norm(G.sub(B, A)));
    const s = plan.map((q) => G.dot(G.sub(q, A), n));
    const sMin = lowOf(s), sMax = highOf(s);
    T = sMax - sMin;
    centreOff = (sMin + sMax) / 2;
  } else {
    // No axis: the oriented rectangle of the largest extruded footprint.
    const ext = (exts               ).sort((a, b) => Math.abs(G.polyArea(b.prof.outer)) * b.depth - Math.abs(G.polyArea(a.prof.outer)) * a.depth)[0];
    const poly = ext.prof.outer.map((q) => { const w = ext.toW(q); return [w[0], w[1]]; });
    const hull = G.convexHull(poly);
    let best                                = null;
    for (let i = 0; i < hull.length; i++) {
      const e = G.sub(hull[(i + 1) % hull.length], hull[i]);
      const L = G.len(e);
      if (!best || L > best.L) best = { L, d: G.norm(e) };
    }
    if (!best) return false;
    const d = best.d, n = G.perp(d), o = poly[0];
    const s = poly.map((q) => G.dot(G.sub(q, o), n));
    const sMin = lowOf(s), sMax = highOf(s);
    T = sMax - sMin;
    const mid = (sMin + sMax) / 2;
    const left = poly.filter((_q, i) => s[i] > mid), right = poly.filter((_q, i) => s[i] <= mid);
    if (!left.length || !right.length) return false;
    const span = (pts            ) => { const t = pts.map((q) => G.dot(G.sub(q, o), d)); return [lowOf(t), highOf(t)]; };
    const [l0, l1] = span(left), [r0, r1] = span(right);
    const t0 = (l0 + r0) / 2, t1 = (l1 + r1) / 2;
    const area = Math.abs(G.polyArea(poly));
    if (t1 - t0 < 1 || T < 1 || Math.abs(area - (t1 - t0) * T) > 0.15 * (t1 - t0) * T + 1e4) return false; // not a straight wall
    A = G.add(G.add(o, G.mul(d, t0)), G.mul(n, mid));
    B = G.add(G.add(o, G.mul(d, t1)), G.mul(n, mid));
    centreOff = 0;
  }
  if (!(T > 5)) return false;
  // Layers and the location line: keep the axis when it lies on a recognisable layer plane.
  const { layers } = imp.layersOf(id, T)                             ; // (given a thickness, the importer always gives layers)
  const Tl = layers.reduce((s, l) => s + l.thk, 0);
  const leftFace = centreOff + T / 2; // depth of the axis below the left (exterior) face
  // (the core: its first layer and those next to it, as ./geom.js has it)
  const coreIdx = layers.findIndex((l) => l.core);
  let coreEnd = coreIdx;
  while (coreEnd + 1 < layers.length && layers[coreEnd + 1].core) coreEnd++;
  const coreA = layers.slice(0, coreIdx).reduce((s, l) => s + l.thk, 0), coreB = coreA + layers.slice(coreIdx, coreEnd + 1).reduce((s, l) => s + l.thk, 0);
  const cands                           = [['center', Tl / 2], ['finExt', 0], ['finInt', Tl], ['coreCenter', (coreA + coreB) / 2], ['coreExt', coreA], ['coreInt', coreB]];
  let loc = cands.find(([, depth]) => Math.abs(leftFace - depth) < 0.6)?.[0];
  if (!loc) {
    loc = 'center';
    if (arc) { const k = rc / arc.R; A = G.add(arc.c, G.mul(G.sub(A, arc.c), k)); B = G.add(arc.c, G.mul(G.sub(B, arc.c), k)); }
    else { const n = G.perp(G.norm(G.sub(B, A))); A = G.add(A, G.mul(n, centreOff)); B = G.add(B, G.mul(n, centreOff)); }
  }
  A = round2(A); B = round2(B);
  const bulge = arc ? round6(arc.bulge) : 0;
  const locArc = arc ? arcFromBulge(A, B, bulge) : null;
  const d = G.norm(G.sub(B, A));
  const Lc = locArc ? rc * Math.abs(locArc.sweep) : G.dist(A, B);
  if (!(Lc > 5)) return false;
  const profile = faces ? wallProfile(imp, faces, { arc: locArc, rc, A, d, z0, z1, Lc }) : null;
  const levelId = imp.levelFor(id, z0);
  const lvEl = imp.elev(levelId);
  const top = profile ? null : imp.levelAt(z1);
  const ft = imp.famType(id, 'Wall');
  const ext = imp.pset(id, 'Pset_WallCommon', 'IsExternal');
  const loadBearing = imp.pset(id, 'Pset_WallCommon', 'LoadBearing');
  // its type's function where the file says it (the app writes it), else from IsExternal or the type's name
  const said = imp.pset(id, psetName('Wall'), 'Function');
  const fn = typeof said === 'string' && WALL_FUNCTIONS.includes(said) ? said : ext === false ? 'Interior' : ext === true ? 'Exterior' : (/ext/i.test(ft.name) ? 'Exterior' : 'Interior');
  const sig = layers.map((l) => `${l.mat}:${l.thk}${l.core ? ':core' : ''}`).join('|');
  // the type it takes: of the name it would be made with, or its IFC type's (and "Name (2)", as one made
  // beside another of that name is called), and of the same layers, the material, thickness and core of each
  const name = ft.name || ft.typeName || `Imported - ${Math.round(Tl)}mm`;
  const names = new Set([name, ft.typeName].filter(Boolean));
  const typeId = imp.getType('wall', `${ft.family}|${ft.name}|${sig}`,
    (t) => !t.curtain && names.has(t.name.replace(/ \(\d+\)$/, '')) && (t.layers || []).length === layers.length && (t.layers || []).every((l       , i        ) => l.mat === layers[i].mat && Math.abs(l.thk - layers[i].thk) < 0.6 && !!l.core === !!layers[i].core),
    () => ({ family: 'Wall', name, function: fn, layers, structural: loadBearing === true || undefined }));
  const el = {
    cat: 'wall', typeId, a: A, b: B, ...(bulge ? { bulge } : {}), baseLevel: levelId, baseOffset: round1(z0 - lvEl),
    topLevel: top && top.elevation > z0 + 1 ? top.id : null, topOffset: 0, height: round1(z1 - z0),
    loc, flip: false, roomBounding: true, structural: loadBearing === true, mark: imp.S(p.Tag) || undefined, ifcGuid: imp.S(p.GlobalId),
    ...(profile ? { profile } : {}),
  };
  const w = imp.doc.addEl(el);
  imp.bump('wall');
  imp.wallInfo.set(id, { el: w, A, d, arc: locArc, rc, Lc, z0, z1 });
  return true;
}

// ---------------------------------------------------------------- walls
// Axis (reference line) of a wall in world plan coordinates: { a, b, arc (arcFromBulge + bulge) | null }.
function wallAxis(imp          , p           , F       )                  {
  for (const r of imp.reps(p, 'Axis')) {
    for (const ir of imp.list(r.Items)) {
      const c = imp.LR(ir);
      if (!c) continue;
      let pts                    = null, curved = false;
      if (imp.is(c, imp.W.IFCTRIMMEDCURVE)) {
        const t = imp.trimmedArc(c);
        if (!t) continue;
        pts = t.points;
        curved = !t.line;
      } else pts = imp.curvePoints(c);
      if (!pts || pts.length < 2) continue;
      const w = pts.map((q) => fx.apply(F, q));
      const a = [w[0][0], w[0][1]], b = [w[w.length - 1][0], w[w.length - 1][1]];
      if (G.dist(a, b) < 1) continue;
      if (!curved) return { a, b, arc: null };
      const m = w[Math.floor(w.length / 2)];
      const bulge = bulgeThrough(a, b, [m[0], m[1]]);
      const arc = arcFromBulge(a, b, bulge);
      return { a, b, arc: arc ? { ...arc, bulge } : null };
    }
  }
  return null;
}

// Elevation outline (u along the centre line, z) of a faceted wall body, or null for a plain rectangle.
function wallProfile(imp          , faces            , w                                                                                           ) {
  const wa = w.arc;
  const uOf = wa ? (q          ) => arcParam(wa, q) * w.rc : (q          ) => G.dot(G.sub([q[0], q[1]], w.A), w.d);
  const shapes                                               = [];
  for (const f of faces) {
    const outer = f.outer.map((q) => [uOf(q), q[2]]);
    if (Math.abs(G.polyArea(outer)) < 1) continue;
    shapes.push({ outer, holes: (f.holes || []).map((h) => h.map((q) => [uOf(q), q[2]])) });
  }
  if (!shapes.length) return null;
  const box = [[0, w.z0 - 1], [w.Lc, w.z0 - 1], [w.Lc, w.z1 + 1], [0, w.z1 + 1]];
  const out = C.intersection(C.union(shapes), [box]).sort((a, b) => C.shapeArea(b) - C.shapeArea(a));
  if (!out.length) return null;
  const full = w.Lc * (w.z1 - w.z0);
  if (out.length === 1 && !out[0].holes.length && C.shapeArea(out[0]) > full * 0.995) return null;
  if (out.length > 1) imp.warn('A wall body had several separate pieces in elevation; only the largest was kept as its profile.');
  const tr = (r        ) => G.cleanPoly(r.map(([u, z]) => [round1(Math.max(0, Math.min(w.Lc, u))), round1(z - w.z0)]), 0.5);
  const outer = tr(out[0].outer);
  if (outer.length < 3) return null;
  return { L: round1(w.Lc), outer, holes: out[0].holes.map(tr).filter((h) => h.length >= 3) };
}
