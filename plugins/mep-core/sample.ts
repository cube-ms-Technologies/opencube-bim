// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP's part of the sample project (sample.contribute in src/kernel/api.js): the content. Each
// plugin of MEP adds its own part of the fit-out after this.
import { ensureMEP } from './catalog.js';
import type { Doc } from '../../src/plugin-api/declared.js';
import type { Vec3 } from '../../src/plugin/geometry.js';

export function sampleMEP({ doc }: { doc: Doc }) {
  doc.run('MEP', () => { ensureMEP(doc); });
}

/** For a discipline's part: run(cat, points, extra) adds a run through [x, y, z] points on a storey. */
export function sampleRun(doc: Doc, levelId: string) {
  return (cat: string, pts: Vec3[], extra: { [field: string]: unknown }) => {
    for (let i = 1; i < pts.length; i++) {
      const A = pts[i - 1], B = pts[i];
      doc.addEl({ cat, levelId, a: [A[0], A[1]], b: [B[0], B[1]], offA: A[2], offB: B[2], ...extra });
    }
  };
}
