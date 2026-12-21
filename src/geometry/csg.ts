// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Solid booleans on closed triangle meshes, for void forms that cut an object's solids. BSP-tree CSG after
// Evan Wallace's csg.js. Meshes are flat triangle lists [x,y,z, x,y,z, x,y,z, ...] in millimetres.
//
// Portions Copyright (c) 2011 Evan Wallace, MIT (see vendor/licences/csg.js-MIT.txt)
//
//   orientSoup(pos)            consistent outward winding for a closed mesh (any input winding)
//   subtractMeshes(a, voids)   a minus every void mesh, as a new triangle list
//   meshVolume(pos)            enclosed volume (mm³) of an outward-wound closed mesh
import { mixed, numbered, tableSize } from './points.js';
import type { Soup, Vec3 } from './solids.js';

const EPS = 1e-4; // mm: points this close to a plane lie on it
const COPLANAR = 0, FRONT = 1, BACK = 2, SPANNING = 3;

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

class Plane {
  /** The unit normal. */
  declare n: Vec3;
  /** The distance from the origin along the normal. */
  declare w: number;
  constructor(n: Vec3, w: number) { this.n = n; this.w = w; }
  static from(a: Vec3, b: Vec3, c: Vec3): Plane | null {
    const n = cross3(sub3(b, a), sub3(c, a));
    const L = Math.hypot(n[0], n[1], n[2]);
    if (L < 1e-9) return null;
    const u = [n[0] / L, n[1] / L, n[2] / L];
    return new Plane(u, dot3(u, a));
  }
  clone(): Plane { return new Plane(this.n.slice(), this.w); }
  flip(): void { this.n = [-this.n[0], -this.n[1], -this.n[2]]; this.w = -this.w; }
}

class Poly {
  /** The plane it lies in. */
  declare plane: Plane;
  /** Its corners, in order round it. */
  declare verts: Vec3[];
  constructor(verts: Vec3[], plane: Plane) { this.verts = verts; this.plane = plane; }
  clone(): Poly { return new Poly(this.verts.map((v) => v.slice()), this.plane.clone()); }
  flip(): void { this.verts.reverse(); this.plane.flip(); }
}

function split(plane: Plane, poly: Poly, cf: Poly[], cb: Poly[], f: Poly[], b: Poly[]): void {
  let type = 0;
  const types: number[] = [];
  for (const v of poly.verts) {
    const t = dot3(plane.n, v) - plane.w;
    const ty = t < -EPS ? BACK : t > EPS ? FRONT : COPLANAR;
    type |= ty;
    types.push(ty);
  }
  if (type === COPLANAR) { (dot3(plane.n, poly.plane.n) > 0 ? cf : cb).push(poly); return; }
  if (type === FRONT) { f.push(poly); return; }
  if (type === BACK) { b.push(poly); return; }
  const fv: Vec3[] = [], bv: Vec3[] = [];
  const n = poly.verts.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ti = types[i], tj = types[j], vi = poly.verts[i], vj = poly.verts[j];
    if (ti !== BACK) fv.push(vi);
    if (ti !== FRONT) bv.push(ti !== BACK ? vi.slice() : vi);
    if ((ti | tj) === SPANNING) {
      const t = (plane.w - dot3(plane.n, vi)) / dot3(plane.n, sub3(vj, vi));
      const v = lerp3(vi, vj, t);
      fv.push(v); bv.push(v.slice());
    }
  }
  if (fv.length >= 3) f.push(new Poly(fv, poly.plane.clone()));
  if (bv.length >= 3) b.push(new Poly(bv, poly.plane.clone()));
}

class Node {
  /** The tree behind the plane. */
  declare back: Node | null;
  /** The tree in front of the plane. */
  declare front: Node | null;
  /** The plane that divides the space at this node. */
  declare plane: Plane | null;
  /** The polygons that lie in the plane. */
  declare polys: Poly[];
  constructor(polys?: Poly[]) { this.plane = null; this.front = null; this.back = null; this.polys = []; if (polys) this.build(polys); }
  each(fn: (n: Node) => void): void { const st: Node[] = [this]; for (let n = st.pop(); n; n = st.pop()) { fn(n); if (n.front) st.push(n.front); if (n.back) st.push(n.back); } }
  invert(): void {
    this.each((n) => {
      for (const p of n.polys) p.flip();
      n.plane?.flip();
      const t = n.front; n.front = n.back; n.back = t;
    });
  }
  clipPolygons(polys: Poly[]): Poly[] {
    if (!this.plane) return polys.slice();
    let f: Poly[] = [], b: Poly[] = [];
    for (const p of polys) split(this.plane, p, f, b, f, b);
    if (this.front) f = this.front.clipPolygons(f);
    b = this.back ? this.back.clipPolygons(b) : [];
    return f.concat(b);
  }
  clipTo(bsp: Node): void { this.each((n) => { n.polys = bsp.clipPolygons(n.polys); }); }
  all(): Poly[] { const out: Poly[] = []; this.each((n) => { for (const p of n.polys) out.push(p); }); return out; }
  build(polys: Poly[]): void {
    const st: [Node, Poly[]][] = [[this, polys]];
    for (let top = st.pop(); top; top = st.pop()) {
      const [n, ps] = top;
      if (!ps.length) continue;
      if (!n.plane) n.plane = ps[0].plane.clone();
      const f: Poly[] = [], b: Poly[] = [];
      for (const p of ps) split(n.plane, p, n.polys, n.polys, f, b);
      if (f.length) { n.front = n.front || new Node(); st.push([n.front, f]); }
      if (b.length) { n.back = n.back || new Node(); st.push([n.back, b]); }
    }
  }
}

function toPolys(pos: Soup): Poly[] {
  const out: Poly[] = [];
  for (let i = 0; i + 8 < pos.length; i += 9) {
    const a = [pos[i], pos[i + 1], pos[i + 2]], b = [pos[i + 3], pos[i + 4], pos[i + 5]], c = [pos[i + 6], pos[i + 7], pos[i + 8]];
    const pl = Plane.from(a, b, c);
    if (pl) out.push(new Poly([a, b, c], pl));
  }
  return out;
}

function fromPolys(polys: Poly[]): Soup {
  const pos: Soup = [];
  for (const p of polys) {
    const v = p.verts;
    for (let i = 1; i + 1 < v.length; i++) pos.push(...v[0], ...v[i], ...v[i + 1]);
  }
  return pos;
}

// The extent of a mesh, corner to corner.
interface Bounds { min: Vec3; max: Vec3 }

const bboxOf = (pos: Soup): Bounds => {
  const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { if (pos[i + k] < b.min[k]) b.min[k] = pos[i + k]; if (pos[i + k] > b.max[k]) b.max[k] = pos[i + k]; }
  return b;
};
const overlaps = (a: Bounds, b: Bounds): boolean => [0, 1, 2].every((k) => a.min[k] <= b.max[k] + EPS && b.min[k] <= a.max[k] + EPS);

// Consistent outward winding for a closed triangle mesh: neighbours across a shared edge must run
// it in opposite directions; each connected piece is then turned so its volume is positive.
export function orientSoup(pos: Soup): Soup {
  const nT = Math.floor(pos.length / 9);
  const tv = numbered(pos, nT * 3, 1000); // (each corner's point: corners at one place to 0.001 mm are one point)
  // The corners that start an edge between the same two points, in the order met: the first in a slot of a hash
  // table (open addressing), the others after it.
  const size = tableSize(nT * 3), slots = new Int32Array(size).fill(-1), last = new Int32Array(size), after = new Int32Array(nT * 3).fill(-1);
  const end = (c: number) => tv[c % 3 === 2 ? c - 2 : c + 1];
  const slotOf = (a: number, b: number) => {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    for (let h = mixed(lo, hi, 0) & (size - 1); ; h = (h + 1) & (size - 1)) {
      const c = slots[h];
      if (c < 0 || (tv[c] === lo && end(c) === hi) || (tv[c] === hi && end(c) === lo)) return h;
    }
  };
  for (let c = 0; c < nT * 3; c++) {
    if (tv[c] === end(c)) continue;
    const h = slotOf(tv[c], end(c));
    if (slots[h] < 0) slots[h] = c; else after[last[h]] = c;
    last[h] = c;
  }
  const flip = new Int8Array(nT);
  const comp = new Int32Array(nT).fill(-1);
  const comps: number[][] = [];
  for (let s = 0; s < nT; s++) {
    if (comp[s] >= 0) continue;
    const members = [s];
    comp[s] = comps.length;
    const queue = [s];
    for (let t: number | undefined = queue.pop(); t !== undefined; t = queue.pop()) {
      for (let k = 0; k < 3; k++) {
        let a: number = tv[t * 3 + k], b: number = tv[t * 3 + ((k + 1) % 3)];
        if (a === b) continue;
        if (flip[t]) { const x = a; a = b; b = x; }
        for (let c = slots[slotOf(a, b)]; c >= 0; c = after[c]) {
          const u = Math.floor(c / 3);
          if (u === t || comp[u] >= 0) continue;
          // the neighbour must run this edge b -> a; running it a -> b means it is turned over
          flip[u] = tv[c] === a ? 1 : 0;
          comp[u] = comp[s];
          members.push(u);
          queue.push(u);
        }
      }
    }
    comps.push(members);
  }
  const out = pos.slice(0, nT * 9);
  const vert = (t: number, k: number): Vec3 => [pos[t * 9 + k * 3], pos[9 * t + k * 3 + 1], pos[t * 9 + k * 3 + 2]];
  for (const members of comps) {
    let vol = 0;
    for (const t of members) {
      const a = vert(t, 0), b = flip[t] ? vert(t, 2) : vert(t, 1), c = flip[t] ? vert(t, 1) : vert(t, 2);
      vol += dot3(a, cross3(b, c));
    }
    const turn = vol < 0;
    for (const t of members) {
      if (!(flip[t] ^ (turn ? 1 : 0))) continue;
      for (let k = 0; k < 3; k++) { out[t * 9 + 3 + k] = pos[t * 9 + 6 + k]; out[t * 9 + 6 + k] = pos[t * 9 + 3 + k]; }
    }
  }
  return out;
}

// a minus each void (all closed meshes); voids that miss a are skipped. With `budget`, the triangles of the two
// meshes of each cut are taken from budget.faces first, and a cut it has too few for is not made: an Error, that
// says so. (The work of a cut grows faster than its triangles: a cut of 24,000 took seconds.)
export function subtractMeshes(a: Soup, voids: readonly (Soup | null | undefined)[], budget?: { faces: number; most: number }): Soup {
  let cur = orientSoup(a);
  for (const v of voids) {
    if (!cur.length) break;
    if (!v?.length || !overlaps(bboxOf(cur), bboxOf(v))) continue;
    if (budget) {
      budget.faces -= (cur.length + v.length) / 9;
      if (budget.faces < 0) {
        throw new Error(`its cuts would take more than the ${budget.most.toLocaleString('en')} faces an object's cuts may have in all, so it is not cut`);
      }
    }
    const A = new Node(toPolys(cur)), B = new Node(toPolys(orientSoup(v)));
    A.invert(); A.clipTo(B); B.clipTo(A); B.invert(); B.clipTo(A); B.invert();
    A.build(B.all());
    A.invert();
    cur = fromPolys(A.all());
  }
  return cur;
}

export function meshVolume(pos: Soup): number {
  let v = 0;
  for (let i = 0; i + 8 < pos.length; i += 9) {
    v += dot3([pos[i], pos[i + 1], pos[i + 2]], cross3([pos[i + 3], pos[i + 4], pos[i + 5]], [pos[i + 6], pos[i + 7], pos[i + 8]]));
  }
  return v / 6;
}
