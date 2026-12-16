// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The app in TypeScript (tsconfig.json), and its plugin API in strict TypeScript (src/plugin-api/):
// - every module of the app (src/, plugins/) is a .ts file, in TypeScript that strips to JavaScript
//   (erasableSyntaxOnly: tools/strip-types.mjs strips each one, as serve.py and tools/build.mjs do),
//   type-checked in strict mode; the program compiles with no error (what `tsc -p .` says), and no
//   module turns the check off, for itself (// @ts-nocheck) or for a line (// @ts-ignore,
//   // @ts-expect-error);
// - src/plugin-api/ is types only (nothing in it can run), every type and every member of a strict one
//   has a doc comment, index.ts exports them all, and the app's modules import it for types only;
// - its types hold to the kernel's code (src/plugin-api/checks.ts), and that check fails when they do
//   not: a type that says the kernel has something it lacks is reported;
// - a plugin written against it compiles, in strict TypeScript and in checked JavaScript (as a plugin
//   kept in another repository may be), and one with mistakes gets a problem for each, on its line.
// - the reads of members of untyped values (any) do not grow (tests/typed-members.json).
//   node tests/typescript.mjs [--write]
// It needs a TypeScript compiler, as tests/plugin_types.mjs does (TS_LIB names one); without one it
// says so and is skipped.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip } from './support.mjs';

const require = createRequire(import.meta.url);
let ts;
try { ts = require(process.env.TS_LIB || 'typescript'); } catch { skip('TypeScript is not installed'); }
const { strip } = await import('../tools/strip-types.mjs');

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const API = path.join(ROOT, 'src', 'plugin-api');
const DECLARED = 'declared.ts'; // (every point of the api, as the kernel describes it: the one source of the types)
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const rel = (f) => path.relative(ROOT, f).replaceAll('\\', '/');
const text = (d) => ts.flattenDiagnosticMessageText(d.messageText, ' ');
const lineOf = (d) => (d.file ? d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1 : 0);
const show = (ds) => ds.slice(0, 8).map((d) => `${d.file ? `${rel(d.file.fileName)}:${lineOf(d)} ` : ''}${text(d).slice(0, 220)}`).join('\n  ');

// ---------------------------------------------------------------- tsconfig.json
const read = ts.readConfigFile(path.join(ROOT, 'tsconfig.json'), ts.sys.readFile);
const config = ts.parseJsonConfigFileContent(read.config ?? {}, ts.sys, ROOT);
const o = config.options;
const configErrors = [...(read.error ? [read.error] : []), ...config.errors];
ok(!configErrors.length, `tsconfig.json reads without errors${configErrors.length ? `: ${show(configErrors)}` : ''}`);
ok(o.strict === true, 'the app is type-checked in strict mode');
ok(o.noUnusedLocals === true, 'and a name declared and never used is an error (noUnusedLocals)');
ok(o.erasableSyntaxOnly === true && o.verbatimModuleSyntax === true, 'only TypeScript that strips to JavaScript is allowed (no enums, namespaces or parameter properties; type-only imports said so)');
ok(o.noEmit === true, 'tsc only checks: the JavaScript is the stripped TypeScript (serve.py, tools/build.mjs)');
ok(o.allowJs === true && o.checkJs === false, 'the JavaScript the app carries from others (vendor/) is read for its types, not checked');

// ---------------------------------------------------------------- every module is TypeScript
const walk = (dir, out = []) => {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) { if (n !== 'node_modules' && n !== 'tests') walk(p, out); } else out.push(p);
  }
  return out;
};
const appFiles = [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'plugins'))];
const appJs = appFiles.filter((f) => /\.m?js$/.test(f));
const appTs = appFiles.filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts'));
ok(!appJs.length && appTs.length > 440, `every module of the app (src/, plugins/) is TypeScript (${appTs.length} files)${appJs.length ? `: not ${appJs.slice(0, 5).map(rel).join(', ')}` : ''}`);
const roots = new Set(config.fileNames.map((f) => path.resolve(f)));
const outside = appTs.filter((f) => !roots.has(f));
ok(!outside.length, `every one is in the program${outside.length ? `: not ${outside.slice(0, 5).map(rel).join(', ')}` : ''}`);
const unstrippable = [];
for (const f of appTs) { try { strip(fs.readFileSync(f, 'utf8')); } catch (err) { unstrippable.push(`${rel(f)} (${String(err.message).slice(0, 80)})`); } }
ok(!unstrippable.length, `every one strips to the JavaScript it is served as (tools/strip-types.mjs)${unstrippable.length ? `: not ${unstrippable.slice(0, 5).join(', ')}` : ''}`);

// ---------------------------------------------------------------- the program: what `tsc -p .` says
const program = ts.createProgram({ rootNames: config.fileNames, options: o, host: ts.createCompilerHost(o) });
const problems = ts.getPreEmitDiagnostics(program);
ok(!problems.length, `the program compiles with no error, in strict mode (${program.getSourceFiles().length} files)${problems.length ? `:\n  ${show(problems)}` : ''}`);

// no module turns the check off: not for itself, not for a line
const SUPPRESS = /\/\/\s*@ts-(nocheck|ignore|expect-error)\b|\/\*\s*@ts-(nocheck|ignore|expect-error)\b/;
const suppressed = appTs.filter((f) => SUPPRESS.test(fs.readFileSync(f, 'utf8'))).map(rel).sort();
ok(!suppressed.length, `every module of the app is checked, every line of it: none says @ts-nocheck, @ts-ignore or @ts-expect-error (${appTs.length} modules)${suppressed.length ? `: not ${suppressed.slice(0, 5).join(', ')}` : ''}`);

// ---------------------------------------------------------------- src/plugin-api: types only, documented
const apiFiles = fs.readdirSync(API).filter((n) => n.endsWith('.ts')).sort().map((n) => path.join(API, n));
const typeOnly = (s) => ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)
  || (ts.isImportDeclaration(s) && !!s.importClause?.isTypeOnly) || (ts.isExportDeclaration(s) && s.isTypeOnly);
const documented = (n) => ts.getJSDocCommentsAndTags(n).some((j) => ts.isJSDoc(j) && !!ts.getTextOfJSDocComment(j.comment)?.trim());
const runtime = [], undocumented = [], types = [];
for (const f of apiFiles) {
  const sf = program.getSourceFile(f);
  for (const s of sf.statements) {
    if (!typeOnly(s)) runtime.push(`${rel(f)}:${sf.getLineAndCharacterOfPosition(s.getStart(sf)).line + 1}`);
    if (!(ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) || !s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    types.push(s.name.text);
    if (!documented(s)) undocumented.push(`${s.name.text} (${path.basename(f)})`);
    // (every member of a strict type too; declared.ts's members get theirs as each point moves to a strict file)
    if (ts.isInterfaceDeclaration(s) && path.basename(f) !== DECLARED) for (const m of s.members) if (!documented(m)) undocumented.push(`${s.name.text}.${m.name ? m.name.getText(sf) : '[index]'}`);
  }
}
ok(apiFiles.length >= 8 && !runtime.length, `src/plugin-api/ is types only: interfaces, type aliases and type-only imports and exports, nothing that runs (${apiFiles.length} files)${runtime.length ? `: not ${runtime.join(', ')}` : ''}`);
ok(types.length > 100 && !undocumented.length, `every public type of src/plugin-api/ has a doc comment, and every member of a strict one (${types.length} types)${undocumented.length ? `: not ${undocumented.slice(0, 10).join(', ')}` : ''}`);
const index = fs.readFileSync(path.join(API, 'index.ts'), 'utf8');
const exportLine = (n) => (n === 'declared' ? `export type * as declared from './declared.js';` : `export type * from './${n}.js';`);
const unexported = apiFiles.map((f) => path.basename(f, '.ts')).filter((n) => n !== 'index' && n !== 'checks' && !index.includes(exportLine(n)));
ok(!unexported.length, `index.ts exports the types of every file of the folder, the declared ones under \`declared\` (checks.ts holds them to the kernel, and exports nothing)${unexported.length ? `: not ${unexported.join(', ')}` : ''}`);

// one source: types/plugin-api.d.ts declares nothing of its own and re-exports every type of declared.ts
const checker0 = program.getTypeChecker();
const exportsOf = (file) => { const sf = program.getSourceFile(file); const sym = sf && checker0.getSymbolAtLocation(sf); return sym ? checker0.getExportsOfModule(sym).map((s) => s.name).sort() : []; };
const dts = program.getSourceFile(path.join(ROOT, 'types', 'plugin-api.d.ts'));
const own = dts ? dts.statements.filter((s) => !ts.isExportDeclaration(s)).length : -1;
const fromDts = exportsOf(path.join(ROOT, 'types', 'plugin-api.d.ts')), fromDeclared = exportsOf(path.join(API, DECLARED));
ok(own === 0 && fromDeclared.length > 60 && fromDts.join() === fromDeclared.join(), `types/plugin-api.d.ts only re-exports src/plugin-api/declared.ts: the same ${fromDeclared.length} types, none of its own${own ? ` (${own} declarations of its own)` : ''}`);

// the app's modules import it for types only (it has nothing to run), and the page does not name it
const intoApi = [];
for (const f of appTs) {
  if (f.startsWith(API + path.sep)) continue;
  const sf = program.getSourceFile(f);
  const visit = (n) => {
    let spec = null, typeOnlyRef = false;
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) { spec = n.moduleSpecifier.text; typeOnlyRef = !!n.importClause?.isTypeOnly; }
    else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) { spec = n.moduleSpecifier.text; typeOnlyRef = n.isTypeOnly; }
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) spec = n.arguments[0].text;
    const target = spec?.startsWith('.') ? path.resolve(path.dirname(f), spec) : null;
    if (target && (target === API || target.startsWith(API + path.sep)) && !typeOnlyRef) intoApi.push(rel(f));
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
ok(!intoApi.length && !html.includes('plugin-api'), `the app's modules import src/plugin-api/ for types only, and the page does not name it${intoApi.length ? `: not ${intoApi.join(', ')}` : ''}`);

// ---------------------------------------------------------------- the collections, which checks.ts cannot see
const docSf = program.getSourceFile(path.join(ROOT, 'src', 'model', 'projectJson.ts')); // (src/model/doc.ts gives it out)
const collsDecl = docSf.statements.filter(ts.isVariableStatement).flatMap((s) => [...s.declarationList.declarations]).find((d) => d.name.getText(docSf) === 'COLLS');
const colls = collsDecl?.initializer && ts.isArrayLiteralExpression(collsDecl.initializer) ? collsDecl.initializer.elements.filter(ts.isStringLiteral).map((e) => e.text) : [];
const checker = program.getTypeChecker();
const modelSf = program.getSourceFile(path.join(API, 'model.ts'));
const byColl = modelSf.statements.find((s) => ts.isInterfaceDeclaration(s) && s.name.text === 'RecordsByCollection');
const declared = byColl ? checker.getPropertiesOfType(checker.getTypeAtLocation(byColl.name)).map((p) => p.name) : [];
ok(colls.length > 0 && [...colls].sort().join() === [...declared].sort().join(), `RecordsByCollection names the collections a project holds, COLLS in src/model/projectJson.ts (${colls.join(', ')})`);

// ---------------------------------------------------------------- programs with files changed or added
// The project's program again with some files as given here (as if on disk), reusing the rest.
function withFiles(files) {
  const host = ts.createCompilerHost(o);
  const getSourceFile = host.getSourceFile.bind(host), fileExists = host.fileExists.bind(host), readFile = host.readFile.bind(host);
  host.getSourceFile = (name, lang, ...rest) => {
    const abs = path.resolve(name);
    if (files.has(abs)) return ts.createSourceFile(name, files.get(abs), lang, true);
    return program.getSourceFile(name) ?? getSourceFile(name, lang, ...rest);
  };
  host.fileExists = (name) => files.has(path.resolve(name)) || fileExists(name);
  host.readFile = (name) => files.get(path.resolve(name)) ?? readFile(name);
  const rootNames = [...config.fileNames, ...[...files.keys()].filter((f) => !roots.has(f))];
  return ts.createProgram({ rootNames, options: o, host, oldProgram: program });
}
const diagnosticsOf = (p, file) => { const sf = p.getSourceFile(file); return sf ? [...p.getSyntacticDiagnostics(sf), ...p.getSemanticDiagnostics(sf)] : []; };

// ---------------------------------------------------------------- the checks bite
const checks = path.join(API, 'checks.ts');
const cases = [
  ['a function the kernel\'s commands lack, added to CommandRegistry', 'commands.ts',
    '  run(id: string, ...args: unknown[]): unknown;\n}', '  run(id: string, ...args: unknown[]): unknown;\n  /** Not in the kernel. */\n  all(): RegisteredCommand[];\n}', /\ball\b/],
  ['a function Doc lacks, added to ModelReader', 'model.ts',
    '  elev(levelId: string): number;\n}', '  elev(levelId: string): number;\n  /** Not in the kernel. */\n  levelAround(levelId: string): LevelRecord | null;\n}', /levelAround/],
  ['a function the shell lacks, added to AppUi', 'app.ts',
    '  readonly win: PanelWindows;\n}', '  readonly win: PanelWindows;\n  /** Not in the kernel. */\n  openPanel(id: string): void;\n}', /openPanel/],
  ['a function of the kernel\'s tools left out of ToolRegistry', 'tools.ts',
    '  idle(fn: () => PluginTool | null): Disposer;\n}', '}', /'false'.*'true'/],
];
for (const [what, name, from, to, named] of cases) {
  const file = path.join(API, name), was = fs.readFileSync(file, 'utf8');
  if (!was.includes(from)) { ok(false, `${what}: the text to change is not in ${rel(file)}`); continue; }
  const ds = diagnosticsOf(withFiles(new Map([[file, was.replace(from, to)]])), checks);
  ok(ds.some((d) => named.test(text(d))), `${what} is reported by checks.ts${ds.length ? '' : ' (no problem was reported)'}`);
}

// ---------------------------------------------------------------- a plugin written against it
const PROBE = path.join(ROOT, 'plugins', '__typescript_probe__');
ok(!fs.existsSync(PROBE), 'the probe plugin is only in memory (no folder of that name)');
const GOOD = path.join(PROBE, 'index.ts'), BAD = path.join(PROBE, 'mistakes.ts'), JS = path.join(PROBE, 'checked.js');
const good = `import type { ElementRecord, PanelObject, Plugin, PluginApp, PluginTool, PointerInput, ToolView } from '../../src/plugin-api/index.js';
import { app as shared } from '../../src/plugin.js';
const app: PluginApp = shared;
interface Kiosk extends ElementRecord { readonly cat: 'kiosk'; readonly side: number }
const isKiosk = (el: ElementRecord | undefined): el is Kiosk => el?.cat === 'kiosk' && typeof el['side'] === 'number';
class KioskTool implements PluginTool {
  label = 'Kiosk';
  cursor = 'crosshair';
  side = 2500;
  options() { return [{ kind: 'len', label: 'Side:', value: this.side, onChange: (v: number) => { this.side = v; } }] as const; }
  onDown(ev: PointerInput, view: ToolView): void {
    const doc = app.doc;
    const levelId = view.view?.['levelId'];
    if (!doc || typeof levelId !== 'string') return;
    const made = doc.run('Kiosk', () => doc.add('elements', { cat: 'kiosk', levelId, p: [ev.p[0], ev.p[1]], side: this.side }));
    app.ui?.setSelection([made.id]);
  }
}
class KioskList implements PanelObject {
  readonly el = document.createElement('div');
  shown(): void {
    const kiosks = (app.doc?.byCat('kiosk') ?? []).filter(isKiosk);
    this.el.textContent = kiosks.map((k) => k.side).join(', ');
  }
}
export default {
  id: 'kiosks',
  version: '1.0.0',
  requires: ['arch-walls'],
  activate(api) {
    api.tools.register('kiosk', { create: () => new KioskTool(), creates: 'kiosk' });
    api.commands.register('kiosk', { label: 'Kiosk', keys: ['KI'], creates: 'kiosk', run: () => app.ui?.startTool('kiosk') });
    api.ribbon.addPanel('architecture', ['Kiosks', ['kiosk', ['kioskList', null]]], { at: 4 });
    api.panels.register('kiosks', { label: 'Kiosks', icon: 'furniture', spot: { dock: 'right' }, el: () => new KioskList() });
    api.commands.register('kioskList', { label: 'Kiosks', run: () => app.ui?.win.toggle('kiosks') });
    api.properties.addSection('kiosk', { id: 'side', render: (els, { doc }) => { const d = document.createElement('div'); d.textContent = \`\${els.length} of \${doc.byCat('kiosk').length}\`; return d; } });
    api.settings.addSection({ key: 'kiosks', title: 'Kiosks', rows: ({ sw, refresh }) => [sw('Open late', false, refresh, 'After hours')] });
    api.onDeactivate(api.commands.setState('kiosk', { disabled: !api.has('schedules'), reason: 'Needs schedules' }));
    if (!api.commands.stateOf('kiosk').disabled) api.shortcuts.register('KK', 'kiosk');
    api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model' });
    api.ops.settle((doc) => {
      for (const el of doc.byCat('kiosk')) if (isKiosk(el) && el.side < 1000) doc.patch('elements', el.id, { side: 1000 });
    });
  },
} satisfies Plugin;
`;
const mistakes = [
  "import type { ModelDocument, Plugin, PluginApp } from '../../src/plugin-api/index.js';",
  'declare const app: PluginApp;',
  'declare const doc: ModelDocument;',
  "export function activate(api: Parameters<Plugin['activate']>[0]): void {",
  "  api.commands.register('kiosk', { label: 'Kiosk' });",                                       // 5 a command needs run
  "  api.panels.register('kiosks', { label: 'Kiosks', el: () => ({ el: document.body }) });",    // 6 a panel's object needs shown()
  "  api.ribbon.addPanel('architecture', ['Kiosks', 'kiosk']);",                                 // 7 a panel is [title, items]
  "  api.tools.register('kiosk', { create: () => 42 });",                                        // 8 create makes a tool
  "  const wall = doc.el('w1'); if (wall) wall['height'] = 3000;",                              // 9 records are read only
  "  app.doc.byCat('wall');",                                                                    // 10 no project inside activate()
  "  doc.run('Move', () => doc.patch('elements', 'w1', { id: 'w2' }));",                          // 11 an id never changes
  "  api.panels.register('list', { label: 'List', spot: { dock: 'middle' }, el: () => null });", // 12 a side of the window
  '  const twice = (n) => n * 2;',                                                               // 13 strict: no implicit any
  '  void twice;',
  '}',
].join('\n');
const WANT = [5, 6, 7, 8, 9, 10, 11, 12, 13];
// (the comment goes between `export default` and the parenthesised object: over the export, TypeScript
// does not apply it, and `api` is left with no type)
const checkedJs = `// @ts-check
import { app } from '../../src/plugin.js';
export default /** @satisfies {import('../../src/plugin-api/index.js').Plugin} */ ({
  id: 'kiosks-js',
  activate(api) {
    api.commands.register('kioskJs', { label: 'Kiosk', run: () => app.bus.emit('kiosk') });
    api.panels.register('kiosksJs', { label: 'Kiosks', el: () => document.createElement('div') });
    api.commands.register('kioskJsList', { label: 'Kiosks' });
  },
});
`;
// docs/PLUGINS.md's examples of a plugin in TypeScript, each a module of its own as it is written there,
// and its example in JavaScript (under Types) as an editor checks it with // @ts-check at the top
const md = fs.readFileSync(path.join(ROOT, 'docs', 'PLUGINS.md'), 'utf8');
const docsTs = [...md.matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1]);
const docsJs = (md.split('\n### Types\n')[1] || '').match(/```js\n([\s\S]*?)```/)?.[1] || '';
const DOCS = docsTs.map((_, i) => path.join(PROBE, `docs${i + 1}.ts`)), DOCS_JS = path.join(PROBE, 'docs.js');
const probe = withFiles(new Map([[GOOD, good], [BAD, mistakes], [JS, checkedJs], ...DOCS.map((f, i) => [f, docsTs[i]]), [DOCS_JS, `// @ts-check\n${docsJs}`]]));
const docsDs = [...DOCS, DOCS_JS].flatMap((f) => diagnosticsOf(probe, f));
ok(docsTs.length >= 2 && docsJs.includes('activate(api)') && !docsDs.length,
  `docs/PLUGINS.md's ${docsTs.length} examples of a plugin in TypeScript, and its one in JavaScript, compile as they are written${docsDs.length ? `:\n  ${show(docsDs)}` : ''}`);
const goodDs = diagnosticsOf(probe, GOOD);
ok(!goodDs.length, `a plugin in strict TypeScript compiles against src/plugin-api/: a tool, a command on the ribbon, a panel, sections of Properties and Settings, the model read and changed in a transaction${goodDs.length ? `:\n  ${show(goodDs)}` : ''}`);
const badDs = diagnosticsOf(probe, BAD);
const lines = [...new Set(badDs.map(lineOf))].sort((a, b) => a - b);
ok(lines.join() === WANT.join(), `one with mistakes gets a problem for each, on its line, and none for what is right (lines ${lines.join(', ') || 'none'}; want ${WANT.join(', ')})${lines.join() === WANT.join() ? '' : `:\n  ${show(badDs)}`}`);
const said = (line, re) => badDs.some((d) => lineOf(d) === line && re.test(text(d)));
ok(said(5, /'run'/) && said(6, /'shown'/) && said(9, /only permits reading/) && said(10, /possibly 'null'/) && said(11, /'string' is not assignable to type 'undefined'/) && said(12, /"middle"/) && said(13, /implicitly has an 'any' type/),
  'they name what is wrong: the run a command needs, the shown() a panel object needs, a record changed in place, a project that may not be open, an id changed, a side that does not exist, a parameter with no type');
const jsDs = diagnosticsOf(probe, JS);
ok(jsDs.length > 0 && jsDs.every((d) => lineOf(d) === 8 && /'run'/.test(text(d))), `a plugin in JavaScript checks against them from a JSDoc comment (// @ts-check): its one mistake, a command with no run, is reported on its line${jsDs.length ? (jsDs.every((d) => lineOf(d) === 8) ? '' : `:\n  ${show(jsDs)}`) : ' (nothing was reported)'}`);

// ---------------------------------------------------------------- how much of the app is typed
// A member read from a value typed any, or read as any, is not checked. A record's own fields are typed
// (src/model/fields.ts; a field none declares is unknown, not any), so what is left is mostly values
// declared any. tests/typed-members.json holds how many such reads each part of
// the app has (src/<folder>, plugins/<id>); this fails when one has more, and says when they come down:
//   node tests/typescript.mjs --write
{
  const BASE = path.join(ROOT, 'tests', 'typed-members.json');
  const now = {};
  let reads = 0, untyped = 0;
  for (const sf of program.getSourceFiles()) {
    const rel = path.relative(ROOT, sf.fileName).split(path.sep).join('/');
    if (!/^(src|plugins)\/.+\.ts$/.test(rel) || rel.endsWith('.d.ts') || /\/tests\//.test(rel) || rel.startsWith('src/plugin-api/')) continue;
    const part = rel.split('/').length > 2 ? rel.split('/').slice(0, 2).join('/') : 'src';
    const visit = (n) => {
      if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
        reads++;
        // read from an untyped value, or read as one (a value or a field declared any)
        const anyOf = (x) => (checker.getTypeAtLocation(x).flags & ts.TypeFlags.Any) !== 0;
        if (anyOf(n.expression) || anyOf(n)) { untyped++; now[part] = (now[part] || 0) + 1; }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  const sorted = Object.fromEntries(Object.entries(now).sort(([a], [b]) => a.localeCompare(b)));
  if (process.argv.includes('--write')) { fs.writeFileSync(BASE, `${JSON.stringify(sorted, null, 2)}\n`); console.log(`wrote ${path.relative(ROOT, BASE)}`); }
  const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : {};
  const more = Object.keys(now).filter((k) => now[k] > (base[k] || 0)).map((k) => `${k} ${base[k] || 0} -> ${now[k]}`);
  const fewer = Object.keys(base).filter((k) => (now[k] || 0) < base[k]).map((k) => `${k} ${base[k]} -> ${now[k] || 0}`);
  ok(!more.length, `no part of the app reads more untyped members than tests/typed-members.json allows (${untyped} of ${reads} reads, ${(100 * untyped / reads).toFixed(1)}%)${more.length ? `: ${more.join(', ')} (type what is read: a record's fields on its class's record type)` : ''}`);
  ok(!fewer.length, `tests/typed-members.json is current${fewer.length ? `: ${fewer.slice(0, 8).join(', ')} (node tests/typescript.mjs --write)` : ''}`);
}

console.log(fails ? `\n${fails} check(s) failed` : '\nAll TypeScript checks passed');
process.exit(fails ? 1 : 0);
