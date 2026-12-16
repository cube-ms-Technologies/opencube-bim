// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Place Object: it previews and places an object of the type chosen; in a project with no object
// types (one made where this plugin was not loaded) it previews a plain square and places nothing.
// node plugins/arch-components/tests/tool.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { FurnitureTool } = await import('../tool.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'otl001', user: 'Test' });
app.doc = doc;
app.regen = new Regen(doc);
app.ui = { toast() {}, toolType: () => null, setPrompt() {} };
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
const v = { id: plan.id, kind: 'plan', view: plan, cursor: [1000, 1000] };
const drawn = [];
const gfx = { pl: (pts) => drawn.push(pts) };
// what the tool previews where the pointer is, and what a click there places
const use = () => {
  const tool = new FurnitureTool();
  drawn.length = 0;
  const before = doc.byCat('furniture').length;
  let threw = '';
  try { tool.drawOverlay(gfx, v); tool.onDown({ p: [1000, 1000] }, v); } catch (e) { threw = e.message; }
  return { threw, preview: drawn[0], placed: doc.byCat('furniture').length - before };
};

const t = doc.defaultType('furniture');
const a = use();
ok(!a.threw && a.preview?.length === 4 && Math.round(a.preview[1][0] - a.preview[0][0]) === t.w && a.placed === 1, `with object types: a ${t.name} is previewed and placed`);

doc.run('No object types', () => { for (const x of doc.typesOf('furniture')) doc.remove('types', x.id); });
const b = use();
ok(!b.threw && b.preview?.length === 4 && b.placed === 0, `with none: a plain square is previewed, and nothing is placed${b.threw ? ` (it throws: ${b.threw})` : ''}`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
