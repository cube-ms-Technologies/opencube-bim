// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The ribbon's contextual tab (refreshContext in src/ui/ribbon.js): it opens when it appears and is
// brought forward whenever the selection, the tool or the model changes, so a tab the user opened in its
// place gives way to it then; a tool with a tab of its own brings that tab forward.
//    node tests/ribbon_context.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { Ribbon, TABS } = await import('../src/ui/ribbon.js');
const { SelectTool } = await import('../src/tools/select.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

app.doc = buildSampleProject({ clientId: 'ribctx1', user: 'Tester' });
app.tool = new SelectTool();
const [w1, w2] = app.doc.byCat('wall');
// the ribbon as the shell keeps it, without drawing it
const ribbon = Object.assign(Object.create(Ribbon.prototype), { context: null, contextActive: false, mode: 'build', lastTab: {}, render() {} });
const select = (ids) => { app.selection = new Set(ids); ribbon.refreshContext(); };

select([w1.id]);
ok(ribbon.context && ribbon.contextActive, `a wall selected: its contextual tab appears and is open (${ribbon.context?.title})`);
select([w2.id]);
ok(ribbon.contextActive, 'another wall selected: the contextual tab stays open');
const other = TABS.find(([id]) => id !== 'modify')[0];
ribbon.setTab(other);
ok(!ribbon.contextActive && ribbon.active === other, `the user opens the ${other} tab in its place`);
select([w1.id]);
ok(ribbon.context && ribbon.contextActive, `another wall selected: the contextual tab comes forward again, in place of the ${other} tab the user opened`);
// a tool with a tab of its own (a sketch's Finish and Cancel): its tab is brought forward
app.tool = Object.assign(Object.create(SelectTool.prototype), { name: 'sketch-test', label: 'Sketch', contextTab: () => ({ title: 'Sketch: Test', panels: [] }) });
ribbon.refreshContext();
ok(ribbon.context?.title === 'Sketch: Test' && ribbon.contextActive, 'a tool with a tab of its own: its tab is opened');
app.tool = new SelectTool();
select([]);
ok(!ribbon.context && !ribbon.contextActive, 'nothing selected and no tool: no contextual tab');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
