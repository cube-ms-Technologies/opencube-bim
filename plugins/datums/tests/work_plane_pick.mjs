// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Pick Working Plane in a 3D view: a face of an element is named for it; a face the view shows of
// something no longer in the project (the view not made again yet) is just a face.
// node plugins/datums/tests/work_plane_pick.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { WorkPlanePickTool } = await import('../workPlaneTools.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'wpp001', user: 'Test' });
app.doc = doc;
app.regen = new Regen(doc);
const [L1, L2] = doc.levels();
let wall;
doc.run('Wall', () => { wall = doc.addEl({ cat: 'wall', typeId: doc.typesOf('wall').find((t) => !t.curtain).id, a: [0, 0], b: [6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', mark: 'W1' }).id; });

// a 3D view looking north whose pick finds an upright face, facing south, of the mesh of `id`
const view = (id) => ({
  id: 'v3d', kind: '3d', schedule() {}, cam: { matrixWorld: { elements: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1] } },
  pick: () => ({ point: { x: 2, y: -0.1, z: 1 }, object: { userData: { id }, matrixWorld: null }, face: { normal: { clone: () => ({ transformDirection: () => ({ x: 0, y: -1, z: 0, negate() {} }) }) } } }),
});
const tool = new WorkPlanePickTool();
const name = (id) => tool.facePick(view(id), 100, 100)?.name;
ok(name(wall) === 'Wall face W1', `a wall's face is named for the wall (${name(wall)})`);
ok(name('gone') === 'Face', `a face of something not in the project is a face (${name('gone')})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
