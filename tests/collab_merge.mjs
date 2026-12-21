// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How concurrent edits merge: node tests/collab_merge.mjs
//
// Two to four copies of a project joined through the loopback server (tests/collab/). Different
// fields of one record both survive; the same field goes to whoever the server put last; a record
// someone deleted stays deleted and the editor is told; undo restores only one's own fields and
// skips those somebody else has changed since; what arrives during a transaction is applied when
// it ends; settings are separate records; ids never collide; an older project's single settings
// record is taken apart on opening; a record taken out and put back in one step keeps its place on
// every copy, and so does one Undo brings back; an Undo or Redo the server refuses leaves its step to be
// taken again.
import fs from 'node:fs';
import { dependants } from './harness.mjs';

const { Doc, FORMAT_VERSION, SETTINGS_REST, SETTINGS_RECORDS } = await import('../src/model/doc.js');
const { newProject } = await import('../src/model/template.js');
const { canonical, toOps, composeChanges } = await import('../src/kernel/changes.js');
const { ChangeLog } = await import('../src/kernel/changelog.js');
const { openRoom } = await import('./collab/room.mjs');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };

// a small project: one wall to argue over
const base = newProject({ clientId: 'base01', user: 'Base' });
const L1 = base.levels()[0].id;
let wallId;
base.run('Wall', () => { wallId = base.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: L1, a: [0, 0], b: [6000, 0], height: 3000, baseOffset: 0 }).id; });
const otherType = base.typesOf('wall').find((t) => t.id !== 'wt-gen200').id;

// ---------------------------------------------------------------- different fields of one record
{
  const r = await openRoom(2, base);
  const [A, B] = r.docs;
  A.run('Height', () => A.setEl(wallId, { height: 4200 }));
  B.run('Type', () => B.setEl(wallId, { typeId: otherType }));
  ok(A.el(wallId).typeId === 'wt-gen200' && B.el(wallId).height === 3000, 'before they sync, each sees only its own edit');
  r.sync();
  ok(A.el(wallId).height === 4200 && A.el(wallId).typeId === otherType && r.same(), 'two people editing different fields of one wall: both edits survive on both copies');
  const set = r.server.log[0];
  ok(set.ops.length === 1 && set.ops[0].op === 'set' && set.ops[0].field === 'height' && set.ops[0].value === 4200 && set.ops[0].prev === 3000 && set.seq === 1 && set.user === 'User 1' && set.name === 'Height' && !!set.txId && !!set.time,
    'a change set carries field-level operations with the previous value, and user, time, name, txId and sequence number');
}

// ---------------------------------------------------------------- a record taken out and put back in one step
// (to the other copies it is a record whose fields changed, which stays where it is: so it does here)
{
  const b2 = newProject({ clientId: 'base02', user: 'Base' });
  const M1 = b2.levels()[0].id;
  const ids = [];
  b2.run('Walls', () => { for (let i = 0; i < 4; i++) ids.push(b2.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: M1, a: [i * 7000, 0], b: [i * 7000 + 6000, 0], height: 3000, baseOffset: 0 }).id); });
  const r = await openRoom(2, b2);
  const [A, B] = r.docs;
  A.run('Replace', () => { const w = A.el(ids[1]); A.delEl(ids[1]); A.addEl({ ...w, height: 3300 }); });
  r.sync();
  const order = (d) => [...d.c.elements.keys()].filter((k) => ids.includes(k)).map((k) => ids.indexOf(k)).join('');
  ok(order(A) === '0123' && order(B) === '0123' && r.same() && B.el(ids[1]).height === 3300, `a record taken out and put back in one step keeps its place on every copy (${order(A)}, ${order(B)})`);
}

// ---------------------------------------------------------------- Undo in a shared session puts a record back in its place
// (its change set says which record it follows, and every copy puts it there; while change sets of ours
// wait, the records stand in the confirmed order with ours replayed on top)
{
  const b3 = newProject({ clientId: 'base03', user: 'Base' });
  const M1 = b3.levels()[0].id;
  const ids = [];
  b3.run('Walls', () => { for (let i = 0; i < 5; i++) ids.push(b3.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: M1, a: [i * 7000, 0], b: [i * 7000 + 6000, 0], height: 3000, baseOffset: 0 }).id); });
  const order = (d) => [...d.c.elements.keys()].filter((k) => ids.includes(k)).map((k) => ids.indexOf(k)).join('');
  const r = await openRoom(3, b3, { net: { seed: 9, latency: [5, 60] } });
  const [A, B, C] = r.docs;
  A.run('Delete', () => A.delEl(ids[2]));
  r.sync();
  A.undo();
  r.sync();
  const simple = [order(A), order(B), order(C)];
  ok(simple.every((o) => o === '01234') && r.same(), `Undo of a delete in a shared session puts the record back in its place on every copy (${simple.join(', ')})`);
  // the record it follows taken out by a later change of ours not yet confirmed, and others editing meanwhile
  A.run('Delete again', () => A.delEl(ids[2]));
  r.sync();
  A.undo(); // (2 goes back after 1)
  A.run('Delete 1', () => A.delEl(ids[1]));
  B.run('Delete 4', () => B.delEl(ids[4]));
  C.run('Wall', () => C.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: M1, a: [0, 9000], b: [6000, 9000], height: 3000, baseOffset: 0 }));
  r.sync();
  const busy = [order(A), order(B), order(C)];
  ok(busy.every((o) => o === '023') && r.same(), `and when the record it follows is taken out by a later change not yet confirmed, while others edit, every copy still agrees (${busy.join(', ')})`);
}

// ---------------------------------------------------------------- the same field: the server's order decides
{
  const r = await openRoom(3, base, { net: { seed: 3, latency: [5, 50] } });
  const [A, B, C] = r.docs;
  A.run('A', () => A.setEl(wallId, { height: 4000 }));
  B.run('B', () => B.setEl(wallId, { height: 5000 }));
  C.run('C', () => C.setEl(wallId, { height: 6000 }));
  r.sync();
  const last = r.server.log.at(-1);
  const want = last.ops[0].value;
  ok(r.same() && A.el(wallId).height === want && [4000, 5000, 6000].includes(want), `three people set the same field: all copies end with the server's last one (${last.user}: ${want})`);
}

// ---------------------------------------------------------------- edit versus delete
{
  const r2 = await openRoom(2, base);
  const [A2, B2] = r2.docs;
  const told = [];
  A2.bus.on('dropped', (d) => told.push(d));
  B2.run('Delete Wall', () => B2.delEl(wallId)); // on its way to the server ...
  A2.run('Raise Wall', () => A2.setEl(wallId, { height: 9000 })); // ... A edits it before hearing of the delete
  r2.sync();
  ok(!A2.el(wallId) && !B2.el(wallId) && r2.same(), 'edit versus delete: the wall is deleted on both copies');
  ok(told.length === 1 && told[0].name === 'Raise Wall' && told[0].id === wallId && told[0].reason === 'deleted' && told[0].by === 'User 2', 'the editor is told their change was dropped because the element was deleted, and by whom');
  ok(A2.undo() === 'Raise Wall' && !A2.el(wallId), 'undoing the dropped edit does nothing: the wall stays deleted');
  r2.sync();
  ok(r2.same(), 'and the copies still agree');

  // the other order: the edit is sequenced first, then the delete
  const r3 = await openRoom(2, base, { net: { latency: [1, 1] } });
  const [A3, B3] = r3.docs;
  A3.run('Raise Wall', () => A3.setEl(wallId, { height: 9000 }));
  r3.net.runFor(0.5);
  B3.run('Delete Wall', () => B3.delEl(wallId));
  r3.sync();
  ok(!A3.el(wallId) && !B3.el(wallId) && r3.same(), 'delete after edit: deleted on both');
}

// ---------------------------------------------------------------- field-level undo
{
  const r = await openRoom(2, base);
  const [A, B] = r.docs;
  A.run('Resize', () => A.setEl(wallId, { height: 4500, baseOffset: 300 }));
  r.sync();
  B.run('Height', () => B.setEl(wallId, { height: 5200 }));
  r.sync();
  let evt = null;
  A.bus.on('change', (e) => { if (e.kind === 'undo') evt = e; });
  ok(A.undo() === 'Resize', 'undo after someone else changed one of the two fields');
  r.sync();
  ok(A.el(wallId).baseOffset === 0 && A.el(wallId).height === 5200 && r.same(), 'undo restores the field only this user changed and leaves the field someone else has changed since');
  ok(evt?.skipped === 1 && evt.skippedFields[0].field === 'height' && evt.skippedFields[0].why === 'changed', 'and reports the field it skipped');
  ok(A.redo() === 'Resize' && A.el(wallId).baseOffset === 300 && A.el(wallId).height === 5200, 'redo puts back only what the undo took');
  r.sync();
  ok(r.same() && B.el(wallId).baseOffset === 300, 'undo and redo reach the others as change sets');
  ok(r.server.log.some((s) => s.kind === 'undo' && s.name === 'Undo Resize') && r.server.log.some((s) => s.kind === 'redo'), 'they are sequenced like any other change set');

  // undo of a new element someone else has since changed: it stays
  let id2;
  A.run('New Wall', () => { id2 = A.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: L1, a: [0, 2000], b: [4000, 2000], height: 3000 }).id; });
  r.sync();
  B.run('Their change', () => B.setEl(id2, { height: 3600 }));
  r.sync();
  A.undo();
  r.sync();
  ok(A.el(id2)?.height === 3600 && B.el(id2) && r.same(), 'undoing "New Wall" leaves the wall when someone else has changed it since');
}

// ---------------------------------------------------------------- arriving during a transaction
{
  const r = await openRoom(2, base);
  const [A, B] = r.docs;
  B.run('Their height', () => B.setEl(wallId, { height: 7000 }));
  A.begin('My offset');
  A.setEl(wallId, { baseOffset: 150 });
  r.net.run(); // B's change arrives while A's transaction is open
  ok(A.el(wallId).height === 3000 && A.inbox?.length === 1, 'a remote change set that arrives during a local transaction waits');
  A.commit();
  ok(A.el(wallId).height === 7000 && A.el(wallId).baseOffset === 150 && !A.inbox?.length, 'it is applied when the transaction commits, under the local change');
  r.sync();
  ok(r.same() && B.el(wallId).baseOffset === 150, 'both copies agree afterwards');

  B.run('Their height', () => B.setEl(wallId, { height: 7500 }));
  A.begin('Abandoned');
  A.setEl(wallId, { baseOffset: 999 });
  r.net.run();
  A.rollback();
  ok(A.el(wallId).height === 7500 && A.el(wallId).baseOffset === 150, 'and after a rollback too');
  r.sync();
  ok(r.same(), 'rollback: copies agree');

  // the same field, written locally in a transaction that was open when theirs arrived
  B.run('Theirs', () => B.setEl(wallId, { height: 1111 }));
  A.begin('Mine');
  A.setEl(wallId, { height: 2222 });
  r.net.run();
  A.commit();
  r.sync();
  ok(r.same() && A.el(wallId).height === 2222, 'same field: theirs was sequenced first, ours after, so ours stands on every copy');
  A.undo();
  r.sync();
  ok(r.same() && A.el(wallId).height === 1111, 'undoing ours goes back to theirs, not to what was there before both');
}

// ---------------------------------------------------------------- latency, reordering, a lost connection
{
  const r = await openRoom(4, base, { net: { seed: 11, latency: [5, 80], reorder: 0.4 } });
  const [A, B, C, D] = r.docs;
  const made = [];
  for (let round = 0; round < 12; round++) {
    r.docs.forEach((d, i) => {
      d.run(`Round ${round} by ${i}`, () => {
        made.push(d.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: L1, a: [round * 1000, i * 1000], b: [round * 1000 + 800, i * 1000], height: 3000 }).id);
        d.setEl(wallId, { [`f${i}`]: round, height: 3000 + round * 10 + i });
        const mine = made.filter((id) => d.el(id));
        if (round % 3 === 2 && mine.length > 2) d.delEl(mine[(round + i) % mine.length]);
      });
    });
    if (round === 4) r.providers[2].drop();           // C loses its connection, keeps working
    if (round === 8) await r.clients[2].connect();    // and comes back
    r.net.runFor(30);
  }
  r.sync();
  ok(r.same(), `four people, latency and reordering, one of them offline for a while: all copies agree${r.same() ? '' : `\n${r.diff(0, 2)}`}`);
  ok(A.el(wallId).f0 === 11 && A.el(wallId).f1 === 11 && A.el(wallId).f2 === 11 && A.el(wallId).f3 === 11, 'every person\'s own field survived');
  ok(r.server.log.every((s, i) => s.seq === i + 1) && new Set(r.server.log.map((s) => s.txId)).size === r.server.log.length, 'the server sequenced every change set once, in one order');
  ok(B.seq === r.server.seq && C.seq === r.server.seq && D.seq === r.server.seq, 'every copy has applied up to the last sequence number');
}

// ---------------------------------------------------------------- a change set the server refuses
{
  const r = await openRoom(2, base, { validate: (set) => (set.name === 'Forbidden' ? 'Not allowed here' : null) });
  const [A] = r.docs;
  const rejected = [];
  A.bus.on('rejected', (e) => rejected.push(e));
  const before = r.order(0);
  A.run('Fine', () => A.setEl(wallId, { height: 3300 }));
  A.run('Forbidden', () => { A.setEl(wallId, { height: 8888, baseOffset: 77 }); A.delEl(L1); });
  A.run('After', () => A.setEl(wallId, { height: 3400 }));
  ok(!A.el(L1) && A.el(wallId).baseOffset === 77, 'a change is applied here at once, before the server has seen it');
  r.sync();
  ok(rejected.length === 1 && rejected[0].name === 'Forbidden' && rejected[0].reason === 'Not allowed here', 'the sender hears that the server refused it, and why');
  ok(A.el(L1) && A.el(wallId).baseOffset === 0 && A.el(wallId).height === 3400 && r.same(), 'the refused change is taken back out; what was done after it stands');
  ok(r.order(0) === before, 'a record the refused change had deleted is back in its old place');
  ok(!A.undoStack.some((e) => e.name === 'Forbidden') && A.undoStack.at(-1).name === 'After', 'it is no longer an undo step');
}

// ---------------------------------------------------------------- an Undo or Redo the server refuses
{
  let refuse = '';
  const r = await openRoom(2, base, { validate: (set) => (set.name === refuse ? 'Not allowed here' : null) });
  const [A, B] = r.docs;
  const names = (stack) => stack.map((e) => e.name).join();
  A.run('Height', () => A.setEl(wallId, { height: 4200 }));
  r.sync();
  refuse = 'Undo Height';
  A.undo();
  r.sync();
  ok(A.el(wallId).height === 4200 && names(A.undoStack) === 'Height' && names(A.redoStack) === '' && r.same(), 'an Undo the server refuses is taken back, and its step is back on the undo stack');
  refuse = '';
  A.undo();
  r.sync();
  ok(A.el(wallId).height === 3000 && B.el(wallId).height === 3000 && names(A.redoStack) === 'Height' && r.same(), 'and Undo takes the step back again');
  refuse = 'Redo Height';
  A.redo();
  r.sync();
  ok(A.el(wallId).height === 3000 && names(A.undoStack) === '' && names(A.redoStack) === 'Height' && r.same(), 'a Redo the server refuses is taken back, and its step is back on the redo stack');
  refuse = '';
  A.redo();
  r.sync();
  ok(A.el(wallId).height === 4200 && B.el(wallId).height === 4200 && names(A.undoStack) === 'Height' && r.same(), 'and Redo brings the step back again');
}

// ---------------------------------------------------------------- settings are separate records
{
  const r = await openRoom(2, base);
  const [A, B] = r.docs;
  A.run('Units', () => A.patch('meta', 'settings', { units: { length: 'm', decimals: 2 } }));
  B.run('Massing', () => B.patch('meta', 'settings', { massing: { floorHeight: 3600 } }));
  r.sync();
  ok(A.settings.units.length === 'm' && A.settings.massing.floorHeight === 3600 && B.settings.units.decimals === 2 && r.same(), 'two people changing different settings: both survive');
  A.run('Site', () => A.patch('meta', 'settings', { massing: { ...A.settings.massing, climate: 'temperate' } }));
  r.sync();
  A.run('Site latitude', () => A.patch('meta', 'settings', { massing: { ...A.settings.massing, lat: 45 } }));
  B.run('Site climate', () => B.patch('meta', 'settings', { massing: { ...B.settings.massing, climate: 'arid' } }));
  r.sync();
  ok(A.settings.massing.lat === 45 && A.settings.massing.climate === 'arid' && A.settings.massing.floorHeight === 3600 && r.same(), 'two fields of the same settings, changed by two people: both survive');
  ok(A.meta('project.units') && A.meta('massing.settings') && A.meta('project.defaults') && A.meta('project.marks') && A.meta(SETTINGS_REST) && !A.meta('settings'),
    'settings are kept as one record per namespace (project.units, massing.settings, project.defaults, ...)');
  A.run('Marks', () => A.patch('meta', 'settings', { nextMark: { ...A.settings.nextMark, door: 12 } }));
  B.run('Marks', () => B.patch('meta', 'settings', { nextMark: { ...B.settings.nextMark, window: 7 } }));
  r.sync();
  ok(A.settings.nextMark.door === 12 && A.settings.nextMark.window === 7 && r.same(), 'counters of different categories do not overwrite each other');
}

// ---------------------------------------------------------------- an older project file
{
  const old = JSON.parse(JSON.stringify(base.toJSON()));
  const s = base.settings;
  for (const id of Object.keys(old.meta)) if (id !== 'info') delete old.meta[id];
  old.meta.settings = { id: 'settings', ...s, massing: { id: 'site', lat: 45, climate: 'temperate' }, steel: { standard: 'code A' }, openingView: 'v1' };
  old.version = 1;
  delete old.assets;
  const d = new Doc(old, { clientId: 'old001' });
  ok(!d.meta('settings') && d.meta('massing.settings').lat === 45 && d.meta('project.units').length === 'mm' && d.meta(SETTINGS_REST).openingView === 'v1', 'a project saved with one settings record opens with it taken apart');
  ok(canonical(d.settings) === canonical({ ...s, massing: { id: 'site', lat: 45, climate: 'temperate' }, steel: { standard: 'code A' }, openingView: 'v1' }), 'and reads back exactly the same settings (a field called "id" included)');
  const again = new Doc(JSON.parse(JSON.stringify(d.toJSON())), { clientId: 'old002' });
  ok(d.toJSON().version === FORMAT_VERSION && FORMAT_VERSION === 2 && canonical(again.settings) === canonical(d.settings), 'it is saved in the new form and opens the same again');
}

// ---------------------------------------------------------------- settings of features this edition does not have
// A project saved by an edition with more features may hold their settings, as records of their own
// ('rebar.settings', 'steel.settings') or as fields of its one old settings record: it opens, and they are kept
// as they were. This edition names no records for them: a setting of that name it is given is one of the rest.
// A plugin of such an edition names its record (registerSettingsRecord): the record is then read and written as
// that key of doc.settings, not split from a copy with the rest.
{
  const saved = JSON.parse(JSON.stringify(base.toJSON()));
  saved.meta['rebar.settings'] = { id: 'rebar.settings', cover: 40 };
  saved.meta['steel.settings'] = { id: 'steel.settings', standard: 'code A' };
  let d = null, threw = '';
  try { d = new Doc(saved, { clientId: 'more01' }); } catch (e) { threw = e.message; }
  const again = d && JSON.parse(JSON.stringify(d.toJSON()));
  ok(!threw && d.meta('rebar.settings')?.cover === 40 && d.meta('steel.settings')?.standard === 'code A' && again.meta['rebar.settings'].cover === 40 && again.meta['steel.settings'].standard === 'code A'
    && d.settings.units.length === base.settings.units.length, `a project with records of settings for features this edition does not have opens, and saves them as they were${threw ? ` (${threw})` : ''}`);
  const old = JSON.parse(JSON.stringify(base.toJSON()));
  for (const id of Object.keys(old.meta)) if (id !== 'info') delete old.meta[id];
  old.meta.settings = { id: 'settings', ...base.settings, rebar: { cover: 40 }, steel: { standard: 'code A' } };
  old.version = 1;
  delete old.assets;
  const o = new Doc(old, { clientId: 'more02' });
  ok(o.settings.rebar.cover === 40 && o.settings.steel.standard === 'code A' && o.meta(SETTINGS_REST).rebar?.cover === 40, 'nor does one saved with a single settings record: they are read with the rest');
  const n = new Doc(JSON.parse(JSON.stringify(base.toJSON())), { clientId: 'more03' });
  n.run('Other', () => n.patch('meta', 'settings', { rebar: { cover: 50 }, steel: { standard: 'code B' } }));
  ok(!Object.values(SETTINGS_RECORDS).some((id) => /rebar|steel/.test(id)) && !n.meta('rebar.settings') && !n.meta('steel.settings') && n.meta(SETTINGS_REST).rebar?.cover === 50 && n.settings.steel.standard === 'code B',
    'and it writes no record of its own for them: given such settings, it keeps them with the rest');
  const { registerSettingsRecord } = await import('../src/plugin/model.js');
  registerSettingsRecord('steel', 'steel.settings');
  let refused = 0;
  for (const [k, id] of [['steel', 'other.settings'], ['frame', 'steel.settings'], ['units', 'x.settings'], ['__proto__', 'p.settings'], ['frame', 'project.settings'], ['frame', 'frame']]) {
    try { registerSettingsRecord(k, id); } catch { refused++; }
  }
  const p = new Doc(JSON.parse(JSON.stringify(saved)), { clientId: 'more04' });
  const read = p.settings.steel?.standard;
  p.run('Standard', () => p.patch('meta', 'settings', { steel: { standard: 'code C' } }));
  ok(read === 'code A' && p.meta('steel.settings')?.standard === 'code C' && p.settings.steel.standard === 'code C' && p.meta(SETTINGS_REST).steel === undefined && refused === 6,
    `a record a plugin names (registerSettingsRecord) is read and written as its key of the settings, with no copy with the rest; a key or record named already, or not a settings record, is refused (${read}; ${JSON.stringify(p.meta('steel.settings'))}; ${refused} of 6 refused)`);
}

// ---------------------------------------------------------------- whose settings records are
// The kernel names its own (project.units and so on), and the massing plugin names Massing Settings' as it loads:
// the record, with what other plugins keep in it, is read, changed and saved the same with the plugin unloaded.
{
  const kernel = fs.readFileSync(new URL('../src/model/projectJson.ts', import.meta.url), 'utf8').match(/export const SETTINGS_RECORDS = \{([^}]*)\}/)[1];
  const named = [...kernel.matchAll(/'([^']+)'/g)].map(([, id]) => id);
  ok(SETTINGS_RECORDS.massing === 'massing.settings' && named.length === 3 && named.every((id) => id.startsWith('project.')), `the kernel names its own settings records alone (${named.join(', ')}); a plugin names the massing settings'`);
  const { plugins } = await import('../src/kernel/plugins.js');
  const json = JSON.parse(JSON.stringify(base.toJSON()));
  json.meta['massing.settings'] = { id: 'massing.settings', lat: 45, lon: 9, zoning: { far: 2 } };
  const change = (north) => {
    const d = new Doc(JSON.parse(JSON.stringify(json)), { clientId: 'mass01' });
    d.run('North', () => d.patch('meta', 'settings', { massing: { ...d.settings.massing, north } }));
    return canonical([d.settings.massing, d.toJSON().meta['massing.settings'], d.meta(SETTINGS_REST)?.massing ?? null]);
  };
  const on = change(12), back = [...dependants('massing-modelling'), 'massing-modelling'];
  for (const id of back) await plugins.deactivate(id);
  const off = change(12);
  await plugins.activate(back.reverse());
  ok(on === off && on === change(12) && on === canonical([{ lat: 45, lon: 9, zoning: { far: 2 }, north: 12 }, { id: 'massing.settings', lat: 45, lon: 9, zoning: { far: 2 }, north: 12 }, null]),
    `a project's massing settings, with what other plugins keep there, are read, changed and saved as that record, with the plugin and while it is unloaded (${on})`);
}

// ---------------------------------------------------------------- ids
{
  const ids = new Set();
  let n = 0;
  const same = [new Doc(null, { clientId: 'same01' }), new Doc(null, { clientId: 'same01' }), new Doc(null, { clientId: 'same02' })];
  for (const d of same) for (let i = 0; i < 3000; i++) { ids.add(d.newId('e')); n++; }
  ok(ids.size === n, 'ids never collide: two sessions of one client and another client, 9000 ids, all different');
  const d = same[0];
  ok(d.newId('e').includes('same01') && d.session.length >= 10 && same[0].session !== same[1].session, 'an id carries the whole client id and a tag of its own session');
  const seq = []; for (let i = 0; i < 2000; i++) seq.push(d.newId('e'));
  ok(seq.every((id, i) => !i || seq[i - 1] < id), 'ids of one session sort in the order they were made, well past 1296 of them');
}

// ---------------------------------------------------------------- one step from several, change log
{
  const d = new Doc(JSON.parse(JSON.stringify(base.toJSON())), { clientId: 'sq0001', user: 'Sq' });
  const log = new ChangeLog(d);
  const from = d.undoStack.length;
  d.run('One', () => d.setEl(wallId, { height: 3100 }));
  d.run('Two', () => d.setEl(wallId, { height: 3200, baseOffset: 50 }));
  let extra;
  d.run('Three', () => { extra = d.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: L1, a: [0, 0], b: [1, 1] }).id; });
  const e = d.squashUndo(from, 'All three');
  ok(d.undoStack.length === from + 1 && e.name === 'All three' && e.changes.length === 2, 'several undo steps become one');
  ok(toOps(e.changes).filter((o) => o.op === 'set').map((o) => `${o.field}:${o.prev}>${o.value}`).sort().join() === 'baseOffset:0>50,height:3000>3200', 'the one step writes each field once, from its first value to its last');
  d.undo();
  ok(d.el(wallId).height === 3000 && d.el(wallId).baseOffset === 0 && !d.el(extra), 'undoing it takes all of it back');
  ok(composeChanges([[{ coll: 'elements', id: 'x', before: undefined, after: { id: 'x' } }], [{ coll: 'elements', id: 'x', before: { id: 'x' }, after: undefined }]]).length === 0, 'made and removed again is no change');
  const who = log.whoChanged('elements', wallId);
  ok(who?.user === 'Sq' && who.name === 'Undo All three' && who.kind === 'undo' && log.recent(2).length === 2 && log.recent(1)[0] === who, 'the change log answers who changed a record last, and lists recent change sets');
}

// ---------------------------------------------------------------- blobs
{
  const d = new Doc(JSON.parse(JSON.stringify(base.toJSON())), { clientId: 'blob01', user: 'Blob' });
  const sets = [];
  d.bus.on('commit', (s) => sets.push(s));
  const big = 'LINE\n'.repeat(50000);
  let hash;
  d.run('Link', () => { hash = d.addAsset(big, { name: 'site.dxf', type: 'dxf' }); d.setEl(wallId, { underlay: hash }); });
  ok(/^[0-9a-f]{64}$/.test(hash) && d.c.assets.get(hash).size === big.length && d.asset(hash) === big, 'bulky data goes to the blob store under the hash of its content; the document keeps a small record');
  ok(JSON.stringify(sets[0].ops).length < 600 && JSON.stringify(sets[0].ops).includes(hash), 'the change set carries the hash, never the data');
  const file = JSON.parse(JSON.stringify(d.toJSON()));
  const back = new Doc(file, { clientId: 'blob02' });
  ok(back.asset(hash) === big && back.el(wallId).underlay === hash, 'a saved project carries its blobs and opens with them');
  const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253]);
  let h2;
  d.run('Image', () => { h2 = d.addAsset(bytes, { type: 'image/png' }); });
  const back2 = new Doc(JSON.parse(JSON.stringify(d.toJSON())), { clientId: 'blob03' });
  ok([...back2.asset(h2)].join() === [...bytes].join(), 'bytes survive the round trip too');
  const { sha256 } = await import('../src/kernel/blobs.js');
  ok(sha256('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' && sha256('') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'the hash is SHA-256');
}

// ---------------------------------------------------------------- frozen records
{
  const d = new Doc(JSON.parse(JSON.stringify(base.toJSON())), { clientId: 'frz001' });
  let threw = 0;
  try { d.el(wallId).height = 1; } catch { threw++; }
  try { d.el(wallId).a[0] = 5; } catch { threw++; }
  try { d.settings.units = {}; } catch { threw++; }
  let made;
  d.run('x', () => { made = d.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: L1, a: [0, 0], b: [1, 1] }); });
  try { made.height = 2; } catch { threw++; }
  ok(Doc.strict && threw === 4 && d.el(wallId).height === 3000, 'in tests the document\'s records are frozen: changing one directly throws');
}

// ---------------------------------------------------------------- what a peer sends is data
// A change set that names a collection the document does not have (an object's own names among
// them) is refused whole, and the rest of the document is as it was.
{
  const doc = newProject({ clientId: 'strayA', user: 'A' });
  const L = doc.levels()[0].id;
  const refused = [];
  doc.bus.on('refused', (e) => refused.push(e));
  const before = JSON.stringify(doc.toJSON());
  const errors = [];
  let seq = 100;
  for (const coll of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'nothing']) {
    const set = { txId: `t-${coll}`, origin: 'strayB', clientId: 'strayB', user: 'B', time: 0, name: 'Stray', seq: ++seq,
      ops: [{ op: 'add', coll: 'elements', id: `ok-${coll}`, value: { id: `ok-${coll}`, cat: 'level', name: 'X', elevation: 0 } }, { op: 'add', coll, id: 'x', value: { id: 'x' } }] };
    try { doc.applyRemote(set); } catch (e) { errors.push(`${coll}: ${e.message}`); }
  }
  ok(!errors.length && refused.length === 5 && refused.every((e) => e.remote && /not a collection/.test(e.reason)) && JSON.stringify(doc.toJSON()) === before && doc.seq === seq,
    `a peer's change set naming __proto__, constructor, toString or another collection that is not one is refused whole, and nothing changes${errors.length ? `: ${errors.join('; ')}` : ''}`);
  const n = doc.c.elements.size;
  let made = null;
  doc.run('After', () => { made = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: L, a: [0, 0], b: [3000, 0], height: 3000, baseOffset: 0 }); });
  ok(doc.c.elements.size === n + 1 && doc.el(made.id)?.cat === 'wall', 'and the document goes on as before');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
