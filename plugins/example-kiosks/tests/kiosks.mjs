// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The example plugin (plugins/example-kiosks), started as an edition would start it, though no edition
// lists it: node plugins/example-kiosks/tests/kiosks.mjs
//
//   apart       no edition loads it, and its plugin.json says what its index.ts says
//   brings      its class, properties, type settings, schedule column, command, tool, ribbon button
//               and actions are there once it starts, and a new project has its type and material
//   actions     kiosks.add adds a kiosk in one undo step and returns plain data; bad input is refused;
//               kiosks.count counts; in a project made before the plugin started, the type comes too
//   geometry    a kiosk's geometry and 3D parts (with and without a canopy), and none where its
//               storey is gone; it moves by its point and rises by its offset
//   drawing     a plan draws it cut, with its canopy dashed; its schedule lists it
//   ifc         it is written to IFC as an IfcBuildingElementProxy (and the file validated where a
//               Python with ifcopenshell is found: tests/support.mjs)
//   tool        its command starts Place Kiosk, which adds a kiosk where it is clicked
//   unloaded    every contribution point is as it was before it started
//   the docs    the plugin in docs/PLUGINS.md (Types) runs as it is written there
import { EDITION, ROOT, list, locate } from '../../../tests/harness.mjs';
import { ifcPython } from '../../../tests/support.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const reg = await import('../../../src/kernel/api.js');
const { commands } = await import('../../../src/kernel/commands.js');
const { actions, ActionError } = await import('../../../src/kernel/actions.js');
const { TABS } = await import('../../../src/ui/ribbon.js');
const { CATS, newProject, planView, scheduleView, moveElements, raiseElements } = await import('../../../src/plugin/model.js');
const { Regen, partsFor } = await import('../../../src/plugin/geometry.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { INSTANCE, FIELD_DEFS, typeParams } = await import('../../../src/model/params.js');
const { kioskGeometry } = await import('../kiosk.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ID = 'example-kiosks';
const who = { clientId: 'kiosk1', user: 'Kiosk Test' };
const plain = (v) => JSON.stringify(JSON.parse(JSON.stringify(v))) === JSON.stringify(v);
const refused = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

// what is registered, point by point (as tests/plugins_each.mjs counts it)
const points = Object.values(reg).filter((v) => v && typeof v === 'object' && typeof v.name === 'string' && typeof v.size === 'number');
const footprint = () => ({ ...Object.fromEntries(points.map((p) => [p.name, p.size])), commands: commands.all().length, actions: actions.list().length });
const differ = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]).map((k) => `${k} ${a[k]} -> ${b[k]}`);

// the app's state, as the app keeps it, on a project
const open = (doc) => {
  app.doc = doc; app.regen = new Regen(doc); app.selection = new Set();
  doc.bus.on('change', ({ changes }) => app.regen.invalidate(changes)); // (as the app does)
  actions.setContext(() => ({ app, doc, regen: app.regen }));
  return doc;
};
let started = null;
app.ui = { toast() {}, closeMenus() {}, setTool(t) { app.tool = t; }, setSelection() {}, setPrompt() {}, refreshRibbon() {}, toolType: () => null, startTool: (id) => { started = id; } };

// ---------------------------------------------------------------- apart
const editions = list('editions').filter((n) => n.endsWith('.json')).map((n) => JSON.parse(fs.readFileSync(locate(`editions/${n}`), 'utf8')));
ok(!plugins.isActive(ID) && !EDITION.plugins.includes(ID) && editions.every((e) => !e.plugins.includes(ID)), `no edition lists it (${editions.map((e) => e.id).join(', ')}), so the app does not load it`);
const def = (await import('../index.js')).default;
const manifest = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));
ok(['id', 'version', 'schemaVersion', 'requires', 'optional'].every((k) => JSON.stringify(def[k]) === JSON.stringify(manifest[k])), 'its plugin.json says what its index.ts says: id, version, schemaVersion, requires and optional');

const before = footprint();
const older = newProject(who, { name: 'Made before kiosks' }); // (a project made while the plugin was not loaded)
plugins.register(def);
await plugins.activate([ID]);

// ---------------------------------------------------------------- brings
{
  const arch = TABS.find(([id]) => id === 'architecture');
  ok(plugins.isActive(ID) && CATS.kiosk?.plugin === ID && reg.categories.get('kiosk')?.typed && CATS.kiosk.moves === 'point','it starts, and brings the class Kiosks, typed, moved by its point');
  ok(INSTANCE.kiosk?.map((p) => p.key).slice(0, 6).join() === 'levelId,offset,rot,side,mark,comments' && typeParams({ cat: 'kiosk' }, null).some((p) => p.key === 'roofed') && FIELD_DEFS.kioskSide,
    'its Properties (its own first: other plugins may add theirs to every class), its Type Settings (with Canopy) and its schedule column Side');
  ok(commands.get('kiosk')?.creates === 'kiosk' && reg.tools.has('kiosk') && arch?.[2].some(([title, items]) => title === 'Kiosks' && items.flat().includes('kiosk')),
    'the command Kiosk, the tool it starts, and its button on the Architecture tab');
  ok(['kiosks.add', 'kiosks.count'].every((id) => actions.list().some((a) => a.id === id && a.plugin === ID)), 'its two actions, kiosks.add and kiosks.count');
}

// ---------------------------------------------------------------- actions
const doc = open(newProject(who, { name: 'Kiosks' }));
const [L1, L2] = doc.levels();
let kiosk;
{
  ok(doc.type('kt-std')?.cat === 'kiosk' && doc.c.materials.has('m-kiosk') && doc.defaultType('kiosk')?.id === 'kt-std', 'a new project has the kiosk type and its material, and the type is the default');
  const steps = doc.undoStack.length;
  const input = await actions.get('kiosks.add').example({ app, doc, regen: app.regen });
  const r = await actions.run('kiosks.add', input);
  kiosk = doc.el(r.id);
  ok(plain(r) && kiosk?.cat === 'kiosk' && kiosk.levelId === L1.id && kiosk.side === 2400 && doc.undoStack.length === steps + 1, 'kiosks.add, with its example input, adds a kiosk, returns plain data, and is one undo step');
  const e1 = await refused(() => actions.run('kiosks.add', { storey: L1.id, x: 0, y: 0, side: 100 }));
  const e2 = await refused(() => actions.run('kiosks.add', { storey: 'nowhere', x: 0, y: 0 }));
  ok(e1 instanceof ActionError && e1.code === 'input' && /side/.test(e1.message) && e2 && /no storey/.test(e2.message) && doc.byCat('kiosk').length === 1,
    'a side under its schema\'s minimum, and a storey that is not there, are refused and add nothing');
  await actions.run('kiosks.add', { storey: L2.id, x: 6000, y: 0, rotation: 45 });
  const all = await actions.run('kiosks.count', {}), one = await actions.run('kiosks.count', { storey: L2.id });
  ok(all.n === 2 && one.n === 1 && Math.abs(doc.byCat('kiosk').find((k) => k.levelId === L2.id).rot - Math.PI / 4) < 1e-9, 'kiosks.count counts them all, or those of one storey; a rotation is given in degrees');

  open(older);
  const r2 = await actions.run('kiosks.add', { storey: older.levels()[0].id, x: 0, y: 0 });
  ok(older.el(r2.id) && older.type('kt-std') && older.undo() === 'Add Kiosk' && !older.el(r2.id) && !older.type('kt-std'),
    'in a project made before the plugin started, the type and its material come with the first kiosk, in the same undo step');
  open(doc);
}

// ---------------------------------------------------------------- geometry
{
  const geo = app.regen.get(kiosk.id);
  const z0 = doc.elev(L1.id);
  ok(geo && geo.outline.length === 4 && geo.canopy?.length === 4 && geo.z0 === z0 && geo.z1 === z0 + 2600 && Math.abs(geo.outline[1][0] - geo.outline[0][0] - 2400) < 1e-6,
    'a kiosk\'s geometry: a 2400 mm square, 2600 mm tall from its storey, with a canopy around it');
  const parts = partsFor(kiosk, geo, 'medium');
  ok(parts.length === 2 && parts.every((p) => p.pos.length >= 36 && p.mat === 'm-kiosk'), `its 3D parts: the booth and the canopy (${parts.map((p) => p.pos.length / 9).join(' and ')} triangles)`);
  doc.run('No canopy', () => doc.patch('types', 'kt-std', { roofed: false }));
  const flat = app.regen.get(kiosk.id);
  ok(!flat.canopy && partsFor(kiosk, flat, 'medium').length === 1 && flat.sig !== geo.sig, 'a type without a canopy: one part, and a geometry that says it changed');
  doc.undo();
  ok(app.regen.get(kiosk.id) && reg.regen.get('kiosk')?.geometry === kioskGeometry && kioskGeometry(app.regen, { ...kiosk, levelId: 'gone' }) === null, 'a kiosk whose storey is gone has no geometry, and that is not an error');
  doc.run('Move', () => moveElements([kiosk.id], [1000, 500]));
  doc.run('Raise', () => raiseElements([kiosk.id], 300));
  kiosk = doc.el(kiosk.id);
  ok(kiosk.p[0] === 1000 && kiosk.p[1] === 500 && kiosk.offset === 300 && app.regen.get(kiosk.id).z0 === z0 + 300, 'the core moves it by its point and raises it by its offset');
}

// ---------------------------------------------------------------- drawing
{
  const plan = doc.c.views.get([...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id)?.id) || planView(doc, L1.id);
  const items = buildPlan(doc, app.regen, plan).items.filter((it) => it.id === kiosk.id);
  ok(items.some((it) => it.t === 'poly' && it.w === 'cut' && it.pick === 'area') && items.some((it) => it.t === 'poly' && it.dash === 'hidden'), `the plan of its storey draws it cut, and its canopy dashed (${items.length} items)`);
  if (plugins.isActive('schedules')) {
    const { scheduleRows } = await import('../../schedules/scheduleView.js');
    const view = scheduleView(doc, 'kiosk', 'Kiosk Schedule');
    const res = scheduleRows(doc, app.regen, view);
    const rows = res.rows || res;
    ok(view.fields.join() === 'mark,type,level,kioskSide,count' && JSON.stringify(rows).includes('2400'), `a schedule of kiosks starts with its columns, and lists them (${view.fields.join(', ')})`);
  } else console.log('SKIP the schedule: this edition has no schedules');
}

// ---------------------------------------------------------------- ifc
if (plugins.isActive('io-ifc-export')) {
  const { exportIFC } = await import('../../io-ifc-export/ifc.js');
  const text = exportIFC(doc, app.regen, {});
  const proxies = text.match(/IFCBUILDINGELEMENTPROXY\([^;]*\);/g) || [];
  ok(proxies.length === 2 && proxies.every((l) => l.includes("'Kiosk")) && /IFCTRIANGULATEDFACESET|IFCPOLYGONALFACESET/.test(text), `it is written to IFC: ${proxies.length} IfcBuildingElementProxy, with their bodies`);
  const py = ifcPython();
  if (py) {
    const file = path.join(fileURLToPath(ROOT), 'tests', 'out', 'example_kiosks.ifc');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    const r = spawnSync(py, ['-I', fileURLToPath(new URL('tests/validate_ifc.py', ROOT)), file], { encoding: 'utf8', timeout: 300000 });
    ok(r.status === 0, `ifcopenshell validates it${r.status ? `: ${(r.stdout + r.stderr).trim().split('\n').slice(-4).join(' | ')}` : ''}`);
  } else console.log('  (validation skipped: IFC_PYTHON not set)');
} else console.log('SKIP IFC: this edition has no IFC export');

// ---------------------------------------------------------------- tool
{
  commands.run('kiosk');
  const tool = reg.tools.get('kiosk').create();
  const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id);
  const v = { kind: 'plan', view: plan };
  const n = doc.byCat('kiosk').length;
  doc.run(tool.label, () => tool.create([20000, 0], v));
  const placed = doc.byCat('kiosk').find((k) => k.p[0] === 20000);
  ok(started === 'kiosk' && placed?.levelId === L1.id && doc.byCat('kiosk').length === n + 1 && tool.props([0, 0], { kind: 'section' }) === null,
    'its command starts Place Kiosk, which adds a kiosk where it is clicked in a plan, and nothing in a view without a storey');
}

// ---------------------------------------------------------------- unloaded
await plugins.deactivate(ID);
ok(!plugins.isActive(ID) && !CATS.kiosk && !commands.get('kiosk') && !differ(before, footprint()).length, `unloaded, every contribution point is as it was${differ(before, footprint()).length ? `: ${differ(before, footprint()).join(', ')}` : ''}`);

// ---------------------------------------------------------------- the docs
// The plugin in docs/PLUGINS.md (Types) is a whole module: written to a folder of its own, with its
// import of the plugin API pointed at this repository, it starts, and its command runs.
{
  const md = fs.readFileSync(new URL('docs/PLUGINS.md', ROOT), 'utf8');
  const code = (md.split('\n### Types\n')[1] || '').match(/```js\n([\s\S]*?)```/)?.[1] || '';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiosks-doc-'));
  const file = path.join(dir, 'index.js');
  fs.writeFileSync(file, code.replace(/'\.\.\/\.\.\/src\//g, `'${pathToFileURL(path.join(fileURLToPath(ROOT), 'src')).href}/`));
  started = null;
  let err = null;
  try {
    const snippet = (await import(pathToFileURL(file).href)).default;
    plugins.register(snippet);
    await plugins.activate([snippet.id]);
    commands.run('kiosk');
    await plugins.deactivate(snippet.id);
  } catch (e) { err = e; }
  fs.rmSync(dir, { recursive: true, force: true });
  ok(code.includes('activate(api)') && !err && started === 'kiosk', `the plugin under Types in docs/PLUGINS.md starts and its command runs, as written${err ? `: ${err.message}` : ''}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
