// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The layout of the repository's files: node tools/format.mjs [--write]
//
// Every text file the repository holds (git ls-files) is laid out as .editorconfig says: UTF-8, lines that end
// in a line feed (a .bat file in a carriage return and a line feed, as Windows reads it), one line feed at the
// end, no space or tab at the end of a line (in Markdown two spaces are a line break and are kept), and no tab
// in a line's indentation. Beyond that:
//   JSON         is as JSON.stringify(value, null, 2) writes it, with a line feed after: the form the tools that
//                write JSON here write it in (tsconfig.json, which has comments, is not JSON)
//   stylesheets  are as Biome formats them (biome.json), where Biome is installed (npm ci)
// The code keeps its own layout (CONTRIBUTING.md, How code is laid out): no formatter rewrites it.
// Without --write this says what is not so and exits 1; with --write it lays each such file out so.
// The code, declarations and licence texts of others (vendor/, types/vendor/, LICENSES/) stay as their
// authors wrote them.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const WRITE = process.argv.includes('--write');
const OTHERS = /^(vendor|types\/vendor|LICENSES)\//;
const NOT_JSON = new Set(['tsconfig.json']);

/** The tracked files whose layout is the repository's own. */
export function ownFiles() {
  const r = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ls-files failed: ${r.stderr}`);
  return r.stdout.split('\0').filter((f) => f && !OTHERS.test(f) && fs.existsSync(path.join(ROOT, f)));
}

/** A file's text laid out as this file's header says, and what was not so; null for a file that is not text. */
export function laidOut(rel, bytes) {
  if (bytes.subarray(0, 8000).includes(0)) return null; // (a picture, a font: not text)
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return { text: null, problems: ['is not UTF-8'] }; }
  const problems = [];
  const crlf = rel.endsWith('.bat'), md = rel.endsWith('.md');
  if (crlf ? /(^|[^\r])\n|\r(?!\n)/.test(text) : text.includes('\r')) problems.push(crlf ? 'has lines that do not end in a carriage return and a line feed' : 'has carriage returns (a line ends in a line feed)');
  let lines = text.replace(/\r\n?/g, '\n').split('\n');
  // (in Markdown, two spaces after the text are a line break)
  const keep = (l) => md && /[^ \t] {2}$/.test(l);
  const end = lines.findIndex((l) => /[ \t]$/.test(l) && !keep(l));
  if (end >= 0) { problems.push(`has space at the end of line ${end + 1}`); lines = lines.map((l) => (keep(l) ? l : l.replace(/[ \t]+$/, ''))); }
  const tab = lines.findIndex((l) => /^ *\t/.test(l));
  if (tab >= 0) { problems.push(`indents line ${tab + 1} with a tab`); lines = lines.map((l) => l.replace(/^[ \t]+/, (ind) => ind.replaceAll('\t', '  '))); }
  let out = lines.join('\n');
  if (out.trim() && !/[^\n]\n$/.test(out)) {
    problems.push(out.endsWith('\n') ? 'ends in blank lines' : 'does not end in a line feed');
    out = `${out.replace(/\n+$/, '')}\n`;
  }
  if (rel.endsWith('.json') && !NOT_JSON.has(path.basename(rel))) {
    try {
      const json = `${JSON.stringify(JSON.parse(out), null, 2)}\n`;
      if (json !== out) { problems.push('is not laid out as JSON.stringify(value, null, 2) writes it'); out = json; }
    } catch (e) { problems.push(`is not JSON (${e.message})`); }
  }
  return { text: crlf ? out.replaceAll('\n', '\r\n') : out, problems };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let wrong = 0;
  for (const rel of ownFiles()) {
    const file = path.join(ROOT, rel);
    const bytes = fs.readFileSync(file);
    const r = laidOut(rel, bytes);
    if (!r?.problems.length) continue;
    wrong++;
    console.log(`${rel} ${r.problems.join('; ')}${WRITE ? ': laid out' : ''}`);
    if (WRITE && r.text !== null) fs.writeFileSync(file, r.text);
  }
  // the stylesheets, as Biome formats them
  let biome = null;
  try { biome = path.join(path.dirname(createRequire(import.meta.url).resolve('@biomejs/biome/package.json')), 'bin', 'biome'); } catch { /* (said below) */ }
  if (biome) {
    const r = spawnSync(process.execPath, [biome, 'format', ...(WRITE ? ['--write'] : []), 'styles'], { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) { wrong++; console.log(`styles/ are not as Biome formats them${WRITE ? '' : ' (npx biome format styles shows how)'}:\n${(r.stdout + r.stderr).trim().split('\n').slice(-6).join('\n')}`); }
  } else console.log('(Biome is not installed, so the stylesheets were not looked at: npm ci)');
  if (wrong && !WRITE) { console.log(`\n${wrong} not laid out as they should be: node tools/format.mjs --write lays them out`); process.exit(1); }
  console.log(WRITE ? 'laid out' : 'every file is laid out as it should be');
}
