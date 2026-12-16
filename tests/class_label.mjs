// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A class a plugin registers with its label alone (categories.register: only label is needed) is called
// by that label where the app names one element of it (src/model/categories.js catLabel, which the hover
// card, the prompt and Properties ask), never "undefined".
// Run:  node tests/class_label.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { plugins } = await import('../src/kernel/plugins.js');
const { catLabel } = await import('../src/model/categories.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { describe } = await import('../src/ui/hovercard.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

plugins.register({
  id: 'test-kiosks',
  activate(api) { api.categories.register('kiosk', { label: 'Kiosks', group: 'model' }); },
});
await plugins.activate(['test-kiosks']);
const doc = newProject({ clientId: 'clab01', user: 'Tester' });
app.doc = doc; app.regen = new Regen(doc);
let id;
doc.run('Kiosk', () => { id = doc.addEl({ cat: 'kiosk', levelId: doc.levels()[0].id, p: [0, 0] }).id; });
ok(catLabel('kiosk') === 'Kiosks' && catLabel('kiosk', false) === 'Kiosks', `a class registered without a name for one is called by its label for one too ("${catLabel('kiosk', false)}")`);
ok(catLabel('wall', false) === 'Wall' && catLabel('no-such-class', false) === 'no-such-class', 'one registered with it is called by it, and an unknown class by its id, as before');
const card = describe(doc, app.regen, doc.el(id));
ok(card?.category === 'Kiosks', `the hover card names it ("${card?.category}")`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
