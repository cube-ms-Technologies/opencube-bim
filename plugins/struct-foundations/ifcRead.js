// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC footings read in as footings: a pad from its box, a strip along its length.
// A reader is handed the importer (plugins/io-ifc-import: imp) and uses what it offers: reading the
// file (L, S, N, placement, bodyItems, extrusion), what it keeps (levels, types, materials, what was
// read) and the helpers classes share (facePolys, alongWall, meshOf, makeGeneric, getType).
import { fx, round1, round6, round2 } from '../../src/plugin/io.js';
                                                                         

// ---------------------------------------------------------------- footings
export function readFooting(imp          , id        ) {
  const p = imp.L(id); // (the reader is given the products of its classes)
  if (!p) return false;
  const F = imp.placement(p.ObjectPlacement);
  const exts = imp.bodyItems(p, F).map((x) => imp.extrusion(x.item, x.frame)).filter(Boolean)               ;
  if (exts.length !== 1) return false;
  const ext = exts[0];
  if (Math.abs(ext.dirW[2]) < 0.999) return false;
  const o = ext.toW([0, 0]);
  const zA = o[2], zB = zA + ext.dirW[2] * ext.depth;
  const z0 = Math.min(zA, zB), z1 = Math.max(zA, zB);
  const thk = z1 - z0;
  const { single, layers } = imp.layersOf(id, null);
  const mat = imp.materialId(single || (layers?.[0] && imp.doc.mat(layers[0].mat)?.name) || 'Concrete');
  const levelId = imp.levelFor(id, z1);
  const off = round1(z1 - imp.elev(levelId));
  if (ext.prof.kind === 'rect') {
    const c = fx.apply(ext.F, ext.prof.pos.o), xax = fx.dir(ext.F, ext.prof.pos.x);
    const w = round1(ext.prof.x), l = round1(ext.prof.y);
    const typeId = imp.getType('footing', `iso|${w}|${l}|${round1(thk)}`, (t) => (t.form || 'isolated') === 'isolated' && Math.abs(Number(t.w) - w) < 0.6 && Math.abs(Number(t.l) - l) < 0.6 && Math.abs(Number(t.thk) - thk) < 0.6,
      () => ({ family: 'Pad Footing - Rectangular', form: 'isolated', name: `${w} x ${l} x ${Math.round(thk)}mm`, w, l, thk: round1(thk), mat }));
    imp.doc.addEl({ cat: 'footing', typeId, p: round2([c[0], c[1]]), rot: round6(Math.atan2(xax[1], xax[0])), levelId, offset: off, mark: imp.S(p.Tag) || '', ifcGuid: imp.S(p.GlobalId) });
  } else {
    const boundary = ext.prof.outer.map((q) => { const w = ext.toW(q); return round2([w[0], w[1]]); });
    const typeId = imp.getType('footing', `slab|${round1(thk)}|${mat}`, (t) => t.form === 'slab' && Math.abs((t.thk || 0) - thk) < 0.6,
      () => ({ family: 'Raft', form: 'slab', name: `Imported ${Math.round(thk)}mm`, thk: round1(thk), mat }));
    imp.doc.addEl({ cat: 'footing', typeId, levelId, offset: off, boundary, ifcGuid: imp.S(p.GlobalId) });
  }
  imp.bump('footing');
  return true;
}
