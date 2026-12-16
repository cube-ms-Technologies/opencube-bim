// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sample project exported as the app does (with MEP ports), then re-imported:
//   node tests/sample_ports.mjs  (writes tests/out/sample_ports.ifc for the validators)
import { ROOT } from './harness.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// web-ifc's Node build (the app loads the browser build)
const W = createRequire(import.meta.url)('../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();

const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { Regen } = await import('../src/geometry/regen.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const { importIFC } = await import('../plugins/io-ifc-import/ifcImport.js');
const { newProject } = await import('../src/model/template.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'ports1', user: 'Test' });
const regen = new Regen(doc);
const ifc = exportIFC(doc, regen, { fileName: 'sample_ports.ifc', ports: true });
mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
writeFileSync(new URL('./out/sample_ports.ifc', import.meta.url), ifc);
const ports = (ifc.match(/IFCDISTRIBUTIONPORT\(/g) || []).length;
ok(ports > 50 && ifc.includes('IFCRELCONNECTSPORTS') && ifc.includes('IFCDISTRIBUTIONSYSTEM'), `export with ${ports} ports and systems (${Math.round(ifc.length / 1024)} KB)`);

const back = newProject({ clientId: 'ports2', user: 'Test' }, { levels: [] });
const res = await importIFC(new TextEncoder().encode(ifc), back, { mode: 'native', api, W });
const count = (d, cats) => [...d.elements()].filter((e) => cats.includes(e.cat)).length;
const RUNS = ['duct', 'pipe', 'cableTray', 'conduit'];
const COMPS = ['airTerminal', 'mechEquip', 'plumbFixture', 'sprinkler', 'lightFixture', 'elecFixture', 'elecEquip'];
ok(count(back, RUNS) === count(doc, RUNS) && count(back, COMPS) === count(doc, COMPS), `re-import: runs ${count(back, RUNS)}/${count(doc, RUNS)}, components ${count(back, COMPS)}/${count(doc, COMPS)}`);
const names = (d) => new Regen(d).shared('mep').systems.filter((s) => s.sys).map((s) => s.name).sort().join(', ');
ok(names(back) === names(doc), `systems: ${names(back)}`);
ok(!res.warnings?.length, `no warnings (${(res.warnings || []).join('; ')})`);
console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
