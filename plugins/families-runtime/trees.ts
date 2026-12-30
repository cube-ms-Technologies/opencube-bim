// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The shape of a tree, as the forms of a custom object: a trunk, limbs up it that fork into twigs, and leaves round
// the twigs' ends. Each tree has its own proportions and branches, worked out from its seed: the same seed, the same tree.
// And that of a clipped hedge, with leaves on its faces.
import type { FamilySolid } from './build.js';

type P3 = [x: number, y: number, z: number];
type Random = () => number;

/** The materials of a tree: its bark, and the greens its leaves are mixed from. */
export interface TreeMaterials { bark: string; leaves: string[] }

/** Numbers from 0 to 1, always the same for a seed. */
export function randomFrom(seed: number): Random {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const along = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const far = (a: P3, d: P3, k: number): P3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const round = (p: P3, by: number) => p.map((c) => Math.round(c * by) / by) as P3;
const unit = (d: P3): P3 => { const l = Math.hypot(...d) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
/** The way that is `z` up (-1 to 1) and at an angle round. */
const way = (angle: number, z: number): P3 => { const r = Math.sqrt(1 - z * z); return [r * Math.cos(angle), r * Math.sin(angle), z]; };
/** A working plane at a point, facing a way. (Rounded: these numbers are kept in the project's file.) */
function facing(o: P3, d: P3) {
  const n = unit(d), u = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n));
  return { o: round(o, 1), u: round(u, 1e5), v: round(cross(n, u), 1e5), n: round(n, 1e5) };
}
const ring = (sides: number, r: number) => Array.from({ length: sides }, (_, i) => {
  const a = (2 * Math.PI * i) / sides;
  return [r * Math.cos(a), r * Math.sin(a)];
});

/** A leaf's outline, so long and so wide, lying at an angle about a point. */
const leaf = (x: number, y: number, angle: number, long: number, wide: number) => [[-0.5, 0], [-0.05, 0.5], [0.5, 0], [-0.05, -0.5]].map(([p, q]) => [
  Math.round(x + p * long * Math.cos(angle) - q * wide * Math.sin(angle)), Math.round(y + p * long * Math.sin(angle) + q * wide * Math.cos(angle))]);

/** A tree of a height, standing at the object's own origin. */
export function treeForms(height: number, seed: number, mats: TreeMaterials): FamilySolid[] {
  const R = randomFrom(seed), H = height, between = (a: number, b: number) => a + (b - a) * R();
  const forms: FamilySolid[] = [], ends: P3[] = [];
  const limb = (a: P3, b: P3, r0: number, r1: number, sides: number) => {
    const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    forms.push({ kind: 'blend', name: 'Branch', base: ring(sides, H * r0), top: ring(sides, H * r1), from: 0, to: Math.round(Math.hypot(...d)),
      wp: facing(a, d), mat: mats.bark });
  };
  // the crown: an egg round a middle, so wide, from the lowest leaves to the top
  const wide = H * between(0.2, 0.29), low = H * between(0.2, 0.26), middle: P3 = [H * between(-0.02, 0.02), H * between(-0.02, 0.02), H * between(0.52, 0.6)];
  const crown = (d: P3, k: number): P3 => [middle[0] + d[0] * wide * k, middle[1] + d[1] * wide * k,
    middle[2] + d[2] * k * (d[2] > 0 ? H * 0.93 - middle[2] : middle[2] - low)];
  // the trunk, and the leader it goes on as
  const fork: P3 = [middle[0] / 2, middle[1] / 2, low * 0.95], top = crown([0, 0, 1], 0.72);
  limb([0, 0, 0], fork, 0.019, 0.013, 9);
  limb(fork, top, 0.0125, 0.004, 7);
  const LIMBS = 7, start = between(0, 6.28);
  for (let i = 0; i < LIMBS; i++) {
    const z = -0.75 + (1.35 * (i + 0.5)) / LIMBS, a = start + i * 2.4 + between(-0.25, 0.25), end = crown(way(a, z), 0.5);
    // (it leaves the leader lower than it ends)
    const from = end[2] - Math.hypot(end[0] - middle[0], end[1] - middle[1]) * 0.8;
    limb(along(fork, top, Math.min(0.9, Math.max(0, (from - fork[2]) / (top[2] - fork[2])))), end, 0.0075, 0.004, 6);
    for (const side of [-1, 0, 1]) {
      const up = Math.min(0.9, Math.max(-0.9, z + (side ? -0.1 : 0.3) + between(-0.17, 0.17)));
      const tip = crown(way(a + side * 0.85 + between(-0.2, 0.2), up), between(0.74, 0.9));
      limb(end, tip, 0.004, 0.002, 5);
      ends.push(tip);
    }
  }
  ends.push(crown([0, 0, 1], 0.85));
  // the leaves: round each end, on planes that pass through the whole crown at every angle (a form for a spray of leaves
  // on each end would be four times the forms, and the forms are what a tree costs)
  const PLANES = 32, ball = H * 0.115, apart = H * 0.075, main = Math.floor(R() * mats.leaves.length);
  for (let i = 0; i < PLANES; i++) {
    const n = way(start + 2.4 * i, 1 - (2 * (i + R())) / PLANES), at = facing(far(ends[i % ends.length], n, ball * between(-0.7, 0.7)), n);
    const placed: number[][] = [], loops: number[][][] = [];
    for (const end of ends) {
      const d: P3 = [end[0] - at.o[0], end[1] - at.o[1], end[2] - at.o[2]], off = dot(d, at.n) / ball;
      if (Math.abs(off) > 0.95) continue;
      const reach = ball * Math.sqrt(1 - off * off);
      for (let k = 0; k < 3 * Math.sqrt(1 - off * off); k++) {
        const a = between(0, 6.28), r = reach * Math.sqrt(between(0.15, 1)), x = dot(d, at.u) + r * Math.cos(a), y = dot(d, at.v) + r * Math.sin(a);
        if (placed.some((q) => Math.hypot(q[0] - x, q[1] - y) < apart)) continue;
        placed.push([x, y]);
        loops.push(leaf(x, y, between(0, 6.28), H * between(0.054, 0.074), H * 0.043));
      }
    }
    const mat = mats.leaves[(i % 2 ? main : i) % mats.leaves.length];
    if (loops.length) forms.push({ kind: 'extrusion', name: 'Leaves', loops, from: 0, to: 8, wp: at, mat });
  }
  return forms;
}

/** A clipped hedge, w along x and d along y with its middle at the object's own origin: a block, with leaves of two greens on each face. */
export function hedgeForms([w, d, h]: P3, seed: number, [main, ...others]: string[]): FamilySolid[] {
  const R = randomFrom(seed), forms: FamilySolid[] = [{ kind: 'box', name: 'Hedge', x: 0, y: 0, z: 0, w, d, h, mat: main }];
  const LONG = 130, WIDE = 85, x = w / 2, y = d / 2;
  // (a face's corner, the way out of it, and the way along it: its size along that and across)
  const faces: [P3, P3, P3, number, number][] = [[[-x, -y, h], [0, 0, 1], [1, 0, 0], w, d], [[-x, -y, 0], [0, -1, 0], [1, 0, 0], w, h],
    [[x, y, 0], [0, 1, 0], [-1, 0, 0], w, h], [[x, -y, 0], [1, 0, 0], [0, 1, 0], d, h], [[-x, y, 0], [-1, 0, 0], [0, -1, 0], d, h]];
  for (const [o, n, u, along, across] of faces) others.forEach((mat, i) => {
    const placed: number[][] = [], loops: number[][][] = [];
    for (let k = 0; k < (along * across) / 30000; k++) {
      const a = R() * along, b = R() * across;
      if (placed.some((q) => Math.hypot(q[0] - a, q[1] - b) < LONG)) continue;
      placed.push([a, b]);
      loops.push(leaf(a, b, R() * 6.28, LONG * (0.7 + 0.3 * R()), WIDE));
    }
    if (loops.length) forms.push({ kind: 'extrusion', name: 'Leaves', loops, from: 0, to: 15 + 15 * i, mat, wp: { o, u, v: cross(n, u), n } });
  });
  return forms;
}
