// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Keynote row of an element and of a type (src/model/params.js): node tests/keynote_row.mjs
//
// Its choices come from the plugin that brings the keynote list (keynotes.list), which is given the
// project they are for: the one the row is asked about, else (Type Settings asks without one) the
// open project.
import { skip } from './support.mjs';
const { dependants } = await import('./harness.mjs');
const { app } = await import('../src/ctx.js');
const { plugins } = await import('../src/kernel/plugins.js');
const { keynoteLists } = await import('../src/kernel/api.js');
const { TYPE_IDENT } = await import('../src/model/params.js');
const { newProject } = await import('../src/model/template.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };

// the keynote list the open edition brings (annotate-drafting's) makes way for one that reads the project it is given
if (plugins.isActive('annotate-drafting')) for (const id of [...dependants('annotate-drafting'), 'annotate-drafting']) await plugins.deactivate(id);
if (keynoteLists.has('list')) skip('this edition\'s keynote list is not annotate-drafting\'s');
const given = [];
plugins.register({ id: 'demo-keynotes', version: '1.0.0', activate(api) { api.keynotes.list({ options: (doc) => { given.push(doc); return [['A10', `Walls of ${doc.info.name}`]]; } }); } });
await plugins.activate(['demo-keynotes']);

app.doc = newProject({ clientId: 'keyrow1', user: 'Test' }, { name: 'Open One' });
const other = newProject({ clientId: 'keyrow2', user: 'Test' }, { name: 'Other One' });
const row = TYPE_IDENT.find((p) => p.key === 'keynote');
const asked = (ctx) => { try { return row.options(ctx).map(([k, l]) => `${k}: ${l}`).join(', '); } catch (e) { return e.message; } };
const about = asked({ doc: other, regen: null });
ok(given.at(-1) === other && about.includes('A10: Walls of Other One'), `asked about a project, the list is given that project (${about})`);
const none = asked();
ok(given.at(-1) === app.doc && none.includes('A10: Walls of Open One'), `asked without one, as Type Settings asks, it is given the open project (${none})`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
