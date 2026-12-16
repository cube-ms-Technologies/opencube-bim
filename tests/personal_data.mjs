// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the files the app writes carry about the person who made them: node tests/personal_data.mjs
//
//   project file  the name given at the first start is the project's author (Project Details) and the
//                 file says it once; cleared, the file does not name anyone
//   IFC           the header's author and the file's owner are the project's author, not the name the
//                 app was started with; cleared, the IFC file names no one either
//   PDF           a view's PDF names the project's author too, and no one when it is cleared
//   ids           the app keeps no id for the person: the one the ids of new records start with is
//                 made afresh each time the app starts (src/app.ts; README, Privacy)
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const count = (s, t) => s.split(t).length - 1;

const doc = newProject({ clientId: 'zq9x7k', user: 'Priya Raman' });
const L = doc.levels()[0].id;
doc.run('Wall', () => doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, levelId: L, a: [0, 0], b: [5000, 0], height: 3000 }));

const json = JSON.stringify(doc.toJSON());
ok(doc.meta('info')?.author === 'Priya Raman' && count(json, 'Priya') === 1, `the project file names its author once, in Project Details (${count(json, 'Priya')})`);
const ifc = String(exportIFC(doc, new Regen(doc), { fileName: 'x.ifc' }));
const header = /FILE_NAME\(([^\n]*)\);/.exec(ifc)?.[1] || '';
ok(/\('Priya Raman'\)/.test(header), `the IFC header's author is the project's author (${header.slice(0, 80)})`);
ok(/IFCPERSON\([^)]*'Priya Raman'/.test(ifc), 'and so is the file\'s owner');

// a view as a PDF (Print > PDF): its Author is the project's, not the name the app was started with
const { app: ctx } = await import('../src/ctx.js');
ctx.doc = doc; ctx.regen = new Regen(doc); ctx.identity = { clientId: 'zq9x7k', user: 'Sam Started' };
const { viewPDF } = await import('../plugins/print-view/viewPdf.js');
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan');
const pdfAuthor = async () => /\/Author \(([^)]*)\)/.exec(new TextDecoder('latin1').decode(await viewPDF(plan.id)))?.[1];
const pdf1 = await pdfAuthor();
ok(pdf1 === 'Priya Raman', `a view's PDF names the project's author as its Author, not the name the app was started with (${pdf1})`);

doc.run('Leave out', () => doc.patch('meta', 'info', { author: '' }));
const json2 = JSON.stringify(doc.toJSON());
const ifc2 = String(exportIFC(doc, new Regen(doc), { fileName: 'x.ifc' }));
ok(!count(json2, 'Priya') && !count(ifc2, 'Priya'), `with the author left empty, neither file names anyone (${count(json2, 'Priya')}, ${count(ifc2, 'Priya')})`);
ok(/IFCPERSON\([^)]*'Unknown'/.test(ifc2), 'the IFC file\'s owner is then Unknown (IFC has a person carry a name or an identification)');
const pdf2 = await pdfAuthor();
ok(pdf2 === '', `and the PDF's Author is then empty (${JSON.stringify(pdf2)})`);

// the app's start: the id it keeps for the person is gone, and each start makes its own
const { readFileSync } = await import('node:fs');
const app = readFileSync(new URL('../src/app.ts', import.meta.url), 'utf8');
const body = /function identity\([\s\S]*?\n\}/.exec(app)?.[0] || '';
ok(/getRandomValues/.test(body) && !/prefs\.clientId\s*=/.test(body) && /delete prefs\.clientId/.test(body), 'the app makes an id at each start, keeps none in its settings, and drops one an earlier version kept');

if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log('\nALL PASS');
