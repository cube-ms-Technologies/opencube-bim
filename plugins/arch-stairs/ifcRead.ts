// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC stairs read in as stairs: each flight is a run from the start of its walking line (its Axis, as ./ifc.js
// writes it), in its direction and as long as its risers make it; the risers its flights have make the height
// from the foot of the first, and the type is found or made from
// the stair's name and what it says of its type (Pset_StairCommon, openCUBE_Stair, its material). Its
// flights and landings are read with it. A stair whose flights have no walking line stays imported
// geometry. `imp` is the importer (plugins/io-ifc-import).
import * as G from '../../src/core/geom.js';
import { psetName, fx, round1, round2 } from '../../src/plugin/io.js';
import type { Vec3 } from '../../src/plugin/geometry.js';
import type { TypeRec } from '../../src/plugin/model.js';
import type { Importer } from '../io-ifc-import/ifcImport.js';
import { entryIn } from '../../src/plugin/model.js';

/** A flight read: the ends of its walking line, its risers, their height and its tread. */
interface Flight { a: Vec3; b: Vec3; n: number; R: number; T: number }

// A type's values as a stair's geometry takes them, its defaults where it has none (./geom.js, stairGeo).
const valuesOf = (t: TypeRec) => ({
  maxRiser: t.maxRiser || 175, tread: t.tread || 250, width: t.width || 1200, waist: t.waist ?? 150, landingThk: t.landingThk || 150,
  nosing: t.nosing || 0, mat: t.mat || 'm-concrete', treadMat: t.treadMat || null,
});

export function readStairs(imp: Importer, done: Set<number>) {
  const W = imp.W, only = imp.opts.only;
  const partsOf = new Map<number, number[]>();
  for (const [part, whole] of imp.parentOf) if (part != null && whole != null) entryIn(partsOf, whole, () => []).push(part);
  for (const id of imp.ids(W.IFCSTAIR)) {
    if (done.has(id) || (only && !only.has(id))) continue;
    const p = imp.L(id);
    if (!p) continue;
    const parts = partsOf.get(id) || [];
    const flights: Flight[] = [];
    let readable = true;
    for (const f of parts) {
      const e = imp.L(f);
      if (!e || !imp.is(e, W.IFCSTAIRFLIGHT)) continue;
      const F = imp.placement(e.ObjectPlacement);
      const line = imp.reps(e, 'Axis').flatMap((r) => imp.list(r.Items)).map((x) => imp.curvePoints(imp.LR(x))).find((pts) => pts && pts.length >= 2);
      const n = imp.N(e.NumberOfRisers) ?? 0, R = (imp.N(e.RiserHeight) ?? 0) * imp.mm, T = (imp.N(e.TreadLength) ?? 0) * imp.mm;
      if (!line || !(n >= 1) || !(R > 0) || !(T > 0)) { readable = false; break; }
      const a = fx.apply(F, line[0]), end = fx.apply(F, line[line.length - 1]);
      // the line gives the run's direction, its risers its length: from its first riser to its last, a tread apart
      // (a line may run on to the landing, as other programs write it). A flight of one riser climbs no tread (its
      // line goes over the step it climbs, as ./ifc.js writes it): its run is drawn a quarter of a tread long,
      // which is a run of one riser
      const d = G.norm(G.sub(end, a)), k = Math.round(n), L = k > 1 ? (k - 1) * T : T / 4;
      const b: Vec3 = [a[0] + d[0] * L, a[1] + d[1] * L, a[2] + (k - 1) * R];
      flights.push({ a, b, n: k, R, T });
    }
    if (!readable || !flights.length) continue;
    flights.sort((x, y) => x.a[2] - y.a[2]);
    const { R, T } = flights[0];
    const z0 = flights[0].a[2], H = flights.reduce((s, f) => s + f.n, 0) * R;
    // what the stair says of its type
    const own = (prop: string) => { const v = imp.pset(id, psetName('Stair'), prop); return typeof v === 'number' && v > 0 ? round1(v * imp.mm) : null; };
    const common = (prop: string) => { const v = imp.pset(id, 'Pset_StairCommon', prop); return typeof v === 'number' && v > 0 ? round1(v * imp.mm) : 0; };
    const rel = imp.L(imp.materialOf.get(id));
    const treadName = imp.pset(id, psetName('Stair'), 'TreadMaterial');
    const runWidth = own('RunWidth');
    const values = {
      maxRiser: own('MaximumRiserHeight') ?? Math.ceil(R), tread: round1(T), width: own('MinimumRunWidth') ?? runWidth ?? 1200, waist: common('WaistThickness'),
      landingThk: own('LandingThickness') ?? 150, nosing: common('NosingLength'),
      mat: rel && imp.is(rel, W.IFCMATERIAL) ? imp.materialId(imp.S(rel.Name)) : 'm-concrete', treadMat: typeof treadName === 'string' && treadName ? imp.materialId(treadName) : null,
    };
    const ft = imp.famType(id, 'Stair');
    const family = ft.family || 'Stair', name = ft.name || `Imported Stair - ${Math.round(R)} riser`;
    // a type of the project of this name (or "Name (2)", as one made beside another of its name is called) and these values
    const same = (t: TypeRec) => {
      const v = valuesOf(t);
      return t.name.replace(/ \(\d+\)$/, '') === name && v.mat === values.mat && v.treadMat === values.treadMat
        && (['maxRiser', 'tread', 'width', 'waist', 'landingThk', 'nosing'] as const).every((k) => Math.abs(v[k] - values[k]) < 0.6);
    };
    const typeId = imp.getType('stair', `${family}|${name}|${JSON.stringify(values)}`, same, () => ({ family, name, ...values, treadMat: values.treadMat || undefined }));
    const levelId = imp.levelFor(id, z0);
    const top = imp.levelAt(z0 + H);
    imp.doc.addEl({
      cat: 'stair', typeId, baseLevel: levelId, baseOffset: round1(z0 - imp.elev(levelId)),
      ...(top && top.elevation > z0 + 1 ? { topLevel: top.id, topOffset: 0 } : { topLevel: null, topOffset: 0, height: round1(H) }),
      ...(runWidth ? { width: runWidth } : {}),
      runs: flights.map((f) => ({ a: round2([f.a[0], f.a[1]]), b: round2([f.b[0], f.b[1]]) })),
      ifcGuid: imp.S(p.GlobalId), mark: imp.S(p.Tag) || undefined,
    });
    imp.bump('stair');
    // (its flights and landings are the stair: none of them is imported geometry beside it)
    done.add(id);
    for (const part of parts) done.add(part);
  }
}
