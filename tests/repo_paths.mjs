// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The paths the repository's documentation names are there: node tests/repo_paths.mjs
//
// Every Markdown file, and every comment in the code (TypeScript, JavaScript, Python, YAML, HTML and CSS), is read
// for the paths of this repository it names, and each must be a file or folder that exists here, in
// this repository alone (an overlay's files do not count: tools/overlay.mjs):
//   paths        a path that starts with a top-level folder (`src/...`, `tests/...`, `editions/...`),
//                or with a folder repositories commonly have at the top (`scripts/...`, `.githooks/...`);
//                a pattern with `*` (`tests/*_test.py`) must match at least one path, and one with a
//                name to fill in (`plugins/<id>/server.py`, a convention) must have what comes before it.
//                A file in a plugin's folder may name the plugin's own files from there (`tests/<name>.mjs`),
//                but not in a command to run (`node tests/<name>.mjs`): every test is run from the top.
//                A module is named by the JavaScript it runs as (`src/plugin.js` for src/plugin.ts), as it
//                is imported
//   documents    a document named on its own in capitals (`CONTRIBUTING.md`), at the top or in docs/
//   links        a Markdown link to a file, from the folder of the Markdown file that has it
// Strings and regular expressions in the code are not comments and are not read. What a run writes
// (the folders .gitignore names), what others wrote (vendor/, and THIRD-PARTY-NOTICES.md, which names
// their files, and the declarations in types/vendor/) and the tests' fixtures are left out.
// The reader is checked on made-up sources first, so that it is known to find what it should.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// ---------------------------------------------------------------- the comments of a source file
// [{ text, line }]: the comments of JavaScript or TypeScript, outside strings, templates and regular
// expressions. A slash starts a regular expression where a value is expected (after an operator, an
// opening bracket, a keyword), and is a division after a value.
const KEYWORDS = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
export function jsComments(src) {
  const out = [];
  const stack = [{ t: 'code', depth: 0 }];
  let line = 1, prev = '', word = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i], n = src[i + 1], top = stack[stack.length - 1];
    if (c === '\n') line++;
    if (top.t === 'template') {
      if (c === '\\') { if (n === '\n') line++; i++; } else if (c === '`') { stack.pop(); prev = 'v'; } else if (c === '$' && n === '{') { stack.push({ t: 'code', depth: 0 }); i++; prev = '('; }
      continue;
    }
    if (/\s/.test(c)) { if (word) { prev = KEYWORDS.has(word) ? '(' : 'v'; word = ''; } continue; }
    if (/[\w$]/.test(c)) { word += c; continue; }
    if (word) { prev = KEYWORDS.has(word) ? '(' : 'v'; word = ''; }
    if (c === '/' && n === '/') {
      const end = src.indexOf('\n', i);
      out.push({ text: src.slice(i + 2, end < 0 ? src.length : end), line });
      i = (end < 0 ? src.length : end) - 1;
    } else if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      const text = src.slice(i + 2, end < 0 ? src.length : end);
      out.push({ text, line });
      line += (text.match(/\n/g) || []).length;
      i = (end < 0 ? src.length : end + 2) - 1;
    } else if (c === '\'' || c === '"') {
      for (i++; i < src.length && src[i] !== c && src[i] !== '\n'; i++) if (src[i] === '\\') i++;
      prev = 'v';
    } else if (c === '`') {
      stack.push({ t: 'template' });
    } else if (c === '/' && (prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev))) {
      let cls = false;
      for (i++; i < src.length && src[i] !== '\n'; i++) {
        if (src[i] === '\\') i++;
        else if (src[i] === '[') cls = true;
        else if (src[i] === ']') cls = false;
        else if (src[i] === '/' && !cls) break;
      }
      prev = 'v';
    } else {
      if (c === '{') top.depth++;
      if (c === '}') { if (top.depth === 0 && stack.length > 1) { stack.pop(); prev = 'v'; continue; } top.depth--; }
      prev = /[)\]}]/.test(c) ? 'v' : c;
    }
  }
  return out;
}

/** [{ text, line }]: the comments of Python, and its triple-quoted strings (its docstrings), outside other strings. */
export function pyComments(src) {
  const out = [];
  let line = 1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') { line++; continue; }
    if (c === '#') { const end = src.indexOf('\n', i); out.push({ text: src.slice(i + 1, end < 0 ? src.length : end), line }); i = (end < 0 ? src.length : end) - 1; continue; }
    if (c === '"' || c === '\'') {
      if (src.startsWith(c.repeat(3), i)) {
        const end = src.indexOf(c.repeat(3), i + 3);
        const text = src.slice(i + 3, end < 0 ? src.length : end);
        out.push({ text, line });
        line += (text.match(/\n/g) || []).length;
        i = (end < 0 ? src.length : end + 3) - 1;
      } else for (i++; i < src.length && src[i] !== c && src[i] !== '\n'; i++) if (src[i] === '\\') i++;
    }
  }
  return out;
}

const lineOf = (src, at) => src.slice(0, at).split('\n').length;
const blocks = (src, re) => [...src.matchAll(re)].map((m) => ({ text: m[1], line: lineOf(src, m.index) }));

/** What of a file is read for paths, by its kind: [{ text, line }], or null for a file that is not read. */
export function readable(file, src) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.md') {
    // (a fenced block that says which file it is, ```ts file=plugins/<id>/index.ts, is read as that
    // file is read, from that file's folder; the rest of the Markdown is read as Markdown)
    const inner = [];
    const text = src.replace(/^(```[^\n]*\bfile=(\S+)[^\n]*\n)([\s\S]*?)(?=^```)/gm, (_all, head, as, body, at) => {
      const fence = src.slice(0, at).split('\n').length;
      for (const p of readable(as, body) || []) inner.push({ ...p, line: p.line + fence, dir: path.join(ROOT, path.dirname(as)) });
      return head + body.replace(/[^\n]/g, ' ');
    });
    return [{ text, line: 1, md: true }, ...inner];
  }
  if (['.js', '.mjs', '.cjs', '.ts'].includes(ext)) return jsComments(src);
  if (ext === '.py') return pyComments(src);
  if (ext === '.yml' || ext === '.yaml') return src.split('\n').map((l, i) => ({ text: (l.match(/(?:^|\s)#(.*)$/) || [])[1], line: i + 1 })).filter((c) => c.text);
  if (ext === '.html') return blocks(src, /<!--([\s\S]*?)-->/g);
  if (ext === '.css') return blocks(src, /\/\*([\s\S]*?)\*\//g);
  return null;
}

// ---------------------------------------------------------------- the paths a text names
const top = fs.readdirSync(ROOT, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== '.git' && e.name !== 'node_modules').map((e) => e.name);
const COMMON = ['.githooks', '.husky', '.circleci', '.vscode', 'scripts', 'examples', 'packages', 'bin', 'lib', 'test'];
const ROOTS = [...new Set([...top, ...COMMON])].map((n) => n.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'));
const PATH_RE = new RegExp(`(?<![\\w./\\\\-])(?:${ROOTS.join('|')})(?:/[\\w.*<>@{}-]*)*`, 'g');
const DOC_RE = /(?<![\w./-])[A-Z][A-Z0-9_-]*\.md\b/g;
const LINK_RE = /\]\(([^)\s]+)\)/g;

// a path a command runs (`node tests/<name>.mjs`, with or without options): run from the top
const RUN_RE = /\bnode\s+(?:-{1,2}\w[\w-]*(?:=\S+)?\s+)*$/;

/** The paths a text names: [{ ref, kind, at }] (kind: 'path', 'run', 'doc' or 'link'; at: the offset in the text). */
export function namedPaths(text, { md = false } = {}) {
  const found = [];
  for (const m of text.matchAll(PATH_RE)) {
    if (m[0].includes('...')) continue; // (an elision: `src/...`)
    const ref = m[0].replace(/[.,:;]+$/, '');
    if (!ref.includes('/') && !ref.startsWith('.')) continue; // (a word like "tests" on its own is not a path)
    found.push({ ref, kind: RUN_RE.test(text.slice(Math.max(0, m.index - 80), m.index)) ? 'run' : 'path', at: m.index });
  }
  for (const m of text.matchAll(DOC_RE)) found.push({ ref: m[0], kind: 'doc', at: m.index });
  if (md) for (const m of text.matchAll(LINK_RE)) if (!/^([a-z]+:|#|\/)/i.test(m[1])) found.push({ ref: m[1].split('#')[0], kind: 'link', at: m.index });
  return found.filter((f) => f.ref && !f.ref.includes('...'));
}

// ---------------------------------------------------------------- whether a path is here
const ignored = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l.endsWith('/')).map((l) => l.replace(/^\//, ''));
const generated = (rel) => ignored.some((d) => `${rel}/`.startsWith(d) || rel.split('/').includes(d.slice(0, -1)));
// a pattern's segment ('*_test.py', '<id>') as a regular expression for one name
const segment = (s) => new RegExp(`^${s.replace(/<[^>]*>/g, '\uE000').replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\uE000/g, '[^/]+').replace(/[{}]/g, '\\$&')}$`);
function matches(dir, parts) {
  if (!parts.length) return true;
  const [first, ...rest] = parts;
  if (!/[*<]/.test(first)) {
    const p = path.join(dir, first);
    // (a module named by the JavaScript it runs as: src/plugin.js is src/plugin.ts)
    if (!rest.length && !fs.existsSync(p) && /\.js$/.test(first)) return fs.existsSync(p.replace(/\.js$/, '.ts'));
    return fs.existsSync(p) && matches(p, rest);
  }
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return false;
  const re = segment(first);
  // (a pattern of modules named by the JavaScript they run as: src/plugin/*.js are src/plugin/*.ts)
  const named = (n) => re.test(n) || (!rest.length && /\.js$/.test(first) && re.test(n.replace(/\.ts$/, '.js')));
  return fs.readdirSync(dir).some((n) => named(n) && matches(path.join(dir, n), rest));
}
/**
 * Whether what a file names is here: a path from the top (or, in a plugin's folder, from there too, but
 * not a path a command runs), a document at the top or in docs/, a link from the file's folder.
 */
export function isHere({ ref, kind }, fromDir = ROOT) {
  if (kind === 'doc') return [ROOT, path.join(ROOT, 'docs'), fromDir].some((d) => fs.existsSync(path.join(d, ref)));
  const plugin = path.relative(ROOT, fromDir).replaceAll('\\', '/').match(/^plugins\/[^/]+/)?.[0];
  const bases = kind === 'link' ? [fromDir] : [ROOT, ...(plugin && kind === 'path' ? [path.join(ROOT, plugin)] : [])];
  return bases.some((base) => {
    const rel = path.relative(ROOT, path.resolve(base, ref)).replaceAll('\\', '/');
    if (rel.startsWith('..')) return true; // (outside this repository: not this test's to say)
    const parts = rel.split('/').filter(Boolean);
    const fill = parts.findIndex((s) => /<[^>]*>/.test(s)); // (a convention: what comes before the name to fill in is here)
    return generated(rel) || matches(ROOT, fill < 0 ? parts : parts.slice(0, fill));
  });
}

// ---------------------------------------------------------------- the reader, on made-up sources
{
  const src = [
    "const a = 'tools/gone-in-a-string.mjs'; // see tools/gone-in-a-comment.mjs",
    'const re = /tests\\/gone-in-a-regex\\.mjs/; const half = 4 / 2; /* and docs/GONE.md */',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: source text the check reads, not a template
    'const t = `editions/gone-in-a-template.json ${x /* tests/gone-in-code-in-a-template.mjs */}`;',
    '// tests/*.mjs and plugins/<id>/plugin.json are patterns that match; tests/*.nothing is one that does not',
    '// src/plugin.js runs as src/plugin.ts is, and is here; src/plugin.ts.js is not',
  ].join('\n');
  const refs = jsComments(src).flatMap((c) => namedPaths(c.text).map((f) => ({ ...f, line: c.line })));
  const missing = refs.filter((f) => !isHere(f)).map((f) => `${f.ref}:${f.line}`);
  ok(missing.join() === 'tools/gone-in-a-comment.mjs:1,docs/GONE.md:2,tests/gone-in-code-in-a-template.mjs:3,tests/*.nothing:4,src/plugin.ts.js:5',
    `the reader finds the paths in comments, not those in strings, templates or regular expressions, matches patterns, and takes a module by the name it runs as (found missing: ${missing.join(', ') || 'none'})`);
  const md = 'Run `node tools/gone.mjs`, read [the notes](NOTES-GONE.md) and CONTRIBUTING.md, and see [the README](../README.md) and `.githooks`.';
  const mdMissing = namedPaths(md, { md: true }).filter((f) => !isHere(f, path.join(ROOT, 'docs'))).map((f) => f.ref);
  ok(mdMissing.join() === 'tools/gone.mjs,.githooks,NOTES-GONE.md,NOTES-GONE.md', `in Markdown it finds paths, documents and links, a link from the folder of its file (found missing: ${mdMissing.join(', ')})`);
  const py = '"""Serves tools/gone.py."""\nx = "tests/in-a-string.py"  # and tests/gone_test.py\n';
  const inPlugin = path.join(ROOT, 'plugins', 'mep-core', 'tests');
  const run = '// Run: node tests/mep.mjs (from the top); it reads tests/mep.mjs; node --test plugins/mep-core/tests/mep.mjs';
  const runMissing = jsComments(run).flatMap((c) => namedPaths(c.text)).filter((f) => !isHere(f, inPlugin)).map((f) => `${f.kind} ${f.ref}`);
  ok(runMissing.join() === 'run tests/mep.mjs',
    `in a plugin's folder a path a command runs is from the top, another may be from the plugin's (found missing: ${runMissing.join(', ') || 'none'})`);
  const tut = 'See tests/gone.mjs.\n\n```ts file=plugins/example-kiosks/index.ts\nconst a = 1;\n// its test, tests/kiosks.mjs, and tests/gone-in-a-block.mjs\n```\n';
  const tutMissing = readable('docs/T.md', tut).flatMap((p) => namedPaths(p.text, p).filter((f) => !isHere(f, p.dir ?? path.join(ROOT, 'docs'))).map((f) => `${f.ref}:${p.line + (p.text.slice(0, f.at).match(/\n/g) || []).length}`));
  ok(tutMissing.join() === 'tests/gone.mjs:1,tests/gone-in-a-block.mjs:5',
    `in Markdown a block that says which file it is is read as that file, from its folder (found missing: ${tutMissing.join(', ') || 'none'})`);
  ok(pyComments(py).flatMap((c) => namedPaths(c.text)).filter((f) => !isHere(f)).map((f) => f.ref).join() === 'tools/gone.py,tests/gone_test.py', 'in Python it reads comments and docstrings, not other strings');
}

// ---------------------------------------------------------------- this repository
// (and every folder .gitignore names, and the folders at the top that start with a dot but .github:
// a contributor's .venv, an editor's settings)
const LEFT_OUT = new Set(['vendor', 'types/vendor', 'THIRD-PARTY-NOTICES.md', 'tests/fixtures']);
function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name), rel = path.relative(ROOT, p).replaceAll('\\', '/');
    if (LEFT_OUT.has(rel) || generated(rel) || (dir === ROOT && e.name.startsWith('.') && e.isDirectory() && e.name !== '.github')) continue;
    if (e.isDirectory()) yield* files(p); else yield p;
  }
}
const missing = [];
let read = 0, named = 0;
for (const file of files(ROOT)) {
  const src = fs.readFileSync(file, 'utf8');
  const parts = readable(file, src);
  if (!parts) continue;
  read++;
  for (const part of parts) {
    for (const f of namedPaths(part.text, part)) {
      named++;
      if (!isHere(f, part.dir ?? path.dirname(file))) missing.push(`${path.relative(ROOT, file).replaceAll('\\', '/')}:${part.line + (part.text.slice(0, f.at).match(/\n/g) || []).length}  ${f.ref}`);
    }
  }
}
ok(read > 300 && named > 500 && !missing.length, `every path the documentation and the comments name is here (${named} named in ${read} files)${missing.length ? `; not:\n  ${missing.join('\n  ')}` : ''}`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
