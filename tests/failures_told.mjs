// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Failures the user is told of, not only the console: node tests/failures_told.mjs
//
//   geometry      an element whose geometry fails is kept in the regenerator's failures, said once,
//                 listed by Model Checks with the reason, and forgotten once it is drawn again;
//                 what failed while a project opened is said when its geometry is taken over
//   settle        what follows an edit failing is told on the document's bus ('unsettled')
//   project file  a part of a project file that cannot be read is named in a toast
//   in part       what a helper leaves out of its result (src/core/failures.js) is the failure of the element
//                 whose geometry or 3D parts it was making, listed by Model Checks: an outline Clipper cannot
//                 work out (it gave an empty result, said only on the console), a slab's recess that cannot
//                 be cut; and a view a PDF or print could not draw, or only as an image, is said in a toast
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { registerPlugin, plugins } = await import('../src/kernel/plugins.js');
const { modelChecks, files } = await import('../src/ui/files.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const quiet = (fn) => { const w = console.warn; console.warn = () => {}; try { return fn(); } finally { console.warn = w; } };

let broken = true;
registerPlugin({
  id: 'probe-failures',
  version: '1.0.0',
  activate(api) {
    api.categories.register('probeThing', { order: 999, label: 'Probe Things', one: 'Probe Thing', group: 'model' });
    api.regen.register('probeThing', { geometry: () => { if (broken) throw new Error('the probe has no outline'); return { z0: 0, z1: 1 }; } });
    api.files.projectExtra('probeExtra', { write: async () => undefined, read: () => { throw new Error('unreadable'); } });
  },
});
await plugins.activate(['probe-failures']);

// ---------------------------------------------------------------- geometry
const doc = newProject({ clientId: 'fail1', user: 'Tester' });
const regen = new Regen(doc);
const told = [];
regen.onFailure = (id, why) => told.push([id, why]);
let id;
doc.run('Probe', () => { id = doc.addEl({ cat: 'probeThing', levelId: doc.levels()[0].id, mark: 'P1' }).id; });
ok(quiet(() => regen.get(id)) === null, 'an element whose geometry fails draws nothing');
ok(regen.failures.get(id) === 'the probe has no outline', 'the regenerator keeps it, with why');
quiet(() => { regen.get(id); regen.get(id); });
ok(told.length === 1 && told[0][0] === id, `it is said once, not each time it is drawn (${told.length})`);
const listed = quiet(() => modelChecks(doc, regen)).filter((w) => w.ids.includes(id));
ok(listed.length === 1 && /Probe Thing P1 could not be drawn, or only in part: the probe has no outline/.test(listed[0].msg), `Model Checks lists it with the reason (${listed[0]?.msg})`);
broken = false;
doc.run('Move', () => doc.setEl(id, { mark: 'P2' }));
regen.invalidate([{ coll: 'elements', id }]);
ok(regen.get(id) !== null && !regen.failures.has(id) && !quiet(() => modelChecks(doc, regen)).some((w) => w.ids.includes(id)), 'once it draws, it is no longer listed');

// a project opened in steps: what failed then is said when the app's regenerator takes it over
broken = true;
const opened = new Regen(doc);
quiet(() => opened.get(id));
const app2 = new Regen(null);
const told2 = [];
app2.onFailure = (i) => told2.push(i);
app2.adopt(opened);
ok(told2.length === 1 && told2[0] === id && app2.onFailure !== null, 'what failed while it opened is said when its geometry is taken over, and the app keeps listening');
broken = false;

// ---------------------------------------------------------------- settle
const heard = [];
doc.bus.on('unsettled', (e) => heard.push(e));
doc.settle = () => { throw new Error('a locked dimension cannot hold'); };
quiet(() => doc.run('Stretch', () => doc.setEl(id, { mark: 'P3' })));
ok(heard.length === 1 && heard[0].name === 'Stretch' && /locked dimension/.test(heard[0].reason) && doc.el(id).mark === 'P3', 'a failed settle step is told, and the edit stands');
doc.settle = null;

// ---------------------------------------------------------------- project file
const toasts = [];
const ui = app.ui;
app.ui = { toast: (msg, kind) => toasts.push([msg, kind]) };
try { await quiet(() => files.readExtras(doc, { probeExtra: { any: 1 } })); } finally { app.ui = ui; }
ok(toasts.length === 1 && /could not be read/.test(toasts[0][0]) && /"probeExtra"/.test(toasts[0][0]) && toasts[0][1] === 'warn', `a part of the file that cannot be read is named in a warning (${toasts[0]?.[0]})`);

// ---------------------------------------------------------------- in part
const C = await import('../src/core/clip.js');
const { partFailed } = await import('../src/core/failures.js');
const FAR = [[0, 0], [1e14, 0], [1e14, 1e14]]; // (a coordinate out of Clipper's range: it throws, the outline is empty)
let outer, inner;
registerPlugin({
  id: 'probe-parts',
  version: '1.0.0',
  activate(api) {
    api.categories.register('probeClip', { order: 999, label: 'Probe Clips', one: 'Probe Clip', group: 'model' });
    api.categories.register('probeOuter', { order: 999, label: 'Probe Outers', one: 'Probe Outer', group: 'model' });
    api.regen.register('probeClip', { geometry: () => ({ z0: 0, z1: 1, outline: C.union([FAR]) }) });
    api.regen.register('probeOuter', { geometry: (rg) => ({ z0: 0, z1: rg.get(inner) ? 1 : 0 }) });
  },
});
await plugins.activate(['probe-parts']);
const doc3 = newProject({ clientId: 'fail3', user: 'Tester' });
const regen3 = new Regen(doc3);
const told3 = [];
regen3.onFailure = (i, why) => told3.push([i, why]);
doc3.run('Probes', () => {
  inner = doc3.addEl({ cat: 'probeClip', levelId: doc3.levels()[0].id, mark: 'C1' }).id;
  outer = doc3.addEl({ cat: 'probeOuter', levelId: doc3.levels()[0].id, mark: 'O1' }).id;
});
const g3 = quiet(() => regen3.get(outer));
ok(g3?.z1 === 1 && regen3.get(inner)?.outline?.length === 0, 'an element whose outline Clipper cannot work out is drawn without it, as before (and the one that reads it is drawn)');
ok(/^an outline could not be worked out \(Coordinate outside allowed range/.test(regen3.failures.get(inner)) && told3.length === 1 && told3[0][0] === inner,
  `it is the element's failure, said once (${regen3.failures.get(inner)})`);
ok(!regen3.failures.has(outer), 'and not the failure of the element whose geometry read it (a listener nested in another hears its own)');
const listed3 = quiet(() => modelChecks(doc3, regen3)).filter((w) => w.ids.includes(inner));
ok(listed3.length === 1 && /Probe Clip C1 could not be drawn, or only in part: an outline could not be worked out/.test(listed3[0].msg), `Model Checks lists it (${listed3[0]?.msg})`);

// what the 3D view makes of an element (Regen.attempt): parts that throw, or that a helper made only in part
ok(quiet(() => regen3.attempt(outer, 'its 3D parts', () => { throw new Error('no faces'); })) === null
  && regen3.failures.get(outer) === 'its 3D parts could not be made (no faces)', `parts that cannot be made are its failure (${regen3.failures.get(outer)})`);
const made = quiet(() => regen3.attempt(inner, 'its 3D parts', () => { partFailed('a recess could not be cut from it', new Error('open mesh')); return ['part'] }));
ok(made?.length === 1 && /a recess could not be cut from it \(open mesh\)/.test(regen3.failures.get(inner)), 'parts made in part are drawn, and what was left out is its failure');

// a slab's recess that cannot be cut: the slab is drawn without it, and says so
const { cutSlabParts } = await import('../plugins/arch-slabs/edgeProfile.js');
const { noticing } = await import('../src/core/failures.js');
const heardCut = [];
const slabPart = { mat: 'm', pos: [0, 0, 0, 1000, 0, 0, 0, 1000, 0] };
const badCut = { get length() { throw new Error('a recess that is not closed'); } }; // (a cut the CSG fails on)
const cut = quiet(() => noticing(heardCut, () => cutSlabParts([slabPart], [badCut])));
ok(cut.length === 1 && cut[0] === slabPart && /^a recess could not be cut from it \(a recess that is not closed\)/.test(heardCut[0] || ''), `a slab whose recess cannot be cut keeps its part, and says so (${heardCut[0]})`);

// a section whose lines cannot be worked out is put in a PDF as an image, and the toast says so
const { viewKinds } = await import('../src/kernel/api.js');
const { viewPDF } = await import('../plugins/print-view/viewPdf.js');
const L3 = doc3.levels()[0].id;
let secId;
doc3.run('Section', () => {
  doc3.addEl({ cat: 'wall', typeId: doc3.defaultType('wall').id, levelId: L3, a: [0, 0], b: [5000, 0], height: 3000 });
  secId = doc3.add('views', { kind: 'section', name: 'Section A', a: [-1000, -2000], b: [6000, -2000], depth: 4000, scale: 100 }).id;
});
const paper = viewKinds.get('section').paper;
const edges = paper.edges;
const pdfToasts = [];
const ui3 = app.ui, doc0 = app.doc, regen0 = app.regen;
app.ui = { toast: (msg, kind) => pdfToasts.push([msg, kind]) }; app.doc = doc3; app.regen = new Regen(doc3);
try {
  await quiet(() => viewPDF(secId));
  const clean = pdfToasts.length;
  paper.edges = () => { throw new Error('a face with no normal'); };
  await quiet(() => viewPDF(secId));
  ok(clean === 0 && pdfToasts.length === 1 && /^Part of Section A could not be put in the PDF: its lines could not be worked out, so it is drawn as an image \(a face with no normal\)/.test(pdfToasts[0][0]) && pdfToasts[0][1] === 'warn',
    `a section whose lines cannot be worked out is said in a toast (${pdfToasts[0]?.[0]})`);
} finally { paper.edges = edges; app.ui = ui3; app.doc = doc0; app.regen = regen0; }

await plugins.deactivate('probe-parts');
await plugins.deactivate('probe-failures');
if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log('\nALL PASS');
