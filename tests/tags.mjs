// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tags, a plugin of the open edition: node tests/tags.mjs
//
//   all     Tag All (tags.tagAll) tags each door, window and room a plan shows on its own storey, and a second
//           run tags nothing more
//   reads   a tag reads what its element's class says: a door's mark, a room's name
//   drawn   the plan draws each tag
//   host    a tag stays out of groups, and goes when its element is deleted
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { actions } = await import('../src/kernel/actions.js');
const { categories } = await import('../src/kernel/api.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan } = await import('../src/views/display.js');
const { canGroup } = await import('../src/model/groups.js');
const { deleteElements } = await import('../src/model/ops.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
app.ui = { toast() {}, closeMenus() {}, setTool() {} };

const doc = buildSampleProject({ clientId: 'tags01', user: 'Test' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
actions.setContext(() => ({ app, doc, regen }));
const [L1] = doc.levels();
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id && v.sub === 'floor');
// the doors, windows and rooms the plan draws on its own storey (not the storey below, shown under it)
const shown = (cat) => [...new Set((buildPlan(doc, regen, plan).items || []).filter((it) => it.cat === cat && it.id && !it.under).map((it) => it.id))];
const want = ['door', 'window', 'room'].flatMap(shown);

ok(categories.has('tag') && actions.get('tags.tagAll'), 'the open edition has the tag class and Tag All');
ok(['door', 'window', 'room'].every((c) => shown(c).length), `the sample's ground storey has doors, windows and rooms to tag (${want.length})`);

// Tag All, from a plan with no tags (the sample tags its plans)
doc.run('Untag', () => deleteElements(doc.byCat('tag').filter((t) => t.viewId === plan.id).map((t) => t.id)));
ok(!doc.byCat('tag').some((t) => t.viewId === plan.id), 'the plan starts with no tags');
const { ids } = await actions.run('tags.tagAll', { view: plan.id });
const tags = doc.byCat('tag').filter((t) => t.viewId === plan.id);
const hosts = new Set(tags.map((t) => t.hostId));
ok(ids.length > 0 && tags.length === ids.length && want.every((id) => hosts.has(id)),
  `Tag All tags every door, window and room the plan shows (${ids.length} made, ${want.filter((id) => !hosts.has(id)).length} missed)`);
ok(hosts.size === tags.length, 'each element has one tag in the plan');
const again = await actions.run('tags.tagAll', { view: plan.id });
ok(again.ids.length === 0, 'a second Tag All tags nothing more');

// what a tag reads, and that the plan draws it
const door = doc.el(want.find((id) => doc.el(id).cat === 'door'));
const room = doc.el(want.find((id) => doc.el(id).cat === 'room'));
const reads = (el) => categories.get(el.cat)?.tag?.(el, regen.get(el.id), { doc, type: el.typeId ? doc.type(el.typeId) : null });
ok(reads(door) && reads(room), 'doors and rooms say what their tags read');
const items = buildPlan(doc, regen, plan).items || [];
const drawn = new Set(items.filter((it) => it.cat === 'tag').map((it) => it.id));
ok(tags.every((t) => drawn.has(t.id)), `the plan draws every tag (${tags.filter((t) => !drawn.has(t.id)).length} not drawn)`);

// with its host
const tagOfDoor = tags.find((t) => t.hostId === door.id);
ok(!canGroup(tagOfDoor), 'a tag stays out of model groups');
doc.run('Delete', () => deleteElements([door.id]));
ok(!doc.el(tagOfDoor.id), 'deleting a door deletes its tag');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
