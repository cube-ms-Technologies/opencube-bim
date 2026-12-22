// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Profile sweeps: a closed 2D section (plugins/profiles) carried along a 3D path with mitred
// corners, for railing rails and what other plugins sweep. One description gives both the view triangles and the
// clipped extrusions IFC export writes. Millimetres, Z up.
//
// Profile axes along the path: x is the left normal of the path's plan direction, y is up
// ('vertical' mode: the section stays plumb, even where the path slopes) or perpendicular to
// the path ('normal' mode: rails tilt with a stair). Corners are mitred on the plane halfway
// between the two directions; a corner sharper than the mitre limit (or a turn back on itself)
// ends one piece and starts the next with square ends.
import * as THREE from 'three';
                                                         

const sub3 = (a      , b      )       => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a      , b      )       => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a      , s        )       => [a[0] * s, a[1] * s, a[2] * s];
const dot3 = (a      , b      )         => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a      , b      )       => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a      )         => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a      )       => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A section to sweep (plugins/profiles): its outline and holes, in its own x and y (mm). */
                                                            
/**
 * How a section is swept: along a closed path or not; `mode` 'normal' (the default) or 'vertical';
 * mirrored (flip) and moved by `off`; corners mitred unless sharper than `maxMiter` (4), or never
 * with joins 'butt'.
 */
                                                                                                                                               
/**
 * A straight segment of a swept path, from a to b: its length L and unit tangent t, its plan
 * direction d, the section's axes n (its x) and u (its y), and dir, what its mitres are measured along.
 */
                                                                                                            
/** A mitred end of a segment: the plane through p with normal m, halfway between the two directions. */
                                               
/** A segment of a piece, with its mitred ends (null where the end is square). */
                                                                                                            
/** A piece of a sweep: the section's loops at each station along it, and its segments. */
                                                                                             
/** A sweep: the section's loops as swept (sweepLoops), and its pieces. */
                                                                
/** A segment of a sweep as an extrusion (sweepExtrusions). */
                                                                                                                           

// Triangles of a 2D shape (outline CCW, holes CW): index triples into [...outer, ...holes].
export function shapeTris(loops          )        {
  const [outer, ...holes] = loops;
  const o = outer.map((p) => new THREE.Vector2(p[0], p[1]));
  const hs = holes.filter((h) => h.length >= 3).map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
  return THREE.ShapeUtils.triangulateShape(o, hs)         ; // (index triples: its declarations say number[][])
}

// The section's loops as swept: mirrored across its y axis when flipped and moved by `off`,
// outline kept counter-clockwise.
export function sweepLoops(shape         , opts               = {})           {
  const fx = opts.flip ? -1 : 1, ox = opts.off?.[0] || 0, oy = opts.off?.[1] || 0;
  const tr = (r        ) => {
    const q = r.map(([x, y]) => [fx * x + ox, y + oy]);
    return opts.flip ? q.reverse() : q;
  };
  return [tr(shape.outer), ...(shape.holes || []).filter((h) => h.length >= 3).map(tr)];
}

// Pieces of a sweep: { closed, rings: [loops of 3D points at each station], segs: [{ a, b, t, n, u,
// dir, clipA, clipB }] }. path: [[x, y, z], ...]; opts: { closed, mode, flip, off, maxMiter, joins }.
export function sweepPath(path                           , shape         , opts               = {})        {
  const mode = opts.mode || 'normal';
  const maxMiter = opts.maxMiter || 4;
  const loops = sweepLoops(shape, opts);
  const P         = [];
  for (const p of path || []) {
    const q = [+p[0], +p[1], +(p[2] || 0)];
    if (!q.every(Number.isFinite)) continue;
    if (!P.length || len3(sub3(P[P.length - 1], q)) > 0.5) P.push(q);
  }
  let closed = !!opts.closed && P.length >= 3;
  if (closed && len3(sub3(P[0], P[P.length - 1])) <= 0.5) P.pop();
  // points where the path runs straight on are not corners
  const straight = (a      , b      , c      ) => {
    const u = sub3(b, a), v = sub3(c, b), lu = len3(u), lv = len3(v);
    return lu > 0 && lv > 0 && dot3(u, v) > 0 && len3(cross3(u, v)) / (lu * lv) < 1e-7;
  };
  for (let i = 1; i + 1 < P.length;) { if (straight(P[i - 1], P[i], P[i + 1])) P.splice(i, 1); else i++; }
  if (closed) {
    while (P.length > 3 && straight(P[P.length - 1], P[0], P[1])) P.shift();
    while (P.length > 3 && straight(P[P.length - 2], P[P.length - 1], P[0])) P.pop();
  }
  if (P.length < 2) return { loops, pieces: [] };
  if (P.length < 3) closed = false;
  const nSeg = closed ? P.length : P.length - 1;
  const segs                 = [];
  let lastD              = null;
  for (let i = 0; i < nSeg; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const v = sub3(b, a), L = len3(v);
    if (L < 1e-6) continue;
    const t = mul3(v, 1 / L);
    const dl = Math.hypot(v[0], v[1]);
    const d       = dl < 1e-6 ? lastD || [1, 0] : [v[0] / dl, v[1] / dl];
    lastD = d;
    const n = [-d[1], d[0], 0];
    const u = mode === 'vertical' ? [0, 0, 1] : norm3(cross3(t, n));
    const dir = mode === 'vertical' ? [d[0], d[1], 0] : t; // mitres are measured along this
    segs.push({ a, b, L, t, d, n, u, dir });
  }
  if (!segs.length) return { loops, pieces: [] };
  const joinOf = (sIn              , sOut              )              => {
    if (opts.joins === 'butt') return null;
    const c = dot3(sIn.dir, sOut.dir);
    if (c < -0.94) return null;
    const m = add3(sIn.dir, sOut.dir);
    if (len3(m) < 1e-9) return null;
    const mm = norm3(m);
    if (1 / Math.max(dot3(sIn.dir, mm), 1e-9) > maxMiter) return null;
    return c > 1 - 1e-9 ? null : mm; // straight on: square section
  };
  const ringAt = (V      , s              , m             )           => loops.map((loop) => loop.map(([x, y]) => {
    let q = [V[0] + s.n[0] * x + s.u[0] * y, V[1] + s.n[1] * x + s.u[1] * y, V[2] + s.n[2] * x + s.u[2] * y];
    if (m) q = add3(q, mul3(s.dir, -dot3(sub3(q, V), m) / dot3(s.dir, m)));
    return q;
  }));
  // a closed path whose every corner mitres is one closed piece
  if (closed && segs.length >= 3) {
    const ms = segs.map((s, k) => joinOf(segs[(k - 1 + segs.length) % segs.length], s));
    if (ms.every((m, k) => m || dot3(segs[(k - 1 + segs.length) % segs.length].dir, segs[k].dir) > 1 - 1e-9)) {
      const rings = segs.map((s, k) => ringAt(s.a, segs[(k - 1 + segs.length) % segs.length], ms[k]));
      const out = segs.map((s, k) => {
        const ma = ms[k], mb = ms[(k + 1) % segs.length];
        return { ...s, clipA: ma ? { p: s.a, m: ma } : null, clipB: mb ? { p: s.b, m: mb } : null };
      });
      return { loops, pieces: [{ closed: true, rings, segs: out }] };
    }
    // otherwise open it at a corner that cannot mitre
    const k0 = ms.findIndex((m, k) => !m && dot3(segs[(k - 1 + segs.length) % segs.length].dir, segs[k].dir) <= 1 - 1e-9);
    segs.push(...segs.splice(0, Math.max(0, k0)));
  }
  const pieces               = [];
  let cur             = { closed: false, rings: [ringAt(segs[0].a, segs[0], null)], segs: [] };
  let prevM              = null;
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k], next = segs[k + 1];
    const straight = next && dot3(s.dir, next.dir) > 1 - 1e-9 && opts.joins !== 'butt';
    const m = next ? joinOf(s, next) : null;
    cur.rings.push(ringAt(s.b, s, m));
    cur.segs.push({ ...s, clipA: prevM ? { p: s.a, m: prevM } : null, clipB: m ? { p: s.b, m } : null });
    if (next && !m && !straight) { pieces.push(cur); cur = { closed: false, rings: [ringAt(next.a, next, null)], segs: [] }; }
    prevM = m;
  }
  pieces.push(cur);
  return { loops, pieces };
}

// Triangle soup (flat [x, y, z, ...]) of a sweep: sides between stations, caps at open ends.
export function sweepTriangles(sw                          )       {
  const pos       = [];
  const tri = (a      , b      , c      ) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  if (!sw?.pieces?.length) return pos;
  let tris               = null;
  for (const pc of sw.pieces) {
    const R = pc.rings, nR = R.length;
    const spans = pc.closed ? nR : nR - 1;
    for (let k = 0; k < spans; k++) {
      const r0 = R[k], r1 = R[(k + 1) % nR];
      for (let L = 0; L < r0.length; L++) {
        const a = r0[L], b = r1[L], m = a.length;
        for (let i = 0; i < m; i++) { const i2 = (i + 1) % m; tri(a[i], a[i2], b[i2]); tri(a[i], b[i2], b[i]); }
      }
    }
    if (pc.closed) continue;
    tris = tris || shapeTris(sw.loops);
    const f = R[0].flat(), l = R[nR - 1].flat();
    for (const [a, b, c] of tris) { tri(f[a], f[c], f[b]); tri(l[a], l[b], l[c]); }
  }
  return pos;
}

export const sweepPos = (path                           , shape         , opts               = {})       => sweepTriangles(sweepPath(path, shape, opts));

// A plan section (x along `ax`, y to its left) extruded straight up from z0 to z1 at p.
export function extrudeUp(shape         , p      , ax      , z0        , z1        )       {
  const loops = sweepLoops(shape);
  const ay = [-ax[1], ax[0]];
  const at = ([x, y]      , z        )       => [p[0] + ax[0] * x + ay[0] * y, p[1] + ax[1] * x + ay[1] * y, z];
  const pos       = [];
  const tri = (a      , b      , c      ) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const q = loop[(i + 1) % loop.length];
      const a = at(loop[i], z0), b = at(q, z0), c = at(q, z1), d = at(loop[i], z1);
      tri(a, b, c); tri(a, c, d);
    }
  }
  const flat = loops.flat();
  for (const [a, b, c] of shapeTris(loops)) { tri(at(flat[a], z0), at(flat[c], z0), at(flat[b], z0)); tri(at(flat[a], z1), at(flat[b], z1), at(flat[c], z1)); }
  return pos;
}

// Each segment of a sweep as an extrusion IFC can write: the section in a plane through `o`
// (local x along `x`, plane normal `z`), extruded `depth` along `dir` (unit, world), and the
// half-spaces to cut away at mitred ends ({ p, normal } with the normal pointing into the part
// removed). Mitred ends start (or stop) far enough back to reach the mitre plane.
export function sweepExtrusions(sw                          )                   {
  const out                   = [];
  if (!sw?.pieces?.length) return out;
  let R = 0;
  for (const loop of sw.loops) for (const [x, y] of loop) R = Math.max(R, Math.hypot(x, y));
  for (const pc of sw.pieces) {
    for (const s of pc.segs) {
      const z = cross3(s.n, s.u); // the section plane's normal
      const ext = (m                  ) => (m ? (R * (Math.abs(dot3(s.n, m)) + Math.abs(dot3(s.u, m)))) / Math.max(dot3(s.t, m), 1e-6) + 1 : 0);
      const e0 = ext(s.clipA?.m), e1 = ext(s.clipB?.m);
      const o = add3(s.a, mul3(s.t, -e0));
      out.push({
        o, x: s.n, z, dir: s.t, depth: s.L + e0 + e1,
        clips: [...(s.clipA ? [{ p: s.clipA.p, normal: mul3(s.clipA.m, -1) }] : []), ...(s.clipB ? [{ p: s.clipB.p, normal: s.clipB.m }] : [])],
      });
    }
  }
  return out;
}
