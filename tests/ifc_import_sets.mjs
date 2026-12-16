// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An IFC project file of the app imported as plain IFC (Import IFC, not Open): what it imports as
// objects of their own keeps the properties of their property sets, but not the sets that carry the
// app's own records (openCUBE_Element's record, docs/IFC-PROJECT-FILE.md), which are no property of
// anything imported and can be the length of the whole element.
// Run:  node tests/ifc_import_sets.mjs
import { ROOT } from './harness.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { saveShapes } = await import('../src/model/shapes.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const { importIFC } = await import('../plugins/io-ifc-import/ifcImport.js');
const { PSET_PREFIX, psetName } = await import('../src/io/ifcValues.js');

const require = createRequire(import.meta.url);
const W = require('../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const who = { clientId: 'iset01', user: 'Tester' };

const doc = newProject(who, { name: 'Sets' });
const [L1] = doc.levels();
doc.run('Object', () => doc.addEl({ cat: 'generic', name: 'Kiosk', levelId: L1.id, mesh: { pos: [0, 0, 0, 1000, 0, 0, 0, 1000, 0, 0, 0, 1000] }, place: { t: [0, 0, 0], r: 0 }, props: { 'Pset_Kiosk.Colour': 'Green' } }));
const regen = new Regen(doc);
const text = exportIFC(doc, regen, { project: { json: doc.toJSON({ shapes: saveShapes(doc, regen) }), extras: {} }, author: 'Tester' });
ok(String(text).includes(psetName('Element')), 'the project file carries each element\'s record in a set of the app\'s');

const into = newProject(who, { name: 'Into', levels: [] });
await importIFC(new TextEncoder().encode(String(text)), into, { api, W });
const kiosk = into.byCat('generic').find((e) => e.name === 'Kiosk');
const keys = Object.keys(kiosk?.props || {});
const records = keys.filter((k) => k.startsWith(`${psetName('Element')}.`));
ok(kiosk && keys.some((k) => k.endsWith('Colour')), `imported as plain IFC, the object keeps the properties of its sets (${keys.filter((k) => !k.startsWith(PSET_PREFIX)).join(', ')})`);
ok(kiosk && !records.length, `but not the set that carries the app's record of it${records.length ? `: ${records.join(', ')}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
