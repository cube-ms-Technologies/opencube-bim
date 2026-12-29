// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Steelwork: members between points in space, trusses, and columns that branch like a tree.
import type { Builder, Storey, XY, XYZ } from './frame.js';

/** Puts members in, by points whose heights are above a storey. */
export class Steel {
  private b: Builder;
  private st: Storey;
  constructor(b: Builder, st: Storey) { this.b = b; this.st = st; }

  /** A member whose top runs from one point to another. */
  member(p: XYZ, q: XYZ, typeId: string, usage = 'brace') {
    this.b.add({ cat: 'beam', typeId, a: [p[0], p[1]], b: [q[0], q[1]], levelId: this.st.level.id, offA: p[2], offB: q[2], usage, noTrim: true });
  }

  /** A post from one height to another. */
  post([x, y]: XY, z0: number, z1: number, typeId: string) {
    this.b.add({ cat: 'column', typeId, p: [x, y], rot: 0, baseLevel: this.st.level.id, baseOffset: z0, topLevel: null, height: z1 - z0 });
  }

  /** Two members that cross, between two posts. */
  cross(p: XY, q: XY, z0: number, z1: number, typeId = 'bm-tube100') {
    this.member([...p, z0], [...q, z1], typeId);
    this.member([...p, z1], [...q, z0], typeId);
  }

  /**
   * A truss along a line across the building at x, from y0 to y1: its level bottom chord, its top chord under a roof (top(y)),
   * and the diagonals between them.
   */
  truss(x: number, y0: number, y1: number, bottom: number, top: (y: number) => number) {
    const n = Math.max(2, Math.round(Math.abs(y1 - y0) / 1300)), at = (i: number) => y0 + ((y1 - y0) * i) / n;
    this.member([x, y0, top(y0)], [x, y1, top(y1)], 'bm-tube150', 'girder');
    this.member([x, y0, bottom], [x, y1, bottom], 'bm-tube150', 'girder');
    // (their tops are half their depth over the middle of the chords they meet)
    for (let i = 0; i < n; i++) {
      const [z, w] = [i, i + 1].map((k) => (k % 2 ? bottom : top(at(k))) - 25);
      this.member([x, at(i), z], [x, at(i + 1), w], 'bm-tube100');
    }
  }

  /** A column that branches in four to what it carries: top(x, y). */
  tree([x, y]: XY, z0: number, fork: number, [dx, dy]: XY, top: (y: number) => number) {
    this.post([x, y], z0, fork, 'sc-tube320');
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.member([x, y, fork], [x + i * dx, y + j * dy, top(y + j * dy)], 'bm-tube150');
  }
}
