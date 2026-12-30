// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sample clinic and the sample hospital (plugins/sample-healthcare): node tests/sample_healthcare.mjs
// (a building's name after it checks that one alone). Of each:
//
//   its size       as large as it is meant to be, and no larger: its elements and the triangles they draw
//   its building   the fronts, the entrance hall, the frame and foundations and the ground round it are there, and
//                  the view of the structure shows concrete and steel alone
//   its services   every connector of the equipment, terminals and fixtures is on a run, each kind of service is
//                  there, and no run or fitting goes through another, a column, a beam or a piece of equipment
//   its rooms      every room is enclosed, with a number of its own, and has a tag in its storey's plan
//   its drawings   the view it opens on, and services plans whose range reaches the services over the ceiling
//   as a project   made the same each time but for its ids, and the same after it is saved and opened
//   as IFC         exported and read back, with as many of each service and of each class of the building that is read back
//                  as what it was (glazed walls, ramps and railings come back as plain solids)
import { ROOT } from './harness.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { buildClinic, buildHospital } = await import('../plugins/sample-healthcare/buildings.js');
const { Doc } = await import('../src/model/doc.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { RUN_CATS, COMP_CATS } = await import('../plugins/mep-core/catalog.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const { importIFC } = await import('../plugins/io-ifc-import/ifcImport.js');

let fails = 0;
const who = { clientId: 'health', user: 'Sample Test' };
const counts = (d) => { const n = {}; for (const el of d.elements()) n[el.cat] = (n[el.cat] || 0) + 1; return n; };
const RUN = new Set(RUN_CATS), SOLID = new Set([...RUN, ...COMP_CATS, 'column', 'beam']);
/** What a building has: how many at least of each class; the types its fronts and its hall are made of. */
const BUILDING = { wall: 100, window: 20, door: 60, floor: 10, roof: 3, ceiling: 6, stair: 5, railing: 10, ramp: 1, column: 60, beam: 150, footing: 10, parking: 10, modeltext: 2 };
const PARTS = ['wt-stone', 'wt-terracotta', 'wt-panel', 'wt-hall', 'wt-tower', 'wt-louvre', 'wt-fin', 'ft-shade', 'rt-zinc', 'bm-tube150', 'bm-tube100', 'sc-tube320', 'st-steel', 'wt-rcc200'];
const FRAME = new Set(['column', 'beam', 'footing']), BUILT = new Set(['wall', 'floor', 'roof', 'stair']);
/** The box round a list of positions. */
function boxOf(pos) {
  const b = [1 / 0, 1 / 0, 1 / 0, -1 / 0, -1 / 0, -1 / 0];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; b[k] = Math.min(b[k], pos[i]); b[k + 3] = Math.max(b[k + 3], pos[i]); }
  return b;
}
/** `most` and `least`: elements; `draws`: millions of triangles at most; `rooms`: at least; `plans`: of services. */
async function check(name, build, { least, most, draws, rooms: many, plans: sets }) {
  const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}: ${m}`); if (!c) fails++; };
  const doc = build(who), regen = new Regen(doc), net = regen.shared('mep');
  const all = counts(doc);

  // ---------------------------------------------------------------- its solids, and its size
  const solids = [], none = [];
  let triangles = 0;
  for (const el of doc.elements()) {
    const g = regen.get(el.id);
    if (!g) { none.push(`${el.cat} ${el.id}`); continue; }
    partsFor(el, g, 'medium').forEach((p, i) => {
      triangles += p.pos.length / 9;
      if (!p.pos.length || !SOLID.has(el.cat)) return;
      // (a run's first part is its straight piece, the others the fittings it owns, each of every run it joins)
      const fit = RUN.has(el.cat) && i > 0;
      solids.push({ box: boxOf(p.pos), el, of: fit ? [el.id, ...g.fittings[i - 1].ends] : [el.id] });
    });
  }
  ok(!none.length, `every element has its geometry${none.length ? `: not ${none.slice(0, 5).join(', ')}` : ''}`);
  const n = doc.c.elements.size;
  ok(n > least && n < most, `it has ${n} elements, between ${least} and ${most}`);
  ok(triangles < draws * 1e6, `whose 3D view draws no more than ${draws} million triangles (${(triangles / 1e6).toFixed(2)} million)`);

  // ---------------------------------------------------------------- its building
  const lacks = Object.entries(BUILDING).filter(([c, few]) => !(all[c] >= few)).map(([c]) => c);
  ok(!lacks.length, `its fronts, rooms, frame, foundations and site are there: ${Object.keys(BUILDING).map((c) => `${c} ${all[c] || 0}`).join(', ')}${lacks.length ? `, but few or no ${lacks.join(', ')}` : ''}`);
  const used = new Set([...doc.elements()].map((el) => el.typeId)), unused = PARTS.filter((t) => !used.has(t));
  ok(!unused.length, `with its cladding, glazed hall and stair towers, trusses, sunshades and steel stair${unused.length ? `, but no ${unused.join(', ')}` : ''}`);
  const bare = doc.c.views.values().find((v) => v.name === 'Structure');
  const seen = [...doc.elements()].filter((el) => FRAME.has(el.cat) || (bare.vg[el.cat]?.visible !== false && BUILT.has(el.cat) && !bare.hidden.includes(el.id)));
  const soft = seen.filter((el) => (el.cat === 'wall' ? !/^wt-rcc/.test(el.typeId) : el.cat === 'floor' && !el.structural));
  ok(seen.length > 300 && !soft.length, `its view of the structure shows ${seen.length} parts, all of concrete or steel${soft.length ? `, but for ${soft.length}, as ${soft[0].typeId}` : ''}`);

  // ---------------------------------------------------------------- its services
  const joined = new Set(), nextTo = new Map();
  const link = (a, b) => { if (!nextTo.has(a)) nextTo.set(a, new Set()); nextTo.get(a).add(b); };
  for (const c of Object.values(net.clusters)) for (const node of c.nodes) {
    for (const q of node.conns) joined.add(`${q.compId}#${q.idx}`);
    const ids = [...node.ends.map((e) => e.id), ...node.conns.map((q) => q.compId)];
    for (const a of ids) for (const b of ids) if (a !== b) link(a, b);
  }
  const loose = [];
  let connectors = 0;
  for (const el of doc.elements()) (regen.get(el.id)?.conns || []).forEach((q, i) => { connectors++;
    if (!joined.has(`${el.id}#${i}`)) loose.push(`${el.typeId} ${q.name}`); });
  ok(connectors > 300 && !loose.length, `each of its ${connectors} connectors is on a duct, pipe or conduit${loose.length ? `: not ${loose.length}, as ${loose.slice(0, 5).join(', ')}` : ''}`);
  const few = [...RUN, 'airTerminal', 'mechEquip', 'plumbFixture', 'sprinkler', 'lightFixture', 'elecFixture', 'elecEquip'].filter((c) => !(all[c] >= 3));
  ok(!few.length, `every kind of service is there: ${[...RUN].map((c) => `${c} ${all[c]}`).join(', ')}${few.length ? `, but few or no ${few.join(', ')}` : ''}`);

  // Two solids clash where their boxes share more than 8 mm each way, unless one is joined to the other.
  const CELL = 2000, DEEP = 8;
  const cells = new Map();
  solids.forEach(({ box: b }, i) => {
    const at = (k) => [Math.floor(b[k] / CELL), Math.floor(b[k + 3] / CELL)];
    const [[x0, x1], [y0, y1], [z0, z1]] = [at(0), at(1), at(2)];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = `${x},${y},${z}`;
      if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
  });
  const together = (A, B) => A.of.some((a) => B.of.some((b) => a === b || nextTo.get(a)?.has(b)));
  const service = (s) => RUN.has(s.el.cat) || s.el.cat === 'mechEquip';
  const clashes = new Map();
  for (const list of cells.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const A = solids[list[i]], B = solids[list[j]];
    if (!service(A) && !service(B)) continue;
    if ([0, 1, 2].some((k) => Math.min(A.box[k + 3], B.box[k + 3]) - Math.max(A.box[k], B.box[k]) < DEEP) || together(A, B)) continue;
    clashes.set([list[i], list[j]].sort((a, b) => a - b).join(), `${A.el.cat} ${A.el.id} and ${B.el.cat} ${B.el.id}`);
  }
  ok(!clashes.size, `no duct, pipe, tray or conduit goes through another, the structure or the equipment${clashes.size ? `: ${clashes.size} do, as ${[...clashes.values()].slice(0, 5).join('; ')}` : ''}`);

  // ---------------------------------------------------------------- its rooms and drawings
  const rooms = doc.byCat('room'), open = rooms.filter((r) => !regen.get(r.id).enclosed);
  ok(rooms.length > many && !open.length, `its ${rooms.length} rooms are enclosed${open.length ? `, but for ${open.slice(0, 5).map((r) => `${r.number} ${r.name}`).join(', ')}` : ''}`);
  ok(new Set(rooms.map((r) => r.number)).size === rooms.length, 'and no two have one number');
  const views = [...doc.c.views.values()], tagged = new Set(doc.byCat('tag').map((t) => t.hostId));
  ok(rooms.every((r) => tagged.has(r.id)), 'each with a tag');
  const { openingViewId } = await import('../src/model/openingView.js');
  const first = doc.view(openingViewId(doc));
  ok(first?.name === 'Building' && !first.sectionBox, 'it opens on the whole building, not cut');
  const plans = views.filter((v) => ['Mechanical', 'Plumbing', 'Electrical'].includes(v.discipline));
  const blind = plans.filter((v) => {
    const z = Number(doc.el(v.levelId).elevation) + v.range.top;
    return !doc.elements().some((el) => RUN.has(el.cat) && el.levelId === v.levelId && v.vg[el.cat]?.visible !== false
      && boxOf(partsFor(el, regen.get(el.id), 'medium')[0].pos)[2] < z);
  });
  ok(plans.length === sets && !blind.length, `its ${plans.length} services plans, three to a storey and two for the roof, each show services${blind.length ? `, but for ${blind.map((v) => v.name).join(', ')}` : ''}`);

  // ---------------------------------------------------------------- as a project, and as IFC
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(same(counts(build(who)), all), 'made again it has as many of each class');
  const kept = JSON.stringify(doc.toJSON()), back = new Doc(JSON.parse(kept), who);
  ok(same(counts(back), all) && JSON.stringify(back.toJSON()) === kept, `saved and opened it is the same project (${(kept.length / 1e6).toFixed(1)} MB)`);
  {
    const W = createRequire(import.meta.url)('../vendor/web-ifc/node/web-ifc-api-node.js');
    const api = new W.IfcAPI();
    api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
    await api.Init();
    const text = exportIFC(doc, regen, {}), into = newProject(who);
    await importIFC(new TextEncoder().encode(text), into, { api, W });
    const read = counts(into), differ = ['door', 'window', 'floor', 'column', 'footing', 'stair', ...RUN_CATS, ...COMP_CATS].filter((c) => (read[c] || 0) !== (all[c] || 0));
    ok(!differ.length, `exported as IFC (${(text.length / 1e6).toFixed(1)} MB) and read back, it has as many of each class${differ.length ? `, but for ${differ.map((c) => `${c} (${read[c] || 0}, not ${all[c]})`).join(', ')}` : ''}`);
  }
}

const [only] = process.argv.slice(2);
if (only !== 'hospital') await check('the clinic', buildClinic, { least: 2500, most: 4500, draws: 0.45, rooms: 50, plans: 8 });
if (only !== 'clinic') await check('the hospital', buildHospital, { least: 15000, most: 20000, draws: 1.8, rooms: 300, plans: 20 });
process.exit(fails ? 1 : 0);
