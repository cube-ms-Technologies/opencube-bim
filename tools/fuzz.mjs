// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Crafted files, read with time and memory limits: node tools/fuzz.mjs [options]
//
// Each case is a good file the app made (a project, a ZIP, an IFC file, a DXF drawing) changed in the
// way its reader reads it (tools/fuzz-mutate.mjs), then read as the app reads it, in a process of its
// own (tools/fuzz-child.mjs). A case fails when it runs past its time, when the process grows past its
// memory or stops, or when the reader gives way where it should have said why it cannot read the file:
// a stack that runs out, a value thrown that is not an Error, or a file that opens and then cannot be
// drawn, worked out or saved. A failing case's file is kept in the output folder, with what happened.
// A case is made from its number and the seed alone, so a run started from the same seed makes the
// same cases, and --case makes one again.
//
//   --targets project,zip,ifc,dxf   the kinds of file (all four by default)
//   --seed N                        the seed (1 by default; the scheduled run picks one and says it)
//   --cases N                       cases of each kind (200 by default), or
//   --seconds S                     as many cases of each kind as S seconds allow
//   --out DIR                       where failing cases are kept (tests/out/fuzz)
//   --strict                        a TypeError or ReferenceError fails a case too
//   --case I --target T --write F   write case I of kind T (from --seed) to F, to read it again
//   --seeds DIR                     write the good files the cases are made from to DIR
//   --replay PATH...                read these files (a folder: each file in it, its kind from its
//                                   extension, under .gz packed) instead of making cases: the cases kept in
//                                   tests/fixtures/fuzz/, which tests/fuzz_corpus.mjs reads each run
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const EXT = { project: 'json', zip: 'zip', ifc: 'ifc', dxf: 'dxf' };
const KIND = Object.fromEntries(Object.entries(EXT).map(([k, e]) => [e, k]));
// how long a case may take, in seconds: an IFC file's reader starts web-ifc's WebAssembly and works out
// its geometry; the others are JavaScript. (Each is many times what the slowest good file takes on a CI runner.)
export const LIMIT_S = { project: 20, zip: 20, ifc: 40, dxf: 15 };
export const HEAP_MB = 1024, RSS_MB = 2560;

// ------------------------------------------------------------------ the process a run's cases go in
function child(strict) {
  const overlay = pathToFileURL(path.join(ROOT, 'tools', 'overlay.mjs')).href;
  const env = { ...process.env, NODE_OPTIONS: `--import=${overlay} --disable-warning=ExperimentalWarning --max-old-space-size=${HEAP_MB}` };
  return spawn(process.execPath, [path.join(ROOT, 'tools', 'fuzz-child.mjs'), ...(strict ? ['--strict'] : [])], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
}
// what the process holds in memory, where the system says (Linux)
const rssMB = (pid) => { try { return +/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))[1] / 1024; } catch { return 0; } };

/**
 * Runs `job` in a process and watches each case: resolves { ends: [{ i, outcome?, note?, finding?, message?, ms }],
 * stopped: { i, why } | null, next } where `stopped` is the case that ran out of time or memory or took the
 * process down (the cases after it are left for another process).
 */
export function runJob(job, { strict = false, limitS }) {
  return new Promise((resolve) => {
    const p = child(strict);
    const ends = [];
    let current = null, last = null, timer = null, stderr = '', settled = false;
    const finish = (stopped) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer); clearInterval(watch);
      if (p.exitCode === null) p.kill('SIGKILL');
      resolve({ ends, stopped });
    };
    const stop = (why) => finish({ i: current, why });
    const watch = setInterval(() => { if (current !== null && rssMB(p.pid) > RSS_MB) stop(`grew past ${RSS_MB} MB of memory`); }, 100);
    p.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    p.on('message', (m) => {
      if (m.loaded) p.send(job);
      else if (m.start !== undefined) { current = m.start; clearTimeout(timer); timer = setTimeout(() => stop(`still running after ${limitS} s`), limitS * 1000); }
      else if (m.end !== undefined) { clearTimeout(timer); ends.push({ i: m.end, ...m }); last = m.end; current = null; }
      else if (m.done) finish(null);
    });
    p.on('exit', (code, signal) => {
      if (settled) return;
      const oom = /heap out of memory|allocation failed|Out of memory/i.test(stderr);
      const said = stderr.trim().split('\n').filter((l) => l.trim() && !/^\s+at |^Node\.js v/.test(l)).slice(-4).join(' / ');
      const why = oom ? `ran out of memory (more than ${HEAP_MB} MB)` : `stopped (${signal || `exit ${code}`}): ${said}`;
      // (between cases: what the last case started failed later, as a promise none waited for)
      if (current === null && last !== null) finish({ i: last, why: `after it ended, ${why}`, after: true });
      else finish(current !== null ? { i: current, why } : { i: null, why: `the process ${why}` });
    });
  });
}

// ------------------------------------------------------------------ a run
function args(argv) {
  const o = { targets: Object.keys(EXT), seed: 1, cases: null, seconds: null, out: path.join(ROOT, 'tests', 'out', 'fuzz'), strict: false, replay: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === '--targets' || a === '--target') o.targets = v().split(',');
    else if (a === '--seed') o.seed = Number(v()) >>> 0;
    else if (a === '--cases') o.cases = Number(v());
    else if (a === '--seconds') o.seconds = Number(v());
    else if (a === '--out') o.out = path.resolve(v());
    else if (a === '--strict') o.strict = true;
    else if (a === '--case') o.case = Number(v());
    else if (a === '--write') o.write = path.resolve(v());
    else if (a === '--seeds') o.seedsTo = path.resolve(v());
    else if (a === '--replay') { o.replay = []; while (argv[i + 1] && !argv[i + 1].startsWith('--')) o.replay.push(path.resolve(argv[++i])); }
    else throw new Error(`unknown option ${a}`);
  }
  for (const t of o.targets) if (!EXT[t]) throw new Error(`unknown kind of file ${t} (${Object.keys(EXT).join(', ')})`);
  if (o.cases === null && o.seconds === null) o.cases = 200;
  return o;
}

// a refusal's reason, its numbers and names taken out, to count how often each comes
const reason = (note) => String(note || '').replace(/'[^']*'|"[^"]*"|\d[\d.,e+-]*/g, '…').slice(0, 90);

async function fuzz(target, o) {
  const dir = path.join(o.out, target);
  fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  const tally = { opened: 0, refused: 0, skipped: 0 }, reasons = new Map(), found = [];
  const enough = (i) => (o.cases !== null ? i >= o.cases : Date.now() - t0 > o.seconds * 1000);
  const keep = (i, kind, message, file) => {
    const name = `${target}-seed${o.seed}-case${i}`;
    if (file && fs.existsSync(file)) fs.copyFileSync(file, path.join(dir, `${name}.${EXT[target]}`));
    fs.writeFileSync(path.join(dir, `${name}.txt`), `${kind}\n${message || ''}\nmade again by: node tools/fuzz.mjs --target ${target} --seed ${o.seed} --case ${i} --write ${name}.${EXT[target]}\n`);
    found.push({ i, kind, message });
  };
  let i = 0;
  while (!enough(i)) {
    const to = o.cases !== null ? o.cases : i + 50; // (by time: fifty at a time, so a run stops near its time)
    const { ends, stopped } = await runJob({ target, seed: o.seed, from: i, to, dir }, { strict: o.strict, limitS: LIMIT_S[target] });
    for (const e of ends) {
      if (e.finding) { const found = path.join(dir, `found-${e.i}.${EXT[target]}`); keep(e.i, e.finding, e.message, found); fs.rmSync(found, { force: true }); }
      else { tally[e.outcome]++; if (e.outcome === 'refused') reasons.set(reason(e.note), (reasons.get(reason(e.note)) || 0) + 1); }
    }
    if (stopped) {
      if (stopped.i === null) throw new Error(`${target}: ${stopped.why}`);
      const file = path.join(dir, `current.${EXT[target]}`);
      // (the case that failed after it ended is made again: the process may have written the next one)
      if (stopped.after) await runJob({ target, seed: o.seed, from: stopped.i, to: stopped.i + 1, write: file }, { limitS: 120 });
      keep(stopped.i, stopped.why, '', file);
      i = stopped.i + 1;
    } else i = ends.length ? ends[ends.length - 1].i + 1 : to;
    if (o.cases === null && ends.length === 0 && !stopped) break;
  }
  fs.rmSync(path.join(dir, `current.${EXT[target]}`), { force: true });
  const s = ((Date.now() - t0) / 1000).toFixed(0);
  console.log(`${found.length ? 'FAIL' : 'PASS'} ${target}: ${i} cases from seed ${o.seed} in ${s} s; ${tally.opened} opened, ${tally.refused} refused, ${found.length} failed${tally.skipped ? ` (${tally.skipped} could not be made)` : ''}`);
  const top = [...reasons].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (top.length) console.log(`     most refused because: ${top.map(([r, n]) => `${r} (${n})`).join('; ')}`);
  for (const f of found) console.log(`     case ${f.i}: ${f.kind}${f.message ? `\n       ${f.message.split('\n').join('\n       ')}` : ''}`);
  return found.length;
}

// a file's kind, from its extension (under .gz: a file kept packed)
export const kindOf = (f) => KIND[path.extname(f.replace(/\.gz$/, '')).slice(1)];

export async function replay(o) {
  const files = o.replay.flatMap((p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p, { recursive: true }).map((n) => path.join(p, n)) : [p]))
    .filter((f) => fs.statSync(f).isFile() && kindOf(f)).sort();
  let failed = 0;
  for (const target of Object.keys(EXT)) {
    const mine = files.filter((f) => kindOf(f) === target).map((file) => ({ target, file }));
    let at = 0;
    while (at < mine.length) {
      const { ends, stopped } = await runJob({ replay: mine.slice(at) }, { strict: o.strict, limitS: LIMIT_S[target] });
      for (const e of ends) {
        const f = path.relative(ROOT, mine[at + e.i].file);
        if (e.finding) { failed++; console.log(`FAIL ${f}: ${e.finding}\n       ${String(e.message).split('\n').join('\n       ')}`); }
        else console.log(`PASS ${f}: ${e.outcome}${e.note ? ` (${e.note.slice(0, 120)})` : ''} in ${e.ms} ms`);
      }
      if (stopped) {
        if (stopped.i === null) throw new Error(stopped.why);
        failed++;
        console.log(`FAIL ${path.relative(ROOT, mine[at + stopped.i].file)}: ${stopped.why}`);
        at += stopped.i + 1;
      } else at = mine.length;
    }
  }
  console.log(`${files.length} files read, ${failed} failed`);
  return failed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = args(process.argv.slice(2));
  let failed = 0;
  if (o.replay) failed = await replay(o);
  else if (o.seedsTo) {
    fs.mkdirSync(o.seedsTo, { recursive: true });
    for (const target of o.targets) { const { stopped } = await runJob({ target, seed: o.seed, from: 0, to: 0, seedsTo: o.seedsTo }, { limitS: 120 }); if (stopped) throw new Error(stopped.why); }
    console.log(`wrote the good files of ${o.targets.join(', ')} to ${path.relative(process.cwd(), o.seedsTo)}`);
  } else if (o.write) {
    const [target] = o.targets;
    const { stopped } = await runJob({ target, seed: o.seed, from: o.case, to: o.case + 1, write: o.write }, { limitS: 120 });
    if (stopped) throw new Error(stopped.why);
    console.log(`wrote case ${o.case} of ${target} from seed ${o.seed} to ${path.relative(process.cwd(), o.write)}`);
  } else {
    console.log(`fuzzing ${o.targets.join(', ')} from seed ${o.seed}${o.strict ? ' (strict)' : ''}: ${o.cases !== null ? `${o.cases} cases` : `${o.seconds} s`} of each; failing cases are kept in ${path.relative(ROOT, o.out)}`);
    for (const t of o.targets) failed += await fuzz(t, o);
  }
  process.exit(failed ? 1 : 0);
}
