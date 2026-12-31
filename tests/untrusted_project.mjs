// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A project file is input from anyone: what it holds is text and values, never markup or code.
// node tests/untrusted_project.mjs
//
//   markup     a value from the project that goes into HTML is escaped: a colour in a line sample
//              (Graphic Settings, Line Styles) is a colour or left out, and no colour is written into
//              an SVG attribute unescaped anywhere (the build-up preview of Edit Assembly was one)
//   settings   a settings key such as __proto__ or constructor in an older project is a key like any
//              other: the document's records stay keyed by text, and the views still draw
//   finite     a number no file can keep (1e400 reads as Infinity) is null in a record as a project is
//              opened, as saving would make it; a record without one is kept as it is, and a frozen
//              one is copied, not changed
//   formulas   a formula names parameters and functions, not what an object inherits (constructor,
//              toString, __proto__), and one nested deeper than the stack allows is a formula error
//   numbers    a number of any size is drawn in time and memory that do not grow with it: an arc's
//              angles (a family's symbolic arc, the Object Editor, the plan painter, clipping, an IFC
//              trimmed curve, far past a turn in its own numbers or only in the file's angle unit, or
//              with a point written inside its trims), a stair's height, a terrain point's height, a railing's baluster
//              spacing and length, a cable tray's length, a drafting symbol's width and length and its
//              view's scale, a ceiling grid far from the origin, a plain curtain wall's grid; a mass's
//              floors (and the groups of its floor stack), a facade's grid (far along, of many lines, curved and long), a curved wall
//              attached to a slab or with an outline far past its end, many long walls and beams (their
//              grids, Model Checks), many long room boundaries, and the Stair, Edit Wall Outline and
//              Edit Facade Grid tools on such values; contours of a surface steep over many triangles;
//              and where a few long walls or beams spend a lookup grid's budget, the ordinary ones
//              after them keep cells of their own (each case runs in a worker that is stopped when it
//              runs too long or out of memory)
//   outlines   an outline, a hole or a sketch's loop is worked out at once or refused as the file is read:
//              more than 10,000 points in a ring or 1,000 rings is refused (a project and an object file),
//              one ring repeated is worked out once round, the same hole many times cuts as one, an outline
//              crossing itself thousands of times is not worked out and Model Checks says why, a sketch's
//              loop repeated makes the solid it makes once; an ordinary 10,000-point outline is kept as it was;
//              an outline going round again a little off each time, one bunched with a far corner or spike,
//              holes almost one on another, and revolves, sweeps and extrusions of too many faces or crossings
//              are worked out or refused in under 2 s; a ring with one point that is not one is still a ring
//   facades    a facade's edited profile is held to an outline's limits where it is cut from the wall it is set
//              in, and laid out over its panels by the panels its edges are in; each in under 2 s
//   terrains   a terrain's boundary is laid out with at most 5,000 points, or two for each survey point, however
//              far it is from its survey (2,500 points 10 mm apart in a boundary 300 m or 1 km round); a boundary that crosses itself
//              thousands of times, or goes round thousands of times a little off, is refused with a reason;
//              one that crosses the edges between its survey's points too often, or is given as more than 1,000
//              shapes, their holes counted, is refused; a project with an element of more than 1,000,000 points is refused as
//              it is read; each in under 2 s
//   names      a record's name that is not text is text as a project opens, and a section named so draws;
//              an element's coordinates and lengths are kept however far out, as are other records'
//   groups     groups a file makes each other's members (or a group its own) are walked once each:
//              their members are listed, and a plan with them draws
//   styles     a colour or alignment from the project that goes into CSS is a colour or an alignment
//              (src/core/css.ts): a schedule's Table Style as it is read and as it is made CSS (the
//              schedule view and its print), and the swatches of materials, fills and the Object
//              Editor, which set their style one property at a time
//   escape     the app has one esc() (src/ui/widgets.ts), which escapes ' too; and every ${...} in an
//              HTML template string is wrapped in esc(), or is one that puts no project text there:
//              text written in the code, a number, a true/false, a constant, markup the code makes
//              (icon(), a nested template, itself checked), or one reviewed below (REVIEWED)
//   zip        a project is read from one ZIP made around it, no deeper; entries that overlap make a
//              damaged file; an entry is never unpacked past the size it says it has; only the file
//              asked for is unpacked from a .zip, and not when it says it unpacks to more than 256 MB and
//              200 times its packed size; the lists of geometry.bin are checked before any is made
//   policy     index.html's Content Security Policy names the page's two scripts by their hashes; in
//              the browser (Playwright with Chromium, and Python 3 to serve the page; without them this
//              part says so) a handler written into the page does not run and nothing outside is
//              fetched, while IFC import, PDF reading and drawing, a 3D view and printing break no rule;
//              and an IFC file trimmed far past a turn opens on the page as it does under Node (the IFC
//              trimmed curve brought within a turn is written back as IFC: labelled parameter values);
//              serve.py sends the policy as a header on every file, the workers that read files
//              included, with frame-ancestors 'none', and another page cannot show the app in a frame
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { strip } from '../tools/strip-types.mjs';
import { pageCoverage } from './support.mjs';

const { ROOT, OVERLAY, list, locate } = await import('./harness.mjs');
const root = fileURLToPath(ROOT);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const PAYLOAD = 'x"/></svg><img src=x onerror="globalThis.ran=1">';

// ------------------------------------------------------------------ markup
const { lineSampleHTML } = await import('../src/ui/graphics.js');
const sample = lineSampleHTML({ color: PAYLOAD, pen: 3 });
ok(!sample.includes('<img') && !sample.includes('onerror') && sample.includes('stroke="currentColor"') && (sample.match(/<svg/g) || []).length === 1 && lineSampleHTML({ color: '#c0392b', pen: 3 }).includes('stroke="#c0392b"'),
  'a line sample draws a colour it is given, and leaves out what is not a colour');

const walk = (dir, out = []) => {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (n === 'tests' || n === 'vendor' || n.startsWith('.')) continue;
    if (fs.statSync(p).isDirectory()) walk(p, out); else if (/\.(js|ts)$/.test(n)) out.push(p); // (the app's modules are TypeScript; a plugin of an overlay may be JavaScript)
  }
  return out;
};
const raw = [];
// (every plugin's folder: an overlay's too)
const where = (f) => path.relative(OVERLAY && !path.relative(OVERLAY, f).startsWith('..') && path.relative(root, f).startsWith('..') ? OVERLAY : root, f);
for (const f of [...walk(path.join(root, 'src')), ...list('plugins').flatMap((id) => walk(locate(`plugins/${id}`)))]) {
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (/\b(fill|stroke)="\$\{(?!esc\()/.test(line)) raw.push(`${where(f)}:${i + 1}`);
  });
}
ok(!raw.length, `no colour goes into an SVG attribute without esc() (${raw.join(', ') || 'none'})`);

// ------------------------------------------------------------------ settings
const { Doc } = await import('../src/model/doc.js');
for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
  const doc = new Doc();
  const settings = JSON.parse(`{"id":"settings","units":{"length":"mm"},${JSON.stringify(key)}:{"a":1}}`);
  doc.load({ format: 'opencube-bim', meta: { settings } });
  const keys = [...doc.c.meta.keys()];
  ok(keys.every((k) => typeof k === 'string') && doc.c.meta.has('project.units') && doc.settings.units?.length === 'mm', `a settings key "${key}" in an older project stays a key: the records are keyed by text (${keys.join(', ')})`);
}

// ------------------------------------------------------------------ finite
{
  const text = '{"format":"opencube-bim","version":2,"elements":{'
    + '"w1":{"id":"w1","cat":"wall","a":[0,0],"b":[1e400,0],"height":-1e400,"offsets":{"top":1e999,"base":0},"name":"W1"},'
    + '"w2":{"id":"w2","cat":"wall","a":[0,0],"b":[6000,0],"height":3000}}}';
  const json = JSON.parse(text);
  const w2 = json.elements.w2;
  Object.freeze(json.elements.w1); Object.freeze(json.elements.w1.a);
  let doc = null, threw = null;
  try { doc = new Doc(json); } catch (e) { threw = e; }
  const w1 = doc?.el('w1');
  ok(!threw && w1.b[1] === 0 && w1.b[0] === null && w1.height === null && w1.offsets.top === null && w1.offsets.base === 0 && w1.name === 'W1' && w1.a[0] === 0,
    `a number a file cannot keep (1e400) is null in its record as the project opens, the rest as it was (${threw ? threw.message : JSON.stringify(w1, (_k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))})`);
  ok(doc?.c.elements.get('w2') === w2, 'and a record without one is kept as it is, not copied');
}

// ------------------------------------------------------------------ formulas
const { evaluate, ExprError } = await import('../plugins/families-runtime/expr.js');
const values = { Width: 600 };
const err = (src) => { try { evaluate(src, (n) => values[n], ['Width']); return null; } catch (e) { return e; } };
for (const src of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'Width + valueOf']) {
  const e = err(src);
  ok(e instanceof ExprError && /Unknown parameter/.test(e.message), `"${src}" is an unknown parameter (${e?.message})`);
}
for (const src of ['constructor(1)', 'toString(1)', '__proto__(1)']) {
  const e = err(src);
  ok(e instanceof ExprError && /Unknown function/.test(e.message), `"${src}" is an unknown function (${e?.message})`);
}
ok(evaluate('Width * 2', (n) => values[n], ['Width']) === 1200, 'and a formula of the parameters still gives its value');
for (const src of [`${'('.repeat(20000)}1${')'.repeat(20000)}`, `${'-'.repeat(50000)}1`, Array(100001).fill('1').join('+')]) {
  const e = err(src);
  ok(e instanceof ExprError, `a formula nested too deeply is a formula error, not a crash (${src.length} characters: ${e?.constructor.name} ${e?.message})`);
}

// ------------------------------------------------------------------ numbers
const G = await import('../src/core/geom.js');
// the loop an arc's sweep stands for (arcSpan), on angles it ends for
const loopSweep = (a0, a1) => { while (a1 < a0) a1 += Math.PI * 2; return a1 - a0; };
const angles = [-13, -7, -6.283185307179586, -3.2, -1, 0, 0.5, Math.PI, 6.2, 6.283185307179586, 6.3, 12, 12.566370614359172, 13, 40];
let same = 0;
for (const a0 of angles) for (const a1 of angles) {
  const span = G.arcSpan(a0, a1), want = Math.min(loopSweep(a0, a1), 2 * Math.PI);
  if (span && Math.abs(span[1] - span[0] - want) < 1e-9) same++;
}
ok(same === angles.length ** 2, `an arc's sweep is what adding a turn at a time gave, up to a whole turn (${same} of ${angles.length ** 2})`);
const far = [[1e300, 0], [0, 1e300], [-1e300, 1e300], [5e-324, -5e-324], [-1e17, 3]];
ok(far.every(([a0, a1]) => { const s = G.arcSpan(a0, a1); return s && s[1] - s[0] >= 0 && s[1] - s[0] <= 2 * Math.PI; }), 'and an angle of any size gives a sweep of at most a turn');
ok([[Infinity, 0], [0, -Infinity], [NaN, 1], [1e308, -1e308]].every(([a0, a1]) => G.arcSpan(a0, a1) === null), 'an angle that is not a finite number, or a sweep too large to work out, is no arc (JSON.parse gives 1e400 as Infinity)');

// A case run in a worker of its own with the harness loaded: it fails, rather than holding the test up,
// when it runs past `ms` or past the memory it is given. fn(data, load(path), rootURL) is its source.
// (A worker's heap limit leaves out what typed arrays hold, so the process's memory is watched too: a
// case that makes it grow by more than twice `mb` is stopped.)
const HARNESS = new URL('./harness.mjs', import.meta.url).href;
function bounded(fn, data = null, ms = 20000, mb = 768) {
  const src = `const { parentPort, workerData } = require('node:worker_threads');
const root = ${JSON.stringify(ROOT.href)};
import(${JSON.stringify(HARNESS)}).then(() => (${fn})(workerData, (p) => import(new URL(p, root).href), root))
  .then((value) => parentPort.postMessage({ value }), (e) => parentPort.postMessage({ error: String(e?.stack || e) }));`;
  return new Promise((resolve) => {
    const t0 = Date.now(), rss0 = process.memoryUsage().rss;
    const w = new Worker(src, { eval: true, workerData: data, resourceLimits: { maxOldGenerationSizeMb: mb } });
    let done = false;
    const end = (r) => { if (done) return; done = true; clearTimeout(timer); clearInterval(watch); w.terminate(); resolve(r); };
    const timer = setTimeout(() => end({ error: `still running after ${ms / 1000} s` }), ms);
    const watch = setInterval(() => { if (process.memoryUsage().rss - rss0 > 2 * mb * 2 ** 20) end({ error: `past ${2 * mb} MB more memory` }); }, 25);
    w.once('message', (m) => end({ ...m, s: ((Date.now() - t0) / 1000).toFixed(1) }));
    w.once('error', (e) => end({ error: e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'out of memory' : e.message }));
  });
}
const said = (r) => (r.error ? r.error.split('\n')[0] : `${r.s} s`);
// A crafted project kept in tests/fixtures/fuzz/project, opened as the app opens one, in a worker of its own: its
// elements worked out and its floor plans drawn, timed there { ms, failures: what each element says of itself }
const openedCrafted = (name) => bounded(async (name, load, root) => {
  const { readFileSync } = await import('node:fs');
  const { gunzipSync } = await import('node:zlib');
  const { buildProject } = await load('src/io/openProject.js');
  const { buildPlan } = await load('src/views/display.js');
  const text = gunzipSync(readFileSync(new URL(`tests/fixtures/fuzz/project/${name}.json.gz`, root))).toString('utf8');
  const t0 = Date.now();
  const { doc, regen } = await buildProject({ read: async () => JSON.parse(text), identity: { clientId: 'crf001', user: 'Test' }, geometry: true });
  for (const v of doc.c.views.values()) if (v.kind === 'plan') buildPlan(doc, regen, v);
  const drawn = [...doc.c.elements.values()].filter((e) => e.cat !== 'level' && regen.get(e.id)).length;
  return { ms: Date.now() - t0, failures: [...regen.failures.values()], drawn };
}, name, 60000);

// an IFC file with a curved wall, its trims rewritten as angles of 1e300
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const arcDoc = newProject({ clientId: 'unt001', user: 'Test' }, { name: 'Arc' });
arcDoc.run('Wall', () => arcDoc.addEl({ cat: 'wall', typeId: arcDoc.defaultType('wall').id, a: [0, 0], b: [6000, 0], bulge: 1, baseLevel: arcDoc.levels()[0].id, baseOffset: 0, topLevel: null, height: 3000, topOffset: 0, loc: 'center' }));
const ifcArc = exportIFC(arcDoc, new Regen(arcDoc), {});
const trims = (t1, t2) => ifcArc.replace(/IFCTRIMMEDCURVE\((#\d+),\(#\d+\),\(#\d+\),/, `IFCTRIMMEDCURVE($1,(IFCPARAMETERVALUE(${t1})),(IFCPARAMETERVALUE(${t2})),`).replace('.CARTESIAN.);', '.PARAMETER.);');
ok(trims('1.E300', '0.') !== ifcArc && /IFCPARAMETERVALUE\(1\.E300\)/.test(trims('1.E300', '0.')), 'an IFC file with a trimmed curve of angle 1e300 is made');
// the same file with its angles in a unit of `factor` radians (a trim of 9000 in a unit of 1e300 radians is
// far past a turn too), and with a point written inside the trim list beside an angle of 1e300 (web-ifc's
// typed objects cannot read such a list; its geometry reads the angle all the same)
const angleUnit = (text, factor) => {
  const id = text.match(/#(\d+)=IFCSIUNIT\(\*,\.PLANEANGLEUNIT\./)[1];
  return text.replace(`#${id}=IFCSIUNIT(`, `#90001=IFCDIMENSIONALEXPONENTS(0,0,0,0,0,0,0);\n#90002=IFCMEASUREWITHUNIT(IFCPLANEANGLEMEASURE(${factor}),#${id});\n#90003=IFCCONVERSIONBASEDUNIT(#90001,.PLANEANGLEUNIT.,'DEGREE',#90002);\n#${id}=IFCSIUNIT(`)
    .replace(/IFCUNITASSIGNMENT\(\(([^)]*)\)\)/, (_m, list) => `IFCUNITASSIGNMENT((${list.split(',').map((u) => (u === `#${id}` ? '#90003' : u)).join(',')}))`);
};
const CRAFTED = {
  'an angle unit of 1e300 radians': angleUnit(trims('9000.', '0.'), '1.E300'),
  'an angle unit of 1e400 (Infinity)': angleUnit(trims('9000.', '0.'), '1.E400'),
  'an angle unit of 0': angleUnit(trims('9000.', '0.'), '0.'),
  'a point written before the angle': trims('1.E300', '0.').replace('(IFCPARAMETERVALUE(1.E300))', '(IFCCARTESIANPOINT((0.,0.)),IFCPARAMETERVALUE(1.E300))'),
  'a point written after the angle': trims('1.E300', '0.').replace('(IFCPARAMETERVALUE(1.E300))', '(IFCPARAMETERVALUE(1.E300),IFCCARTESIANPOINT((0.,0.)))'),
};
ok(Object.values(CRAFTED).every((t) => t !== trims('1.E300', '0.') && t !== trims('9000.', '0.') && /IFCTRIMMEDCURVE/.test(t)), `the crafted IFC files are made (${Object.keys(CRAFTED).join('; ')})`);

const [arcs, ifc, stair, terrain] = await Promise.all([
  bounded(async (_, load) => {
    const { arcToPolyline } = await load('plugins/families-runtime/build.js');
    const { drawItem } = await load('plugins/object-editor/objectEditor/panes.js');
    const { paintItem } = await load('src/views/painter.js');
    const { clipItemsToRect } = await load('src/views/itemMath.js');
    const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
    let points = 0;
    for (const [a0, a1] of [[1e300, 0], [0, 1e300], [-1e300, 1e300], [0, 1e12], [1e17, -3]]) {
      const it = { t: 'arc', c: [0, 0], r: 1000, a0, a1, w: 'fine' };
      points += arcToPolyline(it).pts.length;
      drawItem(ctx, it, (p) => p, 1, '#000', 1);
      paintItem(ctx, it, (p) => p, { k: 1 });
      for (const c of clipItemsToRect([it], { minX: -500, minY: -500, maxX: 2000, maxY: 2000 })) points += c.pts?.length || 0;
    }
    return points;
  }),
  bounded(async (files, load, root) => {
    const { createRequire } = await import('node:module');
    const { fileURLToPath } = await import('node:url');
    const W = createRequire(root)('./vendor/web-ifc/node/web-ifc-api-node.js');
    const api = new W.IfcAPI();
    api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', root)), true);
    await api.Init();
    const { newProject } = await load('src/model/template.js');
    const { importIFC } = await load('plugins/io-ifc-import/ifcImport.js');
    const walls = [];
    for (const text of files) {
      const doc = newProject({ clientId: 'unt002', user: 'Test' }, { name: 'In', levels: [] });
      await importIFC(new TextEncoder().encode(text), doc, { api, W });
      walls.push(doc.byCat('wall').map((w) => [...w.a, ...w.b, w.bulge || 0].map((v) => Math.round(v)).join(' ')).join());
    }
    return walls;
  }, [ifcArc, trims('1.E300', '0.'), trims('0.', '1.E300'), trims('-1.E300', '1.E300'), trims(String(1e300 % (Math.PI * 2)), '0.')], 60000),
  bounded(async (_, load) => {
    const { newProject } = await load('src/model/template.js');
    const { Regen } = await load('src/geometry/regen.js');
    const doc = newProject({ clientId: 'unt003', user: 'Test' }, { name: 'Stair' });
    const L = doc.levels()[0];
    let ids;
    doc.run('Stairs', () => { ids = [1e10, JSON.parse('1e400')].map((height) => doc.addEl({ cat: 'stair', typeId: doc.defaultType('stair').id, baseLevel: L.id, baseOffset: 0, topLevel: null, height, width: 1200, runs: [{ a: [0, 0], b: [4000, 0] }] }).id); });
    const regen = new Regen(doc);
    return ids.map((id) => regen.get(id)?.N);
  }),
  bounded(async (_, load) => {
    const { newProject } = await load('src/model/template.js');
    const { Regen } = await load('src/geometry/regen.js');
    const doc = newProject({ clientId: 'unt004', user: 'Test' }, { name: 'Terrain' });
    const pts = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) pts.push([i * 5000, j * 5000, i === 1 && j === 1 ? 1e15 : 0]);
    let id;
    doc.run('Terrain', () => { id = doc.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: doc.levels()[0].id, points: pts }).id; });
    return new Regen(doc).get(id)?.contours?.length;
  }),
]);
ok(!arcs.error && arcs.value < 2000, `an arc from or to an angle of 1e300 is drawn, clipped and made a polyline at once, in a few points (${said(arcs)}; ${arcs.value} points)`);
ok(!ifc.error && ifc.value?.length === 5 && ifc.value.every(Boolean), `an IFC file whose curved wall is trimmed at an angle of 1e300 imports at once, web-ifc's geometry included (${said(ifc)}; walls ${ifc.value?.join(' / ')})`);
ok(!ifc.error && ifc.value[1] === ifc.value[4], 'and the wall is the one trimmed at that angle within a turn');
const crafted = await bounded(async (files, load, root) => {
  const { createRequire } = await import('node:module');
  const { fileURLToPath } = await import('node:url');
  const W = createRequire(root)('./vendor/web-ifc/node/web-ifc-api-node.js');
  const api = new W.IfcAPI();
  api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', root)), true);
  await api.Init();
  const { newProject } = await load('src/model/template.js');
  const { importIFC } = await load('plugins/io-ifc-import/ifcImport.js');
  const out = [];
  for (const text of files) {
    const doc = newProject({ clientId: 'unt017', user: 'Test' }, { name: 'In', levels: [] });
    const t0 = Date.now();
    await importIFC(new TextEncoder().encode(text), doc, { api, W });
    out.push(Date.now() - t0);
  }
  return out;
}, Object.values(CRAFTED), 60000);
ok(!crafted.error && crafted.value.length === Object.keys(CRAFTED).length && crafted.value.every((ms) => ms < 10000),
  `an IFC file whose trims are far past a turn only in its angle unit, or that writes a point inside a trim list, imports at once (${said(crafted)}; ${Object.keys(CRAFTED).map((k, i) => `${k}: ${crafted.value?.[i] ?? '?'} ms`).join(', ')})`);
{
  // the curve rewritten is IFC as the schema has it: each trim a labelled IFCPARAMETERVALUE, the far one
  // within a turn and the other as the file gave it (web-ifc's own objects for such a value are written
  // with no label, and its browser build cannot write one read from a file)
  const W = createRequire(import.meta.url)('../vendor/web-ifc/node/web-ifc-api-node.js');
  const api = new W.IfcAPI();
  api.SetWasmPath(fileURLToPath(new URL('../vendor/web-ifc/node/', import.meta.url)), true);
  await api.Init();
  api.SetLogLevel?.(W.LogLevel?.LOG_LEVEL_OFF ?? 6);
  const { tameTrims } = await import('../plugins/io-ifc-import/trims.js');
  const model = api.OpenModel(new TextEncoder().encode(trims('1.E300', '0.5')));
  const changed = tameTrims(api, W, model);
  const id = api.GetLineIDsWithType(model, W.IFCTRIMMEDCURVE).get(0);
  const read = api.GetLine(model, id);
  const raw = api.GetRawLineData(model, id).arguments;
  api.CloseModel(model);
  const labelled = [raw[1][0], raw[2][0]].every((t) => t?.type === 2 && t.typecode === W.IFCPARAMETERVALUE);
  ok(changed === 1 && labelled && read.Trim1[0]?.name === 'IFCPARAMETERVALUE' && Math.abs(read.Trim1[0].value - 1e300 % (Math.PI * 2)) < 1e-9 && read.Trim2[0]?.name === 'IFCPARAMETERVALUE' && read.Trim2[0].value === 0.5,
    `the trimmed curve is written back as IFC: its trims are IFCPARAMETERVALUE(${read.Trim1[0]?.value}) and IFCPARAMETERVALUE(${read.Trim2[0]?.value}) (${JSON.stringify(raw.slice(1, 3))})`);
}
const { MOST_RISERS } = await import('../plugins/arch-stairs/geom.js');
ok(!stair.error && stair.value?.every((n) => n >= 1 && n <= MOST_RISERS), `a stair 1e10 mm high (or of a height JSON reads as Infinity) has at most ${MOST_RISERS} risers (${said(stair)}; ${stair.value?.join(', ')})`);
const { MOST_LEVELS } = await import('../src/geometry/tin.js');
ok(!terrain.error && terrain.value > 0 && terrain.value <= MOST_LEVELS, `a terrain with a point 1e15 mm high has at most ${MOST_LEVELS} contour levels (${said(terrain)}; ${terrain.value})`);

// contours of a surface steep over many triangles: 30 x 30 points, 0 and 1 km high in turn, every 100 mm
// (10,000 levels, each crossed by every triangle)
const steep = await bounded(async (_, load) => {
  const { contours, MOST_CROSSINGS } = await load('src/geometry/tin.js');
  const pts = [], tris = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push([i * 1000, j * 1000, (i + j) % 2 ? 1e6 : 0]);
  for (let i = 0; i < 29; i++) for (let j = 0; j < 29; j++) { const a = i * 30 + j; tris.push([a, a + 30, a + 31], [a, a + 31, a + 1]); }
  const cs = contours({ pts, tris }, 100);
  return { levels: cs.length, points: cs.reduce((n, c) => n + c.lines.reduce((m, l) => m + l.length, 0), 0), most: MOST_CROSSINGS };
}, null, 10000, 768);
ok(!steep.error && steep.value.levels > 0 && steep.value.points <= 3 * steep.value.most,
  `contours of a surface steep over many triangles are worked out at once, their crossings within MOST_CROSSINGS (${said(steep)}; ${JSON.stringify(steep.value)})`);

// what a plan and the 3D parts make of numbers a file gives elements, types and views
const DRAWN = ['railing spacing', 'railing length', 'tray length', 'insulation width', 'insulation length', 'centre line scale -1', 'centre line scale 1e-9', 'centre line length', 'ceiling grid far out', 'curtain grid across', 'curtain grid up'];
// (one at a time, in less memory: a case that runs away stops at its limit, not the machine's)
const pool = async (items, n, fn) => { const out = []; let next = 0; await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } })); return out; };
const drawn = await pool(DRAWN, 1, (kind) => bounded(async (kind, load) => {
  const { newProject } = await load('src/model/template.js');
  const { Regen } = await load('src/geometry/regen.js');
  const { partsFor } = await load('src/geometry/solids.js');
  const { buildPlan } = await load('src/views/display.js');
  const doc = newProject({ clientId: 'unt012', user: 'Test' }, { name: kind });
  const [A, B] = doc.levels();
  const planOf = (sub) => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === sub && v.levelId === A.id);
  const plan = planOf(kind.startsWith('ceiling') ? 'ceiling' : 'floor');
  if (kind.startsWith('railing')) (await load('plugins/profiles/profiles.js')).ensureProfiles(doc); // (the profile railings)
  let id;
  doc.run('Model', () => {
    const type = (from, o) => doc.add('types', { ...structuredClone(doc.type(from)), id: 'odd', name: 'Odd', ...o }).id;
    const far = kind.endsWith('length') ? 1e12 : 3000;
    if (kind.startsWith('railing')) id = doc.addEl({ cat: 'railing', typeId: type('rl-900-tube', { balSpacing: kind === 'railing spacing' ? 1e-6 : 120 }), levelId: A.id, offset: 0, path: [[0, 0], [far, 0]] }).id;
    if (kind === 'tray length') id = doc.addEl({ cat: 'cableTray', typeId: 'tt-ladder', levelId: A.id, a: [0, 8000], b: [1e12, 8000], offA: 300, offB: 300 }).id;
    if (kind.startsWith('insulation')) id = doc.addEl({ cat: 'symbol', viewId: plan.id, kind: 'insulation', a: [0, 0], b: [far, 0], width: kind === 'insulation width' ? 1e-6 : 100 }).id;
    if (kind.startsWith('centre')) {
      if (kind.includes('scale')) doc.patch('views', plan.id, { scale: kind.endsWith('-1') ? -1 : 1e-9 });
      id = doc.addEl({ cat: 'symbol', viewId: plan.id, kind: 'centre', a: [0, 0], b: [far, 0] }).id;
    }
    if (kind.startsWith('ceiling')) id = doc.addEl({ cat: 'ceiling', typeId: type('ct-grid', { grid: 0.001 }), levelId: A.id, offset: 2700, boundary: [[4e13, 0], [4e13 + 2, 0], [4e13 + 2, 2], [4e13, 2]] }).id;
    if (kind.startsWith('curtain')) {
      const cw = doc.type('wt-cw').curtain;
      // (a facade the facade grid cannot read: the wall falls back to its plain grid)
      id = doc.addEl({ cat: 'wall', typeId: type('wt-cw', { curtain: { ...cw, [kind.endsWith('across') ? 'vSpacing' : 'hSpacing']: 1e-6 } }), a: [0, 0], b: [6000, 0], baseLevel: A.id, baseOffset: 0, topLevel: B.id, topOffset: 0, loc: 'center', facade: { panels: {} } }).id;
    }
  });
  const regen = new Regen(doc);
  const g = regen.get(id);
  const tris = g && doc.el(id).cat !== 'symbol' ? partsFor(doc.el(id), g, 'medium').reduce((n, part) => n + part.pos.length / 9, 0) : 0;
  if (kind.startsWith('railing')) (await load('plugins/arch-railings/geom.js')).railingLayout(g); // (what the IFC export lays out)
  return { items: buildPlan(doc, regen, doc.view(plan.id)).items.filter((it) => it.id === id).length, tris: Math.round(tris) };
}, kind, 10000, 384));
for (const [i, kind] of DRAWN.entries()) {
  const r = drawn[i];
  ok(!r.error && r.value.items > 0, `what a file gives for ${kind} is drawn at once, in a plan${r.value?.tris ? ' and in 3D' : ''} (${said(r)}${r.value ? `; ${r.value.items} items, ${r.value.tris} triangles` : ''})`);
}

// more of them: what each case gives back is a few counts, to show it was drawn
const MORE = ['mass floors', 'mass of many floor groups', 'facade far along', 'facade far along from the end', 'facade of many lines', 'facade curved and long', 'facade curved, its outline far on',
  'plain curtain wall curved and long', 'curved wall attached to a slab', 'curved wall with an outline far on', 'wall grid', 'framing grid', 'model checks', 'room boundaries',
  'stair tool tread', 'wall outline tool', 'facade grid tool'];
const SAID = {
  'mass floors': "a mass's floors", 'mass of many floor groups': 'a mass of 40,000 groups of 1,000 floors', 'facade far along': 'a facade far along its wall', 'facade far along from the end': 'a facade far along its wall, laid out from the end',
  'facade of many lines': 'a facade of many lines', 'facade curved and long': 'a long curved facade', 'facade curved, its outline far on': 'a curved facade whose outline runs far on',
  'plain curtain wall curved and long': 'a long curved plain curtain wall', 'curved wall attached to a slab': 'a long curved wall attached to a slab',
  'curved wall with an outline far on': 'a curved wall whose outline runs far on', 'wall grid': 'many long walls', 'framing grid': 'many long beams',
  'model checks': 'Model Checks of many long walls', 'room boundaries': 'many long room boundaries', 'stair tool tread': "the Stair tool, with a type's tread",
  'wall outline tool': 'Edit Wall Outline on a long curved wall', 'facade grid tool': 'Edit Facade Grid on a long curved facade',
};
const more = await pool(MORE, 1, (kind) => bounded(async (kind, load) => {
  const { newProject } = await load('src/model/template.js');
  const { Regen } = await load('src/geometry/regen.js');
  const { partsFor } = await load('src/geometry/solids.js');
  const { buildPlan } = await load('src/views/display.js');
  const { app } = await load('src/ctx.js');
  const doc = newProject({ clientId: 'unt013', user: 'Test' }, { name: kind });
  const [A, B] = doc.levels();
  const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === A.id);
  const cw = doc.typesOf('wall').find((t) => t.curtain);
  const wall = (o) => doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, 0], b: [6000, 0], baseLevel: A.id, baseOffset: 0, topLevel: B.id, topOffset: 0, loc: 'center', ...o }).id;
  const far = { L: 6000, outer: [[1e20, 0], [1.000000000000005e20, 0], [1.000000000000005e20, 3000], [1e20, 3000]] };
  const lines = (n, step, key) => Array.from({ length: n }, (_, i) => ({ id: `${key}${i}`, at: 1 + i * step }));
  const ids = [];
  doc.run('Model', () => {
    if (kind === 'mass of many floor groups') ids.push(doc.addEl({ cat: 'mass', levelId: A.id, name: 'Block', gen: { type: 'box', c: [0, 0], L: 20000, W: 12000 }, stack: Array.from({ length: 40000 }, () => ({ fn: 'office', n: 1000, h: 3000 })) }).id);
    if (kind === 'mass floors') ids.push(doc.addEl({ cat: 'mass', levelId: A.id, name: 'Block', gen: { type: 'box', c: [0, 0], L: 20000, W: 12000 }, fn: 'office', floors: 1e9 }).id);
    if (kind === 'facade far along') ids.push(wall({ typeId: cw.id, profile: far }));
    if (kind === 'facade far along from the end') ids.push(wall({ typeId: doc.add('types', { ...structuredClone(cw), id: 'odd', name: 'Odd', curtain: { ...cw.curtain, vJust: 'end' } }).id, profile: far }));
    if (kind === 'facade of many lines') ids.push(wall({ typeId: cw.id, b: [60000, 0], topLevel: null, height: 90000, facade: { v: lines(30000, 2, 'v'), h: lines(30000, 3, 'h') } }));
    if (kind === 'facade curved and long') ids.push(wall({ typeId: cw.id, b: [1e12, 0], bulge: 0.3 }));
    if (kind === 'facade curved, its outline far on') ids.push(wall({ typeId: cw.id, bulge: 0.3, profile: { outer: [[0, 0], [1e12, 0], [1e12, 3000], [0, 3000]] } }));
    if (kind === 'plain curtain wall curved and long') ids.push(wall({ typeId: cw.id, b: [1e12, 0], bulge: 0.3, facade: { panels: 1 } }));
    if (kind === 'curved wall attached to a slab') {
      const slab = doc.addEl({ cat: 'floor', typeId: doc.defaultType('floor').id, levelId: B.id, offset: 0, boundary: [[-20000, -20000], [20000, -20000], [20000, 20000], [-20000, 20000]], holes: [] }).id;
      ids.push(wall({ b: [1e12, 0], bulge: 0.3, attachTop: slab }));
    }
    if (kind === 'curved wall with an outline far on') ids.push(wall({ bulge: 0.3, profile: { outer: [[1e12, 0], [1000000001000, 0], [1000000001000, 3000], [1e12, 3000]] } }));
    if (kind === 'wall grid') for (let i = 0; i < 30; i++) ids.push(wall({ a: [0, i * 4000 + 1000], b: [1e9, i * 4000 + 1000] }));
    if (kind === 'framing grid') for (let i = 0; i < 30; i++) ids.push(doc.addEl({ cat: 'beam', typeId: 'bm-230x450', levelId: B.id, a: [0, i * 4000 + 1000], b: [1e9, i * 4000 + 1000], offA: 0, offB: 0 }).id);
    if (kind === 'model checks') for (let i = 0; i < 10; i++) ids.push(wall({ typeId: cw.id, a: [0, i * 300000], b: [62000000, i * 300000] }));
    if (kind === 'room boundaries') {
      for (let i = 0; i < 1000; i++) doc.addEl({ cat: 'roomSep', levelId: A.id, a: [0, i * 1000 + 500], b: [99000000, i * 1000 + 500] });
      ids.push(doc.addEl({ cat: 'room', levelId: A.id, p: [1000, 500] }).id);
    }
    if (kind === 'stair tool tread') doc.patch('types', doc.defaultType('stair').id, { tread: -280 });
    if (kind === 'wall outline tool') ids.push(wall({ b: [2e9, 0], bulge: 1 }));
    if (kind === 'facade grid tool') {
      doc.patch('types', cw.id, { curtain: { ...cw.curtain, hLayout: 'spacing', hSpacing: 1000 } });
      ids.push(wall({ typeId: cw.id, b: [2e9, 0], bulge: 0.2 }));
    }
  });
  const regen = new Regen(doc);
  app.doc = doc; app.regen = regen; app.selection = new Set();
  let tris = 0;
  for (const id of ids) { const g = regen.get(id); if (g) tris += partsFor(doc.el(id), g, 'medium').reduce((n, part) => n + part.pos.length / 9, 0); }
  const items = buildPlan(doc, regen, doc.view(plan.id)).items.length;
  if (kind === 'model checks') return { checks: (await load('src/ui/files.js')).modelChecks(doc, regen).length ?? 0 };
  // the tools, headless: a frame drawn and the pointer moved
  const ctx = new Proxy({ measureText: () => ({ width: 10 }) }, { get: (o, k) => (k in o ? o[k] : () => {}) });
  const ui = { controllers: new Map(), toolType: () => null, setSelection() {}, setPrompt() {}, toast() {}, setTool() {}, refreshOptions() {}, refreshRibbon() {} };
  if (kind === 'stair tool tread') {
    const { StairTool } = await load('plugins/arch-stairs/tool.js');
    const { CanvasView } = await load('src/views/canvasView.js');
    const view = { kind: 'plan', view: { levelId: A.id }, cursor: [3000, 0], k: 1, dpr: 1, xf: (p) => p, schedule() {} };
    app.ui = { ...ui, activeView: view };
    const tool = new StairTool();
    tool.start(); tool.onDown({ p: [0, 0] }); tool.onMove();
    tool.drawOverlay(CanvasView.prototype.overlayGfx.call(view, ctx), view);
    return { items };
  }
  const view3d = { kind: '3d', cam: {}, dpr: 1, project: (q) => [q[0] * 1e-6, q[1] * 1e-6] };
  if (kind === 'wall outline tool') {
    app.ui = ui;
    const tool = new (await load('plugins/arch-walls/profile.js')).ProfileTool(ids[0]);
    tool.start(); tool.draw3d(ctx, view3d); tool.hitEdge(0, 0, tool.map(view3d));
  }
  if (kind === 'facade grid tool') {
    app.ui = ui;
    const tool = new (await load('plugins/arch-curtain-walls/facadeGrid.js')).FacadeGridTool(ids[0]);
    tool.start(); tool.draw3d(ctx, view3d); tool.hitLine(0, 0, tool.map(view3d));
  }
  return { items, tris: Math.round(tris) };
}, kind, 10000, 384));
for (const [i, kind] of MORE.entries()) {
  const r = more[i];
  ok(!r.error, `what a file gives for ${SAID[kind]} is worked out at once (${said(r)}${r.value ? `; ${JSON.stringify(r.value)}` : ''})`);
}

// A lookup grid's budget spent by many long walls or beams (each of some hundreds of cells, more than the
// 1,000,000 of the budget together): the ordinary ones after them (5 m long) keep cells of their own, rather
// than each being compared with every other (the joins of walls, the trims of beams, the overlaps of Model
// Checks; there 6,000 compared with every other make more pairs than a Set holds)
const BUDGET = ['walls', 'beams', 'model checks'];
const budget = await pool(BUDGET, 1, (kind) => bounded(async (kind, load) => {
  const { newProject } = await load('src/model/template.js');
  const { Regen } = await load('src/geometry/regen.js');
  const doc = newProject({ clientId: 'unt016', user: 'Test' }, { name: kind });
  const [A, B] = doc.levels();
  const wall = (a, b) => doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a, b, baseLevel: A.id, baseOffset: 0, topLevel: B.id, topOffset: 0, loc: 'center' }).id;
  const beam = (a, b) => doc.addEl({ cat: 'beam', typeId: 'bm-230x450', levelId: B.id, a, b, offA: 0, offB: 0 }).id;
  const add = kind === 'beams' ? beam : wall;
  const ordinary = new Set();
  doc.run('Model', () => {
    // walls and beams of about 600 cells of 2 m (Model Checks: about 1,800 of 4 m), then the ordinary ones
    const [count, L] = kind === 'model checks' ? [600, 2.4e6] : [2000, 1.2e6];
    for (let i = 0; i < count; i++) add([0, i * 20000 + 1000], [L, i * 20000 + 1000]);
    const n = kind === 'model checks' ? 6000 : 3000;
    for (let k = 0; k < n; k++) { const p = [(k % 100) * 7000, 1e8 + Math.floor(k / 100) * 7000]; ordinary.add(add(p, [p[0] + 5000, p[1]])); }
  });
  const regen = new Regen(doc);
  if (kind === 'model checks') return { checks: (await load('src/ui/files.js')).modelChecks(doc, regen).length };
  for (const id of ordinary) regen.get(id);
  const grid = kind === 'walls' ? regen.wallGrid : regen.framingGrid;
  if (!grid) return null;
  const every = grid.cells.get('all') || [], idOf = (x) => (kind === 'walls' ? x : grid.items[x].el.id);
  let cells = 0;
  for (const [k, list] of grid.cells) if (k !== 'all') cells += list.length;
  return { cells, inEveryCell: every.length, ordinaryInEveryCell: every.filter((x) => ordinary.has(idOf(x))).length };
}, kind, 30000, 768));
for (const [i, kind] of BUDGET.entries()) {
  const r = budget[i], v = r.value;
  ok(!r.error && (kind === 'model checks' ? v.checks >= 0 : v && v.cells > 1e6 && v.inEveryCell > 0 && v.ordinaryInEveryCell === 0),
    kind === 'model checks' ? `Model Checks of 600 long walls, past its grid's budget, and 6,000 short ones is worked out at once (${said(r)}; ${JSON.stringify(v)})`
      : `the short ${kind} after long ones that spend the grid's budget keep cells of their own (${said(r)}; ${JSON.stringify(v)})`);
}

// ------------------------------------------------------------------ outlines
// An outline, a hole or a sketch's loop a file gives is worked out at once, or refused as the file is read:
// one ring repeated many times, the same hole many times, an outline that crosses itself thousands of
// times, a sketch's loop repeated many times (each timed on its own: under 2 s), while an ordinary
// outline of 10,000 points is kept as it was, point for point
{
  const rect = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
  const repeat = (ring, n) => Array.from({ length: n }, (_, i) => ring[i % ring.length]);
  const project = (boundary, loops) => ({ format: 'opencube-bim', version: 2,
    elements: { f1: { id: 'f1', cat: 'floor', boundary, holes: [] } },
    families: { o1: { id: 'o1', name: 'Odd', solids: [{ kind: 'extrusion', loops, from: '0', to: '400' }] } } });
  const { projectProblem } = await import('../src/model/doc.js');
  const { parseFamilyFile } = await import('../plugins/families-runtime/eval.js');
  const t0 = Date.now();
  const tooMany = projectProblem(project(repeat(rect, 100000), [rect]));
  const loopTooMany = projectProblem(project(rect, [repeat(rect, 80000)]));
  const holesTooMany = projectProblem({ format: 'opencube-bim', elements: { f1: { id: 'f1', cat: 'floor', boundary: rect, holes: Array.from({ length: 1001 }, () => rect) } } });
  const fine = projectProblem(project(repeat(rect, 10000), [repeat(rect, 10000)]));
  let familyFile = null;
  try { parseFamilyFile(JSON.stringify({ params: [], solids: [{ kind: 'extrusion', loops: [repeat(rect, 80000)], from: '0', to: '400' }], cat: 'furniture' })); } catch (e) { familyFile = e.message; }
  ok(/100,000 points, more than the 10,000/.test(tooMany) && /object definition 'o1' has an outline of 80,000 points/.test(loopTooMany) && /1,001 outlines in one, more than the 1,000/.test(holesTooMany) && fine === null && Date.now() - t0 < 2000,
    `a project whose outline or sketch has more than 10,000 points, or more than 1,000 rings, is refused as it is read, and one of 10,000 is not (${tooMany}; ${loopTooMany}; ${holesTooMany}; ${Date.now() - t0} ms)`);
  // (1,000 holes of 10,000 points each: within both of those, 10,000,000 points in one outline)
  {
    const C = await import('../src/core/clip.js');
    const F = await import('../plugins/families-runtime/forms.js');
    const big = Array.from({ length: 30 }, (_, k) => repeat(rect.map(([x, y]) => [x + k * 7000, y]), 1000));
    const holesHuge = projectProblem({ format: 'opencube-bim', elements: { f1: { id: 'f1', cat: 'floor', boundary: rect, holes: big } } });
    const loopsHuge = projectProblem(project(rect, big));
    const holesFine = projectProblem({ format: 'opencube-bim', elements: { f1: { id: 'f1', cat: 'floor', boundary: rect, holes: big.slice(0, 25) } } });
    const t1 = Date.now();
    const shaped = C.outlineShapes(repeat(rect, 10000), big.slice(0, 16)).faults.join();
    let sketch = null;
    try { F.extrusionMesh(big, 0, 400); } catch (e) { sketch = e.message; }
    ok(holesHuge === null && loopsHuge === null && holesFine === null
      && shaped === 'large' && /30,000 points in all, more than the 25,000/.test(sketch || '') && Date.now() - t1 < 2000,
      `an outline's holes, or a sketch's loops, of more than 25,000 points in all are not worked out, and say why, but the project still opens (${holesHuge}; ${loopsHuge}; ${shaped}; ${sketch}; ${Date.now() - t1} ms)`);
  }
  ok(/80,000 points/.test(familyFile || '') && /cannot be loaded/.test(familyFile || ''), `and so is an object file (${familyFile})`);

  const worked = await bounded(async (_, load) => {
    const C = await load('src/core/clip.js');
    const G = await load('src/core/geom.js');
    const { extrusionMesh } = await load('plugins/families-runtime/forms.js');
    const rect = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], hole = [[1000, 1000], [1500, 1000], [1500, 1500], [1000, 1500]];
    const repeat = (ring, n) => Array.from({ length: n }, (_, i) => ring[i % ring.length]);
    const time = (fn) => { const t = Date.now(); const v = fn(); return { v, ms: Date.now() - t }; };
    let s = 1;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const random = Array.from({ length: 5000 }, () => [Math.round(rnd() * 10000), Math.round(rnd() * 10000)]);
    const circle = Array.from({ length: 10000 }, (_, i) => [Math.cos((i / 10000) * 2 * Math.PI) * 5000, Math.sin((i / 10000) * 2 * Math.PI) * 5000]);
    const once = extrusionMesh([rect], 0, 400).length;
    const r = {
      repeated: time(() => C.outlineShapes(repeat(rect, 9996), [])),
      holes: time(() => C.outlineShapes(rect, Array.from({ length: 999 }, () => hole))),
      crossing: time(() => C.outlineShapes(random, [])),
      circle: time(() => C.outlineShapes(circle, [])),
      loop: time(() => extrusionMesh([repeat(rect, 8000)], 0, 400).length),
      loops: time(() => extrusionMesh([rect, ...Array.from({ length: 500 }, () => hole)], 0, 400).length),
    };
    return {
      repeated: [r.repeated.v.shapes.length, r.repeated.v.shapes[0]?.outer.length, r.repeated.ms],
      holes: [r.holes.v.shapes[0]?.holes.length, r.holes.ms],
      crossing: [r.crossing.v.shapes.length, r.crossing.v.faults.join(), r.crossing.ms, C.outlineWarnings('Slab', random)[0]],
      circle: [r.circle.v.shapes[0]?.outer === circle, r.circle.v.faults.length, r.circle.ms],
      loop: [r.loop.v, once, r.loop.ms],
      loops: [r.loops.v, extrusionMesh([rect, hole], 0, 400).length, r.loops.ms],
      ms: Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x.ms])),
      bowtie: G.crossings([[[0, 0], [10, 10], [10, 0], [0, 10]]]),
      // (an outline that touches itself, a corner on an edge or two corners at one point, is still split there)
      touching: [[[0, 0], [100, 0], [100, 100], [50, 0], [0, 100]], [[0, 50], [50, 0], [100, 50], [150, 0], [200, 50], [150, 100], [100, 50], [50, 100]]]
        .map((r) => [G.simpleRing(r), C.outlineShapes(r, []).shapes.length]),
      simple: G.simpleRing(circle),
      tidy: G.tidyRing([[0, 0], [10, 0], [10, 0], [10, 10], [10, 20], [10, 10], [0, 10], [0, 0]]),
    };
  }, null, 20000);
  const w = worked.value;
  // (the 2 s is each one's own work, timed in the worker: its start, which loads the app's modules, is
  // the machine's; the worker's 20 s only stops one that never ends)
  const slowest = w ? Math.max(...Object.values(w.ms)) : Infinity;
  ok(!worked.error && slowest < 2000, `and each of them is worked out in under 2 s (${said(worked)}; ${JSON.stringify(w?.ms)} ms)`);
  ok(!worked.error && w.repeated[0] === 1 && w.repeated[1] === 4, `a floor outline of one rectangle repeated to 9,996 points is worked out once round, 4 points (${said(worked)}; ${JSON.stringify(w?.repeated)})`);
  ok(!worked.error && w.holes[0] === 1, `the same hole 999 times cuts as one hole (${JSON.stringify(w?.holes)})`);
  ok(!worked.error && w.crossing[0] === 0 && w.crossing[1] === 'large' && /more points, holes or crossings than can be worked out/.test(w.crossing[3]),
    `an outline that crosses itself thousands of times (5,000 points at random) is not worked out, and Model Checks says why (${JSON.stringify(w?.crossing)})`);
  ok(!worked.error && w.circle[0] === true && w.circle[1] === 0, `an ordinary outline of 10,000 points is kept as it was, point for point (${JSON.stringify(w?.circle)})`);
  ok(!worked.error && w.loop[0] === w.loop[1] && w.loops[0] === w.loops[1], `a sketch's loop repeated 2,000 times, or one hole 500 times, makes the solid it makes once (${JSON.stringify(w?.loop)}; ${JSON.stringify(w?.loops)})`);
  ok(!worked.error && w.simple && JSON.stringify(w.touching) === '[[false,2],[false,2]]',
    `an outline that touches itself nowhere is kept as it is without Clipper, and one that touches itself is split where it does (${JSON.stringify(w?.touching)})`);
  ok(!worked.error && w.bowtie === 1 && JSON.stringify(w.tidy) === '[[0,0],[10,0],[10,10],[0,10]]', `a bow tie crosses once, and a ring keeps no repeated point and no spike (${w?.bowtie}; ${JSON.stringify(w?.tidy)})`);
}

// ------------------------------------------------------------------ outlines and forms that take long
// Outlines and sketched forms whose work grows faster than their size, each timed on its own (under 2 s)
// and each with the step that took the time inside the timing: an outline that goes round again and again
// drifting 0.02 mm each time, one bunched in a corner with one far corner, a circle with one far spike,
// 1,000 holes each 0.02 mm from the last (their edges all in a few cells of the grid that finds crossings),
// and a revolve, a sweep and an extrusion of many points (their faces counted before any is made, and the
// loops' crossings before the triangulator, which cannot be stopped, starts). Ordinary ones are kept.
{
  const worked = await bounded(async (_, load) => {
    const C = await load('src/core/clip.js');
    const G = await load('src/core/geom.js');
    const F = await load('plugins/families-runtime/forms.js');
    const circle = (n, r = 5000) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) * r, Math.sin((i / n) * 2 * Math.PI) * r]);
    const rect = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], hole = [[1000, 1000], [1500, 1000], [1500, 1500], [1000, 1500]];
    const drifting = Array.from({ length: 10000 }, (_, i) => { const p = rect[i % 4], k = Math.floor(i / 4); return [p[0] + k * 0.02, p[1] + k * 0.02]; });
    const small = circle(9999, 500).map(([x, y]) => [x + 600, y + 600]);
    const bunched = [...small.slice(0, 1250), [1e7, 1e7], ...small.slice(1250)];
    const spike = circle(10000); spike[0] = [1e9, 0];
    const holes = Array.from({ length: 1000 }, (_, k) => hole.map(([x, y]) => [x + k * 0.02, y + k * 0.02]));
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const crossing = Array.from({ length: 3000 }, () => [Math.round(rnd() * 10000), Math.round(rnd() * 10000)]);
    // (2 rings of 10,000 points, each edge a long chord across a circle: every edge in hundreds of cells)
    const chords = Array.from({ length: 2 }, (_, k) => Array.from({ length: 10000 }, (_, i) => {
      const th = k * 0.01 + (Math.PI * i * 4999) / 5000 + i * 1e-4;
      return [10000 * Math.cos(th), 10000 * Math.sin(th)];
    }));
    // (a slab 300 m by 150 m with corners rounded to 50 mm, 2,500 points to each: its points bunched in four
    // cells of the grid, 2,000,000 pairs of edges between them, until a crowded cell is split)
    const rounded = [[299950, 149950, 0], [50, 149950, Math.PI / 2], [50, 50, Math.PI], [299950, 50, 1.5 * Math.PI]]
      .flatMap(([cx, cy, a0]) => Array.from({ length: 2500 }, (_, i) => { const a = a0 + (Math.PI / 2) * (i / 2499); return [cx + 50 * Math.cos(a), cy + 50 * Math.sin(a)]; }));
    // (a gear of 1,000 teeth, 10 m across, its roots halfway in: long slanted edges a split cell must not take as
    // in every part)
    const gear = Array.from({ length: 2000 }, (_, i) => { const a = (i * Math.PI) / 1000, R = i % 2 ? 10000 : 5000; return [R * Math.cos(a), R * Math.sin(a)]; });
    const time = (fn) => { const t = Date.now(); let v; try { v = fn(); } catch (e) { v = { error: e.message }; } return { v, ms: Date.now() - t }; };
    const r = {
      rounded: time(() => C.outlineShapes(rounded, [])),
      gear: time(() => C.outlineShapes(gear, [])),
      drifting: time(() => C.outlineShapes(drifting, [])),
      bunched: time(() => C.outlineShapes(bunched, [])),
      spike: time(() => C.outlineShapes(spike, [])),
      holes: time(() => C.outlineShapes(rect, holes)),
      chords: time(() => C.outlineShapes(chords[0], chords.slice(1))),
      revolve: time(() => F.revolveMesh([circle(9000, 500).map(([x, y]) => [x + 2000, y])], [[0, 0], [0, 1000]], 0, 360)),
      sweep: time(() => F.sweepMesh(circle(7000), true, [circle(64, 50)])),
      crossing: time(() => F.extrusionMesh([crossing], 0, 400)),
      blend: time(() => F.blendMesh(crossing, rect, 0, 400)),
      // (ordinary ones: a circle of 10,000 points, a revolve of 500 points and a sweep of the round
      // profile along 1,000, as they were)
      circle: time(() => C.outlineShapes(circle(10000), [])),
      revolveOk: time(() => F.revolveMesh([circle(500, 500).map(([x, y]) => [x + 2000, y])], [[0, 0], [0, 1000]], 0, 360).length / 9),
      sweepOk: time(() => F.sweepMesh(circle(1000), true, F.profileLoops({ kind: 'circle', d: 100 })).length / 9),
    };
    return {
      ms: Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x.ms])),
      large: ['drifting', 'holes', 'chords'].map((k) => r[k].v.faults?.join()),
      bunched: [r.bunched.v.shapes?.length, r.bunched.v.shapes?.[0]?.outer.length, r.bunched.v.faults?.length, G.simpleRing(bunched)],
      rounded: [r.rounded.v.shapes?.length, r.rounded.v.shapes?.[0]?.outer.length, r.rounded.v.faults?.length, G.simpleRing(rounded), G.crossings([rounded])],
      gear: [r.gear.v.shapes?.length, r.gear.v.shapes?.[0]?.outer.length, r.gear.v.faults?.length, G.simpleRing(gear)],
      spike: [r.spike.v.shapes?.length, r.spike.v.shapes?.[0]?.outer.length, r.spike.v.faults?.length],
      refused: ['revolve', 'sweep', 'crossing', 'blend'].map((k) => r[k].v.error),
      circle: [r.circle.v.shapes?.[0]?.outer.length, r.circle.v.faults?.length],
      ordinary: [r.revolveOk.v, r.sweepOk.v],
      // (two edges crossing on a line of the grid, a crossing its point rounds into a cell one of them is not in)
      exact: G.crossings([[[0.1, 0.3], [0.1, 0.2], [0.2, 0.1], [0.2, 0.2], [0, 0]]]),
    };
  }, null, 30000);
  const w = worked.value;
  const slowest = w ? Math.max(...Object.values(w.ms)) : Infinity;
  ok(!worked.error && slowest < 2000, `outlines and forms that took tens of seconds are worked out or refused in under 2 s (${said(worked)}; ${JSON.stringify(w?.ms)} ms)`);
  ok(!worked.error && w.large.every((f) => f === 'large'),
    `an outline traced 2,500 times, 0.02 mm further each time, 1,000 holes each 0.02 mm from the last, and 2 rings of 10,000 long chords, are too large to work out, and Model Checks says so (${JSON.stringify(w?.large)})`);
  ok(!worked.error && w.exact === 1, `a crossing on a line of the grid is counted once (${w?.exact})`);
  ok(!worked.error && JSON.stringify(w.bunched) === '[1,10000,0,true]' && JSON.stringify(w.spike) === '[1,10000,0]',
    `an outline bunched in a corner with one far corner, and a circle with one far spike, are kept point for point (${JSON.stringify(w?.bunched)}; ${JSON.stringify(w?.spike)})`);
  ok(!worked.error && JSON.stringify(w.rounded) === '[1,10000,0,true,0]',
    `a slab of 300 m with corners rounded to 50 mm in 2,500 points each is kept point for point, not found too large (${JSON.stringify(w?.rounded)})`);
  ok(!worked.error && JSON.stringify(w.gear) === '[1,2000,0,true]', `and so is a gear of 1,000 teeth (${JSON.stringify(w?.gear)})`);
  ok(!worked.error && /864,000 faces, more than the 100,000/.test(w.refused[0]) && /896,000 faces, more than the 100,000/.test(w.refused[1]),
    `a revolve of a 9,000-point loop and a sweep of 64 points along 7,000 are refused before any face is made, and say why (${JSON.stringify(w?.refused.slice(0, 2))})`);
  ok(!worked.error && w.refused.slice(2).every((e) => /cross one another more than the 1,000 times/.test(e || '')),
    `an extrusion or a blend of a loop of 3,000 points that crosses itself thousands of times is refused before it is triangulated (${JSON.stringify(w?.refused.slice(2))})`);
  ok(!worked.error && JSON.stringify(w.circle) === '[10000,0]' && w.ordinary[0] === 48000 && w.ordinary[1] === 48000,
    `an ordinary outline of 10,000 points, a revolve of 500 points and a sweep along 1,000 are made as before (${JSON.stringify(w?.circle)}; ${JSON.stringify(w?.ordinary)})`);
}

// A ring with one point that is not one among its points is still a ring as a project is read: one of more
// than 10,000 points, or a list of more than 1,000 rings, is refused all the same
{
  const { projectProblem } = await import('../src/model/doc.js');
  const rect = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
  const long = Array.from({ length: 100000 }, (_, i) => rect[i % 4]);
  const odd = projectProblem({ format: 'opencube-bim', elements: { f1: { id: 'f1', cat: 'floor', boundary: [...long, null], holes: [] } } });
  const oddHoles = projectProblem({ format: 'opencube-bim', elements: { f1: { id: 'f1', cat: 'floor', boundary: rect, holes: [...Array.from({ length: 1001 }, () => rect), 'x'] } } });
  ok(/100,001 points, more than the 10,000/.test(odd || '') && /1,002 outlines in one, more than the 1,000/.test(oddHoles || ''),
    `an outline with one point that is not a point, or a list of holes with one that is not a ring, is refused as it is read (${odd}; ${oddHoles})`);
}

// ------------------------------------------------------------------ facades
// A facade set in a wall cuts its edited profile out of the wall, and its grid is clipped to that profile: both
// are held to what can be worked out, so that a profile of 10,000 random points in a wall is not cut (as the
// facade itself is not drawn) and one of 10,000 points that crosses nothing is laid out over its 1,800 panels
{
  const inWall = await openedCrafted('facade-set-in-a-wall-with-an-outline-of-10000-random-points');
  const w = inWall.value;
  ok(!inWall.error && w.ms < 2000 && w.drawn === 1 && w.failures.length === 2 && w.failures.some((f) => /^the opening for a glazed facade set in it is not cut \(its edited profile and openings cross one another more than the 1,000 times/.test(f)),
    `a facade set in a wall, its edited profile 10,000 points at random, is not drawn, nor its opening cut from the wall, and both say why, in under 2 s (${said(inWall)}; ${w?.ms} ms; ${w?.failures.join(' | ')})`);
  const panels = await openedCrafted('facade-outline-of-10000-points-across-1800-panels');
  ok(!panels.error && panels.value.ms < 2000 && panels.value.drawn === 1 && !panels.value.failures.length,
    `a facade of 1,800 panels with an edited profile of 10,000 points is laid out in under 2 s (${said(panels)}; ${panels.value?.ms} ms; ${panels.value?.failures.join(' | ') || 'nothing left out'})`);
}

// ------------------------------------------------------------------ terrains
// A terrain's boundary far from its survey points, crossing itself thousands of times or going round thousands
// of times each a little off, is worked out or refused at once (each timed on its own, the surface's making
// itself: under 2 s), and a terrain of more survey points than a surface may be made from is refused as the
// project is read
{
  // (each case in a worker of its own, timed there: the surface's making alone)
  const terrainCase = (name) => bounded(async (name, load) => {
    const T = await load('src/geometry/tin.js');
    const pts = [];
    for (let i = 0; i < 50; i++) for (let j = 0; j < 50; j++) pts.push([i * 10, j * 10, ((i * j) % 7) * 10]);
    const circle = (R, n) => Array.from({ length: n }, (_, i) => [Math.round(Math.cos((i / n) * 2 * Math.PI) * R), Math.round(Math.sin((i / n) * 2 * Math.PI) * R)]);
    const grid = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) grid.push([i * 5000, j * 5000, ((i * j) % 7) * 100]);
    let made = null, outline = 0;
    if (name === 'near') made = () => T.buildTIN(pts, { boundary: circle(300000, 1000) });
    if (name === 'far') made = () => T.buildTIN(pts, { boundary: circle(1000000, 1000) });
    // (10,000 points round a circle 1,999 times: it crosses itself at every turn)
    if (name === 'crossing') {
      const star = Array.from({ length: 10000 }, (_, i) => { const a = (i / 10000) * 2 * Math.PI * 1999; return [Math.round(50000 + Math.cos(a) * 50000), Math.round(50000 + Math.sin(a) * 50000)]; });
      made = () => T.buildTIN(grid, { boundary: star });
    }
    // (a square traced 2,500 times, each time 0.02 mm further on: no point repeats an earlier one)
    if (name === 'nearly') {
      const square = [[0, 0], [100000, 0], [100000, 100000], [0, 100000]];
      const nearly = Array.from({ length: 10000 }, (_, i) => [square[i % 4][0] + Math.floor(i / 4) * 0.02, square[i % 4][1] + Math.floor(i / 4) * 0.02]);
      made = () => T.buildTIN(grid, { boundary: nearly });
    }
    // (a terrain is graded on its own outline, with every point it was laid out with: one whose boundary crosses
    // its survey has a point on each edge it crosses too, past those put between its corners. The survey has 2,500
    // points, so that its boundary may be laid out with 5,000 and its outline has more: a larger one may have two
    // for each of its points)
    if (name === 'regraded') {
      let s = 3;
      const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      const dense = Array.from({ length: 2500 }, () => [rnd() * 20000, rnd() * 20000, rnd() * 1000]);
      const across = T.buildTIN(dense, { boundary: [[10000, 10000], [700000, 10000], [700000, 700000], [10000, 700000]] });
      outline = across.boundary.length;
      made = () => T.buildTIN(dense, { boundary: across.boundary });
    }
    const t0 = Date.now();
    let v;
    try { v = made(); } catch (e) { v = e.message; }
    const ms = Date.now() - t0;
    return { ms, said: typeof v === 'string' ? v : null, points: v?.pts?.length, tris: v?.tris?.length, outline, most: T.MOST_BOUNDARY_POINTS };
  }, name, 60000);
  const cases = {};
  for (const name of ['near', 'far', 'crossing', 'nearly', 'regraded']) cases[name] = await terrainCase(name);
  const ms = Object.fromEntries(Object.entries(cases).map(([k, r]) => [k, r.value?.ms ?? said(r)]));
  ok(Object.values(cases).every((r) => !r.error && r.value.ms < 2000), `a terrain's boundary far from its points, or crossing itself, is worked out in under 2 s (${JSON.stringify(ms)} ms)`);
  const { near, far, crossing, nearly, regraded } = Object.fromEntries(Object.entries(cases).map(([k, r]) => [k, r.value || {}]));
  ok([near, far].every((w) => w.points > 0 && w.points <= w.most + 2500 && w.tris > 0),
    `2,500 points 10 mm apart in a boundary of 1,000 points 300 m or 1 km round make a surface, its boundary laid out with at most ${near.most?.toLocaleString('en')} points (${[near.points, far.points]} points, ${[near.tris, far.tris]} triangles)`);
  ok(regraded.outline > regraded.most && regraded.tris > 0,
    `and a surface is made again on its own outline of more than ${regraded.most?.toLocaleString('en')} points, as grading makes it (${regraded.outline} points, ${regraded.tris ?? regraded.said})`);
  ok(/its boundary crosses itself more than the 1,000 times it may/.test(crossing.said || ''), `a boundary of 10,000 points that crosses itself at every turn is refused with a reason (${crossing.said})`);
  ok(/its boundary crosses itself more than the 1,000 times it may/.test(nearly.said || ''),
    `and so is a square boundary traced 2,500 times, each time 0.02 mm further on (${nearly.said})`);

  // (two crafted files opened: a comb of 200 teeth across a survey of two lines of points 1 km apart, which crosses the
  // long slivers between them a million times, and a boundary given as 16,000 shapes)
  const comb = await openedCrafted('terrain-boundary-a-comb-across-two-lines-of-points-1-km-apart');
  ok(!comb.error && comb.value.ms < 2000 && /its boundary crosses the edges between its points more than the 10,000 times it may/.test(comb.value.failures.join()),
    `a boundary that crosses its survey's triangles a million times is refused with a reason, in under 2 s (${said(comb)}; ${comb.value?.ms} ms; ${comb.value?.failures.join(' | ')})`);
  const pieces = await openedCrafted('terrain-boundary-of-16000-small-triangles');
  ok(/has 16,000 outlines in one, more than the 1,000 it may have/.test(pieces.error || ''), `a boundary of 16,000 shapes is refused as the project is read (${said(pieces)})`);

  const { projectProblem } = await import('../src/model/doc.js');
  const tri = { outer: [[0, 0], [9, 0], [0, 9]] };
  const shapes = (boundary) => projectProblem({ format: 'opencube-bim', elements: { t1: { id: 't1', cat: 'topo', boundary } } });
  const holed = shapes([tri.outer, { ...tri, holes: new Array(1000).fill(tri.outer) }]);
  ok(/1,002 outlines in one, more than the 1,000/.test(holed || '') && shapes(new Array(1000).fill(tri)) === null, `and the holes of its shapes count, while 1,000 shapes are taken (${holed})`);
  const { MOST_SURVEY_POINTS } = await import('../src/geometry/tin.js');
  const terrain = (n) => ({ format: 'opencube-bim', version: 2, elements: { t1: { id: 't1', cat: 'topo', points: new Array(n).fill([0, 0, 0]) } } });
  const t0 = Date.now();
  const tooMany = projectProblem(terrain(MOST_SURVEY_POINTS + 1)), fine = projectProblem(terrain(MOST_SURVEY_POINTS));
  ok(MOST_SURVEY_POINTS === 1000000 && /element 't1' has 1,000,001 points, more than the 1,000,000/.test(tooMany || '') && fine === null,
    `a project with a terrain of more than 1,000,000 survey points is refused as it is read, and one of 1,000,000 is not (${tooMany}; ${Date.now() - t0} ms)`);
}

// ------------------------------------------------------------------ names and far numbers
// A record's name that is not text (a section view's, say) is text as a project is opened, and every
// section is drawn with it; an element's coordinates and lengths are kept as the file gives them, however
// far out (a model placed in map coordinates is millions of millimetres from the origin), as are the
// numbers of other records
{
  const { newProject } = await import('../src/model/template.js');
  const { Doc } = await import('../src/model/doc.js');
  const { Regen } = await import('../src/geometry/regen.js');
  const { buildPlan } = await import('../src/views/display.js');
  const src = newProject({ clientId: 'unt020', user: 'Test' }, { name: 'Names' });
  const [L] = src.levels();
  src.run('Model', () => {
    src.addEl({ cat: 'wall', typeId: src.defaultType('wall').id, a: [0, 0], b: [6000, 0], baseLevel: L.id, baseOffset: 0, topLevel: null, height: 3000, topOffset: 0, loc: 'center' });
    src.add('views', { id: 'sx1', kind: 'section', name: 'Section 9', a: [3000, -3000], b: [3000, 3000], depth: 9000, scale: 100, detail: 'medium', style: 'hidden', elevation: false, vg: {}, hidden: [] });
  });
  const json = JSON.parse(JSON.stringify(src.toJSON()));
  json.views.sx1.name = 7;
  const v2 = Object.values(json.views).find((v) => v.kind === 'plan');
  v2.name = ['Plan', 2];
  const wall = Object.values(json.elements).find((e) => e.cat === 'wall');
  wall.b = [1e15, -1e15]; wall.height = 1e12;
  json.types[wall.typeId] = { ...json.types[wall.typeId], cost: 5e9 };
  const doc = new Doc(json, { clientId: 'unt020', user: 'Test' });
  const w = doc.el(wall.id);
  ok(doc.view('sx1').name === '7' && doc.view(v2.id).name === '',
    `a view's name that is a number or a list is text as the project opens ("${doc.view('sx1').name}", "${doc.view(v2.id).name}")`);
  let drew = null;
  try { const regen = new Regen(doc); drew = buildPlan(doc, regen, doc.view(v2.id)).items.filter((it) => it.viewMarker).length; } catch (e) { drew = e.message; }
  ok(typeof drew === 'number' && drew > 0, `and the plan draws the section's marker with it (${drew})`);
  ok(w.b[0] === 1e15 && w.b[1] === -1e15 && w.height === 1e12 && w.a[0] === 0 && doc.type(wall.typeId).cost === 5e9,
    `an element's coordinates and lengths are kept as the project opens, however far out, and a type's numbers too (${JSON.stringify([w.b, w.height, doc.type(wall.typeId).cost])})`);
}

// ------------------------------------------------------------------ groups
{
  const r = await bounded(async (_, load) => {
    const { newProject } = await load('src/model/template.js');
    const { Regen } = await load('src/geometry/regen.js');
    const { buildPlan } = await load('src/views/display.js');
    const G = await load('src/model/groups.js');
    const doc = newProject({ clientId: 'unt011', user: 'Test' }, { name: 'Groups' });
    const [A, B] = doc.levels();
    doc.run('Groups', () => {
      const t = doc.add('types', { cat: 'group', family: G.GROUP_FAMILY, name: 'Loop' }).id;
      const g = (id, groupId) => doc.addEl({ id, cat: 'group', typeId: t, levelId: A.id, p: [0, 0], rot: 0, offset: 0, groupId });
      g('ga', 'gb'); g('gb', 'ga'); g('gc', 'gc');
      doc.addEl({ id: 'w1', cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, 0], b: [4000, 0], baseLevel: A.id, baseOffset: 0, topLevel: B.id, topOffset: 0, loc: 'center', groupId: 'ga' });
    });
    const regen = new Regen(doc);
    const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
    const dl = buildPlan(doc, regen, doc.view(plan.id));
    dl.byId = new Map();
    for (const it of dl.items) if (it.id) (dl.byId.get(it.id) || dl.byId.set(it.id, []).get(it.id)).push(it);
    G.indexGroups(dl, doc); // (as the plan view does on every draw)
    return { a: G.descendants('ga', doc).sort().join(), c: G.descendants('gc', doc).join(), drawn: dl.byId.get('ga')?.length || 0 };
  });
  ok(!r.error && r.value.a === 'gb,w1' && r.value.c === '' && r.value.drawn > 0,
    `groups that are each other's members, or a group its own, are walked once each: their members are listed and the plan draws them (${said(r)}; ${JSON.stringify(r.value)})`);
}

// ------------------------------------------------------------------ styles
{
  const { cssColor, cssWord } = await import('../src/core/css.js');
  const URL_ = '#fff;background-image:url(https://example.invalid/x)';
  ok(['#fff', '#FFFF', '#c0392b', '#c0392b80'].every((c) => cssColor(c) === c) && [URL_, 'red', 'url(x)', '#ggg', ' #fff', '#fff ', 12, null].every((c) => cssColor(c, 'none') === 'none')
    && cssWord('left', ['left', 'right'], 'x') === 'left' && cssWord('left;color:red', ['left', 'right'], 'x') === 'x', 'a colour is #rgb to #rrggbbaa, and a word one of those it may be; anything else is the fallback');

  // a schedule whose Table Style holds CSS where colours and alignments go
  const { tableStyleOf, scheduleTableCSS } = await import('../plugins/schedules/scheduleTable.js');
  const { scheduleRows } = await import('../plugins/schedules/scheduleView.js');
  const { scheduleView } = await import('../src/model/views.js');
  const d = newProject({ clientId: 'unt009', user: 'Test' }, { name: 'Styled' });
  const [A, B] = d.levels();
  let wallId, sv;
  d.run('Model', () => {
    wallId = d.addEl({ cat: 'wall', typeId: d.defaultType('wall').id, a: [0, 0], b: [3000, 0], baseLevel: A.id, baseOffset: 0, topLevel: B.id, topOffset: 0, loc: 'center', mark: 'W1' }).id;
    sv = d.add('views', { ...scheduleView(d, 'wall', 'Walls'), fields: ['mark', 'length'], tableStyle: {
      title: { align: `center;${URL_}` }, header: { align: `left;${URL_}`, fill: URL_ }, banding: true, bandFill: URL_, grid: 'constructor',
      columns: { mark: { align: `right;${URL_}`, width: 30 }, length: { align: 'center' } },
      cells: { [`${wallId}|mark`]: { fill: URL_, color: URL_, align: `x;${URL_}`, bold: true } },
    } });
  });
  const view = d.view(sv.id), S = scheduleRows(d, new Regen(d), view);
  const st = tableStyleOf(view);
  ok(st.title.align === 'center' && st.header.align === 'left' && st.header.fill === '' && st.bandFill === '#f2f2f2' && st.grid === 'fine'
    && !('align' in st.columns.mark) && st.columns.mark.width === 30 && st.columns.length.align === 'center' && Object.keys(st.cells[`${wallId}|mark`]).join() === 'bold',
    'a Table Style is read with each alignment, line and colour that is not one put back to its default (or left out), and the rest as it was');
  const css = scheduleTableCSS(view, S);
  const all = [css.titleStyle, css.table, ...S.columns.map((_, i) => css.th(i)), ...S.rows.flatMap((r, ri) => S.columns.map((_, ci) => css.td(r, ri, ci, 1)))].join('\n');
  ok(!/url\(|background-image|example\.invalid/.test(all) && /text-align:center/.test(css.td(S.rows.find((r) => r.type === 'item'), 0, 1, 0)), `and the CSS of the schedule view (and its print) has no more than its own declarations (${all.length} characters)`);

  // a material's colour in the material picker (and the other swatches) is one property, set alone
  const { materialPicker } = await import('../src/ui/dialogs.js');
  const { app } = await import('../src/ctx.js');
  const made = [];
  const element = (tag) => {
    const e = { tag, kids: [], attrs: {}, props: {}, style: { setProperty: (k, v) => { e.props[k] = v; } }, append: (...k) => e.kids.push(...k), setAttribute: (k, v) => { e.attrs[k] = v; }, addEventListener() {}, set innerHTML(_v) { e.kids = []; } };
    made.push(e);
    return e;
  };
  globalThis.document = { createElement: element };
  const m = newProject({ clientId: 'unt010', user: 'Test' }, { name: 'Mats' });
  const mat = [...m.c.materials.values()][0];
  m.run('Colour', () => m.patch('materials', mat.id, { color: URL_ }));
  const prevDoc = app.doc;
  app.doc = m;
  materialPicker(mat.id, () => {});
  app.doc = prevDoc;
  delete globalThis.document;
  const sw = made.find((e) => e.attrs.class === 'mat-sw' || e.className === 'mat-sw');
  ok(sw && sw.props.background === 'transparent' && !made.some((e) => /url\(/.test(e.attrs.style || '') || Object.values(e.props).some((v) => /url\(/.test(v))),
    `a material whose colour is not one shows no colour in the material picker, its swatch's style set a property at a time (${JSON.stringify(sw?.props)})`);

  // no element is given a style written as a template with a value in it, but these, of the code's own
  const STYLED = ['src/ui/viewLinks.ts', 'src/ui/colourFillUI.ts', 'plugins/schedules/tableStyleUI.ts', 'plugins/annotate-drafting/keynotesUI.ts', 'plugins/massing-modelling/settings.ts'];
  const styled = [];
  for (const f of [...walk(path.join(root, 'src')), ...list('plugins').flatMap((id) => walk(locate(`plugins/${id}`)))]) {
    const rel = where(f).replaceAll('\\', '/');
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => { if (/(^|[^\w-])style: `[^`]*\$\{/.test(line) && !STYLED.includes(rel)) styled.push(`${rel}:${i + 1}`); });
  }
  ok(!styled.length, `a swatch's style is an object, set a property at a time, not CSS made from its values (${styled.join(', ') || 'none'})`);
}

// ------------------------------------------------------------------ escape
{
  const { esc } = await import('../src/ui/widgets.js');
  ok(typeof esc === 'function' && esc(`<a href="x" title='y'>&</a>`) === '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;' && esc(null) === '' && esc(0) === '0',
    `src/ui/widgets.ts's esc() escapes & < > " and ' (${esc?.(`'"`)})`);
  const all = [...walk(path.join(root, 'src')), ...list('plugins').flatMap((id) => walk(locate(`plugins/${id}`)))];
  const copies = all.filter((f) => !f.endsWith(path.join('src', 'ui', 'widgets.ts')) && /['"]&amp;['"]/.test(fs.readFileSync(f, 'utf8'))).map(where);
  ok(!copies.length, `the app has one esc(), src/ui/widgets.ts's: no other module escapes HTML itself (${copies.join(', ') || 'none'})`);

  // The template literals of a source, nested ones too: [{ line, quasis, exprs: [{ text, line }] }].
  // (A lexer of strings, comments, regular expressions and templates: enough to find every ${...}.)
  const templates = (src) => {
    const out = [];
    let i = 0, line = 1;
    const KW = new Set(['return', 'typeof', 'case', 'in', 'of', 'void', 'delete', 'throw', 'new', 'else', 'do', 'instanceof', 'yield', 'await']);
    const fail = (m) => { throw new Error(`${m} at line ${line}`); };
    const str = (q) => { i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; else if (src[i] === '\n') fail('a string runs past its line'); i++; } if (i >= src.length) fail('a string is not closed'); i++; };
    const regex = () => { i++; let cls = false; while (i < src.length) { const c = src[i]; if (c === '\\') { i += 2; continue; } if (c === '\n') fail('a regular expression runs past its line'); if (c === '[') cls = true; else if (c === ']') cls = false; else if (c === '/' && !cls) break; i++; } i++; while (/[a-z]/i.test(src[i] || '')) i++; };
    const code = (inExpr) => {
      let depth = 0, prev = '(', word = '';
      while (i < src.length) {
        const c = src[i];
        if (c === '\n') { line++; i++; continue; }
        if (/\s/.test(c)) { i++; continue; }
        if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
        if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); if (e < 0) fail('a comment is not closed'); line += src.slice(i, e).split('\n').length - 1; i = e + 2; continue; }
        if (c === '"' || c === "'") { str(c); prev = 'a'; word = ''; continue; }
        if (c === '`') { template(); prev = 'a'; word = ''; continue; }
        if (c === '/' && ('([{,;=:!&|?+-*%<>~^}'.includes(prev) || KW.has(word))) { regex(); prev = 'a'; word = ''; continue; }
        if (/[\w$]/.test(c)) { const s0 = i; while (i < src.length && /[\w$]/.test(src[i])) i++; word = src.slice(s0, i); prev = 'a'; continue; }
        if (c === '{') depth++;
        if (c === '}') { if (depth === 0 && inExpr) { i++; return; } depth--; }
        prev = c; word = ''; i++;
      }
      if (inExpr) fail('a ${ is not closed');
    };
    const template = () => {
      const t = { line, quasis: [], exprs: [] };
      let q = '';
      i++;
      while (i < src.length) {
        const c = src[i];
        if (c === '\\') { q += c + src[i + 1]; if (src[i + 1] === '\n') line++; i += 2; continue; }
        if (c === '`') { i++; t.quasis.push(q); out.push(t); return; }
        if (c === '$' && src[i + 1] === '{') { t.quasis.push(q); q = ''; i += 2; const s0 = i, l = line; code(true); t.exprs.push({ text: src.slice(s0, i - 1), line: l }); continue; }
        if (c === '\n') line++;
        q += c; i++;
      }
      fail('a template is not closed');
    };
    code(false);
    return out;
  };
  // expression helpers: the end of the template or bracket that starts at i; the parts between top-level operators
  const tplEnd = (x, i) => { i++; while (i < x.length) { if (x[i] === '\\') { i += 2; continue; } if (x[i] === '`') return i; if (x[i] === '$' && x[i + 1] === '{') { let d = 1; i += 2; while (i < x.length && d) { if (x[i] === '`') { i = tplEnd(x, i) + 1; continue; } if (x[i] === '{') d++; else if (x[i] === '}') d--; i++; } continue; } i++; } return i; };
  const closes = (x, i) => { let d = 0, q = null; for (let k = i; k < x.length; k++) { const c = x[k]; if (q) { if (c === '\\') k++; else if (c === q) q = null; continue; } if (c === '`') { k = tplEnd(x, k); continue; } if (c === '"' || c === "'") { q = c; continue; } if ('([{'.includes(c)) d++; else if (')]}'.includes(c) && !--d) return k; } return -1; };
  const split = (x, ops) => {
    const parts = [];
    let d = 0, q = null, s0 = 0;
    for (let k = 0; k < x.length; k++) {
      const c = x[k];
      if (q) { if (c === '\\') k++; else if (c === q) q = null; continue; }
      if (c === '`') { k = tplEnd(x, k); continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if ('([{'.includes(c)) d++;
      else if (')]}'.includes(c)) d--;
      else if (!d) for (const op of ops) if (x.startsWith(op, k) && !(op === '?' && (x[k + 1] === '.' || x[k + 1] === '?' || x[k - 1] === '?'))) { parts.push(x.slice(s0, k)); s0 = k + op.length; k += op.length - 1; break; }
    }
    parts.push(x.slice(s0));
    return parts.map((v) => v.trim());
  };
  const HTML = /<\/?[a-zA-Z][\w:-]*[\s>/]|<!--/;
  const MARKUP = new Set(['esc', 'icon', 'uiIcon', 'fileIcon']); // (esc's text, and the app's icons by name)
  // the interpolation as it puts text into HTML unescaped, or null where it puts none
  const unsafe = (x) => {
    x = x.trim();
    while (x.startsWith('(') && closes(x, 0) === x.length - 1) x = x.slice(1, -1).trim();
    if (/^(['"])(?:\\.|(?!\1).)*\1$/.test(x) || /^-?\d+(\.\d+)?$/.test(x)) return null;
    if (x.startsWith('`') && tplEnd(x, 0) === x.length - 1) { // (one with markup of its own is checked as itself)
      const t = templates(x).at(-1);
      return t.quasis.some((q) => HTML.test(q)) ? null : t.exprs.map((e) => unsafe(e.text)).find(Boolean) || null;
    }
    let p = split(x, ['?', ':']);
    if (p.length === 3) return unsafe(p[1]) || unsafe(p[2]);
    p = split(x, ['||', '??']);
    if (p.length > 1) return p.map(unsafe).find(Boolean) || null;
    p = split(x, ['&&']);
    if (p.length > 1) return unsafe(p.at(-1));
    if (/^!/.test(x) || split(x, ['===', '!==', '==', '!=', '<=', '>=', '<', '>']).length > 1) return null;
    if (!/[`'"]/.test(x) && (split(x, ['-', '*', '/', '%']).length > 1 || split(x, ['+']).some((v, _, a) => a.length > 1 && /^\d/.test(v)))) return null;
    const call = /^([\w$.]+)\(/.exec(x);
    if (call && closes(x, call[0].length - 1) === x.length - 1 && (MARKUP.has(call[1]) || /^Math\.\w+$/.test(call[1]))) return null;
    if (/\.(length|size)$/.test(x) || /\.(toFixed|toLocaleString)\([^)]*\)$/.test(x) || /^[A-Z][A-Z0-9_]*(\.[\w$]+)*$/.test(x)) return null;
    const map = /\.map\(/.exec(x);
    if (map && /\.join\([^)]*\)$/.test(x)) {
      const open = x.indexOf('(', map.index), end = closes(x, open), cb = x.slice(open + 1, end).trim();
      const arrow = /^(\([^)]*\)|[\w$]+)\s*=>\s*/.exec(cb);
      if (arrow && end === x.lastIndexOf('.join(') - 1) return unsafe(cb.slice(arrow[0].length));
    }
    return x.replace(/\s+/g, ' ');
  };
  const offenders = (src) => templates(src).filter((t) => t.quasis.some((q) => HTML.test(q))).flatMap((t) => t.exprs.map((e) => ({ line: e.line, x: unsafe(e.text) })).filter((e) => e.x));
  // biome-ignore lint/suspicious/noTemplateCurlyInString: source text the check reads, not a template
  const sample = 'el.innerHTML = `<td title="${esc(a)}">${b}</td>${c ? `<b>${d}</b>` : \'\'}${n + 1}${icon(\'x\', 16)}${list.map((v) => `<i>${v}</i>`).join(\'\')}`;';
  const caught = offenders(sample).map((e) => e.x).sort().join();
  ok(caught === 'b,d,v', `the check finds a \${...} in HTML that is not escaped, in nested templates and lists too (${caught})`);

  // Reviewed: these put no project text in the HTML (numbers, class names and markup the code makes,
  // text the code writes). A new interpolation is escaped with esc(), or reviewed and added here.
  const REVIEWED = {
    'src/ui/cmdline.ts': ['out', 'i', 'markKey(k.name, k.key)', 'l.kind', 'mark[l.kind]', 'markKey(h.k.name, h.k.key)'],
    'src/ui/dialogs.ts': ['w', 'links', "terms.join(' · ')", 'openCubeMark(44)', 'mark', 'legalLines(B)', 'projectLine()'],
    'src/ui/files.ts': ['i', 'fmtWhen(r.time)'],
    'src/ui/graphics.ts': ['w', 'hgt', 'sw', 'dash'],
    'src/ui/layout/dragging.ts': ['body'],
    'src/ui/layout/manager.ts': ['s', 'body'],
    'src/ui/layout/panels.ts': ["icon(ic, 15).replace('<svg', '<svg class=\"ic\"')", 'count', 'n', 'vis', 'eye(vis)'],
    'src/ui/props.ts': ['n', 'uses.get(x.id)'],
    'src/ui/propsheet.ts': ['count'],
    'src/ui/shell.ts': ['n'],
    'src/ui/theme.ts': ['b'],
    'src/ui/undoHistory.ts': ['verb', 'more'],
    'src/ui/viewLinks.ts': ['n'],
    'src/ui/whatsnew.ts': ['notes(list)'],
    'src/views/view3d.ts': ['st.what', 'p', 'st.unit'],
    'src/views/walk.ts': ['this.twoPoint', 'this.mapOn'],
    'src/views/walkUI.ts': ['personThumb(p.id)'],
    'plugins/object-editor/editor.ts': ['label'],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: source text the check reads, not a template
    'plugins/print-view/print.ts': ['sizes.indexOf(`${p.w}x${p.h}`)', 'p.url', 'css', 'body'],
    'plugins/print-view/schedule.ts': ['css', 'head', 'rows', 'tot'],
    'plugins/profiles/ui.ts': ['size', 'd', 'sx(i * step)', 'sy(i * step)', 'sy(0)', 'sx(0)', 'sx(p[0])', 'sx(b.minX)', 'yb', 'sx(b.maxX)', 'xl', 'sy(b.minY)', 'sy(b.maxY)', 'sy(p[1])'],
    'plugins/schedules/scheduleView.ts': ['i', 'arrow', 'classes', 'ri', 'ci', 'cls', 'cells', 'head', "body.join('')", 'rowUI.noun[S.count === 1 ? 0 : 1]'],
  };
  // the icons, the product's marks and the setup's pictures are drawn from their own constants: they read no project
  const DRAWN = ['src/ui/icons.ts', 'src/ui/annoIcons.ts', 'src/ui/brand.ts', 'src/ui/setupArt.ts', 'src/ui/mobile/icons.ts', 'src/ui/mobile/pictures.ts'];
  const drawnImports = DRAWN.flatMap((f) => [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/^import (?!type ).* from '([^']+)'/gm)].map((m) => m[1]).filter((m) => !['./annoIcons.js', './icons.js'].includes(m)).map((m) => `${f}: ${m}`));
  ok(!drawnImports.length, `the icon modules import nothing that could read a project (${drawnImports.join(', ') || 'none'})`);
  const bad = [], scanErrors = [], seen = new Set();
  for (const f of all) {
    const rel = where(f).replaceAll('\\', '/');
    if (DRAWN.includes(rel)) continue;
    let found;
    // (a TypeScript module as it runs: its types blanked out, every line where it was)
    try { found = offenders(f.endsWith('.ts') ? strip(fs.readFileSync(f, 'utf8')) : fs.readFileSync(f, 'utf8')); } catch (e) { scanErrors.push(`${rel}: ${e.message}`); continue; }
    for (const e of found) if ((REVIEWED[rel] || []).includes(e.x)) seen.add(`${rel} ${e.x}`); else bad.push(`${rel}:${e.line} \${${e.x}}`);
  }
  ok(!scanErrors.length, `every module is read as JavaScript the check understands (${scanErrors.join('; ') || 'all'})`);
  ok(!bad.length, `every \${...} in an HTML template string is in esc(), or puts no project text there (${bad.slice(0, 12).join(', ') || 'none other'})`);
  const stale = Object.entries(REVIEWED).flatMap(([f, xs]) => xs.filter((x) => !seen.has(`${f} ${x}`)).map((x) => `${f} ${x}`));
  ok(!stale.length, `and every reviewed one is still there (${stale.join(', ') || 'all'})`);
}

// ------------------------------------------------------------------ zip
{
  const { zip, readProject, ZIP_JSON, ZIP_BIN } = await import('../src/io/projectFile.js');
  const { unpack } = await import('../src/io/save.js');
  const enc = (t) => new Blob([t]);
  const project = JSON.stringify(newProject({ clientId: 'unt008', user: 'Test' }, { name: 'Zipped' }).toJSON());
  const refused = async (blob) => { try { await readProject(blob); return null; } catch (e) { return e.message; } };
  // the central directory's entries of a ZIP, to change: [{ at (its offset), dv }]
  const directory = (bytes) => {
    const dv = new DataView(bytes.buffer), out = [];
    for (let i = 0; i + 46 <= bytes.length; i++) if (dv.getUint32(i, true) === 0x02014b50) out.push(i);
    return { dv, at: out };
  };

  // one ZIP made around a project opens; a ZIP in a ZIP in a ZIP is not read
  const once = await zip([{ name: 'p.json', blob: enc(project) }]);
  const twice = await zip([{ name: 'p.json', blob: once }]);
  const thrice = await zip([{ name: 'p.json', blob: twice }]);
  ok((await readProject(once))?.format && /ZIP in a ZIP/.test(await refused(thrice) || ''), `a project in one ZIP made around it opens; a ZIP in a ZIP without a project is not read (${await refused(thrice)})`);

  // two entries over the same bytes
  const two = new Uint8Array(await (await zip([{ name: ZIP_JSON, blob: enc(project) }, { name: 'other.json', blob: enc(project) }], { compress: false })).arrayBuffer());
  const d2 = directory(two);
  d2.dv.setUint32(d2.at[1] + 42, d2.dv.getUint32(d2.at[0] + 42, true), true); // the second entry's data is the first's
  const overlap = await refused(new Blob([two]));
  ok(/overlap/.test(overlap || ''), `entries over the same bytes make a damaged file (${overlap})`);

  // an entry that inflates to more than it says
  const big = new Uint8Array(await (await zip([{ name: ZIP_JSON, blob: enc(project + ' '.repeat(4 << 20)) }])).arrayBuffer());
  const d3 = directory(big);
  d3.dv.setUint32(d3.at[0] + 24, project.length, true); // says it is as long as the project alone
  const larger = await refused(new Blob([big]));
  ok(/larger than it says/.test(larger || ''), `an entry that unpacks to more than its directory says is not read past that (${larger})`);

  // from a .zip only the file asked for is unpacked (the other here cannot be)
  const mixed = new Uint8Array(await (await zip([{ name: 'model.ifc', blob: enc('ISO-10303-21;') }, { name: 'junk.bin', blob: enc('x'.repeat(5000)) }], { compress: false })).arrayBuffer());
  const d4 = directory(mixed);
  d4.dv.setUint16(d4.at[1] + 10, 8, true); // junk.bin says it is deflated, and is not
  const picked = await unpack(new File([mixed], 'model.zip'), ['.ifc']);
  ok(picked?.name === 'model.ifc' && await picked.text() === 'ISO-10303-21;', `from a .zip only the file asked for is unpacked (${picked?.name ?? 'none'})`);
  const both = new Uint8Array(await (await zip([{ name: 'a.ifc', blob: enc('ISO-10303-21;') }, { name: 'b.ifc', blob: enc('ISO-10303-21;') }], { compress: false })).arrayBuffer());
  const d5 = directory(both);
  d5.dv.setUint32(d5.at[1] + 42, d5.dv.getUint32(d5.at[0] + 42, true), true);
  ok(await unpack(new File([both], 'model.zip'), ['.ifc']) === null, 'and a .zip whose entries overlap is refused');

  // an IFC in a .ifczip that says it unpacks to more than any model packs into (a ZIP can say 4 GB)
  const { app } = await import('../src/ctx.js');
  const { FREE_UNPACKED, MOST_PACKED } = await import('../src/io/save.js');
  const text = `ISO-10303-21;\n${'#1=IFCCARTESIANPOINT((0.,0.,0.));\n'.repeat(1 << 16)}`;
  const told = [], ui = app.ui;
  app.ui = { toast: (msg) => told.push(msg) };
  try {
    const packedIfc = new Uint8Array(await (await zip([{ name: 'model.ifc', blob: enc(text) }])).arrayBuffer());
    const d6 = directory(packedIfc), packed = d6.dv.getUint32(d6.at[0] + 20, true);
    const plain = await unpack(new File([packedIfc], 'model.ifczip'), ['.ifc']);
    ok(text.length / packed > MOST_PACKED && plain && await plain.text() === text, `a file that packs ${Math.round(text.length / packed)} times but unpacks to less than ${FREE_UNPACKED >> 20} MB is unpacked`);
    d6.dv.setUint32(d6.at[0] + 24, 0xfffffff0, true); // says it unpacks to 4 GB
    ok(await unpack(new File([packedIfc], 'model.ifczip'), ['.ifc']) === null && /not opened: its model\.ifc says it unpacks from \d+ KB to 4096 MB/.test(told.at(-1) || ''),
      `one that says it unpacks to 4 GB from ${(packed / 1024).toFixed(1)} KB is not unpacked, and the user is told why (${told.at(-1)})`);
  } finally { app.ui = ui; }

  // geometry.bin's lists, checked before any is made
  const withGeometry = async (pos) => zip([
    { name: ZIP_JSON, blob: enc(JSON.stringify({ ...JSON.parse(project), elements: { g1: { id: 'g1', cat: 'generic', mesh: { pos }, place: { t: [0, 0, 0], r: 0 } } }, geometry: { entry: ZIP_BIN, bytes: 72, arrays: 1 } })) },
    { name: ZIP_BIN, blob: new Blob([new Float64Array(9)]) },
  ]);
  const fits = await readProject(await withGeometry({ $bin: 0, type: 'f64', offset: 0, length: 9 }));
  ok(fits.elements.g1.mesh.pos.length === 9, 'a list within geometry.bin reads back');
  for (const [pos, what] of [
    [{ $bin: 0, type: 'f64', offset: 0, length: 1e12 }, 'longer than geometry.bin'],
    [{ $bin: 0, type: 'f64', offset: 8, length: 9 }, 'past its end'],
    [{ $bin: 0, type: 'constructor', offset: 0, length: 9 }, 'of a kind of number there is not'],
    [{ $bin: 0, type: 'f64', offset: -8, length: 1 }, 'before its start'],
  ]) {
    const why = await refused(await withGeometry(pos));
    ok(/geometry (is not where it says|runs past the geometry)/.test(why || ''), `a list ${what} is refused before it is made (${why})`);
  }
  const twoLists = await zip([
    { name: ZIP_JSON, blob: enc(JSON.stringify({ ...JSON.parse(project), elements: { g1: { id: 'g1', cat: 'generic', mesh: { pos: { $bin: 0, type: 'f64', offset: 0, length: 9 } }, place: { t: [0, 0, 0], r: 0 } }, g2: { id: 'g2', cat: 'generic', mesh: { pos: { $bin: 1, type: 'f64', offset: 0, length: 9 } }, place: { t: [0, 0, 0], r: 0 } } }, geometry: { entry: ZIP_BIN } })) },
    { name: ZIP_BIN, blob: new Blob([new Float64Array(9)]) },
  ]);
  const shared = await refused(twoLists);
  ok(/not where it says/.test(shared || ''), `and two lists over the same bytes are refused (${shared})`);
}

// ------------------------------------------------------------------ policy
{
  const page = fs.readFileSync(locate('index.html'), 'utf8');
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page)?.[1] || '';
  const hashes = [...page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  const script = / script-src ([^;]*)/.exec(policy)?.[1].split(' ') || [];
  ok(policy && hashes.length === 2 && hashes.every((h) => script.includes(h)) && script.filter((x) => x.startsWith("'sha256-")).length === hashes.length && !script.includes("'unsafe-inline'") && !script.includes("'unsafe-eval'"),
    `index.html has a Content Security Policy that names its ${hashes.length} scripts by their hashes, allows no other script written in a page, and no code made from text`);
  ok(["default-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "connect-src 'self'", "img-src 'self' data: blob:"].every((d) => policy.includes(d)), 'and loads, connects and sends forms to the app\'s own files only');

  const require = createRequire(import.meta.url);
  let chromium = null;
  try { ({ chromium } = require('playwright')); } catch { /* not installed */ }
  const python = ['python3', 'python'].find((x) => spawnSync(x, ['--version']).status === 0);
  if (!chromium || !python) console.log(`SKIP the policy in a browser (${!chromium ? 'Playwright is not installed' : 'Python 3 is not installed'})`);
  else {
    const port = await new Promise((resolve) => { const sv = net.createServer(); sv.listen(0, '127.0.0.1', () => { const { port: p } = sv.address(); sv.close(() => resolve(p)); }); });
    const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: root, stdio: 'ignore' });
    process.on('exit', () => server.kill()); // (however the test ends: a failure, an error, a browser that does not start)
    const base = `http://127.0.0.1:${port}`;
    const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
    for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
    // the policy is a header too, on every file: the workers that read files (pdf.js, web-ifc) are answers of
    // their own, which a meta tag does not reach, and only a header can say who may frame the page (no one)
    const want = `${policy}; frame-ancestors 'none'`;
    const sent = await Promise.all(['index.html', 'plugins/io-ifc-import/probe-worker.js', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/web-ifc/web-ifc.wasm'].map(async (f) => {
      const r = await fetch(`${base}/${f}`);
      return [f, r.status, r.headers.get('content-security-policy')];
    }));
    ok(sent.every(([, status, csp]) => status === 200 && csp === want), `serve.py sends the page's policy as a header on every file, the workers that read files included, with frame-ancestors 'none' (${sent.map(([f, status, csp]) => `${f}: ${status} ${csp === want ? 'the policy' : csp}`).join('; ')})`);
    const browser = pageCoverage(await chromium.launch());
    try {
      const tab = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
      const refused = [], errors = [];
      tab.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) refused.push(m.text().slice(0, 160)); });
      tab.on('pageerror', (e) => errors.push(e.message));
      await tab.route((url) => !url.href.startsWith(base), (route) => route.abort());
      await tab.goto(`${base}/index.html?nostart`);
      await tab.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
      // an IFC file read on the page and in the background (web-ifc's WebAssembly, its workers); a PDF
      // read, drawn and its lines taken (pdf.js, its worker and fonts); a 3D view; a view printed
      const pdf = (() => {
        const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
        const content = 'BT /F1 12 Tf 20 150 Td (Plan A) Tj ET 20 20 m 180 120 l S';
        objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
        let out = '%PDF-1.4\n';
        const at = objs.map((o, i) => { const x = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return x; });
        const xref = out.length;
        out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
        return out;
      })();
      const done = await tab.evaluate(async ([base, ifcText, pdfText]) => {
        const out = {};
        const { newProject } = await import(`${base}/src/model/template.js`);
        const { importIFC } = await import(`${base}/plugins/io-ifc-import/ifcImport.js`);
        const d = newProject({ clientId: 'csp001', user: 'Test' }, { name: 'In', levels: [] });
        out.ifc = Object.values((await importIFC(new TextEncoder().encode(ifcText), d)).created).reduce((a, b) => a + b, 0);
        const { probeIFC } = await import(`${base}/plugins/io-ifc-import/probe.js`);
        out.probe = (await probeIFC(new TextEncoder().encode(ifcText), { limit: 30000 }).done).meshes;
        const P = await import(`${base}/plugins/io-pdf-import/pdfjs.js`);
        const doc = await P.openBytes(new TextEncoder().encode(pdfText));
        const pg = await doc.getPage(1);
        const vp = pg.getViewport({ scale: 2 });
        const c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height;
        await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        out.text = (await pg.getTextContent()).items.map((x) => x.str).join('');
        const { extractSegments } = await import(`${base}/plugins/io-pdf-import/vectors.js`);
        out.lines = (await extractSegments(await P.loadPdfjs(), pg)).n;
        await window.opencubeApp.commands.run('view3d');
        await new Promise((r) => setTimeout(r, 1500));
        out.view3d = window.opencubeApp.ui.activeView?.kind;
        const plan = [...window.opencubeApp.doc.c.views.values()].find((v) => v.kind === 'plan');
        const { printView } = await import(`${base}/plugins/print-view/print.js`);
        printView(plan.id); // (the dialog does not open headless; the page is written and its picture loaded)
        for (let i = 0; i < 100 && !document.querySelector('iframe')?.contentDocument?.images[0]?.complete; i++) await new Promise((r) => setTimeout(r, 100));
        out.printed = !!document.querySelector('iframe')?.contentDocument?.images[0]?.naturalWidth;
        return out;
      }, [base, ifcArc, pdf]);
      ok(done.ifc > 0 && done.probe > 0 && done.text === 'Plan A' && done.lines > 0 && done.view3d === '3d' && done.printed && !refused.length && !errors.length,
        `under the policy, IFC import (${done.ifc} made, ${done.probe} read in the background), a PDF read and drawn ("${done.text}", ${done.lines} lines), a 3D view and printing (${done.printed ? 'a page' : 'nothing'}) break no rule (${refused.concat(errors).join('; ') || 'none'})`);
      // an IFC file whose curved wall is trimmed far past a turn opens on the page and in the background
      // as it does under Node, with the wall trimmed at that angle within a turn (the page's web-ifc is a
      // build of its own, which refuses some lines the Node build writes)
      const importOnPage = (files, page = tab) => page.evaluate(async ([base, files]) => {
        const { newProject } = await import(`${base}/src/model/template.js`);
        const { importIFC } = await import(`${base}/plugins/io-ifc-import/ifcImport.js`);
        const { probeIFC } = await import(`${base}/plugins/io-ifc-import/probe.js`);
        const out = [];
        for (const text of files) {
          const r = { wall: '', meshes: 0, error: '' };
          const t0 = performance.now();
          try {
            const d = newProject({ clientId: 'csp002', user: 'Test' }, { name: 'In', levels: [] });
            await importIFC(new TextEncoder().encode(text), d);
            r.wall = d.byCat('wall').map((w) => [...w.a, ...w.b, w.bulge || 0].map((v) => Math.round(v)).join(' ')).join();
            r.meshes = (await probeIFC(new TextEncoder().encode(text), { limit: 30000 }).done).meshes;
          } catch (e) { r.error = String(e?.message || e); }
          r.ms = Math.round(performance.now() - t0);
          out.push(r);
        }
        return out;
      }, [base, files]);
      const far = await importOnPage([trims(String(1e300 % (Math.PI * 2)), '0.'), trims('1.E300', '0.'), trims('0.', '1.E300'), trims('-1.E300', '1.E300'), trims('20000.', '0.')]);
      ok(far.every((r) => !r.error && r.wall && r.meshes > 0 && r.ms < 20000) && far[1].wall === far[0].wall,
        `on the page, an IFC file whose curved wall is trimmed at 1e300 or 20000 imports, and is read in the background, as under Node (${far.map((r) => r.error || `${r.wall}, ${r.ms} ms`).join(' / ')})`);
      // and the crafted ones: an angle far past a turn only in the file's angle unit, a point inside a trim list
      // (in a page of their own: a file the page cannot finish holds that page, and past 30 seconds that is a
      // failure, not a wait)
      const side = await (await browser.newContext()).newPage();
      await side.goto(`${base}/index.html`);
      const craftedOnPage = await Promise.race([importOnPage(Object.values(CRAFTED), side), new Promise((r) => setTimeout(() => r(null), 30000))]);
      await side.close().catch(() => {});
      ok(!!craftedOnPage && craftedOnPage.every((r) => !r.error && r.ms < 20000),
        `on the page, the crafted IFC files import and are read in the background at once (${craftedOnPage ? Object.keys(CRAFTED).map((k, i) => `${k}: ${craftedOnPage[i].error || `${craftedOnPage[i].ms} ms`}`).join(', ') : 'the page was still importing them after 30 s'})`);
      // no other page can show the app in a frame
      const framer = await (await browser.newContext()).newPage();
      const framing = [];
      framer.on('console', (m) => { if (/frame-ancestors|Refused to (display|frame)/i.test(m.text())) framing.push(m.text()); });
      await framer.setContent(`<iframe src="${base}/index.html" width="400" height="300"></iframe>`);
      await framer.waitForTimeout(1500);
      const framed = await Promise.all(framer.frames().slice(1).map((f) => f.evaluate(() => !!document.getElementById('app')).catch(() => false)));
      ok(!framed.some(Boolean) && framing.length > 0, `and another page cannot show the app in a frame (${framing[0]?.slice(0, 120) || 'not refused'})`);
      // what the policy is for: a handler or a style written into the page by a project does not run or fetch
      const blocked = await tab.evaluate(async () => {
        document.body.insertAdjacentHTML('beforeend', '<img src="favicon-none.png" onerror="window.ranHandler = 1"><div style="background-image:url(https://example.invalid/x.png);width:9px;height:9px"></div>');
        let fetched = false;
        try { await fetch('https://example.invalid/x'); fetched = true; } catch { /* refused */ }
        await new Promise((r) => setTimeout(r, 800));
        return { ran: !!window.ranHandler, fetched };
      });
      const kinds = refused.join(' ');
      ok(!blocked.ran && !blocked.fetched && /script-src/.test(kinds) && /img-src/.test(kinds) && /connect-src/.test(kinds),
        `and a handler written into the page does not run, and an image or a request outside is refused (${refused.length} refused)`);
    } finally {
      await browser.close();
      server.kill();
    }
  }
}

console.log('');
process.exit(fails ? 1 : 0);
