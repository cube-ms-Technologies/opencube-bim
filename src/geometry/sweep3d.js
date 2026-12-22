// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3D geometry for MEP runs: cross-section profiles swept along centre-line paths with frames
// (u = width axis, v = height axis), elbow arcs, and plan silhouettes. Millimetres, Z up.
import * as G from '../core/geom.js';
import * as C from '../core/clip.js';
                                                                          

/** The axes of a section along a run: u across its width, v up its height (unit vectors). */
                                           
/**
 * A station of a sweep: the point p on the centre line, the section's frame and ring there; `from`, on a
 * branch's first station, the node it leaves (for single-line drawing).
 */
                                                                         
/** The section of a run that a branch leaves: its frame, width and height, its shape and its ring. */
                                                                                            

export const v3 = {
  add: (a      , b      )       => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a      , b      )       => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a      , s        )       => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a      , b      )         => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a      , b      )       => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a      )         => Math.hypot(a[0], a[1], a[2]),
  dist: (a      , b      )         => { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); },
  norm: (a      )       => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a      , b      , t        )       => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

// Rotate vector p about unit axis k by angle a (Rodrigues).
export function rotAxis(p      , k      , a        )       {
  const c = Math.cos(a), s = Math.sin(a);
  const kxp = v3.cross(k, p);
  const kdp = v3.dot(k, p);
  return [p[0] * c + kxp[0] * s + k[0] * kdp * (1 - c), p[1] * c + kxp[1] * s + k[1] * kdp * (1 - c), p[2] * c + kxp[2] * s + k[2] * kdp * (1 - c)];
}

export const isVertical = (dir      )          => Math.abs(dir[2]) > 0.999;

// Frame of a straight run: width across (horizontal, left of the direction), height up.
// Vertical runs take their width axis from `hint` (the neighbour they turned from).
export function runFrame(dir      , hint              )        {
  let u      ;
  if (!isVertical(dir)) u = v3.norm([-dir[1], dir[0], 0]);
  else u = hint && Math.abs(v3.dot(hint, dir)) < 0.9 ? v3.norm(v3.sub(hint, v3.mul(dir, v3.dot(hint, dir)))) : [1, 0, 0];
  return { u, v: v3.norm(v3.cross(dir, u)) };
}

// Cross-section ring in profile coordinates (x along u, y along v).
export function profileRing(shape        , w        , h        , segs = 16)         {
  if (shape === 'round') {
    const r = w / 2;
    const out         = [];
    for (let i = 0; i < segs; i++) { const a = (i / segs) * Math.PI * 2; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
    return out;
  }
  if (shape === 'channel') {
    const t = channelWall(w, h);
    const W = w / 2, H = h / 2;
    return [[-W, -H], [W, -H], [W, H], [W - t, H], [W - t, -H + t], [-W + t, -H + t], [-W + t, H], [-W, H]];
  }
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
}

// Resample a closed ring to n points spaced evenly along its perimeter (for lofts between shapes).
export function resampleRing(ring        , n        )         {
  if (ring.length === n) return ring;
  const L = ring.map((p, i) => G.dist(p, ring[(i + 1) % ring.length]));
  const total = L.reduce((s, x) => s + x, 0);
  // start at the angle of the first point so rings stay aligned
  const out         = [];
  let seg = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const target = (k / n) * total;
    while (seg < ring.length - 1 && acc + L[seg] < target) { acc += L[seg]; seg++; }
    const t = L[seg] ? (target - acc) / L[seg] : 0;
    out.push(G.lerp(ring[seg], ring[(seg + 1) % ring.length], t));
  }
  return out;
}

const place = (p      , f       , q      )       => [p[0] + f.u[0] * q[0] + f.v[0] * q[1], p[1] + f.u[1] * q[0] + f.v[1] * q[1], p[2] + f.u[2] * q[0] + f.v[2] * q[1]];
// The points of a station's ring in model space.
export const stationRing = (s         )         => s.ring.map((q) => place(s.p, s.f, q));

// Sweep: stations [{ p, f: {u, v}, ring }] -> triangle soup (closed with end caps).
// Its faces look outward whichever way round the ring runs, and whether the frame's u and v turn about the
// way the stations go (a branch's frame is its run's, which can point back into the tee) or against it.
export function sweepStations(stations           , triangulate                                                   )       {
  const pos       = [];
  const rings = stations.map((s) => s.ring.map((q) => place(s.p, s.f, q)));
  const s0 = stations[0], ahead = stations.find((s) => v3.dist(s.p, s0.p) > 1e-9) || stations[stations.length - 1];
  const against = v3.dot(v3.cross(s0.f.u, s0.f.v), v3.sub(ahead.p, s0.p)) < 0;
  const cw = G.polyArea(s0.ring) < 0; // (the caps' triangles turn counter-clockwise either way: the sides follow the ring)
  const tri = (a      , b      , c      , back         ) => (back ? pos.push(...a, ...c, ...b) : pos.push(...a, ...b, ...c));
  for (let i = 1; i < rings.length; i++) {
    const A = rings[i - 1], B = rings[i];
    const n = Math.min(A.length, B.length);
    for (let k = 0; k < n; k += 1) {
      const k2 = (k + 1) % n;
      tri(A[k], A[k2], B[k2], cw !== against);
      tri(A[k], B[k2], B[k], cw !== against);
    }
  }
  for (const [idx, flip] of ([[0, true], [rings.length - 1, false]]                              )) {
    const s = stations[idx];
    const { pts, tris } = triangulate(s.ring, []);
    const P = pts.map((q) => place(s.p, s.f, q));
    for (const [a, b, c] of tris) tri(P[a], P[b], P[c], flip !== against);
  }
  return pos;
}


// A straight piece from P to Q with frame f.
export function straightStations(P      , Q      , f       , ring        , ring2         = ring)            {
  return [{ p: P, f, ring }, { p: Q, f, ring: ring2 }];
}

// Elbow from T1 (travelling along t1) to T2 (leaving along t2) around node N with bend radius R.
// The frame f1 at T1 is carried round the bend (parallel transport).
export function elbowStations(N      , t1      , t2      , R        , f1       , ring        , steps         )                                     {
  const a1 = v3.mul(t1, -1); // from the node back along the incoming run
  const cosA = Math.max(-1, Math.min(1, v3.dot(a1, t2)));
  const alpha = Math.acos(cosA); // interior angle between the two runs
  const defl = Math.PI - alpha;
  const L = R / Math.tan(alpha / 2);
  const T1 = v3.add(N, v3.mul(a1, L));
  const k = v3.norm(v3.cross(t1, t2));
  const bis = v3.norm(v3.add(a1, t2));
  const Cc = v3.add(N, v3.mul(bis, R / Math.sin(alpha / 2)));
  const r0 = v3.sub(T1, Cc);
  const n = steps || Math.max(3, Math.ceil((defl * 180) / Math.PI / 10));
  const out            = [];
  for (let i = 0; i <= n; i += 1) {
    const a = (defl * i) / n;
    const p = v3.add(Cc, rotAxis(r0, k, a));
    out.push({ p, f: { u: rotAxis(f1.u, k, a), v: rotAxis(f1.v, k, a) }, ring });
  }
  return { stations: out, L };
}

// Plan silhouette of a swept piece: union of the convex hulls of consecutive rings (XY).
export function planSilhouette(stations           )          {
  const rings = stations.map((s) => s.ring.map((q) => { const p = place(s.p, s.f, q); return [p[0], p[1]]; }));
  const hulls           = [];
  for (let i = 1; i < rings.length; i++) {
    const h = G.convexHull([...rings[i - 1], ...rings[i]]);
    if (h.length >= 3 && Math.abs(G.polyArea(h)) > 1) hulls.push(h);
  }
  if (!hulls.length) return [];
  return C.union(hulls.map((h) => ({ outer: h, holes: [] })));
}

// Extent of a section (w x h along frame u, v) in direction d: half-size used for tee cut-backs.
export function halfExtent(f       , w        , h        , d      )         {
  return (Math.abs(v3.dot(f.u, d)) * w) / 2 + (Math.abs(v3.dot(f.v, d)) * h) / 2;
}

// Channel (cable tray) wall thickness, as profileRing draws it.
export const channelWall = (w        , h        )         => Math.min(12, w * 0.06, h * 0.2);

// First station of a tee or cross branch leaving main M ({ f, w, h, shape }) at node N along `out`.
// It sits on the main's surface so the two never share a face: on the flat face it leaves through
// (a sheared frame when it meets that face at an angle), or where its sides meet a round main's
// wall. `from` keeps the node for single-line drawing.
export function branchStart(N      , M            , out      , bf       , ring        )          {
  const m = M.f;
  if (M.shape === 'round') {
    const axis = v3.cross(m.u, m.v);
    const across = v3.cross(axis, out);
    const half = v3.len(across) > 1e-6 ? Math.max(...ring.map((q) => Math.abs(v3.dot(v3.add(v3.mul(bf.u, q[0]), v3.mul(bf.v, q[1])), v3.norm(across))))) : 0;
    const R = (M.w / 2) * Math.cos(Math.PI / (M.ring?.length || 16)); // inside the main's facets
    const s = Math.sqrt(Math.max(0, R * R - half * half));
    return { p: v3.add(N, v3.mul(out, s)), f: bf, ring, from: N };
  }
  const cu = v3.dot(out, m.u), cv = v3.dot(out, m.v);
  const sideU = Math.abs(cu) / (M.w / 2) >= Math.abs(cv) / (M.h / 2);
  const nrm = sideU ? m.u : m.v, c = sideU ? cu : cv, D = (sideU ? M.w : M.h) / 2;
  if (Math.abs(c) < 0.2) return { p: v3.add(N, v3.mul(out, halfExtent(m, M.w, M.h, out))), f: bf, ring, from: N };
  // points X = N + out*s0 + u'q0 + v'q1 with u' = bf.u + out*ku (and v' alike) all lie on the face
  const ku = -v3.dot(bf.u, nrm) / c, kv = -v3.dot(bf.v, nrm) / c;
  return { p: v3.add(N, v3.mul(out, D / Math.abs(c))), f: { u: v3.add(bf.u, v3.mul(out, ku)), v: v3.add(bf.v, v3.mul(out, kv)) }, ring, from: N };
}
