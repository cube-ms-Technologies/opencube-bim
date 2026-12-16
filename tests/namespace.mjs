// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The names the app keeps things under (src/kernel/namespace.js): node tests/namespace.mjs
//
// One namespace, opencube, for the browser's keys and database and for the formats of projects and
// objects. An edition that names the namespace of its earlier builds (the kernel's "formerly") has
// their browser settings copied over where the new ones hold nothing, and opens the projects and
// objects they wrote, saving them under the new names; one that names none carries nothing over.
// (The browser's side, the database read through and a key deleted staying deleted, is
// tests/storage_carryover.mjs.)
const { EDITION, locate } = await import('./harness.mjs');
const { readFileSync } = await import('node:fs');
const N = await import('../src/kernel/namespace.js');
const { Doc, projectProblem, FORMAT, acceptFormat } = await import('../src/model/doc.js');
const { newProject } = await import('../src/model/template.js');
const { parseFamilyFile, serializeFamily } = await import('../plugins/families-runtime/eval.js');
const { setObjectFileConfig, objectFileExts, OBJECT_EXT } = await import('../plugins/object-editor/objectFile.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const who = { clientId: 'nsp001', user: 'Test' };
const OLD = 'earlier-app'; // (a namespace made up for the test)

// a browser's localStorage, in memory
const storage = (entries = {}) => {
  const m = new Map(Object.entries(entries));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, all: () => Object.fromEntries(m) };
};

ok(N.storageKey('prefs') === 'opencube.prefs' && N.DATABASE === 'opencube' && N.PROJECT_FORMAT === 'opencube-bim' && FORMAT === 'opencube-bim' && N.OBJECT_FORMAT === 'opencube-object',
  'one namespace: opencube.prefs, the opencube database, projects of format opencube-bim, objects of format opencube-object');
// (the edition the tests run in is the open one here; an overlay may run them in its own, which may name one)
const OPEN = JSON.parse(readFileSync(locate('editions/open.json'), 'utf8'));
ok(OPEN.kernel?.formerly === undefined && N.formerNamespace() === (EDITION.kernel?.formerly || ''), 'the open edition names no earlier namespace: it carries nothing over (the edition loaded has the one it names)');
N.setFormerNamespace(''); // (as the open edition)

// ---------------------------------------------------------------- an edition that names none
const json = newProject(who, { name: 'Carried' }).toJSON();
const older = { ...json, format: OLD };
const fam = { id: 'f1', name: 'Desk', cat: 'furniture', params: [], solids: [], types: [{ name: 'Type 1', values: {} }] };
{
  const ls = storage({ [`${OLD}.prefs`]: '{"theme":"dark"}' });
  ok(N.carryOverStorage(ls) === 0 && ls.getItem('opencube.prefs') === null, 'its browser settings are not copied from anywhere');
  ok(projectProblem(json) === null && projectProblem(older) === 'it is not a project', 'a project of another format is not one');
  let refused = null;
  try { parseFamilyFile(JSON.stringify({ format: `${OLD}-family`, version: 1, family: fam })); } catch (e) { refused = e.message; }
  ok(/not an object file \(\.ocobj\)/.test(refused || ''), `nor an object file of another format ("${refused}")`);
}

// ---------------------------------------------------------------- an edition whose earlier builds used another namespace
N.setFormerNamespace(OLD);
{
  ok(N.formerNamespace() === OLD && N.formerDatabase() === OLD, 'it names theirs: the database read through is theirs');
  const ls = storage({ [`${OLD}.prefs`]: '{"theme":"dark","user":"Asha"}', [`${OLD}.layout.asha`]: 'theirs', 'opencube.layout.asha': 'mine', [`${OLD}x.prefs`]: 'other', unrelated: '1' });
  const copied = N.carryOverStorage(ls);
  const all = ls.all();
  ok(copied === 1 && all['opencube.prefs'] === '{"theme":"dark","user":"Asha"}' && all['opencube.layout.asha'] === 'mine' && !('opencube.unrelated' in all) && !Object.keys(all).some((k) => k.startsWith('opencube.') && k.includes('x.prefs')),
    'its browser settings are copied to the new keys that hold nothing (not over one that does, nor from keys of other names)');
  ok(all[`${OLD}.prefs`] && all[`${OLD}.layout.asha`] === 'theirs' && N.carryOverStorage(ls) === 0, 'theirs stay as they were (an earlier build in another tab reads them), and nothing is copied twice');
  // (the mark an earlier build keeps while a project opens, src/io/openProject.js: its tab ends it, under its own key)
  const opening = storage({ [`${OLD}.opening:k1x2`]: JSON.stringify({ name: 'Tower', lock: `${OLD}-opening-k1x2`, time: 1 }) });
  ok(N.carryOverStorage(opening) === 0 && !Object.keys(opening.all()).some((k) => k.startsWith('opencube.')), 'the mark of a project their tab is opening is not copied (nothing would end the copy)');
  ok(projectProblem(older) === null && new Doc(JSON.parse(JSON.stringify(older)), who).toJSON().format === 'opencube-bim', 'a project they kept opens, and is saved as opencube-bim');
  const back = parseFamilyFile(JSON.stringify({ format: `${OLD}-family`, version: 1, family: fam }));
  ok(back.name === 'Desk' && JSON.parse(serializeFamily(back)).format === 'opencube-object', 'an object file they wrote opens, and is saved as opencube-object');
  N.setFormerNamespace('opencube');
  const own = N.formerNamespace();
  N.setFormerNamespace('Not A Name');
  ok(own === '' && N.formerNamespace() === '', 'its own namespace, or what is not a name, is no earlier one');
}
N.setFormerNamespace('');

// a plugin that brings a file format of its own has the format id its files name read as a project
{
  const undo = acceptFormat('plugin-format');
  const taken = projectProblem({ ...json, format: 'plugin-format' });
  undo();
  ok(taken === null && projectProblem({ ...json, format: 'plugin-format' }) === 'it is not a project', 'a plugin can have its own format id read as a project (acceptFormat), until it takes that back');
}

// ---------------------------------------------------------------- object files
ok(OBJECT_EXT === '.ocobj' && objectFileExts().join() === '.ocobj,.json', 'Load Object takes .ocobj files (and their JSON as .json)');
setObjectFileConfig({ alsoOpens: ['.obj9', 'no-dot', '.ocobj', 3] });
ok(objectFileExts().join() === '.ocobj,.obj9,.json', 'and the extensions an edition adds in its settings (alsoOpens), where they are extensions');
setObjectFileConfig({});

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
