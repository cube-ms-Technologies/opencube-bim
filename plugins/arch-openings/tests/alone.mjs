// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Doors, windows and wall openings as a plugin: what it adds (the three classes with their
// properties, types, marks and schedule columns, their geometry and parts, how they draw in plans
// and are written to IFC, their commands), what a project keeps when it is not loaded, and that
// loading it again brings it all back.
// node plugins/arch-openings/tests/alone.mjs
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
const { DOOR_TYPES, WINDOW_TYPES } = await import('../types.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'openg1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool() {} };
app.selection = new Set();
// what is said on the console while something is drawn (a geometry that fails says so there)
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
const items = () => buildPlan(doc, regen, doc.view(plan.id)).items;
const drawn = (cat) => items().filter((it) => it.cat === cat).length;
const ifc = () => { const text = exportIFC(doc, regen, {}); const n = (re) => (text.match(re) || []).length; return { doors: n(/^#\d+=IFCDOOR\(/gm), windows: n(/^#\d+=IFCWINDOW\(/gm), walls: n(/^#\d+=IFCWALL(STANDARDCASE)?\(/gm), voids: n(/^#\d+=IFCOPENINGELEMENT\(/gm) }; };
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

const CLASSES = ['door', 'window', 'opening'];
const COMMANDS = ['door', 'window', 'wallOpening', 'flipHand'];
const all = () => CLASSES.every((c) => CATS[c] && INSTANCE[c] && reg.regen.has(c) && reg.solids.has(c)) && TYPE_CATS.includes('door') && TYPE_CATS.includes('window') && reg.planDisplay.has('hosted') && reg.ifcExport.has('hosted') && !!SCHEDULE_FIELDS.door && !!SCHEDULE_FIELDS.window && COMMANDS.every((id) => commands.get(id));
const none = () => !CLASSES.some((c) => CATS[c] || INSTANCE[c] || reg.regen.has(c) || reg.solids.has(c)) && !TYPE_CATS.includes('door') && !reg.planDisplay.has('hosted') && !reg.ifcExport.has('hosted') && !SCHEDULE_FIELDS.door && !COMMANDS.some((id) => commands.get(id));

// ------------------------------------------------ with the plugin
const doors = doc.byCat('door'), windows = doc.byCat('window');
const doorItems = drawn('door'), windowItems = drawn('window'), rest = items().length - doorItems - windowItems, wallItems = drawn('wall'), ifc0 = ifc();
const fresh0 = newProject({ clientId: 'openg2', user: 'Tester' });
{
  ok(all() && Object.keys(CATS).slice(1, 4).join() === 'door,window,opening' && TYPE_CATS.slice(1, 3).join() === 'door,window', 'the three classes are there, after walls in the list, with their geometry, parts, plan and IFC passes, columns and commands');
  ok(INSTANCE.door.map((p) => p.key).slice(0, 4).join() === 'level,sill,head,host' && INSTANCE.door.some((p) => p.key === 'flipHand') && !INSTANCE.window.some((p) => p.key === 'flipHand') && INSTANCE.opening.map((p) => p.key).slice(0, 3).join() === 'w,h,sill',
    'a door, a window and a wall opening have their properties in their order');
  ok(typeParams(doc.type(doors[0].typeId), doc).map((p) => p.key).slice(0, 2).join() === 'w,h' && typeParams(doc.type(windows[0].typeId), doc).some((p) => p.key === 'glassMat'), 'door and window types have their sizes, frame and materials');
  const types = [...fresh0.c.types.values()], views = [...fresh0.c.views.values()];
  const at = views.findIndex((v) => v.kind === 'schedule' && v.cat === 'door');
  // (the plugin's own types, from ../types.js, first of their class: an edition may add types of its own after them)
  const first = (cat, own) => types.filter((t) => t.cat === cat).slice(0, own.length).map((t) => t.id).join() === own.map((t) => t.id).join();
  ok(DOOR_TYPES.length === 8 && WINDOW_TYPES.length === 7 && first('door', DOOR_TYPES) && first('window', WINDOW_TYPES) && fresh0.settings.defaults.door === 'dt-sf900' && fresh0.settings.defaults.window === 'wn-cs1200' && fresh0.settings.nextMark.door === 1
    && views[at - 1].kind === 'section' && views[at - 1].elevation && views[at + 1].cat === 'window',
  'a new project starts with eight door types and seven window types, the first marks, and a Door and a Window Schedule after its elevations');
  // geometry, parts, tag
  const g = regen.get(doors[0].id);
  ok([...doors, ...windows].every((e) => regen.get(e.id)?.c && regen.get(e.id).w > 0) && partsFor(doors[0], g).length >= 1 && g.hostId === doors[0].hostId, `every door and window has its geometry in its wall (${doors.length} doors, ${windows.length} windows), and its 3D parts`);
  ok(tagContent(doc, regen, { cat: 'tag', hostId: doors[0].id, viewId: plan.id }).lines[0] === doors[0].mark, 'a door\'s tag reads its mark');
  ok(doorItems > doors.length / 2 && windowItems > 0 && ifc0.doors === doors.length && ifc0.windows === windows.length && ifc0.voids >= doors.length + windows.length, `the plan draws them (${doorItems} door items, ${windowItems} window items) and the IFC file has them, each in its opening`);
  // Flip Side
  app.selection = new Set([doors[0].id]);
  commands.run('flipHand');
  ok(doc.el(doors[0].id).flipHand === !doors[0].flipHand && regen.get(doors[0].id).hand === -g.hand, 'Flip Side flips the selected door');
  doc.undo();
  app.selection = new Set();
  ok(commands.get('door').creates === 'door' && commands.get('window').creates === 'window', 'the Door and Window commands say the class they make');
}

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('arch-openings'); } catch (err) { refused = err.message; }
ok(/required by/.test(refused) && requirers('arch-openings').every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
const BACK = dependants('arch-openings');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('arch-openings');
regen.reset();
{
  ok(none(), 'without the plugin: no such classes, none of what it brought');
  ok(project() === kept && doc.byCat('door').length === doors.length && doc.byCat('window').length === windows.length, 'the project is untouched: its doors and windows are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).byCat('door').length === doors.length, 'and they are saved and opened with it');
  let threw = '', left = [];
  try { left = quiet(items); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && !left.some((it) => it.cat === 'door' || it.cat === 'window') && left.filter((it) => it.cat === 'wall').length === wallItems, `the plan draws the walls as before, without doors and windows, and nothing throws or fails${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
  let now = null, ifcThrew = '';
  try { now = quiet(ifc); } catch (err) { ifcThrew = err.message; }
  ok(!ifcThrew && !noise.length && now.doors === 0 && now.windows === 0 && now.walls === ifc0.walls, `the IFC file is written with the walls and without doors and windows${ifcThrew ? ` (${ifcThrew})` : ''}`);
  const fresh = newProject({ clientId: 'openg3', user: 'Tester' });
  ok(![...fresh.c.types.values()].some((t) => t.cat === 'door' || t.cat === 'window') && fresh.c.types.size === fresh0.c.types.size - [...fresh0.c.types.values()].filter((t) => t.cat === 'door' || t.cat === 'window').length && ![...fresh.c.views.values()].some((v) => v.kind === 'schedule' && (v.cat === 'door' || v.cat === 'window')) && fresh.settings.defaults.door === undefined,
    'a new project has its other types and views, and no door or window types or schedules');
}

// ------------------------------------------------ and back
await plugins.activate(['arch-openings', ...BACK]);
regen.reset();
const back = ifc();
ok(all() && drawn('door') === doorItems && drawn('window') === windowItems && items().length - doorItems - windowItems === rest && back.doors === ifc0.doors && back.windows === ifc0.windows && Object.keys(CATS).slice(1, 4).join() === 'door,window,opening',
  'loaded again, it is all back: the plan draws what it drew, and the IFC file has the doors and windows');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
