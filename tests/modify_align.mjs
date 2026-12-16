// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Align (AlignTool in src/tools/modify.js) over a linked model in a 3D view and in a section: where the
// view finds the model by its mesh alone (a 3D view's working storey has nothing of it drawn, a
// section's drawing has nothing of it there), Align offers nothing to align to and goes on working.
// The linked model is of a class that says Align takes the edges of its plan drawing (alignToDrawing
// in categories.register), as a plugin that links models says it.
//    node tests/modify_align.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { Regen } = await import('../src/geometry/regen.js');
const { View3D } = await import('../src/views/view3d.js');
const { SectionView } = await import('../plugins/views-sections/sectionView.js');
const { AlignTool } = await import('../src/tools/modify.js');
const { newProject } = await import('../src/model/template.js');
const { categories } = await import('../src/kernel/api.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const tryRun = (fn) => { try { fn(); return null; } catch (e) { return e; } };

const doc = newProject({ clientId: 'align01', user: 'Tester' }, { name: 'Align' });
app.doc = doc; app.regen = new Regen(doc);
app.ui = { activeView: null, setPrompt() {}, toast() {} };
// a linked model (of a class as a plugin that links models registers it): picked in 3D by its mesh
const off = categories.register('probeLink', { label: 'Probe Links', one: 'Probe Link', group: 'imported', alignToDrawing: true });
let link;
doc.run('Link', () => { link = doc.addEl({ cat: 'probeLink', name: 'Structure', place: { t: [0, 0, 0], r: 0 } }).id; });
const picked = { object: { userData: { id: link } }, point: { x: 1, y: 1, z: 1 } };
const flat = { items: [], byId: new Map(), snaps: { pts: [], segs: [], vecs: [] } }; // nothing of it drawn
const at = { sx: 50, sy: 50, raw: [1000, 1000], hitRaw: [1000, 1000] };

// a 3D view: the plan of its working storey has nothing of the model, the mesh under the pointer is the model's
const v3 = Object.assign(Object.create(View3D.prototype), { k: 0.1, cx: 0, cy: 0, W: 100, H: 100, displayList: () => flat, pick: () => picked });
v3.toModel = (sx, sy) => [sx, sy];
const h3 = v3.hitTest(at.sx, at.sy, { filter: (it) => it.cat === 'probeLink' })[0];
ok(h3?.id === link && h3.it === null, 'a 3D view finds the linked model by its mesh, with no item of its plan drawing');
const t3 = new AlignTool();
let err = tryRun(() => t3.onMove(at, v3));
ok(!err && !t3.cand, `Align in the 3D view over it: nothing offered, no error (${err?.message || 'none'})`);
err = tryRun(() => t3.onDown(at, v3));
ok(!err && !t3.ref, `a click there takes no reference line, and no error (${err?.message || 'none'})`);

// a section: its drawing has nothing there, the 3D picture under the pointer is the model's
const sv = Object.assign(Object.create(SectionView.prototype), { k: 0.1, cx: 0, cy: 0, W: 100, H: 100, displayList: () => flat, pick3d: () => picked });
const hs = sv.hitTest(at.sx, at.sy, { filter: (it) => it.cat === 'probeLink' })[0];
ok(hs?.id === link && hs.it === null, 'a section finds the linked model in its 3D picture, with no item of its drawing');
const ts = new AlignTool();
err = tryRun(() => ts.onMove(at, sv));
ok(!err && !ts.cand, `Align in the section over it: nothing offered, no error (${err?.message || 'none'})`);

off();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
