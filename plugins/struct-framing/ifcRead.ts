// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC columns and beams read in as columns and beams: the section from the extruded profile, the
// type, the storey, base and top.
// A reader is handed the importer (plugins/io-ifc-import: imp) and uses what it offers: reading the
// file (L, S, N, placement, bodyItems, extrusion), what it keeps (levels, types, materials, what was
// read) and the helpers classes share (facePolys, alongWall, meshOf, makeGeneric, getType).
import * as G from '../../src/core/geom.js';
import { v3, fx, round1, round6, round2, highOf } from '../../src/io/ifcMath.js';
import type { Vec2 } from '../../src/core/geom.js';
import type { TypeRec } from '../../src/plugin/model.js';
import type { Extrusion, Importer, Profile } from '../io-ifc-import/ifcImport.js';

export function readColumn(imp: Importer, id: number) {
  const p = imp.L(id); // (the reader is given the products of its classes)
  if (!p) return false;
  const F = imp.placement(p.ObjectPlacement);
  const exts = imp.bodyItems(p, F).map((x) => imp.extrusion(x.item, x.frame)).filter(Boolean) as Extrusion[];
  if (exts.length !== 1) return false;
  const ext = exts[0];
  if (Math.abs(ext.dirW[2]) < 0.999 || ext.prof.kind === 'poly') return false;
  const o = ext.toW([0, 0]);
  const ox = fx.apply(ext.F, ext.prof.pos.o), xax = fx.dir(ext.F, ext.prof.pos.x);
  const zA = o[2], zB = zA + ext.dirW[2] * ext.depth;
  const z0 = Math.min(zA, zB), z1 = Math.max(zA, zB);
  const ft = imp.famType(id, null);
  const { layers, single } = imp.layersOf(id, null);
  const mat = imp.materialId(single || (layers?.[0] && imp.doc.mat(layers[0].mat)?.name) || 'Concrete');
  const typeId = sectionType(imp, 'column', ext.prof, ft.family, ft.name, mat);
  if (!typeId) return false;
  const levelId = imp.levelFor(id, z0);
  const top = imp.levelAt(z1);
  imp.doc.addEl({
    cat: 'column', typeId, p: round2([ox[0], ox[1]]), rot: round6(Math.atan2(xax[1], xax[0])), baseLevel: levelId, baseOffset: round1(z0 - imp.elev(levelId)),
    topLevel: top && top.elevation > z0 + 1 ? top.id : null, topOffset: 0, height: round1(z1 - z0), roomBounding: false, mark: imp.S(p.Tag) || undefined, ifcGuid: imp.S(p.GlobalId),
  });
  imp.bump('column');
  return true;
}

// ---------------------------------------------------------------- beams
export function readBeam(imp: Importer, id: number) {
  const p = imp.L(id); // (the reader is given the products of its classes)
  if (!p) return false;
  const F = imp.placement(p.ObjectPlacement);
  const exts = imp.bodyItems(p, F).map((x) => imp.extrusion(x.item, x.frame)).filter(Boolean) as Extrusion[];
  if (exts.length !== 1) return false;
  const ext = exts[0];
  if (Math.abs(ext.dirW[2]) > 0.95 || ext.prof.kind === 'poly' || ext.prof.kind === 'round') return false;
  const corners = ext.prof.outer.map((q) => ext.toW(q));
  const topZ = highOf(corners.map((c) => c[2]));
  const cx = corners.reduce((s, c) => s + c[0], 0) / corners.length, cy = corners.reduce((s, c) => s + c[1], 0) / corners.length;
  const L = ext.depth;
  const vec = v3.mul(ext.dirW, L);
  const a: Vec2 = [cx, cy], b: Vec2 = [cx + vec[0], cy + vec[1]];
  if (G.dist(a, b) < 1) return false;
  // Which profile axis is vertical in the world decides width vs depth.
  const px = fx.dir(ext.F, ext.prof.pos.x);
  const swap = Math.abs(px[2]) > 0.7;
  const ft = imp.famType(id, null);
  const { layers, single } = imp.layersOf(id, null);
  const mat = imp.materialId(single || (layers?.[0] && imp.doc.mat(layers[0].mat)?.name) || 'Concrete');
  const typeId = sectionType(imp, 'beam', ext.prof, ft.family, ft.name, mat, swap);
  if (!typeId) return false;
  const levelId = imp.levelFor(id, topZ);
  const e = imp.elev(levelId);
  imp.doc.addEl({ cat: 'beam', typeId, a: round2(a), b: round2(b), levelId, offA: round1(topZ - e), offB: round1(topZ + vec[2] - e), usage: 'girder', noTrim: true, mark: imp.S(p.Tag) || undefined, ifcGuid: imp.S(p.GlobalId) });
  imp.bump('beam');
  return true;
}

// ---------------------------------------------------------------- columns
/** A rectangle's profile (of an outline alone, the sizes below are read and not used: it gives no section). */
type Sized = Extract<Profile, { kind: 'rect' | 'hss' }>;
function sectionType(imp: Importer, cat: string, prof: Profile, family: string | null, name: string, mat: string, swap = false) {
  const k = prof.kind;
  const dims: { [size: string]: number } = k === 'round' ? { d: round1(prof.d) } : k === 'I' ? { d: round1(prof.d), bf: round1(prof.bf), tw: round1(prof.tw), tf: round1(prof.tf) }
    : k === 'hss' ? { b: round1(swap ? prof.y : prof.x), h: round1(swap ? prof.x : prof.y), t: round1(prof.t) } : { b: round1(swap ? (prof as Sized).y : (prof as Sized).x), h: round1(swap ? (prof as Sized).x : (prof as Sized).y) };
  const shape = k === 'poly' ? null : k;
  if (!shape) return null;
  const same = (t: TypeRec) => t.shape === shape && Object.entries(dims).every(([kk, v]) => Math.abs(((t[kk] as number | undefined) || 0) - v) < 0.6);
  const label = shape === 'round' ? `${dims.d}mm` : shape === 'I' ? `${dims.d} x ${dims.bf}` : `${dims.b} x ${dims.h}mm`;
  return imp.getType(cat, `${shape}|${JSON.stringify(dims)}|${mat}`,
    (t) => same(t) && (!name || t.name === name || true),
    () => ({ family: family || (shape === 'I' ? 'Steel I-Section (Imported)' : `Imported ${cat === 'beam' ? 'Beam' : 'Column'}`), shape, name: name || label, ...dims, mat }));
}
