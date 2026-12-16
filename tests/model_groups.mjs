// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Model groups (src/model/groups.js): a pinned group stays whole; Edit Group with a full undo history.
// Run:  node tests/model_groups.mjs
//   pinned   a pinned group, selected (the group and all it holds): Nudge, the Move tool, Delete and
//            its Origin X leave it and all it holds as they were; Edit Group > Finish then changes no
//            other copy. While it is edited, its members move. With pinned elements not to be selected,
//            a click on what it holds does not select it (src/ui/selectable.js); while it is edited, it does.
//   history  with the undo history at its most (300 steps), Edit Group > Cancel takes back what was
//            done in it and Finish makes it one step; undone past where it began, Cancel takes back
//            no more than was done since
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { actions } = await import('../src/kernel/actions.js');
const { commands } = await import('../src/ui/commands.js');
const { MoveTool } = await import('../src/tools/modify.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { createGroup, placeGroup, normalizeSelection, beginGroupEdit, finishGroupEdit, cancelGroupEdit, endGroupEdit, descendants, moveGroupTo, groupCandidates } = await import('../src/model/groups.js');
const { pickable, selectable } = await import('../src/ui/selectable.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const doc = newProject({ clientId: 'grp001', user: 'Tester' });
app.doc = doc; app.regen = new Regen(doc); app.selection = new Set();
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setPrompt() {}, setSelection(ids) { app.selection = new Set(ids); } };
doc.bus.on('change', ({ changes }) => app.regen.invalidate(changes));
actions.setContext(() => ({ doc, app }));
const [L1, L2] = doc.levels();

// ---------------------------------------------------------------- pinned
{
  let w1, g1, g2, type;
  doc.run('Walls', () => {
    w1 = doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, 0], b: [6000, 0], baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id;
    const r = createGroup([w1], {}, doc); g1 = r.group.id; type = r.type.id;
  });
  doc.run('Place', () => { g2 = placeGroup(type, [0, 20000], L1.id); });
  doc.run('Pin', () => doc.setEl(g1, { pinned: true }));
  const where = () => JSON.stringify([doc.el(g1)?.p, doc.el(w1)?.a, doc.el(w1)?.b]);
  const other = () => JSON.stringify(descendants(g2, doc).map((id) => doc.el(id)).filter((e) => e.cat === 'wall').map((e) => [e.a, e.b]));
  const at = where(), otherAt = other();
  const sel = normalizeSelection([w1]); // (a click on the wall selects its group and all it holds)
  app.selection = new Set(sel);
  commands.nudge([1000, 0]);
  ok(sel[0] === g1 && sel.includes(w1) && where() === at, 'Nudge leaves a pinned group and what it holds');
  app.ui.activeView = { kind: 'plan' };
  const move = new MoveTool(false);
  move.start();
  if (move.ids?.length) move.apply([1000, 0]);
  ok(!move.ids?.length && where() === at, 'and so does the Move tool');
  doc.run('Origin', () => moveGroupTo(g1, [5000, 5000], doc));
  ok(where() === at, 'and setting its origin');
  beginGroupEdit(g1, doc);
  finishGroupEdit(doc);
  ok(other() === otherAt, 'Edit Group > Finish then leaves its other copy where it was');
  const r = await actions.run('model.delete', { ids: sel });
  ok(r.deleted === 0 && where() === at, 'Delete leaves what it holds, as it leaves the group');
  // what a click under the pointer can select (src/tools/select.js): the candidates selectable, groups first
  const clicked = () => groupCandidates(pickable([{ id: w1 }])).map((c) => c.id);
  app.prefs = { selPinned: true };
  ok(clicked()[0] === g1, 'a click on what a pinned group holds selects the group');
  app.prefs = { selPinned: false };
  ok(!clicked().length && !selectable(g1) && !selectable(w1), 'with pinned elements not to be selected, it selects nothing: what it holds is pinned with it');
  beginGroupEdit(g1, doc);
  ok(clicked()[0] === w1, 'while the group is edited, a click selects what it holds');
  endGroupEdit();
  app.prefs = {};
  // while it is edited, what it holds is edited
  beginGroupEdit(g1, doc);
  const x0 = doc.el(w1)?.a[0];
  app.selection = new Set(normalizeSelection([w1]));
  commands.nudge([1000, 0]);
  ok(doc.el(w1)?.a[0] === x0 + 1000, 'while it is edited, its members move');
  endGroupEdit();
}

// ---------------------------------------------------------------- history
{
  let w, g;
  doc.run('Wall', () => {
    w = doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, 40000], b: [6000, 40000], baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id;
    g = createGroup([w], {}, doc).group.id;
  });
  for (let i = 0; i < 320; i++) doc.run(`Note ${i}`, () => doc.patchMeta('info', { note: `n${i}` })); // (a long session: the oldest steps have gone)
  const end = () => doc.el(w).b[0];
  beginGroupEdit(g, doc);
  doc.run('End', () => doc.setEl(w, { b: [9000, 40000] }));
  doc.run('End', () => doc.setEl(w, { b: [9500, 40000] }));
  cancelGroupEdit(doc);
  ok(end() === 6000 && doc.info.note === 'n319', 'with the undo history full, Cancel takes back what was done in Edit Group, and nothing before it');
  beginGroupEdit(g, doc);
  doc.run('End', () => doc.setEl(w, { b: [9000, 40000] }));
  doc.run('End', () => doc.setEl(w, { b: [9500, 40000] }));
  finishGroupEdit(doc);
  const top = doc.undoStack.at(-1).name, below = doc.undoStack.at(-2).name;
  ok(end() === 9500 && top === 'Edit Group' && below === 'Note 319', `and Finish makes it one step (the last two: ${below}, ${top})`);
  // undone past where it began
  beginGroupEdit(g, doc);
  doc.run('End', () => doc.setEl(w, { b: [8000, 40000] }));
  doc.undo(); doc.undo(); // (the edit, and the step before Edit Group began)
  doc.run('End', () => doc.setEl(w, { b: [7000, 40000] }));
  cancelGroupEdit(doc);
  ok(end() === 6000 && doc.info.note === 'n319', 'undone past where it began, Cancel takes back only what was done since');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
