// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Doors, windows and openings read in once their walls are: where along the wall, sill and size
// from the opening, the type from the door or window that fills it, else a plain opening.
// `imp` is the importer (plugins/io-ifc-import).
import * as G from '../../src/core/geom.js';
import { arcParam } from '../../src/geometry/regen.js';
import { v3, round1, lowOf, highOf } from '../../src/io/ifcMath.js';
                                                                                   

export function readInserts(imp          , done             ) {
  const W = imp.W;
  for (const [hostId, openings] of imp.voids) {
    if (hostId == null) continue;
    const info = imp.wallInfo.get(hostId);
    if (!info) continue;
    const host = info.el;
    const baseElev = imp.elev(host.baseLevel ?? '');
    for (const oid of openings) {
      const op = imp.L(oid);
      if (!op) continue;
      const box = openingBox(imp, op, info);
      const filler = imp.fills.get(oid);
      const f = filler != null ? imp.L(filler) : null;
      if (!box) { if (f && filler != null) imp.makeGeneric(filler, 'opening without geometry'); continue; }
      const t = round1((box.u0 + box.u1) / 2);
      const w = round1(box.u1 - box.u0), h = round1(box.z1 - box.z0);
      const sill = round1(box.z0 - baseElev);
      if (f && filler != null && (imp.is(f, W.IFCDOOR) || imp.is(f, W.IFCDOORSTANDARDCASE) || imp.is(f, W.IFCWINDOW) || imp.is(f, W.IFCWINDOWSTANDARDCASE))) {
        const isDoor = imp.is(f, W.IFCDOOR) || imp.is(f, W.IFCDOORSTANDARDCASE);
        const ow = (imp.N(f.OverallWidth) ?? 0) * imp.mm || w;
        const oh = (imp.N(f.OverallHeight) ?? 0) * imp.mm || h;
        const ft = imp.famType(filler, isDoor ? 'Imported Door' : 'Imported Window');
        const tobj = imp.L(imp.typeOf.get(filler));
        const opType = imp.S(f.OperationType) || imp.S(tobj?.OperationType) || imp.S(f.PartitioningType) || imp.S(tobj?.PartitioningType);
        const W2 = round1(ow), H2 = round1(oh);
        let typeId        ;
        if (isDoor) {
          const kind = /SLID/.test(opType) ? 'sliding' : /DOUBLE/.test(opType) ? 'double' : /opening/i.test(`${ft.family} ${ft.name}`) ? 'opening' : 'single';
          typeId = imp.getType('door', `${ft.family}|${ft.name}|${W2}|${H2}`,
            (x) => Math.abs((x.w || 0) - W2) < 0.6 && Math.abs((x.h || 0) - H2) < 0.6 && (x.family === ft.family && x.name === ft.name || (!ft.name && x.kind === kind)),
            () => ({ family: ft.family || 'Imported Door', name: `${W2} x ${H2}mm`, kind, w: W2, h: H2, frameW: 50, frameD: 100, leafThk: 40, leafMat: 'm-wood', frameMat: 'm-wood', typeMark: imp.S(tobj?.Tag) || undefined }));
        } else {
          const kind = /SLID/.test(opType) ? 'sliding' : /DOUBLE|TRIPLE/.test(opType) ? 'casement' : /case/i.test(ft.family) ? 'casement' : 'fixed';
          typeId = imp.getType('window', `${ft.family}|${ft.name}|${W2}|${H2}`,
            (x) => Math.abs((x.w || 0) - W2) < 0.6 && Math.abs((x.h || 0) - H2) < 0.6 && (x.family === ft.family && x.name === ft.name || (!ft.name && x.kind === kind)),
            () => ({ family: ft.family || 'Imported Window', name: `${W2} x ${H2}mm`, kind, w: W2, h: H2, sill: Math.max(0, sill), frameW: 50, frameD: 70, frameMat: 'm-alum', glassMat: 'm-glass' }));
        }
        imp.doc.addEl({ cat: isDoor ? 'door' : 'window', typeId, hostId: host.id, t, sill: isDoor ? Math.max(0, sill) : sill, flipFacing: false, flipHand: false, mark: imp.S(f.Tag) || undefined, ifcGuid: imp.S(f.GlobalId) });
        imp.bump(isDoor ? 'door' : 'window');
        done.add(filler);
      } else {
        // Unfilled opening (or one filled by a glazed facade / something else): a native wall opening.
        imp.doc.addEl({ cat: 'opening', hostId: host.id, t, w, h, sill, ifcGuid: imp.S(op.GlobalId) });
        imp.bump('opening');
      }
    }
  }
}

// Opening extent along the host wall's centre line (u) and in height (world z).
function openingBox(imp          , op           , info          ) {
  const F = imp.placement(op.ObjectPlacement);
  const pts             = [];
  for (const { item, frame } of imp.bodyItems(op, F)) {
    const ex = imp.extrusion(item, frame);
    if (!ex) continue;
    for (const q of ex.prof.outer) {
      const p0 = ex.toW(q);
      pts.push(p0, v3.add(p0, v3.mul(ex.dirW, ex.depth)));
    }
  }
  if (!pts.length) {
    const mesh = op.expressID == null ? null : imp.meshOf(op.expressID);
    if (mesh) for (let i = 0; i < mesh.pos.length; i += 3) pts.push([mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]]);
  }
  if (!pts.length) return null;
  let u0        , u1        , z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  if (info.arc) {
    // Centre angle of the cut, width measured on the tangent there (a box cut through a curved wall).
    const A = info.arc;
    const ts = pts.map((p) => arcParam(A, p));
    const tm = (lowOf(ts) + highOf(ts)) / 2;
    const dir = A.sweep >= 0 ? 1 : -1;
    const ang = A.a0 + dir * tm;
    const tan = [-Math.sin(ang) * dir, Math.cos(ang) * dir];
    const tc = pts.map((p) => G.dot(G.sub([p[0], p[1]], A.c), tan));
    const w = highOf(tc) - lowOf(tc);
    u0 = tm * info.rc - w / 2; u1 = tm * info.rc + w / 2;
  } else {
    const us = pts.map((p) => imp.alongWall(info, p));
    u0 = lowOf(us); u1 = highOf(us);
  }
  // Clip to the host wall (openings are usually extended past it).
  z0 = Math.max(z0, info.z0); z1 = Math.min(z1, info.z1);
  u0 = Math.max(u0, 0); u1 = Math.min(u1, info.Lc);
  if (u1 - u0 < 1 || z1 - z0 < 1) return null;
  return { u0, u1, z0, z1 };
}
