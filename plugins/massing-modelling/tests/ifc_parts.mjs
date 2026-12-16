// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing in IFC: a class whose writer gives no 3D parts for an element (massingIfc.add's parts may
// give none) has it written without a body, and the rest of the file is written as ever.
// node plugins/massing-modelling/tests/ifc_parts.mjs
import '../../../tests/harness.mjs';

const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { app } = await import('../../../src/ctx.js');
const { ensureMassing } = await import('../catalog.js');
const { massingIfc, ifcMass } = await import('../ifc.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'mip001', user: 'Test' });
app.doc = doc;
doc.run('mass', () => {
  ensureMassing(doc);
  doc.addEl({ cat: 'mass', levelId: doc.levels()[0].id, name: 'Block', gen: { type: 'box', c: [0, 0], L: 30000, W: 15000 }, floors: 4 });
});
const regen = new Regen(doc);
app.regen = regen;
const file = () => { try { return exportIFC(doc, regen, {}); } catch (e) { return `ERROR ${e.message}`; } };
// the representation each mass is written with ($: none)
const proxy = (text) => (text.match(/^#\d+=IFCBUILDINGELEMENTPROXY\([^;]*'Mass'[^;]*;/gm) || []).map((l) => l.split(',')[6]);

const shown = file();
ok(proxy(shown).length === 1 && /^#\d+$/.test(proxy(shown)[0]), 'a mass is written with its body');
// the masses written by a writer whose parts give none
const done = massingIfc.add('mass', { parts: () => null, write: ifcMass });
const bare = file();
done();
massingIfc.add('mass', { write: ifcMass });
ok(!/^ERROR/.test(bare) && proxy(bare).length === 1 && proxy(bare)[0] === '$' && /IFCBUILDINGSTOREY\(/.test(bare), `with no parts it is written without a body, and the file is written${/^ERROR/.test(bare) ? ` (${bare})` : ''}`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
