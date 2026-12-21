// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Points of a mesh numbered by the place they are at, so that what is looked up by a point or an edge is looked
// up by whole numbers (a hash table with open addressing), not by a text made of its coordinates.

/** The slots of a table that is to hold n: at least twice as many, a power of two. */
export const tableSize = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(2, n) * 2));
/** A whole number to look for the place of (x, y, z) in a table from. */
export const mixed = (x: number, y: number, z: number) => {
  const h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  return (h ^ (h >>> 15)) >>> 0;
};

/** A number from 0 for each of the first n points (x, y, z after x, y, z), the same for those at one place once rounded to 1 / scale mm. */
export function numbered(pos: ArrayLike<number>, n: number, scale: number): Int32Array {
  const size = tableSize(n), slots = new Int32Array(size).fill(-1), out = new Int32Array(n);
  const at: number[] = []; // (the places met: x, y, z of each)
  for (let i = 0; i < n; i++) {
    const x = Math.round(pos[i * 3] * scale), y = Math.round(pos[i * 3 + 1] * scale), z = Math.round(pos[i * 3 + 2] * scale);
    let h = mixed(x, y, z) & (size - 1);
    for (; slots[h] >= 0; h = (h + 1) & (size - 1)) { const k = slots[h] * 3; if (at[k] === x && at[k + 1] === y && at[k + 2] === z) break; }
    if (slots[h] < 0) { slots[h] = at.length / 3; at.push(x, y, z); }
    out[i] = slots[h];
  }
  return out;
}
