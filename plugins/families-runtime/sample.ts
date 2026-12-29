// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Custom objects in the sample projects: trees, hedges and rows of solar panels, and those of the sample office
// (sample.contribute in src/kernel/api.js).
import { addForm, createInPlace } from './inplace.js';
import type { Doc } from '../../src/plugin/model.js';
import type { PluginApi } from '../../src/plugin-api/declared.js';
import type { FamilySolid } from './build.js';

type SampleContext = Parameters<Parameters<PluginApi['sample']['contribute']>[0]>[0];
type XY = [x: number, y: number];

/** A custom object of these forms, at a point of a storey. */
function stand(doc: Doc, category: string, name: string, levelId: string, p: XY, offset: number, forms: FamilySolid[]) {
  const el = createInPlace(doc, { category, name, levelId });
  for (const form of forms) addForm(doc, el.id, form);
  doc.setEl(el.id, { p, offset });
  return el.id;
}

/** A material of theirs, added to the project if it does not have it. */
function material(doc: Doc, id: string, name: string, color: string, cut: string, cls: string) {
  if (!doc.c.materials.has(id)) doc.add('materials', { id, name, color, cut, cls });
  return id;
}
const leaves = (doc: Doc) => material(doc, 'm-leaves', 'Site - Leaves', '#6f9450', 'earth', 'Earth');

/** A tree of a height: a trunk, and a round crown over it. */
export function plantTree(doc: Doc, levelId: string, p: XY, offset: number, height: number) {
  const mat = leaves(doc), r = height * 0.27, low = height * 0.36, mid = (height + low) / 2, half = (height - low) / 2, n = 12;
  // (the crown is half an outline of it turned about the trunk; a working plane that stands: u outward, v up)
  const crown = Array.from({ length: n + 1 }, (_, i) => Math.PI * (i / n - 0.5)).map((a) => [Math.max(0, r * Math.cos(a)), mid + half * Math.sin(a)]);
  return stand(doc, 'planting', 'Tree', levelId, p, offset, [
    { kind: 'cylinder', name: 'Trunk', cx: 0, cy: 0, cz: 0, r: height * 0.02, h: mid, segments: 12, mat: 'm-wood' },
    { kind: 'revolve', name: 'Crown', loops: [crown], axis: [[0, 0], [0, height]], a0: 0, a1: 360, mat,
      wp: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0] } },
  ]);
}

/** A clipped hedge, w along x and d along y. */
export function plantHedge(doc: Doc, levelId: string, p: XY, offset: number, [w, d, h]: [w: number, d: number, h: number]) {
  return stand(doc, 'planting', 'Hedge', levelId, p, offset, [{ kind: 'box', name: 'Hedge', x: 0, y: 0, z: 0, w, d, h, mat: leaves(doc) }]);
}

/** A row of solar panels w long, its middle at p: tilted to face south, on legs. */
function solarRow(doc: Doc, levelId: string, p: XY, offset: number, w: number) {
  const mat = material(doc, 'm-solar', 'Solar Panel', '#2c3e57', 'solid', 'Glass'), low = 200, high = low + 390;
  // (the row is an outline of its end drawn out along it; a working plane that stands: u north, v up)
  const end = [[-725, low], [725, high], [712, high + 48], [-738, low + 48]], legs: FamilySolid[] = [];
  for (const x of [-w / 2 + 300, w / 2 - 300]) for (const [y, h] of [[-650, low + 15], [650, high - 25]]) {
    legs.push({ kind: 'box', name: 'Leg', x, y, z: 0, w: 50, d: 50, h, mat: 'm-steel' });
  }
  return stand(doc, 'specialtyEquip', 'Solar Panels', levelId, p, offset, [
    { kind: 'extrusion', name: 'Panels', loops: [end], from: -w / 2, to: w / 2, mat, wp: { o: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1], n: [1, 0, 0] } }, ...legs,
  ]);
}

/** Leaves elements out of the plans, sections and elevations a project has: trees would stand in front of the building. */
export function leaveOut(doc: Doc, ids: string[]) {
  for (const v of [...doc.c.views.values()]) if (v.kind === 'plan' || v.kind === 'section') doc.patch('views', v.id, { hidden: [...(v.hidden ?? []), ...ids] });
}

export function sampleGarden({ doc, storeys }: SampleContext) {
  const model = doc as unknown as Doc, L1 = storeys[0].id, ground = -60, roof = model.levels()[2].id;
  model.run('Garden and Solar Panels', () => {
    const trees = [[-2700, -4300, 6200], [1500, -6200, 5200], [-2800, 1700, 5600], [20900, 12800, 6400]];
    leaveOut(model, trees.map(([x, y, h]) => plantTree(model, L1, [x, y], ground, h)));
    for (const [x, w] of [[2100, 4600], [15900, 4600]]) plantHedge(model, L1, [x, -3000], ground, [w, 700, 700]);
    for (let y = 1950; y < 12000; y += 2400) solarRow(model, roof, [14850, y], 50, 4900);
  });
}
