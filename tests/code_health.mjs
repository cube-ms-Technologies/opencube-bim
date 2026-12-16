// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Code health that is not to get worse: node tests/code_health.mjs [--write]
//
// The app's modules (src/, plugins/, not tests) are measured as a linter would, with TypeScript's parser:
//   long files      a module over 1,000 lines (not counting its licence header: tools/licence-headers.mjs)
//   complex code    a function whose cyclomatic complexity is over 50 (1, and 1 for each if, ?:, case,
//                   loop, catch, &&, || and ??; a function inside it is counted on its own)
//   long lines      lines over 160 characters, counted by part (src/<folder>, plugins/<id>)
//   assertions      non-null assertions (x!: "trust me, it is not null or undefined"), counted by part: each is a
//                   place where the type check is told rather than shown, and a TypeError at run time if wrong.
//                   There are none now, and Biome's noNonNullAssertion (biome.json) refuses a new one as well
// tests/code-health.json holds what there is of each now, and this fails when there is more: a module that
// grows past 1,000 lines or a function past 50, or one already there that grows, or more long lines in a
// part, or more assertions in a part. Split what grows instead, and show the type check what is there (a guard,
// a narrower type, a helper that says what is missing) rather than assert it. When they come down, write the file again so they stay down:
//   node tests/code_health.mjs --write
// It needs TypeScript (for its parser), as tests/typescript.mjs does; without it, it says so and is skipped.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip } from './support.mjs';
import { hasHeader, headerOf } from '../tools/licence-headers.mjs';

const require = createRequire(import.meta.url);
let ts;
try { ts = require(process.env.TS_LIB || 'typescript'); } catch { skip('TypeScript is not installed'); }
const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE = path.join(ROOT, 'tests', 'code-health.json');
const MAX_LINES = 1000, MAX_COMPLEXITY = 50, MAX_WIDTH = 160;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const files = [];
const walk = (d) => {
  for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    const rel = `${d}/${e.name}`;
    if (e.isDirectory()) { if (e.name !== 'tests' && e.name !== 'node_modules') walk(rel); } else if (/\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name)) files.push(rel);
  }
};
walk('src'); walk('plugins');
files.sort();

const part = (rel) => (rel.split('/').length > 2 ? rel.split('/').slice(0, 2).join('/') : 'src');
const FN = (n) => ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n) || ts.isConstructorDeclaration(n);
const nameOf = (n) => {
  if (n.name && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name) || ts.isPrivateIdentifier(n.name))) return n.name.text;
  if (ts.isConstructorDeclaration(n)) return 'constructor';
  const p = n.parent;
  if (p && (ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p)) && p.name && ts.isIdentifier(p.name)) return p.name.text;
  return null;
};
const DECISION = new Set([ts.SyntaxKind.IfStatement, ts.SyntaxKind.ConditionalExpression, ts.SyntaxKind.CaseClause, ts.SyntaxKind.ForStatement, ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.ForOfStatement, ts.SyntaxKind.WhileStatement, ts.SyntaxKind.DoStatement, ts.SyntaxKind.CatchClause]);
const LOGICAL = new Set([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]);

const now = { longFiles: {}, complexFunctions: {}, longLines: {}, nonNull: {} };
for (const rel of files) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const lines = text.split('\n');
  const header = hasHeader(text, path.extname(rel)) ? headerOf(path.extname(rel)).length + 1 : 0; // (and the blank line after it)
  if (lines.length - header > MAX_LINES) now.longFiles[rel] = lines.length - header;
  const wide = lines.filter((l) => l.length > MAX_WIDTH).length;
  if (wide) now.longLines[part(rel)] = (now.longLines[part(rel)] || 0) + wide;
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let asserted = 0;
  const assertions = (n) => { if (n.kind === ts.SyntaxKind.NonNullExpression) asserted++; ts.forEachChild(n, assertions); };
  assertions(sf);
  if (asserted) now.nonNull[part(rel)] = (now.nonNull[part(rel)] || 0) + asserted;
  const seen = new Map();
  const measure = (fn, owner) => {
    let c = 1;
    const count = (n) => {
      if (n !== fn && FN(n)) { visitFn(n, owner); return; }
      if (DECISION.has(n.kind)) c++;
      else if (ts.isBinaryExpression(n) && LOGICAL.has(n.operatorToken.kind)) c++;
      ts.forEachChild(n, count);
    };
    ts.forEachChild(fn, count);
    return c;
  };
  const visitFn = (fn, outer) => {
    const own = nameOf(fn);
    const label = own ? (outer ? `${outer} > ${own}` : own) : `${outer || '(module)'} > (function)`;
    const c = measure(fn, label);
    if (c > MAX_COMPLEXITY) {
      const k = seen.has(label) ? `${label} #${seen.get(label) + 1}` : label;
      seen.set(label, (seen.get(label) || 0) + 1);
      now.complexFunctions[`${rel} ${k}`] = c;
    }
  };
  const top = (n, owner) => { if (FN(n)) visitFn(n, owner); else ts.forEachChild(n, (k) => top(k, ts.isClassDeclaration(n) && n.name ? n.name.text : owner)); };
  top(sf, null);
}
const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
for (const k of Object.keys(now)) now[k] = sortObj(now[k]);

if (process.argv.includes('--write')) {
  fs.writeFileSync(BASE, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`wrote ${path.relative(ROOT, BASE)}`);
  process.exit(0);
}
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : { longFiles: {}, complexFunctions: {}, longLines: {}, nonNull: {} };
const sum = (o) => Object.values(o).reduce((s, n) => s + n, 0);
const worse = (k) => Object.keys(now[k]).filter((x) => now[k][x] > (base[k]?.[x] || 0)).map((x) => `${x} ${base[k]?.[x] || 'new'} -> ${now[k][x]}`);
const better = (k) => Object.keys(base[k] || {}).filter((x) => (now[k][x] || 0) < base[k][x]).map((x) => `${x} ${base[k][x]} -> ${now[k][x] || 0}`);
const said = { longFiles: `modules over ${MAX_LINES} lines`, complexFunctions: `functions of a complexity over ${MAX_COMPLEXITY}`, longLines: `lines over ${MAX_WIDTH} characters`, nonNull: 'non-null assertions' };
console.log(`${files.length} modules: ${Object.keys(now.longFiles).length} over ${MAX_LINES} lines, ${Object.keys(now.complexFunctions).length} functions over ${MAX_COMPLEXITY} in complexity (the most: ${Math.max(0, ...Object.values(now.complexFunctions))}), ${sum(now.longLines)} lines over ${MAX_WIDTH} characters, ${sum(now.nonNull)} non-null assertions`);
for (const k of Object.keys(said)) {
  const w = worse(k);
  ok(!w.length, `no more ${said[k]} than tests/code-health.json allows${w.length ? `: ${w.slice(0, 6).join('; ')}` : ''}`);
}
const b = Object.keys(said).flatMap(better);
ok(!b.length, `tests/code-health.json is current${b.length ? `: ${b.slice(0, 6).join('; ')} (node tests/code_health.mjs --write)` : ''}`);
if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log('\nALL PASS');
