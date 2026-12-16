// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Tag tool, Tag All and a tag's grip, in a plan: node plugins/tags/tests/tool.mjs
//   - hovering a taggable element marks it; Tag Room takes rooms only, and nothing under the cursor does nothing
//   - a click tags the element in that view, once: a second click says it is already tagged
//   - with Leader on, the tag has a leader with the arrowhead chosen, which the next tag remembers
//   - Tag All tags what the plan shows on its own storey that has no tag yet, and nothing outside a plan
//   - a tag's head is a grip in a plan: dropped elsewhere, the tag's offset moves by as much
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/plugin.js');
const { Regen } = await import('../../../src/plugin/geometry.js');
const { newProject, CATS } = await import('../../../src/plugin/model.js');
const { TagTool, tagAll } = await import('../tool.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'tagtool1', user: 'Tester' });
const regen = new Regen(doc);
const toasts = [];
app.doc = doc; app.regen = regen; app.toolMemory = {};
app.ui = { toast: (m, k) => toasts.push([m, k]), toolType: () => null, setPrompt() {}, setTool() {} };
const [L1, L2] = doc.levels();
const wallType = doc.typesOf('wall').find((t) => !t.curtain).id;
let r1, r2, r3, wall;
doc.run('Setup', () => {
  wall = doc.addEl({ cat: 'wall', typeId: wallType, a: [0, 0], b: [6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
  r1 = doc.addEl({ cat: 'room', levelId: L1.id, p: [1000, 1000], name: 'Office', number: '101' }).id;
  r2 = doc.addEl({ cat: 'room', levelId: L1.id, p: [4000, 1000], name: 'Store', number: '102' }).id;
  r3 = doc.addEl({ cat: 'room', levelId: L1.id, p: [8000, 1000], name: 'Hall', number: '103' }).id;
});
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);

// the plan the tool is used in: what is under the cursor is what `under` says, and what it draws is
// each element with an item of its own (r3 only on the storey below, as a background storey's are)
let under = [];
const v = {
  kind: 'plan', id: plan.id, view: doc.view(plan.id), hover: null,
  hitTest: (_sx, _sy, o = {}) => under.map((id) => ({ id, cat: doc.el(id)?.cat })).filter((it) => !o.filter || o.filter(it)),
  displayList: () => ({ byId: new Map([[r1, [{ t: 'poly' }]], [r2, [{ t: 'poly' }]], [r3, [{ t: 'poly', under: true }]], [wall, [{ t: 'poly' }]]]) }),
};
const tagsOf = (id) => [...doc.elements()].filter((e) => e.cat === 'tag' && e.hostId === id && e.viewId === plan.id);

// ---- hover and click
const roomTag = new TagTool('room');
ok(roomTag.name === 'tag-room' && roomTag.label === 'Tag Room' && !roomTag.wantsSnap(), 'Tag Room is a tool of its own, and does not snap');
under = [wall, r1];
roomTag.onMove({ sx: 0, sy: 0 }, v);
ok(v.hover === r1, `hovering marks the room under the cursor, not the wall (${v.hover})`);
under = [];
roomTag.onMove({ sx: 0, sy: 0 }, v);
roomTag.onDown({ sx: 0, sy: 0 }, v);
ok(v.hover === null && [...doc.elements()].every((e) => e.cat !== 'tag'), 'with nothing under the cursor nothing is marked, and a click tags nothing');
under = [r1];
roomTag.onDown({ sx: 0, sy: 0 }, v);
const t1 = tagsOf(r1)[0];
ok(tagsOf(r1).length === 1 && t1.leader === false && Array.isArray(t1.off) && t1.off.every(Number.isFinite), 'a click tags the room in this plan, with no leader and an offset of its own');
roomTag.onDown({ sx: 0, sy: 0 }, v);
ok(tagsOf(r1).length === 1 && /already tagged/.test(toasts.at(-1)?.[0] || ''), `a second click tags it again in no way, and says so (${toasts.at(-1)?.[0]})`);

// ---- a leader, and its arrowhead remembered
const byLayer = new TagTool();
ok(byLayer.name === 'tag' && byLayer.label === 'Tag by Layer', 'Tag by Layer is the other');
const [leaderOpt, arrowOpt] = byLayer.options();
leaderOpt.onChange(true);
const other = arrowOpt.options.map(([val]) => val).find((a) => a !== arrowOpt.value);
arrowOpt.onChange(other);
under = [r2];
byLayer.onDown({ sx: 0, sy: 0 }, v);
const t2 = tagsOf(r2)[0];
ok(t2?.leader === true && t2.arrow === other && app.toolMemory.tagArrow === other, `with Leader on, the tag has a leader with the arrowhead chosen (${t2?.arrow}), which is remembered`);
ok(new TagTool().options()[1].value === other, 'and the next Tag tool starts with that arrowhead');
let started = '';
app.ui.setPrompt = (t) => { started = t; };
roomTag.start();
const roomPrompt = started;
byLayer.start();
ok(/room/.test(roomPrompt) && /element/.test(started), `each says what to click (${roomPrompt} / ${started})`);

// ---- Tag All
ok(tagAll(null, ['room']) === 0 && tagAll({ ...v, kind: 'section' }, ['room']) === 0, 'Tag All tags nothing outside a plan');
const before = [...doc.elements()].filter((e) => e.cat === 'tag').length;
const n = tagAll(v, ['room', 'door', 'window']);
ok(n === 0 && [...doc.elements()].filter((e) => e.cat === 'tag').length === before, 'Tag All leaves what is tagged, and what is only on the storey below (r3)');
doc.run('Untag', () => doc.delEl(t1.id));
ok(tagAll(v, ['room', 'door', 'window']) === 1 && tagsOf(r1).length === 1 && tagsOf(r3).length === 0 && tagsOf(wall).length === 0,
  'Tag All tags what the plan shows of its own storey that has no tag yet, of the classes asked for only');

// ---- the head's grip
const tag = tagsOf(r1)[0];
const gv = { ...v, displayList: () => ({ byId: new Map([[tag.id, [{ t: 'text', p: [1000, 2000] }]]]) }) };
const [grip] = CATS.tag.grips(tag, gv);
ok(grip?.id === tag.id && grip.p[0] === 1000 && grip.p[1] === 2000, "a tag's head is a grip in a plan, where its text is");
const off0 = tag.off;
grip.drop([1500, 2300]);
const off1 = doc.el(tag.id).off;
ok(off1[0] === off0[0] + 500 && off1[1] === off0[1] + 300, `dropped elsewhere, the tag's offset moves by as much ([${off0}] -> [${off1}])`);
ok(CATS.tag.grips(tag, { ...v, displayList: () => ({ byId: new Map() }) }).length === 0, 'a tag the plan does not draw has no grip');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
