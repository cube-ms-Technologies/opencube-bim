// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing Settings' Functions tab: a figure cleared there stands at its default again once saved.
// node plugins/massing-modelling/tests/settings.mjs
import '../../../tests/harness.mjs';

const { newProject } = await import('../../../src/model/template.js');
const { actions } = await import('../../../src/kernel/actions.js');
const { app } = await import('../../../src/ctx.js');
const { massingSettings, FUNCTIONS } = await import('../catalog.js');
const { functionRows } = await import('../settings.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// just enough of a document for the tab's rows (h, src/ui/widgets.js): the elements made, with what they were made with
const made = [];
globalThis.document = {
  createElement: (tag) => {
    const e = { tag, kids: [], style: { setProperty() {} }, setAttribute(k, v) { e[k] = v; }, addEventListener(k, fn) { e[`on${k}`] = fn; }, append(...k) { e.kids.push(...k); } };
    made.push(e);
    return e;
  },
};

const doc = newProject({ clientId: 'mst001', user: 'Test' });
app.doc = doc;
const S = massingSettings(doc);
const s = {};
functionRows({ body: { append() {} }, s, S, cur: (k) => s[k] ?? S[k], set: (k) => (v) => { s[k] = v; }, render() {}, doc });

// the number cells, four a function: Net/GFA, unit size, parking, base energy
const cells = made.filter((e) => e.tag === 'input' && e.type === 'number');
const residential = FUNCTIONS.findIndex((f) => f.id === 'residential');
const [eff, unit] = cells.slice(4 * residential, 4 * residential + 2);
ok(cells.length === 4 * FUNCTIONS.length && eff.value === 0.8 && unit.value === 75, 'the tab has four number cells a function, Residential\'s showing its Net/GFA and unit size');
eff.value = ''; eff.oninput();
unit.value = ''; unit.oninput();
await actions.run('massing.setSettings', s);
const fn = massingSettings(doc).fn('residential');
const reopened = massingSettings({ settings: JSON.parse(JSON.stringify(doc.settings)) }).fn('residential');
ok(fn.eff === 0.8 && fn.unit === 75 && reopened.eff === 0.8 && reopened.unit === 75, `cleared and saved, Net/GFA and unit size are the defaults again, as when the project is opened again (${fn.eff}, ${fn.unit})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
