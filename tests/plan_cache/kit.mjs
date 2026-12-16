// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Test helper: what the tests of the plans a view keeps share (tests/plan_cache.mjs, and an edition's own
// test of what its plugins add): a seeded random number generator, a project of cells, the checks, and
// two runs of random edits, each a function such a test calls again with what its plugins bring (ext):
//   others(ext)  edits of the model, of annotations of every kind and of a plan's own properties, with
//                undo, redo and what is hidden for the while
//   views(ext)   edits of records outside the elements, with undo and redo
// What a test may add, each optional (cx: the run's project, its views and helpers, which views adds to):
//   views(cx)          in the transaction that makes the run's views: views of its own, set on cx
//   ready(cx)          once those are made (to place views, say)
//   notes(cx)          others: { name: [class, make] }, annotations to make in the plan, twice each and at random
//   annotate(cx)       others: once the notes are made
//   plans(cx)          views: more plans to check, [name, view id]
//   marks              views: the classes a plan draws from other views, besides their markers
//   check(cx, label, ...)  after each edit (others: the sheet numbers; views: whether only other views changed, then those)
//   edits(cx)          more edits, [what, edit, whether it makes its own transaction]
//   often              others: the name of an edit made more often among the random ones
//   report(cx, fmt)    at the end, its own checks (fmt: { pc, wrong }, as the run words its own)
import '../harness.mjs';

const { app } = await import('../../src/ctx.js');
const { Regen } = await import('../../src/geometry/regen.js');
const { planView, sectionView } = await import('../../src/model/views.js');
const { saveFilters } = await import('../../src/model/overrides.js');
const { buildSampleProject } = await import('../../plugins/sample-project/sample.js');
const D = await import('../../src/views/display.js');
const G = await import('../../src/core/geom.js');
const { makePart } = await import('../../src/model/viewLinks.js');
const { Walk } = await import('../../src/views/walk.js');
const { setKeynoteList } = await import('../../plugins/annotate-drafting/keynotes.js');
const { deleteView } = await import('../../src/model/ops.js');
const { settleEdit } = await import('../../src/model/settle.js');
const { buildPlan } = D;

let fails = 0;
export const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
export const newCache = () => (D.planCache ? D.planCache() : null); // (null where plans keep nothing)

// the same, strictly: the same keys, numbers with Object.is
export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.hasOwn(b, k) || !same(a[k], b[k])) return false;
  return true;
}
export const samePlan = (x, y) => same(x.items, y.items) && same(x.snaps, y.snaps) && same(x.bounds, y.bounds) && same(x.R, y.R);

// a seeded random number generator, so a failure can be seen again
let seed = 20261117;
export const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const pick = (list) => list[Math.floor(rnd() * list.length)];
export const step = (n = 500) => Math.round((rnd() * 2 - 1) * n);

// Cells of 6 m, each with two walls (joined at the nodes), a door, a window, a slab, a room, a duct,
// a pipe and a column: 9 elements a cell.
export function addCells(doc, cells, x0 = 0) {
  const [L1, L2] = doc.levels();
  const side = Math.ceil(Math.sqrt(cells));
  const S = 6000;
  doc.run('Cells', () => {
    let n = 0;
    for (let i = 0; i < side && n < cells; i++) {
      for (let j = 0; j < side && n < cells; j++, n++) {
        const x = x0 + i * S, y = j * S;
        const ws = doc.addEl({ cat: 'wall', typeId: 'wt-brick115', a: [x, y], b: [x + S, y], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
        const ww = doc.addEl({ cat: 'wall', typeId: 'wt-brick115', a: [x, y], b: [x, y + S], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
        doc.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: ws, t: 3000, sill: 0, mark: `D${n}` });
        doc.addEl({ cat: 'window', typeId: 'wn-cs1500', hostId: ww, t: 3000, sill: 900 });
        doc.addEl({ cat: 'floor', typeId: 'ft-tile', levelId: L1.id, offset: 0, boundary: [[x, y], [x + S, y], [x + S, y + S], [x, y + S]], structural: true });
        doc.addEl({ cat: 'room', levelId: L1.id, p: [x + S / 2, y + S / 2], name: `Room ${n % 7}`, number: String(100 + n) });
        doc.addEl({ cat: 'duct', typeId: 'dut-rect', levelId: L1.id, a: [x + 500, y + 2000], b: [x + S - 500, y + 2000], offA: 2600, offB: 2600, w: 400, h: 300, system: 'sys-sa' });
        doc.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: L1.id, a: [x + 500, y + 4000], b: [x + S - 500, y + 4000], offA: 900, offB: 900, d: 50, system: 'sys-dcw' });
        doc.addEl({ cat: 'column', typeId: 'sc-300x450', p: [x + 1500, y + 1500], rot: 0, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0 });
      }
    }
  });
}
export const wire = (doc) => {
  const regen = new Regen(doc);
  doc.bus.on('change', (e) => regen.invalidate(e.changes));
  app.doc = doc; app.regen = regen;
  return regen;
};
export const regenAll = (doc, regen) => { for (const id of doc.c.elements.keys()) regen.get(id); };
/** The end of a test: how many checks failed, and its exit code. */
export const finish = () => { console.log(fails ? `\n${fails} FAILING` : '\nALL PASS'); process.exit(fails ? 1 : 0); };

// Annotations of every kind in a plan, a part of it and a plan with a filter that hides some doors (and
// so their tags); a sheet with plans on it; the walk view's map of each storey; and Tag All.
export function others(ext = {}) {
  const doc = buildSampleProject({ clientId: 'plan6d', user: 'Tester' });
  addCells(doc, 16, 60000);
  const regen = wire(doc);
  app.identity ||= { user: 'Tester' };
  const [L1, L2] = doc.levels();
  const planOf = (lv, sub) => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === lv.id && v.sub === sub && !v.partOf && !v.callout);
  const ground = planOf(L1, 'floor').id, upper = planOf(L2, 'floor').id, ceiling = planOf(L1, 'ceiling').id;
  const sections = [...doc.c.views.values()].filter((v) => v.kind === 'section').map((v) => v.id);
  const stair = doc.byCat('stair')[0];
  const grid = doc.byCat('grid')[0];
  const ofCat = (...cats) => [...doc.elements()].filter((e) => cats.includes(e.cat));
  const cx = { doc, regen, L1, L2, ground, upper, ceiling, sections, ofCat }; // (the run, as an edition's checks see it)
  doc.run('Views', () => {
    saveFilters(doc, [
      { id: 'f-d2', name: 'Doors 2', cats: ['door'], rules: [{ param: 'mark', op: 'contains', value: '2' }] },
      { id: 'f-w5', name: 'Windows 5', cats: ['window'], rules: [{ param: 'mark', op: 'contains', value: '5' }] },
    ]);
    cx.filtered = doc.add('views', { ...planView(doc, L1.id, 'floor', 'Filtered'), vgFilters: [{ id: 'f-d2', enabled: true, visible: false }, { id: 'f-w5', enabled: true, visible: false }], vg: { column: { halftone: true } } }).id;
    cx.part = makePart(doc, doc.view(ground), { minX: -5000, minY: -5000, maxX: 30000, maxY: 20000 }, 'Part A').id;
    ext.views?.(cx); // (an edition's own views, on cx)
    setKeynoteList(doc, [{ key: '04 21 13', text: 'Brick masonry' }, { key: '09 30 00', text: 'Tiling' }, { key: '05 12 00', text: 'Structural steel' }]);
  });
  const { filtered, part } = cx;
  ext.ready?.(cx);
  const wallRef = (w, k = 'C') => ({ id: w.id, k, p: G.mid(w.a, w.b) });
  const onSlab = () => { const b = pick(ofCat('floor')).boundary; return [b.reduce((t, q) => t + q[0], 0) / b.length + step(300), b.reduce((t, q) => t + q[1], 0) / b.length + step(300)]; };
  // each kind of annotation, made in the ground storey's plan
  const notes = {
    dim: () => {
      const [a, b] = [pick(ofCat('wall')), pick(ofCat('wall'))];
      const refs = rnd() < 0.5 ? [wallRef(a, pick(['C', 'L', 'R'])), wallRef(b, pick(['C', 'L', 'R']))] : [{ id: pick(ofCat('door', 'window')).id, k: pick(['e0', 'e1', 'c']), p: [0, 0] }, { id: grid.id, p: G.mid(grid.a, grid.b) }, { id: pick(ofCat('column')).id, k: 'c', p: [0, 0] }];
      doc.addEl({ cat: 'dim', viewId: ground, refs, D: pick([[1, 0], [0, 1]]), off: [step(3000), step(3000)] });
    },
    text: () => doc.addEl({ cat: 'text', viewId: ground, p: [step(20000) + 20000, step(10000) + 10000], text: `Note ${Math.floor(rnd() * 100)}`, size: 2.5, leaders: rnd() < 0.5 ? [{ end: [-2000, -1500], elbow: [-800, 0] }] : undefined }),
    keynote: () => { const w = pick(ofCat('wall', 'column', 'floor')); doc.addEl({ cat: 'keynote', viewId: ground, p: G.add(doc.el(w.id).a || doc.el(w.id).p || [0, 0], [500, 500]), hostId: w.id, source: 'auto', show: pick(['key', 'keytext', 'text']), leaders: [{ end: [-600, -600] }] }); },
    free: () => doc.addEl({ cat: 'keynote', viewId: ground, p: [step(20000) + 20000, step(10000)], key: pick(['04 21 13', '09 30 00']), show: 'keytext' }),
    dline: () => { const p = [step(20000) + 20000, step(10000)]; doc.addEl({ cat: 'dline', viewId: ground, a: p, b: [p[0] + 3000, p[1] + step(2000)] }); },
    region: () => { const p = [step(20000) + 20000, step(10000)]; doc.addEl({ cat: 'region', viewId: ground, boundary: [p, [p[0] + 2000, p[1]], [p[0] + 2000, p[1] + 1500], [p[0], p[1] + 1500]], pattern: pick(['diag', 'solid', 'cross']) }); },
    symbol: () => (rnd() < 0.5 ? doc.addEl({ cat: 'symbol', viewId: ground, kind: 'north', p: [step(20000) + 20000, step(10000)], size: 6 }) : doc.addEl({ cat: 'symbol', viewId: ground, kind: 'break', a: [step(20000), 0], b: [step(20000), 4000] })),
    riser: () => doc.addEl({ cat: 'riserNum', viewId: ground, hostId: stair.id, start: 1, size: 2, across: pick(['center', 'left']), along: 'middle' }),
    spot: () => doc.addEl({ cat: 'spot', viewId: ground, p: onSlab() }),
    slope: () => doc.addEl({ cat: 'slope', viewId: ground, p: onSlab() }),
    coord: () => doc.addEl({ cat: 'coord', viewId: ground, p: onSlab(), elev: rnd() < 0.5 }),
  };
  const noteCat = { riser: 'riserNum', free: 'keynote' };
  for (const [k, [cat, make]] of Object.entries(ext.notes?.(cx) || {})) { notes[k] = make; noteCat[k] = cat; } // (an edition's own)
  doc.run('Notes', () => { for (const make of Object.values(notes)) { make(); make(); } });
  ext.annotate?.(cx);

  const ANNO = new Set(Object.keys(notes).map((k) => noteCat[k] || k)); // (the classes of the annotations made)
  const plans = [['the plan with every kind of annotation', ground, true], ['the plan with a filter', filtered], ['a part of the plan', part], ['the upper storey', upper], ['a ceiling plan', ceiling]]
    .map(([name, id, temp]) => ({ name, id, temp, cache: newCache(), prev: null }));
  const share = () => ({ kept: 0, items: 0, wrong: [] });
  const counts = { plans: share(), annotations: share(), map: share(), picture: { wrong: [], n: 0 } };
  const keptOf = (c, prev, list, only) => {
    if (!prev) return;
    const before = new Set(prev);
    for (const it of list) if (!only || only(it)) { c.items++; if (before.has(it)) c.kept++; }
  };
  Object.assign(cx, { keptOf });
  // the walk view's map: kept plans of each storey (and of one made for a storey that has no plan), and its picture
  const wk = new Walk({}), ref = new Walk({});
  wk.walker = ref.walker = { pos: { x: 0, y: 0 } };
  ref.mapPlan = (v) => (v ? buildPlan(doc, regen, { ...v, cropOn: false }, {}) : null); // (the reference: plans drawn whole)
  const mapViews = () => [doc.view(ground), doc.view(upper), { id: `walkmap-${L1.id}`, kind: 'plan', sub: 'floor', levelId: L1.id, name: L1.name, scale: 200 }];
  const mapPrev = new Map();
  const picture = (w, lv) => {
    let h = 2166136261, n = 0;
    const mix = (s) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } n++; };
    const grad = { addColorStop: (...a) => mix(`stop${JSON.stringify(a)}`) };
    const ctx = new Proxy({}, {
      get: (t, k) => (k in t ? t[k] : (...a) => { mix(`${String(k)}${JSON.stringify(a)}`); return grad; }),
      set: (t, k, v) => { t[k] = v; mix(`${String(k)}=${JSON.stringify(v)}`); return true; },
    });
    globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
    try { w.picture = null; w.mapPicture(lv, 0.05); } finally { delete globalThis.document; }
    return `${n}:${h >>> 0}`;
  };

  let temp = null;
  const check = (label) => {
    const sheetNumbers = app.sheetNumbers?.();
    for (const p of plans) {
      const v = doc.view(p.id);
      const opts = { temp: p.temp ? temp : undefined, sheetNumbers };
      const kept = buildPlan(doc, regen, v, { ...opts, cache: p.cache });
      if (!samePlan(kept, buildPlan(doc, regen, v, opts))) counts.plans.wrong.push(`${p.name} after ${label}`);
      keptOf(counts.plans, p.prev?.items, kept.items);
      keptOf(counts.annotations, p.prev?.items, kept.items, (it) => ANNO.has(it.cat));
      p.prev = kept;
    }
    ext.check?.(cx, label, sheetNumbers);
    for (const v of mapViews()) {
      const kept = wk.mapPlan(v);
      if (!samePlan(kept, buildPlan(doc, regen, { ...v, cropOn: false }, {}))) counts.map.wrong.push(`${v.name} after ${label}`);
      keptOf(counts.map, mapPrev.get(v.id), kept.items);
      mapPrev.set(v.id, kept.items);
    }
    for (const lv of [L1, L2]) { counts.picture.n++; if (picture(wk, lv) !== picture(ref, lv)) counts.picture.wrong.push(`${lv.name} after ${label}`); }
  };

  // [what, edit, whether it makes its own transaction]
  const edits = [
    // the model under the annotations
    ['move a wall', () => { const w = pick(ofCat('wall')); const d = [step(), step()]; doc.setEl(w.id, { a: G.add(w.a, d), b: G.add(w.b, d) }); }],
    ['move a door', () => { const d = pick(ofCat('door', 'window')); doc.setEl(d.id, { t: Math.max(600, (d.t || 1000) + step(800)) }); }],
    ['add a door', () => { const w = pick(ofCat('wall')); doc.addEl({ cat: 'door', typeId: pick(doc.typesOf('door')).id, hostId: w.id, t: 1200 + rnd() * 2000, sill: 0, mark: `N${Math.floor(rnd() * 30)}` }); }],
    ['change a door\'s mark', () => { const d = pick(ofCat('door')); doc.setEl(d.id, { mark: `M${Math.floor(rnd() * 30)}` }); }],
    ['change a window\'s type', () => { const w = pick(ofCat('window')); doc.setEl(w.id, { typeId: pick(doc.typesOf('window')).id }); }],
    // (an annotation of a window in the plan with a filter may show its mark: the filter hides the window, and so the annotation, without it changing)
    ['change a window\'s mark', () => { const on = [...doc.elements()].filter((e) => e.viewId === filtered && doc.el(e.hostId)?.cat === 'window'); const w = doc.el(on.length ? pick(on).hostId : pick(ofCat('window')).id); doc.setEl(w.id, { mark: String(w.mark || '').includes('5') ? 'W1' : 'W5' }); }],
    ['rename a room', () => { const r = pick(ofCat('room')); doc.setEl(r.id, { name: `Room ${Math.floor(rnd() * 7)}` }); }],
    ['add a room', () => { doc.addEl({ cat: 'room', levelId: L1.id, p: [60000 + 3000 + 6000 * Math.floor(rnd() * 4), 3000 + 6000 * Math.floor(rnd() * 4)], name: 'Room' }); }],
    ['move a column', () => { const c = pick(ofCat('column')); doc.setEl(c.id, { p: [c.p[0] + step(), c.p[1] + step()] }); }],
    ['move a grid', () => { doc.setEl(grid.id, { a: [grid.a[0] + step(), grid.a[1]], b: [grid.b[0] + step(), grid.b[1]] }); }],
    ['give an element a keynote', () => { const hosts = ofCat('keynote').map((k) => doc.el(k.hostId)).filter(Boolean); const e = rnd() < 0.8 && hosts.length ? pick(hosts) : pick(ofCat('wall', 'column', 'floor')); doc.setEl(e.id, { keynote: pick(['04 21 13', '05 12 00', undefined]) }); }],
    ['move the stair', () => { const s = doc.el(stair.id); const d = [step(300), step(300)]; doc.setEl(s.id, { runs: s.runs.map((r) => ({ ...r, a: G.add(r.a, d), b: G.add(r.b, d) })) }); }],
    ['move a slab corner', () => { const f = pick(ofCat('floor')); const b = f.boundary.map((p) => [...p]); const i = Math.floor(rnd() * b.length); b[i] = [b[i][0] + step(), b[i][1] + step()]; doc.setEl(f.id, { boundary: b }); }],
    ['raise a slab', () => { const marks = [...ofCat('spot'), ...ofCat('coord').filter((c) => c.elev)]; const under = ofCat('floor').filter((f) => marks.some((m) => G.pointInPoly(m.p, f.boundary))); const f = pick(under.length ? under : ofCat('floor')); doc.setEl(f.id, { offset: (f.offset || 0) + pick([-150, 150, 300]) }); }],
    ['change the keynote list', () => { setKeynoteList(doc, [{ key: '04 21 13', text: pick(['Brick masonry', 'Facing brick']) }, { key: '09 30 00', text: 'Tiling' }, { key: '05 12 00', text: 'Structural steel' }]); }],
    // the annotations themselves
    ...Object.entries(notes).map(([k, make]) => [`add a ${k}`, () => make()]),
    ['move a dimension\'s line', () => { const d = pick(ofCat('dim')); doc.setEl(d.id, { off: [d.off[0] + step(), d.off[1] + step()] }); }],
    ['edit a text', () => { const t = pick(ofCat('text')); doc.setEl(t.id, { text: `${t.text}!`, size: pick([2, 2.5, 3.5]) }); }],
    ['move a keynote', () => { const k = pick(ofCat('keynote')); doc.setEl(k.id, { p: G.add(k.p, [step(), step()]) }); }],
    ['delete an annotation', () => { const e = pick([...doc.elements()].filter((x) => ANNO.has(x.cat))); doc.delEl(e.id); }],
    ['delete an element', () => { const e = pick(ofCat('door', 'window', 'wall', 'column', 'room', 'duct', 'furniture')); doc.delEl(e.id); }],
    ['rename a section', () => { const id = pick(sections); doc.patch('views', id, { name: `Section ${Math.floor(rnd() * 50)}` }); }],
    ...(ext.edits?.(cx) || []), // (an edition's own)
    // the plan's own properties
    ['change the plan\'s scale', () => { doc.patch('views', ground, { scale: pick([50, 100, 200]) }); }],
    ['change the plan\'s detail level', () => { doc.patch('views', ground, { detail: pick(['coarse', 'medium', 'fine']) }); }],
    ['hide a class of annotations in the plan', () => { const cat = pick([...ANNO]), v = doc.view(ground); doc.patch('views', ground, { vg: { ...v.vg, [cat]: { visible: !(v.vg?.[cat]?.visible ?? true) } } }); }],
    ['change the plan\'s cut', () => { const v = doc.view(ground); doc.patch('views', ground, { range: { ...(v.range || { top: 2300, cut: 1200, bottom: 0, depth: 0 }), cut: pick([800, 1200, 1500]) } }); }],
  ];
  check('the first drawing');
  check('no change');
  const done = [];
  const order = [...edits.map((e) => e[0]), 'undo', 'undo', 'redo', 'hidden for the while'];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (let i = 0; i < 40; i++) {
    const r = rnd();
    order.push(r < 0.1 ? 'undo' : r < 0.16 ? 'redo' : r < 0.2 ? 'hidden for the while' : r < 0.26 && ext.often ? ext.often : pick(edits)[0]);
  }
  order.splice(1 + Math.floor(rnd() * (order.length - 1)), 0, 'undo', 'redo'); // (a redo with something to redo)
  for (const [i, what] of order.entries()) {
    let label = what;
    if (what === 'undo') { if (doc.canUndo()) doc.undo(); else label = 'no undo'; }
    else if (what === 'redo') { if (doc.canRedo()) doc.redo(); else label = 'no redo'; }
    else if (what === 'hidden for the while') temp = rnd() < 0.5 ? { hideCats: new Set(['stair']) } : { hideIds: new Set([pick([...ofCat('door', 'room'), ...[...doc.elements()].filter((e) => e.viewId === ground && e.hostId)]).id]) };
    else {
      const [, fn, ownTx] = edits.find((e) => e[0] === what);
      if (ownTx) fn(); else doc.run(what, fn);
    }
    done.push(label);
    check(`${i + 1}: ${label}`);
  }
  const kinds = new Set(done);
  const missing = [...edits.map((e) => e[0]), 'undo', 'redo', 'hidden for the while'].filter((k) => !kinds.has(k));
  const pc = (c) => `${Math.round((100 * c.kept) / (c.items || 1))}%`;
  const wrong = (c) => (c.wrong.length ? `; differs: ${c.wrong.slice(0, 3).join(', ')}` : '');
  const made = Object.fromEntries([...ANNO].map((cat) => [cat, ofCat(cat).length]));
  ok(!missing.length && Object.values(made).every((n) => n > 0), `the edits made include each kind (${done.length} edits${missing.length ? `; not made: ${missing.join(', ')}` : ''}), and the plan has annotations of every kind (${Object.entries(made).map(([k, n]) => `${n} ${k}`).join(', ')})`);
  ok(!counts.plans.wrong.length && counts.plans.kept > 0.6 * counts.plans.items && counts.annotations.kept > 0.6 * counts.annotations.items,
    `plans with annotations: the kept plan is the plan drawn whole after each edit, in ${plans.length} plans, and keeps most of what it drew (${pc(counts.plans)} of the items, ${pc(counts.annotations)} of the annotations'${wrong(counts.plans)})`);
  ok(!counts.map.wrong.length && counts.map.kept > 0.6 * counts.map.items && !counts.picture.wrong.length,
    `the walk view's map: its plans are the plans drawn whole after each edit, keeping most of what they drew (${pc(counts.map)} of the items${wrong(counts.map)}), and its picture is the one painted from plans drawn whole (${counts.picture.n} pictures${wrong(counts.picture)})`);
  ext.report?.(cx, { pc, wrong });
}

// Edits of records outside the elements. A plan reads other views only where its passes say so (the
// markers of other views, drawing references): after an edit that changes only other views, or
// elements, it keeps all it keeps with no change but those; an edit of the plan itself, or of types,
// materials and the project's other records, starts it over.
export function views(ext = {}) {
  const doc = buildSampleProject({ clientId: 'plan6e', user: 'Tester' });
  addCells(doc, 16, 60000);
  const regen = wire(doc);
  doc.settle = (tx) => settleEdit(doc, regen, tx); // (as in the app: a part follows its plan)
  app.identity ||= { user: 'Tester' };
  const [L1, L2] = doc.levels();
  const viewIds = (test) => [...doc.c.views.values()].filter(test).map((v) => v.id);
  const planOf = (lv, sub) => viewIds((v) => v.kind === 'plan' && v.levelId === lv.id && v.sub === sub && !v.partOf && !v.callout)[0];
  const ground = planOf(L1, 'floor'), upper = planOf(L2, 'floor'), ceiling = planOf(L1, 'ceiling');
  const otherPlans = [planOf(L1, 'structural'), planOf(L2, 'ceiling')].filter(Boolean); // (plans not checked here)
  const v3d = viewIds((v) => v.kind === '3d')[0];
  const tables = viewIds((v) => v.kind === 'schedule');
  const elevations = viewIds((v) => v.kind === 'section' && v.elevation);
  const sections = () => viewIds((v) => v.kind === 'section' && !v.elevation);
  const cx = { doc, regen, L1, L2, ground, upper, ceiling, otherPlans, v3d, elevations, sections, viewIds }; // (the run, as an edition's checks see it)
  doc.run('Views', () => {
    cx.part = makePart(doc, doc.view(ground), { minX: 55000, minY: -5000, maxX: 90000, maxY: 15000 }, 'Part B').id;
    doc.add('views', sectionView(doc, [58000, 9000], [86000, 9000], 'Section 2'));
    doc.add('views', sectionView(doc, [62000, 3000], [62000, 21000], 'Section 3'));
    ext.views?.(cx); // (an edition's own views, on cx)
  });
  const { part } = cx;
  ext.ready?.(cx);

  const plans = [['the plan', ground], ['the upper storey', upper], ['a ceiling plan', ceiling], ['a part of the plan', part], ...(ext.plans?.(cx) || [])]
    .filter(([, id]) => id).map(([name, id]) => ({ name, id, cache: newCache(), prev: null, rec: null }));
  const share = () => ({ wrong: [], short: [], n: 0, kept: 0, items: 0 });
  const counts = { plans: share() };
  // the records a plan view starts over for: those that are neither elements nor views, and the storeys
  const projectRecords = () => { const out = []; for (const [coll, m] of Object.entries(doc.c)) if (coll !== 'elements' && coll !== 'views') out.push(...m.values()); return out.concat(doc.byCat('level')); };
  const sameRecords = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const lostFrom = (prev, next) => { const before = new Set(prev); return next.filter((it) => !before.has(it)).length; };
  const marks = new Set(['viewMarker', ...(ext.marks || [])]); // (what a plan draws from other views: their markers, and what an edition adds)
  const fromOtherViews = (items) => items.filter((it) => marks.has(it.cat)).length;
  // After an edit of other views only: what the plan drew again is no more than it draws again with no
  // change (drawn again here), and what it draws from other views. Gives the plan drawn with no change.
  const keepCheck = (c, what, prev, kept, draw) => {
    const again = draw();
    const lost = lostFrom(prev.items, kept.items), most = lostFrom(kept.items, again.items) + fromOtherViews(kept.items);
    c.n++; c.kept += kept.items.length - lost; c.items += kept.items.length;
    if (lost > most) c.short.push(`${what} (${lost} items drawn again, ${most} at most expected)`);
    return again;
  };
  Object.assign(cx, { keepCheck });
  const check = (label, onlyViews) => {
    const sheetNumbers = app.sheetNumbers?.();
    for (const p of plans) {
      const rec = doc.view(p.id);
      const draw = () => buildPlan(doc, regen, rec, { sheetNumbers, cache: p.cache });
      const kept = draw();
      if (!samePlan(kept, buildPlan(doc, regen, rec, { sheetNumbers }))) counts.plans.wrong.push(`${p.name} after ${label}`);
      p.prev = onlyViews && p.prev && rec === p.rec ? keepCheck(counts.plans, `${p.name} after ${label}`, p.prev, kept, draw) : kept;
      p.rec = rec;
    }
    ext.check?.(cx, label, onlyViews, sheetNumbers);
  };

  const section = () => doc.view(pick(sections()));
  // [what, edit, own]
  const edits = [
    // other views that mark themselves in the plan: sections and elevations
    ['move a section\'s line', () => { const v = section(); const d = [step(), step()]; doc.patch('views', v.id, { a: G.add(v.a, d), b: G.add(v.b, d) }); }],
    ['rename a section', () => { doc.patch('views', section().id, { name: `Section ${Math.floor(rnd() * 50)}` }); }],
    ['change a section\'s depth and heights', () => { doc.patch('views', section().id, { depth: 3000 + Math.round(rnd() * 9000), zMin: pick([null, -800]), zMax: pick([null, 1500, 9000]) }); }],
    ['hide or show a section\'s marker', () => { const v = section(); doc.patch('views', v.id, { hideMarker: v.hideMarker ? undefined : true }); }],
    ['change an elevation', () => { const v = doc.view(pick(elevations)); doc.patch('views', v.id, rnd() < 0.5 ? { name: `${v.dirName} ${Math.floor(rnd() * 9)}`, scale: pick([50, 100, 200]) } : { auto: v.auto === false ? undefined : false, a: [step(20000), -9000], b: [step(20000) + 40000, -9000] }); }],
    ['add a section', () => { const x = 60000 + step(10000) + 10000, y = step(10000) + 10000; doc.add('views', sectionView(doc, [x, y], [x + 8000 + step(3000), y + step(3000)], `Section ${10 + Math.floor(rnd() * 90)}`)); }],
    ['delete a section', () => { const list = sections(); if (list.length > 1) deleteView(pick(list)); }],
    // a part of the plan
    ['change the part\'s crop', () => { const c = doc.view(part).crop; doc.patch('views', part, { crop: { ...c, maxX: c.maxX + step(2000) } }); }],
    // other views: plans, the 3D view, schedules
    ['change another plan\'s scale and detail', () => { doc.patch('views', pick(otherPlans), { scale: pick([50, 100, 200]), detail: pick(['coarse', 'medium', 'fine']) }); }],
    ['rename the upper storey\'s plan', () => { doc.patch('views', upper, { name: `Storey 2 ${Math.floor(rnd() * 9)}` }); }],
    ['change the 3D view', () => { doc.patch('views', v3d, { style: pick(['shaded', 'hidden', 'realistic']), detail: pick(['coarse', 'medium', 'fine']), name: `3D ${Math.floor(rnd() * 9)}` }); }],
    ['change a schedule\'s fields', () => { const t = doc.view(pick(tables)); doc.patch('views', t.id, { fields: t.fields.includes('comments') ? t.fields.filter((f) => f !== 'comments') : [...t.fields, 'comments'] }); }],
    ['rename a schedule', () => { doc.patch('views', pick(tables), { name: `Schedule ${Math.floor(rnd() * 20)}` }); }],
    ['sort a schedule', () => { const t = doc.view(pick(tables)); doc.patch('views', t.id, { sort: [{ key: pick(t.fields), desc: rnd() < 0.5 }] }); }],
    ...(ext.edits?.(cx) || []), // (an edition's own)
    // the plan itself
    ['change the plan\'s scale', () => { doc.patch('views', ground, { scale: pick([50, 100, 200]) }); }],
    ['change the plan\'s crop', () => { const v = doc.view(ground); doc.patch('views', ground, v.cropOn ? { cropOn: false } : { crop: { minX: 50000, minY: -8000, maxX: 100000 + step(5000), maxY: 30000 }, cropOn: true }); }],
    ['rename the plan', () => { doc.patch('views', ground, { name: `Ground ${Math.floor(rnd() * 9)}` }); }],
    ['hide the markers in a ceiling plan', () => { const v = doc.view(ceiling); doc.patch('views', ceiling, { vg: { ...v.vg, viewMarker: { visible: !(v.vg?.viewMarker?.visible ?? true) } } }); }],
    // what every plan is drawn from
    ['change a wall type', () => { doc.patch('types', 'wt-brick115', { typeMark: pick(['W1', 'W2', 'W3']) }); }],
    ['change a door type\'s frame', () => { doc.patch('types', 'dt-sf900', { frameW: pick([40, 50, 70]) }); }],
    ['change a material\'s hatch', () => { const m = doc.mat(pick(doc.type('wt-brick115').layers).mat); doc.patch('materials', m.id, { cut: pick(['diag', 'cross', 'concrete', 'none'].filter((c) => c !== m.cut)) }); }],
    ['change a setting', () => { doc.patch('meta', 'settings', { tempDims: doc.settings.tempDims === 'center' ? 'face' : 'center' }); }],
  ];
  check('the first drawing', false);
  check('no change', true);
  const done = [];
  const order = [...edits.map((e) => e[0]), 'undo', 'undo', 'redo'];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (let i = 0; i < 40; i++) { const r = rnd(); order.push(r < 0.12 ? 'undo' : r < 0.2 ? 'redo' : pick(edits)[0]); }
  order.splice(1 + Math.floor(rnd() * (order.length - 1)), 0, 'undo', 'redo'); // (a redo with something to redo)
  let onlyViews = 0;
  for (const [i, what] of order.entries()) {
    let label = what;
    const before = projectRecords();
    if (what === 'undo') { if (doc.canUndo()) doc.undo(); else label = 'no undo'; }
    else if (what === 'redo') { if (doc.canRedo()) doc.redo(); else label = 'no redo'; }
    else {
      const [, fn, ownTx] = edits.find((e) => e[0] === what);
      if (ownTx) fn(); else doc.run(what, fn);
    }
    const views = sameRecords(before, projectRecords());
    if (views) onlyViews++;
    done.push(label);
    check(`${i + 1}: ${label}`, views);
  }
  const kinds = new Set(done);
  const missing = [...edits.map((e) => e[0]), 'undo', 'redo'].filter((k) => !kinds.has(k));
  const pc = (c) => `${Math.round((100 * c.kept) / (c.items || 1))}%`;
  const wrong = (c) => [...c.wrong.slice(0, 3).map((w) => `; differs: ${w}`), ...c.short.slice(0, 3).map((w) => `; drew again ${w}`)].join('');
  ok(!missing.length && onlyViews >= 30, `the edits made include each kind (${done.length} edits, ${onlyViews} of them of other views or elements only${missing.length ? `; not made: ${missing.join(', ')}` : ''})`);
  ok(!counts.plans.wrong.length && !counts.plans.short.length && counts.plans.n >= 60,
    `plans: the kept plan is the plan drawn whole after each edit, in ${plans.length} plans; after each edit of other views only, each draws again no more than with no change but what it draws from other views (${counts.plans.n} drawings, ${pc(counts.plans)} of the items kept${wrong(counts.plans)})`);
  ext.report?.(cx, { pc, wrong });
}
