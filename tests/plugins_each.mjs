// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Every plugin on its own: started with the kernel's own part and only what it requires, it
// registers what it brings, a new project can be made and drawn with it, and it is unloaded
// without a trace.  node tests/plugins_each.mjs
//
// (A plugin's own test, plugins/<id>/tests/, holds what the plugin does. This holds, for all of
// them alike, that none leans on a plugin it does not name.)
import { EDITION } from './harness.mjs';

const { plugins, PluginError } = await import('../src/kernel/plugins.js');
const reg = await import('../src/kernel/api.js');
const { commands } = await import('../src/kernel/commands.js');
const { actions } = await import('../src/kernel/actions.js');
const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan } = await import('../src/views/display.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// what is registered, point by point: every registry of the kernel, the commands and the actions
const points = Object.values(reg).filter((v) => v && typeof v === 'object' && typeof v.name === 'string' && typeof v.size === 'number');
const footprint = () => ({ ...Object.fromEntries(points.map((p) => [p.name, p.size])), commands: commands.all().length, actions: actions.list().length });
const grew = (a, b) => Object.keys(b).filter((k) => b[k] > a[k]);
const differ = (a, b) => Object.keys(b).filter((k) => b[k] !== a[k]).map((k) => `${k} ${a[k]} -> ${b[k]}`);
// what is said on the console while a plugin starts or a plan is drawn
const noise = [];
const quiet = async (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ').slice(0, 140)); try { return await fn(); } finally { console.warn = warn; console.error = error; } };

const ids = EDITION.plugins;
// everything a plugin requires, and what those require, in the edition's order
const needs = (id, seen = new Set()) => { for (const r of plugins.get(id).requires || []) if (!seen.has(r)) { seen.add(r); needs(r, seen); } return ids.filter((x) => seen.has(x)); };

await plugins.reset();
ok(plugins.active().length === 0 && points.length > 60, `everything is unloaded first (${points.length} contribution points are watched, with the commands and the actions)`);
await plugins.activate(['kernel']);
const bare = footprint();
ok(bare.categories > 5 && bare['views.kinds'] >= 2, `the kernel's own part alone: ${bare.categories} classes, ${bare['views.kinds']} kinds of view`);

const failed = { start: [], nothing: [], project: [], trace: [], lean: [] };
const elsewhere = []; // plugins that add only to a point of a plugin they require
// a plugin may say it registers nothing where it starts (dormant: one that works only on some pages, or a placeholder)
const DORMANT = new Set(ids.filter((id) => plugins.get(id)?.dormant));
let alone = 0, checked = 0;
for (const id of ids) {
  const req = needs(id);
  if (!req.length) alone++;
  // without one of what it requires it does not start, and says which
  if (req.length) {
    let refused = null;
    try { await plugins.activate([id]); } catch (err) { refused = err; }
    const direct = plugins.get(id).requires;
    if (!(refused instanceof PluginError) || !direct.every((r) => refused.message.includes(r)) || plugins.isActive(id)) failed.lean.push(`${id} (${refused?.message || 'it started'})`);
  }
  try {
    await quiet(() => plugins.activate(req));
    const before = footprint();
    await quiet(() => plugins.activate([id]));
    const with_ = footprint();
    // (what it registered: at a point of the kernel, or, for what it adds to a point of a plugin it requires, something to take back out)
    if (!grew(before, with_).length && !plugins.registered(id) && !DORMANT.has(id)) failed.nothing.push(id);
    if (!grew(before, with_).length && plugins.registered(id)) elsewhere.push(id);
    // a new project, its geometry and its plans, with this plugin and what it requires alone
    try {
      await quiet(() => {
        const doc = newProject({ clientId: 'each01', user: 'Each' });
        const regen = new Regen(doc);
        app.doc = doc; app.regen = regen;
        for (const e of doc.elements()) regen.get(e.id);
        for (const v of doc.c.views.values()) if (v.kind === 'plan') buildPlan(doc, regen, v);
      });
    } catch (err) { failed.project.push(`${id} (${err.message})`); }
    await plugins.deactivate(id);
    const after = footprint();
    if (differ(before, after).length) failed.trace.push(`${id} (${differ(before, after).slice(0, 4).join(', ')})`);
    for (const r of [...req].reverse()) await plugins.deactivate(r);
    const end = footprint();
    if (differ(bare, end).length) failed.trace.push(`${id}, with what it requires (${differ(bare, end).slice(0, 4).join(', ')})`);
    checked++;
  } catch (err) {
    failed.start.push(`${id} (${err.message})`);
    await plugins.reset();
    await plugins.activate(['kernel']);
  }
}
const list = (a) => (a.length ? `: ${a.slice(0, 8).join('; ')}${a.length > 8 ? ` and ${a.length - 8} more` : ''}` : '');
ok(!failed.start.length && checked === ids.length, `each of the ${ids.length} plugins starts with the kernel's own part and only what it requires (${alone} require nothing)${list(failed.start)}`);
ok(!failed.lean.length, `a plugin does not start without what it requires, and says which plugin is missing${list(failed.lean)}`);
ok(!failed.nothing.length, `each registers something of its own${list(failed.nothing)}${elsewhere.length ? ` (${elsewhere.join(', ')} add to a point of a plugin they require and take it back out; ${[...DORMANT].join(', ')} may do nothing here, as they say)` : ''}`);
ok(!failed.project.length && !noise.length, `with each, a new project is made, its geometry worked out and its plans drawn${list(failed.project)}${noise.length ? ` (said on the console: ${[...new Set(noise)].slice(0, 3).join(' | ')})` : ''}`);
ok(!failed.trace.length, `each is unloaded without a trace: every contribution point is as it was before${list(failed.trace)}`);

// and all of them together again, as the edition loads them
await plugins.reset();
await plugins.activate(['kernel', ...ids]);
ok(plugins.active().length === ids.length + 1, 'and the whole edition starts again after it');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
