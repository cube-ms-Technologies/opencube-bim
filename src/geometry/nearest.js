// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The height at a plan point from the nearest survey points, for a TIN's boundary outside its points
// (src/geometry/tin.js). Pure functions on plain arrays.
                                        

/** Points in a k-d tree (nearTree): their indices, ordered so that each part's median splits it on x, then y. */
                                                        
/** The points in a k-d tree. */
export function nearTree(pts        )           {
  const ids = new Int32Array(pts.length);
  for (let i = 0; i < ids.length; i++) ids[i] = i;
  // (ids[lo..hi] around their median on x, then y, then x..., each half in turn)
  const stack                             = [[0, ids.length - 1, 0]];
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [lo, hi, axis] = top;
    if (hi - lo < 1) continue;
    const m = (lo + hi) >> 1;
    let l = lo, h = hi;
    while (h > l) {
      const pivot = pts[ids[(l + h) >> 1]][axis];
      let i = l, j = h;
      while (i <= j) {
        while (pts[ids[i]][axis] < pivot) i++;
        while (pts[ids[j]][axis] > pivot) j--;
        if (i <= j) { const t = ids[i]; ids[i] = ids[j]; ids[j] = t; i++; j--; }
      }
      if (m <= j) h = j; else if (m >= i) l = i; else break;
    }
    stack.push([lo, m - 1, 1 - axis], [m + 1, hi, 1 - axis]);
  }
  return { ids, pts };
}
const trees = new WeakMap                  ();
// (idwZ's list of the parts of a tree still to look in: two for each level, at most 64 levels deep)
const SEARCH = new Float64Array(7 * 130);
/** The k-d tree of these points, made once for all the heights asked of them. */
export function treeOf(pts        )           {
  let tree = trees.get(pts);
  if (!tree) { tree = nearTree(pts); trees.set(pts, tree); }
  return tree;
}
/**
 * Inverse-distance z from the k nearest points (extrapolation outside a TIN's hull), or the z of the first point
 * within 1e-6 mm where there is one: the same points in the same order as a pass over them all would find.
 */
export function idwZ(tree          , x        , y        , k = 4)         {
  const { ids, pts } = tree;
  // (the k best so far, nearest first, by distance and then by their order among the points; a point within
  // 1e-6 mm is at distance -1, nearer than any other)
  const bd           = [], bi           = [];
  const better = (d        , i        , at        ) => d < bd[at] || (d === bd[at] && i < bi[at]);
  // (each part of the tree still to look in, with its extent: lo, hi, axis, minX, minY, maxX, maxY)
  const S = SEARCH;
  S.set([0, ids.length - 1, 0, -Infinity, -Infinity, Infinity, Infinity]);
  for (let top = 7; top > 0;) {
    top -= 7;
    const lo = S[top], hi = S[top + 1], axis = S[top + 2];
    if (hi < lo) continue;
    // (a part farther than the k-th, and farther than 1e-6 mm, holds none of them)
    const gx = x < S[top + 3] ? S[top + 3] - x : x > S[top + 5] ? x - S[top + 5] : 0;
    const gy = y < S[top + 4] ? S[top + 4] - y : y > S[top + 6] ? y - S[top + 6] : 0;
    if (bd.length === k && gx * gx + gy * gy > Math.max(bd[k - 1], 1e-12)) continue;
    const m = (lo + hi) >> 1, id = ids[m], p = pts[id];
    const d0 = (p[0] - x) ** 2 + (p[1] - y) ** 2, d = d0 < 1e-12 ? -1 : d0;
    if (bd.length < k || better(d, id, bd.length - 1)) {
      let i = bd.length < k ? bd.length : k - 1;
      while (i > 0 && better(d, id, i - 1)) { if (i < k) { bd[i] = bd[i - 1]; bi[i] = bi[i - 1]; } i--; }
      bd[i] = d; bi[i] = id;
    }
    // (both halves, the one on the side of (x, y) last, to be looked in first)
    const v = p[axis], x0 = S[top + 3], y0 = S[top + 4], x1 = S[top + 5], y1 = S[top + 6];
    const low = (axis === 0 ? x : y) < v;
    for (let h = 0; h < 2; h++) {
      const upper = low === (h === 0);
      S[top] = upper ? m + 1 : lo; S[top + 1] = upper ? hi : m - 1; S[top + 2] = 1 - axis;
      S[top + 3] = upper && axis === 0 ? v : x0; S[top + 4] = upper && axis === 1 ? v : y0;
      S[top + 5] = !upper && axis === 0 ? v : x1; S[top + 6] = !upper && axis === 1 ? v : y1;
      top += 7;
    }
  }
  if (!bd.length) return 0;
  if (bd[0] < 0) return pts[bi[0]][2];
  let sw = 0, sz = 0;
  for (let i = 0; i < bd.length; i++) { const w = 1 / bd[i]; sw += w; sz += w * pts[bi[i]][2]; }
  return sz / sw;
}
