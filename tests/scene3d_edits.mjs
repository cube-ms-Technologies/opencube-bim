// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// After an edit the 3D scene (src/views/scene3d.js, sceneEdits.js) does again only what the edit
// reaches, and comes out as doing it all again would:
//   sync     looks at the elements the edit worked out again, not every element; the objects are
//            those a fresh scene builds, with the same signatures
//   prepare  styles again only the objects built since; each object's look (shown, see-through,
//            materials, drawn from the batches or not) is what styling every object gives; a change
//            of the frame's options (a selection) styles every object, the pointer moving only the
//            objects it left and is on
//   picking  finds the moved wall at its new place and not at its old, and a wall of another type
//            as it now is, with the index of the boxes kept from before the edit
//   node tests/scene3d_edits.mjs
await import('./harness.mjs');
const THREE = await import('three');
const { app } = await import('../src/ctx.js');
const { Regen } = await import('../src/geometry/regen.js');
const { Scene3D } = await import('../src/views/scene3d.js');
const { newProject } = await import('../src/model/template.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// three storeys of 6 m rooms, 5 by 4, with doors: about 220 walls and doors, and slabs
const doc = newProject({ clientId: 'scene-edits', user: 'Tester' }, { levels: [0, 1, 2, 3].map((i) => [`Storey ${i + 1}`, i * 3000]) });
const L = doc.levels(), S = 6000;
let moved = null, retyped = null;
doc.run('Storeys', () => {
  const W = (a, b, s) => doc.addEl({ cat: 'wall', typeId: 'wt-brick115', a, b, baseLevel: L[s].id, baseOffset: 0, topLevel: L[s + 1].id, topOffset: 0, loc: 'center' }).id;
  for (let s = 0; s < 3; s++) {
    for (let j = 0; j <= 4; j++) for (let i = 0; i < 5; i++) doc.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: W([i * S, j * S], [(i + 1) * S, j * S], s), t: 3000, sill: 0 });
    for (let i = 0; i <= 5; i++) for (let j = 0; j < 4; j++) W([i * S, j * S], [i * S, (j + 1) * S], s);
    doc.addEl({ cat: 'floor', typeId: 'ft-rcc150', levelId: L[s].id, offset: 0, boundary: [[0, 0], [5 * S, 0], [5 * S, 4 * S], [0, 4 * S]] });
  }
  // on the top storey, a wall across the middle of a room: moved, and one given another type
  moved = W([S + 1000, S + 3000], [2 * S - 1000, S + 3000], 2);
  retyped = W([3 * S + 1000, S + 3000], [4 * S - 1000, S + 3000], 2);
});
const regen = new Regen(doc);
doc.bus.on('change', (e) => regen.invalidate(e.changes));
app.doc = doc; app.regen = regen;
const view = [...doc.c.views.values()].find((v) => v.kind === '3d');
ok(!!view, 'the project has a 3D view');

const sc = new Scene3D();
// what sync looks at (the geometry it asks for) and what prepare styles
const asked = new Set(), styled = new Set();
const get = regen.get.bind(regen);
const styleEl = sc.styleEl.bind(sc);
sc.styleEl = (d, v, id, o, ctx) => { styled.add(id); return styleEl(d, v, id, o, ctx); };
const opts = (more = {}) => ({ selection: new Set(), themed: true, view3d: true, batch: true, ...more });
const frame = (more) => {
  asked.clear(); styled.clear();
  sc.placeOrigin(regen); // (the model's extent, looked at by itself: not what sync looks at)
  regen.get = (id) => { asked.add(id); return get(id); };
  try { sc.sync(doc, regen, 'medium', { view }); } finally { regen.get = get; }
  sc.prepare(doc, view, opts(more));
};
// a vertical ray down through a point (mm): the ids it meets, nearest first
const down = (x, y) => {
  const r = new THREE.Raycaster(new THREE.Vector3(x / 1000, y / 1000, 50), new THREE.Vector3(0, 0, -1));
  return sc.intersect(r).map((h) => h.object.userData.id);
};
// every object's look: shown, see-through, its meshes' and edges' visibility and materials, drawn from the batches or not
const looks = () => {
  const out = new Map();
  for (const [id, o] of sc.objs) {
    out.set(id, JSON.stringify([o.group.visible, !!o.ghost, sc.plain.has(o), o.group.children.map((c) => [c.visible, c.material?.uuid])]));
  }
  return out;
};
const sameLooks = (a, b) => {
  const wrong = [];
  for (const [id, s] of b) if (a.get(id) !== s) wrong.push(id);
  return a.size === b.size && !wrong.length ? '' : `${wrong.length} differ, ${a.size} against ${b.size}`;
};
// the objects a fresh scene builds from the same project, and their signatures
const freshSigs = () => {
  const f = new Scene3D();
  f.sync(doc, new Regen(doc), 'medium', { view });
  return new Map([...f.objs].map(([id, o]) => [id, o.sig]));
};
const sameSigs = () => {
  const f = freshSigs(), wrong = [];
  for (const [id, sig] of f) if (sc.objs.get(id)?.sig !== sig) wrong.push(id);
  for (const id of sc.objs.keys()) if (!f.has(id)) wrong.push(id);
  return wrong;
};

frame();
const all = sc.objs.size;
ok(all > 200 && styled.size === all, `the first frame builds and styles every object (${all})`);
const mid = (id) => { const w = doc.el(id); return [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]; };
const [mx, my] = mid(moved);
ok(down(mx, my)[0] === moved, 'picking finds the wall where it stands');
const kept = sc.pickIdx;

// ---------------------------------------------------------------- a wall moved
const before = sc.version;
doc.run('Move a wall', () => { const w = doc.el(moved); doc.setEl(moved, { a: [w.a[0], w.a[1] + 1500], b: [w.b[0], w.b[1] + 1500] }); });
const built = () => [...sc.objs].filter(([, o]) => !kept.objs.includes(o)).map(([id]) => id);
frame();
const rebuilt = built();
ok(rebuilt.includes(moved) && asked.size < all / 4,
  `sync after a wall moved looks at the elements the edit worked out again, not every one (${asked.size} of ${all}; ${rebuilt.length} built again)`);
ok(sc.version > before && [...styled].every((id) => rebuilt.includes(id)) && styled.size === rebuilt.length,
  `prepare after a wall moved styles again only the objects built since (${styled.size} of ${all})`);
let wrong = sameSigs();
ok(!wrong.length, `the objects are those a fresh scene builds, with the same signatures${wrong.length ? ` (${wrong.length} differ: ${wrong.slice(0, 3).join(', ')})` : ''}`);
let after = looks();
sc.prep = null; // (every object styled again)
sc.prepare(doc, view, opts());
let d = sameLooks(after, looks());
ok(!d, `each object looks as styling every object again gives${d ? ` (${d})` : ''}`);
ok(down(mx, my + 1500)[0] === moved, 'picking finds the moved wall at its new place');
ok(!down(mx, my).includes(moved), 'and not at its old place');
ok(sc.pickIdx.boxes === kept.boxes && !!sc.pickIdx.more, 'picking kept its index of the boxes, with what was built since beside it');

// ---------------------------------------------------------------- a wall between rooms moved: the walls it joins, their doors
const grid = [...doc.c.elements.values()].find((e) => e.cat === 'wall' && e.baseLevel === L[2].id && e.a[0] === 2 * S && e.b[0] === 2 * S && e.a[1] === S).id;
const was = sc.pickIdx;
doc.run('Move a wall between rooms', () => { const w = doc.el(grid); doc.setEl(grid, { a: [w.a[0] + 500, w.a[1]], b: [w.b[0] + 500, w.b[1]] }); });
frame();
const again = [...sc.objs].filter(([, o]) => !was.objs.includes(o) && !was.more?.objs.includes(o)).map(([id]) => id);
ok(again.includes(grid) && asked.size > 2 && asked.size < all / 4 && styled.size === again.length && [...styled].every((id) => again.includes(id)),
  `a wall between rooms moved: ${asked.size} elements looked at (the walls it joins, their doors), ${again.length} built again, the same ${styled.size} styled again`);
wrong = sameSigs();
ok(!wrong.length, `the objects are those a fresh scene builds${wrong.length ? ` (${wrong.length} differ)` : ''}`);
after = looks();
sc.prep = null;
sc.prepare(doc, view, opts());
d = sameLooks(after, looks());
ok(!d, `each object looks as styling every object again gives${d ? ` (${d})` : ''}`);
const [gx, gy] = mid(grid);
ok(down(gx, gy)[0] === grid && !down(gx - 500, gy).includes(grid), 'picking finds the moved wall at its new place, not at its old');

// ---------------------------------------------------------------- a wall of another type
doc.run('Change a wall type', () => doc.setEl(retyped, { typeId: 'wt-brick230' }));
frame();
ok(asked.size < all / 4 && styled.size < all / 4 && styled.has(retyped), `a wall of another type: ${asked.size} elements looked at, ${styled.size} objects styled again`);
wrong = sameSigs();
ok(!wrong.length, `the objects are those a fresh scene builds${wrong.length ? ` (${wrong.length} differ)` : ''}`);
after = looks();
sc.prep = null;
sc.prepare(doc, view, opts());
d = sameLooks(after, looks());
ok(!d, `each object looks as styling every object again gives${d ? ` (${d})` : ''}`);
const [rx, ry] = mid(retyped);
ok(down(rx, ry + 100)[0] === retyped, 'picking finds the wall of another type across its new width (230 mm)');

// ---------------------------------------------------------------- the frame's options, the pointer
frame({ selection: new Set([moved]) });
ok(styled.size === all, `a selection styles every object (${styled.size} of ${all})`);
const sel = looks();
sc.prep = null;
sc.prepare(doc, view, opts({ selection: new Set([moved]) }));
d = sameLooks(sel, looks());
ok(!d, `a selection: each object as styling every object again gives${d ? ` (${d})` : ''}`);
styled.clear();
sc.prepare(doc, view, opts({ selection: new Set([moved]), hover: retyped }));
ok(styled.size === 1 && styled.has(retyped), `the pointer on a wall styles that wall alone (${styled.size})`);

// ---------------------------------------------------------------- deleted, undone
doc.run('Delete a wall', () => doc.delEl(retyped));
frame({ selection: new Set([moved]) });
ok(!sc.objs.has(retyped) && styled.size < all / 4, `a wall deleted: its object goes, ${styled.size} objects styled again`);
ok(!down(rx, ry).includes(retyped), 'picking no longer finds the deleted wall');
doc.undo();
frame({ selection: new Set([moved]) });
ok(sc.objs.has(retyped) && down(rx, ry)[0] === retyped && styled.size < all / 4, `undone: the wall is back and picked (${styled.size} objects styled again)`);
wrong = sameSigs();
ok(!wrong.length, `the objects are those a fresh scene builds${wrong.length ? ` (${wrong.length} differ)` : ''}`);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
