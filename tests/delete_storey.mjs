// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Deleting a storey (src/model/ops.js): its views go as a view deleted on its own does, with what is
// drawn in them and what goes with a view (views.onDelete: a sheet's viewports of it), and nothing is
// left pointing at them; Undo brings it all back.
// Run:  node tests/delete_storey.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { viewDeleted } = await import('../src/kernel/api.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { deleteElements } = await import('../src/model/ops.js');
const { danglingReferences } = await import('../src/model/integrity.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const doc = newProject({ clientId: 'dels01', user: 'Tester' });
app.doc = doc; app.regen = new Regen(doc); app.selection = new Set();
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setPrompt() {} };
doc.bus.on('change', ({ changes }) => app.regen.invalidate(changes));
const [, L2] = doc.levels();
const plans = [...doc.c.views.values()].filter((v) => v.levelId === L2.id);
const plan = plans.find((v) => v.kind === 'plan');
let text, line;
doc.run('Notes', () => {
  text = doc.addEl({ cat: 'text', viewId: plan.id, p: [0, 0], text: 'A note on storey 2' }).id;
  line = doc.addEl({ cat: 'dline', viewId: plan.id, a: [0, 0], b: [1000, 0] }).id;
  doc.patchMeta('settings', { openingView: plan.id });
});
const told = [];
const off = viewDeleted.add((v) => told.push(v.id)); // (as a plugin with sheets has its viewports of a view go)
doc.run('Delete Storey', () => deleteElements([L2.id]));
off();
ok(!doc.view(plan.id) && !doc.el(text) && !doc.el(line), 'its plans go with what is drawn in them');
ok(plans.every((v) => told.includes(v.id)) && !doc.settings.openingView, 'what goes with a view goes (the plugins are told of each), and the project no longer opens on one of them');
ok(!danglingReferences(doc).length, `nothing is left pointing at them${danglingReferences(doc).length ? `: ${danglingReferences(doc).map((d) => d.message).join(' | ')}` : ''}`);
doc.undo();
ok(doc.el(L2.id) && doc.view(plan.id) && doc.el(text) && doc.el(line) && doc.settings.openingView === plan.id, 'Undo brings it all back');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
