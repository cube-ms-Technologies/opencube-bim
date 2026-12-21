// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The cells of a facade's grid clipped to its outline. A cell no edge of the outline comes near is wholly
// inside it or wholly outside, which one point of it says; only the others are given to Clipper, each with
// the edges near it and the rest of the outline drawn in to run round the cell, so that the work grows with
// the edges in each cell and not with the outline's points times the cells.
import * as C from '../../src/core/clip.js';
import type { Vec2 } from '../../src/plugin/geometry.js';
import type { FacadeShape } from './facade.js';

/** The most places in a facade's cells its outline's edges may be in, all told (an edge in ten cells is in ten places). */
export const MOST_CELL_EDGES = 100000;
/** The most points of outline looked at for the cells its edges are in: past it, the facade is not laid out. */
export const MOST_CELL_POINTS = 5000000;
// An outline of this many points or fewer is given to Clipper whole for each cell: there is nothing to save.
const FEW_POINTS = 100;

interface Box { x0: number; y0: number; x1: number; y1: number }
// An edge this near a cell (mm) is taken as in it: far enough that Clipper's rounding (0.01 mm) cannot bring it in.
const NEAR = 0.05;

// The index of the last value of a sorted list that is at most x (0 at least).
function lastAt(list: number[], x: number) {
  let lo = 0, hi = list.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (list[mid] <= x) lo = mid; else hi = mid - 1; }
  return lo;
}
// The cells between the lines `list` from lo to hi (NEAR past them too): the first and the last, first > last when none.
function cellsOf(list: number[], lo: number, hi: number): [number, number] {
  const n = list.length - 1;
  if (hi < list[0] - NEAR || lo > list[n] + NEAR) return [1, 0];
  let a = Math.min(lastAt(list, lo), n - 1), b = Math.min(lastAt(list, hi), n - 1);
  while (a > 0 && list[a] + NEAR >= lo) a--;
  while (b < n - 1 && list[b + 1] - NEAR <= hi) b++;
  return [a, b];
}

const ringsOf = (S: FacadeShape[]) => S.flatMap((s) => [s.outer, ...s.holes]);

/**
 * Which cells of the grid (us across, zs up) an edge of the outline is in or near: true at j * columns + i.
 * Throws where the edges are in more than MOST_CELL_EDGES places: a grid line crosses the outline at most
 * once for each, so that the facade's segments and bars are held to it too.
 */
export function crossedCells(S: FacadeShape[], us: number[], zs: number[]): Uint8Array {
  const nu = us.length - 1, crossed = new Uint8Array(nu * (zs.length - 1));
  let places = 0;
  for (const ring of ringsOf(S)) {
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k], q = ring[(k + 1) % ring.length];
      const [j0, j1] = cellsOf(zs, Math.min(p[1], q[1]), Math.max(p[1], q[1]));
      const dz = q[1] - p[1];
      for (let j = j0; j <= j1; j++) {
        // (the part of the edge at this row's height)
        let a = p[0], b = q[0];
        if (dz) {
          const at = (z: number) => p[0] + (q[0] - p[0]) * Math.max(0, Math.min(1, (z - p[1]) / dz));
          a = at(zs[j] - NEAR); b = at(zs[j + 1] + NEAR);
        }
        const [i0, i1] = cellsOf(us, Math.min(a, b), Math.max(a, b));
        for (let i = i0; i <= i1; i++) crossed[j * nu + i] = 1;
        places += Math.max(0, i1 - i0) + 1;
        if (places > MOST_CELL_EDGES) {
          throw new Error(`the edges of its outline cross its panels more than the ${MOST_CELL_EDGES.toLocaleString('en')} times they may`);
        }
      }
    }
  }
  return crossed;
}

// Whether the edge p-q comes into the box, its sides included.
function meets(p: Vec2, q: Vec2, b: Box) {
  if (Math.max(p[0], q[0]) < b.x0 || Math.min(p[0], q[0]) > b.x1 || Math.max(p[1], q[1]) < b.y0 || Math.min(p[1], q[1]) > b.y1) return false;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const side = (x: number, y: number) => dx * (y - p[1]) - dy * (x - p[0]);
  const s = [side(b.x0, b.y0), side(b.x1, b.y0), side(b.x1, b.y1), side(b.x0, b.y1)];
  return !(s.every((v) => v > 0) || s.every((v) => v < 0));
}

/**
 * A ring as it goes round and through a box: the edges that come into it as they are, the others drawn in to
 * run along its sides, the same way round it. What the ring goes round inside the box is unchanged.
 */
function drawnIn(ring: Vec2[], b: Box): Vec2[] {
  const out: Vec2[] = [], drawn: boolean[] = [];
  const corners: Vec2[] = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]; // (anticlockwise)
  const onSide = (p: Vec2, q: Vec2, r: Vec2) => (p[0] === q[0] && q[0] === r[0] && (p[0] === b.x0 || p[0] === b.x1))
    || (p[1] === q[1] && q[1] === r[1] && (p[1] === b.y0 || p[1] === b.y1));
  const put = (p: Vec2, d: boolean) => {
    const n = out.length;
    if (n && out[n - 1][0] === p[0] && out[n - 1][1] === p[1]) { drawn[n - 1] &&= d; return; }
    // (three points one after another on one side of the box: the middle one says nothing)
    if (d && n > 1 && drawn[n - 1] && drawn[n - 2] && onSide(out[n - 2], out[n - 1], p)) { out[n - 1] = p; return; }
    out.push(p); drawn.push(d);
  };
  const clamp = (p: Vec2): Vec2 => [Math.max(b.x0, Math.min(b.x1, p[0])), Math.max(b.y0, Math.min(b.y1, p[1]))];
  // where a point of the box's sides is along them, anticlockwise from its first corner, a side counting 1
  const along = (p: Vec2) => {
    if (p[1] === b.y0 && p[0] < b.x1) return (p[0] - b.x0) / (b.x1 - b.x0);
    if (p[0] === b.x1 && p[1] < b.y1) return 1 + (p[1] - b.y0) / (b.y1 - b.y0);
    if (p[1] === b.y1 && p[0] > b.x0) return 2 + (b.x1 - p[0]) / (b.x1 - b.x0);
    return 3 + (b.y1 - p[1]) / (b.y1 - b.y0);
  };
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k], q = ring[(k + 1) % ring.length];
    if (meets(p, q, b)) { put(p, false); put(q, false); continue; }
    const c = clamp(p), d = clamp(q);
    put(c, true);
    // an edge with the whole box on one side of a side's line runs along that side; any other passes one
    // corner of the box or more, on the side of it the box's middle is not
    const beside = (p[0] < b.x0 && q[0] < b.x0) || (p[0] > b.x1 && q[0] > b.x1) || (p[1] < b.y0 && q[1] < b.y0) || (p[1] > b.y1 && q[1] > b.y1);
    if (!beside) {
      const left = (q[0] - p[0]) * ((b.y0 + b.y1) / 2 - p[1]) - (q[1] - p[1]) * ((b.x0 + b.x1) / 2 - p[0]) > 0;
      const from = along(c);
      let to = along(d);
      if (left) { if (to < from) to += 4; for (let m = Math.floor(from) + 1; m < to; m++) put(corners[m % 4], true); }
      else { if (to > from) to -= 4; for (let m = Math.ceil(from) - 1; m > to; m--) put(corners[((m % 4) + 4) % 4], true); }
    }
    put(d, true);
  }
  return out;
}

const r2 = (v: number) => Math.round(v * 100) / 100; // (as Clipper gives a point back)

/** The pieces of each cell of the grid inside the outline S, by j * columns + i: none for one outside. `crossed`: crossedCells of them. */
export function cellPieces(S: FacadeShape[], us: number[], zs: number[], crossed: Uint8Array): (FacadeShape[] | undefined)[] {
  const nu = us.length - 1, nz = zs.length - 1;
  const rings = ringsOf(S), whole = rings.reduce((n, r) => n + r.length, 0) <= FEW_POINTS;
  const out: (FacadeShape[] | undefined)[] = new Array(nu * nz);
  let points = 0;
  for (let j = 0; j < nz; j++) {
    // how the outline runs past the row's middle: where each edge crosses it, and which way
    const mid = (zs[j] + zs[j + 1]) / 2;
    const hits: [number, number][] = [];
    for (const ring of rings) {
      for (let k = 0; k < ring.length; k++) {
        const p = ring[k], q = ring[(k + 1) % ring.length];
        if ((p[1] <= mid) !== (q[1] <= mid)) hits.push([p[0] + ((q[0] - p[0]) * (mid - p[1])) / (q[1] - p[1]), q[1] > p[1] ? 1 : -1]);
      }
    }
    hits.sort((a, b) => a[0] - b[0]);
    let near: Vec2[][] | null = null; // the outline drawn in to the row, for the cells its edges are in
    let turns = 0, h = 0;
    for (let i = 0; i < nu; i++) {
      const at = (us[i] + us[i + 1]) / 2;
      while (h < hits.length && hits[h][0] < at) turns += hits[h++][1];
      if (!crossed[j * nu + i]) {
        const x0 = r2(us[i]), x1 = r2(us[i + 1]), y0 = r2(zs[j]), y1 = r2(zs[j + 1]);
        if (turns) out[j * nu + i] = [{ outer: [[x1, y1], [x0, y1], [x0, y0], [x1, y0]], holes: [] }];
        continue;
      }
      const cell = [[us[i], zs[j]], [us[i + 1], zs[j]], [us[i + 1], zs[j + 1]], [us[i], zs[j + 1]]];
      let pieces: FacadeShape[];
      if (whole) pieces = C.intersection(S, [cell]);
      else {
        near ||= rings.map((r) => drawnIn(r, { x0: us[0] - 10, x1: us[nu] + 10, y0: zs[j] - 1, y1: zs[j + 1] + 1 }));
        points += near.reduce((n, r) => n + r.length, 0);
        if (points > MOST_CELL_POINTS) {
          throw new Error('its outline has too many points for the panels its edges are in'
            + ` (more than ${MOST_CELL_POINTS.toLocaleString('en')} to look at, all told)`);
        }
        const box = { x0: us[i] - NEAR, x1: us[i + 1] + NEAR, y0: zs[j] - NEAR, y1: zs[j + 1] + NEAR };
        pieces = C.intersection(near.map((r) => drawnIn(r, box)), [cell]);
      }
      if (pieces.length) out[j * nu + i] = pieces;
    }
  }
  return out;
}
