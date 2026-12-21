// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new notes an edition leaves out (the kernel's setting "whatsNew": { "leaveOut": ["<entry id>:<place>"] }
// in its manifest: src/ui/whatsnew.js, docs/PLUGINS.md, Editions):   node tests/whatsnew_leave_out.mjs
//
//   left out     a note the edition names is not shown, and does not count against its entry: the entry
//                shows whole, under its own title, with its other notes (a plugin's note as a core one);
//                an entry whose notes are all left out is not shown
//   as today     the open edition leaves out only the notes its manifest names (what is true only of other
//                editions); what is not "<entry id>:<place>" of a note there is ignored
//   old ids      an entry whose id was another before is the same entry by either: as the last one dismissed
//                (kept in the browser), in a manifest that leaves a note out, and in a plugin's note
//   the manifest an edition whose manifest says so, loaded as the app loads one, shows the entry so; its
//                manifest fits the edition's shape ($defs.edition), and a setting of another shape does not
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
process.env.OPENCUBE_TEST_EDITION = 'open'; // (what it checks as today is the open edition's, in an overlay's tests too)
const { ROOT, EDITION } = await import('./harness.mjs');
const { entries, setLeftOut, unseen, FORMER_IDS, WHATS_NEW } = await import('../src/ui/whatsnew.js');
const { whatsNewNotes } = await import('../src/kernel/api.js');

const root = fileURLToPath(ROOT);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const ID = '2026-11-29-plain-names-neutral-sample';
const core = WHATS_NEW.find((e) => e.id === ID);
const textOf = (at) => core.notes.find((n) => n[0] === at)[1];
const shown = (id, list = entries()) => list.find((e) => e.id === id);
// the notes the open edition's manifest leaves out (none of this entry's): the checks below leave out more besides
const OWN = EDITION.kernel?.whatsNew?.leaveOut || [];

// ---------------------------------------------------------------- as today
const today = JSON.stringify(entries());
{
  const e = shown(ID);
  ok(EDITION.id === 'open' && Array.isArray(OWN) && !OWN.some((k) => k.startsWith(`${ID}:`)) && e?.whole && e.title === core.title && e.items.length === 3 && e.items[0] === textOf(0),
    `the open edition leaves out only the ${OWN.length} notes its manifest names: "${core.title}" shows whole, with its 3 notes, as before`);
}

// ---------------------------------------------------------------- left out
{
  setLeftOut([...OWN, `${ID}:0`, `${ID}:1`]);
  const list = entries(), e = shown(ID, list);
  ok(e?.whole && e.title === core.title && e.items.length === 1 && e.items[0] === textOf(2) && !e.items.includes(textOf(0)) && !e.items.includes(textOf(1)),
    `an edition that leaves out two of its notes shows the entry whole, under its own title, with the third alone ("${e?.items[0]?.slice(0, 40)}...")`);
  const others = (l) => JSON.stringify(l.filter((x) => x.id !== ID));
  ok(others(list) === others(JSON.parse(today)), 'and every other entry as before');

  // a plugin's note, in an entry of the core's
  const note = whatsNewNotes.all().find((n) => shown(n.entry, JSON.parse(today)) && !OWN.includes(`${n.entry}:${n.at}`));
  const before = shown(note.entry, JSON.parse(today));
  setLeftOut([...OWN, `${note.entry}:${note.at}`]);
  const after = shown(note.entry);
  ok(after && !after.items.includes(note.text) && after.items.length === before.items.length - 1 && after.whole === before.whole && after.title === before.title,
    `a plugin's note is left out the same way (${note.plugin}'s, place ${note.at} of ${note.entry}): its entry keeps its title and wholeness, with one note fewer`);

  setLeftOut([0, 1, 2].map((at) => `${ID}:${at}`));
  ok(!shown(ID), 'an entry whose notes are all left out is not shown');
}

// ---------------------------------------------------------------- what is not a note there is ignored
{
  setLeftOut([...OWN, 'x', `${ID}`, `${ID}:`, `${ID}:a`, `${ID}:-1`, `${ID}:1.5`, `:1`, `${ID}:99`, 'no-such-entry:0', 3, null, { [ID]: 0 }]);
  const odd = JSON.stringify(entries());
  setLeftOut([]);
  const none = JSON.stringify(entries());
  setLeftOut(undefined);
  const unset = JSON.stringify(entries());
  setLeftOut('2026-11-29-plain-names-neutral-sample:0');
  const notList = JSON.stringify(entries());
  setLeftOut(OWN);
  ok(odd === today && unset === none && notList === none && (OWN.length ? none !== today : none === today),
    'what is not "<entry id>:<place>" of a note there (a place past the entry\'s notes, an entry there is not, not a text, not a list) leaves What\'s new as it is');
}

// ---------------------------------------------------------------- the ids entries had before
{
  const ids = new Set(WHATS_NEW.map((e) => e.id));
  const list = entries(), after = (seen) => unseen(list, seen).map((e) => e.id).join();
  const pairs = [...FORMER_IDS];
  ok(pairs.length === 6 && pairs.every(([old, now]) => !ids.has(old) && ids.has(now)) && pairs.every(([old, now]) => after(old) === after(now) && unseen(list, old).length < list.length),
    `an entry dismissed under the id it had before is still dismissed, with those before it (${pairs.length} ids)`);
  // (an entry that shows here with a note of a plugin's: left out, and added to, by its old id)
  const [old, now] = pairs.find(([, id]) => whatsNewNotes.all().some((n) => n.entry === id));
  const note = whatsNewNotes.all().find((n) => n.entry === now);
  setLeftOut([...OWN, `${old}:${note.at}`]);
  const without = !shown(now)?.items.includes(note.text);
  setLeftOut(OWN);
  const undo = whatsNewNotes.add({ plugin: 'probe', entry: old, at: 99, text: 'A note by the old id' });
  const added = shown(now).items.at(-1) === 'A note by the old id' && !shown(old);
  undo();
  ok(without && added && JSON.stringify(entries()) === today, 'a note is left out, and a plugin adds one, by the id the entry had before as by the one it has');
}

// ---------------------------------------------------------------- from an edition's manifest, loaded as the app loads one
{
  const manifest = { id: 'leaves-out', plugins: [], branding: { name: 'Leaves Out' }, kernel: { whatsNew: { leaveOut: [`${ID}:0`, `${ID}:1`] } } };
  const { checkSchema } = await import('../src/kernel/actions.js');
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'types', 'plugin.schema.json'), 'utf8')).$defs.edition;
  const kernelOf = (k) => ({ ...manifest, kernel: k });
  ok(!checkSchema(schema, manifest) && checkSchema(schema, kernelOf({ whatsNew: { leaveOut: `${ID}:0` } })) && checkSchema(schema, kernelOf({ whatsNew: { leaveOut: [0] } }))
    && checkSchema(schema, kernelOf({ whatsNew: { leave: [] } })) && checkSchema(schema, kernelOf({ whatsNew: [] })),
    'a manifest that leaves notes out fits the edition\'s shape ($defs.edition: kernel.whatsNew.leaveOut, a list of texts); one of another shape does not');

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'leave-out-'));
  try {
    fs.mkdirSync(path.join(work, 'editions'));
    fs.writeFileSync(path.join(work, 'editions', 'leaves-out.json'), JSON.stringify(manifest));
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith('OPENCUBE_')) delete env[k];
    delete env.NODE_OPTIONS;
    const probe = `
      const h = await import(${JSON.stringify(pathToFileURL(path.join(root, 'tests', 'harness.mjs')).href)});
      const { entries } = await import(${JSON.stringify(pathToFileURL(path.join(root, 'src', 'ui', 'whatsnew.js')).href)});
      console.log(JSON.stringify({ edition: h.EDITION.id, entry: entries().find((e) => e.id === ${JSON.stringify(ID)}) }));`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: root, encoding: 'utf8', env: { ...env, OPENCUBE_OVERLAY: work, OPENCUBE_TEST_EDITION: 'leaves-out' } });
    let got = {};
    try { got = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* reported below */ }
    ok(r.status === 0 && got.edition === 'leaves-out' && got.entry?.whole && got.entry.title === core.title && JSON.stringify(got.entry.items) === JSON.stringify([textOf(2)]),
      `an edition whose manifest leaves the two notes out ("kernel": { "whatsNew": { "leaveOut": [...] } }), started as the app starts one, shows the entry whole with the third alone${r.status ? ` (${r.stderr.trim().split('\n').pop()})` : ''}`);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
