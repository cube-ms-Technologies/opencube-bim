// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the plant on a roof stands on: a concrete plinth under each piece of equipment, and steel stands under the pipes
// and ducts that run over the roof.
import type { Builder, Storey } from './frame.js';

/** The top of the roof over its level, how far a plinth reaches past what stands on it, and how far apart stands are. */
const TOP = 20, PAST = 100, SPAN = 3400;
/** The outside diameter of the pipes on the roofs, by their size. */
const OD: { [dn: number]: number } = { 80: 89, 100: 114, 150: 168, 200: 219 };
type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
const apart = (a: Box, b: Box) => [0, 1, 2].some((k) => a[k] > b[k + 3] || b[k] > a[k + 3]);

export function stands(b: Builder, st: Storey) {
  const taken: Box[] = [], runs: { a: number[]; b: number[]; under: number; w: number }[] = [], level = st.level.id;
  for (const el of [...b.doc.elements()]) {
    const t = b.doc.type(el.typeId), z = Number(el.offset);
    if (el.baseLevel === level && (el.cat === 'wall' || el.cat === 'column')) {
      const [p, q] = (el.cat === 'wall' ? [el.a, el.b] : [el.p, el.p]) as number[][];
      taken.push([Math.min(p[0], q[0]) - 220, Math.min(p[1], q[1]) - 220, 0, Math.max(p[0], q[0]) + 220, Math.max(p[1], q[1]) + 220, 6000]);
    } else if (el.levelId === level && el.cat === 'mechEquip' && t && Array.isArray(el.p)) {
      const quarter = Math.abs(Math.sin(Number(el.rot))) > 0.5, [w, d] = (quarter ? [t.d, t.w] : [t.w, t.d]).map(Number), [x, y] = el.p as number[];
      const [x0, y0, x1, y1] = [x - w / 2 - PAST, y - d / 2 - PAST, x + w / 2 + PAST, y + d / 2 + PAST];
      b.add({ cat: 'floor', typeId: z > 400 ? 'ft-plinth-high' : 'ft-plinth', levelId: level, offset: z,
        boundary: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
      taken.push([x0, y0, 0, x1, y1, z + Number(t.h)]);
    } else if (el.cat === 'pipe' || el.cat === 'duct') {
      // (a riser's last piece starts in the storey below)
      const up = Number(b.doc.el(el.levelId)?.elevation) - Number(st.level.elevation), [p, q] = [el.a, el.b] as number[][];
      const [z0, z1] = [Number(el.offA) + up, Number(el.offB) + up];
      if (Math.max(z0, z1) < TOP) continue;
      const w = el.cat === 'duct' ? Number(el.w) : OD[Number(el.d)] ?? 114;
      const h = el.cat === 'duct' ? Number(el.h) : w;
      taken.push([Math.min(p[0], q[0]) - w / 2, Math.min(p[1], q[1]) - w / 2, Math.min(z0, z1) - h / 2,
        Math.max(p[0], q[0]) + w / 2, Math.max(p[1], q[1]) + w / 2, Math.max(z0, z1) + h / 2]);
      if (z0 === z1) runs.push({ a: p, b: q, under: z0 - h / 2, w: el.cat === 'duct' ? w : 0 });
    }
  }
  for (const r of runs) {
    const long = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), n = Math.max(1, Math.ceil(long / SPAN));
    if (long < 900) continue;
    const along = [(r.b[0] - r.a[0]) / long, (r.b[1] - r.a[1]) / long];
    for (let i = 0; i < n; i++) {
      // (each where it is clear of everything else, as near as may be to the middle of its part of the run)
      const mid = ((i + 0.5) * long) / n, legs = r.w ? [-r.w / 2 + 60, r.w / 2 - 60] : [0];
      const at = (s: number) => legs.map((k): Box => {
        const x = r.a[0] + along[0] * s - along[1] * k, y = r.a[1] + along[1] * s + along[0] * k;
        return [x - 40, y - 40, TOP, x + 40, y + 40, r.under];
      });
      for (let off = 0; off < long / n / 2 - 200; off = off > 0 ? -off : 150 - off) {
        const feet = at(mid + off);
        if (!feet.every((f) => taken.every((t) => apart([f[0] - 20, f[1] - 20, f[2], f[3] + 20, f[4] + 20, f[5] - 1], t)))) continue;
        for (const f of feet) {
          b.add({ cat: 'column', typeId: 'sc-stand', p: [f[0] + 40, f[1] + 40], rot: 0, baseLevel: level, baseOffset: TOP, topLevel: null,
            height: r.under - TOP });
          taken.push(f);
        }
        break;
      }
    }
  }
}
