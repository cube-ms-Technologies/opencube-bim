// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// web-ifc let go once a file is read on the page: its WebAssembly memory grows to the largest file read and
// never shrinks, so the page does not keep it after an import, whether the import worked or failed, nor after
// the action io.importIFC; the next import loads it again, and works. Checked in Node, where the page's import
// loads the parser's Node build: after an import the parser the page held is not the one it holds next (it was
// let go, and loaded again), and a second import reads its file as the first did. (That the browser then
// collects its memory: tests/project_close.mjs.)
// Run:  node plugins/io-ifc-import/tests/ifc_release.mjs
import { ROOT } from '../../../tests/harness.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { newProject } = await import('../../../src/plugin/model.js');
const { loadWebIFC } = await import('../ifcImport.js');
const { importOnPage } = await import('../ifcImportDialog.js');
const { actions } = await import('../../../src/plugin.js');
const { writeIFC } = await import('../../../tools/make-big-ifc.mjs');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const who = { clientId: 'rl0001', user: 'Release Test' };
const OUT = fileURLToPath(new URL('tests/out/', ROOT));
mkdirSync(OUT, { recursive: true });
const out = `${OUT}arch-release.ifc`;
await writeIFC({ discipline: 'architecture', mb: 0.3, out, seed: 11 });
const bytes = new Uint8Array(readFileSync(out));
const file = () => new File([bytes], 'arch-release.ifc');
// the parser the page holds now (loaded if it holds none); let go since, the page loads another
const held = async () => (await loadWebIFC()).api;
const letGo = async (api) => (await loadWebIFC()).api !== api;

// ---------------------------------------------------------------- an import that works, then another
const first = await held();
const doc1 = newProject(who, { name: 'First', levels: [] });
const res1 = await importOnPage(file(), doc1, { mode: 'native', say() {} });
ok(!!res1 && res1.created.wall > 0 && doc1.byCat('wall').length === res1.created.wall, `an import on the page reads the file (${res1 ? `${res1.created.wall} walls` : 'not read'})`);
ok(await letGo(first), 'and lets web-ifc go (its WebAssembly memory with it)');

const doc2 = newProject(who, { name: 'Second', levels: [] });
const res2 = await importOnPage(file(), doc2, { mode: 'native', say() {} });
ok(!!res2 && res2.created.wall === res1?.created.wall && doc2.byCat('wall').length === res2.created.wall, `a second import loads it again and reads the file as the first did (${res2 ? `${res2.created.wall} walls` : 'not read'})`);

// ---------------------------------------------------------------- an import that fails
const before = await held();
let failed = null;
try { await importOnPage(new File([new TextEncoder().encode('ISO-10303-21;\nHEADER;\nnot an IFC file\n')], 'broken.ifc'), newProject(who, { name: 'Broken', levels: [] }), { mode: 'native', say() {} }); } catch (e) { failed = e; }
ok(!!failed && await letGo(before), `a failed import lets it go too (${failed ? failed.message : 'it did not fail'})`);
const doc3 = newProject(who, { name: 'Third', levels: [] });
const res3 = await importOnPage(file(), doc3, { mode: 'native', say() {} });
ok(!!res3 && res3.created.wall === res1?.created.wall, 'and the next import works');

// ---------------------------------------------------------------- the action io.importIFC (a script's import)
const viaAction = await held();
const r = await actions.run('io.importIFC', { text: new TextDecoder().decode(bytes) }, { doc: newProject(who, { name: 'Action', levels: [] }) });
ok(r.created.wall === res1?.created.wall && await letGo(viaAction), `the action io.importIFC reads the file and lets it go (${r.created.wall} walls)`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
