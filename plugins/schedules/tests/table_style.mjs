// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A schedule's Table Style: a text size cleared on its tab is the default size again, on sheets and
// in the schedule's own view.
// node plugins/schedules/tests/table_style.mjs
import '../../../tests/harness.mjs';

const { Regen } = await import('../../../src/geometry/regen.js');
const { newProject } = await import('../../../src/model/template.js');
const { scheduleView } = await import('../../../src/model/views.js');
const { scheduleRows } = await import('../scheduleView.js');
const { tableStyleOf, scheduleTableCSS, DEFAULT_TABLE_STYLE } = await import('../scheduleTable.js');
const { tableStyleTab, savedTableStyle } = await import('../tableStyleUI.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// just enough of a DOM for the tab: the elements made, with their attributes and listeners
const made = [];
globalThis.document = { createElement: (tag) => {
  const e = { tag, attrs: {}, on: {}, style: {}, value: '', append() {}, setAttribute(k, v) { this.attrs[k] = v; if (k === 'value') this.value = v; }, addEventListener(t, f) { this.on[t] = f; } };
  made.push(e);
  return e;
} };

const doc = newProject({ clientId: 'tst001', user: 'Test' });
const [L1, L2] = doc.levels();
let view;
doc.run('Model', () => {
  doc.addEl({ cat: 'wall', typeId: 'wt-brick230', a: [0, 0], b: [6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', mark: 'W1' });
  view = doc.add('views', { ...scheduleView(doc, 'wall', 'Walls'), fields: ['mark', 'length'] });
});
const regen = new Regen(doc);

// the title's, the headings' and the rows' text sizes, each cleared
const st = {};
tableStyleTab(st, doc.view(view.id), ['mark', 'length']);
const sizes = made.filter((e) => e.tag === 'input' && e.attrs.type === 'number').slice(0, 3);
ok(sizes.map((e) => e.value).join() === '2.64,2.2,2.2', 'the tab shows the title\'s, the headings\' and the rows\' text sizes');
for (const e of sizes) { e.value = ''; e.on.change({ target: e }); }
doc.run('Table Style', () => doc.patch('views', view.id, { tableStyle: savedTableStyle(st) }));

const style = tableStyleOf(doc.view(view.id));
const css = scheduleTableCSS(doc.view(view.id), scheduleRows(doc, regen, doc.view(view.id)));
ok(['title', 'header', 'body'].every((p) => style[p].size === DEFAULT_TABLE_STYLE[p].size), `cleared and saved, each text is its default size (${['title', 'header', 'body'].map((p) => style[p].size).join(', ')})`);
ok(!/NaN/.test(`${css.titleStyle};${css.table};${css.th(0)}`), `the schedule's view gives the text a size (${css.titleStyle})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
