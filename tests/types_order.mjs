// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The types of a class in the order the lists show them (Doc.typesOf): node tests/types_order.mjs
//
// By the object a type is listed under, then by its name, numbers as numbers; a type listed under no
// object by its name alone. The order is worked out once and kept until the types change (an import
// asks for it at each type it makes, a list of types at each time it is drawn), and follows every
// change; Doc.typesOfShared gives them in the document's order, as one list kept as long.
import './harness.mjs';

const { Doc } = await import('../src/model/doc.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };

const doc = new Doc(null, { clientId: 'ord001', user: 'Test' });
doc.run('Types', () => {
  doc.add('types', { id: 't1', cat: 'wall', family: 'Exterior', name: 'Brick 230' });
  doc.add('types', { id: 't2', cat: 'wall', name: 'Blockwork' });
  doc.add('types', { id: 't3', cat: 'wall', family: 'Generic', name: '200mm' });
  doc.add('types', { id: 't4', cat: 'wall', family: 'Generic', name: '50mm' });
  doc.add('types', { id: 't5', cat: 'wall', family: 'Upstand', name: 'Low' });
  doc.add('types', { id: 't6', cat: 'wall', name: 'Timber' });
  doc.add('types', { id: 't7', cat: 'door', family: 'Flush', name: 'Single' });
});
const order = doc.typesOf('wall').map((t) => t.id).join();
ok(order === 't2,t1,t4,t3,t6,t5', `by object, then by name with numbers as numbers; one under no object by its name (${order})`);

// ---------------------------------------------------------------- numbers by their value, as before
doc.run('More', () => { for (const n of [10, 2, 1, 21, 3]) doc.add('types', { id: `w${n}`, cat: 'wall', family: 'Wall', name: `Wall ${n}` }); doc.add('types', { id: 't8', cat: 'door', family: 'Flush', name: 'Double' }); });
const walls = doc.typesOf('wall').filter((t) => t.family === 'Wall').map((t) => t.name).join();
ok(walls === 'Wall 1,Wall 2,Wall 3,Wall 10,Wall 21', `"Wall 2" before "Wall 10" (${walls})`);
// the same order as a sort with String.prototype.localeCompare (numeric) gives, for names of every kind
{
  const d = new Doc(null, { clientId: 'ord002', user: 'Test' });
  const parts = ['', 'A', 'a', 'Á', 'b', 'Wall', 'wall', 'Wall 2', 'Wall 10', 'Wall 02', '10', '9', '1.5', '1,5', 'x-1', 'x 1', 'Ö', 'z', 'Z', ' '];
  d.run('Many', () => { let i = 0; for (const f of [undefined, ...parts]) for (const n of parts) d.add('types', { id: `t${i++}`, cat: 'wall', ...(f === undefined ? {} : { family: f }), name: n }); });
  const old = [...d.c.types.values()].sort((a, b) => ((a.family ?? '') + a.name).localeCompare((b.family ?? '') + b.name, undefined, { numeric: true }));
  ok(d.typesOf('wall').map((t) => t.id).join() === old.map((t) => t.id).join(), `the same order as before for ${old.length} names with numbers, accents, cases and no object`);
}

// ---------------------------------------------------------------- sorted once while the types are the same
const sort = Array.prototype.sort;
let sorts = 0;
Array.prototype.sort = function (...a) { if (this.length > 1 && this.every((x) => x && doc.c.types.get(x.id) === x)) sorts++; return sort.apply(this, a); };
const L1 = doc.levels()[0]?.id || null;
doc.run('Walls', () => { for (let i = 0; i < 50; i++) { doc.typesOf('wall'); doc.addEl({ cat: 'wall', typeId: 'w2', a: [0, i * 1000], b: [5000, i * 1000], baseLevel: L1 }); } });
for (let i = 0; i < 50; i++) doc.typesOf('wall');
ok(sorts <= 1, `asked for 100 times, with 50 walls added between, the types of a class were sorted ${sorts} time(s)`);
sorts = 0;
for (let i = 0; i < 20; i++) { doc.defaultType('wall'); doc.typesOf('door'); doc.typesOf('wall'); }
ok(sorts === 1, `and once for another class (${sorts}); a class's first type (defaultType) sorts nothing more`);
Array.prototype.sort = sort;

// ---------------------------------------------------------------- every change shows
const ids = () => doc.typesOf('wall').map((t) => t.id).join();
const list = doc.typesOf('wall');
list.reverse(); list.push(list[0]);
ok(ids() === 't2,t1,t4,t3,t6,t5,w1,w2,w3,w10,w21', `each call gives a list of its own: changing one changes no other (${ids()})`);
doc.run('Add', () => doc.add('types', { id: 'w5', cat: 'wall', family: 'Wall', name: 'Wall 5' }));
ok(ids() === 't2,t1,t4,t3,t6,t5,w1,w2,w3,w5,w10,w21', `a type added takes its place (${ids()})`);
doc.run('Rename', () => doc.patch('types', 'w21', { name: 'Wall 4' }));
ok(ids() === 't2,t1,t4,t3,t6,t5,w1,w2,w3,w21,w5,w10', `a type renamed moves (${ids()})`);
doc.run('Remove', () => doc.remove('types', 'w3'));
ok(ids() === 't2,t1,t4,t3,t6,t5,w1,w2,w21,w5,w10', `a type removed goes (${ids()})`);
doc.undo(); doc.undo();
ok(ids() === 't2,t1,t4,t3,t6,t5,w1,w2,w3,w5,w10,w21', `undone, they are as they were (${ids()})`);
doc.redo();
ok(ids() === 't2,t1,t4,t3,t6,t5,w1,w2,w3,w21,w5,w10', `and redone (${ids()})`);
doc.run('Other class', () => doc.patch('types', 'w10', { cat: 'door' }));
ok(!ids().includes('w10') && doc.typesOf('door').map((t) => t.id).join() === 't8,t7,w10', 'a type moved to another class is listed there');
const failed = (() => { try { doc.run('Fails', () => { doc.add('types', { id: 'w0', cat: 'wall', name: 'A' }); throw new Error('no'); }); } catch { return true; } return false; })();
ok(failed && !ids().includes('w0'), 'what an edit that failed added is not listed');

// ---------------------------------------------------------------- in the document's order, kept as one list
const shared = doc.typesOfShared('wall');
ok(shared.map((t) => t.id).join() === [...doc.c.types.values()].filter((t) => t.cat === 'wall').map((t) => t.id).join(), 'typesOfShared: the types of a class in the document\'s order');
doc.run('Wall', () => doc.addEl({ cat: 'wall', typeId: 'w2', a: [0, 0], b: [1, 0], baseLevel: L1 }));
ok(doc.typesOfShared('wall') === shared, 'the same list while the types are the same (elements written meanwhile)');
doc.run('Type', () => doc.add('types', { id: 'w6', cat: 'wall', family: 'Wall', name: 'Wall 6' }));
ok(doc.typesOfShared('wall') !== shared && doc.typesOfShared('wall').at(-1)?.id === 'w6' && !shared.some((t) => t.id === 'w6'), 'a new list once they change (the one given before stays as it was)');
ok(doc.typesOfShared('nothing').length === 0, 'a class without types has none');

// ---------------------------------------------------------------- a project opened
doc.load({ types: { a2: { id: 'a2', cat: 'wall', name: 'Wall 20' }, a1: { id: 'a1', cat: 'wall', name: 'Wall 3' } } });
ok(ids() === 'a1,a2' && doc.typesOfShared('wall').map((t) => t.id).join() === 'a2,a1', `a project opened in the same document lists its own types (${ids()})`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
