// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Sample project: a two-storey reinforced concrete office (18 m x 12 m) on a 6 m grid. Its outside is in outside.ts.
import { newProject, planView, sectionView, hasEnds } from '../../src/plugin/model.js';
import { Regen } from '../../src/plugin/geometry.js';
import { sampleParts, viewKinds } from '../../src/kernel/api.js';
import { CORNICE, FOOT, MATERIALS, TYPES } from './finishes.js';
import type { PluginApi } from '../../src/plugin-api/declared.js';
import type { Doc, DraftOf, Identity, ViewRec } from '../../src/plugin/model.js';
import type { PointLike } from '../../src/core/geom.js';

/** What a part of the sample project is given (sample.contribute): the document, its storeys, add(el) and what earlier parts left. */
type SampleContext = Parameters<Parameters<PluginApi['sample']['contribute']>[0]>[0];

// The sample project is put together from what plugins contribute to it, in order:
// sample.contribute(fn({ doc, storeys, add, made }), { order }) in src/kernel/api.js. `made` is for
// parts to leave each other what they made.
export function buildSampleProject(identity?: Identity) {
  const doc = newProject(identity, { name: 'Sample Office' });
  const builder = { doc, storeys: doc.levels(), add: (el: DraftOf<'elements'>) => doc.addEl(el).id, made: {} };
  for (const part of sampleParts.all().sort((p, q) => p.order - q.order)) part.run(builder as SampleContext); // (the model's document, as the plugin API declares it)
  doc.undoStack = [];
  doc.redoStack = [];
  doc.markSaved();
  return doc;
}

/** Beams and partitions stop this far under the floor above: two faces in one plane would show through each other. */
const UNDER = 20;

// The building: its grids, structure, walls and openings, slabs, roof, ceiling, stair and furniture.
export function sampleBuilding({ doc, storeys }: SampleContext) {
  const [L1, L2] = storeys;
  const add = (el: DraftOf<'elements'>): string => doc.addEl(el).id;
  doc.run('Sample project', () => {
    doc.patch('meta', 'info', {
      number: 'S-001', client: 'Sample Client', address: 'Sample Site', status: 'Design Development', organization: 'Sample Architects',
      orgAddress: 'Architecture and engineering', architect: 'Sample Architects', structuralEngineer: 'Sample Structural Engineers', mepEngineer: 'Sample Building Services',
    });
    for (const m of MATERIALS) doc.add('materials', { ...m });
    for (const t of TYPES) doc.add('types', structuredClone(t));
    doc.setEl(L2.id, { elevation: 3600 });
    const R = doc.addEl({ id: doc.newId('L'), cat: 'level', name: 'Roof', elevation: 7200, story: true });
    for (const sub of ['floor', 'ceiling', 'structural']) doc.add('views', planView(doc, R.id, sub));
    const levels = [L1, L2, R];

    // Grids
    const xs = [0, 6000, 12000, 18000], ys = [0, 6000, 12000];
    xs.forEach((x, i) => { add({ cat: 'grid', name: String(i + 1), a: [x, 15000], b: [x, -3000], bubbleA: true, bubbleB: false }); });
    ys.forEach((y, i) => { add({ cat: 'grid', name: 'ABC'[i], a: [-3000, y], b: [21000, y], bubbleA: true, bubbleB: false }); });

    // Columns (two tiers), footings and beams
    for (const x of xs) for (const y of ys) {
      add({ cat: 'column', typeId: 'sc-300x450', p: [x, y], rot: 0, baseLevel: L1.id, baseOffset: -1500, topLevel: L2.id, topOffset: 0 });
      add({ cat: 'column', typeId: 'sc-300x450', p: [x, y], rot: 0, baseLevel: L2.id, baseOffset: 0, topLevel: R.id, topOffset: 0 });
      add({ cat: 'footing', typeId: 'fd-1800', p: [x, y], rot: 0, levelId: L1.id, offset: -1500, mark: '' });
    }
    for (const lv of [L2, R]) {
      for (const y of ys) for (let i = 0; i + 1 < xs.length; i++) add({ cat: 'beam', typeId: 'bm-230x450', a: [xs[i], y], b: [xs[i + 1], y], levelId: lv.id, offA: -UNDER, offB: -UNDER, usage: 'girder' });
      for (const x of xs) for (let j = 0; j + 1 < ys.length; j++) add({ cat: 'beam', typeId: 'bm-230x450', a: [x, ys[j]], b: [x, ys[j + 1]], levelId: lv.id, offA: -UNDER, offB: -UNDER, usage: 'girder' });
    }

    // Exterior walls (clockwise, exterior outside): dark brick below, a white box above it, open to the south in timber; and its parapet
    const ring = [[0, 12000], [18000, 12000], [18000, 0], [0, 0]];
    const ext: { [levelId: string]: string[] } = {};
    for (const [base, top] of [[L1, L2], [L2, R]]) {
      ext[base.id] = [];
      for (let i = 0; i < 4; i++) {
        const typeId = base === L1 ? 'wt-brickslip' : i === 2 ? 'wt-timber' : 'wt-white';
        ext[base.id].push(add({ cat: 'wall', typeId, a: ring[i], b: ring[(i + 1) % 4], baseLevel: base.id,
          baseOffset: base === L1 ? FOOT : 0, topLevel: top.id, topOffset: 0,
          loc: 'coreCenter', roomBounding: true }));
      }
    }
    const rim = [[-250, 12250], [18250, 12250], [18250, -250], [-250, -250]];
    for (let i = 0; i < 4; i++) {
      add({ cat: 'wall', typeId: 'wt-cornice', a: rim[i], b: rim[(i + 1) % 4], baseLevel: R.id, baseOffset: 0, topLevel: null, height: CORNICE, loc: 'center' });
    }

    // Interior partitions, Level 1: lobby, two offices, toilets, stair core
    const W1 = (a: number[], b: number[], t = 'wt-brick115') => add({ cat: 'wall', typeId: t, a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: -UNDER, loc: 'center' });
    const p1 = W1([6000, 0], [6000, 12000]);
    const p2 = W1([12000, 0], [12000, 12000]);
    const p3 = W1([12000, 6000], [18000, 6000]);
    const p4 = W1([0, 6000], [6000, 6000]);
    const p5 = W1([15000, 6000], [15000, 12000], 'wt-gyp100');
    // Level 2: open office + meeting rooms
    const W2 = (a: number[], b: number[], t = 'wt-gyp100') => add({ cat: 'wall', typeId: t, a, b, baseLevel: L2.id, baseOffset: 0, topLevel: R.id, topOffset: -UNDER, loc: 'center' });
    const q1 = W2([0, 6000], [6000, 6000], 'wt-brick115');
    const q2 = W2([6000, 6000], [6000, 12000], 'wt-brick115');
    const q3 = W2([12000, 8000], [18000, 8000]);
    W2([12000, 8000], [12000, 12000]);

    // Doors and windows
    let dm = 1;
    const D = (host: string, t: number, type = 'dt-sf900', extra: { [field: string]: unknown } = {}) => add({ cat: 'door', typeId: type, hostId: host, t, sill: 0, mark: String(dm++), ...extra });
    const [n1, e1, s1, w1] = ext[L1.id];
    const [n2, e2, s2, w2] = ext[L2.id];
    D(s1, 9000, 'dt-entrance', { flipFacing: false });
    D(p1, 3000);
    D(p2, 3000, 'dt-sf900', { flipHand: true });
    D(p3, 1500, 'dt-sf750');
    D(p5, 2000, 'dt-sf750');
    D(p4, 3600, 'dt-sf900');
    D(q1, 3600);
    D(q2, 3000, 'dt-sf1000');
    D(q3, 2000, 'dt-sl1800');
    const Wn = (host: string, t: number, type = 'wn-cs1500', sill = 750) => add({ cat: 'window', typeId: type, hostId: host, t, sill });
    for (const host of [n1, n2]) for (const t of [1500, 4500, 7500, 10500, 13500, 16500]) Wn(host, t);
    for (const host of [s2]) for (const t of [1500, 4500, 7500, 10500, 13500, 16500]) Wn(host, t, 'wn-tall2400', 150);
    for (const t of [1500, 4500, 13500, 16500]) Wn(s1, t, 'wn-tall2400', 150);
    for (const t of [7350, 10650]) Wn(s1, t, 'wn-side1200', 0); // (the glass beside the entrance)
    for (const host of [e1, e2]) for (const t of [3000, 9000]) Wn(host, t, 'wn-tall2400', 150);
    for (const t of [3000]) Wn(w1, t, 'wn-sl1800');
    Wn(w2, 3000, 'wn-sl1800');
    Wn(w2, 9000, 'wn-sl1800');

    // Floors (the ground floor's between the walls, that go on down into the ground; Level 2's with the stair opening) and roof slab
    const slab = [[-100, -100], [18100, -100], [18100, 12100], [-100, 12100]];
    add({ cat: 'floor', typeId: 'ft-tile', levelId: L1.id, offset: 0, boundary: [[100, 100], [17900, 100], [17900, 11900], [100, 11900]], structural: true });
    add({ cat: 'floor', typeId: 'ft-tile', levelId: L2.id, offset: 0, boundary: slab,
      holes: [[[900, 7650], [3600, 7650], [3600, 11100], [900, 11100]]], structural: true });
    add({ cat: 'roof', typeId: 'rt-ballast', levelId: R.id, baseOffset: -156, boundary: slab, slopes: [null, null, null, null] });
    // (the lobby's ceiling, the office's and the toilets'; the plant room and the stair have none)
    for (const [x0, y0, x1, y1] of [[6070, 100, 11930, 11900], [100, 100, 5930, 5930], [12070, 6070, 14950, 11900], [15050, 6070, 17900, 11900]]) {
      add({ cat: 'ceiling', typeId: 'ct-grid', levelId: L1.id, offset: 2700, boundary: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
    }

    // U-shaped stair (21 risers) in the north-west bay, with a way round it upstairs
    add({ cat: 'stair', typeId: 'st-rcc', baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, width: 1200,
      runs: [{ a: [1500, 7400], b: [1500, 9900] }, { a: [3000, 9900], b: [3000, 7650] }] });
    // Furniture in the offices
    add({ cat: 'furniture', typeId: 'fu-table', p: [9000, 3000], rot: 0, levelId: L1.id, offset: 0 });
    for (const [x, y] of [[8300, 2200], [9700, 2200], [8300, 3800], [9700, 3800]]) {
      add({ cat: 'furniture', typeId: 'fu-chair', p: [x, y], rot: y > 3000 ? 0 : Math.PI, levelId: L1.id, offset: 0 });
    }
    add({ cat: 'furniture', typeId: 'fu-desk', p: [9000, 9000], rot: 0, levelId: L1.id, offset: 0 });
    void levels;
  });
}

// Its drawings: the railings on the stair and round its opening, rooms, dimensions and a section (left in `made.section`
// for whoever puts it on a sheet). Rooms, doors and windows are tagged through `made.tag`, which the
// tags plugin leaves; the tags are made here, in step with the rest, so the sample's ids stay stable.
export function sampleDrawings({ doc, storeys, made }: SampleContext) {
  const [L1, L2] = storeys;
  // railings on the stair
  doc.run('Railings', () => {
    const st = doc.byCat('stair')[0];
    const on = ['left', 'right'].map((side) => ({ hostId: st.id, side, levelId: L1.id }));
    // (and from one of them to the other, round the opening upstairs)
    const round = { levelId: L2.id, offset: 0, path: [[2450, 7640], [890, 7640], [890, 11110], [3610, 11110], [3610, 7640], [3550, 7640]] };
    for (const more of [...on, round]) doc.addEl({ cat: 'railing', typeId: 'rl-1050', ...more });
  });

  // Rooms (placed from the enclosed regions) with their tags, dimensions and a section
  const regen = new Regen(doc as Doc);
  const planOf = (lv: string): ViewRec => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === lv);
  const names = { [L1.id]: ['Lobby', 'Stair', 'Office', 'Plant Room', 'Toilet 1', 'Toilet 2'], [L2.id]: ['Open Office', 'Stair Hall', 'Director'] };
  doc.run('Rooms and tags', () => {
    for (const lv of [L1, L2]) {
      const { regions } = regen.levelRegions(lv.id);
      const pv = planOf(lv.id);
      const list = regions.filter((r) => Math.abs(polyArea(r.outer)) > 2e6).sort((a, b) => Math.abs(polyArea(b.outer)) - Math.abs(polyArea(a.outer)));
      list.forEach((r, i) => {
        const c = centroidInside(r);
        const rid = doc.addEl({ cat: 'room', levelId: lv.id, p: c, name: names[lv.id][i] || 'Room', number: String((lv === L1 ? 100 : 200) + i + 1) }).id;
        made.tag?.(pv.id, rid, [0, 0]);
      });
      for (const e of [...doc.elements()]) {
        if (e.cat !== 'door' && e.cat !== 'window') continue;
        const host = doc.el(e.hostId as string);
        if (host?.baseLevel !== lv.id) continue;
        const g = regen.get(e.id);
        if (!g) continue;
        const sgn = e.cat === 'window' ? 1 : -1;
        made.tag?.(pv.id, e.id, [g.n[0] * g.s * sgn * (g.T / 2 + 600), g.n[1] * g.s * sgn * (g.T / 2 + 600)]);
      }
    }
    const pv1 = planOf(L1.id);
    const grids = doc.byCat('grid').filter(hasEnds);
    const vert = grids.filter((g) => Math.abs(g.a[0] - g.b[0]) < 1).sort((a, b) => a.a[0] - b.a[0]);
    const hor = grids.filter((g) => Math.abs(g.a[1] - g.b[1]) < 1).sort((a, b) => a.a[1] - b.a[1]);
    doc.addEl({ cat: 'dim', viewId: pv1.id, refs: vert.map((g) => ({ id: g.id, p: [g.a[0], -2000] })), D: [1, 0], off: [0, -2000] });
    doc.addEl({ cat: 'dim', viewId: pv1.id, refs: hor.map((g) => ({ id: g.id, p: [-2000, g.a[1]] })), D: [0, 1], off: [-2000, 0] });
    doc.addEl({ cat: 'text', viewId: pv1.id, p: [-2500, -3800], text: 'GROUND FLOOR PLAN', size: 4 });
  });
  // (a section, where something shows sections)
  if (!viewKinds.has('section')) return;
  let sec!: ViewRec;
  doc.run('Section', () => {
    sec = doc.add('views', sectionView(doc, [-2500, 8500], [20500, 8500], 'Section 1', { depth: 9000 }));
  });
  made.section = sec.id;
}

function polyArea(pts: readonly PointLike[]) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

function centroidInside(shape: { outer: readonly PointLike[] }) {
  let a = 0, cx = 0, cy = 0;
  const pts = shape.outer;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const f = p[0] * q[1] - q[0] * p[1];
    a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
  }
  return [cx / (3 * a), cy / (3 * a)];
}
