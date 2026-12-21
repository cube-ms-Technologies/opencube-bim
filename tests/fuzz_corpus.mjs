// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The crafted files the fuzzer found, read again each run, and what each was stopped by: node tests/fuzz_corpus.mjs
//
//   the corpus      each file in tests/fixtures/fuzz/ read as tools/fuzz.mjs --replay reads it, with its time
//                   and memory limits: opened, or refused with a reason, never a hang, a crash or a file that
//                   opens and then cannot be drawn, worked out or saved
//                   (strict: a TypeError or ReferenceError fails it, as in CI)
//   the workflow    every fuzzing run of .github/workflows/fuzz.yml is strict
//   one process     39 IFC cases in a row, one of them refused only once web-ifc has taken a gigabyte, end in one
//                   process: web-ifc's memory is given back after each, as the app gives it back after an import
//   the good files  the projects the cases are made from hold an object definition, a terrain and a
//                   curtain wall, and the IFC file a trimmed curve
//   the cases       a case is made from its seed and number alone, the same each time
//   what stopped each, checked here on its own:
//     grid loops            an index that is not a safe integer is not walked (x++ at 1e297 never moves)
//     wall layers           a layer of -1e300 or 1e300 mm is held to 0..10 m, a sane one kept as it is
//     dimensions            references that are null, missing or have no point give a dimension, not a throw
//     DXF                   entities at no finite place are left out and said; a profile of more than
//                           5,000 entities is refused, not drawn in memory that grows with its square
//     IFC                   what web-ifc throws (a stack that runs out, a value that is not an Error) is an
//                           Error with a reason a user reads; a text longer than the file, which web-ifc
//                           reads past a damaged entity's end, refuses the file
//     plans                 an element whose drawing throws, or draws at no place, is left out and listed as
//                           failed, and the rest of the plan is drawn
//     views                 a view's hidden list that is not a list hides nothing
//     sections              a pass that throws is left out of the section, and the section drawn
//     wording               "an openCUBE project", not "a openCUBE project"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// ------------------------------------------------------------------ the corpus
{
  const { replay, kindOf } = await import('../tools/fuzz.mjs');
  const dir = path.join(ROOT, 'tests', 'fixtures', 'fuzz');
  const files = fs.readdirSync(dir, { recursive: true }).map((n) => path.join(dir, n)).filter((f) => fs.statSync(f).isFile());
  const kinds = new Set(files.map(kindOf).filter(Boolean));
  ok(files.every((f) => kindOf(f) || f.endsWith('.md')), `each file in the corpus is a kind the fuzzer reads (${files.length} files)`);
  ok(['project', 'ifc', 'dxf'].every((k) => kinds.has(k)), `the corpus has projects, IFC files and DXF drawings (${[...kinds].join(', ')})`);
  const failed = await replay({ replay: [dir], strict: true });
  ok(failed === 0, `every crafted file in the corpus opens or is refused with a reason, a TypeError or ReferenceError none (${failed} failed)`);
}

// ------------------------------------------------------------------ one process
{
  const { runJob, LIMIT_S } = await import('../tools/fuzz.mjs');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuzz-cases-'));
  const { ends, stopped } = await runJob({ target: 'ifc', seed: 3011602452, from: 1350, to: 1389, dir }, { strict: true, limitS: LIMIT_S.ifc });
  ok(!stopped && ends.length === 39 && ends.every((e) => !e.finding), `39 IFC cases in a row are read in one process, which gives back what each took (${ends.length} read; ${stopped ? `case ${stopped.i} ${stopped.why}` : 'none stopped it'})`);
  fs.rmSync(dir, { recursive: true, force: true });
}

// ------------------------------------------------------------------ the workflow and the good files
// every fuzzing run in CI fails on a TypeError or ReferenceError (--strict), and the good files the cases
// are made from hold what only the hand-written tests reached before: an object definition (sketched
// forms), a terrain, a curtain wall and, in the IFC file, a trimmed curve
{
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'fuzz.yml'), 'utf8');
  const runs = yml.split('\n').filter((l) => /node tools\/fuzz\.mjs/.test(l));
  ok(runs.length >= 2 && runs.every((l) => /--strict\b/.test(l)), `every fuzzing run in .github/workflows/fuzz.yml is strict (${runs.length} runs)`);
  const os = await import('node:os');
  const { spawnSync } = await import('node:child_process');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'fuzz-seeds-'));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'fuzz.mjs'), '--seeds', out, '--targets', 'project,ifc'], { encoding: 'utf8' });
  const read = (n) => { try { return fs.readFileSync(path.join(out, n), 'utf8'); } catch { return ''; } };
  const has = (n) => { const j = read(n) ? JSON.parse(read(n)) : {}, els = Object.values(j.elements || {});
    return { family: Object.values(j.families || {}).some((f) => f.solids?.some((s) => s.loops)), topo: els.some((e) => e.cat === 'topo'), curtain: els.some((e) => j.types?.[e.typeId]?.curtain) }; };
  const small = has('project-seed-file0.json'), big = has('project-seed-file1.json');
  ok(r.status === 0 && [small, big].every((s) => s.family && s.topo && s.curtain), `the good projects hold an object definition, a terrain and a curtain wall (${JSON.stringify([small, big])})`);
  ok(/IFCTRIMMEDCURVE\(/.test(read('ifc-seed-file0.ifc')), 'and the good IFC file a trimmed curve');
  fs.rmSync(out, { recursive: true, force: true });
}

// ------------------------------------------------------------------ the cases
{
  const M = await import('../tools/fuzz-mutate.mjs');
  const text = JSON.stringify({ format: 'x', elements: [{ id: 'a', a: [0, 0], b: [5000, 0], n: 3, s: 'w' }, { id: 'b', refs: [{ p: [1, 2] }] }] });
  const ifc = "ISO-10303-21;\nDATA;\n#1=IFCCARTESIANPOINT((0.,0.,0.));\n#2=IFCDIRECTION((1.,0.,0.));\n#3=IFCAXIS2PLACEMENT3D(#1,$,#2);\nENDSEC;\nEND-ISO-10303-21;\n";
  const dxf = '0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n100\n21\n0\n0\nENDSEC\n0\nEOF\n';
  const twice = (f) => { const a = [], b = []; for (let i = 0; i < 40; i++) { a.push(f(M.caseRng(7, i))); b.push(f(M.caseRng(7, i))); } return [a, b]; };
  for (const [name, f] of [['project', (r) => M.mutateProject(text, r)], ['IFC', (r) => M.mutateIfc(ifc, r)], ['DXF', (r) => M.mutateDxf(dxf, r)]]) {
    const [a, b] = twice(f);
    ok(JSON.stringify(a) === JSON.stringify(b) && new Set(a).size > 20, `the ${name} cases of a seed are the same each time, and differ from one another (${new Set(a).size} of 40 differ)`);
  }
  ok(M.jsonText({ x: Infinity, y: [-Infinity] }) === '{"x":1e400,"y":[-1e400]}', 'a value too large is written as JSON writes no number: 1e400');
}

// ------------------------------------------------------------------ what stopped each
await import('./harness.mjs');
const G = await import('../src/core/geom.js');
const C = await import('../src/core/clip.js');
const { typeLayers, layerThk, MOST_LAYER, Regen } = await import('../src/geometry/regen.js');
const { newProject } = await import('../src/model/template.js');
const { buildPlan, elementShown } = await import('../src/views/display.js');
const { planDisplay } = await import('../src/kernel/api.js');
const { parseDXF } = await import('../src/io/dxf.js');
const { aApp, APP_NAME } = await import('../src/ui/brand.js');

{
  ok(G.walkable(0, 5, -3) && !G.walkable(0, 1e297) && !G.walkable(NaN) && !G.walkable(2.5), 'grid loops: whole numbers are walked, 1e297, NaN and 2.5 are not');
  const far = [[[1e300, 0], [1e300 + 1, 0], [1e300, 1]], [[-1e300, 0], [-1e300, 5], [0, 0]]];
  const t = performance.now();
  const out = C.sharePoints(far);
  ok(out.length === 2 && performance.now() - t < 2000, `points 1e300 mm away are shared at once (${Math.round(performance.now() - t)} ms)`);
}
{
  const t = { layers: [{ thk: -1e300, core: true }, { thk: 1e300 }, { thk: 120 }, { thk: NaN }] };
  const L = typeLayers(t);
  ok(L.map((l) => l.thk).join() === `0,${MOST_LAYER},120,0`, `wall layers: -1e300, 1e300, 120 and NaN mm are held to ${L.map((l) => l.thk).join(', ')}`);
  const sane = { layers: [{ thk: 100, core: true }, { thk: 15 }] };
  ok(typeLayers(sane) === sane.layers && layerThk('x', 7) === 7, 'a type whose layers are sane keeps its own list, and a thickness that is not a number takes the fallback');
}
{
  const { dimLayout } = await import('../plugins/annotate-dimensions/layout.js');
  const doc = newProject({ clientId: 'fuzzc0', user: 'Tester' });
  const regen = new Regen(doc);
  const dims = [
    { refs: [null, { p: [1000, 0] }], off: [0, 500] },
    { off: [0, 500] },
    { refs: [{ p: [0, 0] }, { p: [1000, 0] }], off: null, D: [0, 0] },
    { refs: [{}, { p: 'here' }], D: 'x' },
  ];
  let threw = null, totals = [];
  for (const d of dims) { try { const l = dimLayout(doc, regen, { id: 'd', cat: 'dimension', ...d }); totals.push(l.total); } catch (e) { threw = e; } }
  ok(!threw && totals.every(Number.isFinite), `dimensions: references null, missing or with no point give a layout${threw ? ` (threw ${threw.message})` : ` (totals ${totals.join(', ')})`}`);
}
{
  const block = (body) => `0\nSECTION\n2\nENTITIES\n${body}0\nENDSEC\n0\nEOF\n`;
  const line = (x) => `0\nLINE\n8\n0\n10\n${x}\n20\n0\n11\n${x}\n21\n100\n`;
  // (a number past the largest is read as 0; only an insert scaled past it puts its lines nowhere)
  const blocks = `0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n8\n0\n2\nB\n70\n0\n10\n0\n20\n0\n${line('1e300')}0\nENDBLK\n0\nENDSEC\n`;
  const insert = (s) => `0\nINSERT\n8\n0\n2\nB\n10\n0\n20\n0\n41\n${s}\n42\n${s}\n`;
  const r = parseDXF(blocks + block(line('0') + line('1e400') + insert('1e300') + insert('1e-300')));
  ok(r.entities.length === 3 && r.warnings.some((w) => /1 entities at no finite place/.test(w)), `DXF: a line an insert scales past the largest number is left out and said (${r.entities.length} kept; ${r.warnings.find((w) => /finite/.test(w))})`);
  const { shapeFromDXF, PROFILE_MOST_ENTITIES } = await import('../plugins/profiles/profiles.js');
  const many = block(Array.from({ length: PROFILE_MOST_ENTITIES + 1 }, (_, i) => line(String(i))).join(''));
  const t = performance.now();
  const s = shapeFromDXF(many);
  ok(typeof s.error === 'string' && /more than 5,000/.test(s.error) && performance.now() - t < 5000, `a profile of ${PROFILE_MOST_ENTITIES + 1} entities is refused at once (${Math.round(performance.now() - t)} ms)`);
}
{
  const { readFailure } = await import('../plugins/io-ifc-import/ifcImport.js');
  const deep = readFailure(new RangeError('Maximum call stack size exceeded'));
  const odd = readFailure(12345);
  const cpp = readFailure(new Error('bad header'), true);
  const own = new Error('The file is empty.');
  ok(deep instanceof Error && /more deeply than web-ifc can follow/.test(deep.message), `IFC: a stack that runs out is said as such (${deep.message})`);
  ok(odd instanceof Error && /could not work out/.test(odd.message), `IFC: a value thrown that is not an Error becomes one with a reason (${odd.message})`);
  ok(/could not be read as IFC \(bad header\)/.test(cpp.message) && readFailure(own) === own, 'IFC: a file web-ifc cannot open says why, and the importer\'s own errors pass as they are');
}
{
  // (the same small file twice, the second time with a web-ifc that gives a storey's name as it gives a damaged one)
  const { importIFC, loadWebIFC } = await import('../plugins/io-ifc-import/ifcImport.js');
  const file = new TextEncoder().encode(`ISO-10303-21;
HEADER;FILE_DESCRIPTION((''),'2;1');FILE_NAME('','',(''),(''),'','','');FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('0000000000000000000001',$,'P',$,$,$,$,$,#2);
#4=IFCBUILDINGSTOREY('0000000000000000000002',$,'Attic',$,$,$,$,$,.ELEMENT.,9000.);
ENDSEC;
END-ISO-10303-21;
`);
  const { api, W } = await loadWebIFC();
  const read = async (length) => {
    const damaged = new Proxy(api, { get(t, k) {
      const f = t[k];
      if (typeof f !== 'function') return f;
      return (...args) => {
        const line = f.apply(t, args);
        if (k === 'GetLine' && length && line?.type === W.IFCBUILDINGSTOREY) line.Name = { type: 1, value: 'x'.repeat(length) };
        return line;
      };
    } });
    const doc = newProject({ clientId: 'fuzzc2', user: 'Tester' });
    try { await importIFC(file, doc, { api: damaged, W }); return doc.levels().map((l) => l.name); } catch (e) { return e; }
  };
  const good = await read(0), long = await read(file.length), past = await read(file.length + 1);
  ok(Array.isArray(good) && good.includes('Attic') && Array.isArray(long), `IFC: a text no longer than the file is read (${Array.isArray(good) ? good.join(', ') : good.message})`);
  ok(past instanceof Error && /a text in it is damaged/.test(past.message), `IFC: a text longer than the whole file refuses the file (${past.message ?? 'it was read'})`);
}
{
  const doc = newProject({ clientId: 'fuzzc1', user: 'Tester' });
  const L1 = doc.levels()[0].id;
  let a, b, c;
  doc.run('t', () => {
    a = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: [0, 0], b: [5000, 0], baseLevel: L1, topLevel: doc.levels()[1].id, loc: 'center' }).id;
    b = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: [0, 3000], b: [5000, 3000], baseLevel: L1, topLevel: doc.levels()[1].id, loc: 'center' }).id;
    c = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: [0, 6000], b: [5000, 6000], baseLevel: L1, topLevel: doc.levels()[1].id, loc: 'center' }).id;
  });
  const MARK = 'fuzz-corpus-mark';
  const off = planDisplay.register('fuzzCorpusCheck', { order: 999, elements: [{ cats: ['wall'], draw(ctx, el) {
    ctx.push({ t: 'text', p: [0, 0], text: MARK, size: 100 });
    if (el.id === a) throw new Error('a part that throws');
    if (el.id === b) ctx.push({ t: 'line', a: [0, NaN], b: [1, 1] });
  } }] });
  const regen = new Regen(doc);
  const view = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1);
  let plan, threw = null;
  try { plan = buildPlan(doc, regen, view); } catch (e) { threw = e; }
  const marks = plan ? plan.items.filter((it) => it.text === MARK).length : 0;
  ok(!threw && marks === 2, `plans: the wall whose drawing throws draws nothing, the other two are drawn (${threw ? threw.message : `${marks} of 3`})`);
  ok(/in plan: a part that throws/.test(regen.failures.get(a) || '') && /have no place/.test(regen.failures.get(b) || '') && !regen.failures.has(c),
    `plans: what failed is the element's, listed as Model Checks lists it (${regen.failures.get(a)}; ${regen.failures.get(b)})`);
  ok(plan?.items.every((it) => it.t !== 'line' || (Number.isFinite(it.a[1]) && Number.isFinite(it.b[1]))), 'plans: a line drawn at no place is left out');
  off();
  ok(elementShown({ hidden: 'not a list' }, { id: a, cat: 'wall' }) !== false, 'views: a hidden list that is not a list hides nothing');
}
{
  const src = fs.readFileSync(path.join(ROOT, 'plugins', 'views-sections', 'sectionView.ts'), 'utf8');
  ok(/partFailed\(`its \$\{p\.key\} could not be drawn`/.test(src), 'sections: each pass is drawn on its own, and one that fails is said and left out');
  ok(aApp() === `${/^[aeiou]/i.test(APP_NAME) ? 'an' : 'a'} ${APP_NAME}` && aApp().startsWith('an ') === /^[aeiou]/i.test(APP_NAME), `wording: "${aApp()} project"`);
}

process.exit(fails ? 1 : 0);
