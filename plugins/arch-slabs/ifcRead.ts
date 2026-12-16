// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC slabs read in as slabs (or flat roofs): the outline from the body, the layered type, the
// storey and offset; stair and ramp slabs are left to their own classes.
// `imp` is the importer (plugins/io-ifc-import).
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { round1, round2 } from '../../src/plugin/io.js';
import type { Frame } from '../../src/plugin/io.js';
import type { TypeRec } from '../../src/plugin/model.js';
import type { IfcEntity, ImportLayer, Importer } from '../io-ifc-import/ifcImport.js';

/** A flat slab read from IFC: its outline, holes and the heights of its underside and top. */
interface FlatSlab { boundary: number[][]; holes: number[][][]; z0: number; z1: number }

export function readSlab(imp: Importer, id: number) {
  const W = imp.W;
  const p = imp.L(id);
  if (!p) return false;
  const par = imp.L(imp.parentOf.get(id));
  if (par && (imp.is(par, W.IFCSTAIR) || imp.is(par, W.IFCRAMP))) return false;
  const pre = imp.S(p.PredefinedType) || imp.S(imp.L(imp.typeOf.get(id))?.PredefinedType);
  const F = imp.placement(p.ObjectPlacement);
  const items = imp.bodyItems(p, F);
  const exts = items.map((x) => imp.extrusion(x.item, x.frame));
  let boundary: number[][], holes: number[][][], z0: number, z1: number;
  if (items.length === 1 && exts[0] && Math.abs(exts[0].dirW[2]) > 0.999) {
    const ext = exts[0];
    const outer = ext.prof.outer.map((q) => ext.toW(q));
    const zA = outer[0][2], zB = zA + ext.dirW[2] * ext.depth;
    z0 = Math.min(zA, zB); z1 = Math.max(zA, zB);
    boundary = outer.map((q) => round2([q[0], q[1]]));
    holes = ext.prof.holes.map((h) => h.map((q) => { const w = ext.toW(q); return round2([w[0], w[1]]); }));
  } else {
    const flat = flatSlab(imp, items);
    if (!flat) return false;
    ({ boundary, holes, z0, z1 } = flat);
  }
  const thk = z1 - z0;
  const ft = imp.famType(id, 'Slab');
  const { layers } = imp.layersOf(id, thk) as { layers: ImportLayer[] }; // (given a thickness, the importer always gives layers)
  const lsig = layers.map((l) => `${l.mat}:${l.thk}${l.core ? ':core' : ''}`).join('|');
  const levelId = imp.levelFor(id, z1);
  if (pre === 'BASESLAB') {
    const mat = layers[0]?.mat || imp.materialId('Concrete');
    const typeId = imp.getType('footing', `slab|${round1(thk)}|${mat}`,
      (t) => t.form === 'slab' && Math.abs((t.thk || 0) - thk) < 0.6,
      () => ({ family: 'Raft', form: 'slab', name: `${ft.name || 'Imported Slab'} ${Math.round(thk)}mm`, thk: round1(thk), mat }));
    imp.doc.addEl({ cat: 'footing', typeId, levelId, offset: round1(z1 - imp.elev(levelId)), boundary, ifcGuid: imp.S(p.GlobalId), mark: imp.S(p.Tag) || undefined });
    imp.bump('footing');
    return true;
  }
  // the type a slab or a roof takes: of the name it would be made with (and "Name (2)", as one made beside
  // another of that name is called), and of the same layers, the material, thickness and core of each
  const sameType = (name: string) => (t: TypeRec) => t.name.replace(/ \(\d+\)$/, '') === name && (t.layers || []).length === layers.length
    && (t.layers || []).every((l, i: number) => l.mat === layers[i].mat && Math.abs(l.thk - layers[i].thk) < 0.6 && !!l.core === !!layers[i].core);
  if (pre === 'ROOF' || (par && imp.is(par, W.IFCROOF))) {
    const name = ft.name || 'Imported Roof';
    const typeId = imp.getType('roof', `${ft.family}|${ft.name}|${lsig}`, sameType(name), () => ({ family: 'Roof', name, layers }));
    const roofEl = par && imp.is(par, W.IFCROOF) ? par : p;
    imp.doc.addEl({ cat: 'roof', typeId, levelId, baseOffset: round1(z0 - imp.elev(levelId)), boundary, holes, slopes: boundary.map(() => null), ifcGuid: imp.S(roofEl.GlobalId), mark: imp.S(p.Tag) || undefined });
    imp.bump('roof');
    return true;
  }
  const name = ft.name || `Imported ${Math.round(thk)}mm`;
  const typeId = imp.getType('floor', `${ft.family}|${ft.name}|${lsig}`, sameType(name),
    () => ({ family: 'Slab', name, layers, structural: imp.pset(id, 'Pset_SlabCommon', 'LoadBearing') === true || undefined }));
  imp.doc.addEl({ cat: 'floor', typeId, levelId, offset: round1(z1 - imp.elev(levelId)), boundary, holes, structural: imp.pset(id, 'Pset_SlabCommon', 'LoadBearing') === true, ifcGuid: imp.S(p.GlobalId), mark: imp.S(p.Tag) || undefined });
  imp.bump('floor');
  return true;
}

// ---------------------------------------------------------------- slabs, roofs, base slabs
// A faceted body that is a flat plate (every vertex on its top or bottom plane): outline and z range.
function flatSlab(imp: Importer, items: { item: IfcEntity; frame: Frame }[]): FlatSlab | null {
  const faces = imp.facePolys(items);
  if (!faces.length) return null;
  let z0 = Infinity, z1 = -Infinity;
  for (const f of faces) for (const q of f.outer) { z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
  if (!(z1 - z0 > 5)) return null;
  const onPlane = (q: number[]) => Math.abs(q[2] - z0) < 1 || Math.abs(q[2] - z1) < 1;
  if (!faces.every((f) => f.outer.every(onPlane))) return null;
  const plan = (r: number[][]) => r.map((q) => [q[0], q[1]]);
  const tops = faces.filter((f) => f.outer.every((q) => Math.abs(q[2] - z1) < 1)).map((f) => ({ outer: plan(f.outer), holes: (f.holes || []).map(plan) }));
  const shapes = C.union(tops.filter((s) => Math.abs(G.polyArea(s.outer)) > 1));
  if (shapes.length !== 1) return null;
  const clean = (r: number[][]) => G.cleanPoly(r.map(round2), 0.5);
  return { boundary: clean(shapes[0].outer), holes: shapes[0].holes.map(clean).filter((h) => h.length >= 3), z0, z1 };
}
