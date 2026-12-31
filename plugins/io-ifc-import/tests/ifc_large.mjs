// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Large IFC files: what the import does with them, checked in Node with files from the test-data
// generator (tools/make-big-ifc.mjs): plumbing in IFC4 and IFC2x3, with and without ports, swept-disk
// pipes and revolved fittings, with progress phase by phase; the worker's way (./ifcWorker.js): a copy of
// the project, the records it makes and their one-step apply, with the plan views of new storeys made on
// the page; imported meshes kept relative to their lowest corner; .ifczip and other files.
// Run:  node plugins/io-ifc-import/tests/ifc_large.mjs
import { ROOT } from '../../../tests/harness.mjs';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { newProject } = await import('../../../src/model/template.js');
const { Doc } = await import('../../../src/model/doc.js');
const { importIFC, docSnapshot, txRecords, applyRecords } = await import('../ifcImport.js');
const { ifcOf, failureText, importOnPage } = await import('../ifcImportDialog.js');
const { actions } = await import('../../../src/kernel/actions.js');
const { writeIFC } = await import('../../../tools/make-big-ifc.mjs');
const { zip } = await import('../../../src/io/projectFile.js');

const require = createRequire(import.meta.url);
const W = require('../../../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();
const IFC = { api, W };

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const who = { clientId: 'lg0001', user: 'Large Test' };
const OUT = fileURLToPath(new URL('tests/out/', ROOT));
mkdirSync(OUT, { recursive: true });
const count = (doc, cat) => doc.byCat(cat).length;

// ---------------------------------------------------------------- plumbing variants
const variants = [
  ['IFC4, ports', { schema: 'IFC4', ports: true }],
  ['IFC2x3, no ports', { schema: 'IFC2X3', ports: false }],
  ['IFC4, no ports, swept-disk pipes, revolved fittings, dense', { schema: 'IFC4', ports: false, pipes: 'sweptdisk', fittings: 'revolved', dense: true }],
  ['IFC2x3, no ports, swept-disk pipes, dense', { schema: 'IFC2X3', ports: false, pipes: 'sweptdisk', dense: true }],
];
for (const [label, v] of variants) {
  const out = `${OUT}plumbing-${label.replace(/[^a-z0-9]+/gi, '-')}.ifc`;
  const g = await writeIFC({ discipline: 'plumbing', mb: 1, out, seed: 3, ...v });
  const bytes = new Uint8Array(readFileSync(out));
  const doc = newProject(who, { name: 'P', levels: [] });
  const phases = new Set();
  let backwards = false, last = {};
  const t0 = performance.now();
  const res = await importIFC(bytes, doc, { ...IFC, onProgress: (p) => { phases.add(p.phase); if (p.phase === last.phase && p.done < last.done) backwards = true; last = p; } });
  const ms = Math.round(performance.now() - t0);
  const pipes = count(doc, 'pipe'), fix = count(doc, 'plumbFixture');
  const segs = (g.products.IFCPIPESEGMENT || 0) + (g.products.IFCFLOWSEGMENT || 0);
  ok(res.schema === v.schema && pipes >= segs * 0.95 && fix > 0, `plumbing ${label}: ${pipes} pipes of ${segs} segments, ${fix} fixtures, ${res.warnings.length} warning(s), ${ms} ms`);
  if (label.startsWith('IFC4, ports')) ok(['parse', 'relations', 'mep', 'geometry'].every((p) => phases.has(p)) && !backwards, `progress is reported phase by phase and only forwards (${[...phases].join(', ')})`);
}

// ---------------------------------------------------------------- the worker's way: a copy, records, apply
{
  const out = `${OUT}arch-small.ifc`;
  await writeIFC({ discipline: 'architecture', mb: 1, out, seed: 5 });
  const bytes = new Uint8Array(readFileSync(out));
  const work = (doc) => doc.run('Some work', () => doc.addEl({ cat: 'wall', a: [0, 0], b: [5000, 0], baseLevel: doc.levels()[0].id, typeId: doc.typesOf('wall')[0].id, height: 3000 }));
  const target = newProject(who, { name: 'Target' });
  work(target);
  const snap = docSnapshot(target);
  ok(Object.values(snap.elements).every((e) => e.cat === 'level' || e.cat === 'grid') && Object.keys(snap.types).length === target.c.types.size && !snap.blobs, 'the worker gets the catalogue, storeys and grids, not the model');
  // in the worker (a reference import: it needs none of the readers the classes register on the page)
  const wdoc = new Doc(structuredClone(snap), { clientId: `w${who.clientId.slice(1)}`, user: who.user });
  wdoc.begin('Import IFC');
  const res = await importIFC(bytes, wdoc, { ...IFC, mode: 'reference', views: false });
  const { records, removed } = txRecords(wdoc);
  const meshes = records.filter((r) => r.rec.mesh?.pos);
  ok(records.length > 200 && meshes.length > 100 && !records.some((r) => r.coll === 'views'), `it sends back ${records.length} records, no plan views (the page makes them)`);
  ok(records.filter((r) => r.coll === 'elements' && !target.c.elements.has(r.rec.id)).every((r) => r.rec.id.slice(1, 4) === `w${who.clientId.slice(1, 3)}`), 'new ids carry the worker\'s tag (they cannot meet ids made on the page meanwhile)');
  ok(meshes.every((r) => Array.isArray(r.rec.mesh.pos) && r.rec.place.t.every((v) => v === Math.round(v))), 'imported meshes are plain lists of numbers, placed at a whole-millimetre corner');
  // on the page
  const before = target.c.elements.size, undo = target.undoStack.length;
  applyRecords(target, structuredClone(records), removed, 'Import IFC: arch-small.ifc', res.newLevels);
  const direct = newProject(who, { name: 'Direct' });
  work(direct);
  await importIFC(bytes, direct, { ...IFC, mode: 'reference' });
  const cats = (d) => { const c = {}; for (const e of d.elements()) c[e.cat] = (c[e.cat] || 0) + 1; return JSON.stringify(Object.entries(c).sort()); };
  const plans = (d) => [...d.c.views.values()].filter((x) => x.kind === 'plan').map((x) => `${d.level(x.levelId)?.name}/${x.sub}`).sort().join(',');
  ok(cats(target) === cats(direct) && plans(target) === plans(direct), `the project ends up as an import on the page would leave it, plan views of new storeys and all (${target.c.elements.size - before} elements added)`);
  ok(target.undoStack.length === undo + 1 && target.undo() === 'Import IFC: arch-small.ifc' && target.c.elements.size === before, 'the whole import is one undoable step');
  ok(target.redo() && target.c.elements.size > before && res.created.generic > 0, 'and redoes');
}

// ---------------------------------------------------------------- the page's way: the file's bytes as they are
// (a native import on the page once passed them through the action as base64, a copy of the file as text and
// another decoded from it, a character at a time: 100 MB ran out of memory and stopped the tab)
{
  const bytes = new Uint8Array(readFileSync(`${OUT}arch-small.ifc`));
  const coded = [];
  const { btoa, atob } = globalThis;
  globalThis.btoa = (s) => { coded.push(`btoa ${s.length}`); return btoa(s); };
  globalThis.atob = (s) => { coded.push(`atob ${s.length}`); return atob(s); };
  const doc = newProject(who, { name: 'Page', levels: [] });
  let res;
  try { res = await importOnPage(new File([bytes], 'arch-small.ifc'), doc, { mode: 'native', say() {} }); } finally { Object.assign(globalThis, { btoa, atob }); }
  ok(!!res && res.created.wall > 0 && doc.byCat('wall').length === res.created.wall && !coded.length, `a native import on the page reads the file's bytes as they are, with no copy of them as base64 (${res ? `${res.created.wall} walls` : 'not read'}${coded.length ? `; ${coded.join(', ')}` : ''})`);
  // a script still gives the action the bytes as base64
  const small = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('a.ifc','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'A \u00e9',$,$,$,$,$,$);\nENDSEC;\nEND-ISO-10303-21;\n`;
  const b64 = Buffer.from(small, 'utf8').toString('base64');
  const viaData = await actions.run('io.importIFC', { data: b64 }, { doc: newProject(who, { name: 'Data', levels: [] }) });
  ok(viaData.schema === 'IFC4', 'the action io.importIFC still takes a file\'s bytes as base64 (data)');
}

// ---------------------------------------------------------------- imported meshes keep their place
{
  const out = `${OUT}structure-small.ifc`;
  await writeIFC({ discipline: 'structure', mb: 0.5, out, seed: 7 });
  const bytes = new Uint8Array(readFileSync(out));
  const doc = newProject(who, { name: 'S', levels: [] });
  await importIFC(bytes, doc, { ...IFC, mode: 'reference' });
  const gens = doc.byCat('generic');
  const lowest = gens.every((e) => { const P = e.mesh.pos; let x = Infinity, y = Infinity, z = Infinity; for (let i = 0; i < P.length; i += 3) { x = Math.min(x, P[i]); y = Math.min(y, P[i + 1]); z = Math.min(z, P[i + 2]); } return Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5 && Math.abs(z) <= 0.5; });
  const hundredths = gens.every((e) => e.mesh.pos.every((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6));
  ok(gens.length > 0 && lowest && hundredths, `${gens.length} meshes are kept relative to their lowest corner, to a hundredth of a millimetre`);
}

// ---------------------------------------------------------------- .ifczip, IFC-XML and other files
{
  const ifc = `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n`;
  const z = await zip([{ name: 'Plumbing.ifc', blob: new Blob([ifc]) }]);
  const got = await ifcOf(new File([z], 'Tower_Plumbing.ifczip'));
  ok(got.file && got.file.name === 'Plumbing.ifc' && (await got.file.text()) === ifc, 'an .ifczip is opened and its .ifc read');
  ok(/IFC-XML/.test((await ifcOf(new File(['<ifcXML/>'], 'a.ifcxml'))).error || ''), 'an .ifcxml file is refused with what to do instead');
  ok((await ifcOf(new File([ifc], 'export (1).IFC.txt'))).file, 'an IFC file with an odd name is still read when it starts like one');
  ok(/not an IFC file/.test((await ifcOf(new File(['hello'], 'notes.txt'))).error || ''), 'other files are refused');
  ok(/out of memory/.test(failureText('RangeError: Array buffer allocation failed')), 'running out of memory is explained with what to do');
  const away = failureText('Failed to fetch dynamically imported module: https://a.example/src/ifc.js');
  ok(/Check the connection/.test(away) && !/example/.test(away), 'a part of the app that did not arrive is said without its address');
  ok(failureText('Line 3 ends too soon') === 'Line 3 ends too soon', 'and anything else as it is');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
