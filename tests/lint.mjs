// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The lint: node tests/lint.mjs
//
// Runs Biome (biome.json: its recommended rules, with the few turned off that CONTRIBUTING.md says why)
// over the app, its plugins, tools, hosting scripts (hosting/), tests and styles, and fails on any finding,
// warnings too. A place that has to break a rule says so in a comment Biome reads (biome-ignore <rule>: why); there are no
// more of those than MAX_SUPPRESSIONS below, so a new one is a choice made in review, and a fix that
// removes one lowers it.
// It needs Biome, as package.json pins it (npm ci); without it, it says so and is skipped.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip } from './support.mjs';

const MAX_SUPPRESSIONS = 25;

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(import.meta.url);
let bin;
try { bin = path.join(path.dirname(require.resolve('@biomejs/biome/package.json')), 'bin', 'biome'); } catch { skip('Biome is not installed (npm ci)'); }

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const run = spawnSync(process.execPath, [bin, 'lint', '--error-on-warnings', '--reporter=json', '.'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
let report = null;
try { report = JSON.parse(run.stdout); } catch { /* (said below) */ }
ok(report !== null, `Biome ran and reported${report ? '' : `: ${(run.stderr || run.stdout || '').slice(0, 400)}`}`);
if (report) {
  const found = report.diagnostics || [];
  for (const d of found.slice(0, 20)) console.log(`  ${d.category} ${d.location?.path?.file ?? d.location?.path ?? ''}: ${d.description ?? d.message ?? ''}`.slice(0, 220));
  ok(found.length === 0 && run.status === 0, `the lint finds nothing (${found.length} finding(s); npx biome lint . shows them)`);
}

// The suppressions: each with its reason, and no more of them than there were.
const sources = [];
const walk = (d) => {
  for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'out' || e.name === 'vendor') continue;
    const rel = `${d}/${e.name}`;
    if (e.isDirectory()) walk(rel); else if (/\.(ts|mjs|js|css)$/.test(e.name)) sources.push(rel);
  }
};
for (const d of ['src', 'plugins', 'tools', 'hosting', 'tests', 'styles', 'types']) walk(d);
const suppressions = [];
for (const rel of sources) {
  const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
  lines.forEach((line, i) => { if (/biome-ignore(-all|-start)?\s/.test(line) && !line.includes("'biome-ignore") && rel !== 'tests/lint.mjs') suppressions.push({ at: `${rel}:${i + 1}`, line: line.trim() }); });
}
const unexplained = suppressions.filter((s) => !/biome-ignore(-all|-start)?\s+lint\/\S+:\s*\S/.test(s.line));
ok(unexplained.length === 0, `each suppression names its rule and says why${unexplained.length ? `: ${unexplained.map((s) => s.at).join(', ')}` : ''}`);
ok(suppressions.length <= MAX_SUPPRESSIONS, `no more suppressions than there were (${suppressions.length}; at most ${MAX_SUPPRESSIONS})`);
if (suppressions.length < MAX_SUPPRESSIONS) console.log(`  (there are fewer now: lower MAX_SUPPRESSIONS in tests/lint.mjs to ${suppressions.length})`);

process.exit(fails ? 1 : 0);
