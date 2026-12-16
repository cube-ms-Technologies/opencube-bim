// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The facade of curtain walls as a plugin: what it adds to a wall (the grid with its panels and
// bars as geometry, parts, in plans and in IFC; its rows in a wall's properties; a curtain wall
// type's settings; the commands of the grid), what a curtain wall is without it (the plain kind,
// its facade settings kept), and that loading it again brings it back.
// node plugins/arch-curtain-walls/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE, typeParams } = await import('../../../src/model/params.js');
const { newProject } = await import('../../../src/model/template.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { facade } = await import('../../arch-walls/facade.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// a project with one curtain wall (with a line of its own in its grid) and one plain wall
const doc = newProject({ clientId: 'cwall1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
app.identity = { user: 'Tester' };
const ran = [];
app.ui = { toast() {}, closeMenus() {}, setSelection() {}, setTool() {} };
app.selection = new Set();
const [L1, L2] = doc.levels();
const cwType = doc.typesOf('wall').find((t) => t.curtain);
let cw, plain;
doc.run('Walls', () => {
  cw = doc.addEl({ cat: 'wall', typeId: cwType.id, a: [0, 0], b: [9000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', facade: { edges: { top: 'none' } } }).id;
  plain = doc.addEl({ cat: 'wall', typeId: doc.typesOf('wall').find((t) => !t.curtain).id, a: [0, 4000], b: [9000, 4000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
});
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
const g = () => regen.get(cw);
// how much there is of the wall in 3D: the triangles of its parts
const size = (id = cw) => partsFor(doc.el(id), regen.get(id)).reduce((n, p) => n + p.pos.length / 9, 0);
const drawn = () => buildPlan(doc, regen, doc.view(plan.id)).items.filter((it) => it.id === cw).length;
const ifc = () => { const text = exportIFC(doc, regen, {}); return { walls: (text.match(/^#\d+=IFCCURTAINWALL\(/gm) || []).length, members: (text.match(/^#\d+=IFCMEMBER\(/gm) || []).length, plates: (text.match(/^#\d+=IFCPLATE\(/gm) || []).length }; };
const keys = () => INSTANCE.wall.map((p) => p.key);
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

const COMMANDS = ['facadeGrid', 'facadeLineV', 'facadeLineH', 'facadeSegments', 'facadePanels', 'facadeBars', 'facadeReset'];
const SEAM = ['of', 'parts', 'plan', 'pieces', 'typeParams', 'edit'];
const all = () => SEAM.every((k) => typeof facade[k] === 'function') && COMMANDS.every((id) => commands.get(id)) && keys().includes('facadeGrid');
const none = () => SEAM.every((k) => facade[k] === null) && !COMMANDS.some((id) => commands.get(id)) && !keys().includes('facadeGrid');

// ------------------------------------------------ with the plugin
const withSize = size(), plainSize = size(plain), withDrawn = drawn(), withIfc = ifc();
{
  ok(all(), 'walls are given what a facade adds (geometry, parts, plan, IFC, type settings, editing), and the seven commands of the grid are there');
  const F = g().facade;
  ok(F && F.lines.v.length >= 5 && F.counts.glass === F.panels.length && F.panels.length > 5 && F.barLength > 9000 && F.glassArea > 0, `a curtain wall has its facade: ${F.lines.v.length} vertical and ${F.lines.h.length} horizontal lines, ${F.panels.length} panels`);
  ok(!regen.get(plain).facade && plainSize > 0, 'a plain wall has none');
  ok(withSize > 100 && withDrawn > 3 && withIfc.walls === 1 && withIfc.members > 5 && withIfc.plates === F.panels.length, `it is its bars and panels in 3D (${withSize} triangles), in the plan (${withDrawn} items) and in IFC (${withIfc.members} members, ${withIfc.plates} plates)`);
  // its rows directly after a wall's own, before what other plugins add to every class
  const at = keys().indexOf('facadeGrid'), others = ['faceFinish', 'phase', 'phaseBuilt'].map((k) => keys().indexOf(k)).filter((i) => i >= 0);
  ok(keys().slice(at, at + 6).join() === 'facadeGrid,facadePanels,barLength,glassArea,editGrid,resetGrid' && keys()[at - 1] !== 'facadeGrid' && others.every((i) => i > at) && keys().indexOf('volume') < at,
    `its rows in a wall's properties come directly after the wall's own (at ${at} of ${keys().length})`);
  const row = INSTANCE.wall.find((p) => p.key === 'border_top'), ctx = { doc, regen };
  ok(row.when(doc.el(cw), ctx) && !row.when(doc.el(plain), ctx) && row.get(doc.el(cw), ctx) === false && INSTANCE.wall.find((p) => p.key === 'glassArea').get(doc.el(cw), ctx) === F.glassArea, 'they show for a curtain wall only, and read its facade');
  ok(typeParams(cwType, doc).some((p) => p.key === 'vSpacing') && typeParams(cwType, doc).some((p) => p.key === 'mullionMat') && !typeParams(cwType, doc).some((p) => p.key === 'structure'), 'a curtain wall type has its grid, bars and panels to set');
  // a double-click on a curtain wall in a section edits its grid; on a plain wall, its outline
  app.commands = { run: (id) => ran.push(id) };
  const edit = reg.editors.of('wall')[0];
  ok(edit(doc.el(cw), { view: { kind: 'section' } }) === true && ran.join() === 'facadeGrid' && edit(doc.el(cw), { view: { kind: 'plan' } }) === false, 'a double-click on one in a section edits its grid');
}

// ------------------------------------------------ without it
// (an edition may have plugins that make glazed facades and require it; one without them unloads it at once)
const NEED = requirers('arch-curtain-walls');
const BACK = dependants('arch-curtain-walls');
let refused = '';
try { await plugins.deactivate('arch-curtain-walls'); } catch (err) { refused = err.message; }
if (NEED.length) ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
else ok(!refused && !plugins.isActive('arch-curtain-walls'), 'nothing loaded in this edition requires it: it unloads at once');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('arch-curtain-walls');
regen.reset();
{
  ok(none(), 'without the plugin: walls are given nothing for a facade, no commands, no rows');
  ok(project() === kept && doc.el(cw).facade.edges.top === 'none' && doc.type(cwType.id).curtain.vSpacing === cwType.curtain.vSpacing, 'the project is untouched: the wall keeps what was set of its facade, the type its settings');
  ok(!g().facade && g().curtain && size() > 0 && size() !== withSize && drawn() > 3, `a curtain wall is the plain kind: mullions and glass at the type's spacing in 3D (${size()} triangles), and drawn in the plan`);
  const now = ifc();
  ok(now.walls === 1 && now.members === 0 && now.plates === 0, 'it is written to IFC as a curtain wall, without bars and panels');
  ok(typeParams(cwType, doc).every((p) => !['vSpacing', 'structure'].includes(p.key)) && typeParams(cwType, doc).length > 0, 'its type has the settings every type has');
  ok(keys().indexOf('volume') >= 0 && size(plain) === plainSize, 'a plain wall is as it was');
}

// ------------------------------------------------ and back
await plugins.activate(['arch-curtain-walls', ...BACK]);
regen.reset();
const back = ifc();
ok(all() && size() === withSize && drawn() === withDrawn && back.members === withIfc.members && back.plates === withIfc.plates, 'loaded again, it is all back: the facade in 3D, in the plan and in IFC as it was');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
