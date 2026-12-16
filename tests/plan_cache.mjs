// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a plan view keeps between drawings (planCache in src/views/display.js): after an edit it
// draws again only what the edit reaches, and what comes out is what drawing it all gives.
//   node tests/plan_cache.mjs
//
//   same        after random edits (add, move, change of type, delete, undo, redo) of a project of
//               about 900 elements, the plan a view keeps equals a plan drawn whole, item for item
//               and snap for snap, in plans of each storey, a ceiling and a structural plan, a
//               discipline's plan (of a kind a probe plugin adds), a plan with another range and level
//               of detail, one with classes hidden, filters, overrides, a Colour Fill and a Background
//               storey, and one with elements hidden for the while; and most of what it drew is kept
//   groups      editing a group draws the rest halftone in copies: the kept items are not changed
//   others      after random edits of the model, of annotations of every kind and of a plan's own
//               properties, with undo, redo and what is hidden for the while: plans with annotations
//               (one with a filter, and a part of a plan) equal plans drawn whole, as do those of the
//               walk view's map (and its picture the one painted from plans drawn whole); each keeps
//               most of what it drew, annotations too
//   views       after random edits of records outside the elements, with undo and redo: of the plan
//               drawn and of other views (sections and elevations, a part of the plan, other plans, a
//               3D view, schedules), of types, materials and settings, plans (a part among them) equal
//               plans drawn whole; and after each edit that changes only other views (or elements),
//               each keeps all it keeps with no change but the markers of other views
//   time        at about 8,000 elements, the plan drawn again after one wall edit takes a small
//               fraction of drawing it whole
// others and views are tests/plan_cache/kit.mjs's: an edition's own test runs them again with what its
// plugins add to plans (sheets, say).
const { ok, finish, samePlan, rnd, pick, step, addCells, wire, regenAll, newCache, others, views } = await import('./plan_cache/kit.mjs');
const { app } = await import('../src/ctx.js');
const { Doc } = await import('../src/model/doc.js');
const { newProject } = await import('../src/model/template.js');
const { planView } = await import('../src/model/views.js');
const { saveFilters } = await import('../src/model/overrides.js');
const { indexGroups } = await import('../src/model/groups.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { buildPlan } = await import('../src/views/display.js');
const { plugins, registerPlugin } = await import('../src/kernel/plugins.js');

// a discipline's plan: a kind of plan a plugin adds, its own classes drawn and the rest halftone
registerPlugin({
  id: 'probe-plan-kind',
  version: '1.0.0',
  activate(api) {
    api.views.registerPlanKind('probeServices', { discipline: 'Services', range: { top: null, cut: 1200, bottom: 0, depth: 0 }, own: (cat) => cat === 'duct' || cat === 'pipe' });
  },
});
await plugins.activate(['probe-plan-kind']);

// ------------------------------------------------------------------ same
{
  const doc = buildSampleProject({ clientId: 'plan6a', user: 'Tester' });
  addCells(doc, 70, 60000);
  const regen = wire(doc);
  const [L1, L2] = doc.levels();
  const planOf = (lv, sub) => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === lv.id && v.sub === sub);
  // two plans of the ground storey set otherwise: range and detail; classes hidden, filters, overrides, a Colour Fill, a Background storey
  let ranged, styled, services;
  doc.run('Plans', () => {
    saveFilters(doc, [
      { id: 'f-long', name: 'Long walls', cats: ['wall'], rules: [{ param: 'length', op: 'gt', value: 6100 }] },
      { id: 'f-d1', name: 'Doors 1', cats: ['door'], rules: [{ param: 'mark', op: 'contains', value: '1' }] },
    ]);
    services = doc.add('views', planView(doc, L1.id, 'probeServices', 'Services')).id;
    ranged = doc.add('views', { ...planView(doc, L1.id, 'floor', 'Ranged'), range: { top: 2600, cut: 300, bottom: -200, depth: -400 }, detail: 'fine' }).id;
    const someWall = doc.byCat('wall')[4];
    styled = doc.add('views', {
      ...planView(doc, L1.id, 'floor', 'Styled'), detail: 'coarse', coarseFill: true, underlay: L2.id, colorScheme: 'name',
      vg: { furniture: { visible: false }, column: { halftone: true }, stair: { proj: { color: '#00a000' } } },
      vgFilters: [{ id: 'f-long', enabled: true, cut: { color: '#c00000', pen: 5 }, halftone: true }, { id: 'f-d1', enabled: true, visible: false }],
      elOverrides: { [someWall.id]: { cut: { color: '#0000c0' } } },
    }).id;
  });
  const plans = [
    ['the ground storey', planOf(L1, 'floor').id],
    ['the upper storey', planOf(L2, 'floor').id],
    ['a ceiling plan', planOf(L1, 'ceiling').id],
    ['a structural plan', planOf(L1, 'structural').id],
    ['a discipline\'s plan (its classes drawn, the rest halftone)', services],
    ['another range and detail', ranged],
    ['classes hidden, filters, overrides, Colour Fill, a Background storey', styled],
    ['elements hidden for the while', planOf(L1, 'floor').id, true],
  ].map(([name, id, temp]) => ({ name, id, temp, cache: newCache(), prev: null, steps: 0, wrong: [], kept: 0, items: 0 }));
  const elev = [...doc.c.views.values()].find((v) => v.kind === 'section' || v.elevation);

  let temp = null, sheetNumbers = new Map();
  const check = (label) => {
    for (const p of plans) {
      const v = doc.view(p.id);
      const opts = { temp: p.temp ? temp : undefined, sheetNumbers };
      const kept = buildPlan(doc, regen, v, { ...opts, cache: p.cache });
      const whole = buildPlan(doc, regen, v, opts);
      p.steps++;
      if (!samePlan(kept, whole)) p.wrong.push(label);
      if (p.prev) { const before = new Set(p.prev.items); p.kept += kept.items.filter((it) => before.has(it)).length; p.items += kept.items.length; }
      p.prev = kept;
    }
  };
  const ofCat = (...cats) => [...doc.elements()].filter((e) => cats.includes(e.cat));
  const wallTypes = doc.typesOf('wall').filter((t) => !t.curtain).map((t) => t.id), doorTypes = doc.typesOf('door').map((t) => t.id), colTypes = doc.typesOf('column').map((t) => t.id);
  const edits = [
    ['add a wall', () => { const x = 60000 + step(20000) + 20000, y = step(20000) + 20000; doc.addEl({ cat: 'wall', typeId: pick(wallTypes), a: [x, y], b: [x + 3000 + step(2000), y + step(3000)], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }); }],
    ['move a wall end', () => { const w = pick(ofCat('wall')); doc.setEl(w.id, { [rnd() < 0.5 ? 'a' : 'b']: [w.a[0] + step(), w.a[1] + step()] }); }],
    ['move a wall', () => { const w = pick(ofCat('wall')); const d = [step(), step()]; doc.setEl(w.id, { a: [w.a[0] + d[0], w.a[1] + d[1]], b: [w.b[0] + d[0], w.b[1] + d[1]] }); }],
    ['change a wall\'s height', () => { const w = pick(ofCat('wall')); doc.setEl(w.id, { topOffset: step(1500) }); }],
    ['change a wall\'s type', () => { const w = pick(ofCat('wall')); doc.setEl(w.id, { typeId: pick(wallTypes) }); }],
    ['add a door', () => { const w = pick(ofCat('wall')); doc.addEl({ cat: 'door', typeId: pick(doorTypes), hostId: w.id, t: 1200 + rnd() * 2000, sill: 0 }); }],
    ['move a door', () => { const d = pick(ofCat('door', 'window')); doc.setEl(d.id, { t: Math.max(600, (d.t || 1000) + step(800)) }); }],
    ['change a door\'s type', () => { const d = pick(ofCat('door')); doc.setEl(d.id, { typeId: pick(doorTypes) }); }],
    ['move a column', () => { const c = pick(ofCat('column')); doc.setEl(c.id, { p: [c.p[0] + step(), c.p[1] + step()] }); }],
    ['change a column\'s type', () => { const c = pick(ofCat('column')); doc.setEl(c.id, { typeId: pick(colTypes) }); }],
    ['add a room', () => { doc.addEl({ cat: 'room', levelId: L1.id, p: [60000 + 3000 + 6000 * Math.floor(rnd() * 8), 3000 + 6000 * Math.floor(rnd() * 8)], name: `Room ${Math.floor(rnd() * 7)}` }); }],
    ['rename a room', () => { const r = pick(ofCat('room')); doc.setEl(r.id, { name: `Room ${Math.floor(rnd() * 7)}` }); }],
    ['move a slab corner', () => { const f = pick(ofCat('floor')); const b = f.boundary.map((p) => [...p]); const i = Math.floor(rnd() * b.length); b[i] = [b[i][0] + step(), b[i][1] + step()]; doc.setEl(f.id, { boundary: b }); }],
    // (the first slabs are the sample's, over its beams and footings: these are drawn dashed where a slab covers them)
    ['move a slab off and back', () => { const f = pick(ofCat('floor').slice(0, 2)); const dx = f.boundary[0][0] > 40000 ? -50000 : 50000; doc.setEl(f.id, { boundary: f.boundary.map((p) => [p[0] + dx, p[1]]) }); }],
    ['move a duct or a pipe', () => { const r = pick(ofCat('duct', 'pipe')); doc.setEl(r.id, { a: [r.a[0] + step(), r.a[1] + step()], offA: (r.offA || 0) + step(800) }); }],
    ['move a beam or furniture', () => { const e = pick(ofCat('beam', 'furniture')); if (e.cat === 'beam') doc.setEl(e.id, { a: [e.a[0] + step(), e.a[1] + step()] }); else doc.setEl(e.id, { p: [e.p[0] + step(), e.p[1] + step()] }); }],
    ['move a grid', () => { const g = pick(ofCat('grid')); doc.setEl(g.id, { a: [g.a[0] + step(), g.a[1]], b: [g.b[0] + step(), g.b[1]] }); }],
    // what everything is drawn from: a material's hatch, a storey's height
    ['change a material\'s hatch', () => { const m = doc.mat(pick(doc.type('wt-brick115').layers).mat); doc.patch('materials', m.id, { cut: pick(['diag', 'cross', 'concrete', 'none'].filter((c) => c !== m.cut)) }); }],
    ['raise a storey', () => { doc.setEl(L2.id, { elevation: doc.el(L2.id).elevation + step(200) }); }],
    ['delete an element', () => { const e = pick(ofCat('door', 'window', 'wall', 'column', 'room', 'furniture', 'duct')); doc.delEl(e.id); }],
  ];
  check('the first drawing');
  check('no change');
  const done = [];
  // each edit once, then edits at random, with undo, redo and what is hidden for the while among them
  const order = [...edits.map((e) => e[0]), 'undo', 'undo', 'redo', 'hidden for the while'];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (let i = 0; i < 40; i++) {
    const r = rnd();
    order.push(r < 0.1 ? 'undo' : r < 0.16 ? 'redo' : r < 0.22 ? 'hidden for the while' : pick(edits)[0]);
  }
  for (const [i, what] of order.entries()) {
    let label = what;
    if (what === 'undo') { if (doc.canUndo()) doc.undo(); else label = 'no undo'; }
    else if (what === 'redo') { if (doc.canRedo()) doc.redo(); else label = 'no redo'; }
    else if (what === 'hidden for the while') {
      // what is hidden for the while, and where the views are placed
      const some = [...doc.c.elements.keys()];
      temp = rnd() < 0.3 ? { isoCats: new Set(['wall', 'door', 'room']) } : { hideIds: new Set([pick(some), pick(some), pick(some)]), hideCats: rnd() < 0.5 ? new Set(['column']) : undefined };
      if (elev) sheetNumbers = new Map([[elev.id, { view: String(1 + Math.floor(rnd() * 3)), sheet: 'A101' }]]);
    } else doc.run(what, edits.find((e) => e[0] === what)[1]);
    done.push(label);
    check(`${i + 1}: ${label}`);
  }
  // (the edits made include adding, moving, changing types, deleting, undo, redo and hiding for the while)
  const kinds = new Set(done);
  const want = ['add a wall', 'move a wall', 'change a wall\'s type', 'add a door', 'delete an element', 'undo', 'redo', 'hidden for the while'].filter((k) => !kinds.has(k));
  for (const p of plans) {
    const share = p.items ? p.kept / p.items : 0;
    ok(!want.length && !p.wrong.length && share > 0.6,
      `${p.name}: the kept plan is the plan drawn whole after each of ${done.length} edits, and keeps most of what it drew (${Math.round(share * 100)}% of the items${p.wrong.length ? `; differs after ${p.wrong.slice(0, 3).join(', ')}` : ''}${want.length ? `; not made: ${want.join(', ')}` : ''})`);
  }
}

// ------------------------------------------------------------------ groups
{
  const doc = newProject({ clientId: 'plan6b', user: 'Tester' });
  addCells(doc, 4);
  const regen = wire(doc);
  const v = [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.levelId === doc.levels()[0].id && x.sub === 'floor');
  const cache = newCache();
  let gid;
  doc.run('Group', () => { gid = doc.addEl({ cat: 'group', p: [0, 0], members: [] }).id; });
  buildPlan(doc, regen, v, { cache });
  const dl = buildPlan(doc, regen, v, { cache });
  const items = dl.items.slice();
  dl.byId = new Map();
  for (const it of dl.items) if (it.id) (dl.byId.get(it.id) || dl.byId.set(it.id, []).get(it.id)).push(it);
  const before = app.groupEdit;
  app.groupEdit = { id: gid, doc };
  indexGroups(dl, doc);
  app.groupEdit = before;
  const next = buildPlan(doc, regen, v, { cache });
  ok(cache && dl.items.some((it) => it.ht) && items.every((it) => !it.ht) && next.items.some((it) => items.includes(it)) && next.items.every((it) => !it.ht),
    'a group edited: the rest of the plan is drawn halftone in copies, and the items the plan keeps are left as they were');
}

// ------------------------------------------------------------------ others
others();

// ------------------------------------------------------------------ views
views();

// ------------------------------------------------------------------ time
{
  Doc.strict = false; // (as in the app: the records are not frozen)
  const doc = newProject({ clientId: 'plan6c', user: 'Tester' });
  addCells(doc, 889);
  const regen = wire(doc);
  regenAll(doc, regen);
  const v = [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.levelId === doc.levels()[0].id && x.sub === 'floor');
  const cache = newCache();
  const time = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; };
  buildPlan(doc, regen, v, { cache }); buildPlan(doc, regen, v, {});
  const whole = Math.min(...[0, 1, 2, 3].map(() => time(() => buildPlan(doc, regen, v, {}))));
  const walls = doc.byCat('wall');
  const edited = [0, 1, 2, 3, 4].map((k) => {
    const w = walls[100 + k * 37];
    doc.run('Wall height', () => doc.setEl(w.id, { topOffset: -50 - k }));
    regenAll(doc, regen); // (the geometry is worked out first: what is timed is the plan's own work)
    return time(() => buildPlan(doc, regen, v, { cache }));
  });
  const once = Math.min(...edited);
  ok(doc.c.elements.size >= 8000 && once < whole * 0.3,
    `at ${doc.c.elements.size} elements, the plan drawn again after one wall edit takes ${Math.round(once)} ms, against ${Math.round(whole)} ms to draw it whole (${Math.round((100 * once) / whole)}%; less than 30% expected)`);
  Doc.strict = true;
}

finish();
