// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What is seen of an object from above, for its plan: the area its up-facing triangles cover. The triangles
// of a face share their inner edges, each running it one way and its neighbour the other, so the
// rings left when those cancel go round the same area as the triangles do, as many times at each point as
// there are triangles over it. Those rings are what is united: a round form's few thousand points, not its
// tens of thousands of triangles, which took Clipper a time that grew with their square.
import { union, type Shape } from '../../src/core/clip.js';
import { ccw, crossings, type Vec2 } from '../../src/core/geom.js';
import { entryIn } from '../../src/plugin/model.js';

const GRID = 100; // (Clipper's grid, src/core/clip.js: 0.01 mm. Points that are one to it are one here)

/** Numbers points of the grid from 0, a point the same number each time it is met. */
class Points {
  xs: number[] = [];
  ys: number[] = [];
  private seen = new Map<number, Map<number, number>>();
  at(x: number, y: number): number {
    const X = Math.round(x * GRID), Y = Math.round(y * GRID);
    const column = entryIn(this.seen, X, () => new Map<number, number>());
    let id = column.get(Y);
    if (id === undefined) { id = this.xs.length; column.set(Y, id); this.xs.push(X); this.ys.push(Y); }
    return id;
  }
}

/** The part at or below z = top of a triangle [x, y, z] x 3. */
function below(tri: number[][], top: number): number[][] {
  if (Math.max(tri[0][2], tri[1][2], tri[2][2]) <= top) return tri;
  const out: number[][] = [];
  for (let k = 0; k < 3; k++) {
    const p = tri[k], q = tri[(k + 1) % 3];
    const pin = p[2] <= top, qin = q[2] <= top;
    if (pin) out.push(p);
    if (pin !== qin) { const t = (top - p[2]) / (q[2] - p[2]); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, top]); }
  }
  return out;
}

/** What is seen from above of a form's triangles between two heights, one by one, each counter-clockwise: [x, y] x 3 or 4. */
function upFacing(P: ArrayLike<number>, top: number, bottom: number): Vec2[][] {
  const out: Vec2[][] = [];
  for (let i = 0; i + 8 < P.length; i += 9) {
    const a = [P[i], P[i + 1], P[i + 2]], b = [P[i + 3], P[i + 4], P[i + 5]], c = [P[i + 6], P[i + 7], P[i + 8]];
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (nz <= 1e-6 || Math.max(a[2], b[2], c[2]) < bottom) continue;
    const seen = below([a, b, c], top);
    if (seen.length >= 3) out.push(ccw(seen.map((p): Vec2 => [p[0], p[1]])));
  }
  return out;
}

/** The rings left round triangles once the edges they share cancel. */
function ringsRound(triangles: Vec2[][]): Vec2[][] {
  const pts = new Points();
  // (how many more times each edge is run from its lower numbered point to its higher than the other way)
  const net = new Map<number, Map<number, number>>();
  for (const t of triangles) {
    const ids = t.map((p) => pts.at(p[0], p[1]));
    for (let k = 0; k < ids.length; k++) {
      const p = ids[k], q = ids[(k + 1) % ids.length];
      if (p === q) continue;
      const to = entryIn(net, Math.min(p, q), () => new Map<number, number>());
      to.set(Math.max(p, q), (to.get(Math.max(p, q)) ?? 0) + (p < q ? 1 : -1));
    }
  }
  return chained(net).map((ring) => ring.map((id): Vec2 => [pts.xs[id] / GRID, pts.ys[id] / GRID]));
}

/** The edges left, each run from end to end, as closed rings: as many leave each point as come to it. */
function chained(net: Map<number, Map<number, number>>): number[][] {
  const next = new Map<number, number[]>();
  for (const [p, to] of net) for (const [q, n] of to) {
    const list = n ? entryIn(next, n > 0 ? p : q, (): number[] => []) : [];
    for (let i = Math.abs(n); i > 0; i--) list.push(n > 0 ? q : p);
  }
  const rings: number[][] = [];
  for (const start of next.keys()) {
    // (a walk from point to point: where it comes back to a point it has been through, that is a ring)
    const path = [start], place = new Map([[start, 0]]);
    for (let to = next.get(start)?.pop(); to !== undefined; to = next.get(path[path.length - 1])?.pop()) {
      const back = place.get(to);
      if (back === undefined) { place.set(to, path.length); path.push(to); continue; }
      const ring = path.splice(back + 1);
      for (const p of ring) place.delete(p);
      if (ring.length > 1) rings.push([to, ...ring]);
    }
  }
  return rings;
}

/** The most points the rings round what is seen of an object may have, and the most times they may cross one another. */
const MOST_POINTS = 100000, MOST_CROSSED = 50000;

/** Up to this many triangles are united as they are: the same outline to 0.01 mm, and point for point what it always was. */
const FEW = 1000;

/**
 * The outline of what is seen from above of an object's forms (their triangles, facing out) between the two
 * heights. Clipper cannot be stopped once started, so what it is given is counted first: past the limits, or
 * where the rings are too bunched to count (crossings), it throws, saying why.
 */
export function seenFromAbove(forms: readonly ArrayLike<number>[], top: number, bottom: number): Shape[] {
  const seen = forms.map((P) => upFacing(P, top, bottom)), say = (n: number) => n.toLocaleString('en');
  const rings = seen.flatMap(ringsRound), few = seen.reduce((n, t) => n + t.length, 0) <= FEW;
  const points = rings.reduce((n, r) => n + r.length, 0);
  if (points > MOST_POINTS) throw new Error(`the outlines of its forms have ${say(points)} points, more than the ${say(MOST_POINTS)} they may have`);
  if (crossings(rings, MOST_CROSSED) > MOST_CROSSED) {
    throw new Error(`the outlines of its forms cross more than the ${say(MOST_CROSSED)} times they may, or are too bunched to work out`);
  }
  return rings.length ? union(few ? seen.flat() : rings) : [];
}
