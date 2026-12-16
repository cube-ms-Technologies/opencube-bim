// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The 3D parts of a door, a window or a wall opening: the parts of its object where its type has
// one, a frame, leaf or glass from the type's sizes otherwise; an opening is only its hole.
import { Part, box, d3, mapParts, Z } from '../../src/geometry/solids.js';
import type { Vec3 } from '../../src/plugin/geometry.js';
import type { TypeRecord } from '../../src/plugin-api/declared.js';
import type { OpeningGeo } from './geom.js';

export function hostedParts(g: OpeningGeo | null | undefined, cat: string) {
  if (!g || cat === 'opening') return [];
  if (g.family) {
    const ex = g.extN;
    return mapParts(g.family.parts, (x, y, z) => [g.c[0] + g.d[0] * x + ex[0] * y, g.c[1] + g.d[1] * x + ex[1] * y, g.z0 + z]);
  }
  const t: Partial<TypeRecord> = g.type || {};
  const frameMat = t.frameMat || 'm-wood';
  const frame = new Part(frameMat);
  const fw = t.frameW || 50;
  const fd = Math.min(t.frameD || 80, g.T);
  const dd = d3(g.d), nn = d3(g.n);
  const at = (u: number, v: number, z: number): Vec3 => [g.c[0] + g.d[0] * u + g.n[0] * v, g.c[1] + g.d[1] * u + g.n[1] * v, z];
  const hw = g.w / 2;
  const parts = [frame];
  if (cat === 'door') {
    if (fd > 0) {
      box(null, at(-hw + fw / 2, 0, g.z0 + g.h / 2), dd, nn, Z, fw / 2, fd / 2, g.h / 2, frame);
      box(null, at(hw - fw / 2, 0, g.z0 + g.h / 2), dd, nn, Z, fw / 2, fd / 2, g.h / 2, frame);
      box(null, at(0, 0, g.z1 - fw / 2), dd, nn, Z, hw - fw, fd / 2, fw / 2, frame);
    }
    if (g.kind !== 'opening') {
      const leaf = new Part(t.leafMat || 'm-wood');
      const lt = t.leafThk || 40;
      const iw = g.w - 2 * fw, ih = g.h - fw;
      const vz = g.z0 + ih / 2;
      if (g.kind === 'double') {
        box(null, at(-iw / 4, 0, vz), dd, nn, Z, iw / 4 - 2, lt / 2, ih / 2, leaf);
        box(null, at(iw / 4, 0, vz), dd, nn, Z, iw / 4 - 2, lt / 2, ih / 2, leaf);
      } else if (g.kind === 'sliding') {
        box(null, at(-iw / 4, -lt / 2 - 2, vz), dd, nn, Z, iw / 4 + 20, lt / 2, ih / 2, leaf);
        box(null, at(iw / 4, lt / 2 + 2, vz), dd, nn, Z, iw / 4 + 20, lt / 2, ih / 2, leaf);
      } else {
        box(null, at(0, 0, vz), dd, nn, Z, iw / 2 - 2, lt / 2, ih / 2, leaf);
      }
      parts.push(leaf);
    }
  } else {
    const glass = new Part(t.glassMat || 'm-glass');
    box(null, at(-hw + fw / 2, 0, g.z0 + g.h / 2), dd, nn, Z, fw / 2, fd / 2, g.h / 2, frame);
    box(null, at(hw - fw / 2, 0, g.z0 + g.h / 2), dd, nn, Z, fw / 2, fd / 2, g.h / 2, frame);
    box(null, at(0, 0, g.z0 + fw / 2), dd, nn, Z, hw - fw, fd / 2, fw / 2, frame);
    box(null, at(0, 0, g.z1 - fw / 2), dd, nn, Z, hw - fw, fd / 2, fw / 2, frame);
    if (g.kind === 'casement' || g.kind === 'sliding') {
      box(null, at(0, 0, g.z0 + g.h / 2), dd, nn, Z, fw / 2, fd / 2, g.h / 2 - fw, frame);
    }
    box(null, at(0, 0, g.z0 + g.h / 2), dd, nn, Z, hw - fw, 4, g.h / 2 - fw, glass);
    // sill projection on the exterior
    const sill = new Part('m-stone');
    box(null, at(0, g.extN[0] * g.n[0] + g.extN[1] * g.n[1] > 0 ? g.T / 2 : -g.T / 2, g.z0 - 15), dd, nn, Z, hw + 30, 40, 15, sill);
    parts.push(glass, sill);
  }
  return parts;
}
