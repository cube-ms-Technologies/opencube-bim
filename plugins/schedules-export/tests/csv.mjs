// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Schedules as CSV: what is written, the command and the button; and schedules when the plugin
// is not loaded. A cell a spreadsheet would take for a formula is written as text, and the file the
// button saves has a name a file can have.
// node plugins/schedules-export/tests/csv.mjs
import '../../../tests/harness.mjs';

const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const { scheduleActions, fileMenu } = await import('../../../src/kernel/api.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { newProject } = await import('../../../src/model/template.js');
const { scheduleView } = await import('../../../src/model/views.js');
const { scheduleRows, ScheduleView } = await import('../../schedules/scheduleView.js');
const { scheduleCSV } = await import('../csv.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const buttons = () => ScheduleView.prototype.buttons.call({ id: 'v', highlight() {} }).map((b) => b.id).join();
const inMenu = () => fileMenu.all().some((e) => e.command === 'exportSchedule');

const doc = newProject({ clientId: 'csv001', user: 'Test' });
const [L1, L2] = doc.levels();
let view;
doc.run('Model', () => {
  for (const y of [0, 4000]) doc.addEl({ cat: 'wall', typeId: 'wt-brick230', a: [0, y], b: [6000, y], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', mark: y ? 'W, "two"' : 'W1' });
  view = doc.add('views', { ...scheduleView(doc, 'wall', 'Walls'), fields: ['mark', 'type', 'length'], totals: true });
});
const regen = new Regen(doc);

// ------------------------------------------------ with the plugin
{
  const S = scheduleRows(doc, regen, doc.view(view.id));
  const lines = scheduleCSV(doc, regen, doc.view(view.id)).split('\r\n');
  ok(lines[0] === S.columns.map((c) => c.label).join(',') && lines.length === S.rows.length + (S.totals ? 1 : 0) + 2 && lines.at(-1) === '', 'a line for the columns, one for each row and one for the totals');
  ok(lines.some((l) => l.startsWith('"W, ""two""",')), 'a cell with a comma or quotes is quoted');
  ok(buttons() === 'fields,tableStyle,csv,highlight' && scheduleActions.all().length === 1, 'a schedule has Export CSV among its buttons, where it was');
  ok(commands.get('exportSchedule') && inMenu(), 'Export Schedule (CSV) is a command, and in the File menu');
}

// ------------------------------------------------ a text a spreadsheet would run, and the file's encoding
{
  const d = newProject({ clientId: 'csv002', user: 'Test' });
  const [A, B] = d.levels();
  const marks = ['=HYPERLINK("http://example.invalid/?"&A1,"open")', '+1+1', '-1+1', '@SUM(1)', 'W3'];
  let v;
  d.run('Model', () => {
    marks.forEach((mark, i) => { d.addEl({ cat: 'wall', typeId: 'wt-brick230', a: [0, i * 4000], b: [6000, i * 4000], baseLevel: A.id, baseOffset: 0, topLevel: B.id, topOffset: 0, loc: 'center', mark }); });
    v = d.add('views', { ...scheduleView(d, 'wall', 'Walls'), fields: ['mark', 'length'], totals: true });
  });
  const dRegen = new Regen(d);
  const lines = scheduleCSV(d, dRegen, d.view(v.id)).split('\r\n');
  ok(lines.some((l) => l.startsWith('"\'=HYPERLINK(""http')) && ['+1+1', '-1+1', '@SUM(1)'].every((m) => lines.includes(`'${m},6000`)) && !lines.some((l) => /^"?[=+\-@]/.test(l)),
    'a text that starts as a formula would (=, +, -, @) is written with a \' before it, so a spreadsheet shows it rather than runs it');
  ok(lines.includes('W3,6000') && lines.at(-2) === 'Grand total: 5,30000', 'other texts, and the numbers, are written as they were');
  // what Export CSV saves (the page's download link, stood in for while it runs)
  const { actions } = await import('../../../src/kernel/actions.js');
  const { exportOpenSchedule } = await import('../csv.js');
  actions.setContext(() => ({ doc: d, regen: dRegen }));
  let saved = null;
  URL.createObjectURL = (blob) => { saved = blob; return 'blob:test'; };
  URL.revokeObjectURL = () => {};
  globalThis.document = { createElement: () => ({ click() {}, remove() {} }), body: { append() {} } };
  await exportOpenSchedule(d.view(v.id));
  delete globalThis.document;
  const bytes = saved ? new Uint8Array(await saved.arrayBuffer()) : new Uint8Array();
  ok(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf && new TextDecoder().decode(bytes).startsWith('Mark,Length\r\n') && /charset=utf-8/i.test(saved.type),
    'the saved file starts with the UTF-8 mark, so a spreadsheet reads m² and other letters as they are');

  // the button saves the file under the schedule's name, made one a file can have
  let sv, named = null;
  d.run('View', () => { sv = d.add('views', { ...scheduleView(d, 'wall', '../Walls: "all" <now>'), fields: ['mark', 'length'] }); });
  globalThis.document = { createElement: () => ({ click() { named = this.download; }, remove() {} }), body: { append() {} } };
  await exportOpenSchedule(d.view(sv.id));
  delete globalThis.document;
  ok(named === '.._Walls_ _all_ _now_.csv', `and the file the button saves is named after the schedule with / \\ : * ? " < > | taken out (${named})`);
}

// ------------------------------------------------ without it
await plugins.deactivate('schedules-export');
ok(buttons() === 'fields,tableStyle,highlight' && !scheduleActions.all().length && !commands.get('exportSchedule') && !inMenu(), 'without the plugin: no button, command or menu entry');
ok(scheduleRows(doc, regen, doc.view(view.id)).rows.length === 2, 'and the schedule is as it was');

// ------------------------------------------------ and back
await plugins.activate(['schedules-export']);
ok(buttons() === 'fields,tableStyle,csv,highlight' && commands.get('exportSchedule') && inMenu(), 'loaded again, it is all back');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
