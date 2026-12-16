// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Every plugin's index (index.ts, or index.js for a plugin in JavaScript) type-checked against
// types/plugin-api.d.ts, as a plugin author's editor would: the default export is checked as a Plugin
// (with `satisfies`, or its JSDoc comment in JavaScript), and each call to `api` against the point it uses.
// Only what is said to `api` and the plugin's own fields are reported; the rest of index.js is the
// plugin's business. Nothing is changed or written.
//
//   node tools/check-plugin-types.mjs [plugin id ...]
//
// It needs a TypeScript compiler, as tests/typescript.mjs does: `typescript` installed where Node
// can find it, or TS_LIB set to a typescript.js file.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { list, locate } from './overlay.mjs';

const require = createRequire(import.meta.url);
let ts;
try { ts = require(process.env.TS_LIB || 'typescript'); } catch {
  console.error('check-plugin-types: no TypeScript compiler found. Install `typescript`, or set TS_LIB to a typescript.js file.');
  process.exit(2);
}

const repo = fileURLToPath(new URL('../', import.meta.url));
const TYPES = path.join(repo, 'types', 'plugin-api.d.ts');
const PREFIX = '// @ts-check\n';

/** The plugins' index files, index.ts or index.js (an overlay's too: tools/overlay.mjs), or those of the ids given. */
export function pluginFiles(ids = []) {
  const index = (id) => [`plugins/${id}/index.ts`, `plugins/${id}/index.js`].map(locate).find((f) => fs.existsSync(f));
  return list('plugins').filter((id) => !ids.length || ids.includes(id)).map(index).filter(Boolean);
}

/**
 * The index as the check reads it: its default export marked as a Plugin (TypeScript: `satisfies`, with
 * a // @ts-nocheck it carries blanked out, lines kept; JavaScript: the JSDoc comment, checked with
 * // @ts-check). Returns null when it has none.
 */
function marked(file, text) {
  const isTs = file.endsWith('.ts');
  if (isTs) text = text.replace(/^\/\/ @ts-nocheck/m, (m) => ' '.repeat(m.length));
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true);
  const exp = sf.statements.find((s) => ts.isExportAssignment(s) && !s.isExportEquals);
  if (!exp) return null;
  const e = exp.expression, start = e.getStart(sf), end = e.getEnd();
  const rel = path.relative(path.dirname(file), TYPES).replace(/\\/g, '/').replace(/\.d\.ts$/, '');
  const type = `import('${rel.startsWith('.') ? rel : `./${rel}`}').Plugin`;
  if (isTs) return { text: `${text.slice(0, start)}(${text.slice(start, end)}) satisfies ${type}${text.slice(end)}`, open: 1 };
  const open = `/** @satisfies {${type}} */ (`;
  return { text: `${PREFIX}${text.slice(0, start)}${open}${text.slice(start, end)})${text.slice(end)}`, open: open.length };
}

/** The type problems of these plugins' use of the api: [{ file, line, col, message }]. */
export function check(files) {
  const shim = "declare module 'three';\ndeclare module 'three/*';\ndeclare const ClipperLib: any;\ndeclare const pdfjsLib: any;\n";
  const SHIM = path.join(repo, 'types', '__shim__.d.ts');
  const overlay = new Map();
  for (const f of files) { const m = marked(f, fs.readFileSync(f, 'utf8')); if (m) overlay.set(path.resolve(f), m); }
  const options = {
    allowJs: true, checkJs: false, noEmit: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    skipLibCheck: true, types: [], noImplicitAny: false, strict: false, allowImportingTsExtensions: true, resolveJsonModule: true,
  };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang, ...rest) => {
    const abs = path.resolve(name);
    if (overlay.has(abs)) return ts.createSourceFile(name, overlay.get(abs).text, lang, true);
    if (abs === SHIM) return ts.createSourceFile(name, shim, lang, true);
    return getSourceFile(name, lang, ...rest);
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => path.resolve(name) === SHIM || fileExists(name);
  const program = ts.createProgram([...overlay.keys(), TYPES, SHIM], options, host);
  const out = [];
  for (const [abs, m] of overlay) {
    const sf = program.getSourceFile(abs);
    // what is reported: calls to api, and the plugin's own fields (the object handed to satisfies)
    const spans = [];
    const visit = (n) => {
      if (ts.isCallExpression(n) && /^api[.[]/.test(n.expression.getText(sf))) spans.push([n.getStart(sf), n.getEnd()]);
      ts.forEachChild(n, visit);
    };
    visit(sf);
    const exp = sf.statements.find((s) => ts.isExportAssignment(s));
    let obj = exp?.expression;
    while (obj && (ts.isParenthesizedExpression(obj) || ts.isSatisfiesExpression?.(obj))) obj = obj.expression;
    const own = obj && ts.isObjectLiteralExpression(obj) ? obj.properties.filter((p) => !ts.isMethodDeclaration(p) && !(ts.isPropertyAssignment(p) && (ts.isFunctionExpression(p.initializer) || ts.isArrowFunction(p.initializer)))) : [];
    for (const p of own) spans.push([p.getStart(sf), p.getEnd()]);
    // the call a position is most deeply inside: a problem inside a call of the plugin's own functions is not the api's
    const innermost = (at) => {
      let found = null;
      const look = (n) => { if (at >= n.getStart(sf) && at < n.getEnd()) { if (ts.isCallExpression(n)) found = n; ts.forEachChild(n, look); } };
      look(sf);
      return found;
    };
    for (const d of program.getSemanticDiagnostics(sf)) {
      const at = d.start ?? 0;
      const inObj = obj && at >= obj.getStart(sf) - m.open && at < obj.getStart(sf);
      if (!inObj && !spans.some(([a, b]) => at >= a && at < b)) continue;
      const call = innermost(at);
      if (!inObj && call && !/^api[.[]/.test(call.expression.getText(sf))) continue;
      const { line, character } = sf.getLineAndCharacterOfPosition(at);
      out.push({ file: path.relative(repo, abs).replace(/\\/g, '/'), line, col: character + 1, message: ts.flattenDiagnosticMessageText(d.messageText, ' ') });
    }
  }
  return { problems: out, checked: overlay.size };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { problems, checked } = check(pluginFiles(process.argv.slice(2)));
  for (const p of problems) console.log(`${p.file}:${p.line}:${p.col}  ${p.message}`);
  console.log(`${problems.length} problem(s) in ${checked} plugins`);
  process.exit(problems.length ? 1 : 0);
}
