// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A placed object whose plan symbol is dashed (the Object Editor's Dashed box) draws its symbol
// dashed in plans.
// node plugins/families-runtime/tests/dashed_symbol.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { newProject } = await import('../../../src/model/template.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { paintItem, DASHES } = await import('../../../src/views/painter.js');
const { makeTemplate } = await import('../templates.js');
const { loadFamilyInto } = await import('../eval.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'dsym01', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
const L1 = doc.levels()[0];
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);

// a table with a dashed line across it in plan, as the Object Editor keeps it (dash: true), placed
const table = makeTemplate('furniture');
table.symbolic = [{ t: 'line', a: ['-Width / 2', '0'], b: ['Width / 2', '0'], w: 'fine', dash: true }];
let el;
doc.run('Place', () => { const [typeId] = loadFamilyInto(doc, table); el = doc.addEl({ cat: 'furniture', typeId, levelId: L1.id, p: [0, 0], rot: 0 }); });

const items = buildPlan(doc, regen, doc.view(plan.id)).items.filter((it) => it.id === el.id && it.dash);
// what the canvas is given: the line dash of each item
const dashes = [];
const ctx = new Proxy({ setLineDash: (d) => dashes.push(d) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
let threw = '';
try { for (const it of items) paintItem(ctx, it, (p) => p, { dpr: 1, k: 1 }); } catch (e) { threw = e.message; }
ok(items.length === 1 && !threw && dashes.some((d) => d.length && d.join() === DASHES[items[0].dash]?.join()), `its symbol is drawn dashed in the plan${threw ? ` (it throws: ${threw})` : ''}`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
