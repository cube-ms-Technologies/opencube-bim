// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tags as a plugin: what it adds (the class, how a tag draws, Tag All, editing through a tag, its
// commands, the sample's tags), that what a tag reads is its element's class to say, what a project
// keeps when it is not loaded, and that loading it again brings it all back.
// node plugins/tags/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/plugin.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/plugin.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/plugin/model.js');
const { Regen } = await import('../../../src/plugin/geometry.js');
const { CATS } = await import('../../../src/plugin/model.js');
const { INSTANCE } = await import('../../../src/model/params.js');
const { deleteElements } = await import('../../../src/plugin/model.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { buildSection } = await import('../../views-sections/sectionView.js');
const { sectionGeometry } = await import('../../../src/plugin/views.js');
const { indexById } = await import('../../../src/plugin/views.js');
const { tagContent } = await import('../../../src/plugin/views.js');
const { HostedTool } = await import('../../arch-openings/tool.js');
const { RoomTool } = await import('../../arch-rooms/tool.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { tagAll } = await import('../tool.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'tags01', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
app.identity = { user: 'Tester' };
const edits = [];
app.ui = { toast() {}, closeMenus() {}, inlineEdit: (_x, _y, text, done) => edits.push({ text, done }) };
app.selection = new Set();
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
const section = [...doc.c.views.values()].find((v) => v.kind === 'section' && !v.elevation);
const tags = () => doc.byCat('tag');
const drawn = (cat = 'tag') => buildPlan(doc, regen, doc.view(plan.id)).items.filter((it) => it.cat === cat);
const others = () => buildPlan(doc, regen, doc.view(plan.id)).items.filter((it) => it.cat !== 'tag').length;
const tagOf = (cat) => tags().find((t) => t.viewId === plan.id && doc.el(t.hostId)?.cat === cat);
// a plan as the tools see it: its record and its display list
const planCtl = () => ({ kind: 'plan', id: plan.id, view: doc.view(plan.id), displayList: () => indexById(buildPlan(doc, regen, doc.view(plan.id))) });
// (a saved project says which plugins wrote it: that list is what changes)
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

const COMMANDS = ['tag', 'tagAll', 'roomTag'];
const TAGGED = ['door', 'window', 'room', 'column', 'acolumn', 'beam', 'wall', 'footing', 'floor', 'furniture', 'duct', 'pipe', 'cableTray', 'conduit', 'airTerminal', 'mechEquip', 'plumbFixture', 'lightFixture', 'elecEquip'];
const all = () => !!CATS.tag && !!INSTANCE.tag && reg.annotations.has('tag') && reg.editors.of('tag').length === 1 && COMMANDS.every((id) => commands.get(id));
const none = () => !CATS.tag && !INSTANCE.tag && !reg.annotations.has('tag') && !reg.editors.of('tag').length && !COMMANDS.some((id) => commands.get(id));

// ------------------------------------------------ with the plugin
const count = tags().length, items = drawn().length, rest = others();
{
  ok(all() && commands.get('tag').keys.join() === 'TG' && commands.get('tagAll').keys.join() === 'TA' && commands.get('roomTag').keys.join() === 'RT', 'the class of tags, how one draws, editing through one and the three commands (TG, TA, RT) are there');
  ok(INSTANCE.tag.map((p) => p.key).slice(0, 1).join() === 'leader' && INSTANCE.tag.length > 1, 'a tag has its Leader Line and its leader\'s properties');
  ok(count > 20 && items > count && tags().every((t) => t.viewId && doc.el(t.hostId)), `the sample has its tags (${count}), on its rooms, doors and windows, and the plan draws them (${items} items)`);
  // what a tag reads is its element's class to say
  ok(reg.categories.keys().filter((c) => reg.categories.get(c).tag).sort().join() === [...TAGGED].sort().join(), 'the nineteen classes that could be tagged say what their tag reads; no other does');
  const door = tagContent(doc, regen, tagOf('door')), win = tagContent(doc, regen, tagOf('window')), room = tagContent(doc, regen, tagOf('room'));
  ok(door.shape === 'box' && door.lines.join() === doc.el(tagOf('door').hostId).mark && win.shape === 'hex' && room.shape === 'none' && room.bold && room.lines.length === 3 && room.lines[0] === doc.el(tagOf('room').hostId).name,
    'a door reads its mark in a box, a window its type mark in a hexagon, a room its name, number and area');
  ok(!buildSection(doc, regen, doc.view(section.id), sectionGeometry(doc, regen, doc.view(section.id))).items.some((it) => it.cat === 'tag'), 'a tag draws in plans only');
  // Tag All puts back the tags taken away, each where its class says a new one goes
  const before = tags().filter((t) => t.viewId === plan.id).map((t) => `${t.hostId}:${(t.off || [0, 0]).map(Math.round)}`).sort().join('|');
  doc.run('Untag', () => { for (const t of tags()) if (t.viewId === plan.id) doc.delEl(t.id); });
  ok(!drawn().length && others() === rest, 'with its tags deleted the plan draws the rest as before');
  const n = tagAll(planCtl(), ['door', 'window', 'room']);
  const after = tags().filter((t) => t.viewId === plan.id).map((t) => `${t.hostId}:${(t.off || [0, 0]).map(Math.round)}`).sort().join('|');
  ok(n > 5 && after === before && tagAll(planCtl(), ['door', 'window', 'room']) === 0, `Tag All tags every door, window and room of the plan again (${n}), each where it was; a second time it adds none`);
  // a double-click on a tag edits what its class says
  reg.editors.of('tag')[0](tagOf('room'), { event: { sx: 0, sy: 0 } });
  edits.at(-1).done('Board Room');
  ok(edits.at(-1).text === room.lines[0] && doc.el(tagOf('room').hostId).name === 'Board Room' && tagContent(doc, regen, tagOf('room')).lines[0] === 'Board Room', 'a double-click on a room\'s tag renames the room');
  doc.undo();
  reg.editors.of('tag')[0](tagOf('door'), { event: { sx: 0, sy: 0 } });
  const windowEdits = edits.length;
  ok(edits.at(-1).text === door.lines[0] && reg.editors.of('tag')[0](tagOf('window'), { event: { sx: 0, sy: 0 } }) === true && edits.length === windowEdits, 'on a door\'s tag it edits the mark; a window\'s tag has nothing to edit');
  // a tag is placed by its element: it is left as it is when the element moves or turns, and is drawn where the element is
  {
    const { moveElements, rotateElements } = await import('../../../src/model/ops.js');
    const t = tagOf('room'), room = doc.el(t.hostId), was = JSON.stringify(doc.el(t.id));
    const textAt = () => drawn().find((it) => it.id === t.id && it.t === 'text').p;
    const p0 = textAt();
    doc.run('Move', () => moveElements([room.id], [300, 200]));
    const p1 = textAt();
    ok(CATS.tag.byHost === true && JSON.stringify(doc.el(t.id)) === was && Math.abs(p1[0] - p0[0] - 300) < 1e-6 && Math.abs(p1[1] - p0[1] - 200) < 1e-6, 'a tag is placed by its element: moving a room leaves its tag as it is, and the tag is drawn where the room is');
    doc.undo();
    doc.run('Rotate', () => rotateElements([t.id], [0, 0], Math.PI / 2)); // (changes nothing: there is no step to take back)
    ok(JSON.stringify(doc.el(t.id)) === was, 'and a tag is not turned on its own');
  }
  // Tag When Placed is offered
  app.ui.activeView = { kind: 'plan' };
  ok(new HostedTool('door').options().length === 1 && new RoomTool().options().length === 2, 'the Door and Room tools offer Tag When Placed');
}

// ------------------------------------------------ without it
// (in an edition with plugins that make tags, they require it)
const NEED = requirers('tags');
let refused = '';
if (NEED.length) try { await plugins.deactivate('tags'); } catch (err) { refused = err.message; }
ok(!NEED.length || (/required by/.test(refused) && NEED.every((id) => refused.includes(id))),
  `it cannot be unloaded while plugins that require it are loaded (${refused || 'none here require it'})`);
const BACK = dependants('tags');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
const tagged = tags().length;
await plugins.deactivate('tags');
{
  ok(none(), 'without the plugin: none of it');
  ok(project() === kept && tags().length === tagged, 'the project is untouched: its tags are kept');
  const again = new Doc(JSON.parse(JSON.stringify(doc.toJSON())));
  ok(again.byCat('tag').length === tagged, 'and they are saved and opened with it');
  ok(!drawn().length && others() === rest, 'the plan draws no tag, and the rest as before');
  ok(reg.categories.get('door').tag && tagContent(doc, regen, tagOf('door')).lines.length === 1, 'a class still says what its tag would read');
  ok(new HostedTool('door').options().length === 0 && new RoomTool().options().length === 1, 'the Door and Room tools do not offer Tag When Placed');
  const fresh = buildSampleProject({ clientId: 'tags02', user: 'Tester' });
  ok(fresh.byCat('tag').length === 0 && fresh.byCat('room').length === doc.byCat('room').length && fresh.byCat('dim').length === doc.byCat('dim').length, 'a new sample project has its rooms and dimensions and no tags');
  // what the core does with a tag when its element is deleted stays the core's
  const t = tagOf('door');
  doc.run('Delete door', () => deleteElements([t.hostId]));
  ok(!doc.el(t.id) && !doc.el(t.hostId), 'a door deleted still takes its tag with it');
  doc.undo();
  // and a tag whose class is not loaded is left as it is when its element moves (nothing says how it is placed)
  const { moveElements } = await import('../../../src/plugin/model.js');
  const rt = tagOf('room'), wasTag = JSON.stringify(doc.el(rt.id));
  doc.run('Move', () => moveElements([rt.hostId], [300, 200]));
  ok(JSON.stringify(doc.el(rt.id)) === wasTag, 'a room moved leaves its tag as it is');
  doc.undo();
}

// ------------------------------------------------ and back
await plugins.activate(['tags', ...BACK]);
ok(all() && drawn().length === items && others() === rest, 'loaded again, it is all back: the plan draws its tags as it did');

// ------------------------------------------------ a project saved before a tag's element was its host
{
  const old = JSON.parse(JSON.stringify(doc.toJSON()));
  let was = 0;
  for (const el of Object.values(old.elements)) if (el.cat === 'tag') { el.target = el.hostId; delete el.hostId; was++; }
  const newer = plugins.opening(old, { tags: { schema: 1 } });
  const after = Object.values(old.elements).filter((el) => el.cat === 'tag');
  ok(was > 20 && newer.size === 0 && after.length === was && after.every((el) => el.hostId && !('target' in el)) && new Doc(old).byCat('tag').every((t) => doc.el(t.hostId)),
    'a project saved before is brought up to date when it is opened: the element a tag is of is its host');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
