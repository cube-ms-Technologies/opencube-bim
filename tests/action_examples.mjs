// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Every action, run with its example input: node tests/action_examples.mjs
//
// Each action says an example input (example(ctx), asked of the project it is to run on: it names the
// storeys, elements, views or types it finds there). tests/actions.mjs checks that each fits its
// action's schema; this runs each one, on a sample project of its own, and checks it runs without
// failing and gives back what can be sent as JSON (what an action gives back is told to the caller,
// a script or another program, as JSON). The sample project has no mass and no profile, so one of each is
// added for the actions that work on them.
import './harness.mjs';
import { OVERLAY, owner } from '../tools/overlay.mjs';

const { app } = await import('../src/ctx.js');
const { actions } = await import('../src/kernel/actions.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { Regen } = await import('../src/geometry/regen.js');
const { LocalDocumentStore, memoryKV } = await import('../src/kernel/store.js');
const { ensureMassing } = await import('../plugins/massing-modelling/catalog.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
app.ui = { toast() {}, closeMenus() {}, setTool() {} };

const project = async () => {
  const doc = buildSampleProject({ clientId: 'exam01', user: 'Test' });
  const regen = new Regen(doc);
  const ctx = { app, doc, regen, store: new LocalDocumentStore(memoryKV()) };
  doc.run('Mass', () => { ensureMassing(doc); doc.addEl({ cat: 'mass', levelId: doc.levels()[0].id, name: 'Block', gen: { type: 'box', c: [80000, 0], L: 30000, W: 15000 }, stack: [{ fn: 'office', n: 4, h: 3600 }] }); });
  if (actions.get('profiles.save')) {
    actions.setContext(() => ctx);
    await actions.run('profiles.save', { name: 'Test Bar', usage: 'generic', outer: [[-40, -10], [40, -10], [40, 10], [-40, 10]] });
  }
  return ctx;
};

// (with an overlay, its plugins' actions are its own to run, on projects of its own: they may need a
// server or a site this sample does not have)
const all = actions.list().filter((a) => !(OVERLAY && owner(`plugins/${a.plugin}`) === OVERLAY));
const bad = [];
for (const a of all) {
  const ctx = await project();
  app.doc = ctx.doc; app.regen = ctx.regen;
  actions.setContext(() => ctx);
  try {
    const out = await actions.run(a.id, await actions.get(a.id).example(ctx));
    JSON.stringify(out ?? null);
  } catch (e) { bad.push(`${a.id}: ${e?.message || e}`); }
}
ok(all.length > 20 && !bad.length, `every action runs with its example input (${all.length - bad.length} of ${all.length})${bad.length ? `; not: ${bad.slice(0, 6).join('; ')}` : ''}`);

if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log('\nALL PASS');
