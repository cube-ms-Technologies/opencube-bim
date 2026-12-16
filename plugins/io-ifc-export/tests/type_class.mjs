// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The IFC type a class writes its types as (categories.register's ifcType, ifcTypes): one named without
// its predefined type is written with NOTDEFINED, the value IFC has for none given.
// node plugins/io-ifc-export/tests/type_class.mjs
import '../../../tests/harness.mjs';

const { categories, ifcExport } = await import('../../../src/kernel/api.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { exportIFC } = await import('../ifc.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'itc001', user: 'Test' });
const type = doc.typesOf('wall')[0];
// a class whose types are proxy types, with no predefined type said, and a pass that writes one of them
const off = [
  categories.register('probe', { label: 'Probes', one: 'Probe', group: 'model', ifcType: ['IFCBUILDINGELEMENTPROXYTYPE'] }),
  ifcExport.register('probe', { order: 999, run: (ifc) => ifc.typeOf(type.id, 'probe', null) }),
];
let text;
try { text = exportIFC(doc, new Regen(doc), {}); } catch (e) { text = `ERROR ${e.message}`; } finally { off.forEach((d) => { d(); }); }
const line = text.split('\n').find((l) => /=IFCBUILDINGELEMENTPROXYTYPE\(/.test(l)) || text;
ok(line.endsWith(',.NOTDEFINED.);'), `the file is written, the type with NOTDEFINED (${line})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
