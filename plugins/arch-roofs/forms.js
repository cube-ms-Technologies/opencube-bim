// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Roofs made in other ways than from an outline (Roof by Outline is roofGeo in ./geom.js):
//  - Roof by Profile (form 'profile'): a line drawn in a section or elevation (or along a
//    reference line), extruded square to that view from a start to an end depth. The element
//    keeps the view's line { a, d } (plan origin and direction), pts [[u, z above its storey and
//    base offset]...], depth0 / depth1 along the view's look direction (left of d), and `side`:
//    'up' (the line is the roof's underside, the build-up above it) or 'down' (the line is its top).
//  - Roof on Face (form 'face'): the build-up laid on faces picked in 3D (the top of a mass, a
//    custom object's face). Each face keeps { host, n, p, tris }: the element it is on, its
//    normal, the picked point and a copy of its triangles; while the host is there the face is
//    found again on it, so the roof follows the mass or object as it changes.
// Both give what a roof by outline gives (faces, outline, bottomAt / topAt, z range, area), so
// the rest of the app treats them alike, plus their triangles per build-up layer on g.parts.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { partsFor, sweep } from '../../src/plugin/geometry.js';
                                                              
                                                          
                                                                   
                                                                                         
                                                   
import { entryIn } from '../../src/plugin/model.js';

/** A triangle in space: its three corners [x, y, z] (mm). */
                              
/** A face a roof on faces keeps: the element it is on, its normal, the point picked and its triangles (packTris). */
                                                                                       
/** A triangle of a face being found (faceRegion): its corners, its normal, its corners' keys and its distance along the face's normal. */
                                                                       

export const ROOF_FORMS                                   = [['outline', 'By Outline'], ['profile', 'By Profile'], ['face', 'On Face']];
export const roofFormLabel = (el                                  ) => (({ profile: 'Roof by Profile', face: 'Roof on Face' }                              )[el?.form          ] || 'Roof by Outline');

const sig = (v         ) => JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 10) / 10 : x));
const layersOf = (t                        )          => (t?.layers?.length ? t.layers : [{ fn: 'structure', mat: 'm-default', thk: 150, core: true }]);
const fin = (v        ) => Number.isFinite(v);

// Each layer's offsets from the bottom of the build-up: [{ mat, o0, o1 }], top layer first.
function layerBands(layers         ) {
  const T = layers.reduce((s, l) => s + l.thk, 0);
  let top = T;
  return layers.map((l) => { const b = { mat: l.mat ?? '', o0: top - l.thk, o1: top }; top -= l.thk; return b; });
}

export function roofFormGeo(regen       , r               )                 {
  if (r.form === 'profile') return profileRoofGeo(regen, r);
  if (r.form === 'face') return faceRoofGeo(regen, r);
  return null;
}

// ---------------------------------------------------------------- Roof by Profile
/** The profile line as [u, z] with absolute z, running towards +u. */
export function profileLine(regen       , r               ) {
  const zb = regen.elev(r.levelId) + (r.baseOffset || 0);
  const pts         = [];
  for (const p of r.pts || []) {
    if (!p || !fin(+p[0]) || !fin(+p[1])) continue;
    const q       = [+p[0], zb + +p[1]];
    if (!pts.length || G.dist(pts[pts.length - 1], q) > 1) pts.push(q);
  }
  if (pts.length >= 2 && pts[pts.length - 1][0] < pts[0][0]) pts.reverse();
  return pts;
}

// A polyline (u, z) offset by o to the left of its direction (up, for one running along +u),
// mitred at its corners (no more than 4 times the offset).
export function offsetLine(pts                      , o        ) {
  const n = pts.length;
  const nrm = (i        ) => G.perp(G.norm(G.sub(pts[i + 1], pts[i])));
  const out         = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) out.push(G.add(pts[0], G.mul(nrm(0), o)));
    else if (i === n - 1) out.push(G.add(pts[n - 1], G.mul(nrm(n - 2), o)));
    else {
      const n0 = nrm(i - 1), n1 = nrm(i);
      const m = G.norm(G.add(n0, n1));
      const c = Math.max(G.dot(m, n0), 0.25);
      out.push(G.add(pts[i], G.mul(m, o / c)));
    }
  }
  return out;
}

function profileRoofGeo(regen       , r               )                 {
  const doc = regen.doc;
  const t = doc.type(r.typeId);
  const layers = layersOf(t);
  const T = layers.reduce((s, l) => s + l.thk, 0);
  const line = profileLine(regen, r);
  if (line.length < 2 || !Array.isArray(r.a) || !Array.isArray(r.d)) return null;
  const a = r.a, d = G.norm(r.d), e = G.perp(d);
  const d1 = Number(r.depth1);
  let w0 = Number(r.depth0) || 0, w1 = fin(d1) ? d1 : 6000;
  if (w1 < w0) [w0, w1] = [w1, w0];
  if (w1 - w0 < 1) return null;
  const down = r.side === 'down';
  const sh = down ? -T : 0; // offsets of the build-up's bottom from the line
  const P = (u        , w        ) => G.add(G.add(a, G.mul(d, u)), G.mul(e, w));
  const parts         = [];
  let secArea = 0;
  for (const b of layerBands(layers)) {
    const lo = offsetLine(line, b.o0 + sh), hi = offsetLine(line, b.o1 + sh);
    const ring = G.ccw([...lo, ...hi.reverse()]);
    secArea += Math.abs(G.polyArea(ring));
    parts.push(sweep(b.mat, ring, [], (u, z, s) => { const p = P(u, s ? w1 : w0); return [p[0], p[1], z]; }));
  }
  // planes of the roof, one per segment of the line
  const segs                                                      = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [u0, z0] = line[i], [u1, z1] = line[i + 1];
    if (u1 - u0 < 1) continue;
    segs.push({ u0, u1, z0, k: (z1 - z0) / (u1 - u0) });
  }
  if (!segs.length) return null;
  const faces = segs.map((s) => {
    const outer = G.ccw([P(s.u0, w0), P(s.u1, w0), P(s.u1, w1), P(s.u0, w1)]);
    const lineZ = (p           ) => s.z0 + s.k * (G.dot(G.sub(p, a), d) - s.u0);
    const f = { shapes: [{ outer, holes: [] }], edge: null, k: s.k, nIn: d, p0: P(s.u0, w0) }                                   ;
    f.z = (p) => lineZ(p) + (down ? -T * Math.hypot(1, s.k) : 0);
    return f;
  });
  const uOf = (p           ) => G.dot(G.sub(p, a), d), wOf = (p           ) => G.dot(G.sub(p, a), e);
  const segAt = (p           ) => {
    const w = wOf(p), u = uOf(p);
    if (w < w0 - 5 || w > w1 + 5) return null;
    return segs.find((s) => u >= s.u0 - 5 && u <= s.u1 + 5) || null;
  };
  const lineAt = (p           ) => { const s = segAt(p); return s ? { s, z: s.z0 + s.k * (uOf(p) - s.u0) } : null; };
  const bottomAt = (p           ) => { const L = lineAt(p); return L ? L.z - (down ? T * Math.hypot(1, L.s.k) : 0) : null; };
  const topAt = (p           ) => { const L = lineAt(p); return L ? L.z + (down ? 0 : T * Math.hypot(1, L.s.k)) : null; };
  const uA = line[0][0], uB = line[line.length - 1][0];
  const outline = G.ccw([P(uA, w0), P(uB, w0), P(uB, w1), P(uA, w1)]);
  // the build-up's lowest and highest points: its bottom and top faces
  const zBot = offsetLine(line, sh).map((p) => p[1]), zTop = offsetLine(line, sh + T).map((p) => p[1]);
  const lineLen = segs.reduce((s, q) => s + (q.u1 - q.u0) * Math.hypot(1, q.k), 0);
  const zb = regen.elev(r.levelId) + (r.baseOffset || 0);
  const g          = {
    form: 'profile', faces, footprint: [{ outer: outline, holes: [] }], outline, holes: [], edges: [], slopes: [], zb,
    z0: Math.min(...zBot, ...zTop), z1: Math.max(...zBot, ...zTop), T, layers, bottomAt, topAt, parts,
    line, plane: { a, d, e, w0, w1 }, area: Math.abs(G.polyArea(outline)), slopeArea: lineLen * (w1 - w0), volume: secArea * (w1 - w0),
  };
  const ks = segs.map((s) => s.k);
  g.ifcKind = ks.every((k) => Math.abs(k) < 0.01) ? 'FLAT_ROOF' : segs.length === 1 ? 'SHED_ROOF' : segs.length === 2 && ks[0] > 0 && ks[1] < 0 ? 'GABLE_ROOF' : segs.length === 3 && ks[1] === 0 ? 'MANSARD_ROOF' : 'FREEFORM';
  g.bbox = G.bbox(outline);
  g.sig = sig(['profile', line, a, d, w0, w1, down, layers.map((l) => [l.mat, l.thk])]);
  return g;
}

// ---------------------------------------------------------------- Roof on Face
const sub3 = (a          , b          ) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a          , b          ) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a          , b          ) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a          ) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const key3 = (p          ) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)},${Math.round(p[2] * 2)}`;
const triArea = (t      ) => Math.hypot(...cross3(sub3(t[1], t[0]), sub3(t[2], t[0]))) / 2;

/** Every triangle of an element's 3D parts: [[a, b, c]...] (model mm). */
export function elementTriangles(regen       , id        ) {
  const el = regen.doc.el(id);
  const g = el && regen.get(id);
  if (!el || !g) return [];
  const out         = [];
  for (const p of partsFor(el, g, 'medium') || []) {
    const pos = p.pos || [];
    for (let i = 0; i + 8 < pos.length; i += 9) out.push([[pos[i], pos[i + 1], pos[i + 2]], [pos[i + 3], pos[i + 4], pos[i + 5]], [pos[i + 6], pos[i + 7], pos[i + 8]]]);
  }
  return out;
}

/** A triangle's unit normal turned to face up (or null for a degenerate one). */
export function upNormal(t      ) {
  const c = cross3(sub3(t[1], t[0]), sub3(t[2], t[0]));
  const L = Math.hypot(c[0], c[1], c[2]);
  if (L < 1e-6) return null;
  const n = [c[0] / L, c[1] / L, c[2] / L];
  return n[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
}

/**
 * The face of a set of triangles that the point p (on it) and normal n describe: the triangles
 * in that plane, facing up the way n does, joined edge to edge with the one nearest p. Faces
 * between stacked solids (a top face covered by another solid's bottom face) are not on the
 * outside and are left out. When the element changed, the face in n's direction nearest p is taken.
 */
export function faceRegion(tris        , n          , p          , tolDeg = 2.5, tolDist = 3) {
  const cosT = Math.cos((tolDeg * Math.PI) / 180);
  const N = norm3(n);
  const all = tris.map((t) => {
    const c = cross3(sub3(t[1], t[0]), sub3(t[2], t[0]));
    const L = Math.hypot(c[0], c[1], c[2]);
    return L < 1e-6 ? null : { t, n: [c[0] / L, c[1] / L, c[2] / L], keys: t.map(key3) };
  }).filter(Boolean)             ;
  // faces covered by another face the other way round are inside the element
  const sk = (o         ) => [...o.keys].sort().join('|');
  const byKey = new Map                   ();
  for (const o of all) { const k = sk(o); entryIn(byKey, k, () => []).push(o); }
  const outside = all.filter((o) => !(byKey.get(sk(o)) || []).some((q) => q !== o && dot3(q.n, o.n) < -0.99));
  let cand = outside.filter((o) => dot3(o.n, N) > cosT);
  if (!cand.length) cand = outside.filter((o) => Math.abs(dot3(o.n, N)) > cosT);
  if (!cand.length) return [];
  const off = (o         ) => dot3(N, [(o.t[0][0] + o.t[1][0] + o.t[2][0]) / 3, (o.t[0][1] + o.t[1][1] + o.t[2][1]) / 3, (o.t[0][2] + o.t[1][2] + o.t[2][2]) / 3]);
  const p0 = dot3(N, p);
  for (const o of cand) o.off = off(o);
  const best = cand.reduce((b, o) => (Math.abs(o.off - p0) < Math.abs(b.off - p0) ? o : b));
  const plane = cand.filter((o) => Math.abs(o.off - best.off) < tolDist);
  // the triangle under p (projected along n), else the one whose middle is nearest
  const onTri = (o         ) => {
    const q = sub3(p, N.map((x) => x * (p0 - o.off)));
    const [A, B, Cc] = o.t;
    const s1 = dot3(cross3(sub3(B, A), sub3(q, A)), o.n), s2 = dot3(cross3(sub3(Cc, B), sub3(q, B)), o.n), s3 = dot3(cross3(sub3(A, Cc), sub3(q, Cc)), o.n);
    return (s1 >= -1e-6 && s2 >= -1e-6 && s3 >= -1e-6) || (s1 <= 1e-6 && s2 <= 1e-6 && s3 <= 1e-6);
  };
  const mid = (o         ) => [(o.t[0][0] + o.t[1][0] + o.t[2][0]) / 3, (o.t[0][1] + o.t[1][1] + o.t[2][1]) / 3, (o.t[0][2] + o.t[1][2] + o.t[2][2]) / 3];
  let start = plane.find(onTri);
  if (!start) start = plane.reduce((m, o) => (Math.hypot(...sub3(mid(o), p)) < Math.hypot(...sub3(mid(m), p)) ? o : m), plane[0]);
  // joined edge to edge
  const ek = (a        , b        ) => (a < b ? `${a}~${b}` : `${b}~${a}`);
  const byEdge = new Map                   ();
  for (const o of plane) for (let i = 0; i < 3; i++) { const k = ek(o.keys[i], o.keys[(i + 1) % 3]); entryIn(byEdge, k, () => []).push(o); }
  const seen = new Set([start]);
  const queue = [start];
  for (let o = queue.pop(); o !== undefined; o = queue.pop()) {
    for (let i = 0; i < 3; i++) for (const q of byEdge.get(ek(o.keys[i], o.keys[(i + 1) % 3])) || []) if (!seen.has(q)) { seen.add(q); queue.push(q); }
  }
  return [...seen].map((o) => o.t);
}

/** Flat copy of triangles for saving with the roof: [x, y, z, ...] rounded to 0.1 mm. */
export const packTris = (tris        ) => tris.flatMap((t) => t.flatMap((p) => p.map((v) => Math.round(v * 10) / 10)));
export function unpackTris(flat          ) {
  const out         = [];
  for (let i = 0; i + 8 < (flat || []).length; i += 9) out.push([[flat[i], flat[i + 1], flat[i + 2]], [flat[i + 3], flat[i + 4], flat[i + 5]], [flat[i + 6], flat[i + 7], flat[i + 8]]]);
  return out;
}

/** The triangles a stored face covers now: found on its element when that is there, else its copy. */
export function currentFace(regen       , f            , hostTris                        ) {
  if (f.host && regen.doc.el(f.host)) {
    const tris = hostTris(f.host);
    const reg = tris.length ? faceRegion(tris, f.n, f.p) : [];
    if (reg.length) return { tris: reg, live: true };
  }
  return { tris: unpackTris(f.tris), live: false };
}

function faceRoofGeo(regen       , r               )                 {
  const doc = regen.doc;
  const t = doc.type(r.typeId);
  const layers = layersOf(t);
  const T = layers.reduce((s, l) => s + l.thk, 0);
  const lift = r.baseOffset || 0;
  const cache = new Map                ();
  const hostTris = (id        ) => entryIn(cache, id, () => elementTriangles(regen, id));
  const bands = layerBands(layers);
  const parts = new Map                  ();
  const part = (mat        ) => entryIn(parts, mat, () => ({ mat, pos: [] }));
  const faces                                 = [];
  let zMin = Infinity, zMax = -Infinity, slopeArea = 0;
  const sigBits            = [];
  for (const f of (r.faces || [])                ) {
    const cur = currentFace(regen, f, hostTris);
    const tris = cur.tris.filter((tt) => triArea(tt) > 1);
    if (!tris.length) continue;
    // the face's plane, facing up
    let N = norm3(f.n || [0, 0, 1]);
    if (N[2] < 0) N = N.map((x) => -x);
    if (N[2] < 0.05) continue;
    const P0 = tris[0][0];
    const c = dot3(N, P0);
    const zOn = (p           ) => (c - N[0] * p[0] - N[1] * p[1]) / N[2] + lift;
    // build-up layers: the face moved out along its normal
    const at = (p          , o        ) => [p[0] + N[0] * o, p[1] + N[1] * o, p[2] + lift + N[2] * o];
    const edgeUse = new Map                ();
    for (const tt of tris) for (let i = 0; i < 3; i++) { const A = tt[i], B = tt[(i + 1) % 3]; const k = [key3(A), key3(B)].sort().join('|'); edgeUse.set(k, (edgeUse.get(k) || 0) + 1); }
    const rim               = [];
    for (const tt of tris) {
      // triangles wound to face up
      const up = dot3(cross3(sub3(tt[1], tt[0]), sub3(tt[2], tt[0])), N) >= 0 ? tt : [tt[0], tt[2], tt[1]];
      for (let i = 0; i < 3; i++) { const A = up[i], B = up[(i + 1) % 3]; if (edgeUse.get([key3(A), key3(B)].sort().join('|')) === 1) rim.push([A, B]); }
      slopeArea += triArea(tt);
      for (const v of tt) { zMin = Math.min(zMin, v[2] + lift); zMax = Math.max(zMax, v[2] + lift + N[2] * T); }
      for (const b of bands) {
        const pp = part(b.mat).pos;
        const [A, B, Cc] = up;
        pp.push(...at(A, b.o1), ...at(B, b.o1), ...at(Cc, b.o1));
        pp.push(...at(A, b.o0), ...at(Cc, b.o0), ...at(B, b.o0));
      }
    }
    for (const b of bands) {
      const pp = part(b.mat).pos;
      for (const [A, B] of rim) { pp.push(...at(A, b.o0), ...at(B, b.o0), ...at(B, b.o1)); pp.push(...at(A, b.o0), ...at(B, b.o1), ...at(A, b.o1)); }
    }
    const shapes = C.union(tris.map((tt) => tt.map((v) => [v[0], v[1]]))).filter((s) => C.shapeArea(s) > 100);
    if (!shapes.length) continue;
    const k = Math.hypot(N[0], N[1]) / N[2];
    const nIn = Math.hypot(N[0], N[1]) > 1e-6 ? G.norm([-N[0], -N[1]]) : [0, 0];
    faces.push({ shapes, edge: null, k, nIn, p0: [P0[0], P0[1]], z: zOn, N, live: cur.live, host: f.host });
    sigBits.push([f.host || '', tris.length, tris[0], N]);
  }
  if (!faces.length) return null;
  const bottomAt = (p           ) => {
    for (const f of faces) for (const s of f.shapes) if (G.pointInShape(p, s)) return f.z(p);
    let best                = null, bd = 5;
    for (const f of faces) for (const s of f.shapes) { const dd = G.polyDistance(p, s.outer); if (dd < bd) { bd = dd; best = f.z(p); } }
    return best;
  };
  const topAt = (p           ) => {
    for (const f of faces) for (const s of f.shapes) if (G.pointInShape(p, s)) return f.z(p) + T / f.N[2];
    const b = bottomAt(p);
    return b == null ? null : b + T;
  };
  const all = C.union(faces.flatMap((f) => { return f.shapes; }));
  const outline = all.reduce((m, s) => (Math.abs(G.polyArea(s.outer)) > Math.abs(G.polyArea(m.outer)) ? s : m), all[0]);
  const zb = regen.elev(r.levelId) + (r.baseOffset || 0);
  const g          = {
    form: 'face', faces, footprint: all, outline: outline.outer, holes: outline.holes || [], edges: [], slopes: [], zb,
    z0: zMin, z1: zMax, T, layers, bottomAt, topAt, parts: [...parts.values()].filter((p) => p.pos.length),
    area: all.reduce((s, sh) => s + C.shapeArea(sh), 0), slopeArea, volume: slopeArea * T,
    hosts: [...new Set(faces.map((f) => f.host).filter(Boolean))]            , live: faces.every((f) => f.live || !f.host),
  };
  g.ifcKind = faces.every((f) => f.k < 0.01) ? 'FLAT_ROOF' : 'FREEFORM';
  g.bbox = G.bbox(all.flatMap((s) => s.outer));
  g.sig = sig(['face', sigBits, lift, layers.map((l) => [l.mat, l.thk]), g.area]);
  return g;
}
