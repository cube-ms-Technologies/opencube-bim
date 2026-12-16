// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Opening a project in steps (src/io/openProject.js): how much memory a file will need and whether
// it fits the tab; the geometry worked out in slices that Cancel and a memory limit stop; the whole open
// giving a model and its geometry ready to show; and the marker that tells the next start a tab stopped
// while opening (and not when another tab is still opening).
//   node tests/open_project.mjs
import './harness.mjs';

const O = await import('../src/io/openProject.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { Regen } = await import('../src/geometry/regen.js');
const { packProject, readProject } = await import('../src/io/projectFile.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const MB = 1048576;
const id = { clientId: 'opn01', user: 'Test' };

// ---------------------------------------------------------------- how much it needs, and whether it fits
ok(O.estimateNeed({ text: 49 * MB, bin: 103 * MB, zip: true }) > 450 * MB && O.estimateNeed({ text: 49 * MB, bin: 103 * MB, zip: true }) < 700 * MB, 'a 49 MB project with 103 MB of geometry needs about 550 MB');
ok(O.estimateNeed({ text: 259 * MB }) > 700 * MB, 'a 259 MB plain-text project needs about 780 MB (measured 740 MB)');
const tab = { used: 300 * MB, limit: 4096 * MB };
ok(O.fitOf(400 * MB, tab).level === 'ok', 'it fits a tab with 3.7 GB free');
ok(O.fitOf(2500 * MB, tab).level === 'tight', '2.5 GB is a lot for it (tight)');
ok(O.fitOf(3500 * MB, tab).level === 'too-big', '3.5 GB is too big for it');
ok(O.fitOf(400 * MB, null, undefined).level === 'ok' && O.fitOf(2048 * MB, null, undefined).level === 'tight', 'where the browser does not say, only very large projects are called tight');
ok(O.fitOf(1800 * MB, tab, 4).level === 'tight' && O.fitOf(1500 * MB, tab, 4).level === 'ok', 'a computer that says it has 4 GB makes 1.8 GB tight (1.5 GB is fine)');
let threw = null;
try { O.checkMemory('testing', { used: 950 * MB, limit: 1000 * MB }); } catch (e) { threw = e; }
ok(threw instanceof O.OpenStopped && threw.why === 'memory' && /ran short of memory while testing/.test(threw.message), 'past 90% of the tab\'s memory the open stops, saying why');
ok((() => { try { O.checkMemory('x', { used: 500, limit: 1000 }); return true; } catch { return false; } })(), 'below it, it goes on');
ok(!O.staged(O.fitOf(3 * MB, tab)) && O.staged(O.fitOf(40 * MB, tab)) && O.staged(O.fitOf(2500 * MB, tab)), 'a small project opens at once, as always; a large one in steps');

// ---------------------------------------------------------------- in slices: Cancel and memory stop it
const items = Array.from({ length: 4000 }, (_, i) => i);
let n = 0, steps = 0;
await O.sliced(items, () => { n++; for (let k = 0; k < 2e4; k++); }, { budget: 2, onProgress: () => steps++ });
ok(n === 4000 && steps > 3, `sliced: all ${n} done, in ${steps} slices with the page given a turn in between`);
const ctl = new AbortController();
n = 0;
threw = null;
setTimeout(() => ctl.abort(), 5);
try { await O.sliced(items, () => { n++; for (let k = 0; k < 2e5; k++); }, { budget: 1, signal: ctl.signal }); } catch (e) { threw = e; }
ok(threw?.why === 'cancel' && n < 4000, `Cancel stops it part way (${n} of 4000)`);
const realMem = Object.getOwnPropertyDescriptor(performance, 'memory');
Object.defineProperty(performance, 'memory', { configurable: true, get: () => ({ usedJSHeapSize: 960 * MB, jsHeapSizeLimit: 1000 * MB }) });
threw = null;
try { await O.sliced(items, () => { for (let k = 0; k < 2e5; k++); }, { budget: 1, doing: 'testing' }); } catch (e) { threw = e; }
ok(threw?.why === 'memory', 'a tab near its memory limit stops it');
if (realMem) Object.defineProperty(performance, 'memory', realMem); else delete performance.memory;

// ---------------------------------------------------------------- the whole open
const sample = buildSampleProject(id);
const blob = await packProject(sample.toJSON());
const said = new Set();
const res = await O.buildProject({
  read: () => readProject(blob, { onProgress: (t) => said.add(t) }),
  identity: id, counter: 500,
  report: (t) => said.add(t.replace(/ of [\d,]+ elements/, ' of N elements')),
});
const walls = res.doc.byCat('wall');
ok(res.doc.c.elements.size === sample.c.elements.size, `the model is built (${res.doc.c.elements.size} elements)`);
ok(walls.length && walls.every((w) => res.regen.cache.has(w.id)) && res.regen.counter > 500, 'its geometry is worked out before it is shown (and revisions count on from the open project\'s)');
const fresh = new Regen(res.doc);
ok(walls.every((w) => JSON.stringify(fresh.get(w.id)?.plan) === JSON.stringify(res.regen.get(w.id)?.plan)), 'the same geometry as working it out at once');
ok([...said].some((t) => /Building the model/.test(t)) && [...said].some((t) => /Working out the geometry/.test(t)), `each step is reported (${[...said].join(' > ')})`);
threw = null;
try { await O.buildProject({ read: async () => ({ hello: 1 }), identity: id }); } catch (e) { threw = e; }
ok(threw?.why === 'format' && /not a project/.test(threw.message), `a file that is not a project is refused ("${threw?.message}")`);
let prepared = null;
const plain = await O.buildProject({ read: async () => sample.toJSON(), identity: id, geometry: false, prepare: (d) => { prepared = d; } });
ok(plain.regen === null && prepared === plain.doc, 'what plugins keep beside the records is read into the model before it is shown; geometry can be left for the views');
threw = null;
try { await O.buildProject({ read: async () => { throw new DOMException('x', 'AbortError'); }, identity: id }); } catch (e) { threw = e; }
ok(threw?.why === 'cancel', 'Cancel while reading is a cancel, not an error');

// ---------------------------------------------------------------- the marker
const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k), key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; } };
const held = new Set();
Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: { request: (name, fn) => { held.add(name); return fn().then(() => held.delete(name)); }, query: async () => ({ held: [...held].map((name) => ({ name })) }) } });
const m1 = O.openingMark.begin({ name: 'big.ifc' });
ok((await O.openingMark.stopped()).length === 0, 'an open under way (its lock held) is not taken for a stopped tab');
m1.update({ autosave: 'autosave:p123' });
held.clear(); // the tab stopped: the browser lets go of its locks
const st = await O.openingMark.stopped();
ok(st.length === 1 && st[0].name === 'big.ifc' && st[0].autosave === 'autosave:p123', 'a marker whose lock nobody holds is a tab that stopped while opening (with the project it was opening)');
ok((await O.openingMark.stopped()).length === 0, 'and it is told once');
const m2 = O.openingMark.begin({ name: 'ok.ifc' });
m2.end();
await new Promise((r) => setTimeout(r, 0));
ok((await O.openingMark.stopped()).length === 0 && !held.size, 'an open that finished leaves nothing behind');

console.log(fails ? `\n${fails} check(s) failed` : '\nAll open checks passed');
process.exit(fails ? 1 : 0);
