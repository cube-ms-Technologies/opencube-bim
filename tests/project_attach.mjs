// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A project that fails to show as it is opened (src/ui/files.js attachOpened, src/ui/shell.js attachDoc): the
// project open before is shown again as it was. Plugins hear of it again (docattach) only where they were told
// of the other, and its changes are followed once, as before.
// Run:  node tests/project_attach.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { Shell } = await import('../src/ui/shell.js');
const { files } = await import('../src/ui/files.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// the shell, with what it drives in the page left out: a view of `broken` does not open (the layout throws),
// and the Project Explorer cannot show `unshown`; each change it follows is counted
let broken = null, unshown = null, followed = 0;
const shell = new Shell();
Object.assign(shell, {
  win: { snapshot: () => null, attach: (doc) => { if (doc === broken) throw new Error('a view that does not open'); } },
  closeView() {}, setTool() {}, updateTitle() {}, onDocChange() { followed++; },
});
app.ui = shell;
app.regen = new Regen(null);
app.scene3d = { objs: new Map(), drop() {}, clearMaterials() {} };
app.browser = { refresh() { if (app.doc && app.doc === unshown) throw new Error('a project the Project Explorer cannot show'); } };
app.props = { refresh() {} };
app.viewbar = { refresh() {} };
const told = [];
app.bus.on('docattach', (doc) => told.push(doc.info.name));
const quiet = console.warn;

const open = newProject({ clientId: 'att001', user: 'Asha' }, { name: 'Open' });
shell.attachDoc(open, { fresh: true });
// one that fails before plugins are told of it, and one whose views fail after they are
for (const [how, failing] of [['before plugins are told of it', 'unshown'], ['as its views open', 'broken']]) {
  const next = newProject({ clientId: 'att002', user: 'Asha' }, { name: 'Next' });
  if (failing === 'unshown') unshown = next; else broken = next;
  told.length = 0;
  let threw = false;
  console.warn = () => {};
  try { files.attachOpened(next, { name: 'Next' }); } catch { threw = true; } finally { console.warn = quiet; }
  const expect = failing === 'unshown' ? '' : 'Next,Open';
  ok(threw && app.doc === open && told.join() === expect,
    `a project that fails ${how} leaves the open one shown, and plugins ${expect ? 'told it is back' : 'not told of any other'} (told of: ${told.join(', ') || 'none'})`);
  followed = 0;
  open.run('Project Details', () => open.patch('meta', 'info', { status: how }));
  ok(followed === 1, `and each change to it is followed once, as before (${followed} times)`);
  unshown = broken = null;
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
