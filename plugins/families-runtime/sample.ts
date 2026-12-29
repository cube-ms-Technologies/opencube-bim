// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Custom objects in the sample projects: trees and hedges (vegetation), and their part of the sample office's grounds
// (sample.contribute in src/kernel/api.js).
import { addForm, createInPlace } from './inplace.js';
import type { Doc } from '../../src/plugin/model.js';
import type { PluginApi } from '../../src/plugin-api/declared.js';
import type { FamilySolid } from './build.js';

type SampleContext = Parameters<Parameters<PluginApi['sample']['contribute']>[0]>[0];
type XY = [x: number, y: number];

/** What stands on the ground: a custom object of these forms, at a point of a storey. */
function plant(doc: Doc, name: string, levelId: string, p: XY, offset: number, forms: FamilySolid[]) {
  const el = createInPlace(doc, { category: 'planting', name, levelId });
  for (const form of forms) addForm(doc, el.id, form);
  doc.setEl(el.id, { p, offset });
  return el.id;
}

/** The leaves' material, added to the project if it does not have it. */
function leaves(doc: Doc) {
  if (!doc.c.materials.has('m-leaves')) doc.add('materials', { id: 'm-leaves', name: 'Site - Leaves', color: '#6f9450', cut: 'earth', cls: 'Earth' });
}

/** A tree of a height: a trunk, and a round crown over it. */
export function plantTree(doc: Doc, levelId: string, p: XY, offset: number, height: number) {
  leaves(doc);
  const r = height * 0.27, low = height * 0.36, mid = (height + low) / 2, half = (height - low) / 2, n = 12;
  // (the crown is half an outline of it turned about the trunk; a working plane that stands: u outward, v up)
  const crown = Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (i / n - 0.5); return [Math.max(0, r * Math.cos(a)), mid + half * Math.sin(a)]; });
  return plant(doc, 'Tree', levelId, p, offset, [
    { kind: 'cylinder', name: 'Trunk', cx: 0, cy: 0, cz: 0, r: height * 0.02, h: mid, segments: 12, mat: 'm-wood' },
    { kind: 'revolve', name: 'Crown', loops: [crown], axis: [[0, 0], [0, height]], a0: 0, a1: 360, mat: 'm-leaves', wp: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0] } },
  ]);
}

/** A clipped hedge, w along x and d along y. */
export function plantHedge(doc: Doc, levelId: string, p: XY, offset: number, [w, d, h]: [w: number, d: number, h: number]) {
  leaves(doc);
  return plant(doc, 'Hedge', levelId, p, offset, [{ kind: 'box', name: 'Hedge', x: 0, y: 0, z: 0, w, d, h, mat: 'm-leaves' }]);
}

/** Leaves elements out of the plans, sections and elevations a project has: trees would stand in front of the building. */
export function leaveOut(doc: Doc, ids: string[]) {
  for (const v of [...doc.c.views.values()]) if (v.kind === 'plan' || v.kind === 'section') doc.patch('views', v.id, { hidden: [...(v.hidden ?? []), ...ids] });
}

export function sampleGarden({ doc, storeys }: SampleContext) {
  const model = doc as unknown as Doc, L1 = storeys[0].id, ground = -60;
  model.run('Garden', () => {
    leaveOut(model, [[-2700, -4300, 6200], [1500, -6200, 5200], [-2800, 1700, 5600], [20900, 12800, 6400]].map(([x, y, h]) => plantTree(model, L1, [x, y], ground, h)));
    for (const [x, w] of [[2100, 4600], [15900, 4600]]) plantHedge(model, L1, [x, -3000], ground, [w, 700, 700]);
  });
}
