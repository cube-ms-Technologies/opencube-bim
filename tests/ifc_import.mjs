// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC import: round trips through exportIFC and imports of external IFC files.
// Run:  node tests/ifc_import.mjs        (set IFC_VALIDATE=0 to skip the ifcopenshell checks)
import { ROOT } from './harness.mjs';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { newProject } = await import('../src/model/template.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { Regen } = await import('../src/geometry/regen.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const { importIFC } = await import('../plugins/io-ifc-import/ifcImport.js');
const { partsFor } = await import('../src/geometry/solids.js');
const G = await import('../src/core/geom.js');

const require = createRequire(import.meta.url);
const W = require('../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();
const IFC = { api, W };

// IFC_PYTHON: full path to a Python with ifcopenshell 0.9. OPENCUBE_SAMPLES: a folder of IFC files from other
// programs, with sample_two_storey_office.ifc in it and the MEP files in its mep folder.
const PY = (await import('./support.mjs')).ifcPython() || '';
const SAMPLES = process.env.OPENCUBE_SAMPLES || '';
const EXTERNAL = SAMPLES ? [
  `${SAMPLES}/sample_two_storey_office.ifc`,
  `${SAMPLES}/mep/office_hvac_ARCH.ifc`,
] : [];
if (!SAMPLES) console.log('SKIP the IFC files from other programs (OPENCUBE_SAMPLES not set)');
const OUT = new URL('tests/out/', ROOT);
mkdirSync(OUT, { recursive: true });

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 1) => Math.abs(a - b) <= t;
const who = { clientId: 'imp001', user: 'Import Test' };
const CATS = ['level', 'grid', 'wall', 'door', 'window', 'opening', 'floor', 'roof', 'column', 'beam', 'footing', 'room', 'stair', 'generic'];
const countCats = (doc) => Object.fromEntries(CATS.map((c) => [c, doc.byCat(c).length]));
const fmt = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ');

async function importInto(bytes, name, opts = {}) {
  const doc = newProject(who, { name, levels: [] });
  const t0 = performance.now();
  const res = await importIFC(bytes, doc, { ...IFC, ...opts });
  return { doc, res, ms: performance.now() - t0 };
}

function regenAll(doc) {
  const regen = new Regen(doc);
  const bad = [...doc.elements()].filter((e) => !['level', 'grid', 'room'].includes(e.cat) && !regen.get(e.id));
  return { regen, bad };
}

function validate(file) {
  if (!PY || !existsSync(PY)) return console.log(`  (validation skipped for ${file})`);
  const r = spawnSync(PY, ['-I', fileURLToPath(new URL('tests/validate_ifc.py', ROOT)), file], { encoding: 'utf8', timeout: 300000 });
  const lines = `${r.stdout}`.split(/\r?\n/).filter((l) => /^(Validation|Products|Geometry|GlobalIds|RESULT)/.test(l));
  for (const l of lines) console.log(`  ${l}`);
  ok(r.status === 0, `ifcopenshell validates ${file.split(/[\\/]/).pop()}`);
}

function reexport(doc, regen, name) {
  const file = fileURLToPath(new URL(name, OUT));
  writeFileSync(file, exportIFC(doc, regen, {}));
  validate(file);
}

// ---------------------------------------------------------------- 1. round trip of the sample project
{
  const src = buildSampleProject(who);
  const srcRegen = new Regen(src);
  const bytes = new TextEncoder().encode(exportIFC(src, srcRegen, {}));
  const { doc, res, ms } = await importInto(bytes, 'Sample round trip');
  console.log(`sample: ${res.schema}, ${Math.round(ms)} ms, created ${fmt(res.created)}`);
  if (res.warnings.length) console.log(`  warnings: ${res.warnings.join(' | ')}`);
  const a = countCats(src), b = countCats(doc);
  for (const c of ['level', 'grid', 'wall', 'door', 'window', 'opening', 'floor', 'roof', 'column', 'beam', 'footing', 'room', 'stair']) {
    ok(a[c] === b[c], `round trip ${c}: ${a[c]} -> ${b[c]}`);
  }
  console.log(`  generic after import: ${b.generic} (source had ${a.generic}; railings, ceilings, furniture... come back as generic)`);
  const { regen, bad } = regenAll(doc);
  ok(!bad.length, `every imported element regenerates (${bad.map((e) => `${e.cat}:${e.id}`).join(', ') || 'all ok'})`);
  // Geometry checks: walls keep their location lines, base and height; hosted inserts keep their positions.
  let wallsOk = 0, insertsOk = 0, nW = 0, nI = 0;
  const miss = [];
  for (const e of src.elements()) {
    if (e.cat !== 'wall' && e.cat !== 'door' && e.cat !== 'window') continue;
    const sg = srcRegen.get(e.id);
    if (e.cat === 'wall') {
      nW++;
      const m = doc.byCat('wall').find((x) => G2(x.a, e.a) < 2 && G2(x.b, e.b) < 2 && near(regen.get(x.id).z0, sg.z0, 2));
      const good = m && m.loc === (e.loc || 'center') && doc.type(m.typeId)?.name === src.type(e.typeId)?.name && near(regen.get(m.id).z1, sg.z1, 2);
      if (good) wallsOk++; else miss.push(`${e.id} ${e.loc} ${src.type(e.typeId)?.name} -> ${m ? `${m.loc} ${doc.type(m.typeId)?.name} z1 ${regen.get(m.id).z1}/${sg.z1}` : 'missing'}`);
    } else {
      nI++;
      const m = doc.byCat(e.cat).find((x) => G2(regen.get(x.id)?.c || [1e9, 0], sg.c) < 2 && near(regen.get(x.id).z0, sg.z0, 2) && doc.type(x.typeId)?.name === src.type(e.typeId)?.name);
      if (m) insertsOk++; else miss.push(`${e.cat} ${e.id} missing`);
    }
  }
  if (miss.length) console.log(`  mismatches: ${miss.join(' | ')}`);
  ok(wallsOk === nW, `walls keep location line, loc and type name (${wallsOk}/${nW})`);
  ok(insertsOk === nI, `doors/windows land where they were (${insertsOk}/${nI})`);
  // Slabs and roofs keep outline and height; generic meshes land where the source was (web-ifc axis/unit mapping).
  for (const cat of ['floor', 'roof']) {
    for (const e of src.byCat(cat)) {
      const sg = srcRegen.get(e.id);
      const m = doc.byCat(cat).find((x) => near(G.polyArea(x.boundary), G.polyArea(e.boundary), 1e3) && near(regen.get(x.id).z1 ?? 0, sg.z1 ?? 0, 2));
      ok(!!m, `${cat} ${e.id}: outline area and top kept`);
    }
  }
  const bbox = (pos) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], pos[i + k]); b[k + 3] = Math.max(b[k + 3], pos[i + k]); } return b; };
  let gOk = 0, gN = 0;
  for (const e of src.byCat('furniture')) { // stairs split into flights and landings on export
    const sb = bbox(partsFor(e, srcRegen.get(e.id), 'medium').flatMap((p) => p.pos));
    if (!Number.isFinite(sb[0])) continue;
    gN++;
    // imported meshes are positions relative to place.t (their lowest corner)
    if (doc.byCat('generic').some((x) => bbox(x.mesh.pos).every((v, i) => near(v + (x.place?.t?.[i % 3] || 0), sb[i], 2)))) gOk++;
  }
  ok(gN > 0 && gOk === gN, `generic meshes keep their world position and size (${gOk}/${gN})`);
  const gens = doc.byCat('generic');
  ok(gens.length > 0 && gens.every((x) => Array.isArray(x.mesh.pos) && x.place.t.every((v) => v === Math.round(v))), 'imported meshes are lists of numbers placed at a whole-millimetre origin (their lowest corner)');
  const reuse = [...doc.c.types.values()].filter((t) => src.type(t.id)).length;
  console.log(`  catalog types reused: ${reuse}, new types: ${Object.entries(res.created).filter(([k]) => k.startsWith('type:')).reduce((s, [, v]) => s + v, 0)}`);
  reexport(doc, regen, 'reimport_sample.ifc');
  // Importing the same file into the project it came from matches the existing levels.
  const before = src.levels().length;
  const r2 = await importIFC(bytes, src, { ...IFC });
  ok(src.levels().length === before && !r2.created.level, `import into the source project reuses its ${before} levels`);
}

function G2(p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1]); }

// ---------------------------------------------------------------- 2. curved and profiled walls
{
  const src = newProject(who, { name: 'Curves' });
  const [L1, L2] = src.levels();
  const ids = {};
  const Wl = (a, b, extra = {}) => src.addEl({ cat: 'wall', typeId: 'wt-brick230', a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', ...extra }).id;
  src.run('curves', () => {
    ids.arc = Wl([0, 0], [6000, 0], { bulge: 1 });
    ids.arc2 = Wl([0, 6000], [6000, 6000], { bulge: -0.4, loc: 'finExt' });
    ids.d = src.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: ids.arc, t: 4712, sill: 0, mark: '1' }).id;
    ids.wn = src.addEl({ cat: 'window', typeId: 'wn-cs1200', hostId: ids.arc, t: 7500, sill: 900 }).id;
    ids.gable = Wl([-6000, 6000], [-1000, 9000], { profile: { L: Math.hypot(5000, 3000), outer: [[0, 0], [5831, 0], [5831, 3000], [2915, 5000], [0, 3000]], holes: [[[2400, 3200], [3400, 3200], [3400, 3900], [2400, 3900]]] } });
  });
  const srcRegen = new Regen(src);
  const bytes = new TextEncoder().encode(exportIFC(src, srcRegen, {}));
  const { doc, res } = await importInto(bytes, 'Curves round trip');
  console.log(`curves: created ${fmt(res.created)}`);
  const walls = doc.byCat('wall');
  const arc = walls.find((w) => near(w.a[0], 0, 1) && near(w.a[1], 0, 1) && near(w.b[0], 6000, 1));
  ok(!!arc && near(arc.bulge || 0, 1, 1e-3), `half-circle wall comes back curved (bulge ${arc?.bulge})`);
  const arc2 = walls.find((w) => w.bulge && w.bulge < 0);
  const s2 = src.el(ids.arc2);
  ok(!!arc2 && near(arc2.bulge, -0.4, 1e-3) && arc2.loc === 'finExt' && near(G2(arc2.a, s2.a), 0, 1), `reverse arc with finish-exterior location line (bulge ${arc2?.bulge}, loc ${arc2?.loc})`);
  const gable = walls.find((w) => w.profile);
  ok(!!gable && gable.profile.holes.length === 1 && near(Math.max(...gable.profile.outer.map((p) => p[1])), 5000, 2), `gable wall keeps its profile and hole (${gable ? `${gable.profile.outer.length} pts, top ${Math.max(...gable.profile.outer.map((p) => p[1]))}` : 'none'})`);
  const { regen, bad } = regenAll(doc);
  ok(!bad.length, 'curved import regenerates');
  const d = doc.byCat('door')[0], wn = doc.byCat('window')[0];
  const sd = srcRegen.get(ids.d), sw = srcRegen.get(ids.wn);
  ok(!!d && near(d.t, 4712, 3) && G2(regen.get(d.id).c, sd.c) < 3, `door on the curved wall: t ${d && round(d.t)} (was 4712)`);
  ok(!!wn && near(wn.t, 7500, 3) && near(wn.sill, 900, 1) && G2(regen.get(wn.id).c, sw.c) < 3, `window on the curved wall: t ${wn && round(wn.t)}, sill ${wn?.sill}`);
  reexport(doc, regen, 'reimport_curves.ifc');
}

function round(v) { return Math.round(v * 10) / 10; }

// ---------------------------------------------------------------- 3. what makes a type
// A project with types of its own, exported and imported into a new project: each comes back as itself.
{
  const src = newProject(who, { name: 'Types' });
  const [L1, L2] = src.levels();
  const FUNCTIONS = ['Exterior', 'Interior', 'Retaining', 'Foundation', 'Soffit', 'Core-shaft'];
  const layer = (fn, mat, thk, core = false) => ({ fn, mat, thk, core });
  const box = (x) => [[x, 0], [x + 5000, 0], [x + 5000, 4000], [x, 4000]];
  src.run('Types', () => {
    src.add('types', { id: 'rt-warm', cat: 'roof', family: 'Roof', name: 'Warm Roof', layers: [layer('membrane', 'm-membrane', 6), layer('thermal', 'm-insulation', 100), layer('structure', 'm-concrete', 150, true)] });
    // as thick, with as many layers, but named and made otherwise
    src.add('types', { id: 'rt-cold', cat: 'roof', family: 'Roof', name: 'Cold Roof', layers: [layer('finish1', 'm-roofing', 6), layer('thermal', 'm-insulation', 100), layer('structure', 'm-concrete', 150, true)] });
    src.addEl({ cat: 'roof', typeId: 'rt-warm', levelId: L2.id, baseOffset: 0, boundary: box(0), holes: [] });
    src.addEl({ cat: 'roof', typeId: 'rt-cold', levelId: L2.id, baseOffset: 0, boundary: box(8000), holes: [] });
    // a wall type of each function the app offers (each its own build-up, which no type of a new project has)
    FUNCTIONS.forEach((fn, i) => {
      src.add('types', { id: `wt-fn${i}`, cat: 'wall', family: 'Wall', name: `${fn} Test Wall`, function: fn, layers: [layer('structure', 'm-concrete', 210 + 10 * i, true)] });
      src.addEl({ cat: 'wall', typeId: `wt-fn${i}`, a: [0, -3000 * (i + 1)], b: [5000, -3000 * (i + 1)], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
    });
    // a material whose name says nothing of what it is
    src.add('materials', { id: 'm-q7', name: 'Finish Q7', color: '#3a7d44', cut: 'diag', cls: 'Plaster', transparency: 0.25 });
    src.add('types', { id: 'wt-q7', cat: 'wall', family: 'Wall', name: 'Q7 Wall', function: 'Interior', layers: [layer('finish1', 'm-q7', 15), layer('structure', 'm-concrete', 205, true)] });
    src.addEl({ cat: 'wall', typeId: 'wt-q7', a: [0, -30000], b: [5000, -30000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
    // types made the same, named otherwise: a wall's, a slab's and a roof's twin
    src.add('types', { id: 'wt-a', cat: 'wall', family: 'Wall', name: 'Party Wall A', function: 'Interior', layers: [layer('structure', 'm-brick', 240, true)] });
    src.add('types', { id: 'wt-b', cat: 'wall', family: 'Wall', name: 'Party Wall B', function: 'Interior', layers: [layer('structure', 'm-brick', 240, true)] });
    src.add('types', { id: 'ft-a', cat: 'floor', family: 'Slab', name: 'Deck A', layers: [layer('finish1', 'm-tile', 12), layer('structure', 'm-concrete', 175, true)] });
    src.add('types', { id: 'ft-b', cat: 'floor', family: 'Slab', name: 'Deck B', layers: [layer('finish1', 'm-tile', 12), layer('structure', 'm-concrete', 175, true)] });
    src.add('types', { ...src.type('rt-warm'), id: 'rt-twin', name: 'Warm Roof Twin' });
    ['wt-a', 'wt-b'].forEach((typeId, i) => { src.addEl({ cat: 'wall', typeId, a: [10000, -3000 * (i + 1)], b: [15000, -3000 * (i + 1)], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }); });
    ['ft-a', 'ft-b'].forEach((typeId, i) => { src.addEl({ cat: 'floor', typeId, levelId: L1.id, offset: 0, boundary: box(30000 + 8000 * i), holes: [] }); });
    src.addEl({ cat: 'roof', typeId: 'rt-twin', levelId: L2.id, baseOffset: 0, boundary: box(16000), holes: [] });
    // a wall type with no function (Properties shows it as Exterior), with a door in a wall of it
    src.add('types', { id: 'wt-plain', cat: 'wall', family: 'Wall', name: 'Plain Wall', layers: [layer('structure', 'm-cmu', 190, true)] });
    const plain = src.addEl({ cat: 'wall', typeId: 'wt-plain', a: [20000, -3000], b: [26000, -3000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
    src.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: plain.id, t: 3000, sill: 0 });
    // a wall type whose core is not its first structure layer, and one whose core is two layers (walls of them drawn on
    // the core's centre and its interior face), and a slab type whose core is two layers
    src.add('types', { id: 'wt-cavity', cat: 'wall', family: 'Wall', name: 'Cavity Wall', function: 'Exterior', layers: [layer('structure', 'm-brick', 100), layer('thermal', 'm-insulation', 50), layer('structure', 'm-concrete', 200, true)] });
    src.addEl({ cat: 'wall', typeId: 'wt-cavity', a: [20000, -9000], b: [26000, -9000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'coreCenter' });
    src.add('types', { id: 'wt-twin', cat: 'wall', family: 'Wall', name: 'Twin Leaf Wall', function: 'Interior', layers: [layer('finish1', 'm-gypsum', 15), layer('structure', 'm-concrete', 100, true), layer('structure', 'm-brick', 100, true), layer('finish2', 'm-gypsum', 15)] });
    src.addEl({ cat: 'wall', typeId: 'wt-twin', a: [20000, -12000], b: [26000, -12000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'coreInt' });
    src.add('types', { id: 'ft-two-core', cat: 'floor', family: 'Slab', name: 'Two Core Deck', layers: [layer('finish1', 'm-tile', 12), layer('structure', 'm-concrete', 100, true), layer('structure', 'm-concrete', 80, true)] });
    src.addEl({ cat: 'floor', typeId: 'ft-two-core', levelId: L1.id, offset: 0, boundary: box(50000), holes: [] });
    // a stair of a type of its own (oak treads with a nosing on steel stringers), of two runs turning on a landing
    src.add('types', { id: 'st-oak', cat: 'stair', family: 'Stringer Stair', name: 'Oak on Steel - 170 riser', maxRiser: 170, tread: 270, width: 1000, waist: 0, landingThk: 120, mat: 'm-steel', treadMat: 'm-wood', nosing: 25 });
    src.addEl({ cat: 'stair', typeId: 'st-oak', baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, width: 1000, runs: [{ a: [40000, 0], b: [40000, 2700] }, { a: [41000, 3700], b: [44000, 3700] }] });
  });
  const bytes = new TextEncoder().encode(exportIFC(src, new Regen(src), {}));
  const { doc, res } = await importInto(bytes, 'Types round trip');
  console.log(`types: created ${fmt(res.created)}`);
  const build = (t) => (t?.layers || []).map((l) => `${l.fn} ${l.mat} ${l.thk}${l.core ? ' core' : ''}`).join(', ');
  const typeBack = (cat, name) => doc.type(doc.byCat(cat).find((e) => doc.type(e.typeId)?.name === name)?.typeId);
  const warm = typeBack('roof', 'Warm Roof');
  ok(!!warm && build(warm) === build(src.type('rt-warm')), `a roof type's layers come back as they were: function, material, thickness and core (${build(warm) || 'no such type'})`);
  const cold = typeBack('roof', 'Cold Roof');
  ok(!!cold && cold !== warm && build(cold) === build(src.type('rt-cold')), `two roof types as thick, named and made otherwise, come back as two, each as it was (${doc.byCat('roof').map((e) => doc.type(e.typeId)?.name).join(', ')})`);
  const fns = FUNCTIONS.map((fn) => typeBack('wall', `${fn} Test Wall`)?.function);
  ok(fns.join() === FUNCTIONS.join(), `a wall type of each function comes back with it (${fns.join(', ')})`);
  const twins = [['wall', 'Party Wall A', 'Party Wall B'], ['floor', 'Deck A', 'Deck B'], ['roof', 'Warm Roof', 'Warm Roof Twin']].map(([cat, a, b]) => [typeBack(cat, a), typeBack(cat, b)]);
  ok(twins.every(([a, b]) => a && b && a !== b && build(a) === build(b)), `types made the same but named otherwise come back as themselves, a wall's, a slab's and a roof's (${twins.map(([a, b]) => `${a?.name} / ${b?.name}`).join('; ')})`);
  // (a project that has a slab type of one of those names, made otherwise, keeps it, and the file's comes in beside it as "Deck A (2)", taken again by a second import)
  const other = newProject(who, { name: 'Other', levels: [] });
  other.run('Deck A', () => other.add('types', { id: 'ft-other', cat: 'floor', family: 'Slab', name: 'Deck A', layers: [layer('structure', 'm-concrete', 187, true)] }));
  const made = (r) => Object.entries(r.created).filter(([k]) => k.startsWith('type:')).reduce((n, [, v]) => n + v, 0);
  const first = await importIFC(bytes, other, { ...IFC }), again = await importIFC(bytes, doc, { ...IFC }), twice = await importIFC(bytes, other, { ...IFC });
  ok(other.type('ft-other').layers.length === 1 && other.typesOf('floor').some((t) => t.name === 'Deck A (2)') && made(first) === made(res) && !made(again) && !made(twice),
    `imported again, the file makes no new types; beside a type of the same name made otherwise, it makes "Deck A (2)" once (${made(first)}, then ${made(again)} and ${made(twice)} new types)`);
  // (a project that has a wall type and a slab type of the file's names and layers, but cores of their own, keeps them: the file's come in beside them)
  const cored = newProject(who, { name: 'Cored', levels: [] });
  cored.run('Types', () => {
    cored.add('types', { id: 'wt-own', cat: 'wall', family: 'Wall', name: 'Cavity Wall', function: 'Exterior', layers: [layer('structure', 'm-brick', 100, true), layer('thermal', 'm-insulation', 50), layer('structure', 'm-concrete', 200)] });
    cored.add('types', { id: 'ft-own', cat: 'floor', family: 'Slab', name: 'Two Core Deck', layers: [layer('finish1', 'm-tile', 12), layer('structure', 'm-concrete', 100, true), layer('structure', 'm-concrete', 80)] });
  });
  await importIFC(bytes, cored, { ...IFC });
  const typeIn = (d, cat, name) => d.type(d.byCat(cat).find((e) => d.type(e.typeId)?.name.startsWith(name))?.typeId);
  const [ownWall, ownDeck] = [typeIn(cored, 'wall', 'Cavity Wall'), typeIn(cored, 'floor', 'Two Core Deck')];
  ok(!!ownWall && ownWall.id !== 'wt-own' && build(ownWall) === build(src.type('wt-cavity')) && !!ownDeck && ownDeck.id !== 'ft-own' && build(ownDeck) === build(src.type('ft-two-core')),
    `beside types of the same names and layers but cores of their own, the file's wall and slab types come in as themselves, with their cores (${ownWall?.name}: ${build(ownWall)}; ${ownDeck?.name}: ${build(ownDeck)})`);
  const lines = new TextDecoder().decode(bytes).split('\n');
  const isExternal = (set) => { const refs = lines.find((l) => l.includes(`,'${set}',$,(`))?.match(/\(((?:#\d+,?)+)\)\);$/)?.[1].split(',') || []; return lines.find((l) => refs.some((r) => l.startsWith(`${r}=`)) && l.includes("'IsExternal'"))?.match(/IFCBOOLEAN\(\.(\w)\.\)/)?.[1]; };
  const plainBack = typeBack('wall', 'Plain Wall');
  ok(plainBack?.function === 'Exterior' && isExternal('Pset_DoorCommon') === 'T', `a wall type with no function goes to IFC as Exterior, as Properties shows it, and its door as external (back as ${plainBack?.function}; the door IsExternal ${isExternal('Pset_DoorCommon')})`);
  const [cavity, twin, deck] = [['wall', 'Cavity Wall'], ['wall', 'Twin Leaf Wall'], ['floor', 'Two Core Deck']].map(([cat, name]) => typeBack(cat, name));
  const locOf = (t) => doc.byCat('wall').find((e) => e.typeId === t?.id)?.loc;
  ok(!!cavity && build(cavity) === build(src.type('wt-cavity')) && locOf(cavity) === 'coreCenter' && !!twin && build(twin) === build(src.type('wt-twin')) && locOf(twin) === 'coreInt' && !!deck && build(deck) === build(src.type('ft-two-core')),
    `a type's core comes back as it was: a wall type's that is not its first structure layer and one's of two layers, their walls still on the core's centre and interior face, and a slab type's of two layers (${[cavity, twin, deck].map((t) => build(t) || 'no such type').join('; ')}; ${locOf(cavity)}, ${locOf(twin)})`);
  const stairs = [src, doc].map((d) => { const e = d.byCat('stair')[0]; const g = e && new Regen(d).get(e.id); return { e, g, t: e && d.type(e.typeId) }; });
  const [sa, sb] = stairs;
  const KEYS = ['family', 'name', 'maxRiser', 'tread', 'width', 'waist', 'landingThk', 'mat', 'treadMat', 'nosing'];
  const runsOf = (g) => g.runs.map((r) => `${r.n}: ${r.a.map(Math.round)} > ${r.b.map(Math.round)}`).join(' | ');
  ok(!!sb.g && KEYS.every((k) => sb.t[k] === sa.t[k]) && doc.level(sb.e.baseLevel)?.name === 'Storey 1' && doc.level(sb.e.topLevel)?.name === 'Storey 2' && sb.e.width === 1000
    && runsOf(sb.g) === runsOf(sa.g) && Math.abs(sb.g.R - sa.g.R) < 0.01 && sb.g.landings.length === 1 && !doc.byCat('generic').length,
  `a stair comes back as a stair of its type, its runs, storeys and landing as they were, nothing of it as imported geometry (${sb.g ? `${sb.t.name}: ${runsOf(sb.g)}` : `no stair; ${doc.byCat('generic').length} imported objects`})`);
  const q7 = [...doc.c.materials.values()].find((m) => m.name === 'Finish Q7');
  ok(!!q7 && q7.color === '#3a7d44' && q7.transparency === 0.25 && q7.cls === 'Plaster', `a material whose name says nothing keeps its colour, transparency and class (${q7 ? `${q7.color}, ${q7.transparency || 0}, ${q7.cls}` : 'not there'})`);
}
// A wall's Pset_WallCommon on its IFC type (its HasPropertySets), not on the wall, as other programs write it:
// the file of a wall of an exterior, load-bearing type, edited so (and without the app's own set of the wall)
{
  const src = newProject(who, { name: 'Type sets' });
  const [L1, L2] = src.levels();
  src.run('Wall', () => {
    src.add('types', { id: 'wt-shear', cat: 'wall', family: 'Wall', name: 'Shear Wall', function: 'Exterior', structural: true, layers: [{ fn: 'structure', mat: 'm-concrete', thk: 260, core: true }] });
    src.addEl({ cat: 'wall', typeId: 'wt-shear', a: [0, 0], b: [6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
  });
  let text = exportIFC(src, new Regen(src), {});
  const setRef = (name) => text.match(new RegExp(`^(#\\d+)=IFCPROPERTYSET\\('[^']*',#\\d+,'${name}'`, 'm'))?.[1];
  const common = setRef('Pset_WallCommon'), own = setRef('openCUBE_Wall');
  text = text.split('\n').filter((l) => !(/=IFCRELDEFINESBYPROPERTIES\(/.test(l) && (l.endsWith(`,${common});`) || l.endsWith(`,${own});`)))).join('\n')
    .replace(/^(#\d+=IFCWALLTYPE\('[^']*',#\d+,'Shear Wall',\$,\$,)\$/m, `$1(${common})`);
  const { doc } = await importInto(new TextEncoder().encode(text), 'Type sets');
  const t = doc.type(doc.byCat('wall')[0]?.typeId);
  ok(!!common && text.includes(`'Shear Wall',$,$,(${common})`) && t?.function === 'Exterior' && t.structural === true && doc.byCat('wall')[0].structural === true,
    `a type's own property sets are read: Pset_WallCommon on the wall's IFC type makes it exterior and load-bearing (${t ? `${t.function}, ${t.structural ? 'load-bearing' : 'not load-bearing'}` : 'no wall'})`);
}
// A stair whose runs end in a run of one riser (what is left for the last run drawn), and one whose middle run
// is of one riser: a flight of one riser climbs no tread, and comes back as the flight it was, turned as it was
{
  const src = newProject(who, { name: 'One riser' });
  const [L1] = src.levels();
  const st = src.defaultType('stair').id;
  src.run('Stairs', () => {
    // 3000 high: 18 risers, 17 of them in the first run
    src.addEl({ cat: 'stair', typeId: st, baseLevel: L1.id, baseOffset: 0, topLevel: null, topOffset: 0, height: 3000, runs: [{ a: [0, 0], b: [0, 4000] }, { a: [1500, 5000], b: [1500, 4000] }] });
    src.addEl({ cat: 'stair', typeId: st, baseLevel: L1.id, baseOffset: 0, topLevel: null, topOffset: 0, height: 3000, runs: [{ a: [10000, 0], b: [10000, 2000] }, { a: [10000, 3500], b: [10100, 3500] }, { a: [11500, 4500], b: [11500, 2500] }] });
    // and one of three runs of several risers each (7, 7 and 4)
    src.addEl({ cat: 'stair', typeId: st, baseLevel: L1.id, baseOffset: 0, topLevel: null, topOffset: 0, height: 3000, runs: [{ a: [20000, 0], b: [20000, 1500] }, { a: [21500, 2500], b: [23000, 2500] }, { a: [24000, 1000], b: [24000, 0] }] });
  });
  const text = exportIFC(src, new Regen(src), {});
  const { doc } = await importInto(new TextEncoder().encode(text), 'One riser');
  const runsOf = (d) => { const regen = new Regen(d); return d.byCat('stair').map((e) => regen.get(e.id).runs.map((r) => `${r.n}: ${r.a.map(Math.round)} > ${r.b.map(Math.round)} ${r.d.map((v) => Math.round(v * 1000) / 1000)}`).join(' | ')); };
  const [a, b] = [runsOf(src), runsOf(doc)];
  ok(b.length === 3 && a.join() === b.join() && !doc.byCat('generic').length,
    `a stair with a run of one riser comes back as a stair, its runs as they were, nothing of it as imported geometry (${b.length ? b.join(' / ') : `no stair; ${doc.byCat('generic').length} imported objects`})`);
  // the same file with each flight's walking line run on one tread further, over the whole flight to the landing,
  // as another program may write it: each run still has the risers of its flight
  const ent = new Map(text.split('\n').map((l) => l.match(/^(#\d+)=(.*);$/)).filter(Boolean).map((m) => [m[1], m[2]]));
  const xyz = (ref) => ent.get(ref).match(/\(\((.*)\)\)/)[1].split(',').map(Number);
  const tread = new Regen(src).get(src.byCat('stair')[0].id).tread;
  let next = Math.max(...[...ent.keys()].map((k) => +k.slice(1))) + 1, longer = 0;
  const added = [];
  const onward = text.replace(/^(#\d+=IFCSHAPEREPRESENTATION\(#\d+,'Axis','Curve3D',\()(#\d+)(\)\);)$/gm, (_line, head, poly, tail) => {
    const [p, q] = ent.get(poly).match(/#\d+/g).map(xyz);
    const k = tread / Math.hypot(q[0] - p[0], q[1] - p[1]), end = q.map((v, i) => v + (v - p[i]) * k);
    const [pt, pl] = [`#${next++}`, `#${next++}`];
    added.push(`${pt}=IFCCARTESIANPOINT((${end.join(',')}));`, `${pl}=IFCPOLYLINE((${ent.get(poly).match(/#\d+/)[0]},${pt}));`);
    longer++;
    return `${head}${pl}${tail}`;
  }).replace(/^ENDSEC;\nEND-ISO/m, `${added.join('\n')}\nENDSEC;\nEND-ISO`);
  const { doc: on } = await importInto(new TextEncoder().encode(onward), 'Lines to the landing');
  const c = runsOf(on);
  ok(longer === 8 && c.length === 3 && a.join() === c.join(),
    `with walking lines that run on to the landing (${longer} of them), each run has the risers of its flight (${c.join(' / ')})`);
}

// ---------------------------------------------------------------- 4. a file made to stop the import
// A grid line on a circle trimmed at an angle of -1e300: the arc's sweep is brought into one turn, where
// adding turns to it one at a time never got there. Read in a process of its own, stopped if it does not finish.
{
  const file = fileURLToPath(new URL('arc_trim.ifc', OUT));
  writeFileSync(file, `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');
FILE_NAME('arc_trim.ifc','2026-01-01T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'P',$,$,$,$,(#10),#5);
#2=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#5=IFCUNITASSIGNMENT((#2));
#6=IFCCARTESIANPOINT((0.,0.,0.));
#7=IFCAXIS2PLACEMENT3D(#6,$,$);
#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#7,$);
#20=IFCLOCALPLACEMENT($,#7);
#21=IFCSITE('1YvctVUKr0kugbFTf53O9L',$,'S',$,$,#20,$,$,.ELEMENT.,$,$,$,$,$);
#22=IFCRELAGGREGATES('2YvctVUKr0kugbFTf53O9L',$,$,$,#1,(#21));
#30=IFCCARTESIANPOINT((0.,0.));
#31=IFCAXIS2PLACEMENT2D(#30,$);
#32=IFCCIRCLE(#31,1000.);
#33=IFCTRIMMEDCURVE(#32,(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE(-1.E300)),.T.,.PARAMETER.);
#34=IFCGRIDAXIS('A',#33,.T.);
#40=IFCGRID('3YvctVUKr0kugbFTf53O9L',$,'G',$,$,#20,$,(#34),(),$,$);
#41=IFCRELCONTAINEDINSPATIALSTRUCTURE('4YvctVUKr0kugbFTf53O9L',$,$,$,(#40),#21);
ENDSEC;
END-ISO-10303-21;
`);
  const url = (p) => JSON.stringify(new URL(p, ROOT).href);
  const script = `await import(${url('tests/harness.mjs')});
const { newProject } = await import(${url('src/model/template.js')});
const { importIFC } = await import(${url('plugins/io-ifc-import/ifcImport.js')});
const { readFileSync } = await import('node:fs');
const doc = newProject({ clientId: 'arc001', user: 'Arc' }, { name: 'Arc', levels: [] });
const res = await importIFC(new Uint8Array(readFileSync(${JSON.stringify(file)})), doc);
console.log(JSON.stringify({ grids: doc.byCat('grid').length, created: res.created }));`;
  const t0 = performance.now();
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 30000 });
  const out = `${r.stdout}`.trim().split('\n').pop();
  ok(r.status === 0 && /"grids":1/.test(out), `a circle trimmed at -1e300 is read in ${Math.round(performance.now() - t0)} ms, its grid line and all (${r.error ? 'stopped: it did not finish in half a minute' : out || r.stderr.trim().split('\n').pop()})`);
}

// ---------------------------------------------------------------- 4b. shapes that list items many times
// An item a shape lists more than once at the same place is built once; a file whose shapes list more items,
// or make more triangles, than can be built is refused with the element named, and the project is left as it was.
{
  const { LIMITS, countTriangles } = await import('../plugins/io-ifc-import/ifcShapes.js');
  const { items: MOST_ITEMS, triangles: MOST_TRIANGLES, modelTriangles: MOST_MODEL_TRIANGLES } = LIMITS;
  const { buildPlan, sectionGeometry } = await import('../src/views/display.js');
  const { buildSection } = await import('../plugins/views-sections/sectionView.js');
  const { gunzipSync } = await import('node:zlib');
  // the file the fuzzer made (seed 20261217, case 891): the terrain's one shape lists its surface 20,002 times
  const crafted = gunzipSync(readFileSync(new URL('tests/fixtures/fuzz/ifc/shape-lists-one-item-20000-times.ifc.gz', ROOT)));
  const t0 = performance.now();
  const { doc, res, ms } = await importInto(new Uint8Array(crafted), 'Repeated item');
  const regen = new Regen(doc);
  for (const id of doc.c.elements.keys()) regen.get(id);
  for (const v of doc.c.views.values()) {
    if (v.kind === 'plan') buildPlan(doc, regen, v);
    else if (v.kind === 'section') { const geo = sectionGeometry(doc, regen, v); if (geo) buildSection(doc, regen, v, geo); }
  }
  const saved = JSON.stringify(doc.toJSON());
  const all = performance.now() - t0;
  const terrain = doc.byCat('generic').find((e) => e.name === 'Terrain');
  const tris = terrain ? terrain.mesh.pos.length / 9 : 0;
  ok(terrain && tris < 1000 && res.warnings.some((w) => /'Terrain'.*same item more than once.*20,002 items.*built once/.test(w)),
    `a terrain whose shape lists one surface 20,002 times is built once (${tris} triangles), and the import says so (${res.warnings.find((w) => /Terrain/.test(w)) || 'no warning'})`);
  ok(all < 5000, `that file is imported in ${Math.round(ms)} ms, and imported, drawn in every plan and section and saved in ${Math.round(all)} ms (${(saved.length / 1024).toFixed(0)} KB saved; it took over 30 s when each listing was built)`);

  // a footing whose body lists its one extrusion twice is still read as a footing
  const src = buildSampleProject(who);
  const text = exportIFC(src, new Regen(src), {});
  const footing = text.match(/^#\d+=IFCFOOTING\('[^']*',#\d+,'[^']*',\$,'[^']*',#\d+,(#\d+),/m);
  const body = footing && text.match(new RegExp(`^${footing[1]}=IFCPRODUCTDEFINITIONSHAPE\\(\\$,\\$,\\((#\\d+)\\)\\);$`, 'm'));
  const twice = body && text.replace(new RegExp(`^(${body[1]}=IFCSHAPEREPRESENTATION\\([^(]*\\()(#\\d+)\\)\\);$`, 'm'), '$1$2,$2));');
  const { doc: once, res: onceRes } = await importInto(new TextEncoder().encode(twice || text), 'Footing listed twice');
  ok(twice && twice !== text && once.byCat('footing').length === src.byCat('footing').length && onceRes.warnings.some((w) => /IfcFooting.*same item more than once/.test(w)),
    `a footing whose body lists its extrusion twice comes in as a footing (${once.byCat('footing').length} of ${src.byCat('footing').length} footings)`);

  // a shape listing one item more than MOST_ITEMS times, and one placing a shape of 300 items 400 times, are refused
  const refusedWith = async (bytes, name) => {
    const into = newProject(who, { name, levels: [] });
    const before = JSON.stringify(into.toJSON());
    let message = '';
    try { await importIFC(bytes, into, IFC); } catch (e) { message = e.message; }
    return { message, same: JSON.stringify(into.toJSON()) === before };
  };
  const rep = body?.[1];
  const item = rep && text.match(new RegExp(`^${rep}=IFCSHAPEREPRESENTATION\\([^(]*\\((#\\d+)\\)\\);$`, 'm'))[1];
  const many = rep && text.replace(new RegExp(`^(${rep}=IFCSHAPEREPRESENTATION\\([^(]*\\()#\\d+\\)\\);$`, 'm'), `$1${Array(MOST_ITEMS + 1).fill(item).join(',')}));`);
  const a = await refusedWith(new TextEncoder().encode(many), 'Many items');
  ok(/IfcFooting '.*' \(#\d+\).*more than 100,000 items/.test(a.message) && a.same,
    `a footing whose shape lists its extrusion ${MOST_ITEMS + 1} times is refused, the footing and the limit named, and the project is as it was (${a.message || 'not refused'})`);
  // and the same when the file is opened (an IFC project file is read before the project it holds is opened)
  const { readProjectFile } = await import('../plugins/io-ifc-import/ifcImport.js');
  let openRefused = '';
  try { await readProjectFile(new TextEncoder().encode(many), IFC); } catch (e) { openRefused = e.message; }
  ok(/IfcFooting '.*' \(#\d+\).*more than 100,000 items/.test(openRefused), `and opening that file is refused before any project is opened (${openRefused || 'not refused'})`);
  const next = Math.max(...[...text.matchAll(/^#(\d+)=/gm)].map((m) => +m[1])) + 1;
  const [pt, ax, op, inner, map, mapped] = [0, 1, 2, 3, 4, 5].map((k) => `#${next + k}`);
  const mappedText = rep && text.replace(new RegExp(`^(${rep}=IFCSHAPEREPRESENTATION\\([^(]*\\()#\\d+\\)\\);$`, 'm'), `$1${Array(400).fill(mapped).join(',')}));`)
    .replace(/^ENDSEC;\nEND-ISO/m, [`${pt}=IFCCARTESIANPOINT((0.,0.,0.));`, `${ax}=IFCAXIS2PLACEMENT3D(${pt},$,$);`,
      `${op}=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,${pt},$,$);`, `${inner}=IFCSHAPEREPRESENTATION(${text.match(/IFCSHAPEREPRESENTATION\((#\d+),'Body'/)[1]},'Body','SweptSolid',(${Array(300).fill(item).join(',')}));`,
      `${map}=IFCREPRESENTATIONMAP(${ax},${inner});`, `${mapped}=IFCMAPPEDITEM(${map},${op});`, 'ENDSEC;\nEND-ISO'].join('\n'));
  const b = await refusedWith(new TextEncoder().encode(mappedText), 'Mapped items');
  ok(/IfcFooting '.*' \(#\d+\).*more than 100,000 items/.test(b.message) && b.same,
    `a footing whose shape places a shape of 300 items 400 times is refused the same way (${b.message || 'not refused'})`);

  // mapped items followed however deep web-ifc follows them: six levels of shapes, each placing the next 7 times,
  // place the footing's extrusion 7^6 = 117,649 times
  const deep = [];
  let below = item, id = next + 6;
  for (let level = 0; level < 6; level++) {
    const [shape, rmap, mi] = [`#${id++}`, `#${id++}`, `#${id++}`];
    deep.push(`${shape}=IFCSHAPEREPRESENTATION(${text.match(/IFCSHAPEREPRESENTATION\((#\d+),'Body'/)[1]},'Body','MappedRepresentation',(${Array(7).fill(below).join(',')}));`,
      `${rmap}=IFCREPRESENTATIONMAP(${ax},${shape});`, `${mi}=IFCMAPPEDITEM(${rmap},${op});`);
    below = mi;
  }
  const deepText = rep && text.replace(new RegExp(`^(${rep}=IFCSHAPEREPRESENTATION\\([^(]*\\()#\\d+\\)\\);$`, 'm'), `$1${below}));`)
    .replace(/^ENDSEC;\nEND-ISO/m, [`${pt}=IFCCARTESIANPOINT((0.,0.,0.));`, `${ax}=IFCAXIS2PLACEMENT3D(${pt},$,$);`, `${op}=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,${pt},$,$);`, ...deep, 'ENDSEC;\nEND-ISO'].join('\n'));
  const t1 = performance.now();
  const d = await refusedWith(new TextEncoder().encode(deepText), 'Deep mapped items');
  ok(/IfcFooting '.*' \(#\d+\).*more than 100,000 items/.test(d.message) && d.same,
    `a footing whose shape places its extrusion 117,649 times through six levels of mapped shapes is refused in ${Math.round(performance.now() - t1)} ms (${d.message || 'not refused'})`);

  // the limits reached with small files (lowered for it): the sample's elements, and every import path leaves the project as it was
  const sampleBytes = new TextEncoder().encode(text);
  const lowered = async (limits, name) => { const was = { ...LIMITS }; Object.assign(LIMITS, limits); try { return await refusedWith(sampleBytes, name); } finally { Object.assign(LIMITS, was); } };
  const tri = await lowered({ triangles: 20 }, 'Few triangles');
  ok(/the geometry of Ifc\w+ '.*' \(#\d+\) has more than 20 triangles, the most an element may have/.test(tri.message) && tri.same,
    `with an element allowed 20 triangles, the sample is refused when its geometry is built, the element named, and the project is as it was (${tri.message || 'not refused'})`);
  const fileTri = await lowered({ modelTriangles: 200 }, 'Few triangles in all');
  ok(/with Ifc\w+ '.*' \(#\d+\), the file's geometry has more than 200 triangles/.test(fileTri.message) && fileTri.same,
    `with a file allowed 200 triangles, the same (${fileTri.message || 'not refused'})`);
  const fileItems = await lowered({ modelItems: 50 }, 'Few items in all');
  ok(/with Ifc\w+ '.*' \(#\d+\), the file's shapes list more than 50 items/.test(fileItems.message) && fileItems.same,
    `with a file allowed 50 items, the same (${fileItems.message || 'not refused'})`);
  const fine = await lowered({}, 'Limits as they are');
  ok(!fine.message, `with the limits as they are, the sample imports (${fine.message || 'imported'})`);

  // what a file may ask for grows with its size: one of 9 KB whose seventy proxies share 65,536 boxes nested sixteen
  // deep (40 s in a browser) is refused as it is read, and the largest files may have what any file may
  const { budgets } = await import('../plugins/io-ifc-import/ifcShapes.js');
  const fixture = (name) => new Uint8Array(gunzipSync(readFileSync(new URL(`tests/fixtures/fuzz/ifc/${name}.ifc.gz`, ROOT))));
  const t2 = performance.now();
  const nested = await refusedWith(fixture('boxes-65536-nested-in-each-of-70-proxies'), 'Nested boxes');
  const nestedMs = performance.now() - t2;
  ok(/with IfcBuildingElementProxy 'p' \(#\d+\), the file's shapes list more than 100,000 items, the most a file of its size \(9 KB\) may list/.test(nested.message) && nested.same && nestedMs < 5000,
    `a file of 9 KB whose shapes place 4,587,520 boxes is refused in ${Math.round(nestedMs)} ms, its size named (${nested.message || 'not refused'})`);
  const small = budgets(100 * 1024), large = budgets(20.5 * 1024 * 1024);
  ok(small.items === 1000000 && small.triangles === 2000000 && large.items === LIMITS.modelItems && large.triangles === LIMITS.modelTriangles && budgets().items === LIMITS.modelItems,
    `a file of 100 KB may list ${small.items} items and have ${small.triangles} triangles, one of 20.5 MB as many as any file`);
  const denseTri = await lowered({ fewTriangles: 200, trianglesPerKB: 1 }, 'Few triangles a kilobyte');
  ok(/with Ifc\w+ '.*' \(#\d+\), the file's geometry has more than [\d,]+ triangles, the most a file of its size \([\d,]+ KB\) may have/.test(denseTri.message) && denseTri.same,
    `with a file allowed one triangle a kilobyte, the sample is refused, its size named, and the project is as it was (${denseTri.message || 'not refused'})`);

  // one closed shell that 20,000 breps share (24 to 29 s in a browser when each was built) is built once
  const t3 = performance.now();
  const shared = await importInto(fixture('breps-20000-of-one-closed-shell'), 'Shared shell');
  const sharedMs = performance.now() - t3;
  const drum = shared.doc.byCat('generic')[0];
  ok(drum?.mesh.pos.length / 9 === 2516 && shared.res.warnings.some((w) => /same item more than once \(20,000 items, 1 different\); each is built once/.test(w)) && sharedMs < 10000,
    `20,000 breps of one closed shell are built once (${(drum?.mesh.pos.length ?? 0) / 9} triangles), and the import says so, in ${Math.round(sharedMs)} ms`);

  // two breps of one shell are one only where they are styled alike: a style of its own keeps its brep
  const two = (styles) => {
    const L = [];
    const n = (t) => `#${L.push(`#${L.length + 1}=${t};`)}`;
    const p = ['0.,0.,0.', '1.,0.,0.', '0.,1.,0.', '0.,0.,1.'].map((c) => n(`IFCCARTESIANPOINT((${c}))`));
    const ax = n(`IFCAXIS2PLACEMENT3D(${p[0]},$,$)`), ctx = n(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax},$)`);
    const faces = [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]].map((f) => n(`IFCFACE((${n(`IFCFACEOUTERBOUND(${n(`IFCPOLYLOOP((${f.map((i) => p[i]).join(',')}))`)},.T.)`)}))`));
    const shell = n(`IFCCLOSEDSHELL((${faces.join(',')}))`), breps = [n(`IFCFACETEDBREP(${shell})`), n(`IFCFACETEDBREP(${shell})`)];
    const looks = ['1.,0.,0.', '0.,0.,1.'].map((c) => n(`IFCSURFACESTYLE($,.BOTH.,(${n(`IFCSURFACESTYLERENDERING(${n(`IFCCOLOURRGB($,${c})`)},0.,$,$,$,$,$,$,.FLAT.)`)}))`));
    styles.forEach((s, i) => { n(`IFCSTYLEDITEM(${breps[i]},(${looks[s]}),$)`); });
    n(`IFCBUILDINGELEMENTPROXY('0000000000000000000002',$,'Pair',$,$,${n(`IFCLOCALPLACEMENT($,${ax})`)},${n(`IFCPRODUCTDEFINITIONSHAPE($,$,(${n(`IFCSHAPEREPRESENTATION(${ctx},'Body','Brep',(${breps.join(',')}))`)}))`)},$,$)`);
    n(`IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'x',$,$,$,$,(${ctx}),$)`);
    return new TextEncoder().encode(`ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('x','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${L.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`);
  };
  const read = async (styles) => { const r = await importInto(two(styles), 'Two breps'); return { tris: (r.doc.byCat('generic')[0]?.mesh.pos.length ?? 0) / 9, said: r.res.warnings.some((w) => /same item more than once/.test(w)) }; };
  const alike = await read([0, 0]), unlike = await read([0, 1]), plain = await read([]);
  ok(alike.tris === 4 && alike.said && plain.tris === 4 && plain.said && unlike.tris === 8 && !unlike.said,
    `two breps of one shell are built once where both have one style or none, and both where their styles differ (${alike.tris}, ${plain.tris} and ${unlike.tris} triangles)`);

  // an element whose geometry is built twice (by a reader, then as an object) counts once toward the file's triangles
  const fake = () => ({ L: () => ({ type: 0, Name: 'Big' }), cls: () => 'IfcBuildingElementProxy', S: (x) => x ?? '' });
  const throws = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };
  const twiceBuilt = throws(() => { const imp = fake(); for (let k = 0; k < 4; k++) countTriangles(imp, 7, MOST_TRIANGLES); });
  const four = throws(() => { const imp = fake(); for (let k = 0; k < 4; k++) countTriangles(imp, 8 + k, MOST_TRIANGLES); });
  ok(!twiceBuilt && /IfcBuildingElementProxy 'Big' \(#11\).*more than 30,000,000 triangles/.test(four),
    `an element built four times counts once toward the file's ${MOST_MODEL_TRIANGLES} triangles, four elements of ${MOST_TRIANGLES} each do not fit (${four})`);
}

// ---------------------------------------------------------------- 5. external IFC files (read only)
for (const file of EXTERNAL) {
  const name = file.split('/').pop();
  if (!existsSync(file)) { console.log(`SKIP ${name} (not found)`); continue; }
  const bytes = new Uint8Array(readFileSync(file));
  for (const mode of ['native', 'reference']) {
    const { doc, res, ms } = await importInto(bytes, name, { mode });
    const c = countCats(doc);
    const native = Object.entries(c).filter(([k]) => k !== 'generic' && k !== 'level' && k !== 'grid').reduce((s, [, v]) => s + v, 0);
    console.log(`${name} [${mode}]: ${res.schema}, ${(bytes.length / 1024).toFixed(0)} KB, ${Math.round(ms)} ms; native ${native}, generic ${c.generic}; ${fmt(c)}`);
    if (res.warnings.length) console.log(`  ${res.warnings.length} warning(s): ${res.warnings.slice(0, 4).join(' | ')}`);
    const { regen, bad } = regenAll(doc);
    ok(!bad.length, `${name} [${mode}] regenerates (${bad.length} failed)`);
    ok(c.level > 0 && native + c.generic > 0, `${name} [${mode}] produced levels and elements`);
    if (mode === 'native') reexport(doc, regen, `reimport_${name}`);
  }
}

// ---------------------------------------------------------------- 6. a model placed in map coordinates
// A model whose site is at E 500 km, N 5,000 km keeps its own coordinates as it is imported, and every
// element keeps them, grid ends included, when the project is saved and opened again: as the project's
// text and as the IFC project file Save writes.
{
  const { packProject, readProject } = await import('../src/io/projectFile.js');
  const { readProjectFile } = await import('../plugins/io-ifc-import/ifcImport.js');
  const { Doc } = await import('../src/model/doc.js');
  const src = buildSampleProject(who);
  let text = exportIFC(src, new Regen(src), {});
  // the site's placement, made its own (the building's and storeys' share theirs with it), at E 500 km, N 5,000 km
  const sitePlace = /=IFCSITE\('[^']*',#\d+,'[^']*',\$,\$,(#\d+),/.exec(text)?.[1];
  const local = new RegExp(`^${sitePlace}=IFCLOCALPLACEMENT\\([^,]*,(#\\d+)\\);`, 'm').exec(text);
  text = text.replace(local[0], local[0].replace(`,${local[1]})`, ',#999998)'))
    .replace(/\nENDSEC;(?=\s*END-ISO-10303-21;)/, '\n#999998=IFCAXIS2PLACEMENT3D(#999999,$,$);\n#999999=IFCCARTESIANPOINT((500000000.,5000000000.,0.));\nENDSEC;');
  const { doc } = await importInto(new TextEncoder().encode(text), 'Map coordinates');
  const grid = doc.byCat('grid')[0];
  ok(grid && grid.a[0] === 500000000 && grid.a[1] > 4999990000, `a model placed at N 5,000 km is imported there (a grid from ${JSON.stringify(grid?.a)} to ${JSON.stringify(grid?.b)})`);
  const els = [...doc.elements()];
  const moved = (d2) => els.filter((e) => JSON.stringify(d2.el(e.id)) !== JSON.stringify(e));
  const asText = await packProject(doc.toJSON(), { text: true });
  const fromText = new Doc(await readProject(new Blob([asText])), who);
  const m1 = moved(fromText);
  ok(typeof asText === 'string' && !m1.length && JSON.stringify(fromText.el(grid.id).b) === JSON.stringify(grid.b),
    `saved as the project's text and opened again, none of its ${els.length} elements has moved (${m1.length} did${m1.length ? `: a grid ends at ${JSON.stringify(fromText.el(grid.id)?.b)}` : ''})`);
  const asIfc = exportIFC(doc, new Regen(doc), { project: { json: doc.toJSON(), extras: {} }, ports: true });
  const back = await readProjectFile(new TextEncoder().encode(asIfc), IFC);
  const m2 = back ? moved(new Doc(back.json, who)) : els;
  ok(!m2.length, `saved as the IFC project file and opened again, none has moved (${m2.length} did)`);
}

console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
