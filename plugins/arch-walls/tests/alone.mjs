// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walls as a plugin: what it adds (the class with its properties, types and schedule columns, its
// geometry and parts, how it draws in plans and is written to IFC, its commands, what follows a
// wall that changes), what a project keeps when it is not loaded, and that loading it again
// brings it all back.
// node plugins/arch-walls/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE, typeParams } = await import('../../../src/model/params.js');
const { CATS, TYPE_CATS } = await import('../../../src/model/categories.js');
const { SCHEDULE_FIELDS } = await import('../../../src/model/views.js');
const { newProject } = await import('../../../src/model/template.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { tagContent } = await import('../../../src/views/annotations.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { WALL_TYPES } = await import('../types.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'walls1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does: what a change touches is worked out again)
// what is said on the console while something is drawn (a geometry that fails says so there)
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool() {} };
app.selection = new Set();
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
const items = () => buildPlan(doc, regen, doc.view(plan.id)).items;
const drawn = (cat) => items().filter((it) => it.cat === cat).length;
const ifcWalls = () => (exportIFC(doc, regen, {}).match(/^#\d+=IFCWALL(STANDARDCASE)?\(/gm) || []).length;
// (a saved project says which plugins wrote it: that list is what changes)
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

const COMMANDS = ['wall', 'wallStructural', 'wallTapered', 'editProfile', 'resetProfile', 'attachTop', 'detachTop', 'disallowJoin'];
const all = () => !!CATS.wall && TYPE_CATS.includes('wall') && !!INSTANCE.wall && reg.regen.has('wall') && reg.solids.has('wall') && reg.planDisplay.has('walls') && reg.ifcExport.has('walls') && reg.ifcImport.has('walls') && !!SCHEDULE_FIELDS.wall && COMMANDS.every((id) => commands.get(id));
const none = () => !CATS.wall && !TYPE_CATS.includes('wall') && !INSTANCE.wall && !reg.regen.has('wall') && !reg.solids.has('wall') && !reg.planDisplay.has('walls') && !reg.ifcExport.has('walls') && !reg.ifcImport.has('walls') && !SCHEDULE_FIELDS.wall && !COMMANDS.some((id) => commands.get(id));

// ------------------------------------------------ with the plugin
const walls = doc.byCat('wall');
const wallItems = drawn('wall'), rest = items().length - wallItems, ifcCount = ifcWalls();
const fresh0 = newProject({ clientId: 'walls2', user: 'Tester' });
{
  ok(all() && CATS.wall.label === 'Walls' && Object.keys(CATS)[0] === 'wall' && TYPE_CATS[0] === 'wall', 'the class is there, first in the list of classes and of typed classes, with its geometry, parts, plan and IFC passes, columns and commands');
  ok(INSTANCE.wall.map((p) => p.key).slice(0, 5).join() === 'loc,baseLevel,baseOffset,attachBase,topLevel' && INSTANCE.wall.some((p) => p.key === 'xsec') && INSTANCE.wall.some((p) => p.key === 'radius') && INSTANCE.wall.at(-1).key !== 'volume',
    `a wall has its properties in their order (${INSTANCE.wall.length}), a curtain wall's after them`);
  const t = doc.type(walls[0].typeId);
  ok(typeParams(t, doc).map((p) => p.key).slice(0, 3).join() === 'structure,thk,function', 'a wall type has its build-up, width and function');
  // (the plugin's own types, from ../types.js: an edition may add wall types of its own after them)
  const types = [...fresh0.c.types.values()];
  ok(WALL_TYPES.length === 14 && types.slice(0, 14).map((x) => x.id).join() === WALL_TYPES.map((x) => x.id).join() && types[0].id === 'wt-gen200' && fresh0.settings.defaults.wall === 'wt-gen200', 'a new project starts with the fourteen wall types, first among its types, and the type a new wall takes');
  // geometry: every wall, joined at its ends; its parts; a wall's tag
  const g = regen.get(walls[0].id);
  ok(walls.every((w) => regen.get(w.id)?.L > 0 && regen.get(w.id).poly.length >= 4) && partsFor(walls[0], g).length >= 1 && walls.some((w) => regen.get(w.id).openings?.length), `every wall has its geometry (${walls.length}), with the openings of what it hosts, and its 3D parts`);
  const corner = walls.find((w) => { const gw = regen.get(w.id); return gw.poly.length === 4 && Math.abs(gw.L - Math.hypot(gw.poly[1][0] - gw.poly[0][0], gw.poly[1][1] - gw.poly[0][1])) > 1; });
  ok(!!corner, 'walls that meet are mitred at their ends');
  ok(tagContent(doc, regen, { cat: 'tag', hostId: walls[0].id, viewId: plan.id }).lines[0] === (t.typeMark || t.name), 'a wall\'s tag reads its type');
  ok(wallItems > walls.length && ifcCount === walls.length, `the plan draws the walls (${wallItems} items) and the IFC file has them (${ifcCount})`);
  // what follows a wall that changes: the door it hosts
  const door = doc.byCat('door').find((d) => doc.el(d.hostId)?.cat === 'wall');
  const host = doc.el(door.hostId), was = regen.get(door.id).c.join();
  doc.run('Move', () => doc.patch('elements', host.id, { a: [host.a[0] + 500, host.a[1] + 500], b: [host.b[0] + 500, host.b[1] + 500] }));
  ok(regen.get(door.id).c.join() !== was, 'a wall that moves takes the door it hosts with it');
  doc.undo();
  ok(commands.get('wallTapered').makes({ xsec: 'tapered' }) && !commands.get('wallStructural').makes({ structural: true, xsec: 'slanted' }) && commands.get('wallStructural').makes({ structural: true }) && commands.get('wall').creates === 'wall',
    'each of the three wall commands says which walls it is the one for');
}

// ------------------------------------------------ without it
// (plugins that make walls require it: the sample, the demo, Building from Mass and Wall from Scan among them;
// and the facade of curtain walls is added to it)
let refused = '';
try { await plugins.deactivate('arch-walls'); } catch (err) { refused = err.message; }
ok(/required by/.test(refused) && requirers('arch-walls').every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
const BACK = dependants('arch-walls');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('arch-walls');
regen.reset();
{
  ok(none(), 'without the plugin: no such class, none of what it brought');
  ok(project() === kept && doc.byCat('wall').length === walls.length, 'the project is untouched: its walls are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).byCat('wall').length === walls.length, 'and they are saved and opened with it');
  let threw = '';
  let left = [];
  try { left = quiet(items); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && !left.some((it) => it.cat === 'wall' || it.cat === 'door') && left.length > 50, `the plan draws without the walls and what they host, and nothing throws or fails (${left.length} items${threw || noise.length ? `; ${threw} ${noise[0] || ''}` : ''})`);
  let ifcThrew = '';
  let n = -1;
  try { n = quiet(ifcWalls); } catch (err) { ifcThrew = err.message; }
  ok(!ifcThrew && !noise.length && n === 0, `the IFC file is written without them${ifcThrew ? ` (${ifcThrew})` : ''}`);
  const fresh = newProject({ clientId: 'walls3', user: 'Tester' });
  ok(![...fresh.c.types.values()].some((x) => x.cat === 'wall') && fresh.c.types.size === fresh0.c.types.size - [...fresh0.c.types.values()].filter((x) => x.cat === 'wall').length && fresh.settings.defaults.wall === undefined && fresh.settings.defaults.door, 'a new project has its other types and no wall types');
}

// ------------------------------------------------ and back
await plugins.activate(['arch-walls', ...BACK]);
regen.reset();
ok(all() && drawn('wall') === wallItems && items().length - wallItems === rest && ifcWalls() === ifcCount && Object.keys(CATS)[0] === 'wall', 'loaded again, it is all back: the plan draws what it drew, and the IFC file has the walls');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
