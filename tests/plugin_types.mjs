// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API's types (types/plugin-api.d.ts, from src/plugin-api/declared.ts) against the api the kernel builds (src/kernel/api.js):
// every point and every function on it is declared, and nothing is declared that the kernel lacks.
// Every plugin's index.js type-checks against them (tools/check-plugin-types.mjs), a plugin with
// mistakes in it is caught where each mistake is, and every plugin.json fits types/plugin.schema.json.
//   node tests/plugin_types.mjs
import './harness.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip } from './support.mjs';

const require = createRequire(import.meta.url);
let ts;
try { ts = require(process.env.TS_LIB || 'typescript'); } catch { skip('TypeScript is not installed'); }
const { pluginApi } = await import('../src/kernel/api.js');
const { checkSchema } = await import('../src/kernel/actions.js');
const { check, pluginFiles } = await import('../tools/check-plugin-types.mjs');

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// ---------------------------------------------------------------- the api against its declaration
// the names an object holds, a level deeper for those that are objects themselves: 'ribbon.addTab', 'ifc.export.element'
function runtimeShape(obj, at = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const name = at ? `${at}.${k}` : k;
    out.push(name);
    if (v && typeof v === 'object' && !Array.isArray(v) && !(at === '' && (k === 'plugin' || k === 'config'))) runtimeShape(v, name, out);
  }
  return out;
}
const { api } = pluginApi({ id: 'probe', version: '1.0.0' });
const runtime = new Set(runtimeShape(api));

// (read as a plugin names it: types/plugin-api.d.ts, which re-exports src/plugin-api/declared.ts, where it is declared)
const TYPES = path.join(ROOT, 'types', 'plugin-api.d.ts');
const program = ts.createProgram([TYPES], { noEmit: true, strict: false, skipLibCheck: true, types: [], module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler });
const checker = program.getTypeChecker();
const sf = program.getSourceFile(TYPES);
const named = checker.getExportsOfModule(checker.getSymbolAtLocation(sf)).find((s) => s.name === 'PluginApi');
const decl = (named && named.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(named) : named)?.declarations?.find(ts.isInterfaceDeclaration);
const declaredShape = (type, at = '', out = []) => {
  for (const p of checker.getPropertiesOfType(type)) {
    const name = at ? `${at}.${p.name}` : p.name;
    out.push(name);
    const t = checker.getTypeOfSymbolAtLocation(p, decl);
    if (!t.getCallSignatures().length && !(at === '' && (p.name === 'plugin' || p.name === 'config'))) declaredShape(t, name, out);
  }
  return out;
};
const declared = new Set(declaredShape(checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation(decl.name))));
const undeclared = [...runtime].filter((n) => !declared.has(n));
const unknown = [...declared].filter((n) => !runtime.has(n));
ok(!undeclared.length, `every point of the api and every function on it is declared (${runtime.size})${undeclared.length ? `: not declared: ${undeclared.join(', ')}` : ''}`);
ok(!unknown.length, `nothing is declared that the kernel's api lacks${unknown.length ? `: ${unknown.join(', ')}` : ''}`);

// ---------------------------------------------------------------- every plugin, and one with mistakes
const all = check(pluginFiles());
// the edition's plugins were all started by tests/harness.mjs as the app starts them, before it has an interface or a project:
// none of them touches app.ui or app.doc in activate() (PluginApp types ui as not there yet; the kernel's own app type does not)
{
  const { app } = await import('../src/ctx.js');
  const { plugins } = await import('../src/kernel/plugins.js');
  const listed = JSON.parse(fs.readFileSync(path.join(ROOT, 'editions', 'open.json'), 'utf8')).plugins;
  const off = listed.filter((id) => !plugins.isActive(id));
  ok(!off.length && listed.length > 30 && app.ui === undefined && app.doc === null, `the ${listed.length} plugins of the open edition start with no interface and no project open${off.length ? `; these did not: ${off.join(', ')}` : ''}`);
}
// and each plugin's index.ts says it is a Plugin (export default { ... } satisfies Plugin), so tsc checks the
// plugin itself (its id, version and activate) and not only the calls it makes, as an outside author's would be
{
  const loose = fs.readdirSync(path.join(ROOT, 'plugins')).filter((id) => fs.existsSync(path.join(ROOT, 'plugins', id, 'index.ts')))
    .filter((id) => !/\}\s*satisfies\s+Plugin\s*;\s*$/.test(fs.readFileSync(path.join(ROOT, 'plugins', id, 'index.ts'), 'utf8').split('export default')[1] || ''));
  ok(!loose.length, `every plugin's index.ts exports a Plugin (satisfies Plugin)${loose.length ? `; not: ${loose.join(', ')}` : ''}`);
}
ok(all.checked > 0 && !all.problems.length, `every plugin's use of the api type-checks (${all.checked} plugins)${all.problems.length ? `:\n  ${all.problems.slice(0, 8).map((p) => `${p.file}:${p.line} ${p.message.slice(0, 160)}`).join('\n  ')}` : ''}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-types-'));
const probe = path.join(dir, 'index.js');
fs.writeFileSync(probe, `export default {
  id: 'kiosks',
  requires: 'arch-walls',
  activate(api) {
    api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model', typed: true });
    api.categoreis.register('booth', { label: 'Booths' });
    api.commands.register('kiosk', { label: 'Kiosk' });
    api.ribbon.addPanel('architecture', 'Kiosks');
    api.actions.register('kiosks.count', { run: () => 1 });
    api.commands.register('kioskList', { label: 'Kiosks', run: () => {} });
  },
};
`);
const found = check([probe]).problems;
fs.rmSync(dir, { recursive: true, force: true });
const lines = found.map((p) => p.line).sort((a, b) => a - b);
ok(lines.join() === '3,6,7,8,9', `a plugin with five mistakes gets a problem for each, on its line, and none for what is right (lines ${lines.join(', ') || 'none'})`);
ok(found.some((p) => /categoreis/.test(p.message)) && found.some((p) => /run/.test(p.message)) && found.some((p) => /title/.test(p.message)), 'they name what is wrong: the point that does not exist, the run a command needs, the title an action needs');

// ---------------------------------------------------------------- plugin.json
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'types', 'plugin.schema.json'), 'utf8'));
const bad = [];
const { list, locate } = await import('../tools/overlay.mjs'); // (an overlay's plugins too)
for (const id of list('plugins')) {
  const f = locate(`plugins/${id}/plugin.json`);
  if (!fs.existsSync(f)) continue;
  const json = JSON.parse(fs.readFileSync(f, 'utf8'));
  const p = checkSchema(schema, json, 'plugin.json') || (json.id !== id ? `its id is not its folder's name (${json.id})` : null) || (!new RegExp(schema.properties.id.pattern).test(json.id) ? 'its id is not lowercase letters, digits and dashes' : null);
  if (p) bad.push(`${id}: ${p}`);
}
ok(!bad.length, `every plugin.json fits types/plugin.schema.json${bad.length ? `: ${bad.slice(0, 5).join('; ')}` : ''}`);
ok(checkSchema(schema, { id: 'x', version: '1.0.0', description: 'X.', colour: 'red' }, 'plugin.json') && checkSchema(schema, { id: 'x', version: '1.0.0' }, 'plugin.json'), 'a plugin.json with a field it does not know, or with no description, does not');

console.log(fails ? `\n${fails} check(s) failed` : '\nAll plugin type checks passed');
process.exit(fails ? 1 : 0);
