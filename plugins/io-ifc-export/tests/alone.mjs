// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The IFC export as a plugin: what it adds (the writer behind the Export IFC command, and its File
// menu entry), what stays without it (the passes the classes register, the values a pass writes
// with), and that loading it again brings it back; and an object saved in an IFC project file while the
// plugin of its class is not loaded.
// node plugins/io-ifc-export/tests/alone.mjs
import { dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const V = await import('../../../src/io/ifcValues.js');
const { IFC_PASSES } = await import('../../../src/io/ifcPasses.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { exportIFC } = await import('../ifc.js');
const { newProject } = await import('../../../src/model/template.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
// the passes the plugins bring, whatever the edition has (walls' in every edition)
const PLUGIN_PASSES = reg.ifcExport.keys().filter((k) => !IFC_PASSES.some(([key]) => key === k));

const doc = buildSampleProject({ clientId: 'ifcx01', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
app.identity = { user: 'Tester' };
const said = [];
app.ui = { toast: (t) => said.push(t), closeMenus() {} };

// what the command saves: the file's name and its text (the page's download link, stood in for while it runs)
const saved = [];
const blobs = new Map();
URL.createObjectURL = (blob) => { const url = `blob:test-${blobs.size}`; blobs.set(url, blob); return url; };
URL.revokeObjectURL = () => {};
const page = { createElement: () => ({ click() { saved.push({ name: this.download, blob: blobs.get(this.href) }); }, remove() {} }), body: { append() {} } };
// (run without the command, the registry says so on the console: not what is looked at here)
const run = async (id, ...args) => { const warn = console.warn; console.warn = () => {}; globalThis.document = page; try { await commands.run(id, ...args); await new Promise((r) => setTimeout(r, 20)); } finally { delete globalThis.document; console.warn = warn; } };

const entry = () => reg.fileMenu.all().find((e) => e.command === 'exportIFC');
const all = () => commands.get('exportIFC')?.path === 'File > Export' && entry()?.order === 100 && entry().label === 'IFC (IFC4 Reference View)';
const none = () => !commands.get('exportIFC') && !entry();
// how many of each entity a file holds
const census = (text) => { const m = {}; for (const [, type] of text.matchAll(/^#\d+=([A-Z0-9]+)\(/gm)) m[type] = (m[type] || 0) + 1; return m; };
const guids = (text) => [...text.matchAll(/^#\d+=IFC[A-Z0-9]+\('([0-9A-Za-z_$]{22})',/gm)].map((m) => m[1]);
// (a saved project says which plugins wrote it: that list is what changes)
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

// ------------------------------------------------ with the plugin
const stats = {};
const text = exportIFC(doc, regen, { stats });
const had = census(text);
{
  ok(all(), 'Export IFC is a command, and in the File menu where it was (IFC4 Reference View, at 100)');
  ok(text.startsWith('ISO-10303-21;') && text.trimEnd().endsWith('END-ISO-10303-21;') && /FILE_SCHEMA\(\('IFC4'\)\)/.test(text) && had.IFCPROJECT === 1 && had.IFCSITE === 1 && had.IFCBUILDING === 1 && had.IFCBUILDINGSTOREY === doc.levels().length,
    `the file is IFC4: a project, a site, a building and its ${doc.levels().length} storeys`);
  const walls = (had.IFCWALL || 0) + (had.IFCWALLSTANDARDCASE || 0);
  ok(walls === doc.byCat('wall').length && had.IFCDOOR === doc.byCat('door').length && had.IFCWINDOW === doc.byCat('window').length && had.IFCSPACE >= doc.byCat('room').length && had.IFCCOLUMN > 0 && had.IFCBEAM > 0 && had.IFCSTAIR > 0,
    `what the classes' passes write is in it: ${walls} walls, ${had.IFCDOOR} doors, ${had.IFCWINDOW} windows, columns, beams, a stair, the rooms as spaces`);
  const total = Object.values(stats.counts).reduce((s, n) => s + n, 0);
  ok(total > 100 && Object.keys(stats.counts).length > 5, `it counts what it wrote (${total} elements of ${Object.keys(stats.counts).length} kinds)`);
  const again = exportIFC(doc, regen, {});
  const g = guids(text);
  ok(g.length > 200 && new Set(g).size === g.length && g.join() === guids(again).join(), `every GlobalId is its own, and the same when the project is exported again (${g.length})`);
  // the passes are the classes' own: the core's (the legacy plugin registers them) and the plugins'
  ok(IFC_PASSES.every(([key]) => reg.ifcExport.has(key)) && PLUGIN_PASSES.includes('walls') && PLUGIN_PASSES.every((key) => reg.ifcExport.has(key)) && reg.ifcExport.keys().length > IFC_PASSES.length + 5 && reg.ifcElements.keys().length > 0,
    `the writer runs ${reg.ifcExport.keys().length} passes, ${IFC_PASSES.length} of them the core's, and ${reg.ifcElements.keys().length} classes are written one element at a time`);
  // the values a pass writes with are the core's
  const guidA = V.ifcGuid('a');
ok(guidA.length === 22 && guidA === V.ifcGuid('a') && V.ifcGuid('a') !== V.ifcGuid('b') && V.real(1) === '1.' && V.real(0.125) === '0.125' && V.E('AREA').enumv === 'AREA' && V.I(3).int === 3
    && V.label('x').typed === 'IFCLABEL' && V.ident('x').typed === 'IFCIDENTIFIER' && V.bool(1).v === true, 'the values a pass hands the writer, and the GlobalId of an element, come from the core');
  await run('exportIFC');
  const out = saved[0] && await saved[0].blob.text();
  ok(saved.length === 1 && saved[0].name === `${doc.info.name}.ifc` && out.startsWith('ISO-10303-21;') && JSON.stringify(census(out)) !== '{}' && /^IFC4 exported \(\d+ entities\) in \d+ ms\.$/.test(said.at(-1)),
    `the command saves the file under the project's name and says what it wrote ("${said.at(-1)}")`);
}

// ------------------------------------------------ where the project is
// (as a plugin says it, project.location: the site's latitude and longitude in degrees, minutes, seconds and
// millionths of a second, each within its range; true north, 30 degrees clockwise from up, as the direction
// the model's context gives it)
{
  const here = newProject({ clientId: 'ifcx02', user: 'Tester' });
  const off = reg.projectLocations.add((d) => (d === here ? { lat: 51.5, lon: -0.12, elevation: 20, north: 30 } : null));
  let text = '';
  try { text = exportIFC(here, new Regen(here), {}); } finally { off(); }
  const line = (re) => text.split('\n').find((l) => re.test(l)) || '';
  const angles = [...line(/=IFCSITE\(/).matchAll(/\((-?\d+),(-?\d+),(-?\d+),(-?\d+)\)/g)].map((m) => m.slice(1).join());
  const ctx = line(/=IFCGEOMETRICREPRESENTATIONCONTEXT\(/);
  const north = line(new RegExp(`^${ctx.match(/,(#\d+)\);$/)?.[1]}=`));
  ok(angles.join(' / ') === '51,30,0,0 / 0,-7,-12,0' && /IFCDIRECTION\(\(0\.5,0\.86603\)\)/.test(north),
    `the site is where the project is, and true north as it is set (${angles.join(' / ')}; ${north.replace(/^#\d+=/, '')})`);
}

// ------------------------------------------------ without it
const kept = project();
await plugins.deactivate('io-ifc-export');
{
  ok(none(), 'without the plugin: no command, no File menu entry');
  ok(project() === kept, 'the project is as it was (the plugin keeps nothing in it)');
  ok(IFC_PASSES.every(([key]) => reg.ifcExport.has(key)) && PLUGIN_PASSES.every((key) => reg.ifcExport.has(key)) && reg.ifcElements.keys().length > 0, 'the classes still register what they write: the passes are there for a writer');
  const n = saved.length;
  await run('exportIFC');
  ok(saved.length === n, 'and nothing is saved');
}

// ------------------------------------------------ and back
await plugins.activate(['io-ifc-export']);
await run('exportIFC');
ok(all() && saved.length === 2 && JSON.stringify(census(await saved[1].blob.text())) === JSON.stringify(census(await saved[0].blob.text())), 'loaded again, it is all back: the command saves the same file');

// ------------------------------------------------ an object whose class's plugin is not loaded
// (a furniture object, saved as an IFC project file while the plugin that gives furniture its IFC type is
// not loaded: its types are not written as IFC types, and the object goes with the project's data)
{
  const { makeTemplate } = await import('../../families-runtime/templates.js');
  const { loadFamilyInto } = await import('../../families-runtime/eval.js');
  const { readProjectFile } = await import('../../io-ifc-import/ifcImport.js');
  const here = newProject({ clientId: 'ifcx03', user: 'Tester' });
  here.run('Object', () => loadFamilyInto(here, makeTemplate('furniture')));
  const fam = [...here.c.families.values()][0];
  const gone = [...dependants('arch-components'), 'arch-components'];
  for (const id of gone) await plugins.deactivate(id);
  let text = '', threw = '';
  try { text = await reg.projectFormats.get('ifc').write(here, new Regen(here), { json: here.toJSON(), extras: {} }); } catch (err) { threw = err.message; }
  const back = text ? await readProjectFile(new TextEncoder().encode(text)) : null;
  await plugins.activate(gone.slice().reverse());
  ok(!threw && !/=IFCFURNITURETYPE\(/.test(text) && JSON.stringify(back?.json.families?.[fam.id]) === JSON.stringify(here.toJSON().families[fam.id]),
    `Save writes the project file, the object's types not as IFC types, and the object comes back with the project${threw ? ` (it threw: ${threw})` : ''}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
