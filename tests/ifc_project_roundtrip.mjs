// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC as the project file (docs/IFC-PROJECT-FILE.md), in the open edition: Save writes IFC4 with what makes the
// project again (docs/IFC-PROJECT-FILE.md), and Open reads it back as the same project, every
// record as it was. Run on the sample project plus an element of each free class it lacks; stairs,
// railings, curtain walls, ceilings, sloped roofs, terrain and masses are checked by name. Also: a
// text longer than one property holds, what a plugin keeps in the file besides the records
// (files.projectExtra) going with it, a plain IFC file not
// taken for a project file, and an element whose record another program took out read back from
// its geometry.
//   node tests/ifc_project_roundtrip.mjs
process.env.OPENCUBE_TEST_EDITION = 'open';
await import('./harness.mjs');

const { app } = await import('../src/ctx.js');
const { Doc } = await import('../src/model/doc.js');
const { Regen } = await import('../src/geometry/regen.js');
const { saveShapes } = await import('../src/model/shapes.js');
const { projectFormats, projectExtras, categories } = await import('../src/kernel/api.js');
const { projectFile } = await import('../src/io/save.js');
const { LocalDocumentStore, memoryKV } = await import('../src/kernel/store.js');
const { readProjectFile, importIFC } = await import('../plugins/io-ifc-import/ifcImport.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { addLayout } = await import('../plugins/struct-framing/beamLayout.js');
const IP = await import('../plugins/families-runtime/inplace.js');
const { createGroup } = await import('../src/model/groups.js');
const { ensureEnvelopeKit } = await import('../plugins/profiles/profiles.js');
const { edgeRef } = await import('../plugins/arch-slabs/edgeProfile.js');
const { loadFamilyInto } = await import('../plugins/families-runtime/eval.js');
const { makeTemplate } = await import('../plugins/families-runtime/templates.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const who = { clientId: 'ifcp01', user: 'Round Trip' };
const enc = (s) => new TextEncoder().encode(s);

// ---------------------------------------------------------------- the project
const doc = buildSampleProject(who);
app.doc = doc;
const L1 = doc.levels()[0], L2 = doc.levels()[1];
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan');
const wall = doc.byCat('wall')[0], stair = doc.byCat('stair')[0];
const typeOf = (cat, pick = () => true) => doc.typesOf(cat).find(pick);
doc.run('Every class', () => {
  let x = 60000;
  const at = () => { x += 4000; return [x, -20000]; };
  // what the project file's specification names
  doc.addEl({ cat: 'wall', typeId: typeOf('wall', (t) => t.curtain).id, a: [0, -30000], b: [9000, -30000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
  doc.addEl({ cat: 'roof', typeId: doc.defaultType('roof').id, levelId: L2.id, baseOffset: 0, slopes: [30, null, 30, null], boundary: [[0, -45000], [10000, -45000], [10000, -38000], [0, -38000]], holes: [] });
  const pts = [];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) pts.push([-60000 + i * 5000, -60000 + j * 5000, (i * j * 37) % 900]);
  doc.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: L1.id, points: pts });
  doc.addEl({ cat: 'mass', levelId: L1.id, name: 'Block', gen: { type: 'box', c: [-30000, -80000], L: 20000, W: 12000 }, floors: 4, fn: 'office' });
  // the free classes the sample lacks
  doc.addEl({ cat: 'ramp', typeId: 'rp-c12', baseLevel: L1.id, baseOffset: 0, topLevel: null, height: 600, runs: [{ a: [0, -10000], b: [7200, -10000] }] });
  doc.addEl({ cat: 'shaft', baseLevel: L1.id, baseOffset: -1000, topLevel: null, topOffset: 0, height: 9000, boundary: [[20000, -12000], [21000, -12000], [21000, -11000], [20000, -11000]] });
  doc.addEl({ cat: 'conduit', typeId: 'cdt-emt', levelId: L1.id, a: [0, -14000], b: [4000, -14000], offA: 2900, offB: 2900, d: 25 });
  if (doc.type('sp-pendent')) doc.addEl({ cat: 'sprinkler', typeId: 'sp-pendent', levelId: L1.id, p: [2000, -16000], rot: 0, offset: 2670 });
  doc.addEl({ cat: 'opening', hostId: wall.id, t: 600, w: 600, h: 1000, sill: 1200 });
  if (doc.type('mt-arial300')) doc.addEl({ cat: 'modeltext', typeId: 'mt-arial300', text: 'ENTRY', levelId: L1.id, p: [0, -18000], offset: 2400, orient: 'upright', mat: 'm-alum' });
  // the library's classes (their types come with what places them: an import, the library): a type of each
  for (const cat of ['casework', 'furnitureSys', 'specialtyEquip', 'siteEl', 'planting', 'entourage', 'parking', 'acolumn']) {
    const t = typeOf(cat) || doc.add('types', { id: doc.newId('t'), cat, family: `Test ${cat}`, name: '600 x 600', shape: 'box', w: 600, d: 600, h: 900, mat: 'm-wood' });
    doc.addEl({ cat, typeId: t.id, levelId: L1.id, p: at(), rot: 0 });
  }
  doc.addEl({ cat: 'roomSep', levelId: L1.id, a: [0, -24000], b: [6000, -24000] });
  doc.addEl({ cat: 'clipZone', name: 'Zone 1', a: [0, 0], b: [20000, 15000], z0: 0, z1: 4000 });
  doc.addEl({ cat: 'cadLink', name: 'site.dxf', levelId: L1.id, entities: [{ t: 'line', a: [0, 0], b: [5000, 0], layer: '0' }, { t: 'line', a: [5000, 0], b: [5000, 3000], layer: '0' }], offset: [0, -50000], scale: 1, rot: 0, color: '#7d8a99' });
  // a PDF placed in a plan (the file itself kept in the project, as Import PDF keeps it; a stand-in here)
  const fid = doc.add('files', { kind: 'pdf', name: 'site.pdf', size: 8, data: 'JVBERi0xLjQK' }).id;
  doc.addEl({ cat: 'pdf', name: 'site.pdf', fileId: fid, page: 1, w: 595, h: 842, scale: 35.28, levelId: L1.id, p: [5000, -60000], rot: 0, offset: 0 });
  ensureEnvelopeKit(doc);
  const slab = doc.byCat('floor')[0];
  if (slab && doc.type('ep-upstand')) doc.addEl({ cat: 'slabEdge', typeId: 'ep-upstand', hostId: slab.id, edges: [edgeRef(slab, -1, 0)] });
  addLayout(doc, { levelId: L2.id, boundary: [[30000, -30000], [36000, -30000], [36000, -24000], [30000, -24000]] });
  const desk = IP.createInPlace(doc, { category: 'casework', name: 'Reception Desk', levelId: L1.id });
  IP.addForm(doc, desk.id, { kind: 'box', name: 'Top', x: '0', y: '0', z: '0', w: '1800', d: '600', h: '900', visible: '' });
  doc.addEl({ cat: 'modelLine', levelId: L1.id, a: [0, -3000], b: [5000, -3000], lineStyle: 'ls-hidden' });
  doc.addEl({ cat: 'refplane', a: [0, 0], b: [10000, 0], name: 'A' });
  doc.addEl({ cat: 'spot', viewId: plan.id, p: [3000, 3000], prefix: 'FFL' });
  doc.addEl({ cat: 'slope', viewId: plan.id, p: [5000, 3000] });
  doc.addEl({ cat: 'coord', viewId: plan.id, p: [7000, 3000], elev: true });
  doc.addEl({ cat: 'dline', viewId: plan.id, a: [0, -2000], b: [5000, -2000], lineStyle: 'ls-red' });
  doc.addEl({ cat: 'region', viewId: plan.id, boundary: [[4000, 9000], [5000, 9000], [5000, 9800], [4000, 9800]] });
  doc.addEl({ cat: 'symbol', viewId: plan.id, kind: 'break', a: [6000, 9000], b: [7000, 9000] });
  doc.addEl({ cat: 'keynote', viewId: plan.id, hostId: wall.id, p: [2000, 1500], show: 'keytext', size: 2.5, leaders: [{ end: [-2000, -1500], elbow: [-600, -100] }] });
  if (stair) doc.addEl({ cat: 'riserNum', viewId: plan.id, hostId: stair.id, start: 1, size: 2 });
  doc.addEl({ cat: 'fillLegend', viewId: plan.id, p: [12000, 5000], showCount: true });
  // a text longer than one property of the file holds, with characters it escapes
  doc.addEl({ cat: 'text', viewId: plan.id, p: [0, 20000], text: `${'Ab\'\\ '.repeat(26000)}é ✓ 𝄞 end` });
});
// objects: a table with a formula (as a file from an edition with formula editing has it), one placed,
// and a door, none placed
let tableTypes, doorTypes;
doc.run('Objects', () => {
  const table = makeTemplate('furniture');
  table.params.find((p) => p.name === 'Leg Size').formula = 'max(40, Width / 20)';
  tableTypes = loadFamilyInto(doc, table);
  doorTypes = loadFamilyInto(doc, makeTemplate('door'));
  doc.addEl({ cat: 'furniture', typeId: tableTypes[0], levelId: L1.id, p: [80000, -30000], rot: 0 });
});
// a model group of two columns
app.regen = new Regen(doc);
doc.run('Create Group', () => createGroup(doc.byCat('column').slice(0, 2).map((e) => e.id), { name: 'Pair', levelId: L1.id }, doc));
// imported geometry (generic), as an IFC file read wholly as reference geometry gives it
{
  const src = buildSampleProject({ clientId: 'ifcp02', user: 'Other' });
  const furniture = new Set(src.byCat('furniture').slice(0, 2).map((e) => e.id));
  src.run('Only two', () => { for (const e of [...src.elements()]) if (!furniture.has(e.id) && e.cat !== 'level') src.remove('elements', e.id); });
  await importIFC(enc(exportIFC(src, new Regen(src), {})), doc, { mode: 'reference' });
}
const regen = new Regen(doc);
app.regen = regen;
const classesOf = (d) => [...new Set([...d.elements()].map((e) => e.cat))].sort();

// what a plugin keeps in the file besides the records (files.projectExtra): here notes of a test's
// own, longer than one property holds
const store = new LocalDocumentStore(memoryKV());
const NOTES = { notes: ['first', `${'long '.repeat(30000)}end`] };
let readBack = null;
projectExtras.register('test-notes', { write: async () => NOTES, read: async (data) => { readBack = data; } });
const extras = {};
for (const [id, x] of projectExtras.entries()) { const data = await x.write(doc, { store }); if (data !== undefined) extras[id] = data; }

// ---------------------------------------------------------------- Save: the IFC project file
ok(projectFile() === 'ifc' && projectFormats.get('ifc')?.ext === '.ifc', 'the open edition saves projects as IFC (its manifest: "kernel": { "projectFile": "ifc" })');
const json2 = doc.toJSON({ shapes: saveShapes(doc, regen) });
const text = await projectFormats.get('ifc').write(doc, regen, { json: json2, extras });
ok(/^ISO-10303-21;/.test(text) && /FILE_SCHEMA\(\('IFC4'\)\);/.test(text), `an IFC4 file (${(text.length / 1024 / 1024).toFixed(1)} MB)`);
ok(/IFCWALL\(|IFCWALLSTANDARDCASE\(/.test(text) && /IFCSTAIR\(/.test(text) && /'openCUBE_Element'/.test(text) && /'openCUBE_Project'/.test(text), 'other IFC tools see the model; the records are in openCUBE_Element and openCUBE_Project');
ok(/'(Record|Data)Parts'/.test(text), 'a text longer than one property holds is written in parts');
// objects as IFC types
const typeLines = (cls) => text.split('\n').filter((l) => l.includes(`=${cls}(`));
const famName = (id) => doc.type(id).family;
ok(typeLines('IFCFURNITURETYPE').some((l) => l.includes(`'${famName(tableTypes[0])}'`)) && typeLines('IFCDOORTYPE').filter((l) => l.includes(`'${famName(doorTypes[0])}'`)).length === doorTypes.length,
  'objects are stored as IFC types: one for each type made from one, placed or not');
ok((text.match(/'openCUBE_Object'/g) || []).length === tableTypes.length + doorTypes.length && (text.match(/'openCUBE_ObjectProperties'/g) || []).length === tableTypes.length + doorTypes.length,
  'each carries the object\'s properties with its values (openCUBE_ObjectProperties) and names its object (openCUBE_Object)');
const deps = text.split('\n').filter((l) => /=IFCPROPERTYDEPENDENCYRELATIONSHIP\('Leg Size',\$,#\d+,#\d+,'max\(40, Width \/ 20\)'\);/.test(l));
ok(deps.length === tableTypes.length, `a formula is an IfcPropertyDependencyRelationship from the property it uses, with the formula as its Expression (${deps.length})`);
ok(/IFCPROPERTYSINGLEVALUE\('Leg Size',\$,IFCLENGTHMEASURE\(60\.\),\$\)/.test(text), 'and the property it makes has the value it gives');

// the file is valid IFC4 (ifcopenshell, where IFC_PYTHON names a Python that has it)
const PY = (await import('./support.mjs')).ifcPython();
if (PY) {
  const { spawnSync } = await import('node:child_process');
  const fsx = await import('node:fs');
  const out = new URL('out/', import.meta.url);
  fsx.mkdirSync(out, { recursive: true });
  const file = new URL('project_file.ifc', out);
  fsx.writeFileSync(file, text);
  const r = spawnSync(PY, ['-I', new URL('validate_ifc.py', import.meta.url).pathname, file.pathname], { encoding: 'utf8', timeout: 600000 });
  for (const l of `${r.stdout}`.split('\n').filter((x) => /^(Validation|Products|GlobalIds|RESULT)/.test(x))) console.log(`  ${l}`);
  ok(r.status === 0, 'ifcopenshell validates the IFC project file');
} else console.log('  (validation skipped: IFC_PYTHON not set)');

// ---------------------------------------------------------------- Open: the same project
const back = await readProjectFile(enc(text));
ok(back?.json, 'Open recognises the IFC project file');
ok(JSON.stringify(back.json) === JSON.stringify(json2), `every record comes back as it was (${Object.keys(json2.elements).length} elements and the rest of the project)`);
ok(back.foreign.size === 0, 'nothing the file holds is taken for something another program added');
ok(Object.keys(back.json.families).length === doc.c.families.size && JSON.stringify(back.json.families[doc.type(tableTypes[0]).familyId]) === JSON.stringify(json2.families[doc.type(tableTypes[0]).familyId]), 'objects come back from their IFC types as they were, formulas and all');
const doc2 = new Doc(back.json, { clientId: 'ifcp03', user: 'Reader' });
const regen2 = new Regen(doc2);
ok(classesOf(doc2).join() === classesOf(doc).join(), `every class comes back (${classesOf(doc2).length}: ${classesOf(doc2).join(', ')})`);
const lost = [...doc.elements()].filter((e) => !!regen.get(e.id) !== !!regen2.get(e.id)).map((e) => e.cat);
ok(!lost.length, `every element is worked out as it was${lost.length ? ` (not: ${[...new Set(lost)].join(', ')})` : ''}`);
const named = { stair: 'stairs', railing: 'railings', wall: 'curtain walls', ceiling: 'ceilings', roof: 'sloped roofs', topo: 'terrain', mass: 'masses' };
for (const [cat, label] of Object.entries(named)) {
  const pick = (d) => [...d.elements()].filter((e) => e.cat === cat && (cat !== 'wall' || d.type(e.typeId)?.curtain) && (cat !== 'roof' || (e.slopes || []).some((s) => s)));
  const a = pick(doc), b = pick(doc2);
  ok(a.length > 0 && a.length === b.length && b.every((e) => doc2.el(e.id) && regen2.get(e.id) && doc2.el(e.id).cat === cat), `${label} come back as themselves (${b.length}), worked out`);
}
const free = categories.entries().map(([c]) => c);
const missing = free.filter((c) => !classesOf(doc).includes(c));
// (view markers are drawn from the views, and profiles are types: neither is an element's class)
ok(missing.every((c) => c === 'viewMarker' || c === 'profile'), `every class of the open edition that has elements is in the project${missing.length ? ` (not elements: ${missing.join(', ')})` : ''}`);
const longText = doc2.byCat('text').find((e) => e.text?.endsWith('end'));
ok(longText && longText.text === doc.byCat('text').find((e) => e.text?.endsWith('end')).text, 'the long text comes back whole, its escaped characters too');

// what a plugin keeps in the file goes with it
const store2 = new LocalDocumentStore(memoryKV());
for (const [id, data] of Object.entries(back.extras)) await projectExtras.get(id)?.read(data, doc2, { store: store2 });
ok(Object.keys(extras).includes('test-notes') && JSON.stringify(readBack) === JSON.stringify(NOTES), `what a plugin keeps in the file besides the records goes with it, whole (${JSON.stringify(readBack)?.length} characters)`);

// ---------------------------------------------------------------- not a project file
const plain = exportIFC(doc, regen, {});
ok((await readProjectFile(enc(plain))) === null, 'an IFC file that is not a project file is not taken for one (Open imports it, as before)');

// ---------------------------------------------------------------- the names of layer sets
// (a type's layer set is named by its family and its name, or by its name alone when it has no family)
{
  const used = new Set([...doc.c.elements.values()].map((e) => e.typeId));
  const layered = [...doc.c.types.values()].filter((t) => ['wall', 'floor', 'roof', 'ceiling'].includes(t.cat) && t.layers?.length && t.family && used.has(t.id) && !t.name.includes("'"));
  const setsOf = (ifc) => ifc.match(/=IFCMATERIALLAYERSET\(.*\);/g) || [];
  const named = setsOf(plain);
  for (const t of layered) { const { family, ...rest } = t; doc.c.types.set(t.id, rest); }
  const bare = setsOf(exportIFC(doc, new Regen(doc), {}));
  for (const t of layered) doc.c.types.set(t.id, t);
  ok(layered.length >= 4 && layered.every((t) => named.some((l) => l.includes(`'${t.family}:${t.name}'`)) && bare.some((l) => l.includes(`'${t.name}'`)))
    && !bare.some((l) => /'undefined:/.test(l)),
    `a layer set is named "family:type", or "type" when the type has no family, never "undefined:type" (${layered.length} types of walls, floors, roofs and ceilings)`);
}

// ---------------------------------------------------------------- what another program changed
// (a wall whose sets another program took out: its record is gone, so it is read from its geometry)
{
  const gidLine = text.split('\n').find((l) => /=IFCWALL(STANDARDCASE)?\(/.test(l) && !/'Curtain/.test(l));
  const wallRef = gidLine.slice(0, gidLine.indexOf('='));
  // (the wall is taken out of every set's relationship, those it shares with other walls too; one left with nothing goes)
  const edited = text.split('\n').flatMap((l) => {
    const objects = /IFCRELDEFINESBYPROPERTIES\(/.test(l) && l.match(/\((#\d+(?:,#\d+)*)\)/);
    if (!objects) return [l];
    const left = objects[1].split(',').filter((ref) => ref !== wallRef);
    return left.length ? [l.replace(objects[0], `(${left.join(',')})`)] : [];
  }).join('\n');
  const r = await readProjectFile(enc(edited));
  ok(r && r.foreign.size === 1, 'a wall another program left without the app\'s sets is taken for something it added');
  const d = new Doc(r.json, { clientId: 'ifcp04', user: 'Reader' });
  const walls = d.byCat('wall').length;
  const res = await importIFC(enc(edited), d, { only: r.foreign });
  ok(walls === doc.byCat('wall').length - 1 && d.byCat('wall').length === walls + 1, 'it is read from its geometry, as a wall; its old record is not kept');
  const made = Object.entries(res.created).filter(([k]) => !k.startsWith('type:') && k !== 'level' && k !== 'wall' && res.created[k]);
  ok(!made.length, `nothing else is read again${made.length ? ` (${made.map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
