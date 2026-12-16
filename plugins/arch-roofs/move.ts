// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Move, rotate and mirror for roofs made by profile or on a face (./forms.js), registered with
// ops.transform: plan positions go through fn, directions turn with it.
import * as G from '../../src/core/geom.js';
import type { Patch, Pt, PtMap, XfOpts } from '../../src/plugin/model.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { FaceRecord } from './forms.js';

/**
 * What a mirror changes on a roof by outline besides its outline, which is reversed (src/model/ops.js): its slopes
 * go with their edges, edge i of the outline being edge n - 2 - i of the reversed one.
 */
export function roofSlopesXf(e: ElementRecord, _fn: PtMap, opts: XfOpts = {}) {
  if (opts.mirror == null || !e.boundary || !e.slopes) return {};
  const s = e.slopes, n = s.length;
  return { slopes: s.map((_: number | null, i: number) => s[(n - 2 - i + n) % n]) };
}

export function roofFormXf(e: ElementRecord, fn: PtMap, opts: XfOpts = {}) {
  const p: Patch = {};
  const vec = (v: Pt) => G.sub(fn(v), fn([0, 0]));
  if (e.form === 'profile' && Array.isArray(e.a) && Array.isArray(e.d)) {
    p.a = fn(e.a);
    p.d = G.norm(vec(e.d));
    // a mirror turns the extrusion to the other side of the line
    if (opts.mirror != null) { p.depth0 = -(Number.isFinite(Number(e.depth1)) ? Number(e.depth1) : 6000); p.depth1 = -(Number(e.depth0) || 0); }
  }
  if (e.form === 'face' && Array.isArray(e.faces)) {
    const pt3 = (q: number[]) => [...fn([q[0], q[1]]), q[2]];
    p.faces = e.faces.map((f: FaceRecord) => {
      const out = { ...f };
      if (Array.isArray(f.p)) out.p = pt3(f.p);
      if (Array.isArray(f.n)) out.n = [...vec([f.n[0], f.n[1]]), f.n[2]];
      if (Array.isArray(f.tris)) {
        const t: number[] = [];
        for (let i = 0; i + 2 < f.tris.length; i += 3) { const q = pt3([f.tris[i], f.tris[i + 1], f.tris[i + 2]]); t.push(Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10, q[2]); }
        out.tris = t;
      }
      return out;
    });
  }
  return p;
}
