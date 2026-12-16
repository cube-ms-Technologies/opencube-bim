// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Builds a realistic sample project with the real model APIs, checks that every element
// regenerates, then writes tests/out/sample.ifc.  Run:  node tests/build_sample.mjs
import { ROOT } from './harness.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');

export function buildSample() {
  const doc = newProject({ clientId: 'test01', user: 'Sample Builder' }, { name: 'Sample Office' });
  const [L1, L2] = doc.levels();
  const ids = {};
  const add = (el) => doc.addEl(el).id;

  doc.run('Sample model', () => {
    // Grids
    [['1', 0], ['2', 6000], ['3', 12000]].forEach(([name, x]) => { add({ cat: 'grid', name, a: [x, -2500], b: [x, 10500], bubbleA: true }); });
    [['A', 0], ['B', 8000]].forEach(([name, y]) => { add({ cat: 'grid', name, a: [-2500, y], b: [14500, y], bubbleA: true }); });

    // Exterior walls, clockwise so the exterior face is outside.
    const W = (a, b, typeId = 'wt-brick230', extra = {}) => add({ cat: 'wall', typeId, a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', flip: false, ...extra });
    ids.north = W([0, 8000], [12000, 8000]);
    ids.east = W([12000, 8000], [12000, 0]);
    ids.south = W([12000, 0], [0, 0]);
    ids.west = W([0, 0], [0, 8000], 'wt-aac200', { loc: 'finExt' });
    // Interior walls: T-join into the south wall, L-join to each other, T-join into the east wall.
    ids.int1 = W([6000, 0], [6000, 5000], 'wt-brick115');
    ids.int2 = W([6000, 5000], [12000, 5000], 'wt-gyp100');

    // Doors and windows
    add({ cat: 'door', typeId: 'dt-sf900', hostId: ids.south, t: 3000, sill: 0, mark: 'D1' });
    add({ cat: 'door', typeId: 'dt-df1200', hostId: ids.south, t: 9000, sill: 0, mark: 'D2', flipFacing: true });
    add({ cat: 'door', typeId: 'dt-sf750', hostId: ids.int1, t: 2500, sill: 0, mark: 'D3', flipHand: true });
    add({ cat: 'door', typeId: 'dt-sl1800', hostId: ids.int2, t: 1800, sill: 0, mark: 'D4' });
    add({ cat: 'door', typeId: 'dt-op900', hostId: ids.int2, t: 4500, sill: 0, mark: 'D5' });
    add({ cat: 'window', typeId: 'wn-cs1200', hostId: ids.north, t: 2000, sill: 900, mark: 'W1' });
    add({ cat: 'window', typeId: 'wn-cs1200', hostId: ids.north, t: 5000, sill: 900, mark: 'W2' });
    add({ cat: 'window', typeId: 'wn-sl1200', hostId: ids.east, t: 2000, sill: 900, mark: 'W3' });
    add({ cat: 'window', typeId: 'wn-fx900', hostId: ids.west, t: 4000, sill: 900, mark: 'W4' });
    add({ cat: 'window', typeId: 'wn-vent', hostId: ids.east, t: 6500, sill: 1800, mark: 'W5' });
    add({ cat: 'opening', hostId: ids.north, t: 11200, w: 600, h: 1000, sill: 1200 });

    // Glazed facade embedded in the north wall
    ids.cw = add({ cat: 'wall', typeId: 'wt-cw', a: [7600, 8000], b: [10400, 8000], baseLevel: L1.id, baseOffset: 0, topLevel: null, height: 2700, loc: 'center' });

    // Floors and a shaft through Level 2
    add({ cat: 'floor', typeId: 'ft-tile', levelId: L1.id, offset: 0, boundary: [[-115, -115], [12115, -115], [12115, 8115], [-115, 8115]] });
    add({ cat: 'floor', typeId: 'ft-rcc150', levelId: L2.id, offset: 0, boundary: [[-115, -115], [12115, -115], [12115, 8115], [-115, 8115]], holes: [[[3000, 6000], [4500, 6000], [4500, 7000], [3000, 7000]]] });
    add({ cat: 'shaft', boundary: [[1000, 1000], [2500, 1000], [2500, 2500], [1000, 2500]], baseLevel: L1.id, topLevel: L2.id });
    add({ cat: 'ceiling', typeId: 'ct-grid', levelId: L1.id, offset: 2700, boundary: [[100, 100], [5900, 100], [5900, 7900], [100, 7900]] });

    // Roofs: hip on the main block, flat canopy, gable annex with an attached wall
    add({ cat: 'roof', typeId: 'rt-tile', levelId: L2.id, baseOffset: 0, boundary: [[-600, -600], [12600, -600], [12600, 8600], [-600, 8600]], slopes: [30, 30, 30, 30] });
    add({ cat: 'roof', typeId: 'rt-rcc', levelId: L2.id, baseOffset: 0, boundary: [[13000, 0], [17000, 0], [17000, 4000], [13000, 4000]], slopes: [null, null, null, null] });
    ids.gable = add({ cat: 'roof', typeId: 'rt-gen150', levelId: L1.id, baseOffset: 3000, boundary: [[13000, 5000], [17000, 5000], [17000, 9000], [13000, 9000]], slopes: [30, null, 30, null] });
    add({ cat: 'wall', typeId: 'wt-gen200', a: [13100, 5100], b: [13100, 8900], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', attachTop: ids.gable });

    // Structural columns on the grid, footings below, beams at Level 2
    const colTypes = { '0,0': 'sc-300x450', '6000,0': 'sc-h300', '12000,0': 'sc-300x450', '0,8000': 'sc-300x450', '6000,8000': 'sc-r450', '12000,8000': 'sc-shs200' };
    for (const [k, typeId] of Object.entries(colTypes)) {
      const p = k.split(',').map(Number);
      add({ cat: 'column', typeId, p, rot: k === '6000,0' ? Math.PI / 2 : 0, baseLevel: L1.id, baseOffset: -1050, topLevel: L2.id, topOffset: 0, mark: `C${p.join('-')}` });
      add({ cat: 'footing', typeId: 'fd-1800', p, rot: 0, levelId: L1.id, offset: -1050 });
    }
    const B = (a, b, typeId = 'bm-300x600', extra = {}) => add({ cat: 'beam', typeId, a, b, levelId: L2.id, offA: 0, offB: 0, ...extra });
    B([0, 0], [6000, 0]); B([6000, 0], [12000, 0]); B([0, 8000], [6000, 8000]); B([6000, 8000], [12000, 8000]);
    B([0, 0], [0, 8000]); B([6000, 0], [6000, 8000]); B([12000, 0], [12000, 8000]);
    B([0, 4000], [6000, 4000], 'bm-i300', { offB: -400 }); // sloped steel beam framing into girders
    add({ cat: 'footing', typeId: 'fd-wall600', hostId: ids.int1, offset: 0 });
    add({ cat: 'footing', typeId: 'fd-raft300', levelId: L1.id, offset: -1200, boundary: [[13000, 0], [17000, 0], [17000, 4000], [13000, 4000]] });

    // U stair with railings
    ids.stair = add({ cat: 'stair', typeId: 'st-rcc', baseLevel: L1.id, topLevel: L2.id, runs: [{ a: [7500, 5900], b: [9500, 5900] }, { a: [9500, 7100], b: [7500, 7100] }] });
    add({ cat: 'railing', typeId: 'rl-1050', hostId: ids.stair, side: 'left' });
    add({ cat: 'railing', typeId: 'rl-1050', hostId: ids.stair, side: 'right' });
    add({ cat: 'railing', typeId: 'rl-glass', levelId: L2.id, offset: 0, path: [[2700, 5800], [4800, 5800], [4800, 7200]] });

    // Rooms and furniture
    add({ cat: 'room', levelId: L1.id, p: [3000, 4000], name: 'Living', number: '101' });
    add({ cat: 'room', levelId: L1.id, p: [9000, 2500], name: 'Office', number: '102' });
    add({ cat: 'room', levelId: L1.id, p: [11000, 6500], name: 'Stair Hall', number: '103' });
    add({ cat: 'furniture', typeId: 'fu-table', levelId: L1.id, p: [3000, 5000], rot: 0 });
    add({ cat: 'furniture', typeId: 'fu-chair', levelId: L1.id, p: [3000, 4300], rot: Math.PI });
  });
  return { doc, ids };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) {
  const { doc } = buildSample();
  const regen = new Regen(doc);
  const counts = {};
  const problems = [];
  for (const el of doc.elements()) {
    counts[el.cat] = (counts[el.cat] || 0) + 1;
    try {
      const g = regen.get(el.id);
      if (!g) { problems.push(`${el.cat} ${el.id}: regen returned null`); continue; }
      const parts = partsFor(el, g, 'medium');
      for (const p of parts) if (p.pos.some((v) => !Number.isFinite(v))) problems.push(`${el.cat} ${el.id}: non-finite vertex`);
    } catch (err) {
      problems.push(`${el.cat} ${el.id}: ${err.message}`);
    }
  }
  console.log('Elements:', JSON.stringify(counts));
  for (const r of doc.byCat('room')) {
    const g = regen.get(r.id);
    console.log(`  room ${r.number} ${r.name}: enclosed=${g.enclosed} area=${(g.area / 1e6).toFixed(2)} m2`);
  }
  if (problems.length) console.log(`Regen problems:\n  ${problems.join('\n  ')}`);
  else console.log('Regen: all elements regenerate.');
  const t0 = Date.now();
  const ifc = exportIFC(doc, regen, { fileName: 'sample.ifc', author: 'Sample Builder' });
  const outDir = new URL('tests/out/', ROOT);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL('sample.ifc', outDir), ifc);
  console.log(`IFC written: tests/out/sample.ifc (${(ifc.length / 1024).toFixed(0)} KB, ${Date.now() - t0} ms)`);
  if (problems.length) process.exitCode = 1;
}
