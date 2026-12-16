// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Does each TypeScript module run as it did? node tools/same-as-js.mjs <base> [path ...]
//
// For a change that is to change no behaviour (the move of the app to TypeScript, or a change of types
// only): each module of src/ and plugins/ that is a .ts file now and was there at the commit <base>, as a
// .js file or as a .ts file, is stripped of its types as the app strips them (tools/strip-types.mjs), and
// compared with what it was (a .ts file stripped the same way) as a JavaScript syntax tree.
// Comments, blank space and brackets that only group (what `(x as T)` leaves) are left out, so what is
// compared is what runs: an expression, a name, a value or a declaration that differs is reported, with
// the line in the .ts file where it first does. Paths limit it to those modules (src/model, plugins/<id>).
// Exit 1 when a module differs. It needs a TypeScript compiler (to parse), as the other checks do.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { strip } from './strip-types.mjs';

const require = createRequire(import.meta.url);
let ts;
try { ts = require(process.env.TS_LIB || 'typescript'); } catch {
  console.error('same-as-js: no TypeScript compiler found. Install `typescript`, or set TS_LIB to a typescript.js file.');
  process.exit(2);
}
const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

/** A JavaScript text as what runs: [{ at, what }] in order, its grouping brackets, comments and spacing left out. */
export function shape(text) {
  const sf = ts.createSourceFile('x.js', text, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
  const out = [];
  const visit = (n) => {
    if (ts.isParenthesizedExpression(n)) { visit(n.expression); return; }
    let what = ts.SyntaxKind[n.kind];
    if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) what += ` ${n.text}`;
    else if (ts.isStringLiteralLike(n) || ts.isNumericLiteral(n) || ts.isBigIntLiteral(n) || ts.isRegularExpressionLiteral(n)
      || n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail) what += ` ${JSON.stringify(n.text)}`;
    else if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) what += ` ${ts.SyntaxKind[n.operator]}`;
    else if (ts.isVariableDeclarationList(n)) what += ` ${n.flags & ts.NodeFlags.Const ? 'const' : n.flags & ts.NodeFlags.Let ? 'let' : 'var'}`;
    out.push({ at: n.getStart(sf), what });
    ts.forEachChild(n, visit);
  };
  ts.forEachChild(sf, visit);
  return { out, sf };
}

/** Where two texts first differ in what runs: null when they run the same, else { line } (1-based, in `now`). */
export function differs(was, now) {
  const a = shape(was).out, { out: b, sf } = shape(now);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]?.what !== b[i]?.what) {
      const at = b[i]?.at ?? b[b.length - 1]?.at ?? 0;
      return { line: sf.getLineAndCharacterOfPosition(at).line + 1, was: a[i]?.what ?? '(end)', now: b[i]?.what ?? '(end)' };
    }
  }
  return null;
}

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });

/** The modules to compare: .ts files now in src/ and plugins/ (or under `paths`) that were there at `base`, as .js or .ts files. */
export function modules(base, paths = []) {
  const was = new Set(git('ls-tree', '-r', '--name-only', base, '--', 'src', 'plugins').split('\n').filter((f) => f.endsWith('.js') || (f.endsWith('.ts') && !f.endsWith('.d.ts'))).map((f) => f.replace(/\.ts$/, '.js')));
  const walk = (rel, out = []) => {
    const p = path.join(ROOT, rel);
    if (!fs.existsSync(p)) return out;
    if (fs.statSync(p).isDirectory()) { for (const n of fs.readdirSync(p)) walk(`${rel}/${n}`, out); return out; }
    if (rel.endsWith('.ts') && !rel.endsWith('.d.ts') && was.has(rel.replace(/\.ts$/, '.js'))) out.push(rel);
    return out;
  };
  return (paths.length ? paths : ['src', 'plugins']).flatMap((p) => walk(p.replace(/\/$/, ''))).sort();
}

/** What the module `rel` (a .ts path) ran as at `base`: its .ts file there stripped, or else its .js file. */
function then(base, rel) {
  try { return strip(git('show', `${base}:${rel}`)); } catch { return git('show', `${base}:${rel.replace(/\.ts$/, '.js')}`); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [base, ...paths] = process.argv.slice(2);
  if (!base) { console.error('node tools/same-as-js.mjs <base commit> [path ...]'); process.exit(2); }
  const list = modules(base, paths);
  let bad = 0;
  for (const rel of list) {
    let d;
    try { d = differs(then(base, rel), strip(fs.readFileSync(path.join(ROOT, rel), 'utf8'))); } catch (err) { d = { line: 0, was: '', now: `could not be stripped: ${err.message}` }; }
    if (d) { bad++; console.log(`${rel}:${d.line}  runs differently: ${d.was} -> ${d.now}`); }
  }
  console.log(`${list.length - bad} of ${list.length} modules run as they did at ${base}`);
  process.exit(bad ? 1 : 0);
}
