// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The columns rooms bring (Floor Finish, Department, Occupancy, Wall Finish, Ceiling Finish): they
// are arch-rooms' own, not the core's. With rooms and spaces loaded, with rooms alone and with
// spaces alone (the plugin that brings spaces does not require arch-rooms, and spaces name none of them), what
// lists them is as before; a project keeps the values when rooms are not loaded.
// node plugins/arch-rooms/tests/fields.mjs
import { dependants } from '../../../tests/harness.mjs';

const { plugins } = await import('../../../src/kernel/plugins.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { CATS } = await import('../../../src/model/categories.js');
const { INSTANCE, FIELD_DEFS, BUILTIN_FIELDS } = await import('../../../src/model/params.js');
const { fillFields } = await import('../../../src/model/colourFill.js');
const { ruleFields } = await import('../../../src/model/overrides.js');
const { scheduleView } = await import('../../../src/model/views.js');
const { fieldsFor } = await import('../../schedules/scheduleDialog.js');
const { scheduleRows } = await import('../../schedules/scheduleView.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const ROOM_FIELDS = { floorFinish: 'Floor Finish', department: 'Department', occupancy: 'Occupancy', wallFinish: 'Wall Finish', ceilingFinish: 'Ceiling Finish' };
const KEYS = Object.keys(ROOM_FIELDS);
const defined = () => KEYS.every((k) => FIELD_DEFS[k]?.label === ROOM_FIELDS[k] && FIELD_DEFS[k].edit === k && !FIELD_DEFS[k].kind);
const noneDefined = () => !KEYS.some((k) => k in FIELD_DEFS);
// what lists them, in the order each list has them
const ROOM_LISTS = {
  properties: 'level,upperLevel,limitOffset,area,perimeter,heightU,volume,number,name,comments,occupancy,department,floorFinish,wallFinish,ceilingFinish,phase,phaseDemolished',
  colourFill: 'name,number,department,occupancy,level,floorFinish,wallFinish,ceilingFinish,comments,phaseBuilt,area,perimeter,volume,height',
  schedule: 'number,name,level,area,perimeter,height,volume,floorFinish,department,comments,count',
  filters: 'area,comments,fireRating,floorFinish,function,height,length,mark,material,name,number,family,perimeter,level,type,typeMark,volume,width',
};
const roomLists = () => ({
  properties: INSTANCE.room?.map((p) => p.key).join(), colourFill: fillFields('room').map(([k]) => k).join(),
  schedule: fieldsFor('room').join(), filters: ruleFields(['room']).map((f) => f.key).join(),
});
// (where an edition has every column a list had, the list is exactly as it was; an edition without some
// plugins, the open one, lists the same less what those add, in the same order, with all five room columns)
const SPACES = CATS.space?.plugin || null; // (the plugin that brings spaces, where the edition has one)
const ROOMS_BACK = dependants('arch-rooms'), SPACES_BACK = SPACES ? dependants(SPACES) : [];
const sameLists = () => {
  const now = roomLists();
  return Object.keys(ROOM_LISTS).filter((k) => {
    const want = ROOM_LISTS[k].split(','), got = (now[k] || '').split(',');
    if (want.every((x) => got.includes(x))) return now[k] !== ROOM_LISTS[k];
    return !(got.every((x) => want.includes(x)) && want.filter((x) => got.includes(x)).join() === got.join() && KEYS.filter((x) => want.includes(x)).every((x) => got.includes(x)));
  });
};
// what spaces list: none of the five, with or without rooms
const spaceLists = () => [INSTANCE.space.map((p) => p.key), fillFields('space').map(([k]) => k), fieldsFor('space'), ruleFields(['space']).map((f) => f.key)];
const spacesNameNone = () => spaceLists().every((list) => list.length > 5 && !list.some((k) => KEYS.includes(k)));

const doc = buildSampleProject({ clientId: 'roomfld1', user: 'Tester' });
const regen = new Regen(doc);
const room = doc.byCat('room')[0];
doc.run('Finishes', () => doc.setEl(room.id, { floorFinish: 'Oak', department: 'Studio', occupancy: 'Office', wallFinish: 'Paint', ceilingFinish: 'Tile' }));
const values = (el = doc.el(room.id)) => KEYS.map((k) => FIELD_DEFS[k].get(el, { doc, regen })).join();
const sched = { ...scheduleView(doc, 'room', 'Rooms'), fields: ['number', 'name', ...KEYS] };
const cells = () => scheduleRows(doc, regen, sched).rows.find((r) => r.id === room.id)?.cells.map((c) => c.text).join();
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

// ------------------------------------------------ the core
ok(!KEYS.some((k) => k in BUILTIN_FIELDS), "the core's own columns name none of them");

// ------------------------------------------------ rooms and spaces
const row = cells();
ok(defined() && values() === 'Oak,Studio,Office,Paint,Tile', 'with rooms and spaces loaded, the five columns are there and read a room');
ok(!sameLists().length, `rooms list them where they did: Properties, Colour Fill, the schedule's columns, view filters${sameLists().length ? ` (not ${sameLists().join(', ')})` : ''}`);
if (SPACES) ok(spacesNameNone(), 'spaces list none of them');
ok(row === `${room.number},${room.name},Oak,Studio,Office,Paint,Tile`, `a room schedule shows them (${row})`);

// ------------------------------------------------ rooms without spaces
if (SPACES) for (const id of [...SPACES_BACK, SPACES]) await plugins.deactivate(id);
ok(defined() && !sameLists().length && values() === 'Oak,Studio,Office,Paint,Tile' && cells() === row && !INSTANCE.space,
  'without spaces, rooms bring the five columns all the same: the same lists, the same schedule');

// ------------------------------------------------ spaces without rooms (where the edition has spaces), or rooms not loaded
if (SPACES) await plugins.activate([SPACES]);
const kept = project();
for (const id of [...dependants('arch-rooms'), 'arch-rooms']) await plugins.deactivate(id);
if (SPACES) ok(noneDefined() && !INSTANCE.room && spacesNameNone() && !!FIELD_DEFS.spaceZone && !!FIELD_DEFS.occupants,
  'without arch-rooms, nothing defines them; spaces have their own columns and lack none they had');
else ok(noneDefined() && !INSTANCE.room, 'without arch-rooms, nothing defines them');
ok(project() === kept && doc.el(room.id).floorFinish === 'Oak' && doc.el(room.id).ceilingFinish === 'Tile', 'the project keeps its rooms and their finishes untouched');

// ------------------------------------------------ and back
await plugins.activate(['arch-rooms', ...ROOMS_BACK, ...SPACES_BACK]);
ok(defined() && !sameLists().length && (!SPACES || spacesNameNone()) && values() === 'Oak,Studio,Office,Paint,Tile' && cells() === row, 'loaded again, rooms bring them back where they were');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
