// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Edit Object on a built-in door, window or furniture type: the editable copy rebuilds the same
// shape from the type's sizes, without formula errors, and the elements switch to it:
//   node tests/builtin_objects.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { evaluateFamily } = await import('../plugins/families-runtime/build.js');
const { loadFamilyInto } = await import('../plugins/families-runtime/eval.js');
const { builtInAsObject, canCopyBuiltIn, useCopyFor } = await import('../plugins/families-runtime/fromBuiltIn.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

function bbox(parts) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.pos[i + k]); hi[k] = Math.max(hi[k], p.pos[i + k]); }
  return { lo, hi, size: hi.map((v, k) => v - lo[k]) };
}

const doc = newProject({ clientId: 'bio01', user: 'Test' });
app.doc = doc;
app.ui = { toast() {} };
const [L1, L2] = doc.levels();
let wall;
doc.run('wall', () => { wall = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: [-20000, 0], b: [40000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id; });

const builtIns = doc.typesOf('door').concat(doc.typesOf('window'), doc.typesOf('furniture')).filter((t) => canCopyBuiltIn(t));
ok(builtIns.length >= 10, `${builtIns.length} built-in door, window and furniture types can be opened as editable copies`);
ok(!canCopyBuiltIn(doc.defaultType('wall')), 'a wall type is not (its type settings are what is edited)');

let x = -18000;
for (const t of builtIns) {
  const fam = builtInAsObject(t);
  const ev = evaluateFamily(fam, fam.types[0].values);
  const errs = Object.keys(ev.errors).length + ev.solids.filter((s) => s.error).length + ev.symbolic.filter((s) => s.error).length;
  // place the built-in and the copy side by side and compare their 3D extents
  let a, b, tid;
  doc.run('place', () => {
    tid = loadFamilyInto(doc, { ...fam, id: undefined })[0];
    const mk = (typeId, dx) => (t.cat === 'furniture'
      ? doc.addEl({ cat: 'furniture', typeId, p: [x + dx, 5000], rot: 0, levelId: L1.id, offset: 0 })
      : doc.addEl({ cat: t.cat, typeId, hostId: wall, t: x + dx + 20000, sill: t.cat === 'window' ? (t.sill ?? 900) : 0, flipFacing: false, flipHand: false })).id;
    a = mk(t.id, 0);
    b = mk(t.id, 3000);
  });
  const regen = new Regen(doc);
  app.regen = regen;
  const before = bbox(partsFor(doc.el(b), regen.get(b)));
  let n = 0;
  doc.run('use copy', () => { n = useCopyFor(doc, [b], t.id, tid); });
  const regen2 = new Regen(doc);
  app.regen = regen2;
  const after = bbox(partsFor(doc.el(b), regen2.get(b)));
  const dw = Math.abs(after.size[0] - before.size[0]), dh = Math.abs(after.size[2] - before.size[2]);
  // doors and windows: width and height match (a frame depth may differ from a thin wall's); furniture: all three
  const dd = t.cat === 'furniture' ? Math.abs(after.size[1] - before.size[1]) : 0;
  const wTol = t.cat === 'window' ? 61 : 2; // the copy's outer sill runs 30 past each side, as the built-in's does
  ok(errs === 0 && n === 1 && doc.el(b).typeId === tid && doc.el(a).typeId === t.id && dw <= wTol && dh <= 31 && dd <= 2,
    `${t.cat} "${t.family} ${t.name}": copy has no errors, is ${after.size.map(Math.round).join(' x ')} (built-in ${before.size.map(Math.round).join(' x ')}), only the chosen element switched`);
  x += 7000;
}

// the copy keeps resizing by its type: a wider table type
const table = builtIns.find((t) => t.cat === 'furniture' && (t.shape || 'table') === 'table');
const fam = builtInAsObject(table);
const ev = evaluateFamily(fam, { ...fam.types[0].values, Width: 2400 });
const xs = ev.solids.filter((s) => !s.hidden && s.part).flatMap((s) => (s.part.pos || []).filter((_, i) => i % 3 === 0));
ok(xs.length > 0 && Math.round(Math.max(...xs) - Math.min(...xs)) === 2400, `the table copy follows a new Width (${xs.length ? Math.round(Math.max(...xs) - Math.min(...xs)) : 'nothing'})`);
ok(fam.name.endsWith('- Custom') && fam.types[0].name === table.name, `named "${fam.name}", its type named as the built-in type`);

// undo takes the switch back
const door = builtIns.find((t) => t.cat === 'door');
const df = builtInAsObject(door);
let did, dtid;
doc.run('door', () => { dtid = loadFamilyInto(doc, df)[0]; did = doc.addEl({ cat: 'door', typeId: door.id, hostId: wall, t: 500, sill: 0, flipFacing: false, flipHand: false }).id; });
doc.run('switch', () => useCopyFor(doc, [did, 'nope'], door.id, dtid));
ok(doc.el(did).typeId === dtid, 'the door switched to the copy');
doc.undo();
ok(doc.el(did).typeId === door.id, 'one Undo switches it back');

console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
