// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Whether a point is inside a ring, as pointInPoly (src/core/geom.js) says, for many points against one ring of
// many edges: the edges are listed by horizontal strips, and a point tries only those of its strip, the only
// ones that can count for it (an edge counts where its ends lie either side of the point's y). The answer is
// pointInPoly's, edge for edge.
                                        

/** A ring with its edges listed by strips (ringIndex). */
                                                                                                                     

// (at most this many strip entries for each edge: where long edges would list more, the strips are made fewer)
const MOST_PER_EDGE = 8;

/** The edges of a ring listed by strips of its height, about one strip for each edge. */
export function ringIndex(ring        )            {
  const m = ring.length;
  let minY = Infinity, maxY = -Infinity;
  for (const p of ring) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
  let n = Math.max(1, m), h = (maxY - minY) / n || 1;
  // (a strip past either end, or not a number, as where the extent is too large to divide, is the end one or the first)
  const strip = (y        ) => { const s = Math.floor((y - minY) / h); return s >= 0 ? (s < n ? s : n - 1) : 0; };
  for (;;) {
    let total = 0;
    for (let i = 0, j = m - 1; i < m; j = i++) total += Math.abs(strip(ring[i][1]) - strip(ring[j][1])) + 1;
    if (total <= MOST_PER_EDGE * m + 16 || n === 1) break;
    n = Math.max(1, n >> 1); h = (maxY - minY) / n || 1;
  }
  const start = new Int32Array(n + 1);
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const s0 = strip(Math.min(ring[i][1], ring[j][1])), s1 = strip(Math.max(ring[i][1], ring[j][1]));
    for (let s = s0; s <= s1; s++) start[s + 1]++;
  }
  for (let s = 1; s <= n; s++) start[s] += start[s - 1];
  const items = new Int32Array(start[n]), fill = start.slice(0, n);
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const s0 = strip(Math.min(ring[i][1], ring[j][1])), s1 = strip(Math.max(ring[i][1], ring[j][1]));
    for (let s = s0; s <= s1; s++) items[fill[s]++] = i;
  }
  return { ring, minY, h, n, start, items };
}

/** Whether (x, y) is inside the ring, as pointInPoly says. */
export function inRing(ix           , x        , y        )          {
  const { ring, minY, h, n, start, items } = ix, m = ring.length;
  let s = Math.floor((y - minY) / h);
  s = s >= 0 ? (s < n ? s : n - 1) : 0;
  let inside = false;
  for (let k = start[s]; k < start[s + 1]; k++) {
    const i = items[k], a = ring[i], b = ring[i === 0 ? m - 1 : i - 1];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
