// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Bounding volume hierarchies for picking in large models. Raycasting a mesh in three.js tests
// every triangle whose object's bounding sphere the ray passes; a linked model or a big import
// is one mesh of hundreds of thousands of triangles, and a federated model is tens of thousands
// of meshes, so a pick under the pointer could take a quarter of a second. Two indexes fix that:
//   - over triangles (a big mesh): built once per geometry, while the view is idle or when it is
//     first picked;
//   - over boxes (one per element mesh): the scene's elements, rebuilt when the scene changes.
// Both are the same structure: a binary tree of boxes split at the middle of the longest side,
// held in typed arrays. Also here: welding a triangle soup's corners into shared vertices (the
// merged batches, views/batches.js). Pure: no three.js.

/** Numbers read by index: a typed array or a plain list (boxes, positions, triangle indices). */
export type Numbers = ArrayLike<number>;

/** A hierarchy over n boxes (buildBVH): node 0 is the root. */
export interface BVH {
  /** How many boxes (primitives) it is over. */
  n: number;
  /** 6 floats per node: its box (minX, minY, minZ, maxX, maxY, maxZ). */
  nodes: Float32Array;
  /** 2 ints per node: [left, right] for a branch, [-1 - first, count] for a leaf over order[first .. first + count). */
  kids: Int32Array;
  /** The primitives' indices, leaf by leaf. */
  order: Uint32Array;
}

/** A triangle soup's corners welded (weld): the vertices, 3 numbers each, and 3 indices of them per triangle. */
export interface Welded { pos: Float32Array; index: Uint32Array; verts: number }

/** What a ray meets: [index of the box or triangle, t where the ray meets it]. */
export type RayHit = [index: number, t: number];

// boxes: Float32Array of n * 6 (minX, minY, minZ, maxX, maxY, maxZ) -> { n, nodes, kids, order }
//   nodes: 6 floats per node (its box); kids: 2 ints per node, [left, right] for a branch or
//   [-1 - first, count] for a leaf over order[first .. first + count).
export function buildBVH(boxes: Numbers, leafSize = 6): BVH {
  const n = Math.floor(boxes.length / 6);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  const cen = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const b = i * 6;
    cen[i * 3] = (boxes[b] + boxes[b + 3]) / 2;
    cen[i * 3 + 1] = (boxes[b + 1] + boxes[b + 4]) / 2;
    cen[i * 3 + 2] = (boxes[b + 2] + boxes[b + 5]) / 2;
  }
  let cap = Math.max(16, Math.ceil((n / leafSize) * 4));
  let nodes = new Float32Array(cap * 6), kids = new Int32Array(cap * 2);
  let count = 0;
  const alloc = () => {
    if (count === cap) {
      cap *= 2;
      const n2 = new Float32Array(cap * 6); n2.set(nodes); nodes = n2;
      const k2 = new Int32Array(cap * 2); k2.set(kids); kids = k2;
    }
    return count++;
  };
  if (!n) return { n: 0, nodes: new Float32Array(0), kids: new Int32Array(0), order };
  const stack: [node: number, s: number, e: number][] = [[alloc(), 0, n]];
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [node, s, e] = top;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    let cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
    for (let i = s; i < e; i++) {
      const p = order[i], b = p * 6, c = p * 3;
      if (boxes[b] < x0) x0 = boxes[b]; if (boxes[b + 1] < y0) y0 = boxes[b + 1]; if (boxes[b + 2] < z0) z0 = boxes[b + 2];
      if (boxes[b + 3] > x1) x1 = boxes[b + 3]; if (boxes[b + 4] > y1) y1 = boxes[b + 4]; if (boxes[b + 5] > z1) z1 = boxes[b + 5];
      if (cen[c] < cx0) cx0 = cen[c]; if (cen[c] > cx1) cx1 = cen[c];
      if (cen[c + 1] < cy0) cy0 = cen[c + 1]; if (cen[c + 1] > cy1) cy1 = cen[c + 1];
      if (cen[c + 2] < cz0) cz0 = cen[c + 2]; if (cen[c + 2] > cz1) cz1 = cen[c + 2];
    }
    const o = node * 6;
    nodes[o] = x0; nodes[o + 1] = y0; nodes[o + 2] = z0; nodes[o + 3] = x1; nodes[o + 4] = y1; nodes[o + 5] = z1;
    const len = e - s;
    if (len <= leafSize) { kids[node * 2] = -1 - s; kids[node * 2 + 1] = len; continue; }
    // split the centroids at the middle of their longest side; all on one side: halve the list
    const ex = cx1 - cx0, ey = cy1 - cy0, ez = cz1 - cz0;
    const ax = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const mid = ax === 0 ? (cx0 + cx1) / 2 : ax === 1 ? (cy0 + cy1) / 2 : (cz0 + cz1) / 2;
    let i = s, j = e - 1;
    while (i <= j) {
      if (cen[order[i] * 3 + ax] < mid) i++;
      else { const t = order[i]; order[i] = order[j]; order[j] = t; j--; }
    }
    let m = i;
    if (m === s || m === e) m = (s + e) >> 1;
    const l = alloc(), r = alloc();
    kids[node * 2] = l; kids[node * 2 + 1] = r;
    stack.push([l, s, m], [r, m, e]);
  }
  return { n, nodes: nodes.slice(0, count * 6), kids: kids.slice(0, count * 2), order };
}

// Where a ray enters a box (its parameter t), or -1 when it misses it before tMax.
function slab(nodes: Numbers, o: number, ox: number, oy: number, oz: number, ix: number, iy: number, iz: number, tMax: number): number {
  let t0 = 0, t1 = tMax;
  let a = (nodes[o] - ox) * ix, b = (nodes[o + 3] - ox) * ix;
  if (a > b) { const t = a; a = b; b = t; }
  if (a > t0) t0 = a; if (b < t1) t1 = b;
  if (t0 > t1) return -1;
  a = (nodes[o + 1] - oy) * iy; b = (nodes[o + 4] - oy) * iy;
  if (a > b) { const t = a; a = b; b = t; }
  if (a > t0) t0 = a; if (b < t1) t1 = b;
  if (t0 > t1) return -1;
  a = (nodes[o + 2] - oz) * iz; b = (nodes[o + 5] - oz) * iz;
  if (a > b) { const t = a; a = b; b = t; }
  if (a > t0) t0 = a; if (b < t1) t1 = b;
  return t0 > t1 ? -1 : t0;
}

const inv = (d: number) => (d === 0 ? Infinity : 1 / d);

/** Visit every primitive whose box the ray (origin o, direction d) passes before tMax:
 *  visit(primitive index, t where the ray enters its leaf). */
export function rayVisit(bvh: BVH, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tMax: number, visit: (prim: number, t: number) => void): void {
  if (!bvh.n) return;
  const { nodes, kids, order } = bvh;
  const ix = inv(dx), iy = inv(dy), iz = inv(dz);
  // NaN from 0 * Infinity (a ray along a box face) counts as inside, as three.js does
  const stack = [0];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    const t = slab(nodes, node * 6, ox, oy, oz, ix, iy, iz, tMax);
    if (t < 0) continue;
    const k = kids[node * 2];
    if (k < 0) {
      const first = -1 - k, cnt = kids[node * 2 + 1];
      for (let i = first; i < first + cnt; i++) visit(order[i], t);
    } else stack.push(k, kids[node * 2 + 1]);
  }
}

/** The boxes a ray passes, nearest entry first: [[index, t], ...]. Each box is tested itself. */
export function rayBoxes(bvh: BVH, boxes: Numbers, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tMax = Infinity): RayHit[] {
  const out: RayHit[] = [];
  const ix = inv(dx), iy = inv(dy), iz = inv(dz);
  rayVisit(bvh, ox, oy, oz, dx, dy, dz, tMax, (p) => {
    const t = slab(boxes, p * 6, ox, oy, oz, ix, iy, iz, tMax);
    if (t >= 0) out.push([p, t]);
  });
  return out.sort((a, b) => a[1] - b[1]);
}

// Triangles are three corners in a row of `pos` (a soup, 9 numbers each), or, with `index`, three
// entries of index naming vertices of pos (3 numbers each).
const corner = (index: Numbers | null, t: number, k: number) => (index ? index[t * 3 + k] * 3 : t * 9 + k * 3);
const triCount = (pos: Numbers, index: Numbers | null) => Math.floor(index ? index.length / 3 : pos.length / 9);

/** Boxes of the triangles of a mesh. */
export function triangleBoxes(pos: Numbers, index: Numbers | null = null): Float32Array {
  const n = triCount(pos, index);
  const out = new Float32Array(n * 6);
  for (let t = 0; t < n; t++) {
    const a = corner(index, t, 0), b = corner(index, t, 1), c = corner(index, t, 2), o = t * 6;
    out[o] = Math.min(pos[a], pos[b], pos[c]);
    out[o + 1] = Math.min(pos[a + 1], pos[b + 1], pos[c + 1]);
    out[o + 2] = Math.min(pos[a + 2], pos[b + 2], pos[c + 2]);
    out[o + 3] = Math.max(pos[a], pos[b], pos[c]);
    out[o + 4] = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]);
    out[o + 5] = Math.max(pos[a + 2], pos[b + 2], pos[c + 2]);
  }
  return out;
}

/** A BVH over the triangles of a mesh. */
export function triangleBVH(pos: Numbers, leafSize = 8, index: Numbers | null = null): BVH { return buildBVH(triangleBoxes(pos, index), leafSize); }

// Where a ray meets triangle t (both sides), as its parameter, or -1.
export function rayTriangle(pos: Numbers, t: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, index: Numbers | null = null): number {
  const a = corner(index, t, 0), b = corner(index, t, 1), c = corner(index, t, 2);
  const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
  const e1x = pos[b] - ax, e1y = pos[b + 1] - ay, e1z = pos[b + 2] - az;
  const e2x = pos[c] - ax, e2y = pos[c + 1] - ay, e2z = pos[c + 2] - az;
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return -1;
  const id = 1 / det;
  const sx = ox - ax, sy = oy - ay, sz = oz - az;
  const u = (sx * px + sy * py + sz * pz) * id;
  if (u < 0 || u > 1) return -1;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * id;
  if (v < 0 || u + v > 1) return -1;
  const tt = (e2x * qx + e2y * qy + e2z * qz) * id;
  return tt >= 0 ? tt : -1;
}

/** Every triangle a ray meets before tMax: [[triangle, t], ...], nearest first. */
export function rayTriangles(bvh: BVH, pos: Numbers, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tMax = Infinity, index: Numbers | null = null): RayHit[] {
  const out: RayHit[] = [];
  rayVisit(bvh, ox, oy, oz, dx, dy, dz, tMax, (tri) => {
    const t = rayTriangle(pos, tri, ox, oy, oz, dx, dy, dz, index);
    if (t >= 0 && t <= tMax) out.push([tri, t]);
  });
  return out.sort((a, b) => a[1] - b[1]);
}

/** Equal corners of a triangle soup made one vertex: { pos (the vertices), index (3 per
 *  triangle), verts }. Corners match only when their coordinates are exactly the same numbers.
 *  An imported mesh shares most corners: a box's 36 corners are 8 vertices, so it is held and
 *  drawn in a quarter of the memory and vertex work. src: Float32Array, count: its vertices. */
export function weld(src: Float32Array, count = Math.floor(src.length / 3)): Welded {
  const bits = new Uint32Array(src.buffer, src.byteOffset, count * 3);
  let size = 16;
  while (size < count * 2) size *= 2;
  const mask = size - 1;
  const table = new Int32Array(size).fill(-1);
  const out = new Uint32Array(count * 3);
  const index = new Uint32Array(count);
  let u = 0;
  for (let i = 0; i < count; i++) {
    const a = bits[i * 3], b = bits[i * 3 + 1], c = bits[i * 3 + 2];
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & mask;
    for (;;) {
      const j = table[h];
      if (j < 0) { table[h] = u; out[u * 3] = a; out[u * 3 + 1] = b; out[u * 3 + 2] = c; index[i] = u++; break; }
      if (out[j * 3] === a && out[j * 3 + 1] === b && out[j * 3 + 2] === c) { index[i] = j; break; }
      h = (h + 1) & mask;
    }
  }
  return { pos: new Float32Array(out.buffer, 0, u * 3), index, verts: u };
}

// Crease edges of a triangle soup, exactly as three.js EdgesGeometry finds them (corners matched
// to 0.0001 after the positions became 32-bit floats; an edge is paired with the same edge running
// the other way in a later face, and drawn when the two faces' normals differ by `angleDeg` or
// more; an edge left without its pair is drawn; faces with two corners in one place are left out),
// but with numbers in typed arrays instead of a text key per corner: several times faster and with
// hardly any garbage. A large project's first 3D view spent 25 s in EdgesGeometry.
// -> Float32Array of segment ends (x, y, z, x, y, z, ...).
// (What it works in is kept from one element to the next: making it anew for each of a project's thousands of small
// elements took longer than the work.)
let corners = scratchCorners(1024), sides = scratchSides(1024);
function scratchCorners(nv: number) {
  const places = () => new Float64Array(nv), indices = () => new Uint32Array(nv);
  return { nv, table: new Int32Array(nv * 4), qx: places(), qy: places(), qz: places(), vi: indices(), sa: indices(), sb: indices() };
}
function scratchSides(size: number) {
  const keys = () => new Int32Array(size), normals = () => new Float32Array(size), ends = () => new Uint32Array(size);
  return { size, ka: keys(), kb: keys(), st: new Uint8Array(size), nx: normals(), ny: normals(), nz: normals(), c0: ends(), c1: ends() };
}
const KEEP = 1 << 16; // (corners: what one very large mesh needs is let go of again)
function cornersFor(nv: number) {
  if (nv > KEEP) return scratchCorners(nv);
  if (nv > corners.nv) corners = scratchCorners(nv * 2);
  return corners;
}
function sidesFor(size: number) {
  if (size > KEEP * 4) return scratchSides(size);
  if (size > sides.size) sides = scratchSides(size);
  return sides;
}
export function creaseEdges(src: Numbers, angleDeg = 25): Float32Array {
  const pos = src instanceof Float32Array ? src : Float32Array.from(src);
  const nv = Math.floor(pos.length / 3), nt = Math.floor(nv / 3);
  if (!nt) return new Float32Array(0);
  const P = 1e4;
  // corners: one index per place (keys as doubles: exact far from the origin too)
  let size = 16;
  while (size < nv * 2) size *= 2;
  let mask = size - 1;
  const { table, qx, qy, qz, vi, sa, sb } = cornersFor(nv);
  table.fill(-1, 0, size);
  let u = 0;
  for (let i = 0; i < nv; i++) {
    const a = Math.round(pos[i * 3] * P), b = Math.round(pos[i * 3 + 1] * P), c = Math.round(pos[i * 3 + 2] * P);
    let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)) & mask;
    for (;;) {
      const j = table[h];
      if (j < 0) { table[h] = u; qx[u] = a; qy[u] = b; qz[u] = c; vi[i] = u++; break; }
      if (qx[j] === a && qy[j] === b && qz[j] === c) { vi[i] = j; break; }
      h = (h + 1) & mask;
    }
  }
  const cos = Math.cos((angleDeg * Math.PI) / 180);
  // directed edges: 1 waiting for its pair (with its face and corners), 2 paired
  size = 16;
  while (size < nt * 6) size *= 2;
  mask = size - 1;
  const { ka, kb, st, nx, ny, nz, c0, c1 } = sidesFor(size);
  ka.fill(-1, 0, size);
  let ns = 0; // segments found (sa, sb), as pairs of corners (at most one per face side)
  for (let t = 0; t < nt; t++) {
    const p = t * 9;
    const w = [vi[t * 3], vi[t * 3 + 1], vi[t * 3 + 2]];
    if (w[0] === w[1] || w[1] === w[2] || w[0] === w[2]) continue;
    const ux = pos[p + 3] - pos[p], uy = pos[p + 4] - pos[p + 1], uz = pos[p + 5] - pos[p + 2];
    const vx = pos[p + 6] - pos[p], vy = pos[p + 7] - pos[p + 1], vz = pos[p + 8] - pos[p + 2];
    let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const l = Math.hypot(fx, fy, fz);
    if (l > 0) { fx /= l; fy /= l; fz /= l; }
    for (let k = 0; k < 3; k++) {
      const a = w[k], b = w[(k + 1) % 3];
      const ia = p + k * 3, ib = p + ((k + 1) % 3) * 3;
      // the same side of an earlier face, the other way round
      let r = (Math.imul(b, 73856093) ^ Math.imul(a, 19349663)) & mask;
      while (ka[r] >= 0 && !(ka[r] === b && kb[r] === a)) r = (r + 1) & mask;
      if (ka[r] >= 0 && st[r] === 1) {
        if (fx * nx[r] + fy * ny[r] + fz * nz[r] <= cos) { sa[ns] = ia; sb[ns++] = ib; }
        st[r] = 2;
      } else {
        let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & mask;
        while (ka[h] >= 0 && !(ka[h] === a && kb[h] === b)) h = (h + 1) & mask;
        if (ka[h] < 0) { ka[h] = a; kb[h] = b; st[h] = 1; nx[h] = fx; ny[h] = fy; nz[h] = fz; c0[h] = ia; c1[h] = ib; }
      }
    }
  }
  let open = 0;
  for (let h = 0; h < size; h++) if (ka[h] >= 0 && st[h] === 1) open++;
  const out = new Float32Array((ns + open) * 6);
  let o = 0;
  const put = (i: number, j: number) => { out[o++] = pos[i]; out[o++] = pos[i + 1]; out[o++] = pos[i + 2]; out[o++] = pos[j]; out[o++] = pos[j + 1]; out[o++] = pos[j + 2]; };
  for (let q = 0; q < ns; q++) put(sa[q], sb[q]);
  for (let h = 0; h < size; h++) if (ka[h] >= 0 && st[h] === 1) put(c0[h], c1[h]);
  return out;
}
