// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What regeneration works out again after an edit (Regen.invalidate, the classes' rules, the storeys'
// enclosed areas): only what the edit reaches, and what comes out is what working the whole model out
// again gives.
//   node tests/regen_reach.mjs
//
//   same    after random edits of a project of about 1,000 elements (walls straight, curved, leaning and
//           glazed, one embedded in another, joined at corners, tees and points and not; doors, windows
//           and openings; slabs, ceilings and roofs with walls connected to them; rooms, room boundary
//           lines, columns, pillars, beams and footings; spaces and zones where the edition has them):
//           moved, reshaped, joined and unjoined, hosted elsewhere, of another type or storey, deleted,
//           with undo and redo, every element's geometry equals a fresh Regen's on the same document,
//           item for item, and so do every storey's enclosed areas; and a wall edit works out again a
//           small part of the walls
//   scale   at about 8,000 elements, a wall edit works out again the walls near it and what they host,
//           not every wall; a wall height edit leaves the storey's enclosed areas and its rooms as they
//           were, a wall move works the areas out again once; a door move works out the door and its
//           wall, a room rename the room; each the same as a fresh Regen
//   stacked on six storeys of the same plan, a wall moved works out again only walls of its own
//           storey (those of the others only touch it at a storey's height); a wall standing through two
//           storeys joins a wall of each and is worked out again when either moves, but not when a wall
//           that only touches it does; each the same as a fresh Regen. Moved with Move, or an end dragged, a wall
//           takes with it the walls joined to it of its own storey (both, for the wall through two), not those
//           of the storeys over and under it that end at the same points
await import('./harness.mjs');
const { app } = await import('../src/ctx.js');
const { Doc } = await import('../src/model/doc.js');
const { Regen } = await import('../src/geometry/regen.js');
const { newProject } = await import('../src/model/template.js');
const { categories } = await import('../src/kernel/api.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// a seeded random number generator, so a failure can be seen again
let seed = 20261118;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(rnd() * list.length)];
const step = (n = 500) => Math.round((rnd() * 2 - 1) * n);

// The same value: numbers with Object.is, functions by their text, the regen's own count (rev) left out.
// Returns null, or where the two first differ.
function diff(a, b, path = '', seen = new Set()) {
  if (Object.is(a, b)) return null;
  if (typeof a === 'function' && typeof b === 'function') return String(a) === String(b) ? null : path || '(function)';
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return path || '(value)';
  if (seen.has(a)) return null;
  seen.add(a);
  if (Array.isArray(a) !== Array.isArray(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return `${path} (kind)`;
  if (a instanceof Map || a instanceof Set) {
    const x = [...a], y = [...b];
    if (x.length !== y.length) return `${path} (size)`;
    for (let i = 0; i < x.length; i++) { const d = diff(x[i], y[i], `${path}[${i}]`, seen); if (d) return d; }
    return null;
  }
  if (ArrayBuffer.isView(a)) {
    if (a.length !== b.length) return `${path} (length)`;
    for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return `${path}[${i}]`;
    return null;
  }
  const ka = Object.keys(a).filter((k) => k !== 'rev'), kb = Object.keys(b).filter((k) => k !== 'rev');
  if (ka.length !== kb.length) return `${path} (keys ${ka.length}/${kb.length})`;
  for (const k of ka) {
    if (!Object.hasOwn(b, k)) return `${path}.${k} (missing)`;
    const d = diff(a[k], b[k], `${path}.${k}`, seen);
    if (d) return d;
  }
  return null;
}

// What `regen` works out, counted by class.
function counting(regen) {
  const counts = new Map();
  const compute = regen.compute.bind(regen);
  regen.compute = (el) => { counts.set(el.cat, (counts.get(el.cat) || 0) + 1); return compute(el); };
  let built = 0;
  const regionsOf = regen.regionsOf.bind(regen);
  regen.regionsOf = (id) => { const before = regen.roomCache.get(id)?.data; const r = regionsOf(id); if (r !== before) built++; return r; };
  return { counts, total: () => [...counts.values()].reduce((s, n) => s + n, 0), built: () => built, clear: () => { counts.clear(); built = 0; } };
}
const wire = (doc) => {
  const regen = new Regen(doc);
  doc.bus.on('change', (e) => regen.invalidate(e.changes));
  app.doc = doc; app.regen = regen;
  return regen;
};
const regenAll = (doc, regen) => { for (const id of doc.c.elements.keys()) regen.get(id); };

// Every element's geometry and every storey's enclosed areas from `regen`, against a fresh Regen.
function against(doc, regen) {
  regenAll(doc, regen);
  const fresh = new Regen(doc), wrong = [];
  for (const e of doc.elements()) {
    const d = diff(regen.get(e.id), fresh.get(e.id));
    if (d) wrong.push(`${e.cat} ${e.id}${d}`);
  }
  // (areas that cannot be worked out compare as what was thrown)
  const areas = (r, id) => { try { return r.levelRegions(id).regions; } catch (err) { return `throws ${err.message}`; } };
  for (const lv of doc.levels()) {
    const d = diff(areas(regen, lv.id), areas(fresh, lv.id));
    if (d) wrong.push(`the enclosed areas of ${lv.name}${d}`);
  }
  return wrong;
}

// Cells of 6 m, each with two walls (joined at the nodes), a door, a window, a slab, a room and a
// column: 7 elements a cell (and a duct and a pipe with `services`).
function addCells(doc, cells, { x0 = 0, y0 = 0, services = false } = {}) {
  const [L1, L2] = doc.levels();
  const side = Math.ceil(Math.sqrt(cells));
  const S = 6000;
  doc.run('Cells', () => {
    let n = 0;
    for (let i = 0; i < side && n < cells; i++) {
      for (let j = 0; j < side && n < cells; j++, n++) {
        const x = x0 + i * S, y = y0 + j * S;
        const ws = doc.addEl({ cat: 'wall', typeId: 'wt-brick115', a: [x, y], b: [x + S, y], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
        const ww = doc.addEl({ cat: 'wall', typeId: 'wt-brick115', a: [x, y], b: [x, y + S], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
        doc.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: ws, t: 3000, sill: 0, mark: `D${n}` });
        doc.addEl({ cat: 'window', typeId: 'wn-cs1500', hostId: ww, t: 3000, sill: 900 });
        doc.addEl({ cat: 'floor', typeId: 'ft-tile', levelId: L1.id, offset: 0, boundary: [[x, y], [x + S, y], [x + S, y + S], [x, y + S]], structural: true });
        doc.addEl({ cat: 'room', levelId: L1.id, p: [x + S / 2, y + S / 2], name: `Room ${n % 7}`, number: String(100 + n) });
        if (services) {
          doc.addEl({ cat: 'duct', typeId: 'dut-rect', levelId: L1.id, a: [x + 500, y + 2000], b: [x + S - 500, y + 2000], offA: 2600, offB: 2600, w: 400, h: 300, system: 'sys-sa' });
          doc.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: L1.id, a: [x + 500, y + 4000], b: [x + S - 500, y + 4000], offA: 900, offB: 900, d: 50, system: 'sys-dcw' });
        }
        doc.addEl({ cat: 'column', typeId: 'sc-300x450', p: [x + 1500, y + 1500], rot: 0, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, roomBounding: n % 3 === 0 });
      }
    }
  });
}

// ------------------------------------------------------------------ same
{
  const doc = buildSampleProject({ clientId: 'reach1', user: 'Tester' });
  const [L1, L2, R] = doc.levels();
  const X = 40000; // (the cells and the rest stand east of the sample)
  addCells(doc, 64, { x0: X });
  doc.run('More', () => {
    const W = (a, b, extra = {}) => doc.addEl({ cat: 'wall', typeId: 'wt-brick115', a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', ...extra }).id;
    // a curved wall, a tapered one and a slanted one, joined to the cells' walls; walls meeting at a point
    W([X + 48000, 0], [X + 48000, 12000], { bulge: 0.3 });
    W([X + 48000, 12000], [X + 48000, 18000], { xsec: 'tapered', taperExt: 4, taperInt: 2 });
    W([X + 48000, 18000], [X + 48000, 24000], { xsec: 'slanted', slant: 3 });
    W([X + 51000, 21000], [X + 48000, 24000]);
    W([X + 54000, 24000], [X + 48000, 24000]);
    // a glazed facade embedded in a wall, and one standing alone
    const host = W([X, -6000], [X + 12000, -6000], { typeId: 'wt-brick230' });
    W([X + 3000, -6000], [X + 9000, -6000], { typeId: 'wt-cw' });
    W([X + 14000, -6000], [X + 20000, -6000], { typeId: 'wt-cw' });
    doc.addEl({ cat: 'opening', hostId: host, t: 10500, w: 900, h: 2100, sill: 0 });
    // walls with their tops under a roof and their bottoms on a slab; a ceiling
    const roof = doc.addEl({ cat: 'roof', typeId: 'rt-gen150', levelId: L2.id, baseOffset: 0, boundary: [[X - 1000, -9000], [X + 21000, -9000], [X + 21000, -3000], [X - 1000, -3000]], slopes: [30, null, 30, null] }).id;
    const slab = doc.addEl({ cat: 'floor', typeId: 'ft-rcc150', levelId: L1.id, offset: 400, boundary: [[X - 1000, -9000], [X + 21000, -9000], [X + 21000, -3000], [X - 1000, -3000]] }).id;
    W([X, -9000], [X + 12000, -9000], { attachTop: roof, attachBase: slab });
    W([X + 12000, -9000], [X + 12000, -6000], { attachTop: roof });
    W([X, -9000], [X, -6000], { attachBase: slab });
    doc.addEl({ cat: 'ceiling', typeId: 'ct-gyp', levelId: L1.id, offset: 2600, boundary: [[X, 0], [X + 12000, 0], [X + 12000, 12000], [X, 12000]] });
    // room boundary lines, pillars, beams and footings among the cells
    doc.addEl({ cat: 'roomSep', levelId: L1.id, a: [X + 3000, 0], b: [X + 3000, 6000] });
    doc.addEl({ cat: 'roomSep', levelId: L1.id, a: [X + 6000, 3000], b: [X + 12000, 3000] });
    doc.addEl({ cat: 'acolumn', typeId: 'ac-450', p: [X + 15000, 3000], rot: 0, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0 });
    doc.addEl({ cat: 'acolumn', typeId: 'ac-r450', p: [X + 21000, 9000], rot: 0, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0 });
    for (const y of [1500, 7500]) doc.addEl({ cat: 'beam', typeId: 'bm-230x450', a: [X + 1500, y], b: [X + 7500, y], levelId: L2.id, offA: 0, offB: 0, usage: 'girder' });
    doc.addEl({ cat: 'footing', typeId: 'fd-wall600', hostId: host, offset: 0 });
    doc.addEl({ cat: 'footing', typeId: 'fd-1500', p: [X + 1500, 1500], rot: 0, levelId: L1.id, offset: -600 });
    // rooms on the upper storey too, over the cells
    for (const p of [[X + 3000, 3000], [X + 9000, 9000]]) doc.addEl({ cat: 'room', levelId: L2.id, p, name: 'Upper' });
    W([X, 0], [X + 12000, 0], { baseLevel: L2.id, topLevel: R.id });
    W([X, 0], [X, 12000], { baseLevel: L2.id, topLevel: R.id });
    W([X, 12000], [X + 12000, 12000], { baseLevel: L2.id, topLevel: R.id });
    W([X + 12000, 0], [X + 12000, 12000], { baseLevel: L2.id, topLevel: R.id });
  });
  // spaces and a zone, where the edition has them
  const spaces = categories.has('space') && categories.has('spaceZone');
  if (spaces) {
    doc.run('Spaces', () => {
      const zone = doc.addEl({ cat: 'spaceZone', name: 'Zone 1', color: '#2f80c0', purpose: 'hvac', heatSet: 20, coolSet: 24 }).id;
      for (const p of [[X + 3000, 9000], [X + 9000, 3000], [X + 15000, 15000]]) doc.addEl({ cat: 'space', levelId: L1.id, p, name: 'Space', zoneId: zone });
    });
  }
  const regen = wire(doc);
  const count = counting(regen);
  regenAll(doc, regen);
  for (const lv of doc.levels()) regen.levelRegions(lv.id);

  const ofCat = (...cats) => [...doc.elements()].filter((e) => cats.includes(e.cat));
  const types = (cat, f = () => true) => doc.typesOf(cat).filter(f).map((t) => t.id);
  const wallTypes = types('wall', (t) => !t.curtain), facadeTypes = types('wall', (t) => !!t.curtain);
  const levels = doc.levels();
  const edits = [
    ['move a wall end', () => { const w = pick(ofCat('wall')); const k = rnd() < 0.5 ? 'a' : 'b'; doc.setEl(w.id, { [k]: [w[k][0] + step(), w[k][1] + step()] }); }],
    ['move a wall', () => { const w = pick(ofCat('wall')); const d = [step(), step()]; doc.setEl(w.id, { a: [w.a[0] + d[0], w.a[1] + d[1]], b: [w.b[0] + d[0], w.b[1] + d[1]] }); }],
    ['curve a wall or straighten it', () => { const w = pick(ofCat('wall')); doc.setEl(w.id, { bulge: w.bulge ? 0 : 0.2 * (rnd() < 0.5 ? 1 : -1) }); }],
    ['join a wall end to another\'s', () => { const [w, v] = [pick(ofCat('wall')), pick(ofCat('wall'))]; if (w.id !== v.id) doc.setEl(w.id, { [rnd() < 0.5 ? 'a' : 'b']: [...v[rnd() < 0.5 ? 'a' : 'b']] }); }],
    ['end a wall on another\'s face', () => { const [w, v] = [pick(ofCat('wall')), pick(ofCat('wall'))]; if (w.id !== v.id) doc.setEl(w.id, { b: [(v.a[0] + v.b[0]) / 2, (v.a[1] + v.b[1]) / 2] }); }],
    ['stop or let a wall end join', () => { const w = pick(ofCat('wall')); const k = rnd() < 0.5 ? 'noJoinA' : 'noJoinB'; doc.setEl(w.id, { [k]: w[k] ? undefined : true }); }],
    ['change a wall\'s height', () => { const w = pick(ofCat('wall')); doc.setEl(w.id, { topOffset: step(1500) }); }],
    ['change a wall\'s type', () => { const w = pick(ofCat('wall')); doc.setEl(w.id, { typeId: pick(rnd() < 0.2 ? facadeTypes : wallTypes) }); }],
    ['move a wall to another storey', () => { const w = pick(ofCat('wall')); const i = Math.floor(rnd() * (levels.length - 1)); doc.setEl(w.id, { baseLevel: levels[i].id, topLevel: rnd() < 0.7 ? levels[i + 1].id : null, height: 2500 }); }],
    ['lean a wall or stand it up', () => { const w = pick(ofCat('wall')); doc.setEl(w.id, pick([{ xsec: 'vertical' }, { xsec: 'tapered', taperExt: step(8), taperInt: step(8) }, { xsec: 'slanted', slant: step(6) }])); }],
    ['flip a wall or move its location line', () => { const w = pick(ofCat('wall')); doc.setEl(w.id, rnd() < 0.5 ? { flip: !w.flip } : { loc: pick(['center', 'finExt', 'finInt', 'coreExt', 'coreInt']) }); }],
    ['let a wall or column bound rooms or not', () => { const e = pick(ofCat('wall', 'column', 'acolumn')); doc.setEl(e.id, { roomBounding: e.roomBounding === false ? true : e.cat === 'column' ? !e.roomBounding : false }); }],
    ['connect a wall\'s top or bottom', () => { const w = pick(ofCat('wall')), s = pick(ofCat('roof', 'floor', 'ceiling')); doc.setEl(w.id, rnd() < 0.5 ? { attachTop: s.id } : { attachBase: s.id }); }],
    ['disconnect a wall', () => { const w = pick(ofCat('wall').filter((e) => e.attachTop || e.attachBase)); if (w) doc.setEl(w.id, { attachTop: undefined, attachBase: undefined }); }],
    ['add a wall', () => { const x = X + step(20000) + 20000, y = step(20000) + 20000; doc.addEl({ cat: 'wall', typeId: pick(wallTypes), a: [x, y], b: [x + 3000 + step(2000), y + step(3000)], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }); }],
    ['delete a wall', () => { doc.delEl(pick(ofCat('wall')).id); }],
    ['move a door or a window', () => { const d = pick(ofCat('door', 'window', 'opening')); doc.setEl(d.id, { t: Math.max(600, (d.t || 1000) + step(800)) }); }],
    ['raise a window', () => { const d = pick(ofCat('window', 'opening')); doc.setEl(d.id, { sill: Math.max(0, (d.sill || 0) + step(400)) }); }],
    ['change a door\'s type', () => { const d = pick(ofCat('door')); doc.setEl(d.id, { typeId: pick(types('door')) }); }],
    ['host a door in another wall', () => { const d = pick(ofCat('door', 'window')), w = pick(ofCat('wall')); doc.setEl(d.id, { hostId: w.id, t: 1000 + rnd() * 2000 }); }],
    ['add a door', () => { const w = pick(ofCat('wall')); doc.addEl({ cat: 'door', typeId: pick(types('door')), hostId: w.id, t: 1200 + rnd() * 2000, sill: 0 }); }],
    ['delete a door', () => { doc.delEl(pick(ofCat('door', 'window', 'opening')).id); }],
    ['move a slab corner', () => { const f = pick(ofCat('floor', 'ceiling')); const b = f.boundary.map((p) => [...p]); const i = Math.floor(rnd() * b.length); b[i] = [b[i][0] + step(), b[i][1] + step()]; doc.setEl(f.id, { boundary: b }); }],
    ['raise a slab', () => { const f = pick(ofCat('floor', 'ceiling')); doc.setEl(f.id, { offset: (f.offset || 0) + step(600) }); }],
    ['move a slab to another storey', () => { const f = pick(ofCat('floor')); doc.setEl(f.id, { levelId: pick(levels).id }); }],
    ['delete a slab', () => { doc.delEl(pick(ofCat('floor', 'ceiling')).id); }],
    ['change a roof', () => { const r = pick(ofCat('roof')); doc.setEl(r.id, rnd() < 0.5 ? { baseOffset: (r.baseOffset || 0) + step(800) } : { boundary: r.boundary.map((p, i) => (i === 0 ? [p[0] + step(), p[1] + step()] : [...p])) }); }],
    ['rename a room', () => { const r = pick(ofCat('room')); doc.setEl(r.id, { name: `Room ${Math.floor(rnd() * 7)}` }); }],
    ['move a room', () => { const r = pick(ofCat('room')); doc.setEl(r.id, { p: [r.p[0] + step(3000), r.p[1] + step(3000)] }); }],
    ['move a room to another storey', () => { const r = pick(ofCat('room')); doc.setEl(r.id, { levelId: pick(levels).id }); }],
    ['add a room', () => { doc.addEl({ cat: 'room', levelId: pick([L1, L2]).id, p: [X + 3000 + 6000 * Math.floor(rnd() * 8), 3000 + 6000 * Math.floor(rnd() * 8)], name: 'Added' }); }],
    ['delete a room', () => { doc.delEl(pick(ofCat('room')).id); }],
    ['add or move a boundary line', () => { const s = pick(ofCat('roomSep')); if (s && rnd() < 0.6) doc.setEl(s.id, { a: [s.a[0] + step(2000), s.a[1]], b: [s.b[0] + step(2000), s.b[1]] }); else { const x = X + 6000 * Math.floor(rnd() * 8) + 3000, y = 6000 * Math.floor(rnd() * 8); doc.addEl({ cat: 'roomSep', levelId: L1.id, a: [x, y], b: [x, y + 6000] }); } }],
    ['delete a boundary line', () => { const s = pick(ofCat('roomSep')); if (s) doc.delEl(s.id); }],
    ['move a column or a pillar', () => { const c = pick(ofCat('column', 'acolumn')); doc.setEl(c.id, { p: [c.p[0] + step(), c.p[1] + step()] }); }],
    ['change a column\'s type', () => { const c = pick(ofCat('column')); doc.setEl(c.id, { typeId: pick(types('column')) }); }],
    ['move a column to another storey', () => { const c = pick(ofCat('column', 'acolumn')); const i = Math.floor(rnd() * (levels.length - 1)); doc.setEl(c.id, { baseLevel: levels[i].id, topLevel: levels[i + 1].id }); }],
    ['delete a column', () => { doc.delEl(pick(ofCat('column', 'acolumn')).id); }],
    ['move a beam end', () => { const b = pick(ofCat('beam')); doc.setEl(b.id, { a: [b.a[0] + step(), b.a[1] + step()] }); }],
    ['delete a beam', () => { doc.delEl(pick(ofCat('beam')).id); }],
    ['change a footing', () => { const f = pick(ofCat('footing')); doc.setEl(f.id, f.hostId ? { typeId: pick(['fd-wall600', 'fd-wall900']) } : { p: [f.p[0] + step(), f.p[1] + step()] }); }],
    ...(spaces ? [
      ['move a space', () => { const s = pick(ofCat('space')); doc.setEl(s.id, { p: [s.p[0] + step(3000), s.p[1] + step(3000)] }); }],
      ['take a space out of its zone', () => { const s = pick(ofCat('space')); doc.setEl(s.id, { zoneId: s.zoneId ? undefined : ofCat('spaceZone')[0].id }); }],
    ] : []),
  ];
  // each edit once, then edits at random, with undo and redo among them
  const order = [...edits.map((e) => e[0]), 'undo', 'undo', 'redo'];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (let i = 0; i < 50; i++) { const r = rnd(); order.push(r < 0.12 ? 'undo' : r < 0.2 ? 'redo' : pick(edits)[0]); }
  // (what an edit is of, for the counts)
  const GROUPS = [['door', /door|window/], ['room', /\ba room\b/], ['boundary line', /boundary line/], ['wall', /wall/], ['slab', /slab/], ['roof', /roof/], ['column', /column|pillar/], ['beam', /beam/], ['footing', /footing/], ['space', /space/]];
  const wrong = [], kinds = new Set(), by = new Map(), wallShare = [];
  let steps = 0;
  for (const what of order) {
    let label = what;
    count.clear();
    if (what === 'undo') { if (doc.canUndo()) doc.undo(); else label = 'no undo'; }
    else if (what === 'redo') { if (doc.canRedo()) doc.redo(); else label = 'no redo'; }
    else doc.run(what, edits.find((e) => e[0] === what)[1]);
    const bad = against(doc, regen);
    steps++;
    kinds.add(label);
    const group = GROUPS.find(([, re]) => re.test(label))?.[0] || label;
    (by.get(group) || by.set(group, []).get(group)).push(count.total());
    if (group === 'wall') wallShare.push((count.counts.get('wall') || 0) / doc.byCat('wall').length);
    if (bad.length) wrong.push(`${steps}: ${label}: ${bad.length} differ, e.g. ${bad.slice(0, 3).join('; ')}`);
  }
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
  ok(kinds.has('undo') && kinds.has('redo') && edits.every(([k]) => kinds.has(k)), `the edits made include each of ${edits.length} kinds, undo and redo (${steps} in all)`);
  ok(!wrong.length, `after each edit every element's geometry and every storey's enclosed areas equal a fresh Regen's, item for item${wrong.length ? `: ${wrong.length} edits wrong, e.g. ${wrong.slice(0, 3).join(' | ')}` : ''}`);
  console.log(`  of ${doc.c.elements.size} elements (${doc.byCat('wall').length} walls), worked out again an edit, on average: ${[...by].map(([g, xs]) => `${g} ${mean(xs).toFixed(1)}`).join(', ')}`);
  ok(mean(wallShare) < 0.2, `a wall edit works out again a small part of the walls (${Math.round(100 * mean(wallShare))}% on average; every wall before)`);
  ok(mean(by.get('room')) <= 2, `a room edit works out again the room alone (${mean(by.get('room')).toFixed(1)} elements on average; every room before)`);

  // a boundary line with no end (from a damaged file) is left out of the storey's areas
  const rooms1 = () => doc.byCat('room').filter((r) => r.levelId === L1.id);
  let odd = null;
  doc.run('Odd line', () => { odd = doc.addEl({ cat: 'roomSep', levelId: L1.id, a: undefined, b: [X, 0] }).id; });
  const during = against(doc, regen);
  const roomsKept = rooms1().every((r) => regen.get(r.id) !== null);
  ok(roomsKept && !during.length, `a boundary line with no end is left out of the storey's areas: its rooms keep the geometry a fresh Regen gives${during.length ? `: ${during.slice(0, 3).join('; ')}` : ''}`);
  // areas that cannot be worked out (made to fail here while that line is there): the storey's rooms are left
  // without geometry, and once the line is taken out they have theirs again, as a fresh Regen gives
  const warn = console.warn;
  console.warn = () => {};
  const own = Object.getPrototypeOf(regen).enclosedAreas;
  regen.enclosedAreas = function (levelId, kept) { if (doc.el(odd)) throw new Error('made to fail'); return own.call(this, levelId, kept); };
  doc.run('Odd line moved', () => doc.setEl(odd, { b: [X, 10] }));
  const roomsGone = rooms1().every((r) => regen.get(r.id) === null);
  doc.run('Odd line out', () => doc.delEl(odd));
  const after = against(doc, regen);
  delete regen.enclosedAreas;
  console.warn = warn;
  ok(roomsGone && !after.length, `areas that cannot be worked out leave the storey's rooms without geometry, and once what failed is taken out they have theirs again, as a fresh Regen gives${after.length ? `: ${after.slice(0, 3).join('; ')}` : ''}`);
}

// ------------------------------------------------------------------ scale
{
  Doc.strict = false; // (as in the app: the records are not frozen)
  const doc = newProject({ clientId: 'reach2', user: 'Tester' });
  addCells(doc, 889, { services: categories.has('duct') && categories.has('pipe') });
  const regen = wire(doc);
  const count = counting(regen);
  regenAll(doc, regen);
  for (const lv of doc.levels()) regen.levelRegions(lv.id);
  const walls = doc.byCat('wall'), doors = doc.byCat('door'), rooms = doc.byCat('room');
  const edit = (name, fn) => {
    count.clear();
    doc.run(name, fn);
    const wrong = against(doc, regen);
    return { walls: count.counts.get('wall') || 0, rooms: count.counts.get('room') || 0, total: count.total(), built: count.built(), wrong };
  };
  const n = doc.c.elements.size;
  const w = walls[300];
  const h = edit('Wall height', () => doc.setEl(w.id, { topOffset: -50 }));
  ok(n >= 8000 && h.walls <= 16 && h.rooms === 0 && h.built === 0 && !h.wrong.length,
    `at ${n} elements a wall height edit works out again ${h.walls} of ${walls.length} walls (${h.total} elements), no room, and keeps the storey's enclosed areas${h.wrong.length ? `; differs: ${h.wrong.slice(0, 2).join('; ')}` : ''}`);
  const m = edit('Wall move', () => doc.setEl(w.id, { a: [w.a[0] + 40, w.a[1]], b: [w.b[0] + 40, w.b[1]] }));
  ok(m.walls <= 16 && m.built === 1 && !m.wrong.length,
    `a wall move works out again ${m.walls} walls and the storey's enclosed areas once (${m.built}), then its ${m.rooms} rooms${m.wrong.length ? `; differs: ${m.wrong.slice(0, 2).join('; ')}` : ''}`);
  const d = doc.el(doors[300].id);
  const dm = edit('Door move', () => doc.setEl(d.id, { t: d.t + 200 }));
  ok(dm.total === 2 && dm.built === 0 && !dm.wrong.length, `a door move works out again the door and its wall (${dm.total} elements)${dm.wrong.length ? `; differs: ${dm.wrong.slice(0, 2).join('; ')}` : ''}`);
  const rr = edit('Room rename', () => doc.setEl(rooms[300].id, { name: 'Renamed' }));
  ok(rr.total === 1 && rr.built === 0 && !rr.wrong.length, `a room rename works out again the room (${rr.total} element)${rr.wrong.length ? `; differs: ${rr.wrong.slice(0, 2).join('; ')}` : ''}`);
  Doc.strict = true;
}

// ------------------------------------------------------------------ stacked
// Six storeys of the same plan, one over another (a 3 x 3 grid of 6 m rooms on each), and a wall that
// stands through storeys 3 and 4, joined at one end to a wall of storey 3 and at the other to one of
// storey 4; walls of storeys 2 and 5 meet those ends too, but only touch it at a storey's height.
{
  const doc = newProject({ clientId: 'reach3', user: 'Tester' }, { levels: [0, 1, 2, 3, 4, 5, 6].map((i) => [`Storey ${i + 1}`, i * 3000]) });
  const L = doc.levels(), S = 6000;
  const storeyOf = new Map();
  let tall, low, high, under, over;
  doc.run('Storeys', () => {
    const W = (a, b, s, top = s + 1) => { const id = doc.addEl({ cat: 'wall', typeId: 'wt-brick115', a, b, baseLevel: L[s].id, baseOffset: 0, topLevel: L[top].id, topOffset: 0, loc: 'center' }).id; storeyOf.set(id, s); return id; };
    for (let s = 0; s < 6; s++) {
      for (let j = 0; j <= 3; j++) for (let i = 0; i < 3; i++) doc.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: W([i * S, j * S], [(i + 1) * S, j * S], s), t: 3000, sill: 0 });
      for (let i = 0; i <= 3; i++) for (let j = 0; j < 3; j++) W([i * S, j * S], [i * S, (j + 1) * S], s);
    }
    tall = W([24000, 0], [24000, 6000], 2, 4);
    low = W([18000, 0], [24000, 0], 2);
    high = W([18000, 6000], [24000, 6000], 3);
    under = W([18000, 0], [24000, 0], 1);
    over = W([18000, 6000], [24000, 6000], 4);
  });
  const regen = wire(doc);
  regenAll(doc, regen);
  const worked = new Set();
  const compute = regen.compute.bind(regen);
  regen.compute = (el) => { worked.add(el.id); return compute(el); };
  const zOf = (id) => { const w = doc.el(id); return [doc.elev(w.baseLevel), doc.elev(w.topLevel)]; };
  const overlaps = (x, y) => Math.min(zOf(x)[1], zOf(y)[1]) - Math.max(zOf(x)[0], zOf(y)[0]) >= 1;
  const edit = (name, fn) => { worked.clear(); doc.run(name, fn); const wrong = against(doc, regen); return { walls: [...worked].filter((id) => doc.el(id)?.cat === 'wall'), wrong }; };
  const nudge = (id, dx, dy) => { const w = doc.el(id); doc.setEl(id, { a: [w.a[0] + dx, w.a[1] + dy], b: [w.b[0] + dx, w.b[1] + dy] }); };

  // a wall in the middle of storey 4's plan, moved
  const mid = [...storeyOf].find(([id, s]) => s === 3 && String(doc.el(id).a) === String([S, S]) && String(doc.el(id).b) === String([2 * S, S]))[0];
  const m = edit('Move a wall', () => nudge(mid, 0, 300));
  const others = m.walls.filter((id) => !overlaps(id, mid));
  ok(!others.length && m.walls.length <= 8 && !m.wrong.length,
    `a wall moved on one of six stacked storeys works out again only walls it can join, of its own storey: ${m.walls.length} walls, ${others.length} of other storeys${m.wrong.length ? `; differs: ${m.wrong.slice(0, 2).join('; ')}` : ''}`);

  // the wall through two storeys joins a wall of each, and not those that only touch it at a storey's height
  const g = regen.get(tall);
  const joins = [...(g.joinA.with || []), ...(g.joinB.with || [])];
  ok(g.joinA.with?.includes(low) && g.joinB.with?.includes(high) && !joins.includes(under) && !joins.includes(over),
    `a wall through two storeys joins a wall of each at its ends, not walls that only touch it at a storey's height (${joins.length} joined)`);
  for (const [what, id] of [['the lower storey', low], ['the upper storey', high]]) {
    const r = edit(`Move a wall of ${what}`, () => nudge(id, -200, 0));
    ok(r.walls.includes(tall) && !r.wrong.length, `a wall of ${what} moved works out again the wall through two storeys it joins (${r.walls.length} walls)${r.wrong.length ? `; differs: ${r.wrong.slice(0, 2).join('; ')}` : ''}`);
  }
  for (const [what, id] of [['below', under], ['above', over]]) {
    const r = edit(`Move a wall ${what}`, () => nudge(id, -200, 0));
    ok(!r.walls.includes(tall) && !r.wrong.length, `a wall of the storey ${what} it, which only touches it, moved does not work it out again (${r.walls.length} walls)${r.wrong.length ? `; differs: ${r.wrong.slice(0, 2).join('; ')}` : ''}`);
  }
  // put back and lowered into it, the wall above joins it
  const raised = edit('Lower a wall', () => doc.setEl(over, { a: [18000, 6000], b: [24000, 6000], baseOffset: -1500 }));
  ok(raised.walls.includes(tall) && !raised.wrong.length && regen.get(tall).joinB.with?.includes(over),
    `a wall of the storey above put back and lowered into it works it out again and joins it${raised.wrong.length ? `; differs: ${raised.wrong.slice(0, 2).join('; ')}` : ''}`);

  // moved as Move moves it (the walls joined at its ends follow it): those of its own storey follow, not those of the
  // storeys over and under it that end at the same points, and only its own storey's walls are worked out again
  const { moveElements } = await import('../src/model/ops.js');
  const ends = (id) => String([doc.el(id).a, doc.el(id).b]);
  const kept = new Map([...storeyOf].filter(([id]) => doc.el(id)).map(([id]) => [id, ends(id)]));
  const across = [...storeyOf].find(([id, s]) => s === 2 && String(doc.el(id).a) === String([S, 0]) && String(doc.el(id).b) === String([S, S]))[0];
  const mv = edit('Move a wall, its joins following', () => moveElements([across], [500, 0]));
  const followed = [...kept].filter(([id, was]) => doc.el(id) && ends(id) !== was && id !== across).map(([id]) => id);
  const elsewhere = followed.filter((id) => !overlaps(id, across));
  ok(followed.length - elsewhere.length >= 2 && !elsewhere.length && !mv.walls.some((id) => !overlaps(id, across)) && !mv.wrong.length,
    `a wall moved with the walls joined at its ends following: ${followed.length - elsewhere.length} of its own storey follow, ${elsewhere.length} of the storeys over and under it;`
    + ` ${mv.walls.filter((id) => !overlaps(id, across)).length} walls of other storeys worked out again${mv.wrong.length ? `; differs: ${mv.wrong.slice(0, 2).join('; ')}` : ''}`);
  // the wall through two storeys follows a wall of either storey joined to it
  doc.run('Put back', () => {
    for (const id of [low, under]) doc.setEl(id, { a: [18000, 0], b: [24000, 0] });
    for (const id of [high, over]) doc.setEl(id, { a: [18000, 6000], b: [24000, 6000], baseOffset: 0 });
  });
  const tallMv = edit('Move the wall through two storeys', () => moveElements([tall], [200, 0]));
  const bOf = (id) => String(doc.el(id).b);
  ok(bOf(low) === '24200,0' && bOf(high) === '24200,6000' && bOf(under) === '24000,0' && bOf(over) === '24000,6000' && !tallMv.wrong.length,
    `the wall through two storeys moved: the walls of both storeys joined to it follow, those that only touch it stay (${[low, high, under, over].map(bOf).join('; ')})`);
  // and so with one end dragged (Select's grip)
  const { dragWallEnd } = await import('../src/tools/select.js');
  doc.run('The wall under it to the same point', () => doc.setEl(under, { b: [24200, 0] }));
  const drag = edit('Drag an end of the wall through two storeys', () => dragWallEnd(tall, 'a', [24400, 0]));
  ok(bOf(low) === '24400,0' && bOf(under) === '24200,0' && !drag.wrong.length, `an end of it dragged: the wall of its storey joined there follows, the one under it stays (${bOf(low)}; ${bOf(under)})`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
