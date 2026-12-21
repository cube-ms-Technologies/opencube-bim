// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The process tools/fuzz.mjs runs the cases of one kind of file in: it makes the good files the cases
// are made from (seeds), out of the app itself, then makes each case (tools/fuzz-mutate.mjs), writes it
// to `current.<ext>` in the folder it is given (so that a case that never ends, or takes the process
// down, is still there to keep) and reads it as the app would. It says how each case ended:
//   opened     the reader took it, and what the app does next with what it made worked
//   refused    the reader said why it is not a file it can read
//   finding    a stack that ran out, a value thrown that is not an Error, or (with strict) a TypeError
//              or ReferenceError: a reader that did not check what it read; or a file that opened and
//              then could not be drawn, worked out or saved
// Time and memory are the parent's to watch. It is started with the overlay (tools/overlay.mjs) loaded.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { caseRng, mutateProject, mutateZip, mutateIfc, mutateDxf } from './fuzz-mutate.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const load = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
await load('tests/harness.mjs');
const { Doc, projectProblem } = await load('src/model/doc.js');
Doc.strict = false; // (as the app runs: the tests' harness freezes records to catch changes made in place)
const { app } = await load('src/ctx.js');
app.ui = { toast() {}, closeMenus() {}, setTool() {} };
console.warn = () => {}; // (a reader's warnings about a damaged file are what it should say, not what this reports)
const { buildSampleProject } = await load('plugins/sample-project/sample.js');
const { newProject } = await load('src/model/template.js');
const { Regen } = await load('src/geometry/regen.js');
const { buildPlan, sectionGeometry } = await load('src/views/display.js');
const { buildSection } = await load('plugins/views-sections/sectionView.js');
const { buildProject, OpenStopped } = await load('src/io/openProject.js');
const { zip, readProject, ZIP_JSON } = await load('src/io/projectFile.js');
const { unpack } = await load('src/io/save.js');
const { exportIFC } = await load('plugins/io-ifc-export/ifc.js');
const { importIFC, releaseWebIFC } = await load('plugins/io-ifc-import/ifcImport.js');
const { parseDXF } = await load('src/io/dxf.js');
const { shapeFromDXF } = await load('plugins/profiles/profiles.js');
const { ensureMassing } = await load('plugins/massing-modelling/catalog.js');
const IP = await load('plugins/families-runtime/inplace.js');

const identity = { clientId: 'fuzz01', user: 'Fuzz' };
const STRICT = process.argv.includes('--strict');

// ------------------------------------------------------------------ the good files
// The sample project, with what it has none of: a mass, a curved wall with a door (an IFC trimmed curve
// once exported), a custom object sketched as an extrusion with a hole and as a revolve (an object
// definition), a terrain and a curtain wall. Those are kept in the small file too (`keep`).
function baseDoc() {
  const doc = buildSampleProject(identity);
  const [L1, L2] = doc.levels();
  const keep = [];
  doc.run('Seed', () => {
    ensureMassing(doc);
    doc.addEl({ cat: 'mass', levelId: L1.id, name: 'Block', gen: { type: 'box', c: [80000, 0], L: 30000, W: 15000 }, stack: [{ fn: 'office', n: 4, h: 3600 }] });
    const arc = doc.addEl({ cat: 'wall', typeId: 'wt-brick230', a: [40000, 0], b: [46000, 0], bulge: 1, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
    keep.push(arc.id, doc.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: arc.id, t: 4712, sill: 0, mark: 'F1' }).id);
    const custom = IP.createInPlace(doc, { category: 'generic', name: 'Plinth', levelId: L1.id });
    const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
    IP.addForm(doc, custom.id, { kind: 'extrusion', name: 'Block', loops: [sq(85000, 0, 1000), sq(85250, 250, 500)], from: '0', to: '400', mat: 'm-concrete' });
    IP.addForm(doc, custom.id, { kind: 'revolve', name: 'Knob', loops: [sq(85100, 2000, 200)], axis: [[85000, 2000], [85000, 3000]], a0: 0, a1: 360, mat: 'm-concrete' });
    keep.push(custom.id);
    const pts = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) pts.push([100000 + i * 5000, j * 5000, ((i * 7 + j * 3) % 5) * 400]);
    keep.push(doc.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: L1.id, points: pts }).id);
    keep.push(doc.addEl({ cat: 'wall', typeId: 'wt-cw', a: [40000, 10000], b: [46000, 10000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id);
  });
  return { doc, keep };
}
// one or two elements of each class, and those `keep` names, with what they stand on (hosts, storeys), for
// a file that reads quickly
function smallDoc(doc, always) {
  const keep = new Set(always), per = new Map();
  for (const e of doc.c.elements.values()) {
    const n = per.get(e.cat) || 0;
    if (e.cat === 'level' || e.cat === 'grid' || n < 2) { keep.add(e.id); per.set(e.cat, n + 1); }
  }
  for (const id of [...keep]) for (let h = doc.el(id)?.hostId; h && !keep.has(h); h = doc.el(h)?.hostId) keep.add(h);
  const small = new Doc(doc.toJSON(), identity);
  small.run('Small', () => { for (const id of [...small.c.elements.keys()]) if (!keep.has(id)) small.delEl(id); });
  return small;
}
const regenAll = (doc) => { const regen = new Regen(doc); for (const id of doc.c.elements.keys()) regen.get(id); return regen; };

const DXF = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '2',
  '0', 'LAYER', '2', 'walls', '70', '0', '62', '7', '0', 'LAYER', '2', 'hidden', '70', '1', '62', '-3', '0', 'ENDTAB', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'BLOCKS',
  '0', 'BLOCK', '8', '0', '2', 'B1', '70', '0', '10', '0', '20', '0', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '100', '21', '0', '0', 'ENDBLK',
  '0', 'BLOCK', '8', '0', '2', 'B2', '70', '0', '10', '0', '20', '0', '0', 'INSERT', '8', '0', '2', 'B1', '10', '50', '20', '50', '41', '2', '42', '2', '50', '45',
  '0', 'CIRCLE', '8', '0', '10', '0', '20', '0', '40', '25', '0', 'ENDBLK', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', 'walls', '10', '0', '20', '0', '11', '1000', '21', '0',
  '0', 'LWPOLYLINE', '8', 'walls', '90', '4', '70', '1', '10', '0', '20', '500', '42', '0.5', '10', '2000', '20', '500', '10', '2000', '20', '1500', '10', '0', '20', '1500',
  '0', 'POLYLINE', '8', 'walls', '66', '1', '70', '1', '0', 'VERTEX', '8', 'walls', '10', '3000', '20', '0', '0', 'VERTEX', '8', 'walls', '10', '4000', '20', '0', '42', '1',
  '0', 'VERTEX', '8', 'walls', '10', '4000', '20', '1000', '0', 'SEQEND', '8', 'walls',
  '0', 'ARC', '8', '0', '10', '3000', '20', '0', '40', '400', '50', '0', '51', '90',
  '0', 'CIRCLE', '8', 'hidden', '10', '1000', '20', '0', '40', '100',
  '0', 'ELLIPSE', '8', '0', '10', '5000', '20', '0', '11', '100', '21', '0', '40', '0.5', '41', '0', '42', String(2 * Math.PI),
  '0', 'SPLINE', '8', '0', '70', '0', '71', '3', '72', '8', '73', '4', '40', '0', '40', '0', '40', '0', '40', '0', '40', '1', '40', '1', '40', '1', '40', '1',
  '10', '0', '20', '0', '10', '100', '20', '200', '10', '300', '20', '200', '10', '400', '20', '0',
  '0', 'TEXT', '8', '0', '10', '100', '20', '100', '40', '250', '1', 'NORTH', '50', '30',
  '0', 'MTEXT', '8', '0', '10', '5000', '20', '300', '40', '100', '1', 'Two\\Plines',
  '0', 'INSERT', '8', '0', '2', 'B2', '10', '6000', '20', '0', '41', '1', '42', '1', '50', '0', '70', '2', '71', '2', '44', '500', '45', '500',
  '0', 'INSERT', '8', 'tag', '2', 'B1', '66', '1', '10', '3000', '20', '3000', '50', '0',
  '0', 'ATTRIB', '8', 'attrib', '10', '3000', '20', '3200', '40', '100', '1', 'D1', '2', 'TAG', '50', '30', '0', 'SEQEND', '8', 'tag',
  '0', 'ENDSEC', '0', 'EOF', ''].join('\n');

// The IFC file again with each trimmed circle trimmed by its angles (the parameter, in radians) as well as by
// its points, and the angles the trims to go by: the exporter writes points, and other programs write either.
function parameterTrims(ifc) {
  const line = new Map(ifc.split('\n').map((l) => /^(#\d+)=(.*);$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
  const xy = (ref) => (/\(\(([^)]*)\)\)/.exec(line.get(ref) || '')?.[1] || '').split(',').map(Number);
  const real = (x) => { const s = String(Math.abs(x) < 1e-12 ? 0 : x).toUpperCase(); return s.includes('.') ? s : s.replace(/^(-?\d+)/, '$1.'); };
  return ifc.replace(/IFCTRIMMEDCURVE\((#\d+),\((#\d+)\),\((#\d+)\),(\.[TF]\.),\.CARTESIAN\.\)/g, (all, c, p1, p2, sense) => {
    const circle = /^IFCCIRCLE\((#\d+),[^)]+\)$/.exec(line.get(c) || '');
    const place = circle && /^IFCAXIS2PLACEMENT2D\((#\d+),(\$|#\d+)\)$/.exec(line.get(circle[1]) || '');
    if (!place) return all;
    const o = xy(place[1]), d = place[2] === '$' ? [1, 0] : xy(place[2]);
    const angle = (ref) => { const q = xy(ref), a = Math.atan2(q[1] - o[1], q[0] - o[0]) - Math.atan2(d[1], d[0]); return a < 0 ? a + 2 * Math.PI : a; };
    return `IFCTRIMMEDCURVE(${c},(${p1},IFCPARAMETERVALUE(${real(angle(p1))})),(${p2},IFCPARAMETERVALUE(${real(angle(p2))})),${sense},.PARAMETER.)`;
  });
}

// ------------------------------------------------------------------ what the app does with what it read
// each storey's plans and each section drawn, each element's geometry worked out, and the project saved and
// read back as a project
function afterOpen(doc, regen = regenAll(doc)) {
  for (const id of doc.c.elements.keys()) regen.get(id);
  for (const v of doc.c.views.values()) {
    if (v.kind === 'plan') buildPlan(doc, regen, v);
    else if (v.kind === 'section') { const geo = sectionGeometry(doc, regen, v); if (geo) buildSection(doc, regen, v, geo); }
  }
  const saved = JSON.parse(JSON.stringify(doc.toJSON()));
  const problem = projectProblem(saved);
  if (problem) throw new Error(`what it saves is not a project: ${problem}`);
  new Doc(saved, identity);
}
const opened = async (json) => {
  const { doc, regen } = await buildProject({ read: async () => json, identity, geometry: true });
  return { doc, regen };
};

const TARGETS = {
  project: {
    ext: 'json',
    seeds: (base, small) => [JSON.stringify(small.toJSON()), JSON.stringify(base.toJSON())],
    mutate: mutateProject,
    async run(text) {
      let json;
      try { json = JSON.parse(text); } catch { return { outcome: 'refused', note: 'not JSON' }; }
      const { doc, regen } = await opened(json);
      return { after: () => afterOpen(doc, regen) };
    },
  },
  zip: {
    ext: 'zip',
    async seeds(_base, small, ifc) {
      const bytes = async (b) => new Uint8Array(await b.arrayBuffer());
      const json = new Blob([JSON.stringify(small.toJSON())]);
      return [
        await bytes(await zip([{ name: ZIP_JSON, blob: json }])),
        await bytes(await zip([{ name: ZIP_JSON, blob: json }, { name: 'geometry.bin', blob: new Blob([new Float64Array(64)]) }], { compress: false })),
        await bytes(await zip([{ name: 'model.ifc', blob: new Blob([ifc]) }, { name: 'notes/readme.txt', blob: new Blob(['x'.repeat(2000)]) }])),
      ];
    },
    mutate: mutateZip,
    async run(bytes) {
      const picked = await unpack(new File([bytes], 'model.ifczip'), ['.ifc', '.json']);
      if (picked) await picked.arrayBuffer();
      let json;
      try { json = await readProject(new Blob([bytes])); } catch (e) { return { outcome: 'refused', note: e.message, picked: !!picked }; }
      const { doc, regen } = await opened(json);
      return { after: () => afterOpen(doc, regen) };
    },
  },
  ifc: {
    ext: 'ifc',
    seeds: (_base, _small, ifc) => [ifc, parameterTrims(ifc)],
    mutate: mutateIfc,
    async run(text) {
      const doc = newProject(identity, { name: 'In', levels: [] });
      // (web-ifc's memory given back after each file, as the app does after each import: one file's is not the next one's)
      try { await importIFC(new TextEncoder().encode(text), doc); } finally { releaseWebIFC(); }
      return { after: () => afterOpen(doc) };
    },
  },
  dxf: {
    ext: 'dxf',
    seeds: () => [DXF],
    mutate: mutateDxf,
    async run(text) {
      const parsed = parseDXF(text);
      shapeFromDXF(text);
      const doc = newProject(identity, { name: 'Linked' });
      doc.run('Link DXF', () => { doc.addEl({ cat: 'cadLink', name: 'f.dxf', levelId: doc.levels()[0].id, entities: parsed.entities, offset: [0, 0], scale: 1, rot: 0, color: '#7d8a99' }); });
      return { after: () => afterOpen(doc) };
    },
  },
};

// ------------------------------------------------------------------ how a case ended
const firstLines = (e) => String(e?.stack || e).split('\n').slice(0, 4).join('\n');
function ended(e, stage) {
  if (stage === 'after') return { finding: 'opened, then failed', message: firstLines(e) };
  if (e instanceof OpenStopped) return { outcome: 'refused', note: e.message };
  if (!(e instanceof Error)) return { finding: 'threw a value that is not an Error', message: String(e) };
  if (e instanceof RangeError && /call stack/i.test(e.message)) return { finding: 'ran out of stack', message: firstLines(e) };
  if (STRICT && (e instanceof TypeError || e instanceof ReferenceError)) return { finding: 'did not check what it read', message: firstLines(e) };
  return { outcome: 'refused', note: e.message };
}
async function runCase(target, input) {
  const T = TARGETS[target];
  let res;
  try { res = await T.run(input); } catch (e) { return ended(e, 'run'); }
  if (res.outcome) return res;
  try { res.after(); } catch (e) { return ended(e, 'after'); }
  return { outcome: 'opened' };
}

// ------------------------------------------------------------------ the run
const send = (m) => new Promise((resolve) => process.send(m, resolve));
// The good files are the same at each run, so that a case is made again from its number: a document's
// ids come from the time and random bytes, and the ZIP and IFC writers write the time, so while they are
// made the clock stands at one time and the random bytes are a count.
const FIXED = Date.UTC(2026, 0, 1);
async function sameEachRun(fn) {
  const RealDate = Date, rand = crypto.getRandomValues;
  class FixedDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(FIXED); }
    static now() { return FIXED; }
  }
  let k = 0;
  globalThis.Date = FixedDate;
  crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = (k++ * 37) & 255; return a; };
  try { return await fn(); } finally { globalThis.Date = RealDate; crypto.getRandomValues = rand; }
}
let seedsMade = null;
async function seedsOf(target) {
  return sameEachRun(async () => {
    if (!seedsMade) {
      const { doc: base, keep } = baseDoc(), small = smallDoc(base, keep);
      seedsMade = { base, small, ifc: exportIFC(small, regenAll(small)) };
    }
    return TARGETS[target].seeds(seedsMade.base, seedsMade.small, seedsMade.ifc);
  });
}
const caseInput = (target, seeds, seed, i) => { const r = caseRng(seed, i); return TARGETS[target].mutate(seeds[r.int(seeds.length)], r); };
const readInput = (target, file) => {
  const bytes = file.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(file)) : fs.readFileSync(file);
  return TARGETS[target].ext === 'zip' ? new Uint8Array(bytes) : bytes.toString('utf8');
};

process.on('message', async (job) => {
  if (job.replay) {
    await send({ ready: true });
    for (const [i, { target, file }] of job.replay.entries()) {
      await send({ start: i });
      const t0 = Date.now();
      const res = await runCase(target, readInput(target, file));
      await send({ end: i, ms: Date.now() - t0, ...res });
    }
  } else {
    const { target, seed, from, to, dir } = job;
    const seeds = await seedsOf(target);
    await send({ ready: true, seeds: seeds.length });
    if (job.seedsTo) { seeds.forEach((x, k) => { fs.writeFileSync(path.join(job.seedsTo, `${target}-seed-file${k}.${TARGETS[target].ext}`), x); }); await send({ written: true }); }
    else if (job.write != null) { fs.writeFileSync(job.write, caseInput(target, seeds, seed, from)); await send({ written: true }); }
    else {
      const current = path.join(dir, `current.${TARGETS[target].ext}`);
      for (let i = from; i < to; i++) {
        let input;
        try { input = caseInput(target, seeds, seed, i); } catch (e) {
          // (a change that cannot be made, such as one nested past what JSON.stringify can write: not the app's)
          await send({ end: i, ms: 0, outcome: 'skipped', note: String(e?.message || e) });
          continue;
        }
        fs.writeFileSync(current, input);
        await send({ start: i });
        const t0 = Date.now();
        const res = await runCase(target, input);
        if (res.finding) fs.copyFileSync(current, path.join(dir, `found-${i}.${TARGETS[target].ext}`));
        await send({ end: i, ms: Date.now() - t0, ...res });
      }
    }
  }
  await send({ done: true });
  process.exit(0);
});
await send({ loaded: true });
